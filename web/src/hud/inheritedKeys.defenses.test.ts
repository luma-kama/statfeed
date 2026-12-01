// web/src/hud/inheritedKeys.defenses.test.ts
// Two defenses against a nick spelled like a member of Object.prototype that no other test held (the `slotStyle` read and
// the per-nick rating maps of the state).
//  - `slotStyle` takes the anchor id as a key into the resolved arrangement: it reads OWN keys only (`ownValue`);
//  - the per-nick rating maps of the HUD state are born WITHOUT a prototype wherever the state creates them, so `__proto__`
//    is an ordinary key. Nothing writes straight into the stored map today (`freezeGoalAfter` copies it through `nickMap`
//    before writing), which is why this one is a defense in depth: the tests pin the invariant, not a visible symptom.
import { describe, expect, it } from 'vitest';
import { initialHudState, reduce, type HudPlayer, type LastGoal, type ServerMsg } from './state';
import { OFFICIAL_DOC } from './presets/arrangement';
import { slotStyle } from './widgetSlots';

const INHERITED = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'] as const;

describe('slotStyle with an anchor id spelled like a member of Object.prototype', () => {
  it.each(INHERITED)('%s: no order/transform/opacity (the default cell), like an anchor the arrangement has never heard of', (id) => {
    expect(slotStyle(OFFICIAL_DOC, 'idle', id, 'b2c2')).toBeUndefined();
    expect(slotStyle(OFFICIAL_DOC, 'postgame', id, 'b1c1')).toBeUndefined();
  });

  it.each(INHERITED)('%s: also with an arrangement that moves another widget of the phase', (id) => {
    const doc = { ...OFFICIAL_DOC, fases: { idle: { 'hud.idle.form-tower': 'b2c1' } } } as typeof OFFICIAL_DOC;
    expect(slotStyle(doc, 'idle', id, 'b2c2')).toBeUndefined();
    expect(slotStyle(doc, 'idle', 'hud.idle.form-tower', 'b2c2')).toEqual({ order: 1 });
  });
});

const player = (name: string, rating: number): HudPlayer => ({
  primaryId: `steam:${name}`, name, team: 0, rating, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0,
  touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
});
const live = (rating: number): ServerMsg => ({ type: 'live', phase: 'live', score: [0, 0], clock: 100, overtime: false, players: [player('__proto__', rating)] });
const goal = (wallClock: number): ServerMsg => {
  const g: LastGoal = { playerName: '__proto__', team: 0, speedKmh: 80, shotFrom: null, impact: null, wallClock };
  return { type: 'goal', goal: g, history: [g] };
};
const noProto = (m: object) => Object.getPrototypeOf(m) === null;

describe('the per-nick rating maps of the HUD state have no prototype', () => {
  it('in the initial state', () => {
    expect(noProto(initialHudState.goalRatingsBefore)).toBe(true);
    expect(noProto(initialHudState.goalRatingsAfter)).toBe(true);
  });

  it('after a goal opens a new window, and after the first live tick freezes the "after"', () => {
    let s = reduce(initialHudState, live(6.5));
    s = reduce(s, goal(1000));
    expect(noProto(s.goalRatingsBefore)).toBe(true);
    expect(noProto(s.goalRatingsAfter)).toBe(true);
    expect(s.goalRatingsBefore['__proto__']).toBe(6.5); // an ordinary key: it holds the frozen "before"
    s = reduce(s, live(6.9));
    expect(noProto(s.goalRatingsAfter)).toBe(true);
    expect(s.goalRatingsAfter['__proto__']).toBe(6.9);
  });

  it('a second goal (a different wallClock) opens a fresh window, again without a prototype', () => {
    let s = reduce(initialHudState, live(6.5));
    s = reduce(reduce(s, goal(1000)), live(6.9));
    s = reduce(s, goal(2000));
    expect(noProto(s.goalRatingsAfter)).toBe(true);
    expect(Object.keys(s.goalRatingsAfter)).toEqual([]);
  });

  it('after the next match starts (intro) the maps are born again without a prototype', () => {
    let s = reduce(reduce(initialHudState, live(6.5)), goal(1000));
    s = reduce(s, { type: 'phase', phase: 'intro' });
    expect(noProto(s.goalRatingsBefore)).toBe(true);
    expect(noProto(s.goalRatingsAfter)).toBe(true);
  });
});
