// web/src/i18n/index.test.ts
import { describe, expect, it } from 'vitest';
import { DICT, IDIOMAS, plural, resolveInitialLang, t, tCount } from './index';
import { portal } from './pt-BR/portal';
import { hud } from './pt-BR/hud';
import { match } from './pt-BR/match';
import { err } from './pt-BR/err';

describe('t', () => {
  it('translates in pt-BR and en', () => {
    expect(t('pt-BR', 'partidas')).toBe('Partidas');
    expect(t('en', 'partidas')).toBe('Matches');
  });

  it('a language with no reviewed translation falls back to pt-BR — never shows a raw key', () => {
    // es/de/ru/... have no entry in DICT: the fallback is the pt-BR text, not the
    // key (`an unreviewed language never shows a raw key`, index.ts).
    expect(t('xx', 'partidas')).toBe('Partidas');
    expect(t('xx', 'vitoria')).toBe('Vitória');
  });

  it('a key that doesn\'t exist in any language returns the key itself', () => {
    expect(t('pt-BR', 'chaveQueNaoExiste')).toBe('chaveQueNaoExiste');
  });
});

describe('IDIOMAS', () => {
  it('11 languages in the infra, each with a script and a direction', () => {
    expect(IDIOMAS).toHaveLength(11);
    for (const i of IDIOMAS) {
      expect(['ltr', 'rtl']).toContain(i.dir);
    }
    expect(IDIOMAS.find((i) => i.code === 'he')?.dir).toBe('rtl');
    expect(IDIOMAS.find((i) => i.code === 'ar')?.dir).toBe('rtl');
  });

  // Dynamic rule (used to be static — "pt-BR and en only"): every language
  // marked traduzido:true must cover ALL of pt-BR's
  // keys in DICT. Grows on its own as a language is added:
  // no need to edit this test again.
  it('every traduzido:true language covers all of pt-BR\'s keys', () => {
    const chavesPtBR = Object.keys(DICT[/* source of truth */ 'pt-BR']);
    expect(chavesPtBR.length).toBeGreaterThan(0);
    for (const idioma of IDIOMAS.filter((i) => i.traduzido)) {
      const dict = DICT[idioma.code];
      expect(dict, `language ${idioma.code} is traduzido:true but has no entry in DICT`).toBeDefined();
      for (const chave of chavesPtBR) {
        expect(dict[chave], `${idioma.code} is missing the key "${chave}"`).toBeDefined();
      }
    }
  });

  // Review finding: key parity alone doesn't catch a template
  // that renamed, dropped, or typo'd a {placeholder} — the key still exists, it just
  // silently stops receiving one of deck()'s .replace() calls (the value would leak through
  // as a literal "{something}" in the UI, or a translator's own numbered placeholder just
  // never gets filled). Documented exceptions: zh's
  // "球" doesn't inflect and he/ar spell out the noun for grammatical agreement, so those
  // three languages' sinopseVirada/sinopseGols intentionally don't carry `{golPl}` — see the
  // comments in each language's portal.ts. Not touched here: a translator's grammar call,
  // not a bug.
  it('every traduzido:true language uses the same {placeholder} names as pt-BR, per key', () => {
    const EXCECOES_DOCUMENTADAS = new Set([
      'zh.sinopseVirada', 'zh.sinopseGols',
      'he.sinopseVirada', 'he.sinopseGols',
      'ar.sinopseVirada', 'ar.sinopseGols',
    ]);
    const placeholders = (s: string) => Array.from(new Set(String(s).match(/\{\w+\}/g) ?? [])).sort();
    const chavesPtBR = Object.keys(DICT['pt-BR']);
    for (const idioma of IDIOMAS.filter((i) => i.traduzido)) {
      const dict = DICT[idioma.code];
      for (const chave of chavesPtBR) {
        if (EXCECOES_DOCUMENTADAS.has(`${idioma.code}.${chave}`)) continue;
        expect(
          placeholders(dict[chave] ?? ''),
          `${idioma.code}.${chave}: placeholders differ from pt-BR`,
        ).toEqual(placeholders(DICT['pt-BR'][chave]));
      }
    }
  });

  // A report noted there were still several UI references to R-S, the acronym
  // used before SFS. The note's acronym is SFS; the old acronym showing up
  // loose in UI text is a leftover from RocketScore. ASCII boundary on purpose:
  // in ja/zh the acronym sits right against an ideogram and `\b` doesn't separate
  // them. (The old acronym is built by concatenation so this very guard isn't
  // caught by a global replace.)
  it('no UI text calls the note by its old acronym (the acronym is SFS)', () => {
    const antiga = 'R' + 'S';
    const siglaSolta = new RegExp(`(?<![A-Za-z])${antiga}(?![A-Za-z])`);
    for (const [code, dict] of Object.entries(DICT)) {
      const culpados = Object.entries(dict)
        .filter(([, v]) => typeof v === 'string' && siglaSolta.test(v))
        .map(([k, v]) => `${k}=${v}`);
      expect(culpados, `${code} still calls the note "${antiga}"`).toEqual([]);
    }
  });

  // A review finding: the aggregators' `satisfies` only covers the
  // pt-BR→language direction; a key created ONLY in the other language never
  // makes it into DictKey and turns into a raw key for the pt-BR user. This is
  // the other direction of the safety net.
  it('no language has a key with no match in pt-BR (bidirectional parity)', () => {
    const chavesPtBR = new Set(Object.keys(DICT['pt-BR']));
    for (const [code, dict] of Object.entries(DICT)) {
      const extras = Object.keys(dict).filter((k) => !chavesPtBR.has(k));
      expect(extras, `${code} has key(s) with no match in pt-BR`).toEqual([]);
    }
  });

  // The aggregators compose via spread: a key repeated across domains would be
  // silently overwritten. If the sum of the domains ≠ the composed total, there was a collision.
  it('pt-BR\'s domains don\'t collide with each other\'s keys', () => {
    const soma =
      Object.keys(portal).length + Object.keys(hud).length + Object.keys(match).length + Object.keys(err).length;
    expect(Object.keys(DICT['pt-BR'])).toHaveLength(soma);
  });

  it('an untranslated language doesn\'t need (and today doesn\'t have) an entry in DICT', () => {
    const naoTraduzidos = IDIOMAS.filter((i) => !i.traduzido).map((i) => i.code);
    expect(naoTraduzidos).toEqual([]); // all 11 languages are translated
    for (const code of naoTraduzidos) expect(DICT[code]).toBeUndefined();
  });
});

