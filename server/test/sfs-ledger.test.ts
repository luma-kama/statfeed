// server/test/sfs-ledger.test.ts
// Pure module (sfs-ledger.ts): the per-player Statfeed Score ledger for the current
// match, the `sfs-ledger` message (the live score HUD spec, §3). Emission by the
// recorder (timing: stat_event only, resets on beginMatch, database resume) is tested
// in recorder-sfs-ledger.test.ts — here it's only the derivation, in isolation.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { accumulateRaw, alavancaGol, impactoDe, liveNota } from '../src/statfeed-score.js';
import { ledgerOf, matchStartMs, type LedgerEvent, type LedgerRosterEntry } from '../src/sfs-ledger.js';

const roster = (...players: { id: number; name: string; team: 0 | 1 }[]): LedgerRosterEntry[] =>
  players.map((p) => ({ ...p, primaryId: `steam:${p.name}` }));

/** Types that become a ledger line (the complement of `NAO_VIRA_LINHA`, derived below). */
const ENTRAM_NORMAL = [
  'Goal', 'Assist', 'Save', 'EpicSave', 'Shot', 'Demolish',
  'CenterBall', 'ClearBall', 'KickoffWon', 'CrossbarHit', 'BicycleHit',
];

let proximoId = 1;
const ev = (over: Partial<LedgerEvent>): LedgerEvent => ({
  id: proximoId++, // stat_events.id — just needs to be unique, like in the database
  contaNaNota: true, // the normal case; `false` only in variant mode (see the variant-mode describe below)
  type: 'Shot',
  playerId: 1,
  team: 0,
  gameTime: 200,
  overtime: false,
  t0: 0,
  t1: 0,
  lastTouchTeam: null,
  lastTouchId: null,
  wallClock: 0,
  ...over,
});

describe('ledgerOf — simple goal', () => {
  it('one line with weight = alavancaGol and score = the prefix liveNota (byte-for-byte the same as the engine)', () => {
    const r = roster({ id: 1, name: 'Alice', team: 0 });
    const goal = ev({ type: 'Goal', playerId: 1, team: 0, gameTime: 200, t0: 0, t1: 0, wallClock: 60_000 });
    const out = ledgerOf(1, [goal], r, 0, 60_000);

    expect(out).toMatchObject({ type: 'sfs-ledger', matchId: 1 });
    expect(out.players).toHaveLength(1);
    const linha = out.players[0].linhas[0];
    expect(linha.type).toBe('Goal');
    expect(linha.peso).toBe(alavancaGol(goal));
    const rawAteAqui = accumulateRaw([goal]).get(1) ?? 0;
    expect(linha.nota).toBe(liveNota(rawAteAqui, 1)); // 60_000ms - 0 = 1 minute
    // TOP-level score uses the same raw/minutes as players[].rating in `live` (emitLive)
    expect(out.players[0].nota).toBe(liveNota(accumulateRaw([goal]).get(1) ?? 0, 1));
  });
});

describe("ledgerOf — Assist inheritance (SFS-2.1: the feed records Assist BEFORE Goal)", () => {
  it("goal hasn't arrived yet in the known prefix: weight 1.0", () => {
    const r = roster({ id: 2, name: 'Bob', team: 0 });
    const assist = ev({ type: 'Assist', playerId: 2, team: 0, wallClock: 10_000 });
    const out = ledgerOf(1, [assist], r, 0, 10_000);

    expect(out.players[0].linhas[0].peso).toBe(1.0);
  });

  it('the next emission (the Goal arrived) fixes the SAME line on its own, with nothing rewritten by hand', () => {
    const r = roster({ id: 2, name: 'Bob', team: 0 });
    // 30s into the match: that's where the Δ from the repro shows up in the displayed digit (6.6 → 6.8)
    const assist = ev({ type: 'Assist', playerId: 2, team: 0, wallClock: 30_000 });
    const goal = ev({ type: 'Goal', playerId: 1, team: 0, gameTime: 180, t0: 0, t1: 0, wallClock: 31_000 });
    // the recorder recomputes from ZERO with the whole known list — same call, one more event
    const out = ledgerOf(1, [assist, goal], r, 0, 31_000);

    const linhaAssist = out.players[0].linhas.find((l) => l.type === 'Assist')!;
    expect(linhaAssist.peso).toBe(alavancaGol(goal));
    expect(linhaAssist.peso).not.toBe(1.0); // proves it was fixed, not that it stayed stuck in the fallback

    // Found in QA: WEIGHT and SCORE on the same line have to agree (spec §5.4 asks for
    // the line going from `×1.0 · 6.1` to `×1.4 · 6.2` — both fields, not just the
    // weight). The score used to come from a pure prefix, where the Assist's inheritance
    // never finds the later goal: a ×1.4 weight next to a score computed with ×1.0, a
    // PERMANENT divergence (no future emission ever fixed it).
    const rawComAlavanca = accumulateRaw([assist, { ...goal, playerId: null }]).get(2) ?? 0;
    const rawSemAlavanca = accumulateRaw([assist]).get(2) ?? 0;
    expect(rawComAlavanca).toBeGreaterThan(rawSemAlavanca); // the fixture really does have leverage ≠ 1
    expect(linhaAssist.nota).toBe(liveNota(rawComAlavanca, 0.5));
    expect(linhaAssist.nota).not.toBe(liveNota(rawSemAlavanca, 0.5)); // the score from before the fix
  });
});

