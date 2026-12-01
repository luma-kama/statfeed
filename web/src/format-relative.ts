// web/src/format-relative.ts
// Common "how long ago" core used by both the HUD and the portal (previously duplicated
// across two `format.ts` files, which had already drifted). A single policy for the two
// points that had no documented product reason to differ:
//   - invalid OR future (clock out of order) → null; the caller decides the fallback
//     (the HUD already does this: fmtEncontro drops a null piece via filter(Boolean);
//     the portal already does this: Bests.tsx does `desde(...) ?? '—'`). 'now' for a
//     future date would be inaccurate — the thing didn't happen "now", the clock is
//     just running ahead.
//   - coarse unit: days → weeks (7d) → months (30d) → years (365d).
// The remainder in months above 1 year (`comMeses`) IS a documented product reason (see
// fmtDesde in hud/format.ts: the reunion storyline, "1 year" and "almost 2 years" are
// different news) — that's why it stays a parameter instead of a forced unification.
//
// `lang`: originally an additive 'en'-only branch, everything else fell
// back to pt-BR text hardcoded here. The text later moved into the shared
// dictionary (`relativo*` keys in i18n/*/hud.ts) — same fallback contract as the rest of
// the app (`t()` in web/src/i18n/index.ts: an unreviewed language still falls back to
// pt-BR, now via the dictionary instead of a local ternary). The portal
// (web/src/portal/format.ts#desde) still calls this with 3 args and stays byte-identical
// (default lang 'pt-BR').
//
// `relativoWrapper` ('{frase} ago' for en, "ago" before the phrase for pt-BR) carries the ONLY structural difference
// between languages — where "ago" sits relative to the duration — so every unit (day/week/
// month/year) is translated as a bare, wrapper-agnostic phrase and wrapped once. 'today'/
// 'yesterday' skip the wrapper (they're not "N units ago").
import { plural, t } from './i18n';

/** Bare "{n} <unit>" phrase, pluralized — never wrapped in "ago" (or the pt-BR equivalent) itself.
 *  The substitution is a FUNCTION on purpose (a review finding): `replace(search,
 *  string)` interprets `$&`/`$1`/`$$` INSIDE the replacement string as special
 *  patterns — `replace(search, () => value)` inserts `value` literally, no matter
 *  what it contains. */
function unidade(lang: string, n: number, chaveBase: string): string {
  const forma = plural(lang, n, { one: t(lang, `${chaveBase}_one`), other: t(lang, `${chaveBase}_other`) });
  return forma.replace('{n}', () => String(n));
}

function agoWrap(lang: string, frase: string): string {
  return t(lang, 'relativoWrapper').replace('{frase}', () => frase);
}

export function formatRelative(
  iso: string | null | undefined,
  now: number,
  comMeses: boolean,
  lang: string = 'pt-BR',
): string | null {
  if (!iso) return null;
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return null;
  const dias = Math.floor(ms / 86_400_000);
  if (dias === 0) return t(lang, 'relativoHoje');
  if (dias === 1) return t(lang, 'relativoOntem');
  if (dias < 7) return agoWrap(lang, unidade(lang, dias, 'relativoDias'));
  if (dias < 30) return agoWrap(lang, unidade(lang, Math.floor(dias / 7), 'relativoSemanas'));
  if (dias < 365) return agoWrap(lang, unidade(lang, Math.floor(dias / 30), 'relativoMeses'));
  const a = Math.floor(dias / 365);
  const anosBase = unidade(lang, a, 'relativoAnos');
  if (!comMeses) return agoWrap(lang, anosBase);
  const m = Math.floor((dias % 365) / 30);
  if (m === 0) return agoWrap(lang, anosBase);
  const mesesBase = unidade(lang, m, 'relativoMeses');
  const combo = t(lang, 'relativoAnosEMeses')
    .replace('{anos}', () => anosBase)
    .replace('{meses}', () => mesesBase);
  return agoWrap(lang, combo);
}
