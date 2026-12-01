// server/src/sfs-evidence.ts
// Pre-registered backtest for a candidate event, part of the "SFS: Invisible Plays"
// program. An EVIDENCE tool — it doesn't set weight, it isn't
// called by the scoring path (statfeed-score.ts). The real candidate (crossbar, connected
// demo, ...) belongs to another ticket, another squad: here it's only the PIPE —
// raw extraction, paired control, per-match bootstrap and permutation null — that any
// future candidate reuses via `TreatmentPredicate`, without reimplementing the method.
//
// Method (versioning rule for the SFS gauge):
//  1. Touches (BallHit) from matches that COUNT (same filter as sfs-calibrate) form the POOL.
//  2. The caller marks which touches are TREATMENT via `TreatmentPredicate`; the rest is control.
//  3. Direct standardization (g-computation) by stratum — |Y| range (quantiles of the pool
//     itself) × clock range (SFS.relogio thresholds) — adjusts the control rate to the SAME
//     |Y|/clock distribution as the treatment. Without this a rare event near the opponent's
//     goal would look "predictive of a goal" purely from field geography.
//  4. Outcome: a goal by the touch's SAME team within `windowSeconds` of game clock,
//     strictly after (higher seq), same segment (regulation time doesn't mix with OT).
//  5. 95% CI of the lift via PER-MATCH bootstrap (cluster — resample match_id, not loose
//     touches: touches from the same match are correlated).
//  6. Permutation null (circular shift of the treatment label per player) as the STANDARD
//     GATE for every derived detector: if the observed lift doesn't stand out from the null
//     distribution, the effect is noise, not signal. The p-value DECIDES (α pre-registered in
//     `ALPHA_PERMUTACAO`), it isn't decorative output.
//
// ESTIMAND (named, not implicit — a follow-up from an earlier QA): standardized risk ratio
// ON THE TREATED (ATT on a ratio scale),
//     lift = E[Y(1) | T=1] / E[Y(0) | T=1],
// with Y = "a goal by the touch's team within ≤ W seconds of game clock, same segment". The
// control arm is reweighted by the TREATED's stratum distribution (hence ATT, not ATE) —
// and that's why a treatment stratum with no paired control is NO-SUPPORT, not zero.
// Assumptions: (i) consistency/SUTVA per touch; (ii) positivity — checked, gate below;
// (iii) ignorability CONDITIONAL ON |Y|×clock, which is a FINE adjustment, not a complete
// one: possession, score, opponent and skill are NOT included. So the lift is "risk
// standardized by geography and clock", never "the play's causal effect". The permutation
// null protects against temporal artifact (a player who touches the ball a lot near the
// goal), not against an omitted confounder.
// Usage: npm run sfs:evidence -w server  [-- --window=10 --bins=4 --B=2000 --seed=42]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirBancoPrincipal } from './banco.js';
import { type Db } from './db.js';
import { countsAsMatch } from './derived.js';
import * as env from './env.js';
import { F } from './fields.js';
import { eachRawFile } from './raw-files.js';
import { createOpenMatchTracker, createRawReplayContext } from './raw-replay-context.js';
import { dentroDoOrcamento, elasticidade, massaRelativa } from './sfs-regua.js';
import { SFS } from './statfeed-score-config.js';

export interface Touch {
  matchId: number;
  seq: number; // reading order within the match (chronological proxy — see method above)
  playerKey: string;
  team: 0 | 1;
  absY: number;
  gameTime: number | null;
  overtime: boolean;
}

export interface GoalEvent {
  matchId: number;
  seq: number;
  team: 0 | 1;
  gameTime: number | null;
  overtime: boolean;
}

export interface RawExtract {
  touches: Touch[];
  goals: GoalEvent[];
}

