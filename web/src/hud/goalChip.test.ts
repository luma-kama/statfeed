// web/src/hud/goalChip.test.ts
import { describe, expect, it } from 'vitest';
import { GOAL_RATING_STEP, goalDelta, ratingAfterGoal, ratingAtTick, ratingBeforeGoal, ratingSteps } from './goalChip';

describe('ratingSteps', () => {
  it('literal example: 6.5 → 7.0 becomes 6.6, 6.7, 6.8, 6.9, 7.0', () => {
    expect(ratingSteps(6.5, 7.0)).toEqual([6.6, 6.7, 6.8, 6.9, 7.0]);
  });

  it('single step when the delta is exactly 0.1', () => {
    expect(ratingSteps(6.5, 6.6)).toEqual([6.6]);
  });

  it('the last step is always the exact `after` value, even with floating-point remainder', () => {
    const steps = ratingSteps(6.5, 6.83); // delta 0.33 → rounds to 0.3 → 3 steps, but still ends at 6.83
    expect(steps[steps.length - 1]).toBe(6.83);
    expect(steps).toHaveLength(3);
  });

  it('no "before" (null) → empty list, no count', () => {
    expect(ratingSteps(null, 7.2)).toEqual([]);
  });

  it('zero delta (goal that doesn\'t move the rating) → empty list', () => {
    expect(ratingSteps(6.5, 6.5)).toEqual([]);
  });

  it('negative delta (own goal / rating dropped) → empty list, never counts down', () => {
    expect(ratingSteps(6.5, 6.2)).toEqual([]);
  });

  it('tiny delta that rounds to zero (< 0.05) → empty list', () => {
    expect(ratingSteps(6.5, 6.53)).toEqual([]);
  });
});

describe('ratingAtTick', () => {
  it('tick 0 shows the frozen "before"', () => {
    expect(ratingAtTick(6.5, 7.0, 0)).toBe(6.5);
  });

  it('each tick advances one 0.1 step toward "after"', () => {
    expect(ratingAtTick(6.5, 7.0, 1)).toBe(6.6);
    expect(ratingAtTick(6.5, 7.0, 3)).toBe(6.8);
    expect(ratingAtTick(6.5, 7.0, 5)).toBe(7.0);
  });

  it('a tick past the end of the list clamps to the final value (never exceeds "after")', () => {
    expect(ratingAtTick(6.5, 7.0, 99)).toBe(7.0);
    expect(ratingAtTick(6.5, 7.0, Infinity)).toBe(7.0);
  });

  it('with no "before" or delta <= 0: goes straight to the final value, even at tick 0 (no count)', () => {
    expect(ratingAtTick(null, 7.2, 0)).toBe(7.2);
    expect(ratingAtTick(6.5, 6.2, 0)).toBe(6.2);
  });

  it('tracks "after" if it changes between calls (the live rating can keep climbing while the goal screen is up)', () => {
    // same "before" and same tick, higher "after" → the frame at that tick is different
    expect(ratingAtTick(6.5, 6.9, 2)).toBe(6.7);
    expect(ratingAtTick(6.5, 7.3, 2)).toBe(6.7); // the step itself doesn't change...
    expect(ratingAtTick(6.5, 7.3, 8)).toBe(7.3); // ...but tick 8 now exists and reaches the new target
  });
});

describe('goalDelta', () => {
  it('literal example: 6.5 → 7.0 is +0.5', () => {
    expect(goalDelta(6.5, 7.0)).toBe(0.5);
  });

  it('no "before" → null (no data to compare, no badge)', () => {
    expect(goalDelta(null, 7.0)).toBeNull();
  });

  it('delta <= 0 → null (an own goal or a goal that doesn\'t move the rating gets no badge)', () => {
    expect(goalDelta(6.5, 6.5)).toBeNull();
    expect(goalDelta(6.5, 6.1)).toBeNull();
  });
});

it('GOAL_RATING_STEP is 0.1 (the requested cadence — kept here so nobody reintroduces a different magic step)', () => {
  expect(GOAL_RATING_STEP).toBe(0.1);
});

// ── ratingBeforeGoal / ratingAfterGoal — single source for the HUD and the overlay ───────────
describe('ratingBeforeGoal / ratingAfterGoal (frozen maps + the overlay chip)', () => {
  it('ratingBeforeGoal reads the frozen map; with no name or no entry, null', () => {
    expect(ratingBeforeGoal({ Zeca: 6.5 }, 'Zeca')).toBe(6.5);
    expect(ratingBeforeGoal({ Zeca: 6.5 }, 'R3tro')).toBeNull();
    expect(ratingBeforeGoal({ Zeca: 6.5 }, null)).toBeNull();
  });

  it('ratingAfterGoal uses the frozen value when it exists', () => {
    expect(ratingAfterGoal({ Zeca: 6.9 }, [{ name: 'Zeca', rating: 6.8 }], 'Zeca')).toBe(6.9);
  });

  it('ratingAfterGoal falls back to the current LIVE rating when not yet frozen (correct behavior: at that instant current === before, no animation or decay)', () => {
    expect(ratingAfterGoal({}, [{ name: 'Zeca', rating: 6.5 }], 'Zeca')).toBe(6.5);
  });

  it('ratingAfterGoal with no name or no data at all → null (never a fabricated "—")', () => {
    expect(ratingAfterGoal({}, [{ name: 'Zeca', rating: 6.5 }], null)).toBeNull();
    expect(ratingAfterGoal({}, [], 'Zeca')).toBeNull();
  });
});
