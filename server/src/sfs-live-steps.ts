// server/src/sfs-live-steps.ts
// Analysis of the DERIVATIVE of the live score: rebuilds the `liveNota` trajectory
// event by event (per-event approximation of the live path, see the loop) and measures the STEP in
// score each event produces — what a continuous fullscreen bar exposes and that
// anchor calibration (sfs-calibrate) never looked at. Pure read.
// Usage: npm run sfs:live-steps -w server  [-- --k=3,5,8]
import { abrirBancoPrincipal } from './banco.js';
import { countsAsMatch } from './derived.js';
import * as env from './env.js';
import { SFS } from './statfeed-score-config.js';
import { impactoDe, liveNota, notaOf, scoreMatchEvents, type SfsRow } from './statfeed-score.js';

const REGULATION_S = 300; // RL regulation time: clock counts DOWN from 300 to 0
const dataDir = env.dataDir();
const db = abrirBancoPrincipal(dataDir);

const kArg = process.argv.find((a) => a.startsWith('--k='));
const kSweep = kArg ? kArg.slice(4).split(',').map(Number) : [SFS.liveK, 5, 8, 12];

/** liveNota with an arbitrary k (the production one lives in SFS.liveK). */
const liveNotaK = (rawTotal: number, minutes: number, k: number): number => {
  const nota = minutes > 0 ? notaOf(rawTotal / minutes) : SFS.ancora;
  return Math.round(((SFS.ancora * k + nota * minutes) / (k + minutes)) * 10) / 10;
};

/** HUD color tier (web/src/hud/format.ts): switching tier = switching color on screen. */
const tier = (n: number): 'bad' | 'mid' | 'good' => (n >= 7 ? 'good' : n >= 5 ? 'mid' : 'bad');

interface MatchRow {
  id: number; match_guid: string | null; started_at: string; ended_at: string | null;
  team0_score: number; team1_score: number; overtime_seconds: number | null;
}
interface EvRow { player_id: number | null; type: string; game_time: number | null; metadata: string }

/** A step: what the player's bar does at a single update instant. */
interface Step {
  matchId: number; playerId: number; minutes: number; types: string[];
  rawBefore: number; delta: number; progress: number; // clock progress ∈ [0,1]
  before: number; after: number; d: number; // score before/after and the step (production k)
  flip: boolean; // changed color tier
  dByK: number[]; // step with each k in the sweep
}

/**
 * "Decreasing k" variant: the prior's weight falls with the MATCH clock, not with
 * minutes. At the final whistle k→0 and the live score touches the final score
 * (pure notaOf). progress comes from the game clock, which the recorder already
 * has live (lastGameTime/overtime).
 */
const liveNotaDecay = (rawTotal: number, minutes: number, progress: number, k0: number): number => {
  const nota = minutes > 0 ? notaOf(rawTotal / minutes) : SFS.ancora;
  const k = k0 * Math.max(0, 1 - progress);
  return Math.round(((SFS.ancora * k + nota * minutes) / (k + minutes)) * 10) / 10;
};

const steps: Step[] = [];
const drifts: number[] = []; // continuous drop (score/min) in windows without a player event
// at the final whistle the live×final gap has TWO causes added together — telling them
// apart decides the fix:
//   shrink = the cost of damping (would exist even with an identical engine)
//   engine = the live engine ignores Assist and own goal (impactoDe vs scoreMatchEvents)
const reconc: { live: number; final: number; gap: number; shrink: number; engine: number }[] = [];
let evUsed = 0, evZero = 0, matchesUsed = 0;

const matches = (db
  .prepare('SELECT id, match_guid, started_at, ended_at, team0_score, team1_score, overtime_seconds FROM matches')
  .all() as MatchRow[])
  .filter((m) => countsAsMatch({ guid: m.match_guid, startedAt: m.started_at, endedAt: m.ended_at, t0: m.team0_score, t1: m.team1_score }));

