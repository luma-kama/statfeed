// server/test/goal-moment.test.ts
// The rule (shared/goal-moment.ts) lives outside server/ and web/ on purpose: the
// server's career count (stats.ts#careerGoalMoments) and the HUD's live chip
// (web/src/hud/GoalReplay.tsx, via the re-export in web/src/hud/goalMoment.ts) run this
// EXACT function — moved here, not duplicated, from web/src/hud/goalMoment.test.ts
// (career goal-moment ticket, 2026-09-26). web/src/hud/goalMoment.test.ts keeps a thin
// smoke test proving the re-export still wires up.
import { describe, expect, it } from 'vitest';
import { LEVERAGE_GATE, momentoDoGol, selosDoGol } from '../../shared/goal-moment.js';

describe('momentoDoGol', () => {
  it('no leverage (old payload/resume/freeplay): line disappears', () => {
    expect(momentoDoGol({ diffAntes: 0, gameTime: 90, esteveAtras: true })).toBeNull();
  });

  it('leverage below the gate (1.25): line disappears even if a label would match', () => {
    expect(momentoDoGol({ diffAntes: 0, gameTime: 90, esteveAtras: false, leverage: 0.88 })).toBeNull();
  });

  it('branch 1 — OT names itself, always ×3.0 (engine fact: OT is always 3.0)', () => {
    expect(momentoDoGol({ diffAntes: 0, gameTime: 50, overtime: true, leverage: 3.0 })).toEqual({
      chave: 'evOvertimeGoal',
      carimbo: '×3.0',
    });
  });

  it('OT with any stamp other than ×3.0 would be a bug — the function only echoes the data', () => {
    // the function doesn't validate the engine, only formats it: recording the test's premise (spec §1.3).
    const r = momentoDoGol({ diffAntes: -2, gameTime: 10, overtime: true, leverage: 3.0 });
    expect(r?.carimbo).toBe('×3.0');
  });

  it('branch 2 — COMEBACK GOAL: diff===0 and esteveAtras', () => {
    expect(momentoDoGol({ diffAntes: 0, gameTime: 25, esteveAtras: true, leverage: 1.8 })).toEqual({
      chave: 'momentoVirada',
      carimbo: '×1.8',
    });
  });

  it('branch 3 — TOOK THE LEAD: diff===0 with no esteveAtras (0x0→1x0, first goal)', () => {
    expect(momentoDoGol({ diffAntes: 0, gameTime: 250, esteveAtras: false, leverage: 1.4 })).toEqual({
      chave: 'momentoBotouNaFrente',
      carimbo: '×1.4',
    });
  });

  it('branch 4 — TIED IT UP: diff===-1 (2nd goal in a 0x3, 668 1:36)', () => {
    expect(momentoDoGol({ diffAntes: -1, gameTime: 96, leverage: 1.4 })).toEqual({
      chave: 'momentoEmpatou',
      carimbo: '×1.4',
    });
  });

  it('branch 5 — AT THE BUZZER: t===0 ball live, no diff required', () => {
    expect(momentoDoGol({ diffAntes: -3, gameTime: 0, leverage: 1.2 * 2.0 })).toEqual({
      chave: 'momentoNoEstouro',
      carimbo: '×2.4',
    });
  });

  it('branch 6 — CLUTCH: t<=30 and diff>=-2', () => {
    expect(momentoDoGol({ diffAntes: -2, gameTime: 28, leverage: 1.4 })).toEqual({
      chave: 'momentoClutch',
      carimbo: '×1.4',
    });
  });

  it('1x4→2x4 at 8s: leverage 1.4 clears the gate, but diff -3 < -2 → NOT CLUTCH', () => {
    expect(momentoDoGol({ diffAntes: -3, gameTime: 8, leverage: 1.4 })).toBeNull();
  });

  it('4x2→4x3 at 45s (reduces to 1): leverage 1.25 barely clears the gate, no branch matches → nothing', () => {
    expect(momentoDoGol({ diffAntes: -2, gameTime: 45, leverage: 1.25 })).toBeNull();
  });

  it('1st goal of a 0x3 at 1:57 (668): leverage 0.88 → nothing (prototype state 3)', () => {
    expect(momentoDoGol({ diffAntes: -3, gameTime: 117, leverage: 0.88 })).toBeNull();
  });

  it('exact gate (LEVERAGE_GATE): equal to the threshold passes', () => {
    expect(momentoDoGol({ diffAntes: -1, gameTime: 90, leverage: LEVERAGE_GATE })).toEqual({
      chave: 'momentoEmpatou',
      carimbo: '×1.3',
    });
  });

  it('null branch — nothing matches and gate clears (e.g. diff -4 outside every window)', () => {
    expect(momentoDoGol({ diffAntes: -4, gameTime: 120, leverage: 1.3 })).toBeNull();
  });
});

describe('selosDoGol — secondary clock badge', () => {
  it('comeback at 25s: CLUTCH badge (situation named the line and the clock has its own name)', () => {
    expect(selosDoGol('momentoVirada', 25)).toBe('momentoClutch');
  });

  it('TOOK THE LEAD at the buzzer (t===0): AT THE BUZZER badge', () => {
    expect(selosDoGol('momentoBotouNaFrente', 0)).toBe('momentoNoEstouro');
  });

  it('TIED IT UP at 90s: no badge (the clock has no name of its own there)', () => {
    expect(selosDoGol('momentoEmpatou', 90)).toBeNull();
  });

  it('OT: never has a badge (the clock is already the label)', () => {
    expect(selosDoGol('evOvertimeGoal', 20)).toBeNull();
  });

  it('no moment (line absent): no badge', () => {
    expect(selosDoGol(null, 10)).toBeNull();
  });
});
