// web/src/records.ts
// Personal best (PersonalBest, server/src/stats.ts#personalBests) → visual and text.
// Used to live entirely in web/src/hud/skins/recordColors.ts (only the HUD used it).
// Full i18n coverage asked for the SAME id→key mapping
// in the portal (Bests.tsx, Manchete.tsx) — importing hud/ from inside the portal would cross
// apps, so the module moved to a neutral spot under web/src/ (the same
// pattern as web/src/format-relative.ts). Mechanical change: recordColors.ts becomes a
// reexport, no import breaks, no existing test changes.
//
// ZERO hex here — only var(--token) values that already exist in tokens.css.
// Ids match server/src/stats.ts#personalBests (11 records today).
//
// 4 map 1:1 to --stat-* (goal/assist/save/demo). The other 7 reuse the closest
// semantic token already in production:
//  - score    → --accent-score: already IS the on-screen points color (pcard-score).
//  - rating   → no --stat-* of its own; the Statfeed Score already has a dynamic color
//               by tier (ratingTier() → --tier-color, injected inline). More correct to
//               reuse THAT existing mechanism than to force it into an unrelated --stat-*.
//  - rout     → --positive: a blowout is a "good result", same reading as the token.
//  - overtime → --stat-shot: a TIME record, not a play; the neutral gray of "count"
//               stats (shot/touch) avoids inventing a meaning that isn't there.
//  - goalSpeed→ --ember-text: the boost-ember family, already used for "power/force".
//  - winStreak→ --accent-me: the user's signature green, fits a record about
//               identity/session (distinct from the --positive "result" above).
//  - kickoffsWon → --stat-shot: same rule as overtime — it's a play count
//               (how many kickoffs won), not a result with an obvious "good/bad" nor
//               an identity — the neutral gray of "count" stats avoids inventing a
//               meaning. Found 08/17: the wiring had been forgotten, and the other 2
//               maps below had the same gap.
import { plural } from './i18n';
import { ownValue } from './hud/maskNames';

export const RECORD_COLOR: Record<string, string> = {
  goals: 'var(--stat-goal)',
  assists: 'var(--stat-assist)',
  saves: 'var(--stat-save)',
  demos: 'var(--stat-demo)',
  score: 'var(--accent-score)',
  rating: 'var(--tier-color)',
  rout: 'var(--positive)',
  overtime: 'var(--stat-shot)',
  goalSpeed: 'var(--ember-text)',
  winStreak: 'var(--accent-me)',
  kickoffsWon: 'var(--stat-shot)',
};

/** Color of a record; --stat-shot (neutral) for an id outside the list above. */
export function recordColor(id: string): string {
  return ownValue(RECORD_COLOR, id) ?? 'var(--stat-shot)';
}

// Icon per record (same ids as above). Born in Hud.tsx (BestsTicker, D3) — moved
// to recordColors.ts in D4 to have ONE single place for "record id → visual" (color +
// icon), since dashboard 2 (progress-to-record) also needs this.
// kickoffsWon: there's no dedicated kickoff drawing in hud/icons.tsx yet (backlog item:
// no new SVG was invented — that design-system call belongs to the design lead).
// 'arena' (an octagon seen from above, center line + center circle) already IS the
// kickoff spot — the most honest reuse of the current set. A dedicated icon is worth
// evaluating once the
// record's volume grows.
export const RECORD_ICON: Record<string, string> = {
  goals: 'goal',
  assists: 'assist',
  saves: 'save',
  demos: 'demo',
  score: 'star',
  rating: 'star',
  rout: 'win',
  overtime: 'overtime',
  goalSpeed: 'fire',
  winStreak: 'win',
  kickoffsWon: 'arena',
};

/** Icon of a record; 'star' (generic) for an id outside the list above. */
export function recordIcon(id: string): string {
  return ownValue(RECORD_ICON, id) ?? 'star';
}