describe("ledgerOf — a line's weight and what the engine pays", () => {
  // The test that used to be here required `CenterBall.peso === null` "because the engine
  // doesn't score it". True in round 1; stopped being true once SFS-2.2 landed on master
  // paying center 6 / clear 12 / kickoff 3. The expectation changes because the
  // expectation aged — and the `—` isn't a neutral dash: spec §8 paints it in
  // `--text-muted` with a colorless icon, the vocabulary of "didn't count". The screen
  // was denying the product decision behind the rule.
  const pesoDe = (type: string): number | null => {
    const r = roster({ id: 1, name: 'Alice', team: 0 });
    const out = ledgerOf(1, [ev({ type, playerId: 1, team: 0, wallClock: 5_000 })], r, 0, 5_000);
    return out.players[0].linhas[0]?.peso ?? null;
  };

  it.each(['CenterBall', 'ClearBall', 'KickoffWon'])('%s is worth ×1.0 — SFS-2.2 pays for it', (type) => {
    expect(pesoDe(type)).toBe(1.0);
  });

  it.each(['CrossbarHit', 'BicycleHit', 'Savior', 'Playmaker', 'FlipReset'])('%s stays `—`', (type) => {
    expect(pesoDe(type)).toBeNull();
  });

  // The assertion that stops the repetition: the `—` is a CLAIM about the engine
  // ("didn't count"), so it has to be derivable from it. Scans the types that become a
  // line and cross-checks both sides. `Assist` is left out by construction: `impactoDe`
  // returns 0 for it on purpose (the engine pays it in the inheritance pass, in
  // accumulateRaw), and its weight is the inherited leverage — it's the only type where
  // "0 impact in the pure function" doesn't mean "didn't count".
  it('weight null ⇔ the engine pays zero, type by type (the gauge that was missing before)', () => {
    const tipos = [...ENTRAM_NORMAL, 'Savior', 'Playmaker', 'FlipReset'].filter((t) => t !== 'Assist');
    const divergentes = tipos
      .map((type) => {
        const evento = ev({ type, playerId: 1, team: 0, wallClock: 5_000 });
        return { type, peso: pesoDe(type), impacto: impactoDe(evento) };
      })
      .filter(({ peso, impacto }) => (peso === null) !== (impacto === 0));

    expect(divergentes.map((d) => `${d.type}: peso=${d.peso} impactoDe=${d.impacto}`)).toEqual([]);
  });
});

describe('ledgerOf — order', () => {
  it('most recent FIRST', () => {
    const r = roster({ id: 1, name: 'Alice', team: 0 });
    const events = [
      ev({ type: 'Shot', playerId: 1, wallClock: 1_000 }),
      ev({ type: 'Save', playerId: 1, team: 0, wallClock: 2_000 }),
      ev({ type: 'Demolish', playerId: 1, wallClock: 3_000 }),
    ];
    const out = ledgerOf(1, events, r, 0, 3_000);

    expect(out.players[0].linhas.map((l) => l.type)).toEqual(['Demolish', 'Save', 'Shot']);
  });
});

