// server/test/sfs-evidence.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.js';
import {
  ALPHA_PERMUTACAO,
  BOOTSTRAP_USAVEL_MINIMO,
  bootstrapLiftCI,
  buildSamples,
  diagnosticoFronteiraOt,
  evidenceVerdict,
  extractFromRaws,
  janelaTruncada,
  permutationNull,
  quantileBoundaries,
  seededRng,
  standardizedRates,
  type GoalEvent,
  type Sample,
  type Touch,
} from '../src/sfs-evidence.js';

function makeRaw(dir: string, msgs: object[]): void {
  fs.writeFileSync(
    path.join(dir, 'session-1.raw.json'),
    msgs
      .map((m) => JSON.stringify({ Event: (m as { Event: string }).Event, Data: JSON.stringify((m as { Data: object }).Data) }))
      .join(''),
  );
}

describe('extractFromRaws', () => {
  it("extracts touches and goals only from matches that COUNT, with the last UpdateState's clock", () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfsev-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-08-13')").run();
    db.prepare(
      `INSERT INTO matches (id, session_id, started_at, ended_at, match_guid, team0_score, team1_score)
       VALUES (1, 1, '2026-08-13T00:00:00Z', '2026-08-13T00:05:00Z', 'G1', 1, 0)`,
    ).run();
    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 100 }, Players: [] } },
      { Event: 'BallHit', Data: { MatchGuid: 'G1', Players: [{ Name: 'A', TeamNum: 0 }], Ball: { Location: { X: 0, Y: -1000, Z: 100 } } } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 95 }, Players: [] } },
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', Scorer: { Name: 'A', TeamNum: 0 } } },
      // replay echo (empty Scorer) — must not become a second goal
      { Event: 'GoalReplayStart', Data: {} },
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', Scorer: { Name: '' } } },
      { Event: 'GoalReplayEnd', Data: {} },
    ]);
    const { touches, goals } = extractFromRaws(db, dir);
    expect(touches).toHaveLength(1);
    expect(touches[0]).toMatchObject({ matchId: 1, team: 0, absY: 1000, gameTime: 100, overtime: false, playerKey: 'A' });
    expect(goals).toHaveLength(1);
    expect(goals[0]).toMatchObject({ matchId: 1, team: 0, gameTime: 95 });
  });

  it('ignores matches that do not COUNT (tie, no end, no guid)', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfsev2-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-08-13')").run();
    db.prepare(
      `INSERT INTO matches (id, session_id, started_at, ended_at, match_guid, team0_score, team1_score)
       VALUES (1, 1, '2026-08-13T00:00:00Z', '2026-08-13T00:05:00Z', 'G-empate', 1, 1)`,
    ).run();
    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G-empate' } },
      { Event: 'BallHit', Data: { MatchGuid: 'G-empate', Players: [{ Name: 'A', TeamNum: 0 }], Ball: { Location: { X: 0, Y: 500, Z: 0 } } } },
    ]);
    const { touches, goals } = extractFromRaws(db, dir);
    expect(touches).toHaveLength(0);
    expect(goals).toHaveLength(0);
  });
});

describe('quantileBoundaries', () => {
  it('splits into ~equal-sized bins', () => {
    const bs = quantileBoundaries([1, 2, 3, 4, 5, 6, 7, 8], 4);
    expect(bs).toHaveLength(3);
    expect(bs).toEqual([2, 4, 6]);
  });
  it('empty list or 1 bin: no boundaries', () => {
    expect(quantileBoundaries([], 4)).toEqual([]);
    expect(quantileBoundaries([1, 2, 3], 1)).toEqual([]);
  });
});

