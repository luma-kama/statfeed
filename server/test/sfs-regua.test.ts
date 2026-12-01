// server/test/sfs-regua.test.ts
import { describe, expect, it } from 'vitest';
import {
  dentroDoOrcamento,
  elasticidade,
  massaRelativa,
  MASSA_GATE,
  reguaVersionamento,
  spearman,
} from '../src/sfs-regua.js';
import { SFS } from '../src/statfeed-score-config.js';

describe('spearman', () => {
  it('perfect correlation (same order) = 1', () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1);
  });
  it('perfect anti-correlation = -1', () => {
    expect(spearman([1, 2, 3, 4], [40, 30, 20, 10])).toBeCloseTo(-1);
  });
  it("ties use average rank (doesn't break on repeated values)", () => {
    expect(spearman([1, 1, 2, 3], [5, 5, 6, 7])).toBeCloseTo(1);
  });
  it('series of different lengths: NaN (paired-sample contract)', () => {
    expect(spearman([1, 2], [1])).toBeNaN();
  });
  it('CONSTANT series on one side: NaN, not 1 — fail conservative', () => {
    // degenerate sample (everyone with the same score after the change): the correlation
    // is 0/0. Returning 1 made this PASS as patch for lack of variation.
    expect(spearman([1, 2, 3, 4], [7, 7, 7, 7])).toBeNaN();
    expect(spearman([7, 7, 7, 7], [1, 2, 3, 4])).toBeNaN();
    expect(spearman([7, 7], [7, 7])).toBeNaN();
  });
});

describe('reguaVersionamento', () => {
  it('patch: |Δscore| p95 ≤ 0.2 AND Spearman ≥ 0.995 — re-anchoring without reordering anyone', () => {
    expect(reguaVersionamento(0.2, 0.995)).toBe('patch');
    expect(reguaVersionamento(0.05, 1)).toBe('patch');
  });
  it('minor: Spearman ≥ 0.99 AND p95 ≤ 0.5 but outside the patch range — a moderate new event/weight', () => {
    expect(reguaVersionamento(0.3, 0.992)).toBe('minor');
    expect(reguaVersionamento(0.5, 0.99)).toBe('minor');
  });
  it('major: below both — reorders people or shifts score too much, escalates for a human decision', () => {
    expect(reguaVersionamento(0.9, 0.9)).toBe('major');
    expect(reguaVersionamento(0.1, 0.8)).toBe('major'); // p95 ok but bad Spearman is still major
    expect(reguaVersionamento(1.0, 0.999)).toBe('major'); // Spearman ok but blown-out p95 is still major
  });
  it("undefined Spearman (NaN, degenerate sample): major — escalates for a human decision, doesn't pass as patch", () => {
    expect(reguaVersionamento(0.05, spearman([1, 2, 3], [4, 4, 4]))).toBe('major');
    expect(reguaVersionamento(0, NaN)).toBe('major');
  });
});

describe('mass budget (gate ≤15% of the median raw)', () => {
  // median raw = the SEMANTIC anchor (SFS.ancora, score 6.5), not score 5.5
  // (that's the real p20, not the median — bug fixed in the 2026-08-13 review).
  const brutoMediano = SFS.anchors.find(([, nota]) => nota === SFS.ancora)![0];

  it('massaRelativa is the fraction of the median raw', () => {
    expect(massaRelativa(brutoMediano * 0.1)).toBeCloseTo(0.1);
    expect(massaRelativa(brutoMediano * MASSA_GATE)).toBeCloseTo(MASSA_GATE);
  });
  it('dentroDoOrcamento: at the gate passes, above the gate fails', () => {
    expect(dentroDoOrcamento(brutoMediano * MASSA_GATE)).toBe(true);
    expect(dentroDoOrcamento(brutoMediano * (MASSA_GATE + 0.01))).toBe(false);
  });
});

describe('elasticidade (how many events/min buy +0.5 score)', () => {
  it('a bigger weight needs fewer events for the same score', () => {
    const poucoPeso = elasticidade(1);
    const maisPeso = elasticidade(10);
    expect(maisPeso).toBeLessThan(poucoPeso);
    expect(poucoPeso).toBeCloseTo(maisPeso * 10, 5); // linear in weight, by construction
  });
  it('zero or negative weight: Infinity (makes no sense to "buy" score with zero weight)', () => {
    expect(elasticidade(0)).toBe(Infinity);
    expect(elasticidade(-5)).toBe(Infinity);
  });
});