describe('ledgerOf — player with no events', () => {
  it('empty lines and score = damped anchor (liveNota(0, minutes))', () => {
    const r = roster({ id: 1, name: 'Alice', team: 0 }, { id: 2, name: 'Bob', team: 1 });
    const out = ledgerOf(1, [ev({ type: 'Shot', playerId: 1, wallClock: 90_000 })], r, 0, 90_000);

    const bob = out.players.find((p) => p.name === 'Bob')!;
    expect(bob.linhas).toEqual([]);
    expect(bob.nota).toBe(liveNota(0, 1.5)); // 90_000ms / 60000 = 1.5 min
  });
});

describe('ledgerOf — goal flavor and meta events do not become a line (product decision)', () => {
  // Found in QA: the list was the THIRD copy (server, web, test) and the test repeated
  // by hand what it was supposed to check — code and test could both forget the same new
  // EventName. Here both sides are DERIVED from the source, using the same trick as
  // `live-portao-e2e.test.ts` with `RELAYED`: `NAO_VIRA_LINHA` isn't exported, and
  // exporting it just for the test would mean touching production to satisfy QA. A new
  // goal flavor in EVENT_META that nobody replicates in the server falls HERE.
  const semComentarios = (s: string) => s.replace(/\/\/.*$/gm, '');
  const fonte = (...p: string[]) => fs.readFileSync(path.join(import.meta.dirname, '..', ...p), 'utf8');

  const eventsTs = semComentarios(fonte('..', 'web', 'src', 'hud', 'events.ts'));
  const bloco = /export const EVENT_META[^{]*\{([\s\S]*?)\n\};/.exec(eventsTs);
  expect(bloco, 'EVENT_META changed shape — this test needs to be rewritten').not.toBeNull();
  const entradas = [...bloco![1].matchAll(/^\s{2}(\w+):\s*\{([^}]*)\}/gm)].map((m) => ({ nome: m[1], corpo: m[2] }));
  expect(entradas.length).toBeGreaterThan(20); // the scan actually measured something

  // THE RULE, written as code (the sfs-ledger.ts comment says the same thing in prose):
  // goal flavor (badge) + epilogue (tier meta) + MVP, which is `tier: 1, card: true` and
  // doesn't fall into either — but it's an epilogue all the same (the decision wants
  // it out).
  const NAO_VIRA_LINHA = entradas
    .filter((e) => /badge:\s*true/.test(e.corpo) || /tier:\s*'meta'/.test(e.corpo) || e.nome === 'MVP')
    .map((e) => e.nome);

  it('the server list is exactly what the written rule generates from EVENT_META', () => {
    const ledgerTs = semComentarios(fonte('src', 'sfs-ledger.ts'));
    const m = /const NAO_VIRA_LINHA = new Set\(\[([\s\S]*?)\]\)/.exec(ledgerTs);
    expect(m, 'NAO_VIRA_LINHA changed shape — this test needs to be rewritten').not.toBeNull();
    const noServer = [...m![1].matchAll(/'([^']+)'/g)].map((x) => x[1]);

    expect(noServer.sort()).toEqual([...NAO_VIRA_LINHA].sort());
  });

  const ENTRAM_NORMAL = [
    'Goal', 'Assist', 'Save', 'EpicSave', 'Shot', 'Demolish',
    'CenterBall', 'ClearBall', 'KickoffWon', 'CrossbarHit', 'BicycleHit',
  ];

  it('a bicycle goal in overtime does NOT become 3 lines — only the Goal line', () => {
    const r = roster({ id: 1, name: 'Alice', team: 0 });
    const events = [
      ev({ type: 'Goal', playerId: 1, team: 0, overtime: true, gameTime: 40, wallClock: 60_000 }),
      ev({ type: 'BicycleGoal', playerId: 1, team: 0, overtime: true, gameTime: 40, wallClock: 60_000 }),
      ev({ type: 'OvertimeGoal', playerId: 1, team: 0, overtime: true, gameTime: 40, wallClock: 60_000 }),
    ];
    const out = ledgerOf(1, events, r, 0, 60_000);

    expect(out.players[0].linhas).toHaveLength(1);
    expect(out.players[0].linhas[0].type).toBe('Goal');
  });

  it.each(NAO_VIRA_LINHA)('%s never becomes a ledger line', (type) => {
    const r = roster({ id: 1, name: 'Alice', team: 0 });
    const out = ledgerOf(1, [ev({ type, playerId: 1, wallClock: 1_000 })], r, 0, 1_000);

    expect(out.players[0].linhas).toEqual([]);
  });

  it.each(ENTRAM_NORMAL)('%s still enters as a normal line', (type) => {
    const r = roster({ id: 1, name: 'Alice', team: 0 });
    const out = ledgerOf(1, [ev({ type, playerId: 1, wallClock: 1_000 })], r, 0, 1_000);

    expect(out.players[0].linhas).toHaveLength(1);
    expect(out.players[0].linhas[0].type).toBe(type);
  });
});

