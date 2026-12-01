// web/src/i18n/index.ts
// Shared i18n engine — the Portal, HUD, and Overlay all read from here.
// Reorganizes the old web/src/portal/i18n.ts (~130 pt-BR+en keys in
// a single file) into a directory per (language × domain): each translation
// pass only touches its own domain (pt-BR/hud.ts + en/hud.ts, for example)
// without fighting merges with the others.
//
// Scope: the INFRA covers all 11 languages — direction, font stack, caps, and
// number formatting — but only languages with `traduzido: true` have a complete
// dictionary; the rest fall back to pt-BR (see `t`). pt-BR is the source of
// truth and en its editorial mirror; every other dictionary says in its header
// whether it is machine-translated and still waiting for a native reviewer.
import { createContext, useContext } from 'react';
import ptBR from './pt-BR';
import en from './en';
import es from './es';
import de from './de';
import it from './it';
import fr from './fr';
import ru from './ru';
import ja from './ja';
import zh from './zh';
import he from './he';
import ar from './ar';

export interface Idioma {
  code: string;
  /** writing system → decides font, uppercase, and tracking (see tokens.css) */
  script: 'latin' | 'cyrillic' | 'jp' | 'sc' | 'hebrew' | 'arabic';
  dir: 'ltr' | 'rtl';
  /** false = the embedded Rajdhani doesn't have the glyphs (measured) */
  rajdhani: boolean;
  /** false = no complete dictionary yet; the UI uses pt-BR */
  traduzido: boolean;
}

export const IDIOMAS: Idioma[] = [
  { code: 'pt-BR', script: 'latin', dir: 'ltr', rajdhani: true, traduzido: true },
  { code: 'en', script: 'latin', dir: 'ltr', rajdhani: true, traduzido: true },
  { code: 'es', script: 'latin', dir: 'ltr', rajdhani: true, traduzido: true },
  { code: 'de', script: 'latin', dir: 'ltr', rajdhani: true, traduzido: true },
  { code: 'it', script: 'latin', dir: 'ltr', rajdhani: true, traduzido: true },
  { code: 'fr', script: 'latin', dir: 'ltr', rajdhani: true, traduzido: true },
  { code: 'ru', script: 'cyrillic', dir: 'ltr', rajdhani: false, traduzido: true },
  { code: 'ja', script: 'jp', dir: 'ltr', rajdhani: false, traduzido: true },
  { code: 'zh', script: 'sc', dir: 'ltr', rajdhani: false, traduzido: true },
  { code: 'he', script: 'hebrew', dir: 'rtl', rajdhani: false, traduzido: true },
  { code: 'ar', script: 'arabic', dir: 'rtl', rajdhani: false, traduzido: true },
];

/** Language name IN ITS OWN language, via the platform; falls back to the code if the browser doesn't know. */
export function endonimo(code: string): string {
  try {
    const n = new Intl.DisplayNames([code], { type: 'language' }).of(code);
    return n ? n.charAt(0).toUpperCase() + n.slice(1) : code;
  } catch {
    return code;
  }
}

/** DICTIONARY fallback (an untranslated key falls back here) — don't confuse with the
 * initial boot language (`resolveInitialLang`, below): different roles. */
export const PADRAO = 'pt-BR';

/** All known keys, derived from pt-BR (the source of truth). Each
 * `<language>/index.ts` uses `satisfies Record<DictKey, string>` to lock
 * parity at compile time. `t()` still takes a loose `chave: string` on purpose:
 * it also receives keys built at runtime (`tCount` builds `${base}_${cat}`),
 * and the fallback to the raw key (unknown key) depends on that. */
export type DictKey = keyof typeof ptBR;

/** Dictionary per language. Only languages with real text go in here — the
 * rest (traduzido: false in IDIOMAS) only live in the infra and fall back to
 * pt-BR via `t`/`tCount`. */
export const DICT: Record<string, Record<string, string>> = {
  'pt-BR': ptBR,
  en,
  es,
  de,
  it,
  fr,
  ru,
  ja,
  zh,
  he,
  ar,
};