describe('buildSamples (pre-registered outcome: a goal by the same team, in the window, after)', () => {
  const touches: Touch[] = [
    { matchId: 1, seq: 1, playerKey: 'A', team: 0, absY: 1000, gameTime: 100, overtime: false },
    { matchId: 1, seq: 2, playerKey: 'B', team: 1, absY: 1000, gameTime: 100, overtime: false },
  ];
  it('counts a goal by the same team within the window, strictly after', () => {
    const goals: GoalEvent[] = [{ matchId: 1, seq: 3, team: 0, gameTime: 95, overtime: false }]; // 5s after A's touch
    const samples = buildSamples(touches, goals, (t) => t.playerKey === 'A', 10);
    const a = samples.find((s) => s.playerKey === 'A')!;
    const b = samples.find((s) => s.playerKey === 'B')!;
    expect(a.treatment).toBe(true);
    expect(a.goal).toBe(true);
    expect(b.treatment).toBe(false);
    expect(b.goal).toBe(false); // wrong team
  });
  it('a goal outside the window does not count', () => {
    const goals: GoalEvent[] = [{ matchId: 1, seq: 3, team: 0, gameTime: 50, overtime: false }]; // 50s later
    const samples = buildSamples(touches, goals, () => false, 10);
    expect(samples.every((s) => !s.goal)).toBe(true);
  });
  it('a goal BEFORE the touch (lower seq) does not count, even with the clock within the window', () => {
    const goals: GoalEvent[] = [{ matchId: 1, seq: 0, team: 0, gameTime: 100, overtime: false }];
    const samples = buildSamples(touches, goals, () => false, 10);
    expect(samples.every((s) => !s.goal)).toBe(true);
  });
  it("a touch with no known clock is dropped (can't evaluate the window)", () => {
    const semRelogio: Touch[] = [{ matchId: 1, seq: 1, playerKey: 'A', team: 0, absY: 1000, gameTime: null, overtime: false }];
    expect(buildSamples(semRelogio, [], () => true, 10)).toHaveLength(0);
  });
});

describe('normal→OT boundary (a follow-up from an earlier QA)', () => {
  const naFronteira: Touch = { matchId: 1, seq: 1, playerKey: 'A', team: 0, absY: 1000, gameTime: 4, overtime: false };
  const folgado: Touch = { matchId: 1, seq: 2, playerKey: 'A', team: 0, absY: 1000, gameTime: 100, overtime: false };
  const emOt: Touch = { matchId: 1, seq: 3, playerKey: 'A', team: 0, absY: 1000, gameTime: 4, overtime: true };

  it('janelaTruncada: only regulation time with remaining clock < window (OT counts up, never truncates)', () => {
    expect(janelaTruncada(naFronteira, 10)).toBe(true);
    expect(janelaTruncada(folgado, 10)).toBe(false);
    expect(janelaTruncada(emOt, 10)).toBe(false);
    // a clock EXACTLY equal to the window still fits (a goal at 0:00 is observable)
    expect(janelaTruncada({ ...naFronteira, gameTime: 10 }, 10)).toBe(false);
  });

  it('buildSamples censors the truncated-window touch in BOTH arms', () => {
    const samples = buildSamples([naFronteira, folgado, emOt], [], (t) => t.seq === 1, 10);
    expect(samples.map((s) => s.seq)).toEqual([2, 3]); // the one at the boundary vanished
  });

  it('the diagnostic measures the censored fraction of TREATMENT and flags the 3% gate', () => {
    const tudoTratamento = () => true;
    const puro = diagnosticoFronteiraOt([folgado, emOt], tudoTratamento, 10);
    expect(puro).toMatchObject({ tratamentoCensurado: 0, tratamentoTotal: 2, fracao: 0, acimaDoGate: false });

    const sujo = diagnosticoFronteiraOt([naFronteira, folgado], tudoTratamento, 10);
    expect(sujo).toMatchObject({ tratamentoCensurado: 1, tratamentoTotal: 2, fracao: 0.5, acimaDoGate: true });

    // only the treatment arm counts: a control touch at the boundary doesn't inflate the diagnostic
    const soControle = diagnosticoFronteiraOt([naFronteira, folgado], (t) => t.seq === 2, 10);
    expect(soControle).toMatchObject({ tratamentoCensurado: 0, tratamentoTotal: 1, acimaDoGate: false });
  });
});

describe('standardizedRates (direct standardization by stratum)', () => {
  it("standardizes the control to the treatment's stratum distribution; excludes a stratum with no counterpart", () => {
    const samples: Sample[] = [
      { matchId: 1, seq: 1, playerKey: 'p', stratum: 's1', treatment: true, goal: true },
      { matchId: 1, seq: 2, playerKey: 'p', stratum: 's1', treatment: true, goal: false },
      { matchId: 1, seq: 3, playerKey: 'p', stratum: 's1', treatment: false, goal: true },
      { matchId: 1, seq: 4, playerKey: 'p', stratum: 's1', treatment: false, goal: false },
      { matchId: 1, seq: 5, playerKey: 'p', stratum: 's2', treatment: true, goal: true }, // s2 has no control
    ];
    const r = standardizedRates(samples);
    expect(r.nTreatment).toBe(2); // only s1 counts (s2 has no paired control)
    expect(r.nTreatmentExcluded).toBe(1);
    expect(r.treatment).toBeCloseTo(0.5);
    expect(r.control).toBeCloseTo(0.5);
  });
});

