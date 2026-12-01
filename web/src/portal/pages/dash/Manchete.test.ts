// @vitest-environment jsdom
// web/src/portal/pages/dash/Manchete.test.ts
// deck()/w() used to have the words (the pt-BR and English ones for win, match,
// goal and assist) hardcoded in local arrays,
// duplicating text that already exists in the dictionary — the same root cause as golPl in
// Matches.tsx (no new dictionary keys: the words come from the existing ones). `w()` now reads
// the words from `vitoriaLabel_*`/`partidasContagem_*`/`recordeUnidadeGols_*`/
// `recordeUnidadeAssists_*` via t()+plural(). jsdom: deck() calls nf(), which reads
// document.documentElement.lang.
import { afterEach, describe, expect, it } from 'vitest';
import type { PeriodStats, PersonalBest } from '../../api';
import { DICT } from '../../../i18n';
import { deck } from './Manchete';

const ST = (over: Partial<PeriodStats> = {}): PeriodStats => ({
  matches: 5, wins: 3, losses: 2, winRate: 60,
  goals: 8, assists: 4, saves: 0, shots: 0, demos: 0, mvps: 1,
  perGame: { goals: 0, assists: 0, saves: 0, shots: 0, score: 0 },
  shotAccuracy: 0, avgRating: 7,
  ...over,
});

const RATING_BEST: PersonalBest = { id: 'rating', label: '', value: 9, display: '', at: null, matchId: null };

afterEach(() => {
  document.documentElement.lang = '';
});

describe('deck (I18N-009 — plural via the dictionary, no per-language branch to pick a word)', () => {
  it('pt-BR, plural, no rating record', () => {
    document.documentElement.lang = 'pt-BR';
    expect(deck('pt-BR', ST(), undefined)).toBe(
      'São 3 vitórias em 5 partidas, com 8 gols, 4 assistências e 1 MVPs. O Statfeed Score médio da temporada é 7.00.',
    );
  });

  it('en, plural, with a rating record', () => {
    document.documentElement.lang = 'en';
    expect(deck('en', ST(), RATING_BEST)).toBe(
      "That's 3 wins in 5 matches, with 8 goals, 4 assists and 1 MVPs. Season average Statfeed Score is 7.00 — and the best night closed with a 9.0 rating.",
    );
  });

  it('pt-BR, singular (1 win, 1 match, 1 goal, 1 assist)', () => {
    document.documentElement.lang = 'pt-BR';
    expect(deck('pt-BR', ST({ wins: 1, matches: 1, goals: 1, assists: 1, mvps: 0 }), undefined)).toBe(
      'São 1 vitória em 1 partida, com 1 gol, 1 assistência e 0 MVPs. O Statfeed Score médio da temporada é 7.00.',
    );
  });

  it('en, singular (1 win, 1 match, 1 goal, 1 assist)', () => {
    document.documentElement.lang = 'en';
    expect(deck('en', ST({ wins: 1, matches: 1, goals: 1, assists: 1, mvps: 0 }), undefined)).toBe(
      "That's 1 win in 1 match, with 1 goal, 1 assist and 0 MVPs. Season average Statfeed Score is 7.00.",
    );
  });

  // The original tests only ever covered pt-BR WITHOUT a rating
  // record and en WITH one; the other two combinations were never exercised.
  it('pt-BR, plural, WITH a rating record', () => {
    document.documentElement.lang = 'pt-BR';
    expect(deck('pt-BR', ST(), RATING_BEST)).toBe(
      'São 3 vitórias em 5 partidas, com 8 gols, 4 assistências e 1 MVPs. O Statfeed Score médio da temporada é 7.00 — e a melhor noite terminou com nota 9.0.',
    );
  });

  it('en, plural, WITHOUT a rating record', () => {
    document.documentElement.lang = 'en';
    expect(deck('en', ST(), undefined)).toBe(
      "That's 3 wins in 5 matches, with 8 goals, 4 assists and 1 MVPs. Season average Statfeed Score is 7.00.",
    );
  });
});

