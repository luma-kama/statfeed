import { describe, expect, it } from 'vitest';
import {
  emptyDecay,
  decayAdd,
  pressureOf,
  emptyPoss,
  possAdd,
  possOf,
  boostDelta,
  currentSessionSlice,
} from '../src/derived.js';

describe('pressure with exponential decay', () => {
  it('returns null with no samples', () => {
    expect(pressureOf(emptyDecay())).toBeNull();
  });

  it('converges to the normalized average Y /4000 with a [-1,1] clamp', () => {
    let s = emptyDecay();
    // repeated touches at Y=2000 every 1s → pressure → 2000/4000 = 0.5
    for (let t = 0; t < 30; t++) s = decayAdd(s, 2000, t * 1000, 10000);
    expect(pressureOf(s)).toBeCloseTo(0.5, 2);
  });

  it('clamps at +1 when Y goes past 4000 (the field is ±5120)', () => {
    let s = emptyDecay();
    for (let t = 0; t < 30; t++) s = decayAdd(s, 5000, t * 1000, 10000);
    expect(pressureOf(s)).toBe(1);
  });

  it('old samples decay: a recent touch from the other side flips the signal', () => {
    let s = emptyDecay();
    s = decayAdd(s, 4000, 0, 10000); // blue pressures hard
    // 30s later (3 half-lives), a touch from the opposite side dominates
    for (let t = 30; t < 40; t++) s = decayAdd(s, -4000, t * 1000, 10000);
    expect(pressureOf(s)!).toBeLessThan(0);
  });

  it('freezes: with no new samples the value never changes (out of game)', () => {
    let s = emptyDecay();
    s = decayAdd(s, 3000, 0, 10000);
    const frozen = pressureOf(s);
    // no decayAdd call = identical pressure, no matter how much time passes
    expect(pressureOf(s)).toBe(frozen);
  });
});

describe('ball possession (tick count per team)', () => {
  it('returns 50/50 when empty', () => {
    expect(possOf(emptyPoss())).toEqual([0.5, 0.5]);
  });

  it('accumulates per team and returns fractions that add up to 1', () => {
    let p = emptyPoss();
    for (let i = 0; i < 60; i++) p = possAdd(p, 0);
    for (let i = 0; i < 40; i++) p = possAdd(p, 1);
    const [a, b] = possOf(p);
    expect(a).toBeCloseTo(0.6);
    expect(b).toBeCloseTo(0.4);
    expect(a + b).toBeCloseTo(1);
  });

  it('ignores an untouched ball (255) and a missing team', () => {
    let p = emptyPoss();
    p = possAdd(p, 0);
    p = possAdd(p, 255); // untouched
    p = possAdd(p, undefined); // no data
    expect(possOf(p)).toEqual([1, 0]);
  });
});

describe('boost spent (negative deltas only)', () => {
  it('counts the consumption (a drop in boost)', () => {
    expect(boostDelta(80, 50)).toBe(30);
  });

  it('ignores a pickup/respawn refill (positive delta)', () => {
    expect(boostDelta(20, 100)).toBe(0);
  });

  it('ignores it when boost is missing (opponent without the key)', () => {
    expect(boostDelta(null, 50)).toBe(0);
    expect(boostDelta(50, null)).toBe(0);
    expect(boostDelta(undefined, undefined)).toBe(0);
  });
});

describe('display session (inactivity window)', () => {
  const M = 60 * 1000;
  const mk = (min: number) => ({ startedAtMs: min * M });

  it('nearby matches stay in the same session', () => {
    const desc = [mk(120), mk(110), mk(100)]; // 10min apart
    expect(currentSessionSlice(desc, 60 * M)).toHaveLength(3);
  });

  it('a gap > 60min starts a new session: only the recent group survives', () => {
    const desc = [mk(200), mk(190), mk(100), mk(90)]; // 90min gap between 190 and 100
    expect(currentSessionSlice(desc, 60 * M)).toEqual([mk(200), mk(190)]);
  });

  it('a socket reconnect in the middle (nearby matches) does NOT reset the session', () => {
    // two matches 15min apart — even if the socket dropped between them,
    // the time window keeps them together
    const desc = [mk(50), mk(35)];
    expect(currentSessionSlice(desc, 60 * M)).toHaveLength(2);
  });

  it('empty list and a single match', () => {
    expect(currentSessionSlice([], 60 * M)).toEqual([]);
    expect(currentSessionSlice([mk(10)], 60 * M)).toEqual([mk(10)]);
  });
});
