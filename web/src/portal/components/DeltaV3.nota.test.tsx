// @vitest-environment jsdom
// A review finding: Compare's rating row was showing "6.75 / 6.51 / ▼ 0,24" — cells
// with a dot, arrow with a comma. `nota` makes the delta follow the rating's
// rule (fmtNota); without the flag, the delta stays in the current language.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import DeltaV3 from './DeltaV3';

afterEach(() => {
  document.documentElement.lang = '';
});

describe('DeltaV3 nota', () => {
  it('nota: delta with a dot even in pt-BR; without nota: current language', () => {
    document.documentElement.lang = 'pt-BR';
    expect(renderToStaticMarkup(<DeltaV3 cur={6.51} base={6.75} dec={2} nota />)).toContain('▼ 0.24');
    expect(renderToStaticMarkup(<DeltaV3 cur={6.51} base={6.75} dec={2} />)).toContain('▼ 0,24');
  });
});
