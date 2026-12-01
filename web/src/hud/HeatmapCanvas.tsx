// web/src/hud/Heatmap.tsx
// Touch heatmap on a <canvas>: per-team density accumulated into a GRID
// (heatmap.ts), normalized with a percentile cap + sqrt (anti-blowout for
// kickoffs at the center), painted on a small canvas and stretched with smoothing —
// bilinear upscale gives a smooth field without a giant splat. Teams composited with
// 'lighter' (blue+orange overlap whitens = genuinely contested zone).
// Pitch lines go on top. Orientation: flipY (my team faces up).
// Team colors come as a prop (the HUD's teamColor); the pitch lines are a fixed
// neutral white — canvas doesn't read CSS tokens, and this is .tsx (outside the .css guardrail).
import { useEffect, useRef } from 'react';
import { accumulate, normalize, type TouchPoint } from './heatmap';

const GRID_W = 64;
const GRID_H = 80; // field aspect ratio (8192 × 10240)
const MAX_ALPHA = 0.82; // alpha of the hottest cell (post-normalization)

export function Heatmap({
  points,
  teamColors,
  flipY,
  className,
}: {
  points: TouchPoint[];
  teamColors: [string, string];
  flipY: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const w = (cv.width = Math.max(1, Math.round(cv.clientWidth * dpr)));
    const h = (cv.height = Math.max(1, Math.round(cv.clientHeight * dpr)));
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    const den = accumulate(points, GRID_W, GRID_H, flipY);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalCompositeOperation = 'lighter';
    for (const [field, color] of [
      [normalize(den.t0), teamColors[0]],
      [normalize(den.t1), teamColors[1]],
    ] as const) {
      ctx.drawImage(paintLayer(field, color), 0, 0, w, h);
    }

    ctx.globalCompositeOperation = 'source-over';
    drawPitch(ctx, w, h);
  }, [points, teamColors, flipY]);

  return <canvas ref={ref} className={className} />;
}

/** Intensity [0,1] → GRID_W×GRID_H canvas tinted in the team color (alpha = intensity). */
function paintLayer(field: Float32Array, color: string): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = GRID_W;
  off.height = GRID_H;
  const octx = off.getContext('2d')!;
  const img = octx.createImageData(GRID_W, GRID_H);
  const [r, g, b] = rgbOf(color);
  for (let i = 0; i < field.length; i++) {
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = g;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = Math.round(field[i] * MAX_ALPHA * 255);
  }
  octx.putImageData(img, 0, 0);
  return off;
}

/** '#rrggbb' → [r, g, b]; any other form falls back to a light neutral. */
function rgbOf(color: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return [200, 210, 225];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function drawPitch(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = Math.max(1, w * 0.004);
  const pad = w * 0.02;
  ctx.strokeRect(pad, pad, w - 2 * pad, h - 2 * pad); // outline
  ctx.beginPath();
  ctx.moveTo(pad, h * 0.5);
  ctx.lineTo(w - pad, h * 0.5); // midline
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.5, w * 0.12, 0, Math.PI * 2); // center circle
  ctx.stroke();
}
