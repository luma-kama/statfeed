// web/src/portal/pages/dash/Estudio.test.ts
// streakLabel() used to be a binary lang === 'en' ? … : … branch —
// a new language always fell back to Portuguese, forever (the same defect as golPl in
// Matches.tsx). Proves the pt-BR/en output stayed byte-identical to the old
// behavior, and that a language with no reviewed translation falls back to the
// engine's pt-BR fallback (same contract as the rest of the app), not the local ternary anymore.
import { describe, expect, it } from 'vitest';
import { streakLabel } from './Estudio';

describe('streakLabel (I18N-009 — plural via the dictionary, no per-language branch)', () => {
  it('wins, pt-BR: singular at 1, plural otherwise', () => {
    expect(streakLabel('pt-BR', 1)).toBe('1 vitória seguida');
    expect(streakLabel('pt-BR', 3)).toBe('3 vitórias seguidas');
  });

  it('wins, en: singular at 1, plural otherwise', () => {
    expect(streakLabel('en', 1)).toBe('1 win in a row');
    expect(streakLabel('en', 3)).toBe('3 wins in a row');
  });

  it('losses (negative current), pt-BR', () => {
    expect(streakLabel('pt-BR', -1)).toBe('1 derrota seguida');
    expect(streakLabel('pt-BR', -2)).toBe('2 derrotas seguidas');
  });

  it('losses (negative current), en', () => {
    expect(streakLabel('en', -1)).toBe('1 loss in a row');
    expect(streakLabel('en', -5)).toBe('5 losses in a row');
  });

  it('a language with no reviewed translation falls back to the engine\'s pt-BR fallback (never a raw key)', () => {
    expect(streakLabel('xx', 3)).toBe('3 vitórias seguidas');
    expect(streakLabel('xx', -1)).toBe('1 derrota seguida');
  });
});