/** N matches, each with 4 treatment samples and 4 control samples (same stratum 's'),
 *  goal counts given per match — never 0 goals in control (avoids an undefined lift:
 *  see `lift()`, which returns NaN when the standardized control rate is exactly 0). */
function makeMatches(spec: { tGoal: number; cGoal: number }[]): Sample[] {
  const samples: Sample[] = [];
  spec.forEach((sp, idx) => {
    const matchId = idx + 1;
    for (let i = 0; i < 4; i++) {
      samples.push({ matchId, seq: i, playerKey: `p${matchId}`, stratum: 's', treatment: true, goal: i < sp.tGoal });
    }
    for (let i = 0; i < 4; i++) {
      samples.push({ matchId, seq: 4 + i, playerKey: `p${matchId}`, stratum: 's', treatment: false, goal: i < sp.cGoal });
    }
  });
  return samples;
}

describe('bootstrap: deterministic with a seed', () => {
  // rates vary from match to match (never cGoal=0) — the match_id resample matters.
  const heterog = makeMatches([
    { tGoal: 4, cGoal: 1 },
    { tGoal: 3, cGoal: 2 },
    { tGoal: 4, cGoal: 1 },
    { tGoal: 2, cGoal: 2 },
    { tGoal: 3, cGoal: 1 },
  ]);

  it('bootstrapLiftCI: same seed → same 95% CI byte-for-byte', () => {
    const r1 = bootstrapLiftCI(heterog, 500, seededRng(42));
    const r2 = bootstrapLiftCI(heterog, 500, seededRng(42));
    expect(r1).toEqual(r2);
  });
  it('permutationNull: same seed → same result byte-for-byte', () => {
    const r1 = permutationNull(heterog, 3, 300, seededRng(7));
    const r2 = permutationNull(heterog, 3, 300, seededRng(7));
    expect(r1).toEqual(r2);
  });
});

/** Matches where the treatment label is CONSTANT within a player: half the players only
 *  ever touch "treatment" (and always score), the other half only ever touch "control"
 *  (25%). The aggregate lift is 4 and the 95% CI collapses to [4,4] — but the circular
 *  shift of the label WITHIN a player is the identity, so EVERY null replica reproduces
 *  the same 4: the "effect" is a player trait, not the play's. It's exactly the artifact
 *  the gate exists to catch, and the 95% CI alone doesn't catch it. */
function makeStructuralLift(nPairs: number): Sample[] {
  const samples: Sample[] = [];
  for (let m = 1; m <= nPairs; m++) {
    for (let i = 0; i < 4; i++) {
      samples.push({ matchId: m, seq: i, playerKey: `t${m}`, stratum: 's', treatment: true, goal: true });
    }
    for (let i = 0; i < 4; i++) {
      samples.push({ matchId: nPairs + m, seq: i, playerKey: `c${m}`, stratum: 's', treatment: false, goal: i < 1 });
    }
  }
  return samples;
}