for (const m of matches) {
  const durationMin = (Date.parse(m.ended_at!) - Date.parse(m.started_at)) / 60000;
  if (!(durationMin > 0)) continue;
  const teamOf = new Map<number, number>();
  for (const r of db.prepare('SELECT player_id, team FROM match_players WHERE match_id = ?').all(m.id) as { player_id: number; team: number }[]) {
    teamOf.set(r.player_id, r.team);
  }
  const rows = db
    .prepare('SELECT player_id, type, game_time, metadata FROM stat_events WHERE match_id = ? ORDER BY id')
    .all(m.id) as EvRow[];
  if (rows.length === 0) continue;
  matchesUsed++;

  // game clock → wall clock. liveNota's denominator is the wall clock
  // (recorder.ts:629), but stat_events only stores game_time. Reprojects linearly:
  // pauses (goal replay, kickoff) stretch the wall clock ~proportionally.
  const otSeconds = m.overtime_seconds ?? 0;
  const totalGameS = REGULATION_S + otSeconds;
  const parsed = rows.map((r) => {
    let meta: { t0?: number; t1?: number; ot?: boolean } = {};
    try { meta = JSON.parse(r.metadata || '{}'); } catch { /* old metadata with no context */ }
    const ot = meta.ot ?? false;
    const gt = r.game_time;
    // regulation time counts down; OT counts up (db.ts: overtime_seconds = max seen)
    const elapsedS = gt === null ? null : ot ? REGULATION_S + gt : REGULATION_S - gt;
    return { r, meta, ot, elapsedS };
  });

  // events can arrive with a repeated/stagnant game_time: the wall clock is monotonic
  let maxElapsed = 0;
  const timeline = parsed.map((p) => {
    if (p.elapsedS !== null) maxElapsed = Math.max(maxElapsed, p.elapsedS);
    const minutes = (maxElapsed / totalGameS) * durationMin;
    return { ...p, minutes, elapsedRun: maxElapsed };
  });

  // per-event approximation of the LIVE path: rsRaw += impactoDe(ev). The recorder no longer
  // does this — live recomputes matchRawImpact → accumulateRaw over the whole prefix, which
  // gives the Assist its inherited leverage and runs the own-goal heuristic. Here Assist
  // enters at 0 and the own-goal heuristic doesn't run, so steps around assists and own
  // goals differ from what the socket shows today.
  const raw = new Map<number, number>();
  const lastEventMin = new Map<number, number>();
  // coalescing: events from the SAME player in the SAME game second land in the same
  // socket frame (~10 Hz payload) — the screen sees the SUM, not each one.
  let i = 0;
  while (i < timeline.length) {
    const cur = timeline[i];
    const pid = cur.r.player_id;
    let j = i + 1;
    while (j < timeline.length && timeline[j].r.player_id === pid && timeline[j].r.game_time === cur.r.game_time) j++;
    const group = timeline.slice(i, j);
    i = j;
    if (pid === null) continue;

    const minutes = cur.minutes;
    const before = raw.get(pid) ?? 0;
    let delta = 0;
    const types: string[] = [];
    for (const g of group) {
      const ev: SfsRow = {
        type: g.r.type, playerId: pid,
        team: (teamOf.get(pid) ?? null) as 0 | 1 | null,
        gameTime: g.r.game_time, overtime: g.ot,
        t0: g.meta.t0 ?? 0, t1: g.meta.t1 ?? 0,
        lastTouchTeam: null, lastTouchId: null,
      };
      const v = impactoDe(ev);
      if (v !== 0) types.push(g.r.type);
      delta += v;
    }
    if (delta === 0) { evZero += group.length; continue; }
    evUsed += group.length;
    raw.set(pid, before + delta);

    // continuous drift since this player's last event (raw stalled, minutes running)
    const prevMin = lastEventMin.get(pid);
    if (prevMin !== undefined && minutes - prevMin >= 0.25) {
      const dn = liveNota(before, minutes) - liveNota(before, prevMin);
      drifts.push(dn / (minutes - prevMin));
    }
    lastEventMin.set(pid, minutes);

    // STEP: same t before and after — isolates the event's jump from the clock's drift
    const nBefore = liveNota(before, minutes);
    const nAfter = liveNota(before + delta, minutes);
    steps.push({
      matchId: m.id, playerId: pid, minutes, types,
      rawBefore: before, delta, progress: Math.min(1, cur.elapsedRun / REGULATION_S),
      before: nBefore, after: nAfter, d: nAfter - nBefore,
      flip: tier(nBefore) !== tier(nAfter),
      dByK: kSweep.map((k) => liveNotaK(before + delta, minutes, k) - liveNotaK(before, minutes, k)),
    });
  }

  // reconciliation: what the live bar shows at the final whistle × the podium's final score
  const finalEvents: SfsRow[] = rows.map((r) => {
    let meta: { t0?: number; t1?: number; ot?: boolean; lastTouchTeam?: number | null; lastTouchId?: number | null } = {};
    try { meta = JSON.parse(r.metadata || '{}'); } catch { /* same */ }
    return {
      type: r.type, playerId: r.player_id,
      team: (r.player_id !== null ? teamOf.get(r.player_id) ?? null : null) as 0 | 1 | null,
      gameTime: r.game_time, overtime: meta.ot ?? false,
      t0: meta.t0 ?? 0, t1: meta.t1 ?? 0,
      lastTouchTeam: meta.lastTouchTeam ?? null, lastTouchId: meta.lastTouchId ?? null,
    };
  });
  const finals = scoreMatchEvents(finalEvents, new Map([...teamOf.keys()].map((id) => [id, durationMin])));
  for (const [pid, final] of finals) {
    const live = liveNota(raw.get(pid) ?? 0, durationMin);
    // liveNota(rawFinal, dur) is just the damped final score — doesn't need the raw
    const damped = Math.round((((SFS.ancora * SFS.liveK + final * durationMin) / (SFS.liveK + durationMin))) * 10) / 10;
    reconc.push({ live, final, gap: live - final, shrink: damped - final, engine: live - damped });
  }
}

