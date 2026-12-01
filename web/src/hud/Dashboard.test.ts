// web/src/hud/Dashboard.test.ts
import { describe, expect, it } from 'vitest';
import { currentValueFor, fmtCurrent } from './Dashboard';
import { initialHudState, type HudPlayer, type HudState } from './state';
import type { LastGoal } from './state';

const me = (over: Partial<HudPlayer> = {}): HudPlayer => ({
  primaryId: 'steam:me',
  name: 'Zeca',
  team: 0,
  rating: null,
  score: 320,
  goals: 2,
  assists: 1,
  saves: 3,
  shots: 4,
  demos: 1,
  touches: 10,
  carTouches: 2,
  boost: 55,
  bBoosting: false,
  bDemolished: false,
  attacker: null,
  boostSpent: 0,
  eventCounts: {},
  ...over,
});

const goal = (over: Partial<LastGoal> = {}): LastGoal => ({
  playerName: 'Zeca',
  team: 0,
  speedKmh: 100,
  shotFrom: null,
  impact: null,
  wallClock: 0,
  ...over,
});

const state = (over: Partial<HudState> = {}): HudState => ({ ...initialHudState, ...over });

describe('currentValueFor (progress-to-record, dashboard 2)', () => {
  it('direct stats come from the "me" player (goals/assists/saves/demos/score)', () => {
    const p = me();
    expect(currentValueFor('goals', state(), p, 'Zeca')).toBe(2);
    expect(currentValueFor('assists', state(), p, 'Zeca')).toBe(1);
    expect(currentValueFor('saves', state(), p, 'Zeca')).toBe(3);
    expect(currentValueFor('demos', state(), p, 'Zeca')).toBe(1);
    expect(currentValueFor('score', state(), p, 'Zeca')).toBe(320);
  });

  it('without an identified "me" player (not chosen yet), stats fall back to 0 without breaking', () => {
    expect(currentValueFor('goals', state(), undefined, null)).toBe(0);
  });

  it('rating uses the damped live value from state, not from the player', () => {
    expect(currentValueFor('rating', state({ myRating: 7.2 }), me({ rating: null }), 'Zeca')).toBe(7.2);
    expect(currentValueFor('rating', state({ myRating: null }), me(), 'Zeca')).toBe(0);
  });

  it('rout is MY team score difference, never negative (losing is not "almost a blowout")', () => {
    expect(currentValueFor('rout', state({ score: [5, 1] }), me({ team: 0 }), 'Zeca')).toBe(4);
    expect(currentValueFor('rout', state({ score: [1, 5] }), me({ team: 0 }), 'Zeca')).toBe(0);
    expect(currentValueFor('rout', state({ score: [1, 5] }), me({ team: 1 }), 'Zeca')).toBe(4);
    expect(currentValueFor('rout', state({ score: [5, 1] }), undefined, 'Zeca')).toBe(0); // unknown team
  });

  it('overtime only counts if the match is IN overtime right now', () => {
    expect(currentValueFor('overtime', state({ overtime: true, clock: 42 }), me(), 'Zeca')).toBe(42);
    expect(currentValueFor('overtime', state({ overtime: false, clock: 42 }), me(), 'Zeca')).toBe(0);
  });

  it('goalSpeed is the FASTEST goal in the current match that is mine (by name)', () => {
    const s = state({ matchGoals: [goal({ playerName: 'Outro', speedKmh: 200 }), goal({ playerName: 'Zeca', speedKmh: 110 }), goal({ playerName: 'Zeca', speedKmh: 95 })] });
    expect(currentValueFor('goalSpeed', s, me(), 'Zeca')).toBe(110);
  });

  it('goalSpeed with no goal of mine in the match is 0', () => {
    const s = state({ matchGoals: [goal({ playerName: 'Outro', speedKmh: 200 })] });
    expect(currentValueFor('goalSpeed', s, me(), 'Zeca')).toBe(0);
  });

  it('winStreak is the SESSION streak (does not reset to 0 on a single loss below 0)', () => {
    expect(currentValueFor('winStreak', state({ session: { ...initialHudState.session, streak: 3 } }), me(), 'Zeca')).toBe(3);
    expect(currentValueFor('winStreak', state({ session: { ...initialHudState.session, streak: -2 } }), me(), 'Zeca')).toBe(0);
  });

  it('unknown id does not break: falls back to 0', () => {
    expect(currentValueFor('naoexiste', state(), me(), 'Zeca')).toBe(0);
  });
});

describe('fmtCurrent (bar numerator, same unit as the record display)', () => {
  it('overtime in m:ss, like the server mmss', () => {
    expect(fmtCurrent('overtime', 92)).toBe('1:32');
  });
  it('rating with one decimal place', () => {
    expect(fmtCurrent('rating', 7.249)).toBe('7.2');
  });
  it('rout with sign, plain 0 when zeroed', () => {
    expect(fmtCurrent('rout', 3)).toBe('+3');
    expect(fmtCurrent('rout', 0)).toBe('0');
  });
  it('other ids: rounded integer', () => {
    expect(fmtCurrent('goals', 2)).toBe('2');
    expect(fmtCurrent('goalSpeed', 110.6)).toBe('111');
  });
});
