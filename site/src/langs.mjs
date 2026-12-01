// site/src/langs.mjs — language table + key parity, shared by build.mjs and
// build.test.mjs (a single source, so the two copies don't drift apart).
// Mirror of IDIOMAS (web/src/i18n/index.ts) + folder and FIXED endonym (Intl.DisplayNames
// varies with Node's ICU; a hardcoded endonym means a deterministic build).
// `og` = og:locale value (Open Graph's own language_TERRITORY format; `ar_AR` is the generic
// Arabic code Facebook uses, not "real" ISO — it's what the spec asks for).
export const LANGS = [
  { code: 'en', folder: '', dir: 'ltr', script: null, name: 'English', og: 'en_US' },
  { code: 'pt-BR', folder: 'pt-br', dir: 'ltr', script: null, name: 'Português (Brasil)', og: 'pt_BR' },
  { code: 'es', folder: 'es', dir: 'ltr', script: null, name: 'Español', og: 'es_ES' },
  { code: 'de', folder: 'de', dir: 'ltr', script: null, name: 'Deutsch', og: 'de_DE' },
  { code: 'it', folder: 'it', dir: 'ltr', script: null, name: 'Italiano', og: 'it_IT' },
  { code: 'fr', folder: 'fr', dir: 'ltr', script: null, name: 'Français', og: 'fr_FR' },
  { code: 'ru', folder: 'ru', dir: 'ltr', script: 'cyrillic', name: 'Русский', og: 'ru_RU' },
  { code: 'ja', folder: 'ja', dir: 'ltr', script: 'jp', name: '日本語', og: 'ja_JP' },
  { code: 'zh', folder: 'zh', dir: 'ltr', script: 'sc', name: '中文', og: 'zh_CN' },
  { code: 'he', folder: 'he', dir: 'rtl', script: 'hebrew', name: 'עברית', og: 'he_IL' },
  { code: 'ar', folder: 'ar', dir: 'rtl', script: 'arabic', name: 'العربية', og: 'ar_AR' },
];

// `changelog.html` goes here (and not in EN_ONLY_PAGES) because
// nav/footer entries and a cross-link are needed from a page that exists in all 11
// languages, and EN_ONLY_PAGES is defined as "no nav entry in any language" (and
// build.test 4b/4c proves it).
export const PAGES = ['index.html', 'score.html', 'privacy.html', 'download.html', 'obs.html', 'compare.html', 'what-is-statfeed-score.html', 'changelog.html'];

// Pages outside the standard i18n: published only in EN (root), no hreflang, outside
// checkParity, no nav entry in any language (not even EN itself) — build.mjs renders them once,
// with text hardcoded in the template (no dictionary to keep versioned). build.test.mjs has to
// accept this list explicitly.
export const EN_ONLY_PAGES = ['live-preview.html'];

// navigator.language prefix → folder (same semantics as the app's resolveInitialLang)
export const PREFIX_TO_FOLDER = { pt: 'pt-br', es: 'es', de: 'de', it: 'it', fr: 'fr', ru: 'ru', ja: 'ja', zh: 'zh', he: 'he', ar: 'ar' };

// hard key parity: missing OR extra breaks the build/test. `dicts` is a list of
// { code, dict } — needs one item with code:'en' (the reference); every other one is compared against it.
export function checkParity(dicts) {
  const en = dicts.find((d) => d.code === 'en');
  if (!en) throw new Error('src/i18n/en.mjs is required');
  const enKeys = Object.keys(en.dict).sort();
  for (const l of dicts) {
    const keys = Object.keys(l.dict).sort();
    const missing = enKeys.filter((k) => !keys.includes(k));
    const extra = keys.filter((k) => !enKeys.includes(k));
    if (missing.length || extra.length)
      throw new Error(`${l.code}: missing [${missing.join(', ')}] extra [${extra.join(', ')}]`);
  }
}