// ---------- report ----------
const q = (xs: number[], p: number): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const r2 = (x: number): string => x.toFixed(2);
const pct = (n: number, d: number): string => `${((100 * n) / (d || 1)).toFixed(1)}%`;

const abs = steps.map((s) => Math.abs(s.d));
console.log(`# liveNota steps (liveK=${SFS.liveK}, anchor ${SFS.ancora})`);
console.log(`matches: ${matchesUsed}/${matches.length} valid · steps: ${steps.length} (events with impact: ${evUsed}, without impact: ${evZero})`);
console.log(`\n## |Δscore| per screen update`);
console.log(`p50=${r2(q(abs, 0.5))} p80=${r2(q(abs, 0.8))} p90=${r2(q(abs, 0.9))} p95=${r2(q(abs, 0.95))} p99=${r2(q(abs, 0.99))} max=${r2(Math.max(0, ...abs))}`);
for (const lim of [0.5, 1.0, 1.5, 2.0]) {
  console.log(`|Δ| > ${lim.toFixed(1)}: ${steps.filter((s) => Math.abs(s.d) > lim).length} (${pct(steps.filter((s) => Math.abs(s.d) > lim).length, steps.length)})`);
}
console.log(`color tier change (bad/mid/good): ${steps.filter((s) => s.flip).length} (${pct(steps.filter((s) => s.flip).length, steps.length)})`);
console.log(`negative steps: ${steps.filter((s) => s.d < 0).length}`);

// histogram
const bins = [0, 0.1, 0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 99];
console.log(`\n## |Δscore| histogram`);
for (let b = 0; b < bins.length - 1; b++) {
  const n = abs.filter((x) => x >= bins[b] && x < bins[b + 1]).length;
  const label = `${bins[b].toFixed(2)}–${bins[b + 1] === 99 ? '∞' : bins[b + 1].toFixed(2)}`;
  console.log(`${label.padStart(11)} | ${'█'.repeat(Math.round((60 * n) / (abs.length || 1))).padEnd(60)} ${String(n).padStart(5)} ${pct(n, abs.length)}`);
}

