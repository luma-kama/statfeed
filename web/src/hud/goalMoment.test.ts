// web/src/hud/goalMoment.test.ts
// The full rule (6 branches + null) is tested once, against the source of truth, in
// server/test/goal-moment.test.ts (shared/goal-moment.ts) — this file only proves the
// re-export (`export * from '../../../shared/goal-moment.js'`) actually wires up, since
// GoalReplay.tsx imports momentoDoGol/selosDoGol from HERE, not from shared/ directly.
import { describe, expect, it } from 'vitest';
import { LEVERAGE_GATE, momentoDoGol, selosDoGol } from './goalMoment';

describe('goalMoment re-export (web/src/hud/goalMoment.ts → shared/goal-moment.ts)', () => {
  it('momentoDoGol comes through and classifies as before', () => {
    expect(momentoDoGol({ diffAntes: 0, gameTime: 25, esteveAtras: true, leverage: 1.8 })).toEqual({
      chave: 'momentoVirada',
      carimbo: '×1.8',
    });
  });

  it('selosDoGol and LEVERAGE_GATE come through too', () => {
    expect(selosDoGol('momentoVirada', 25)).toBe('momentoClutch');
    expect(LEVERAGE_GATE).toBe(1.25);
  });
});
