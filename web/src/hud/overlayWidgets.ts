// web/src/hud/overlayWidgets.ts
// Pure /overlay logic: which widgets appear, with
// what data and in what order.
// Zero React components here — testable in isolation, following the same pattern
// as the rest of the HUD (events.ts, correlation.ts, goalgeom.ts). The data contract
// is the SAME state.ts as the HUD (a single WebSocket, a single imported reducer, never
// duplicated) — this file only decides "show or not" and formats, never derives a new
// number from the raw data.
//
// Widget position is USER config, never the skin's — a 9-anchor grid +
// named presets + a 9:16 safe zone. Same spirit as the rest of the file: only data and
// pure functions; the grid itself is CSS (overlay.css), here it only resolves WHICH anchor each
// widget gets.
import type { FeedItem, HudPhase, HudPlayer, LastGoal, SessionSummary } from './state';
import { metaFor } from './events';
import { goalBadges } from './correlation';

export type WidgetId = 'ratings' | 'session' | 'goal' | 'brand';
export const ALL_WIDGETS: WidgetId[] = ['ratings', 'session', 'goal', 'brand'];

function isWidgetId(v: string): v is WidgetId {
  return (ALL_WIDGETS as string[]).includes(v);
}

/**
 * "ratings,session" → ['ratings','session']; unknown ids silently disappear
 * (the querystring/setting is a streamer's free-form field). `''` is an EXPLICIT override for
 * "nothing" (deliberately turned everything off); `null` = no override (the key didn't even show up).
 */
export function parseWidgetList(raw: string | null): WidgetId[] | null {
  if (raw === null) return null;
  if (raw === '') return [];
  return raw.split(',').map((s) => s.trim()).filter(isWidgetId);
}

/** Same precedence as useSkin/useDashboardView: querystring > persisted setting > default (everything on). */
export function resolveWidgets(queryParam: string | null, settingValue: string | null): WidgetId[] {
  return parseWidgetList(queryParam) ?? parseWidgetList(settingValue) ?? ALL_WIDGETS;
}

export const widgetOn = (enabled: WidgetId[], id: WidgetId): boolean => enabled.includes(id);

/** Live rating: only makes sense mid-match and with at least one player already
 *  scored. Stays on
 *  during the goal replay: that's exactly when the rating just changed. */
export function ratingsEligible(phase: HudPhase, players: HudPlayer[]): boolean {
  return (
    (phase === 'live' || phase === 'paused' || phase === 'goal_replay') &&
    players.some((p) => p.rating !== null)
  );
}

/** Goal lower-third: only on the replay screen, and only with the goal that triggered it (the
 *  field can arrive empty between the end of one match and the start of the next). */
export function goalEligible(phase: HudPhase, goal: LastGoal | null): boolean {
  return phase === 'goal_replay' && goal !== null;
}

/** Session panel: same rule as the HUD's SessionBoard (Hud.tsx) — with no match
 *  in the session yet, nothing to summarize. Covers IDLE and the other phases with the SAME
 *  widget (scope decision: the "session streak" and the "session panel on IDLE" from
 *  the grilling session are the same data, `state.session` — one widget, not two nearly
 *  identical ones). */
export function sessionEligible(session: SessionSummary): boolean {
  return session.since !== null;
}

/** Ranking for the ratings widget: highest first; no rating goes to the end. Array.sort has been
 *  stable since ES2019 — no tiebreaker between equal ratings. */
export function sortByRating(players: HudPlayer[]): HudPlayer[] {
  return [...players].sort((a, b) => (b.rating ?? -Infinity) - (a.rating ?? -Infinity));
}

/** Flavors of the most recent goal (Aerial/Long/Backwards/…) — returns i18n KEYS
 *  (the renderer calls t() on each one), not ready-made text — a thin composition
 *  over goalBadges+metaFor, which already exist and are already tested; recomputes nothing. */
export function goalFlavorLabels(goal: FeedItem | undefined, feed: FeedItem[]): string[] {
  if (!goal) return [];
  return goalBadges(goal, feed).map((id) => metaFor(id).label);
}

// ── widget position: 9-anchor grid + presets + safe zone ──