/** Translation with pt-BR fallback — a language that lacks a key never shows a raw key. */
export function t(code: string, chave: string): string {
  return DICT[code]?.[chave] ?? DICT[PADRAO][chave] ?? chave;
}

/**
 * A phrase with a count via Intl.PluralRules (2 forms in pt-BR/en: one/other).
 * `forms` carries both forms already resolved by the caller — each narrative
 * synopsis/phrase builds its own (same pattern as the config-idioma.html prototype).
 */
export function plural(lang: string, n: number, forms: { one: string; other: string }): string {
  const cat = new Intl.PluralRules(lang).select(Math.abs(n));
  return cat === 'one' ? forms.one : forms.other;
}

/** `${base}_one`/`${base}_other` key in the dictionary, with `{n}` substituted. */
export function tCount(lang: string, base: string, n: number): string {
  const cat = new Intl.PluralRules(lang).select(Math.abs(n)) === 'one' ? 'one' : 'other';
  const template = DICT[lang]?.[`${base}_${cat}`] ?? DICT[PADRAO][`${base}_${cat}`] ?? '';
  return template.replace('{n}', String(n));
}

export const idiomaDe = (code: string | null | undefined): Idioma =>
  IDIOMAS.find((i) => i.code === code) ?? IDIOMAS[0];

/**
 * Applies the language to the document: lang, dir, and data-script (which swaps
 * the font stack in tokens.css). That's everything the toggle needs to touch.
 */
export function aplicarIdioma(code: string): void {
  const i = idiomaDe(code);
  const el = document.documentElement;
  el.lang = i.code;
  el.dir = i.dir;
  if (i.script === 'latin') el.removeAttribute('data-script');
  else el.setAttribute('data-script', i.script);
}

/**
 * Initial language when there's no saved `ui.lang`: matches `navigator.language(s)`
 * against IDIOMAS by prefix (`en-US`→`en`, `pt`→`pt-BR`); no match → `en`.
 * A `saved` value already validated by the caller always wins. Pure function — it
 * doesn't read `navigator` internally — so it can be tested with any list of
 * preferred languages, and so the Portal/HUD/Overlay can each call it the way
 * they already fetch the setting (useApi vs. a direct fetch).
 */
export function resolveInitialLang(saved: string | null | undefined, navigatorLanguages: readonly string[]): string {
  if (saved && IDIOMAS.some((i) => i.code === saved)) return saved;
  for (const nl of navigatorLanguages) {
    const alvo = nl.toLowerCase();
    const prefixo = alvo.split('-')[0];
    const match = IDIOMAS.find((i) => {
      const code = i.code.toLowerCase();
      return code === alvo || code.split('-')[0] === prefixo;
    });
    if (match) return match.code;
  }
  return 'en';
}

/**
 * The browser's language, resolved and applied to the document in one step — what main.tsx runs BEFORE the first render, so
 * `lang`, `dir` and `data-script` are right on the first frame (web/index.html ships only a neutral `lang="en"`, the same
 * fallback `resolveInitialLang` answers when nothing matches). It never reads the saved `ui.lang`: Portal, HUD and Overlay
 * fetch it and re-apply it (`aplicarIdioma`) once it arrives, and a saved choice still wins. Returns the code it applied.
 */
export function applyBrowserLanguage(navigatorLanguages: readonly string[]): string {
  const code = resolveInitialLang(null, navigatorLanguages);
  aplicarIdioma(code);
  return code;
}

/**
 * Language context for the portal pages AND the HUD/Overlay — avoids each
 * screen fetching `ui.lang` on its own. Single source per app: Portal.tsx
 * fetches the setting and propagates it; Hud.tsx/Overlay.tsx use `useLang` (same
 * pattern as `useSkin`, web/src/hud/useLang.ts).
 */
export interface LangCtx { lang: string; setLang: (code: string) => void }
export const LangContext = createContext<LangCtx>({ lang: PADRAO, setLang: () => {} });

/** Shortcut: `const { lang, t } = useT();` in the pages. */
export function useT(): { lang: string; t: (chave: string) => string } {
  const { lang } = useContext(LangContext);
  return { lang, t: (chave: string) => t(lang, chave) };
}
