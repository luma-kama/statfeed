// web/src/hud/heatmap.ts
// Pure touch-heatmap geometry (testable without a canvas). RL never swaps sides
// mid-match: team 1 defends Y+, team 0 defends Y−. flipY keeps the
// invariant "my team attacks upward" by mirroring the length axis.
export interface TouchPoint {
  team: number;
  x: number; // width, ±4096 uu
  y: number; // length (goals), ±5120 uu
}

export const FIELD_HALF_W = 4096;
export const FIELD_HALF_L = 5120;

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Field (uu) → [u, v] in [0,1]. v=1 is the top. flipY mirrors the length. */
export function fieldToUnit(x: number, y: number, flipY: boolean): [number, number] {
  const u = clamp01((x + FIELD_HALF_W) / (2 * FIELD_HALF_W));
  const yy = flipY ? -y : y;
  const v = clamp01((yy + FIELD_HALF_L) / (2 * FIELD_HALF_L));
  return [u, v];
}

export interface DensityGrid {
  w: number;
  h: number;
  t0: Float32Array; // team 0, row-major, [y * w + x]
  t1: Float32Array;
}

/**
 * Accumulates touches into a per-team density grid (radial splat with kernel
 * (1-d)² — smooth and local). Density first, color later: that's what allows
 * NORMALIZING before painting, instead of compositing additive alpha that saturates.
 */
export function accumulate(points: TouchPoint[], w: number, h: number, flipY: boolean, splat = 3): DensityGrid {
  const t0 = new Float32Array(w * h);
  const t1 = new Float32Array(w * h);
  for (const p of points) {
    const [u, v] = fieldToUnit(p.x, p.y, flipY);
    const cx = u * (w - 1);
    const cy = (1 - v) * (h - 1);
    const field = p.team === 1 ? t1 : t0;
    const x0 = Math.max(0, Math.floor(cx - splat));
    const x1 = Math.min(w - 1, Math.ceil(cx + splat));
    const y0 = Math.max(0, Math.floor(cy - splat));
    const y1 = Math.min(h - 1, Math.ceil(cy + splat));
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        const d = Math.hypot(xx - cx, yy - cy) / splat;
        if (d >= 1) continue;
        field[yy * w + xx] += (1 - d) * (1 - d);
      }
    }
  }
  return { w, h, t0, t1 };
}

/**
 * Density → intensity [0,1]: ceiling at the PERCENTILE (the cluster of kickoffs at the
 * center is always the outlier — without the ceiling it sets the scale and washes out the
 * rest of the field) and square root (perceptual response; linear hides the mid zones).
 */
export function normalize(field: Float32Array, pctl = 0.95): Float32Array {
  const out = new Float32Array(field.length);
  const vals: number[] = [];
  for (const v of field) if (v > 0) vals.push(v);
  if (vals.length === 0) return out;
  vals.sort((a, b) => a - b);
  const cap = vals[Math.min(vals.length - 1, Math.floor(vals.length * pctl))];
  for (let i = 0; i < field.length; i++) {
    out[i] = field[i] <= 0 ? 0 : Math.sqrt(Math.min(field[i], cap) / cap);
  }
  return out;
}