describe('plural (Intl.PluralRules)', () => {
  it('pt-BR: CLDR treats 0 and 1 as "one" (the engine\'s real behavior, not n===1)', () => {
    const forms = { one: 'gol', other: 'gols' };
    expect(plural('pt-BR', 1, forms)).toBe('gol');
    expect(plural('pt-BR', 0, forms)).toBe('gol'); // the reason to use Intl.PluralRules instead of `n === 1 ? a : b`
    expect(plural('pt-BR', 2, forms)).toBe('gols');
    expect(plural('pt-BR', -1, forms)).toBe('gol'); // abs(n) — a negative deficit is also "1"
  });

  it('en: same one/other rule', () => {
    const forms = { one: 'goal', other: 'goals' };
    expect(plural('en', 1, forms)).toBe('goal');
    expect(plural('en', 2, forms)).toBe('goals');
  });
});

describe('tCount', () => {
  it('substitutes {n} into the right form from the dictionary', () => {
    expect(tCount('pt-BR', 'partidasContagem', 1)).toBe('1 partida');
    expect(tCount('pt-BR', 'partidasContagem', 3)).toBe('3 partidas');
    expect(tCount('en', 'partidasContagem', 1)).toBe('1 match');
    expect(tCount('en', 'partidasContagem', 3)).toBe('3 matches');
  });

  it('a language with no entry falls back to pt-BR\'s _one/_other pair', () => {
    expect(tCount('xx', 'partidasContagem', 3)).toBe('3 partidas');
  });
});

describe('resolveInitialLang', () => {
  it('a saved, valid setting always wins, even with the navigator pointing to another language', () => {
    expect(resolveInitialLang('es', ['en-US'])).toBe('es');
  });

  it('an invalid setting (e.g. a language removed from the list) falls back to the navigator, doesn\'t get stuck on the old string', () => {
    expect(resolveInitialLang('xx-XX', ['fr-FR'])).toBe('fr');
  });

  it('with no setting, matches navigator.language(s) by prefix', () => {
    expect(resolveInitialLang(null, ['en-US'])).toBe('en');
    expect(resolveInitialLang(null, ['pt-PT', 'en'])).toBe('pt-BR'); // pt-PT isn't in the list; matches by the "pt" prefix
    expect(resolveInitialLang(undefined, ['de-DE'])).toBe('de');
  });

  it('uses the first navigator preference that matches, ignoring the ones that don\'t', () => {
    expect(resolveInitialLang(null, ['xx-XX', 'ja-JP'])).toBe('ja');
  });

  it('no match at all (or an empty list) → en', () => {
    expect(resolveInitialLang(null, ['xx-XX', 'yy-YY'])).toBe('en');
    expect(resolveInitialLang(null, [])).toBe('en');
  });
});
