// server/test/statfeed-score.test.ts
import { describe, expect, it } from 'vitest';
import {
  accumulateRaw,
  alavancaGol,
  alavancaSave,
  impactoDe,
  liveNota,
  notaOf,
  scoreMatchEvents,
  type SfsRow,
} from '../src/statfeed-score.js';
import { SFS } from '../src/statfeed-score-config.js';

const base = { gameTime: 200, overtime: false, t0: 0, t1: 0 };

describe('alavancaGol (situation × clock, cap 3.0)', () => {
  it('tiebreak with plenty of clock left: 1.4 × 1.0', () => {
    expect(alavancaGol({ ...base, team: 0 })).toBeCloseTo(1.4);
  });
  it('tiebreak with 15s left: 1.4 × 1.5', () => {
    expect(alavancaGol({ ...base, team: 0, gameTime: 15 })).toBeCloseTo(2.1);
  });
  it('clock at zero: 1.4 × 2.0', () => {
    expect(alavancaGol({ ...base, team: 0, gameTime: 0 })).toBeCloseTo(2.8);
  });
  it('overtime hits the cap: min(1.4 × 2.2, 3.0)', () => {
    expect(alavancaGol({ ...base, team: 0, gameTime: 40, overtime: true })).toBeCloseTo(3.0);
  });
  it('garbage time: 5-0 extending the lead, 0.6 × 1.0', () => {
    expect(alavancaGol({ ...base, team: 0, t0: 5, t1: 0 })).toBeCloseTo(0.6);
  });
  it('tying it up while down by 1: 1.3', () => {
    expect(alavancaGol({ ...base, team: 1, t0: 2, t1: 1 })).toBeCloseTo(1.3);
  });
  it('no known clock (null): situation only', () => {
    expect(alavancaGol({ ...base, team: 0, gameTime: null })).toBeCloseTo(1.4);
  });
});

describe('alavancaSave (mirror of the prevented goal)', () => {
  it('save in OT = top: situation "would decide it" × 2.2 (cap 3.0)', () => {
    expect(alavancaSave({ ...base, team: 0, gameTime: 10, overtime: true })).toBeCloseTo(3.0);
  });
  it('save while tied <20s left: the opponent goal would break the tie — 1.4 × 1.5', () => {
    expect(alavancaSave({ ...base, team: 0, gameTime: 15 })).toBeCloseTo(2.1);
  });
});

// Independent of calibration: check the interpolation/damping LOGIC by reading the
// anchors from the config, so they survive future `sfs:calibrate` runs.
describe('notaOf / liveNota', () => {
  it('returns the exact score at each anchor', () => {
    for (const [x, y] of SFS.anchors) expect(notaOf(x)).toBeCloseTo(y);
  });
  it('interpolates linearly between anchors (midpoint → average score)', () => {
    const [x0, y0] = SFS.anchors[1];
    const [x1, y1] = SFS.anchors[2];
    expect(notaOf((x0 + x1) / 2)).toBeCloseTo((y0 + y1) / 2, 1);
  });
  it('clamps at 10', () => {
    expect(notaOf(999)).toBe(10);
  });
  it('live score damps from the anchor at 0 min', () => {
    expect(liveNota(0, 0)).toBeCloseTo(SFS.ancora);
  });
  it('live score converges with minutes (Bayesian damping)', () => {
    // impact at an anchor → notaOf = y; the live score pulls from the SFS.ancora anchor
    const [x, y] = SFS.anchors[5];
    const m = 3;
    const esperado = Math.round(((SFS.ancora * SFS.liveK + y * m) / (SFS.liveK + m)) * 10) / 10;
    expect(liveNota(x * m, m)).toBeCloseTo(esperado);
  });
});