/** Reads the raws restricted to match_guid values that COUNT (same filter as sfs-calibrate). */
export function extractFromRaws(db: Db, rawDir: string): RawExtract {
  interface MatchRow {
    id: number;
    match_guid: string | null;
    started_at: string;
    ended_at: string | null;
    team0_score: number;
    team1_score: number;
  }
  const counted = new Set(
    (
      db
        .prepare('SELECT id, match_guid, started_at, ended_at, team0_score, team1_score FROM matches')
        .all() as MatchRow[]
    )
      .filter((m) =>
        countsAsMatch({
          guid: m.match_guid,
          startedAt: m.started_at,
          endedAt: m.ended_at,
          t0: m.team0_score,
          t1: m.team1_score,
        }),
      )
      .map((m) => m.match_guid as string),
  );
  const ctx = createRawReplayContext(db);

  const touches: Touch[] = [];
  const goals: GoalEvent[] = [];
  // state per match (not per file): a reconnect can reopen the same guid in a new raw,
  // and the clock/seq need to continue where they left off, not reset to zero.
  const state = new Map<number, { clock: number | null; ot: boolean; inReplay: boolean; seq: number }>();
  const stateOf = (matchId: number) => {
    let s = state.get(matchId);
    if (!s) {
      s = { clock: null, ot: false, inReplay: false, seq: 0 };
      state.set(matchId, s);
    }
    return s;
  };

  // "whose message is this" is the OPEN match, not the last guid seen —
  // otherwise free play after the whistle and the podium's UpdateState land in the ended
  // match. Stays OUTSIDE the file loop: the match spans reconnects, the file doesn't.
  const partidaDaMensagem = createOpenMatchTracker();

  for (const { msgs } of eachRawFile(db, rawDir)) {
    for (const msg of msgs) {
      const data = F.eventData(msg);
      const ev = F.eventName(msg);
      // one call per MESSAGE, before any filter: it's the one that sees MatchEnded
      const g = partidaDaMensagem(ev, F.matchGuid(data));
      if (g === null || !counted.has(g)) continue;
      const matchId = ctx.matchIdForGuid(g);
      if (matchId === undefined) continue;
      const s = stateOf(matchId);
      s.seq++;
      if (ev === 'GoalReplayStart') {
        s.inReplay = true;
      } else if (ev === 'GoalReplayEnd') {
        s.inReplay = false;
      } else if (ev === 'UpdateState') {
        const clock = F.gameTime(data);
        s.clock = clock ?? s.clock;
        s.ot = F.isOvertime(data);
      } else if (ev === 'BallHit' && !s.inReplay) {
        const player = F.ballHitPlayer(data);
        const name = F.playerName(player);
        const team = F.playerTeam(player);
        const y = F.ballLocationY(data);
        if (name !== undefined && (team === 0 || team === 1) && y !== undefined) {
          touches.push({ matchId, seq: s.seq, playerKey: name, team, absY: Math.abs(y), gameTime: s.clock, overtime: s.ot });
        }
      } else if (ev === 'GoalScored') {
        const scorer = F.goalScorer(data);
        const name = F.playerName(scorer);
        const team = F.playerTeam(scorer);
        if (name && (team === 0 || team === 1)) {
          // Scorer.Name empty = replay echo (same filter used in scan-bump.mjs / stat-event-interpreter)
          goals.push({ matchId, seq: s.seq, team, gameTime: s.clock, overtime: s.ot });
        }
      }
    }
  }
  return { touches, goals };
}

export interface Sample {
  matchId: number;
  seq: number;
  playerKey: string;
  stratum: string;
  treatment: boolean;
  goal: boolean;
}

export type TreatmentPredicate = (t: Touch) => boolean;

function clockBucket(gameTime: number | null, overtime: boolean): string {
  if (overtime) return 'OT';
  if (gameTime === null) return '?';
  for (const { acima } of SFS.relogio) if (gameTime > acima) return `>${acima}`;
  return '0';
}