describe('ledgerOf — variant mode: the line appears, the score does not count', () => {
  // Screen and score are two projections of the same source. SFS-2.2's filter pulls
  // center/clear out of the RAW total in Breakout (the empirical table was calibrated in
  // soccar), but the play happened: erasing it from the screen would be the ledger lying
  // by omission.
  const partidaBreakout = () => [
    ev({ type: 'ClearBall', playerId: 1, team: 0, contaNaNota: false, wallClock: 10_000 }),
    ev({ type: 'Shot', playerId: 1, team: 0, wallClock: 20_000 }),
    ev({ type: 'CenterBall', playerId: 1, team: 0, contaNaNota: false, wallClock: 30_000 }),
    ev({ type: 'Save', playerId: 1, team: 0, wallClock: 60_000 }),
  ];

  it('center/clear stay on screen, with weight `—`', () => {
    const r = roster({ id: 1, name: 'Alice', team: 0 });
    const out = ledgerOf(1, partidaBreakout(), r, 0, 60_000);

    expect(out.players[0].linhas.map((l) => l.type)).toEqual(['Save', 'CenterBall', 'Shot', 'ClearBall']);
    for (const l of out.players[0].linhas.filter((x) => x.type === 'CenterBall' || x.type === 'ClearBall')) {
      expect(l.peso, `${l.type} should display — (happened, didn't count)`).toBeNull();
    }
    expect(out.players[0].linhas.find((l) => l.type === 'Shot')!.peso).toBe(1.0);
  });

  it('the score (top-level and per line) ignores whatever fell outside the raw total', () => {
    const r = roster({ id: 1, name: 'Alice', team: 0 });
    const eventos = partidaBreakout();
    const out = ledgerOf(1, eventos, r, 0, 60_000);
    const contam = eventos.filter((e) => e.contaNaNota);

    expect(out.players[0].nota).toBe(liveNota(accumulateRaw(contam).get(1) ?? 0, 1));
    // the CenterBall line (at 30s) is worth the prefix WITHOUT it: only the Shot had scored by then
    const center = out.players[0].linhas.find((l) => l.type === 'CenterBall')!;
    expect(center.nota).toBe(liveNota(accumulateRaw([eventos[1]]).get(1) ?? 0, 0.5));
    // and the score the ledger shows is the same the engine would give without the filtered lines
    expect(out.players[0].nota).toBe(ledgerOf(1, contam, r, 0, 60_000).players[0].nota);
  });
});

describe('minutesAt — the clamp that holds back NaN', () => {
  it('an anchor ahead of the event: finite score, never NaN on screen', () => {
    // The singular point is −3 min: `liveNota` damps with denominator `liveK + minutes`,
    // which is ZERO right there. The resume fixtures produce positive minutes and the
    // re-run one lands at −6, where the math returns 6.5 by algebraic coincidence — none
    // of them touched −3, so removing the two `Math.max(0, ...)` calls left 43 tests green
    // (found by mutation testing).
    const r = roster({ id: 1, name: 'Alice', team: 0 });
    const anchor = 300_000; // anchor 3 min AHEAD of the event and of "now"
    const out = ledgerOf(1, [ev({ type: 'Goal', playerId: 1, team: 0, wallClock: 120_000 })], r, anchor, 120_000);

    expect(Number.isFinite(out.players[0].linhas[0].nota)).toBe(true);
    expect(Number.isFinite(out.players[0].nota)).toBe(true);
  });
});

describe('matchStartMs — anchor rebuilt from the database', () => {
  it('deducts the GAME time already elapsed from the 1st wall_clock (clock counts down)', () => {
    const T0 = 1_700_000_000_000;
    // first event at 40s into the match: game clock at 260
    const eventos = [ev({ gameTime: 260, wallClock: T0 + 40_000 }), ev({ gameTime: 200, wallClock: T0 + 100_000 })];

    expect(matchStartMs(eventos)).toBe(T0);
  });

  it('overtime counts up; a match with no wall_clock at all has no anchor', () => {
    const T0 = 1_700_000_000_000;
    // 30s of OT = 330s of match
    expect(matchStartMs([ev({ overtime: true, gameTime: 30, wallClock: T0 + 330_000 })])).toBe(T0);
    expect(matchStartMs([ev({ wallClock: null })])).toBeNull();
    expect(matchStartMs([])).toBeNull();
  });
});