describe('deck (the paragraph FRAME is a dictionary template, not an `if (lang === \'en\')` branch)', () => {
  // Review finding: "赢了{wins}{vitoriaPl}" duplicated "胜" (won 3 win) and
  // "助攻{assists}{assistsPl}" duplicated "助攻" (assist 4 times-assist) — different verbs
  // now ("拿到"/"送出") so each word from w() appears exactly once.
  it('zh: no duplicated "胜" (win) or "助攻" (assist)', () => {
    document.documentElement.lang = 'zh';
    const zh = deck('zh', ST(), undefined);
    expect(zh).toBe('本赛季5场比赛拿到3胜，打入8球，送出4次助攻，MVP 1次。赛季平均Statfeed Score为7.00。');
    expect(zh).not.toMatch(/胜.*胜/);
    expect(zh).not.toMatch(/助攻.*助攻/);
  });

  it('de and ja: no leftover pt-BR/en text, with a rating record', () => {
    document.documentElement.lang = 'de';
    const de = deck('de', ST(), RATING_BEST);
    // Review finding: "mit 8 Tore" was a dative case error ("mit" governs the dative, "Tore" is
    // nominative/accusative) — the frame now uses "dabei" (an adverb, no case to agree on).
    expect(de).toBe(
      'Das sind 3 Siege in 5 Partien, dabei 8 Tore, 4 Assists und 1 MVPs. '
      + 'Der durchschnittliche Statfeed Score der Saison liegt bei 7.00 — und die beste Nacht endete mit einer Bewertung von 9.0.',
    );
    expect(de).not.toMatch(/são|vitória|partida\b/i);

    document.documentElement.lang = 'ja';
    const ja = deck('ja', ST(), RATING_BEST);
    expect(ja).toBe('このシーズンは5試合で3勝、8ゴール、4アシスト、MVP1回。シーズン平均Statfeed Scoreは7.00、ベストな夜は9.0のスコアで終えた。');
    expect(ja).not.toMatch(/são|vitória|partida\b/i);
  });

  it('estado zero: season with no matches (0/0/0/0) and no rating record — no crash, no stray placeholder', () => {
    document.documentElement.lang = 'pt-BR';
    const vazio = ST({ matches: 0, wins: 0, goals: 0, assists: 0, mvps: 0, avgRating: 0 });
    const texto = deck('pt-BR', vazio, undefined);
    // Intl.PluralRules('pt-BR').select(0) is 'one' (pt counts 0 as singular) — pre-existing
    // behavior of plural()/w(), unrelated to the dictionary frame; this just locks it against regression.
    expect(texto).toBe('São 0 vitória em 0 partida, com 0 gol, 0 assistência e 0 MVPs. O Statfeed Score médio da temporada é 0.00.');
    expect(texto).not.toContain('{');
  });

  // The zero state and the singular were only ever exercised in
  // pt-BR; de (a real singular/plural distinction, unlike ja) and ja (no plural distinction
  // at all) close the gap.
  it('zero state in de and ja too — de pluralizes 0 as "other" (unlike pt-BR\'s "one")', () => {
    document.documentElement.lang = 'de';
    const vazioDe = ST({ matches: 0, wins: 0, goals: 0, assists: 0, mvps: 0, avgRating: 0 });
    const de = deck('de', vazioDe, undefined);
    expect(de).toBe('Das sind 0 Siege in 0 Partien, dabei 0 Tore, 0 Assists und 0 MVPs. Der durchschnittliche Statfeed Score der Saison liegt bei 0.00.');
    expect(de).not.toContain('{');

    document.documentElement.lang = 'ja';
    const vazioJa = ST({ matches: 0, wins: 0, goals: 0, assists: 0, mvps: 0, avgRating: 0 });
    const ja = deck('ja', vazioJa, undefined);
    expect(ja).toBe('このシーズンは0試合で0勝、0ゴール、0アシスト、MVP0回。シーズン平均Statfeed Scoreは0.00。');
    expect(ja).not.toContain('{');
  });

  it('singular (1 win, 1 match, 1 goal, 1 assist) in de and ja too', () => {
    document.documentElement.lang = 'de';
    const de = deck('de', ST({ wins: 1, matches: 1, goals: 1, assists: 1, mvps: 0 }), undefined);
    expect(de).toBe('Das sind 1 Sieg in 1 Partie, dabei 1 Tor, 1 Assist und 0 MVPs. Der durchschnittliche Statfeed Score der Saison liegt bei 7.00.');

    document.documentElement.lang = 'ja';
    const ja = deck('ja', ST({ wins: 1, matches: 1, goals: 1, assists: 1, mvps: 0 }), undefined);
    expect(ja).toBe('このシーズンは1試合で1勝、1ゴール、1アシスト、MVP0回。シーズン平均Statfeed Scoreは7.00。');
  });
});

describe('deck (replace() with a function replacer, not a plain string)', () => {
  // A valid-but-fake 2-letter BCP-47 tag: Intl.PluralRules throws on a malformed tag
  // ("zz-dollar-test" is not one), so this has to be syntactically real even though the
  // language itself doesn't exist.
  const LANG_SINTETICA = 'qx';

  afterEach(() => {
    delete DICT[LANG_SINTETICA];
  });

  it('a dictionary value containing "$&" is inserted literally, not treated as a regex replacement token', () => {
    // `String.replace(pattern, someString)` special-cases `$&`/`$$`/`$1`/… in `someString`
    // EVEN WHEN `pattern` is a plain string, not a RegExp — a real trap for any translator
    // text that happens to contain a literal `$`. DICT[code] with only ONE key set still
    // works: t()'s fallback (`DICT[code]?.[k] ?? DICT[PADRAO][k]`) fills in everything else
    // from pt-BR, so `mancheteDeck` itself comes from the real pt-BR template.
    DICT[LANG_SINTETICA] = { vitoriaLabel_one: 'x$&y', vitoriaLabel_other: 'x$&y' };
    document.documentElement.lang = LANG_SINTETICA;
    const texto = deck(LANG_SINTETICA, ST(), undefined);
    expect(texto).toContain('x$&y');
    expect(texto).not.toContain('{vitoriaPl}');
  });
});