console.log(`\n## by elapsed minute (liveNota's denominator)`);
const buckets: [string, (m: number) => boolean][] = [
  ['0–1 min', (m) => m < 1], ['1–2 min', (m) => m >= 1 && m < 2], ['2–3 min', (m) => m >= 2 && m < 3],
  ['3–5 min', (m) => m >= 3 && m < 5], ['5+ min', (m) => m >= 5],
];
console.log('range    |     n | p50  | p95  |  max | >1.0 | flips');
for (const [label, f] of buckets) {
  const g = steps.filter((s) => f(s.minutes));
  const a = g.map((s) => Math.abs(s.d));
  console.log(`${label.padEnd(8)} | ${String(g.length).padStart(5)} | ${r2(q(a, 0.5)).padStart(4)} | ${r2(q(a, 0.95)).padStart(4)} | ${r2(Math.max(0, ...a)).padStart(4)} | ${pct(g.filter((s) => Math.abs(s.d) > 1).length, g.length).padStart(5)} | ${pct(g.filter((s) => s.flip).length, g.length).padStart(5)}`);
}

console.log(`\n## first 5 min × rest`);
for (const [label, f] of [['≤5 min', (m: number) => m <= 5], ['>5 min', (m: number) => m > 5]] as [string, (m: number) => boolean][]) {
  const g = steps.filter((s) => f(s.minutes));
  const a = g.map((s) => Math.abs(s.d));
  console.log(`${label}: n=${g.length} p50=${r2(q(a, 0.5))} p95=${r2(q(a, 0.95))} max=${r2(Math.max(0, ...a))} >1.0=${pct(g.filter((s) => Math.abs(s.d) > 1).length, g.length)} flips=${pct(g.filter((s) => s.flip).length, g.length)}`);
}

console.log(`\n## by event type (coalesced group)`);
const byType = new Map<string, number[]>();
for (const s of steps) {
  const key = s.types.join('+');
  byType.set(key, [...(byType.get(key) ?? []), Math.abs(s.d)]);
}
for (const [k, v] of [...byType.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 10)) {
  console.log(`${k.padEnd(22)} n=${String(v.length).padStart(5)} p50=${r2(q(v, 0.5))} p95=${r2(q(v, 0.95))} max=${r2(Math.max(...v))}`);
}

console.log(`\n## liveK sweep — step × cost (bias at the final whistle)`);
console.log('   k | p50  | p95  |  max | >1.0  | |gap| p50 at whistle');
kSweep.forEach((k, idx) => {
  const a = steps.map((s) => Math.abs(s.dByK[idx]));
  // cost of raising k: the live score stays more anchored to 6.5 and the jump at the whistle grows
  const gk = reconc.map((r) => Math.abs((SFS.ancora * k + r.final * 6) / (k + 6) - r.final));
  console.log(`${String(k).padStart(4)} | ${r2(q(a, 0.5)).padStart(4)} | ${r2(q(a, 0.95)).padStart(4)} | ${r2(Math.max(0, ...a)).padStart(4)} | ${pct(a.filter((x) => x > 1).length, a.length).padStart(5)} | ${r2(q(gk, 0.5))}`);
});

console.log(`\n## worst steps (production k=${SFS.liveK})`);
for (const s of [...steps].sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 5)) {
  console.log(`Δ=${r2(s.d)} ${s.before.toFixed(1)}→${s.after.toFixed(1)} · m=${r2(s.minutes)}min prog=${(100 * s.progress).toFixed(0)}% · ${s.types.join('+')} · match ${s.matchId}`);
}
console.log(`worst steps (k0=5 decreasing candidate)`);
const dDecay = steps.map((s) => ({ s, d: liveNotaDecay(s.rawBefore + s.delta, s.minutes, s.progress, 5) - liveNotaDecay(s.rawBefore, s.minutes, s.progress, 5) }));
for (const { s, d } of [...dDecay].sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 5)) {
  console.log(`Δ=${r2(d)} · m=${r2(s.minutes)}min prog=${(100 * s.progress).toFixed(0)}% · ${s.types.join('+')} · match ${s.matchId}`);
}

