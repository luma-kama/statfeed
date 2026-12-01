// web/src/hud/postgameStats.test.ts
import { describe, expect, it } from 'vitest';
import { STAT_COLUMNS, hasMvpColumn, hasStatColumns, statLeaders } from './postgameStats';
import type { PlayerScore } from './state';

function score(over: Partial<PlayerScore> & { name: string; team: number }): PlayerScore {
  return { rating: null, ...over };
}

describe('hasStatColumns', () => {
  it('old payload (without the new fields) does not turn the table on', () => {
    expect(hasStatColumns([score({ name: 'a', team: 0 })])).toBe(false);
  });

  it('new payload (fields present, even at 0) turns the table on', () => {
    expect(
      hasStatColumns([
        score({ name: 'a', team: 0, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, touches: 0, demos: 0 }),
      ]),
    ).toBe(true);
  });

  it('an empty list does not turn the table on', () => {
    expect(hasStatColumns([])).toBe(false);
  });

  it('one row missing the field (mixed payload) does NOT turn it on — never a table with a gap', () => {
    expect(
      hasStatColumns([
        score({ name: 'a', team: 0, goals: 1 }),
        score({ name: 'b', team: 1 }),
      ]),
    ).toBe(false);
  });
});

describe('hasMvpColumn', () => {
  it('old payload (no "mvp") does not turn the column on', () => {
    expect(hasMvpColumn([score({ name: 'a', team: 0 })])).toBe(false);
  });

  it('new payload (mvp present, even false everywhere) turns the column on', () => {
    expect(hasMvpColumn([score({ name: 'a', team: 0, mvp: false }), score({ name: 'b', team: 1, mvp: true })])).toBe(
      true,
    );
  });

  it('an empty list does not turn the column on', () => {
    expect(hasMvpColumn([])).toBe(false);
  });

  it('one row missing the field (mixed payload) does NOT turn it on — independent of hasStatColumns', () => {
    expect(
      hasMvpColumn([score({ name: 'a', team: 0, mvp: true }), score({ name: 'b', team: 1 })]),
    ).toBe(false);
  });
});

describe('statLeaders', () => {
  it('a unique value greater than zero lights up', () => {
    const rows = [score({ name: 'a', team: 0, goals: 2 }), score({ name: 'b', team: 1, goals: 1 })];
    expect(statLeaders(rows).goals).toBe(2);
  });

  it('a tie for the max lights up nobody', () => {
    const rows = [score({ name: 'a', team: 0, goals: 1 }), score({ name: 'b', team: 1, goals: 1 })];
    expect(statLeaders(rows).goals).toBeUndefined();
  });

  it('a max of zero (nobody did it) does not light up', () => {
    const rows = [score({ name: 'a', team: 0, goals: 0 }), score({ name: 'b', team: 1, goals: 0 })];
    expect(statLeaders(rows).goals).toBeUndefined();
  });

  it('a missing field counts as 0 when computing the max', () => {
    const rows = [score({ name: 'a', team: 0, saves: 3 }), score({ name: 'b', team: 1 })];
    expect(statLeaders(rows).saves).toBe(3);
  });

  it('covers the 7 columns, in the order PTS·GOALS·ASSIST·SAVES·SHOTS·TOUCH·DEMOS', () => {
    expect(STAT_COLUMNS.map((c) => c.key)).toEqual(['score', 'goals', 'assists', 'saves', 'shots', 'touches', 'demos']);
  });
});
