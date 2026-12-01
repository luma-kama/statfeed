// server/src/sfs-regua.ts
// Versioning gauge + mass budget + elasticity for the Statfeed Score (the SFS gauge's
// versioning rule).
// Pure: sfs-calibrate.ts and sfs-evidence.ts import it to PRINT the verdict, never decide
// weight here — this file never touches statfeed-score-config.ts.
import { SFS } from './statfeed-score-config.js';

// ---- versioning gauge (1.0.x patch / 1.1 minor / 2.0 major) ----
export type ReguaVeredito = 'patch' | 'minor' | 'major';

/**
 * patch (1.0.x, re-anchoring): |Δscore| p95 ≤ 0.2 AND Spearman ≥ 0.995.
 * minor (1.1, new event/weight): Spearman ≥ 0.99 AND p95 ≤ 0.5.
 * major (2.0): below that — only major escalates for a human decision (level 2/3),
 * with an announced recompute.
 * The numeric gauge does NOT cover a change in a foundational modeling decision (e.g.,
 * how the score is defined at its core) — that's human judgment, always force major
 * regardless of the numbers.
 * `spearman` NaN (degenerate sample) falls into 'major' by construction — any
 * comparison with NaN is always false. This is the desired behavior: no measurable
 * correlation, escalate for a human decision.
 */
export function reguaVersionamento(deltaNotaP95: number, spearman: number): ReguaVeredito {
  if (deltaNotaP95 <= 0.2 && spearman >= 0.995) return 'patch';
  if (deltaNotaP95 <= 0.5 && spearman >= 0.99) return 'minor';
  return 'major';
}

/**
 * Spearman correlation (ranks with ties = average rank) between two paired series
 * (same player×match sample, score BEFORE × score AFTER the candidate change).
 * A constant series (zero rank variance on either side) ⇒ **NaN**: the correlation
 * is mathematically undefined there (0/0), and NaN fails `reguaVersionamento`
 * (any comparison with NaN is false ⇒ 'major'). The old version returned 1 —
 * "no variation to disagree with" — which made a degenerate sample (a single match,
 * everyone with the same score, a calibration that flattened everything) PASS as
 * patch for lack of data. Fail conservative: whoever doesn't vary doesn't pass anything.
 */
export function spearman(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return NaN;
  const ranked = (xs: number[]): number[] => {
    const order = xs.map((_, i) => i).sort((i, j) => xs[i] - xs[j]);
    const ranks = new Array<number>(xs.length);
    let i = 0;
    while (i < order.length) {
      let j = i;
      while (j + 1 < order.length && xs[order[j + 1]] === xs[order[i]]) j++;
      const avg = (i + j) / 2 + 1; // ranks 1-based; ties = average of the positions
      for (let k = i; k <= j; k++) ranks[order[k]] = avg;
      i = j + 1;
    }
    return ranks;
  };
  const ra = ranked(a);
  const rb = ranked(b);
  const n = a.length;
  const meanA = ra.reduce((s, v) => s + v, 0) / n;
  const meanB = rb.reduce((s, v) => s + v, 0) / n;
  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < n; i++) {
    const da = ra[i] - meanA;
    const db = rb[i] - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }
  if (varA === 0 || varB === 0) return NaN; // constant series: correlation undefined (0/0) ⇒ fails
  return cov / Math.sqrt(varA * varB);
}

// ---- invisible mass budget (gate ≤15% of the median raw) ----
export const MASSA_GATE = 0.15;

/** Median raw (raw/min) = the SEMANTIC anchor of the median (SFS.ancora, score 6.5 —
 *  "median performance"), NOT the literal 5.5-score anchor (that's the p20
 *  of the real distribution, not the median). Bug found in the 2026-08-13 review: the
 *  15% gate had ended up ~45% tighter than what was approved. */
function brutoMediano(anchors: [number, number][]): number {
  return anchors.find(([, nota]) => nota === SFS.ancora)?.[0] ?? NaN;
}

/** Relative mass of a set of new events (Σ contribution in raw/min) vs the current
 *  median raw. The gate: ≤15% — above that the set alone already moves the score
 *  more than the real median of the ENTIRE rest of the game combined. */
export function massaRelativa(contribuicaoRawPorMinuto: number, anchors: [number, number][] = SFS.anchors): number {
  return contribuicaoRawPorMinuto / brutoMediano(anchors);
}

export function dentroDoOrcamento(contribuicaoRawPorMinuto: number, anchors: [number, number][] = SFS.anchors): boolean {
  return massaRelativa(contribuicaoRawPorMinuto, anchors) <= MASSA_GATE;
}

/**
 * Elasticity: how many events of unit weight `pesoUnitario` (raw impact of ONE
 * occurrence, same unit as SFS.base.*) per minute of game time buy +0.5 score
 * from the reference anchor (default: score 6.5, the semantic median). Uses the
 * slope of the segment ABOVE the reference — the scale isn't linear, so the
 * answer changes near the top (see the 9.5 anchor caveat in statfeed-score-config.ts).
 */
export function elasticidade(
  pesoUnitario: number,
  refNota: number = SFS.ancora,
  anchors: [number, number][] = SFS.anchors,
): number {
  const idx = anchors.findIndex(([, nota]) => nota === refNota);
  const i = idx >= 0 && idx < anchors.length - 1 ? idx : Math.max(0, anchors.length - 2);
  const [x0, y0] = anchors[i];
  const [x1, y1] = anchors[i + 1];
  const slope = (y1 - y0) / (x1 - x0); // score per unit of raw/min
  if (!(slope > 0) || !(pesoUnitario > 0)) return Infinity;
  return 0.5 / slope / pesoUnitario; // events/min needed
}