describe('bootstrapLiftCI: a goalless control is an INFINITE lift, not garbage (sibling of the QA finding)', () => {
  // a single match ⇒ EVERY bootstrap replica is itself: treatment scores, control doesn't.
  const semControle: Sample[] = [
    { matchId: 1, seq: 0, playerKey: 'p', stratum: 's', treatment: true, goal: true },
    { matchId: 1, seq: 1, playerKey: 'p', stratum: 's', treatment: false, goal: false },
  ];

  it('the replica enters the CI as Infinity instead of vanishing from the upper tail', () => {
    const r = bootstrapLiftCI(semControle, 200, seededRng(1));
    expect(r.B).toBe(200); // before: 0 — the 200 replicas were silently discarded
    expect(r.ci95).toEqual([Infinity, Infinity]); // before: [NaN, NaN]
  });

  it("a fully degenerate CI ([∞,∞]) is NO-SUPPORT: the estimand's denominator does not exist", () => {
    const v = evidenceVerdict(semControle, { B: 200, permutationB: 200, rng: seededRng(1) });
    expect(v.veredito).toBe('sem-suporte'); // never 'entra' with zero control risk
  });

  /** 6 matches, treatment scores every time in all of them; only the 6th has a CONTROL
   *  goal. A replica that doesn't draw the 6th (P = (5/6)^6 ≈ 33%) has a zero
   *  standardized control ⇒ infinite lift. Drawing k copies of it gives lift 24/k — in
   *  other words the possible values are {∞, 24, 12, 8, ...}: the 2.5th percentile lands
   *  on 8 by structure, not by seed luck. */
  function caudaInfinita(): Sample[] {
    const out: Sample[] = [];
    for (let m = 1; m <= 6; m++) {
      for (let i = 0; i < 4; i++) {
        out.push({ matchId: m, seq: i, playerKey: `p${m}`, stratum: 's', treatment: true, goal: true });
      }
      for (let i = 0; i < 4; i++) {
        out.push({ matchId: m, seq: 4 + i, playerKey: `p${m}`, stratum: 's', treatment: false, goal: m === 6 && i < 1 });
      }
    }
    return out;
  }

  it('a CI with an infinite upper tip still excludes 1 and counts as ENTERS', () => {
    const v = evidenceVerdict(caudaInfinita(), { B: 400, permutationB: 1000, rng: seededRng(42) });
    expect(v.bootstrapB).toBe(400); // no replica discarded
    expect(v.ci95).toEqual([8, Infinity]); // before: truncated tail ⇒ a finite, false upper tip
    expect(v.veredito).toBe('entra'); // "could be huge" isn't doubt about the SIGNAL
  });

  /** 6 matches and only the 6th has a goal in EITHER arm: 33% of replicas draw neither
   *  and end up 0/0 — not a lift, dropped from the count. The CI left over is [2,2]
   *  (every usable replicate has lift 2 by construction): tight, excludes 1, and still
   *  CANNOT approve. */
  function quaseSemGol(): Sample[] {
    const out: Sample[] = [];
    for (let m = 1; m <= 6; m++) {
      for (let i = 0; i < 4; i++) {
        out.push({ matchId: m, seq: i, playerKey: `p${m}`, stratum: 's', treatment: true, goal: m === 6 && i < 2 });
      }
      for (let i = 0; i < 4; i++) {
        out.push({ matchId: m, seq: 4 + i, playerKey: `p${m}`, stratum: 's', treatment: false, goal: m === 6 && i < 1 });
      }
    }
    return out;
  }

  it('a 0/0 replica drops from the count — and the usable-replica gate holds the verdict', () => {
    const v = evidenceVerdict(quaseSemGol(), { B: 400, permutationB: 1000, rng: seededRng(7) });
    expect(v.bootstrapB).toBeLessThan(BOOTSTRAP_USAVEL_MINIMO * 400);
    expect(v.ci95).toEqual([2, 2]); // a CI that excluded 1 and would approve on its own...
    expect(v.veredito).toBe('sem-suporte'); // ...but 1/3 of the bootstrap never existed: insufficient data
  });
});

describe('permutationNull: a degenerate replica is EXTREME, not garbage (QA finding, 08/14)', () => {
  // 1 player, 2 touches, 1 goal: only 2 circular shifts exist and BOTH are degenerate —
  // offset 0 puts the label on the touch with the goal (a standardized control with no
  // goal ⇒ infinite lift),
  // offset 1 puts it on the touch with no goal (treatment with no goal ⇒ lift 0). Both
  // are the maximum |log lift|: the correct p is 1, because there's no null LESS
  // extreme than what's observed here.
  const degenerado: Sample[] = [
    { matchId: 1, seq: 0, playerKey: 'p', stratum: 's', treatment: true, goal: true },
    { matchId: 1, seq: 1, playerKey: 'p', stratum: 's', treatment: false, goal: false },
  ];

  it('lift 0 and infinite lift both count as extreme ⇒ p = 1 and no replica drops from the denominator', () => {
    const r = permutationNull(degenerado, 4, 200, seededRng(1));
    expect(r.B).toBe(200); // before: half the replicas (the infinite-lift ones) vanished
    expect(r.pValue).toBe(1); // before: ~0.002 — the gate APPROVED the most degenerate data possible
  });

  it('a replica with no goal in EITHER arm (0/0) is not extreme — it is empty, and drops from the count', () => {
    const semGol = degenerado.map((s) => ({ ...s, goal: false }));
    const r = permutationNull(semGol, 4, 200, seededRng(1));
    expect(r.B).toBe(0);
    expect(r.pValue).toBeNaN(); // ⇒ evidenceVerdict falls to 'sem-suporte', which is the correct verdict
  });
});