// Dictionary key per record (PersonalBest.label is born
// ready-made in Portuguese on the server — server/src/stats.ts#personalBests). Same 10
// ids, same reason to live here: Hud.tsx (BestsTicker), Dashboard.tsx (RecordProgress),
// goals.ts (nextGoals), and now Bests.tsx/Manchete.tsx in the portal all need
// this map, and a cross-import between them would create a cycle.
export const RECORD_LABEL_KEY: Record<string, string> = {
  goals: 'recordeGoals',
  assists: 'recordeAssists',
  saves: 'recordeSaves',
  demos: 'recordeDemos',
  score: 'recordeScore',
  rating: 'recordeRating',
  rout: 'recordeRout',
  overtime: 'recordeOvertime',
  goalSpeed: 'recordeGoalSpeed',
  winStreak: 'recordeWinStreak',
  kickoffsWon: 'recordeKickoffsWon',
  // "Carried the team and still lost": server/src/stats.ts#personalBests already
  // emits the id (bestOf 'ratingLoss') — only the id→key mapping was missing, which the
  // other 11 already had.
  ratingLoss: 'recordeRatingLoss',
};

/**
 * Translated label of a record. An `id` with no known key (or a key with no entry in
 * the dictionary) falls back to `serverLabel`, which already came ready-made from the
 * server — the same fallback design as the API errors (`web/src/portal/api.ts#readableError`):
 * an unknown id never breaks, it just loses the translation.
 */
export function recordLabel(t: (chave: string) => string, id: string, serverLabel: string): string {
  const key = ownValue(RECORD_LABEL_KEY, id);
  if (!key) return serverLabel;
  const traduzido = t(key);
  return traduzido === key ? serverLabel : traduzido;
}

/**
 * `PersonalBest.display`: the already-formatted VALUE ("1 gol", "98 km/h",
 * "+1 de saldo") is born ready-made in Portuguese on the server (server/src/stats.ts#bestOf)
 * and leaked through in English in the HUD and the portal. `value` is the raw number from
 * the same payload (already used for dashboard 2's progress calculation) — enough to
 * rebuild the text per id without asking the server for anything new. Units with no real
 * plural (score/rout/goalSpeed/rating/overtime) don't go through _one/_other; score/goalSpeed
 * reuse `pts`/`unidadeKmh` (identical text in both languages today) instead of duplicating
 * a new key.
 *
 * `lang` (a review finding): `conta()` used to compare `n === 1` raw — in Russian
 * (and several other languages from that phase) 21/31/101 are also grammatically "one"
 * and would come out with the wrong plural. Switched to the same engine `plural()`/
 * `tCount()` (web/src/i18n/index.ts) already use: `Intl.PluralRules(lang).select(n)`, only
 * one/other (the dictionary today only has these 2 categories — no new few/many here).
 */
export function recordDisplay(t: (chave: string) => string, lang: string, id: string, value: number, serverDisplay: string): string {
  if (!Number.isFinite(value)) return serverDisplay;
  const n = Math.round(value);
  const conta = (umKey: string, muitosKey: string) => plural(lang, n, { one: t(umKey), other: t(muitosKey) }).replace('{n}', String(n));
  switch (id) {
    case 'goals':
      return conta('recordeUnidadeGols_one', 'recordeUnidadeGols_other');
    case 'assists':
      return conta('recordeUnidadeAssists_one', 'recordeUnidadeAssists_other');
    case 'saves':
      return conta('recordeUnidadeSaves_one', 'recordeUnidadeSaves_other');
    case 'demos':
      return conta('recordeUnidadeDemos_one', 'recordeUnidadeDemos_other');
    case 'kickoffsWon':
      return conta('recordeUnidadeKickoffs_one', 'recordeUnidadeKickoffs_other');
    case 'winStreak':
      return conta('recordeUnidadeVitorias_one', 'recordeUnidadeVitorias_other');
    case 'score':
      return `${n} ${t('pts').toLowerCase()}`;
    case 'rout':
      return t('recordeUnidadeSaldo').replace('{n}', String(n));
    case 'goalSpeed':
      return `${n} ${t('unidadeKmh')}`;
    case 'rating':
      return value.toFixed(1);
    case 'overtime':
      return `${Math.floor(value / 60)}:${String(Math.round(value % 60)).padStart(2, '0')}`;
    default:
      return serverDisplay;
  }
}