/** `bins - 1` boundaries that split `values` into ~equal-sized groups (quantiles). */
export function quantileBoundaries(values: number[], bins: number): number[] {
  if (values.length === 0 || bins <= 1) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (let i = 1; i < bins; i++) {
    // boundary = LAST element of the previous bin (binIndex uses "v > boundary" to
    // advance a bin, so a value AT the boundary stays in the lower bin — it needs to
    // be that bin's final index, not the next one's first).
    const idx = Math.floor((i / bins) * sorted.length) - 1;
    out.push(sorted[Math.max(0, Math.min(sorted.length - 1, idx))]);
  }
  return out;
}

function binIndex(v: number, boundaries: number[]): number {
  let i = 0;
  while (i < boundaries.length && v > boundaries[i]) i++;
  return i;
}

/**
 * A touch whose outcome window does NOT fit entirely in its own segment: regulation time
 * with less than `windowSeconds` of clock remaining. A goal that came later would land in
 * OT and the outcome check (`g.overtime !== t.overtime`) discards it — so this touch enters
 * the count with truncated exposure, always with Y=0 forced in the invisible slice. In OT
 * there's no mirror case: the clock counts up and the segment only ends at the goal (which
 * is the outcome itself).
 */
export function janelaTruncada(t: Touch, windowSeconds: number): boolean {
  return !t.overtime && t.gameTime !== null && t.gameTime < windowSeconds;
}

/**
 * Builds the stratified samples: for each touch, computes the outcome (a goal by the same
 * team within `windowSeconds`, strictly after) and the stratum (|Y| in pool quantiles ×
 * clock range). Touches with no known clock (gameTime null) are dropped — the window can't
 * be evaluated without it. Touches with a window truncated by the normal→OT boundary also
 * drop out (administrative censoring, applied IDENTICALLY to both arms): keeping partial
 * exposure deflates the outcome for whoever is at the boundary, and the bias is only
 * harmless if treatment and control are equally represented there — which is a hypothesis,
 * not a fact. How much treatment the censoring eats is a mandatory diagnostic:
 * `diagnosticoFronteiraOt`.
 */
export function buildSamples(
  touches: Touch[],
  goals: GoalEvent[],
  isTreatment: TreatmentPredicate,
  windowSeconds: number,
  yBins = 4,
): Sample[] {
  const boundaries = quantileBoundaries(touches.map((t) => t.absY), yBins);
  const goalsByMatch = new Map<number, GoalEvent[]>();
  for (const g of goals) {
    if (!goalsByMatch.has(g.matchId)) goalsByMatch.set(g.matchId, []);
    goalsByMatch.get(g.matchId)!.push(g);
  }

  const samples: Sample[] = [];
  for (const t of touches) {
    if (t.gameTime === null || janelaTruncada(t, windowSeconds)) continue;
    const touchGameTime = t.gameTime; // narrowed outside the closure below (TS doesn't propagate it in)
    const matchGoals = goalsByMatch.get(t.matchId) ?? [];
    const goal = matchGoals.some((g) => {
      if (g.team !== t.team || g.overtime !== t.overtime || g.seq <= t.seq || g.gameTime === null) return false;
      // regulation time counts DOWN (later = smaller value); overtime counts UP
      const elapsed = t.overtime ? g.gameTime - touchGameTime : touchGameTime - g.gameTime;
      return elapsed >= 0 && elapsed <= windowSeconds;
    });
    const stratum = `${binIndex(t.absY, boundaries)}|${clockBucket(t.gameTime, t.overtime)}`;
    samples.push({ matchId: t.matchId, seq: t.seq, playerKey: t.playerKey, stratum, treatment: isTreatment(t), goal });
  }
  return samples;
}

/** Above this, boundary censoring stops being a detail: the published estimand becomes
 *  "outside the last W seconds of regulation" and THIS HAS TO BE STATED alongside the
 *  number — it's exactly the slice of the game where a clear/a crossbar decides the match. */
export const FRONTEIRA_GATE = 0.03;

export interface FronteiraDiagnostico {
  tratamentoCensurado: number;
  tratamentoTotal: number;
  fracao: number;
  acimaDoGate: boolean;
}

/** How much of the TREATMENT arm the normal→OT boundary censoring eats. A diagnostic, not
 *  a verdict gate: the censoring already happened in `buildSamples` (in both arms). What
 *  this number decides is whether the cut needs to be DECLARED when the candidate is
 *  published (>3%). */
