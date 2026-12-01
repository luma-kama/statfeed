import { describe, expect, it } from 'vitest';
import { buildTable, eligibleTables, POOL } from './tables';
import type { HudPlayer } from './state';

const p = (name: string, over: Partial<HudPlayer>): HudPlayer => ({
  primaryId: name,
  name,
  team: 0,
  rating: null,
  score: 0,
  goals: 0,
  assists: 0,
  saves: 0,
  shots: 0,
  demos: 0,
  touches: 0,
  carTouches: 0,
  boost: null,
  bBoosting: false,
  bDemolished: false,
  attacker: null,
  boostSpent: 0,
  eventCounts: {},
  ...over,
});

const GOALS = POOL.find((t) => t.key === 'goals')!;
const BOOST = POOL.find((t) => t.key === 'boostSpent')!;

describe('rotating tables — eligibility', () => {
  it('only players with value > 0 make the cut, sorted desc', () => {
    const view = buildTable(GOALS, [p('A', { goals: 2 }), p('B', { goals: 0 }), p('C', { goals: 1 })]);
    expect(view.rows.map((r) => r.name)).toEqual(['A', 'C']); // B (0) out, desc order
  });

  it('needs at least 2 eligible players', () => {
    const only1 = eligibleTables([p('A', { goals: 3 }), p('B', { goals: 0 })], [GOALS], null);
    expect(only1).toHaveLength(0);
    const two = eligibleTables([p('A', { goals: 3 }), p('B', { goals: 1 })], [GOALS], null);
    expect(two).toHaveLength(1);
  });

  it('never repeats the table shown immediately before', () => {
    const players = [p('A', { goals: 3 }), p('B', { goals: 1 })];
    expect(eligibleTables(players, [GOALS], 'goals')).toHaveLength(0);
  });

  it('CLEAR BALL: counts eventCounts.ClearBall, all confidence levels with no cutoff', () => {
    const CLEARS = POOL.find((t) => t.key === 'clears')!;
    expect(CLEARS.label).toBe('evClearBall'); // reuses the event's key, doesn't mint tblClears
    const players = [
      p('A', { eventCounts: { ClearBall: 3 } }), // 3 credits, mixed confidence (low/mid/high summed)
      p('B', { eventCounts: { ClearBall: 1 } }),
      p('C', { eventCounts: {} }), // no clears at all: out of the table
    ];
    const view = buildTable(CLEARS, players);
    expect(view.rows.map((r) => [r.name, r.value])).toEqual([
      ['A', 3],
      ['B', 1],
    ]);
  });

  it('CENTER BALL: counts eventCounts.CenterBall, all confidence levels with no cutoff', () => {
    const CENTERS = POOL.find((t) => t.key === 'centers')!;
    expect(CENTERS.label).toBe('evCenterBall'); // reuses the event's key, same pattern as clears
    const players = [
      p('A', { eventCounts: { CenterBall: 2 } }),
      p('B', { eventCounts: { CenterBall: 1 } }),
      p('C', { eventCounts: {} }),
    ];
    const view = buildTable(CENTERS, players);
    expect(view.rows.map((r) => [r.name, r.value])).toEqual([
      ['A', 2],
      ['B', 1],
    ]);
  });

  it('VIEW toggle: showCenterClear=false removes clears+centers from the rotation, the rest stays', () => {
    const players = [p('A', { goals: 3, eventCounts: { ClearBall: 2, CenterBall: 2 } }), p('B', { goals: 1, eventCounts: { ClearBall: 1, CenterBall: 1 } })];
    const ligado = eligibleTables(players, POOL, null, undefined, true);
    const desligado = eligibleTables(players, POOL, null, undefined, false);
    expect(ligado.map((v) => v.key)).toEqual(expect.arrayContaining(['goals', 'clears', 'centers']));
    expect(desligado.map((v) => v.key)).not.toEqual(expect.arrayContaining(['clears', 'centers']));
    expect(desligado.map((v) => v.key)).toEqual(expect.arrayContaining(['goals'])); // doesn't filter the rest
  });

  it('showCenterClear default (parameter absent) is true — usual behavior preserved', () => {
    const players = [p('A', { eventCounts: { ClearBall: 5 } }), p('B', { eventCounts: { ClearBall: 3 } })];
    const opts = eligibleTables(players, POOL, null);
    expect(opts.map((v) => v.key)).toContain('clears');
  });

  it('BOOST SPENT only considers my team', () => {
    const players = [
      p('Me', { team: 0, boostSpent: 500 }),
      p('Ally', { team: 0, boostSpent: 300 }),
      p('Opp', { team: 1, boostSpent: 999 }),
    ];
    const view = buildTable(BOOST, players, 0);
    expect(view.rows.map((r) => r.name)).toEqual(['Me', 'Ally']); // Opp (team 1) out
  });
});