describe('evidenceVerdict', () => {
  // CONTRACT NOTE (08/14): `permutationB` went from 100 to 1000 in these cases because
  // the verdict started REQUIRING the permutation's p (α=0.01). At B=100 the smallest
  // reachable p is 1/101 ≈ 0.0099 — the test couldn't reject the null even with an
  // infinite effect, which is why B < PERMUTACAO_B_MINIMO now falls to 'sem-suporte'
  // (case tested below).
  // This isn't a test loosened to pass: it's the minimum replica count the new method requires.
  it('a strong, consistent effect across IDENTICAL matches: the 95% CI collapses to a point, excludes 1, and the null rejects', () => {
    // 6 matches with the SAME composition (treatment 100%, control 25%): any match_id
    // resample reproduces the same aggregate proportion — the 95% CI becomes a point,
    // with no dependence on seed luck. Deliberately extreme scenario to keep the test
    // non-flaky.
    const strong = makeMatches(Array(6).fill({ tGoal: 4, cGoal: 1 }));
    const v = evidenceVerdict(strong, { B: 200, permutationB: 1000, rng: seededRng(42) });
    expect(v.lift).toBeCloseTo(4); // 100% / 25%
    expect(v.ci95).toEqual([4, 4]);
    expect(v.permutation.pValue).toBeLessThanOrEqual(ALPHA_PERMUTACAO);
    expect(v.veredito).toBe('entra');
  });
  it('no effect (treatment and control at the same rate): does not enter', () => {
    const noEffect = makeMatches(Array(6).fill({ tGoal: 2, cGoal: 2 }));
    const v = evidenceVerdict(noEffect, { B: 200, permutationB: 1000, rng: seededRng(42) });
    expect(v.lift).toBeCloseTo(1);
    expect(v.veredito).toBe('nao-entra');
  });
  it("p FAILS a lift with a spotless 95% CI: a structural effect between players, not the play's", () => {
    const estrutural = makeStructuralLift(6);
    const v = evidenceVerdict(estrutural, { B: 200, permutationB: 1000, rng: seededRng(42) });
    expect(v.lift).toBeCloseTo(4);
    expect(v.ci95).toEqual([4, 4]); // 95% CI excludes 1 comfortably — under the old criterion, this ENTERED
    expect(v.permutation.pValue).toBe(1); // every null reproduces what's observed
    expect(v.veredito).toBe('nao-entra');
  });
  it('p is never 0 (Monte Carlo +1 correction): floor = 1/(1+B)', () => {
    const strong = makeMatches(Array(6).fill({ tGoal: 4, cGoal: 1 }));
    const v = evidenceVerdict(strong, { B: 50, permutationB: 500, rng: seededRng(1) });
    expect(v.permutation.pValue).toBeGreaterThanOrEqual(1 / (1 + v.permutation.B));
    expect(v.permutation.pValue).toBeGreaterThan(0);
  });
  it('permutation with insufficient replicas to reach α: no-support, never "entra"', () => {
    const strong = makeMatches(Array(6).fill({ tGoal: 4, cGoal: 1 }));
    const v = evidenceVerdict(strong, { B: 200, permutationB: 50, rng: seededRng(42) });
    expect(v.ci95).toEqual([4, 4]); // the effect is still there
    expect(v.veredito).toBe('sem-suporte'); // but the test couldn't reject ⇒ can't approve
  });
  it('positivity violated (>5% of treatment with no paired control): no-support, not "does not enter"', () => {
    // 6 matches identical to the "strong effect" test (treatment 100%/control 25%,
    // would enter), + a treatment-only stratum with enough mass to blow past the 5% gate.
    const strong = makeMatches(Array(6).fill({ tGoal: 4, cGoal: 1 }));
    const orfao: Sample[] = Array.from({ length: 4 }, (_, i) => ({
      matchId: 100,
      seq: i,
      playerKey: 'orfao',
      stratum: 'sem-controle',
      treatment: true,
      goal: true,
    }));
    const v = evidenceVerdict([...strong, ...orfao], { B: 200, permutationB: 1000, rng: seededRng(42) });
    expect(v.n.treatmentExcluded).toBe(4);
    expect(v.veredito).toBe('sem-suporte');
  });
});
