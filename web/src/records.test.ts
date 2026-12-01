// web/src/records.test.ts
// RECORD_COLOR/RECORD_ICON/RECORD_LABEL_KEY/recordColor/recordIcon/recordLabel are already
// covered in web/src/hud/skins/recordColors.test.ts (which keeps passing with no
// edits via the reexport). This file covers only what's new here:
// recordDisplay + the `lang` signature.
import { describe, expect, it } from 'vitest';
import { t } from './i18n';
import { RECORD_LABEL_KEY, recordDisplay, recordLabel } from './records';

// value/display match server/src/stats.ts#personalBests (bestOf + the 3 manual
// records: overtime/goalSpeed/winStreak) — same 10 ids as recordColors.test.ts.
describe('recordDisplay (I18N-008 — PersonalBest.display per language)', () => {
  it('goals/assists/saves/demos/winStreak: singular at 1, plural otherwise, pt-BR and en', () => {
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'goals', 1, 'ignorado')).toBe('1 gol');
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'goals', 3, 'ignorado')).toBe('3 gols');
    expect(recordDisplay((k) => t('en', k), 'en', 'goals', 1, 'ignorado')).toBe('1 goal');
    expect(recordDisplay((k) => t('en', k), 'en', 'goals', 3, 'ignorado')).toBe('3 goals');

    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'assists', 1, '')).toBe('1 assistência');
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'assists', 2, '')).toBe('2 assistências');
    expect(recordDisplay((k) => t('en', k), 'en', 'assists', 1, '')).toBe('1 assist');
    expect(recordDisplay((k) => t('en', k), 'en', 'assists', 2, '')).toBe('2 assists');

    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'saves', 1, '')).toBe('1 defesa');
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'saves', 4, '')).toBe('4 defesas');
    expect(recordDisplay((k) => t('en', k), 'en', 'saves', 4, '')).toBe('4 saves');

    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'demos', 1, '')).toBe('1 demo');
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'demos', 2, '')).toBe('2 demos');
    expect(recordDisplay((k) => t('en', k), 'en', 'demos', 2, '')).toBe('2 demos');

    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'winStreak', 1, '')).toBe('1 vitória');
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'winStreak', 5, '')).toBe('5 vitórias');
    expect(recordDisplay((k) => t('en', k), 'en', 'winStreak', 1, '')).toBe('1 win');
    expect(recordDisplay((k) => t('en', k), 'en', 'winStreak', 5, '')).toBe('5 wins');

    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'kickoffsWon', 1, '')).toBe('1 saque');
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'kickoffsWon', 3, '')).toBe('3 saques');
    expect(recordDisplay((k) => t('en', k), 'en', 'kickoffsWon', 1, '')).toBe('1 kickoff');
    expect(recordDisplay((k) => t('en', k), 'en', 'kickoffsWon', 3, '')).toBe('3 kickoffs');
  });

  it('score: reuses the `pts` key (identical in both languages), lowercase like the server', () => {
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'score', 812, '')).toBe('812 pts');
    expect(recordDisplay((k) => t('en', k), 'en', 'score', 812, '')).toBe('812 pts');
  });

  it('rout: signed template, no plural (a blowout doesn\'t pluralize)', () => {
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'rout', 3, '')).toBe('+3 de saldo');
    expect(recordDisplay((k) => t('en', k), 'en', 'rout', 3, '')).toBe('+3 goal difference');
  });

  it('goalSpeed: reuses `unidadeKmh` (identical in both languages), rounded value', () => {
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'goalSpeed', 118.6, '')).toBe('119 km/h');
    expect(recordDisplay((k) => t('en', k), 'en', 'goalSpeed', 118.6, '')).toBe('119 km/h');
  });

  it('rating: one decimal place, no word (identical to the server\'s v.toFixed(1))', () => {
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'rating', 8.456, '')).toBe('8.5');
    expect(recordDisplay((k) => t('en', k), 'en', 'rating', 8.456, '')).toBe('8.5');
  });

  it('overtime: mm:ss, numeric formatting with no word (identical to the server\'s mmss())', () => {
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'overtime', 83, '')).toBe('1:23');
    expect(recordDisplay((k) => t('en', k), 'en', 'overtime', 83, '')).toBe('1:23');
  });

  it('unknown id or non-finite value falls back to the server display (compat, never breaks)', () => {
    expect(recordDisplay((k) => t('en', k), 'en', 'naoexiste', 3, 'ALGO NOVO DO SERVIDOR')).toBe('ALGO NOVO DO SERVIDOR');
    expect(recordDisplay((k) => t('en', k), 'en', 'goals', NaN, '3 gols (servidor)')).toBe('3 gols (servidor)');
  });
});

