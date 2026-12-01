import { describe, expect, it } from 'vitest';
import { accumulate, fieldToUnit, normalize } from './heatmap';

describe('heatmap — geometry', () => {
  it('maps the field to [0,1] and clamps outside the bounds', () => {
    expect(fieldToUnit(0, 0, false)).toEqual([0.5, 0.5]);
    expect(fieldToUnit(-4096, -5120, false)).toEqual([0, 0]);
    expect(fieldToUnit(4096, 5120, false)).toEqual([1, 1]);
    expect(fieldToUnit(99999, 99999, false)).toEqual([1, 1]);
  });

  it('flipY mirrors the length (keeps "my team attacks upward")', () => {
    expect(fieldToUnit(0, 5120, false)[1]).toBe(1);
    expect(fieldToUnit(0, 5120, true)[1]).toBe(0); // the same point goes to the opposite side
  });
});

describe('heatmap — density', () => {
  const at = (f: Float32Array, w: number, x: number, y: number) => f[y * w + x];

  it('accumulates the touch in the right cell for the right team', () => {
    const g = accumulate([{ team: 1, x: 0, y: 0 }], 9, 9, false);
    expect(at(g.t1, 9, 4, 4)).toBeGreaterThan(0); // field center = grid center
    expect(at(g.t0, 9, 4, 4)).toBe(0); // team 0 untouched
    expect(at(g.t1, 9, 0, 0)).toBe(0); // the splat is local, doesn't leak to the corner
  });

  it('more touches in the same spot = more density', () => {
    const p = { team: 0, x: 1000, y: 2000 };
    const uma = accumulate([p], 32, 40, false);
    const cinco = accumulate([p, p, p, p, p], 32, 40, false);
    const max = (f: Float32Array) => Math.max(...f);
    expect(max(cinco.t0)).toBeCloseTo(max(uma.t0) * 5);
  });

  it('normalize: the percentile ceiling keeps the outlier (kickoffs) from washing out the rest', () => {
    // 60 "normal play" cells with value 2 + 1 "kickoff" cell with value 200
    const f = new Float32Array(64);
    for (let i = 0; i < 60; i++) f[i] = 2;
    f[63] = 200;
    const n = normalize(f);
    expect(n[63]).toBe(1); // the outlier saturates at the ceiling…
    expect(n[0]).toBe(1); // …and normal play does NOT become ~0 (on the old scale it'd be √(2/200) ≈ 0.1)
  });

  it('normalize: an empty field comes out zeroed, no NaN', () => {
    const n = normalize(new Float32Array(16));
    expect(Array.from(n)).toEqual(Array(16).fill(0));
  });

  it('normalize: square-root response preserves the mid zones', () => {
    const f = new Float32Array(100);
    for (let i = 0; i < 100; i++) f[i] = i + 1;
    const n = normalize(f);
    const meio = n[49];
    expect(meio).toBeGreaterThan(0.5); // linear would give ~0.5; sqrt lifts the middle
    expect(meio).toBeLessThan(1);
  });
});
