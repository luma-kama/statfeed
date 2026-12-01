// web/src/portal/format.ts
import { formatRelative } from '../format-relative';
import { DICT, PADRAO, t } from '../i18n';

/** 'hoje'/'Hoje' → 'today'/'Today' — capitalizes the 1st letter (same trick as origemDoGol in match/shared.tsx). */
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Current locale for `Intl`/`toLocaleString` (a live-QA finding: `nf`/
 * `dataCurta` were hardcoded to `'pt-BR'` and numbers came out "9,20" on English screens).
 * Same single-point technique as `api.ts#readableError`: `document.documentElement.lang`,
 * kept up to date by `aplicarIdioma` (web/src/i18n/index.ts) since the Portal's boot — no
 * React context needs to come in here. The 'pt-BR' fallback covers the boot before the 1st
 * `aplicarIdioma` and this file's tests (run in jsdom).
 */
const localeAtual = (): string => document.documentElement.lang || 'pt-BR';

/**
 * "how long ago" (common core in ../format-relative, shared with the HUD's
 * fmtDesde()). Unlike the HUD, doesn't show the remainder in months above 1 year
 * ("2 years ago", not "2 years and 6 months ago") — the exact date sits next to it
 * in the portal, for anyone who wants precision.
 * `lang` is optional, default 'pt-BR' (a browser-check finding: Bests.tsx
 * called it with no language and the "when" column showed "hoje" with ui.lang=en) — same
 * trailing `lang` pattern fmtWhen/dayTitle already use; the old call keeps working the same.
 */
export function desde(iso: string | null, agora: number = Date.now(), lang: string = 'pt-BR'): string | null {
  return formatRelative(iso, agora, false, lang);
}

/** Short date in the current locale: 18/07/2026 (pt-BR) / 7/18/2026 (en). */
export function dataCurta(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(localeAtual());
}

/** Number in the current locale with fixed decimals: nf(6.45, 2) → "6,45" (pt-BR) / "6.45" (en). */
export const nf = (v: number, d = 1): string =>
  v.toLocaleString(localeAtual(), { minimumFractionDigits: d, maximumFractionDigits: d });

/** RATING (Statfeed Score): ALWAYS with a dot and fixed decimals, in any language — "SFS 8.1" is
 *  an acronym, not a measurement (the SFS citation guide applies to the portal too). Same bug
 *  as the HUD's goal chip (found 09/01): nf() gave "6,5" in pt-BR. km/h, %, minutes, meters, and
 *  lever weights stay on nf(). */
export const fmtNota = (v: number, d = 1): string => v.toFixed(d);

/** LOCAL day of the timestamp (YYYY-MM-DD) — the "today" cutoff is local midnight. */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The locale `Intl` formats a time or a date with, for `lang`: the language itself when it has a dictionary (DICT, the same test
 * `t()` makes) and pt-BR otherwise. `toLocaleTimeString('xx')` is not an error: an unknown language gets the locale of the HOST,
 * so a screen in a language with no dictionary showed its words in pt-BR ("hoje") next to a clock in whatever the machine
 * speaks ("12:00 PM" on a CI runner whose locale is en-US, "12:00" on a Brazilian PC). The fallback is the same one the words
 * already had.
 */
export const formatLocale = (lang: string): string => (Object.prototype.hasOwnProperty.call(DICT, lang) ? lang : PADRAO);

/**
 * "hoje 09:02" / "ontem 22:41" / "23/07 19:45" (all in the local timezone).
 * `lang` is optional, default 'pt-BR' — the old call (with no lang) stays identical
 * (the format-relative language boundary, same
 * pattern as format-relative.ts: a new trailing parameter, default preserves the behavior).
 */
export function fmtWhen(iso: string, agora: number = Date.now(), lang: string = 'pt-BR'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const hm = d.toLocaleTimeString(formatLocale(lang), { hour: '2-digit', minute: '2-digit' });
  const k = dayKey(iso);
  if (k === dayKey(new Date(agora).toISOString())) return `${t(lang, 'hoje')} ${hm}`;
  if (k === dayKey(new Date(agora - 864e5).toISOString())) return `${t(lang, 'ontemMin')} ${hm}`;
  return `${d.toLocaleDateString(formatLocale(lang), { day: '2-digit', month: '2-digit' })} ${hm}`;
}

/** Title of the day grouping: "Hoje" / "Ontem" / "sexta-feira, 18 de julho". Same `lang` pattern as fmtWhen. */
export function dayTitle(key: string, agora: number = Date.now(), lang: string = 'pt-BR'): string {
  if (key === dayKey(new Date(agora).toISOString())) return cap(t(lang, 'hoje'));
  if (key === dayKey(new Date(agora - 864e5).toISOString())) return cap(t(lang, 'ontemMin'));
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(formatLocale(lang), { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Moving average with window w (partial at the start — same cutoff as the approved mock). */
export function movingAverage(vals: number[], w = 7): number[] {
  return vals.map((_, i) => {
    const win = vals.slice(Math.max(0, i - w + 1), i + 1);
    return win.reduce((s, v) => s + v, 0) / win.length;
  });
}

/**
 * "better than ~55% of this base · n=1115 appearances" — the percentile glued to the
 * number (`PeriodStats.notaPercentil`/`MatchDetail.notaPercentil`), the same line on
 * both surfaces (the Dashboard's gauge, the Dossie's "my Statfeed Score" KPI). Absent
 * when the base doesn't have a frozen rating yet — the call site decides not to render,
 * this function only formats what already arrived.
 */
export function notaPercentilLinha(lang: string, p: { band: number; n: number }): string {
  return t(lang, 'notaPercentilLinha').replace('{band}', String(p.band)).replace('{n}', String(p.n));
}