export function diagnosticoFronteiraOt(
  touches: Touch[],
  isTreatment: TreatmentPredicate,
  windowSeconds: number,
): FronteiraDiagnostico {
  let total = 0;
  let censurado = 0;
  for (const t of touches) {
    if (t.gameTime === null || !isTreatment(t)) continue;
    total++;
    if (janelaTruncada(t, windowSeconds)) censurado++;
  }
  const fracao = total > 0 ? censurado / total : 0;
  return { tratamentoCensurado: censurado, tratamentoTotal: total, fracao, acimaDoGate: fracao > FRONTEIRA_GATE };
}

export interface StandardizedRates {
  treatment: number; // P(goal|treatment)
  control: number; // P(goal|control), standardized to the treatment's stratum distribution
  nTreatment: number; // treatment mass actually used in the comparison
  nTreatmentExcluded: number; // treatment mass in strata WITHOUT a paired control (no estimate — diagnostic)
}

/**
 * Direct standardization (g-computation): only strata with BOTH treatment and control
 * enter the comparison (otherwise the treatment rate carries mass with no paired
 * counterpart, biasing the lift). `control` is each stratum's control rate WEIGHTED by
 * that stratum's TREATMENT mass — that's what makes the control "look like" the treatment
 * in |Y|/clock.
 */
export function standardizedRates(samples: Sample[]): StandardizedRates {
  const strata = new Map<string, { tN: number; tGoal: number; cN: number; cGoal: number }>();
  for (const s of samples) {
    let e = strata.get(s.stratum);
    if (!e) {
      e = { tN: 0, tGoal: 0, cN: 0, cGoal: 0 };
      strata.set(s.stratum, e);
    }
    if (s.treatment) {
      e.tN++;
      if (s.goal) e.tGoal++;
    } else {
      e.cN++;
      if (s.goal) e.cGoal++;
    }
  }
  let tN = 0;
  let tGoal = 0;
  let wC = 0;
  let excluded = 0;
  for (const e of strata.values()) {
    if (e.tN > 0 && e.cN > 0) {
      tN += e.tN;
      tGoal += e.tGoal;
      wC += e.tN * (e.cGoal / e.cN);
    } else {
      excluded += e.tN;
    }
  }
  return {
    treatment: tN > 0 ? tGoal / tN : NaN,
    control: tN > 0 ? wC / tN : NaN,
    nTreatment: tN,
    nTreatmentExcluded: excluded,
  };
}

export function lift(rates: StandardizedRates): number {
  return rates.control > 0 ? rates.treatment / rates.control : NaN;
}

/**
 * Lift of ONE resampled replica (bootstrap or permutation), or `null` when the replica
 * **isn't a lift**: no paired mass, or no goal in EITHER arm (0/0 is evidence of nothing,
 * and counting it would kill a good candidate for lack of data).
 *
 * A replica with **a standardized control with no goal** is worth **`Infinity`** — it's the
 * scale's most extreme value, and infinity here is DATA, not garbage. Discarding it (what
 * `lift()` used to induce, returning `NaN`) truncated the upper tail and biased both p and
 * the 95% CI in the SAME direction: toward approval. Found by QA on 08/14 in the
 * permutation null; the same disease was in the bootstrap. One function for both paths, on
 * purpose — the hole came from having two copies of the same invariant.
 */
function liftDaReplica(rep: Sample[]): number | null {
  const r = standardizedRates(rep);
  if (!(r.nTreatment > 0) || (r.treatment === 0 && r.control === 0)) return null;
  return r.control > 0 ? r.treatment / r.control : Infinity;
}

/** Deterministic PRNG (mulberry32) — only for reproducible bootstrap/permutation in tests. */
export function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BootstrapResult {
  ci95: [number, number];
  median: number;
  B: number; // USABLE replicas (only 0/0 and unpaired-mass ones drop) — gate in BOOTSTRAP_USAVEL_MINIMO
}