/** The 9 cells of the overlay's 3×3 grid. `overlay.css` draws the real grid (CSS
 *  Grid); here it's just the position vocabulary settings/querystring speak. */
export type Anchor =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'middle-center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export const ANCHORS: Anchor[] = [
  'top-left', 'top-center', 'top-right',
  'middle-left', 'middle-center', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right',
];

function isAnchor(v: string): v is Anchor {
  return (ANCHORS as string[]).includes(v);
}

export type Layout = Record<WidgetId, Anchor>;

export type PresetId = 'default' | 'facecam-left' | 'facecam-right' | 'vertical';

/** Named presets. `default` = the fixed layout (zero surprise for an
 *  already-configured OBS). `facecam-left`/`facecam-right` free up the corner WHERE the
 *  name anchor lives — "facecam-left" clears `bottom-left` for a streamer's
 *  facecam sitting in the left corner, "facecam-right" clears `bottom-right`.
 *  `vertical` pushes everything into the center column, which `overlay.css` sizes to the
 *  exact width of the 9:16 crop (`calc(9 / 16 * 100vh)`) — a safe zone for a
 *  vertical clip with no free pixel, just the right anchor. */
export const PRESETS: Record<PresetId, Layout> = {
  default: { ratings: 'top-left', session: 'bottom-left', goal: 'bottom-center', brand: 'bottom-right' },
  'facecam-left': { ratings: 'top-left', session: 'bottom-right', goal: 'bottom-center', brand: 'top-right' },
  'facecam-right': { ratings: 'top-left', session: 'bottom-left', goal: 'bottom-center', brand: 'top-right' },
  vertical: { ratings: 'top-center', session: 'bottom-center', goal: 'bottom-center', brand: 'top-center' },
};

function isPresetId(v: string): v is PresetId {
  return Object.prototype.hasOwnProperty.call(PRESETS, v);
}

/** "vertical,ratings=top-right" → `vertical` preset + `ratings` override. A token
 *  with no "=" is a preset name; a "widget=anchor" token is an individual override
 *  ("an individual anchor overrides the preset"). Unknown preset/widget/anchor
 *  silently disappear — same spirit as `parseWidgetList` (a streamer's free-form
 *  field). `null`/`''` = no override at that level (layout has no "off"
 *  state like `widgets` does, so it doesn't need the `''` special case). */
export function parseLayout(raw: string | null): { preset: PresetId; overrides: Partial<Layout> } | null {
  if (raw === null || raw === '') return null;
  let preset: PresetId = 'default';
  const overrides: Partial<Layout> = {};
  for (const token of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
    const eq = token.indexOf('=');
    if (eq === -1) {
      if (isPresetId(token)) preset = token;
      continue;
    }
    const widget = token.slice(0, eq).trim();
    const anchor = token.slice(eq + 1).trim();
    if (isWidgetId(widget) && isAnchor(anchor)) overrides[widget] = anchor;
  }
  return { preset, overrides };
}

/** Same precedence as `resolveWidgets`: querystring > setting > default (preset
 *  "default", same as today's layout). Each level wins as a whole (preset +
 *  overrides together) — never mixes one level's preset with another's override. */
export function resolveLayout(queryParam: string | null, settingValue: string | null): Layout {
  const parsed = parseLayout(queryParam) ?? parseLayout(settingValue);
  if (!parsed) return PRESETS.default;
  return { ...PRESETS[parsed.preset], ...parsed.overrides };
}

/** Groups the active widgets by anchor, in `ALL_WIDGETS`'s stable order. Two
 *  identical anchors never overlap: `overlay.css` stacks each cell in a
 *  flex-column, so two widgets on the same anchor (e.g. the `vertical` preset) just
 *  end up one below the other. */
export function groupByAnchor(
  layout: Layout,
  active: Partial<Record<WidgetId, boolean>>,
): Partial<Record<Anchor, WidgetId[]>> {
  const groups: Partial<Record<Anchor, WidgetId[]>> = {};
  for (const id of ALL_WIDGETS) {
    if (!active[id]) continue;
    const anchor = layout[id];
    if (!groups[anchor]) groups[anchor] = [];
    groups[anchor]!.push(id);
  }
  return groups;
}
