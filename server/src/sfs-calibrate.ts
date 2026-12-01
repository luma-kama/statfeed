// server/src/sfs-calibrate.ts
// Calibration of the Statfeed Score anchors: computes raw_impact/min for ALL
// players in ALL matches that count and prints the percentiles + the suggested
// `anchors` array to paste into statfeed-score-config.ts. Pure read.
// Usage: npm run sfs:calibrate -w server
import { abrirBancoPrincipal } from './banco.js';
import { countsAsMatch } from './derived.js';
import * as env from './env.js';
import { SFS } from './statfeed-score-config.js';
import { accumulateRaw, notaOf } from './statfeed-score.js';
import { loadSfsEvents, notaMinutes } from './stats.js';
import { elasticidade, reguaVersionamento, spearman } from './sfs-regua.js';

const dataDir = env.dataDir();
const db = abrirBancoPrincipal(dataDir);

interface MatchRow { id: number; match_guid: string | null; started_at: string; ended_at: string | null; team0_score: number; team1_score: number; game_seconds: number | null; }
const matches = (db.prepare('SELECT id, match_guid, started_at, ended_at, team0_score, team1_score, game_seconds FROM matches').all() as MatchRow[])
  .filter((m) => countsAsMatch({ guid: m.match_guid, startedAt: m.started_at, endedAt: m.ended_at, t0: m.team0_score, t1: m.team1_score }));

const amostras: number[] = [];
for (const m of matches) {
  // SFS-2.1: CANONICAL denominator and pass (notaMinutes + loadSfsEvents/accumulateRaw)
  // — the old version reimplemented the per-event weight here and calibrated with
  // Assist at bare base and no own goal, exactly the drift the engine spec forbids.
  const minutes =
    m.game_seconds !== null && m.game_seconds > 0
      ? m.game_seconds / 60
      : m.ended_at ? notaMinutes(null, m.started_at, m.ended_at) : 0;
  if (minutes <= 0) continue;
  const { events } = loadSfsEvents(db, m.id);
  for (const v of accumulateRaw(events).values()) amostras.push(v / minutes);
}

amostras.sort((a, b) => a - b);
const p = (q: number) => amostras[Math.min(amostras.length - 1, Math.floor(q * amostras.length))] ?? 0;
const r1 = (x: number) => Math.round(x * 10) / 10;
console.log(`samples (player×match): ${amostras.length} across ${matches.length} matches`);
console.log(`p5=${r1(p(0.05))} p20=${r1(p(0.2))} p50=${r1(p(0.5))} p80=${r1(p(0.8))} p95=${r1(p(0.95))} p99=${r1(p(0.99))} max=${r1(amostras.at(-1) ?? 0)}`);
const QS = [0.05, 0.2, 0.5, 0.8, 0.95, 0.99] as const;
const NOTAS = [4.5, 5.5, 6.5, 7.5, 8.5, 9.5] as const;
const nova: [number, number][] = [
  [0, 3.0], ...QS.map((qq, i) => [r1(p(qq)), NOTAS[i]] as [number, number]),
  [r1((amostras.at(-1) ?? 0) * 1.2), 10],
];
console.log('\nPaste into statfeed-score-config.ts:');
console.log(`anchors: ${JSON.stringify(nova)} as [number, number][],`);

// ---- stability: is the new anchor REAL DRIFT or sample noise? ----
// Bootstrap CI (percentile, B=2000) of each quantile over the same sample. If the
// CURRENT anchor falls within the CI, there's no evidence the population changed —
// swapping it would be chasing noise. Without the CI, every recalibration looks like "movement".
const B = 2000;
const boot: number[][] = QS.map(() => []);
for (let b = 0; b < B; b++) {
  const re = Array.from({ length: amostras.length }, () => amostras[(Math.random() * amostras.length) | 0]).sort((a, c) => a - c);
  QS.forEach((qq, i) => boot[i].push(re[Math.min(re.length - 1, Math.floor(qq * re.length))] ?? 0));
}
console.log(`\nStability (bootstrap B=${B}) — current anchor × new anchor's 95% CI:`);
console.log('score | current |     new | new 95% CI         | Δabs   | Δrel    | within CI?');
QS.forEach((qq, i) => {
  const s = boot[i].sort((a, c) => a - c);
  const lo = s[Math.floor(0.025 * B)], hi = s[Math.floor(0.975 * B)];
  const velha = SFS.anchors.find(([, y]) => y === NOTAS[i])?.[0] ?? NaN;
  const val = p(qq);
  const dentro = velha >= lo && velha <= hi;
  console.log(
    `${String(NOTAS[i]).padStart(4)} | ${r1(velha).toFixed(1).padStart(7)} | ${r1(val).toFixed(1).padStart(7)} | ` +
    `[${r1(lo).toFixed(1).padStart(6)}, ${r1(hi).toFixed(1).padStart(6)}] | ${(val - velha >= 0 ? '+' : '') + r1(val - velha).toFixed(1)}`.padEnd(0) +
    `\t| ${((100 * (val - velha)) / (velha || 1)).toFixed(1)}%\t | ${dentro ? 'yes (stable)' : 'NO (drift)'}`,
  );
});

// ---- real impact: how much a real player's score would change ----
const dn = amostras.map((x) => notaOf(x, nova) - notaOf(x));
const adn = [...dn].map(Math.abs).sort((a, c) => a - c);
const aq = (t: number) => adn[Math.min(adn.length - 1, Math.floor(t * adn.length))] ?? 0;
console.log(`\nScore drift induced across the ${amostras.length} real samples (new − current):`);
console.log(`bias=${r1(dn.reduce((a, c) => a + c, 0) / dn.length).toFixed(2)} · |Δ| p50=${aq(0.5).toFixed(2)} p90=${aq(0.9).toFixed(2)} p95=${aq(0.95).toFixed(2)} max=${aq(1).toFixed(2)}`);
for (const lim of [0.1, 0.3, 0.5]) {
  console.log(`|Δscore| > ${lim.toFixed(1)}: ${((100 * adn.filter((x) => x > lim).length) / adn.length).toFixed(1)}%`);
}

// ---- gauge verdict (versioning rule for the SFS gauge) ----
// patch: |Δscore| p95 ≤ 0.2 AND Spearman ≥ 0.995 · minor: Spearman ≥ 0.99 AND p95 ≤ 0.5 · else major.
// Here only the anchor changes (re-anchoring) — the numeric gauge does NOT detect a change
// in a foundational modeling decision (e.g., a new weight); that's human judgment and forces
// major even with good numbers.
const notasVelha = amostras.map((x) => notaOf(x));
const notasNova = amostras.map((x) => notaOf(x, nova));
const rho = spearman(notasVelha, notasNova);
const veredito = reguaVersionamento(aq(0.95), rho);
console.log(`\n## gauge verdict`);
console.log(
  `Spearman(old score, new score) = ${rho.toFixed(4)}${Number.isNaN(rho) ? ' (degenerate sample: no variation in score — undefined, not 1)' : ''}` +
    ` · |Δscore| p95 = ${aq(0.95).toFixed(2)}`,
);
console.log(`→ ${veredito.toUpperCase()}${veredito === 'major' ? ' (escalates for a human decision, with an announced recompute)' : ''}`);

// ---- elasticity of the current base weights (reference for judging a new weight) ----
console.log(`\n## elasticity (current anchors, reference score ${SFS.ancora})`);
for (const [label, peso] of Object.entries(SFS.base)) {
  console.log(`  ${label.padEnd(10)} weight=${peso} → ${elasticidade(Math.abs(peso)).toFixed(2)} events/min for +0.5 score`);
}