/** 95% CI of the lift via PER-MATCH bootstrap (cluster): resample match_id, not loose
 *  touches — touches from the same match share context (map, opponent, luck). */
export function bootstrapLiftCI(samples: Sample[], B = 2000, rng: () => number = Math.random): BootstrapResult {
  const byMatch = new Map<number, Sample[]>();
  for (const s of samples) {
    if (!byMatch.has(s.matchId)) byMatch.set(s.matchId, []);
    byMatch.get(s.matchId)!.push(s);
  }
  const matchIds = [...byMatch.keys()];
  if (matchIds.length === 0) return { ci95: [NaN, NaN], median: NaN, B: 0 };
  const lifts: number[] = [];
  for (let b = 0; b < B; b++) {
    const rep: Sample[] = [];
    for (let i = 0; i < matchIds.length; i++) {
      rep.push(...byMatch.get(matchIds[Math.floor(rng() * matchIds.length)])!);
    }
    const l = liftDaReplica(rep);
    if (l !== null) lifts.push(l);
  }
  lifts.sort((a, b) => a - b);
  const at = (p: number) => lifts[Math.min(lifts.length - 1, Math.floor(p * lifts.length))] ?? NaN;
  return { ci95: [at(0.025), at(0.975)], median: at(0.5), B: lifts.length };
}

export interface PermutationResult {
  pValue: number;
  nullMedianLift: number;
  B: number; // USABLE replicas (only 0/0 and unpaired-mass ones drop) — can be < the requested B
}

/** Permutation null (the standard gate for every derived detector): circularly shifts the
 *  treatment LABEL within each player's touch sequence in EACH match — preserves how many
 *  touches each one made and the match's goal rate, breaking only the temporal link
 *  between "this touch was treatment" and "a goal followed". */
