// web/src/portal/pages/MonthlyReport.test.ts
import { describe, expect, it } from 'vitest';
import { alturas, linhasMes } from './MonthlyReport';

describe('bar heights', () => {
  it('normalizes by the tallest', () => {
    expect(alturas([2, 4, 0], 40)).toEqual([20, 40, 0]);
  });

  it('an empty list and all-zero don\'t divide by zero', () => {
    expect(alturas([], 40)).toEqual([]);
    expect(alturas([0, 0], 40)).toEqual([0, 0]);
  });
});

describe('linhasMes', () => {
  it('reverses to most recent first and pairs with the previous month', () => {
    expect(linhasMes(['jan', 'fev', 'mar'])).toEqual([
      { m: 'mar', prev: 'fev' },
      { m: 'fev', prev: 'jan' },
      { m: 'jan', prev: null },
    ]);
  });

  it('a single month has no previous; no months means no row', () => {
    expect(linhasMes(['jan'])).toEqual([{ m: 'jan', prev: null }]);
    expect(linhasMes([])).toEqual([]);
  });
});