// A review finding: conta() used to compare `n === 1` raw. In Russian
// (and several other Slavic languages from that phase) 21/31/101 also fall into "one" —
// Intl.PluralRules('ru').select(21) === 'one' — and the old `n === 1` would send that to
// the wrong plural. The proof here is NOT "Russian works" (the Russian dictionary doesn't
// even exist yet, it would fall back to pt-BR anyway) — it's that `recordDisplay` delegates
// the category to the SAME `Intl.PluralRules` that `plural()`/`tCount()` already use, instead
// of reimplementing the rule on its own. one/other only — no few/many invented here.
describe('recordDisplay (I18N-009 — plural via Intl.PluralRules, not `n === 1`)', () => {
  it('follows the same category Intl.PluralRules("ru") gives for 21/31/101 (== "one")', () => {
    expect(new Intl.PluralRules('ru').select(21)).toBe('one');
    expect(new Intl.PluralRules('ru').select(31)).toBe('one');
    expect(new Intl.PluralRules('ru').select(101)).toBe('one');
    // without a ru dictionary, t()/conta() fall back to pt-BR (the app's standard default
    // behavior) — but the CATEGORY picked is 'ru''s, not `n === 1` (which would have
    // mistakenly sent 21/31/101 to the "many" plural).
    expect(recordDisplay((k) => t('ru', k), 'ru', 'goals', 21, 'ignorado')).toBe('21 гол');
    expect(recordDisplay((k) => t('ru', k), 'ru', 'goals', 31, 'ignorado')).toBe('31 гол');
    expect(recordDisplay((k) => t('ru', k), 'ru', 'goals', 101, 'ignorado')).toBe('101 гол');
  });

  it('21/31/101 stay "other" in pt-BR/en (Intl.PluralRules doesn\'t treat them as "one" in those 2)', () => {
    expect(new Intl.PluralRules('pt-BR').select(21)).toBe('other');
    expect(new Intl.PluralRules('en').select(21)).toBe('other');
    expect(recordDisplay((k) => t('pt-BR', k), 'pt-BR', 'goals', 21, '')).toBe('21 gols');
    expect(recordDisplay((k) => t('en', k), 'en', 'goals', 21, '')).toBe('21 goals');
  });
});

// "Carried the team and still lost": server/src/stats.ts#personalBests already
// emits the `ratingLoss` id (bestOf) — only the id→key mapping was missing
// (recordColors.test.ts keeps covering the 11 old ids; this is just the 12th,
// kept here with the other record-label tests).
describe('RECORD_LABEL_KEY.ratingLoss', () => {
  it('registered and translated in pt-BR and en', () => {
    expect(RECORD_LABEL_KEY.ratingLoss).toBe('recordeRatingLoss');
    expect(recordLabel((k) => t('pt-BR', k), 'ratingLoss', 'MELHOR NOTA EM DERROTA')).toBe('Melhor nota em derrota');
    expect(recordLabel((k) => t('en', k), 'ratingLoss', 'MELHOR NOTA EM DERROTA')).toBe('Best score in a loss');
  });
});