export function permutationNull(
  samples: Sample[],
  observedLift: number,
  B = 1000,
  rng: () => number = Math.random,
): PermutationResult {
  const groups = new Map<string, Sample[]>();
  for (const s of samples) {
    const key = `${s.matchId}\0${s.playerKey}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(s);
  }
  for (const g of groups.values()) g.sort((a, b) => a.seq - b.seq);

  const logObs = Math.log(observedLift);
  const nulls: number[] = [];
  for (let b = 0; b < B; b++) {
    const rep: Sample[] = [];
    for (const g of groups.values()) {
      const offset = Math.floor(rng() * g.length);
      for (let i = 0; i < g.length; i++) rep.push({ ...g[i], treatment: g[(i + offset) % g.length].treatment });
    }
    const l = liftDaReplica(rep);
    if (l !== null) nulls.push(l);
  }
  nulls.sort((a, b) => a - b);
  const nullMedianLift = nulls[Math.floor(0.5 * nulls.length)] ?? NaN;
  // comparison NEGATED on purpose: ±Infinity (and any future NaN) falls on the EXTREME
  // side with no special case or clamp — unknown ⇒ extreme ⇒ larger p ⇒ conservative.
  const extreme = Number.isFinite(logObs)
    ? nulls.filter((x) => !(Math.abs(Math.log(x)) < Math.abs(logObs))).length
    : nulls.length;
  // Monte Carlo p with +1 correction (Phipson & Smyth 2010): raw `extreme/B` can produce
  // ZERO, which claims "impossible under the null" from only B replicas — anticonservative
  // and false. (1+extreme)/(1+B) has an exact level; the price is the 1/(1+B) floor, which
  // is exactly what forces B to be large enough to reach α (see PERMUTACAO_B_MINIMO).
  return { pValue: nulls.length > 0 ? (1 + extreme) / (1 + nulls.length) : NaN, nullMedianLift, B: nulls.length };
}

/** Treatment mass in strata with no paired control (a positivity violation — you can't
 *  standardize what has no counterpart), as a fraction of TOTAL observed treatment. Above
 *  the gate, the verdict is NO-SUPPORT — not the same as "doesn't enter": "doesn't enter"
 *  says the effect was measured and isn't robust; NO-SUPPORT says a good chunk of the
 *  treatment was never even measured. Treating both as "doesn't enter" kills a good
 *  candidate for lack of data, not for evidence against it (found in the 2026-08-13
 *  review). */
export const POSITIVITY_GATE = 0.05;

/**
 * PRE-REGISTERED α for the permutation null (two-tailed on |log lift|). Chosen BEFORE any
 * real candidate ran — this is the commit that dates the QA. Rationale (recorded in an
 * internal decision from 08/14 on the permutation/alpha gate):
 *  - 0.01, not 0.05, because the candidate queue is a FAMILY (crossbar, connected demo,
 *    center, clear, bump, kickoff, 50/50 ...): at 5%, ~1 in 20 null candidates gets into
 *    the score by luck, and a wrong weight in the score is expensive to pull back out
 *    later (recompute + version).
 *  - the cost in power is low: n is tens of thousands of touches, and the gate that
 *    actually bites is the mass budget, not significance.
 *  - the 95% CI and p are required TOGETHER (conjunction), so the effective α is even
 *    lower than 0.01 — on purpose: a deliberate asymmetry against false positives.
 */
export const ALPHA_PERMUTACAO = 0.01;

/** Minimum replicas for p to be able to reach α: with the +1 correction the smallest
 *  possible p is 1/(1+B), so B ≥ 1/α − 1 = 99 is the mathematical floor; 200 gives margin
 *  (a single extreme null still leaves p = 2/201 ≈ 0.01). Below that the test CANNOT
 *  reject — and a test that can't reject can't approve either: verdict NO-SUPPORT, never
 *  'entra'. */
export const PERMUTACAO_B_MINIMO = 200;

/** Minimum fraction of bootstrap replicas that must be USABLE for the 95% CI to be valid.
 *  The CI is a PERCENTILE interval: it lives in the 2.5% tails, so a discarded replica
 *  doesn't vanish "from the middle" — it eats exactly the tip that decides. At 99%, the
 *  discard rate sits an order of magnitude below the estimated tail mass. The permutation
 *  null does NOT use this rule: there p is a proportion over the usable ones (robust to
 *  discards) and the floor is absolute, `PERMUTACAO_B_MINIMO`. Different statistics,
 *  different sensitivities, different rules. */
export const BOOTSTRAP_USAVEL_MINIMO = 0.99;

export type EvidenceOutcome = 'entra' | 'nao-entra' | 'sem-suporte';

export interface EvidenceVerdict {
  n: { treatment: number; control: number; treatmentExcluded: number };
  rate: { treatment: number; control: number };
  lift: number;
  ci95: [number, number];
  bootstrapB: number; // USABLE replicas for the 95% CI (gate: ≥ BOOTSTRAP_USAVEL_MINIMO of the requested B)
  // 'entra': 95% CI excludes 1 AND p ≤ α · 'sem-suporte': positivity, permutation or CI without support
  veredito: EvidenceOutcome;
  permutation: PermutationResult;
}

/** Full pre-registered verdict: standardizes, runs the per-match bootstrap and the
 *  permutation null. Gates in series: NO-SUPPORT (positivity violated OR insufficient
 *  permutation replicas) is checked FIRST; 'entra' requires BOTH proofs — the lift's 95%
 *  CI excluding 1 (effect size) AND p ≤ ALPHA_PERMUTACAO (the effect stands out from the
 *  null). One without the other is 'nao-entra': a tight CI with a high p is sample
 *  structure, not signal. */
export function evidenceVerdict(
  samples: Sample[],
  opts: { B?: number; permutationB?: number; rng?: () => number } = {},
): EvidenceVerdict {
  const rng = opts.rng ?? Math.random;
  const rates = standardizedRates(samples);
  const l = lift(rates);
  const boot = bootstrapLiftCI(samples, opts.B ?? 2000, rng);
  const perm = permutationNull(samples, l, opts.permutationB ?? 1000, rng);
  const nTreatmentTotal = samples.filter((s) => s.treatment).length;
  const excludedFraction = nTreatmentTotal > 0 ? rates.nTreatmentExcluded / nTreatmentTotal : 0;
  // A CI with an infinite tip is still a CI: [1.4, ∞] excludes 1 just as well as [1.4, 2.1]
  // — "could be huge" isn't doubt about the signal. No `Number.isFinite` here: Infinity
  // compares correctly on both sides (∞ > 1 is true, ∞ < 1 is false) and NaN fails on its
  // own (any comparison with NaN is false). Less code and more correct than the guard that
  // used to be here.
  const entraCI = boot.ci95[0] > 1 || boot.ci95[1] < 1;
  const permDecide = perm.B >= PERMUTACAO_B_MINIMO && Number.isFinite(perm.pValue);
  const entraP = permDecide && perm.pValue <= ALPHA_PERMUTACAO;
  const semSuporte =
    excludedFraction > POSITIVITY_GATE || // positivity: treatment with no paired counterpart
    !permDecide || // permutation without enough replicas to reach α
    boot.B < BOOTSTRAP_USAVEL_MINIMO * (opts.B ?? 2000) || // 95% CI with the tail eaten away
    !Number.isFinite(boot.ci95[0]); // fully degenerate CI ([∞,∞] or [NaN,NaN]): risk of
  // control ~zero in every replica ⇒ the estimand's DENOMINATOR doesn't exist. Not measured.
  const veredito: EvidenceOutcome = semSuporte ? 'sem-suporte' : entraCI && entraP ? 'entra' : 'nao-entra';
  return {
    n: { treatment: nTreatmentTotal, control: samples.length - nTreatmentTotal, treatmentExcluded: rates.nTreatmentExcluded },
    rate: { treatment: rates.treatment, control: rates.control },
    lift: l,
    ci95: boot.ci95,
    bootstrapB: boot.B,
    veredito,
    permutation: perm,
  };
}

function runCli(): void {
  const dataDir = env.dataDir();
  const db = abrirBancoPrincipal(dataDir);
  const rawDir = path.join(dataDir, 'raw');

  const numArg = (name: string, def: number): number => {
    const a = process.argv.find((x) => x.startsWith(`--${name}=`));
    return a ? Number(a.slice(name.length + 3)) : def;
  };
  const windowSeconds = numArg('window', 10);
  const yBins = numArg('bins', 4);
  const B = numArg('B', 2000);
  const seedArg = process.argv.find((x) => x.startsWith('--seed='));
  const rng = seedArg ? seededRng(Number(seedArg.slice(7))) : Math.random;

  // No real candidate is registered here — this module is governance only; the real
  // detector belongs to another squad (crossbar, demo). Marking 1 in every N touches
  // as "treatment" isn't any gameplay hypothesis — it's just proof that the pipe runs
  // end-to-end on real raws and produces a sensible verdict (lift ~1, permutation null
  // doesn't reject). ponytail: swap for a real TreatmentPredicate when those candidates land here.
  const SELF_TEST_EVERY_N = 5;
  const isTreatment: TreatmentPredicate = (t) => t.seq % SELF_TEST_EVERY_N === 0;

  console.log(`reading raws from ${rawDir}...`);
  const { touches, goals } = extractFromRaws(db, rawDir);
  console.log(`touches (BallHit) extracted: ${touches.length} · goals: ${goals.length}`);
  if (touches.length === 0) {
    console.log('no touches — nothing to evaluate (empty raws or no matches that count).');
    return;
  }

  const samples = buildSamples(touches, goals, isTreatment, windowSeconds, yBins);
  const verdict = evidenceVerdict(samples, { B, rng });
  const fronteira = diagnosticoFronteiraOt(touches, isTreatment, windowSeconds);

  console.log(`\nsamples: ${samples.length} (treatment=${verdict.n.treatment}, control=${verdict.n.control})`);
  console.log(`treatment mass in strata with no paired control (outside the estimate): ${verdict.n.treatmentExcluded}`);
  console.log(
    `normal→OT boundary (truncated window, censored in BOTH arms): ` +
      `${fronteira.tratamentoCensurado}/${fronteira.tratamentoTotal} of treatment = ` +
      `${(100 * fronteira.fracao).toFixed(2)}%` +
      (fronteira.acimaDoGate
        ? ` — ABOVE the ${(100 * FRONTEIRA_GATE).toFixed(0)}% gate: the published estimand IS "outside the ` +
          `last ${windowSeconds}s of regulation" and that has to be written alongside the number`
        : ' — within the gate'),
  );
  console.log(
    `\ngoal rate in ${windowSeconds}s — treatment=${(100 * verdict.rate.treatment).toFixed(2)}% ` +
      `· standardized control=${(100 * verdict.rate.control).toFixed(2)}%`,
  );
  console.log(
    `lift = ${verdict.lift.toFixed(3)} · per-match bootstrap 95% CI (${verdict.bootstrapB}/${B} usable replicas) = ` +
      `[${verdict.ci95[0].toFixed(3)}, ${verdict.ci95[1].toFixed(3)}]`,
  );
  console.log(
    `permutation null (circular shift per player, B=${verdict.permutation.B}): ` +
      `null median=${verdict.permutation.nullMedianLift.toFixed(3)} · p=${verdict.permutation.pValue.toFixed(4)} ` +
      `(pre-registered α=${ALPHA_PERMUTACAO})`,
  );
  const veredictoLabel: Record<EvidenceOutcome, string> = {
    entra: `ENTERS (95% CI excludes 1 AND p ≤ ${ALPHA_PERMUTACAO})`,
    'nao-entra': `DOESN'T ENTER (95% CI includes 1 and/or p > ${ALPHA_PERMUTACAO} — effect measured, not robust)`,
    'sem-suporte':
      `NO SUPPORT (mass with no paired control > ${(100 * POSITIVITY_GATE).toFixed(0)}% of treatment, ` +
      `permutation with fewer than ${PERMUTACAO_B_MINIMO} usable replicas, or bootstrap with fewer than ` +
      `${(100 * BOOTSTRAP_USAVEL_MINIMO).toFixed(0)}% usable replicas / degenerate CI — ` +
      `not "doesn't enter", it's insufficient data)`,
  };
  console.log(`VERDICT: ${veredictoLabel[verdict.veredito]}`);

  // mass budget + elasticity, from the current anchors. DIFFERENT UNITS (a
  // finding from the 08/14 QA): `massaRelativa` expects raw/MINUTE; `elasticidade`
  // expects weight PER EVENT (pesoUnitario, same unit as SFS.base.*). Error from the
  // 2026-08-13 review: passing the raw weight as if it were already the rate. The correct
  // math is weight/event × OBSERVED events/min; here it's purely illustrative (a real
  // candidate brings its own measured rate, not this one).
  const EXEMPLO_PESO_POR_EVENTO = SFS.base.demo; // reuses an already-calibrated weight, illustrative
  const EXEMPLO_EVENTOS_POR_MIN = 1.28; // illustrative rate — NOT measured for this candidate
  const contribRawPorMin = EXEMPLO_PESO_POR_EVENTO * EXEMPLO_EVENTOS_POR_MIN;
  console.log(
    `\n## mass budget (illustrative example: weight=${EXEMPLO_PESO_POR_EVENTO}/event × ` +
      `${EXEMPLO_EVENTOS_POR_MIN}/min ≈ ${contribRawPorMin.toFixed(1)} raw/min, gate ≤15%)`,
  );
  console.log(
    `relative mass = ${(100 * massaRelativa(contribRawPorMin)).toFixed(1)}% of the median raw → ` +
      `${dentroDoOrcamento(contribRawPorMin) ? 'within' : 'ABOVE'} the gate`,
  );
  console.log(`elasticity: ${elasticidade(EXEMPLO_PESO_POR_EVENTO).toFixed(2)} events/min buy +0.5 score`);
}

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) runCli();