// SFS-2.2 (decided): CenterBall/ClearBall/KickoffWon enter the engine with NO
// leverage — bare base at any score and clock, same as Shot/Demolish. Catches an
// `alavancaGol`/`alavancaSave` accidentally glued on (the failure mode the menu's §6
// checklist asks to test for).
describe('CenterBall / ClearBall / KickoffWon (SFS-2.2): fixed leverage 1.0', () => {
  const extremos: { nome: string; ctx: Partial<SfsRow> }[] = [
    { nome: '0×0 score, 300s clock (start)', ctx: { t0: 0, t1: 0, gameTime: 300, overtime: false } },
    { nome: 'down by 3 with 5s left (garbage + clock winding down)', ctx: { t0: -3, t1: 0, gameTime: 5, overtime: false } },
    { nome: 'overtime', ctx: { t0: 0, t1: 0, gameTime: 40, overtime: true } },
  ];
  for (const { nome, ctx } of extremos) {
    it(`CenterBall = bare base (${nome})`, () => {
      const ev: SfsRow = { type: 'CenterBall', playerId: 1, team: 0, lastTouchTeam: null, lastTouchId: null, ...base, ...ctx };
      expect(impactoDe(ev)).toBe(SFS.base.centerBall);
    });
    it(`ClearBall = bare base (${nome})`, () => {
      const ev: SfsRow = { type: 'ClearBall', playerId: 1, team: 0, lastTouchTeam: null, lastTouchId: null, ...base, ...ctx };
      expect(impactoDe(ev)).toBe(SFS.base.clearBall);
    });
    it(`KickoffWon = bare base (${nome})`, () => {
      const ev: SfsRow = { type: 'KickoffWon', playerId: 1, team: 0, lastTouchTeam: null, lastTouchId: null, ...base, ...ctx };
      expect(impactoDe(ev)).toBe(SFS.base.kickoffWon);
    });
  }
  it('accumulateRaw sums all three with no inheritance or heuristic (no interaction with own goal)', () => {
    const evs: SfsRow[] = [
      { type: 'CenterBall', playerId: 1, team: 0, gameTime: 15, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null },
      { type: 'ClearBall', playerId: 1, team: 0, gameTime: 15, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null },
      { type: 'KickoffWon', playerId: 1, team: 0, gameTime: 15, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null },
    ];
    expect(accumulateRaw(evs).get(1)!).toBeCloseTo(SFS.base.centerBall + SFS.base.clearBall + SFS.base.kickoffWon, 9);
  });
});

describe('scoreMatchEvents', () => {
  const min = new Map([[1, 5], [2, 5]]);
  const goal = (over: Partial<SfsRow>): SfsRow => ({
    type: 'Goal', playerId: 1, team: 0, gameTime: 200, overtime: false,
    t0: 0, t1: 0, lastTouchTeam: 0, lastTouchId: null, ...over,
  });
  it('tiebreaking goal yields more than a garbage-time goal', () => {
    const a = scoreMatchEvents([goal({})], min).get(1)!;
    const b = scoreMatchEvents([goal({ t0: 5 })], min).get(1)!;
    expect(a).toBeGreaterThan(b);
  });
  it("SFS-2.1: assist inherits leverage from the team's NEXT goal (real feed order: Assist before Goal)", () => {
    // regression for bug m516: 815/815 assists in the corpus arrive BEFORE the goal —
    // the backward-looking inheritance always fell into the 1.0 fallback
    const evs: SfsRow[] = [
      { type: 'Assist', playerId: 2, team: 0, gameTime: 15, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null },
      goal({ gameTime: 15 }), // leverage 2.1
    ];
    expect(accumulateRaw(evs).get(2)!).toBeCloseTo(SFS.base.assist * 2.1, 9);
  });
  it("an opponent's goal in between does NOT contaminate the assist: it inherits from the next goal by its OWN team", () => {
    const evs: SfsRow[] = [
      { type: 'Assist', playerId: 2, team: 0, gameTime: 15, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null },
      goal({ playerId: 3, team: 1, gameTime: 15, t0: 0, t1: 5 }), // goal by the OTHER team (garbage, 0.6)
      goal({ gameTime: 15 }), // the assisted goal (2.1)
    ];
    expect(accumulateRaw(evs).get(2)!).toBeCloseTo(SFS.base.assist * 2.1, 9);
  });
  it("assist with no following goal in the prefix (live, goal hasn't arrived yet): bare base 1.0", () => {
    const evs: SfsRow[] = [
      { type: 'Assist', playerId: 2, team: 0, gameTime: 15, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null },
    ];
    expect(accumulateRaw(evs).get(2)!).toBe(SFS.base.assist);
  });
  it("own goal: the conceding team's last touch with NO recent attacking Shot punishes the toucher", () => {
    const evs: SfsRow[] = [goal({ playerId: 1, team: 0, lastTouchTeam: 1, lastTouchId: 2 })];
    const notas = scoreMatchEvents(evs, min);
    expect(notas.get(2)!).toBeLessThan(notaOf(0)); // below someone who did nothing
  });
  it('SFS-2.0: own goal pays FIXED leverage 1.0 — score/clock do not change the punishment', () => {
    // the same own goal in a high-leverage context (late tiebreak) and a low one
    // (garbage): the defender's punishment is identical (= base.ownGoal), while the
    // SCORER's leverage still applies
    const decisivo = [goal({ playerId: 1, team: 0, lastTouchTeam: 1, lastTouchId: 2, gameTime: 15, t0: 0, t1: 0 })];
    const garbage = [goal({ playerId: 1, team: 0, lastTouchTeam: 1, lastTouchId: 2, gameTime: 200, t0: 5, t1: 0 })];
    const punicaoDecisivo = accumulateRaw(decisivo).get(2)!;
    const punicaoGarbage = accumulateRaw(garbage).get(2)!;
    expect(punicaoDecisivo).toBe(SFS.base.ownGoal);
    expect(punicaoGarbage).toBe(SFS.base.ownGoal);
    expect(accumulateRaw(decisivo).get(1)!).toBeGreaterThan(accumulateRaw(garbage).get(1)!);
  });
  it('shot deviation: with a recent attacking Shot, the defender is NOT punished', () => {
    const evs: SfsRow[] = [
      { type: 'Shot', playerId: 1, team: 0, gameTime: 203, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null },
      goal({ playerId: 1, team: 0, lastTouchTeam: 1, lastTouchId: 2 }),
    ];
    expect(scoreMatchEvents(evs, min).get(2) ?? notaOf(0)).toBeCloseTo(notaOf(0), 5);
  });
});

