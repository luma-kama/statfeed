// web/src/portal/pages/Compare.test.ts
import { describe, expect, it } from 'vitest';
import type { PeriodStats } from '../api';
import { LINHAS } from './Compare';

// each field with a unique value: a swapped accessor (the mistake the old
// code's duplicated `a`/`b` fields invited) changes the table below.
const S: PeriodStats = {
  matches: 10, wins: 6, losses: 4, winRate: 60,
  goals: 22, assists: 33, saves: 44, shots: 55, demos: 66, mvps: 77,
  perGame: { goals: 1.25, assists: 2, saves: 3, shots: 4, score: 5 },
  shotAccuracy: 88, avgRating: 6.75,
};

describe('the comparison\'s LINHAS', () => {
  it('each label reads the right field from the period', () => {
    expect(LINHAS.map((r) => [r.labelKey, r.v(S)])).toEqual([
      ['winRatePct', 60],
      ['cmpGolsPartida', 1.25],
      ['cmpGolsTotal', 22],
      ['assistencias', 33],
      ['defesas', 44],
      ['compChutes', 55],
      ['compRatingMedio', 6.75],
    ]);
  });

  it('only win rate is percentage points; averages have 2 decimals', () => {
    expect(LINHAS.filter((r) => r.pp).map((r) => r.labelKey)).toEqual(['winRatePct']);
    expect(LINHAS.filter((r) => r.dec === 2).map((r) => r.labelKey)).toEqual(['cmpGolsPartida', 'compRatingMedio']);
  });
});
