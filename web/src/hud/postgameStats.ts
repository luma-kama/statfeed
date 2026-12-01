// web/src/hud/postgameStats.ts
// Individual stats table for the podium (icons in the header). Pure functions: no DOM, no i18n here —
// Hud.tsx calls t(col.labelKey) when it's time to render the header.
import type { PlayerScore } from './state';

/** Columns, in order: PTS · GOALS · ASSIST · SAVES · SHOTS · TOUCH · DEMOS.
 * `icon` is the name in icons.tsx; `labelKey` is the header's aria-label/title
 * i18n key — all REUSED from portal.ts/hud.ts (the same text that goals/
 * assists/etc. already show on other screens, with no duplicated translation). */
export const STAT_COLUMNS = [
  { key: 'score', icon: 'pts', labelKey: 'pontosLabel', cls: 'pts' },
  { key: 'goals', icon: 'goal', labelKey: 'gols', cls: '' },
  { key: 'assists', icon: 'assist', labelKey: 'assistencias', cls: '' },
  { key: 'saves', icon: 'save', labelKey: 'defesas', cls: '' },
  { key: 'shots', icon: 'shot', labelKey: 'finalizacoes', cls: '' },
  { key: 'touches', icon: 'touch', labelKey: 'toques', cls: '' },
  { key: 'demos', icon: 'demo', labelKey: 'demolicoes', cls: '' },
] as const;

export type StatKey = (typeof STAT_COLUMNS)[number]['key'];

/**
 * The 7 columns arrive TOGETHER in the new payload (recorder.ts enriches the same
 * match_players row) or NONE in the old payload — never just one alone.
 * Detecting by `goals` (a representative field) is enough; `.every` guarantees the
 * table only turns on when ALL rows have data, never with gaps.
 */
export function hasStatColumns(scores: PlayerScore[]): boolean {
  return scores.length > 0 && scores.every((s) => s.goals !== undefined);
}

/**
 * "RL MVP" column: same spirit as `hasStatColumns` —
 * `mvp` arrives on EVERY row (true or false, never absent) in the new payload, or
 * on NONE in the old payload. Independent of `hasStatColumns`: a payload
 * can have the 7 stats without `mvp` yet (an intermediate payload shape).
 */
export function hasMvpColumn(scores: PlayerScore[]): boolean {
  return scores.length > 0 && scores.every((s) => s.mvp !== undefined);
}

/**
 * Leader of each column: lights up ONLY when the maximum
 * value is UNIQUE and greater than zero. A tie for the max among several (e.g. three
 * players with "1 goal") lights up nobody — it would be clutter, not information.
 */
export function statLeaders(scores: PlayerScore[]): Partial<Record<StatKey, number>> {
  const out: Partial<Record<StatKey, number>> = {};
  for (const col of STAT_COLUMNS) {
    const vals = scores.map((s) => s[col.key] ?? 0);
    const max = Math.max(...vals);
    if (max > 0 && vals.filter((v) => v === max).length === 1) out[col.key] = max;
  }
  return out;
}