// Menu checklist §6/§7 (regression): a podium fixture with one center and one clear,
// checking the raw total by hand, and proof that recalibration doesn't leak into
// someone who doesn't have the new events — the raw total for a match with none of the
// three new types is identical, the score only changes from re-anchoring (which already
// had its own measured control in the menu, §3).
describe('SFS-2.2: podium regression', () => {
  it('fixture with one CENTER and one CLEAR — raw total checked by hand', () => {
    const evs: SfsRow[] = [
      // tiebreak, clock > 120s: leverage 1.4
      { type: 'Goal', playerId: 1, team: 0, gameTime: 250, overtime: false, t0: 0, t1: 0, lastTouchTeam: 0, lastTouchId: null },
      { type: 'CenterBall', playerId: 2, team: 0, gameTime: 200, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null },
      { type: 'ClearBall', playerId: 2, team: 0, gameTime: 150, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null },
    ];
    const raw = accumulateRaw(evs);
    expect(raw.get(1)).toBeCloseTo(120 * 1.4, 9); // goal 120 × leverage 1.4 (tiebreak, plenty of clock left)
    expect(raw.get(2)).toBeCloseTo(6 + 12, 9); // center 6 + clear 12, bare base, NO leverage
    expect(raw.get(2)).toBeCloseTo(SFS.base.centerBall + SFS.base.clearBall, 9);
  });

  it('raw total for a match with NO center/clear/kickoff is IDENTICAL — the score only changes from re-anchoring', () => {
    // a "classic" match: Goal + Shot + Save, none of SFS-2.2's 3 new types.
    const evs: SfsRow[] = [
      { type: 'Goal', playerId: 1, team: 0, gameTime: 250, overtime: false, t0: 0, t1: 0, lastTouchTeam: 0, lastTouchId: null },
      { type: 'Shot', playerId: 1, team: 0, gameTime: 200, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null },
      { type: 'Save', playerId: 2, team: 1, gameTime: 150, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null },
    ];
    const raw = accumulateRaw(evs);
    // raw total checked by hand with the base weights UNCHANGED between 2.1 and 2.2
    // (goal/shot/save have no new case in impactoDe) — CenterBall/ClearBall/KickoffWon
    // never show up here, so the total can't have changed a single bit because of them.
    expect(raw.get(1)).toBeCloseTo(SFS.base.goal * 1.4 + SFS.base.shot, 9);
    expect(raw.get(2)).toBeCloseTo(SFS.base.save * 1.4, 9); // mirror of the goal it would have prevented (same score/clock)

    // SFS-2.1 anchors (frozen here as a literal — NOT read from the config, which is
    // already 2.2): the Δ in the displayed score comes only from re-anchoring, never
    // from the raw total above.
    const ANCHORS_SFS_2_1: [number, number][] = [
      [0, 3.0], [16, 4.5], [51.5, 5.5], [98.6, 6.5], [150.2, 7.5], [208.2, 8.5], [268.2, 9.5], [876.9, 10],
    ];
    const rawPerMin = (raw.get(1) ?? 0) / 5;
    const notaVelha = notaOf(rawPerMin, ANCHORS_SFS_2_1);
    const notaNova = notaOf(rawPerMin);
    // |Δscore| from the menu's re-anchoring control (§3): p95 0.30 on the real base —
    // this synthetic fixture stays within that same order of magnitude.
    expect(Math.abs(notaNova - notaVelha)).toBeLessThanOrEqual(0.3);
  });
});