console.log(`\n## continuous drift between events (score/min, raw stalled)`);
console.log(`n=${drifts.length} p5=${r2(q(drifts, 0.05))} p50=${r2(q(drifts, 0.5))} p95=${r2(q(drifts, 0.95))} min=${r2(Math.min(0, ...drifts))}`);
console.log(`per-second equivalent: p5=${r2(q(drifts, 0.05) / 60)} p50=${r2(q(drifts, 0.5) / 60)}`);

console.log(`\n## reconciliation at the whistle: liveNota(end) × podium final score`);
const gaps = reconc.map((r) => r.gap);
const agaps = gaps.map(Math.abs);
console.log(`n=${gaps.length} average bias=${r2(gaps.reduce((a, b) => a + b, 0) / (gaps.length || 1))}`);
console.log(`|gap| p50=${r2(q(agaps, 0.5))} p90=${r2(q(agaps, 0.9))} p95=${r2(q(agaps, 0.95))} max=${r2(Math.max(0, ...agaps))}`);
console.log(`|gap| > 0.5: ${pct(agaps.filter((x) => x > 0.5).length, agaps.length)} · > 1.0: ${pct(agaps.filter((x) => x > 1).length, agaps.length)}`);
console.log(`tier change between live and final: ${pct(reconc.filter((r) => tier(r.live) !== tier(r.final)).length, reconc.length)}`);

console.log(`\n### gap decomposition`);
const sh = reconc.map((r) => Math.abs(r.shrink));
const en = reconc.map((r) => Math.abs(r.engine));
console.log(`damping (k=${SFS.liveK})   : p50=${r2(q(sh, 0.5))} p95=${r2(q(sh, 0.95))} max=${r2(Math.max(0, ...sh))} · >0.5=${pct(sh.filter((x) => x > 0.5).length, sh.length)}`);
console.log(`live engine ≠ final    : p50=${r2(q(en, 0.5))} p95=${r2(q(en, 0.95))} max=${r2(Math.max(0, ...en))} · >0.5=${pct(en.filter((x) => x > 0.5).length, en.length)} · ≠0 in ${pct(en.filter((x) => x > 0.05).length, en.length)}`);
console.log(`tier: damping alone changes color in ${pct(reconc.filter((r) => tier(r.final + r.shrink) !== tier(r.final)).length, reconc.length)} · engine alone in ${pct(reconc.filter((r) => tier(r.live - r.shrink) !== tier(r.final)).length, reconc.length)}`);

// ---- candidate: k decreasing with the clock (k_eff = k0·(1-progress)) ----
// measures the TRADE-OFF: kills the bias at the whistle, but loosens the step at match end.
console.log(`\n## candidate — decreasing k: k_eff = k0·(1 − clock progress)`);
console.log('  k0 | step p50   | p95  |  max | >1.0  | step p95 in last third     | shrink at whistle');
for (const k0 of [3, 4, 5, 6]) {
  const ds = steps.map((s) => Math.abs(
    liveNotaDecay(s.rawBefore + s.delta, s.minutes, s.progress, k0) - liveNotaDecay(s.rawBefore, s.minutes, s.progress, k0),
  ));
  const late = steps.map((s, i) => ({ p: s.progress, d: ds[i] })).filter((x) => x.p > 0.67).map((x) => x.d);
  console.log(`${String(k0).padStart(4)} | ${r2(q(ds, 0.5)).padStart(10)} | ${r2(q(ds, 0.95)).padStart(4)} | ${r2(Math.max(0, ...ds)).padStart(4)} | ${pct(ds.filter((x) => x > 1).length, ds.length).padStart(5)} | ${r2(q(late, 0.95)).padStart(26)} | 0.00 (converges)`);
}