// Cost guard, in two layers.
//
// 1. The fine measure is a COUNT, not a time (a tight wall-clock budget measures the load of the
//    machine: it failed on a busy box with no code change). Reads of fields are counted through a
//    Proxy on the event objects THIS TEST HANDS IN; the count is deterministic (same input, same
//    number, on any machine). It is pinned (window) for the reference match and checked for how it
//    scales with events and roster size.
//    What the count does NOT see: work that reads no field (list copies, Maps, allocation, the
//    score calls), and an ADDITIVE copy (today's code keeps reading the originals while new code
//    works on a copy: all the windows still pass). The second layer exists for the first class.
// 2. A clock safety net against CATASTROPHE only (work the count cannot see that makes a call
//    orders of magnitude more expensive, or a synchronous blocking wait). It is not a performance
//    budget; its ceilings and the band it does not cover are explained in the test itself.
describe('ledgerOf — cost', () => {
  const TYPES = ['Goal', 'Assist', 'Save', 'EpicSave', 'Shot', 'Demolish', 'CenterBall', 'ClearBall'];

  const PLAYING = 6; // the players who actually play the events; the roster may be larger

  /** `nEvents` events spread round-robin over the first 6 players (ids 1-3 team 0, 4-6 team 1), and a
   *  roster of `rosterSize` players (ids 1..rosterSize; the extra ones play nothing). The events are the
   *  SAME whatever the roster size, so that a change of roster size changes only the per-player section.
   *  Event type and team must NOT share a parity (an `i % 2` team against the 8 types would put every
   *  Goal on one team and every Assist on the other, and the inherited-assist path would never run). */
  const match = (nEvents: number, rosterSize = PLAYING) => {
    const r = roster(
      ...Array.from({ length: rosterSize }, (_, j) => ({
        id: j + 1, name: `P${j + 1}`, team: (j + 1 <= PLAYING / 2 ? 0 : 1) as 0 | 1,
      })),
    );
    const events: LedgerEvent[] = [];
    for (let i = 0; i < nEvents; i++) {
      const playerId = (i % PLAYING) + 1;
      events.push(ev({
        type: TYPES[i % TYPES.length],
        playerId,
        team: (playerId <= PLAYING / 2 ? 0 : 1) as 0 | 1,
        gameTime: 300 - (i % 300),
        t0: Math.floor(i / 20),
        t1: Math.floor(i / 30),
        wallClock: i * 3_000,
      }));
    }
    return { r, events };
  };

  /** Runs ledgerOf once and returns how many event fields it (and the engine) read. */
  const reads = (nEvents: number, rosterSize = PLAYING): number => {
    const { r, events } = match(nEvents, rosterSize);
    let count = 0;
    const counted = events.map((e) => new Proxy(e, { get: (t, k, rcv) => { count++; return Reflect.get(t, k, rcv); } }));
    const out = ledgerOf(1, counted, r, 0, 240_000);
    expect(out.players).toHaveLength(rosterSize);
    return count;
  };

  // The counter only sees reads made on the objects the test hands in. If ledgerOf (or the engine)
  // COPIES each event before reading it (`{ ...e }`), the copy is read instead and the count
  // collapses (~960 for the reference match) while every ceiling still passes, forever. (A
  // `structuredClone` of a Proxy throws DataCloneError, so that variant fails by exception.)
  // So the count is pinned from BELOW as well, and the failure message names both causes.
  const BLIND = 'Either the cost really changed, or the events are no longer read through the objects ' +
    'this test passes in (a copy somewhere in the path) and the counter went blind. ';

  it('the reference match (80 events × 6 players) does about the work it did when measured', () => {
    // Measured: 35_359 reads. Window [33_500, 37_100] (about -5% / +5%). Both edges fire on a
    // legitimate change too, and then the answer is the same: re-measure, replace BOTH bounds
    // around the new number, and say why in the commit.
    //  - Ceiling: a constant-factor slowdown (a prefix recomputed twice), but also a deliberate
    //    extra read per event in the engine (+9.4% at 35_359 reads) or a new field on LedgerEvent
    //    (~+950 reads).
    //  - Floor: a blind counter (a copy of each event on the way in), but also a refactor that
    //    really lowers the cost (an incremental ledger, an indexed next-goal lookup).
    const n = reads(80, 6);
    expect(n, `${BLIND}Got ${n} reads; expected 33500..37100.`).toBeGreaterThanOrEqual(33_500);
    expect(n, `${BLIND}Got ${n} reads; expected 33500..37100.`).toBeLessThanOrEqual(37_100);
  });

  it('work grows with the number of events about as the algorithm does today, not faster', () => {
    // Measured: 160 events cost 3.84× the reads of 80. The ledger is quadratic in events (one prefix
    // per line; without the assisted-goal search it would read 3.72×). With this fixture that
    // search is itself quadratic for the Assists that find a goal (~19% of the reads), and the
    // cubic path (an Assist whose team has no goal after it scans the whole tail) is ~0.55%. A
    // further factor of n in events lands far above the ceiling. A blind counter reads 2.00 here
    // (a symptom of blindness, not of efficiency), hence the floor.
    const ratio = reads(160, 6) / reads(80, 6);
    expect(ratio, `${BLIND}Got ratio ${ratio}; expected 3.4..4.5.`).toBeGreaterThan(3.4);
    expect(ratio, `${BLIND}Got ratio ${ratio}; expected 3.4..4.5.`).toBeLessThan(4.5);
  });

  it('work does not multiply with the roster size', () => {
    // Same 80 events, a roster of 24 instead of 6 (only the roster grows, so the only difference is
    // the per-player section). The prefix scores are computed once per line, not per line × player,
    // so the 18 extra players add only ~4% (36_799 reads against 35_359; ratio 1.0407).
    // Per-player recomputation of the prefixes would multiply the whole count. The floor catches a
    // counter blind only in the per-player section (a copy of the visible lines before the roster
    // loop): the ratio falls to exactly 1.000. It also fires on a legitimate optimization that
    // makes the per-player section cheaper than it is today.
    const ratio = reads(80, 24) / reads(80, 6);
    expect(ratio, `${BLIND}Got ratio ${ratio}; expected 1.02..1.3.`).toBeGreaterThan(1.02);
    expect(ratio, `${BLIND}Got ratio ${ratio}; expected 1.02..1.3.`).toBeLessThan(1.3);
  });

  it('safety net: the reference match is not catastrophically slow (not a performance budget)', () => {
    // NOT a performance budget: the fine measure is the read count above. This catches work the
    // counter cannot see (a heavy loop over copies, a synchronous wait), with two clocks, best of 5
    // each so that one preemption spike is discarded:
    //  - CPU time (user+system) < 5 ms: a descheduled process does not accrue it, so CPU
    //    contention does not move it. Reference ~0.2 ms idle; worst best-of-5 seen in 900 samples
    //    (test process at nice 19, six normal-priority busy loops on the same 4 cores): 0.62 ms,
    //    i.e. 8x of margin to the ceiling.
    //  - wall clock < 300 ms: catches a blocking wait, which burns no CPU. It has to be loose: once
    //    in ~1500 best-of-5 samples under that same starvation, ALL FIVE calls took ~29 ms of wall
    //    clock, so the ceiling sits at 10x of that worst.
    // Where the pair is weaker than a plain 5 ms wall-clock budget would be: a call that BLOCKS
    // (no CPU) for between ~5 ms and 300 ms passes both. That band is left to the read count only
    // if the blocked code also reads more fields; otherwise it is not covered.
    const { r, events } = match(80, 6);
    let bestCpu = Infinity;
    let bestWall = Infinity;
    for (let k = 0; k < 5; k++) {
      const cpu0 = process.cpuUsage();
      const start = performance.now();
      ledgerOf(1, events, r, 0, 240_000);
      const wall = performance.now() - start;
      const cpu = process.cpuUsage(cpu0);
      bestWall = Math.min(bestWall, wall);
      bestCpu = Math.min(bestCpu, (cpu.user + cpu.system) / 1000);
    }
    expect(bestCpu, 'ledgerOf(80 events × 6 players) used far too much CPU time (ms)').toBeLessThan(5);
    expect(bestWall, 'ledgerOf(80 events × 6 players) took far too long in wall clock (ms)').toBeLessThan(300);
  });
});
