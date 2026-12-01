// web/src/portal/components/DeltaV3.test.ts
import { describe, expect, it } from 'vitest';
import { deltaOf } from './DeltaV3';

describe('deltaOf', () => {
  it('rises, falls, and ties', () => {
    expect(deltaOf(3.2, 0)).toEqual({ dir: 'up', abs: 3.2 });
    expect(deltaOf(0, 1)).toEqual({ dir: 'down', abs: 1 });
    expect(deltaOf(5, 5)).toEqual({ dir: 'flat', abs: 0 });
  });

  it('rounds to the screen\'s precision before deciding the direction', () => {
    // 6.4 − 6.1 in float is 0.30000000000000027; at 2 decimals it must be exactly 0.3
    expect(deltaOf(6.4, 6.1, 2)).toEqual({ dir: 'up', abs: 0.3 });
    // a difference that vanishes on rounding must not become an arrow
    expect(deltaOf(7.04, 7, 1)).toEqual({ dir: 'flat', abs: 0 });
    expect(deltaOf(7.06, 7, 1)).toEqual({ dir: 'up', abs: 0.1 });
  });
});
