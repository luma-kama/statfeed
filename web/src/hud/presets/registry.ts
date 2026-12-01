// web/src/hud/presets/registry.ts
//
// Central registry of WIDGET IDS for the HUD presets editor. Named BEFORE the
// editor exists on purpose: from the first preset saved to a user's disk
// (`layouts.doc`, in the format `{ fase: { widget: cell } }`), these ids become a
// **public, permanent API**. Renaming an id later breaks a user's preset (the
// file/line they saved points at a key that no longer exists).
//
// IMMUTABILITY CONTRACT
// - An id, once published (released), NEVER changes its string.
// - A widget that dies (stops existing on screen) has its id REMOVED from here —
//   the arrangement document's tolerant reading already silently ignores unknown
//   keys, no migration needed.
// - A widget that needs a new name (typo, clarity) uses WIDGET_ALIASES below:
//   `{ 'old.id': 'new.id' }`. It's the ONLY emergency exit — whoever reads the
//   document resolves the old id to the new one before consulting WIDGETS. The map
//   starts empty; each entry is a registered exception, not normal practice.
// - Registry as a PLAIN OBJECT LITERAL, same pattern as `skins/registry.ts` (SKINS)
//   — no plugins, runtime discovery or dynamic generation. Adding a widget = editing
//   this file.
//
// NAMESPACE
// `<surface>.<phase>.<widget>`, all kebab-case (same style as `Anchor`/`PresetId`
// in overlayWidgets.ts — these ids also travel in querystrings and in the
// shareable-code serialization, so avoid uppercase/underscore).
// - `hud.<fase>.<widget>`: full-screen /hud screens. `<fase>` is the screen the
//   widget lives on; `hud.chrome.*` is a special bucket for the "app chrome"
//   (odometer + status pill, which refuse to have another widget dropped on top —
//   they aren't a screen, they're the frame around the screens). Real presence
//   (as actually rendered): only the odometer is global (rendered outside the phase
//   switch); the status pill only exists on idle and freeplay — callers must NOT
//   treat `hud.chrome.*` as unconditional presence.
// - `overlay.widgets.<id>`: the 4 WidgetId ids from overlayWidgets.ts (ratings/
//   session/goal/brand), ALREADY public since the overlay's first phase. They enter
//   here under the exact name they already use — NO renaming (compat is sacred) —
//   just so they live in the same registry the surface-agnostic arrangement document
//   consults.
//
// READING WEIGHT ("the 20-minute version" — no declared geometry, that's the
// editor's job): a literal class per widget, used by the catalog modal to group by
// visual weight. `heroi` > `painel` > `faixa` > `pill`.
//
// MANDATORY: the editor never lets it be removed. Criteria applied here — only mark
// `true` for (a) the "app chrome" (odometer/status pill, which don't even qualify
// as "removable content") or (b) the widget that IS the reason the screen exists,
// same criterion for the "scoreboard": live.scorebar,
// postgame.podium. goal-replay had a pair here too (hero/strip) before the Carta
// do lance turned the whole screen into one persistent,
// non-arrangeable card — see the removal note further down.
// Everything else is toggleable by design (that's exactly what the editor is for).
//
// BOUNDARY WITH community skins: the assessment of the cost of
// freezing the HUD's CSS HOOKS as a public API also needs to cover these widget
// ids — two public API contracts are being born in parallel (skin CSS class ×
// preset widget id).
import { hasOwnKey, ownValue } from '../maskNames';

export type PesoLeitura = 'heroi' | 'painel' | 'faixa' | 'pill';

export interface WidgetDef {
  peso: PesoLeitura;
  /** true = the editor never lets this widget be removed/turned off. See the criteria above. */
  obrigatorio: boolean;
}

export const WIDGETS: Record<string, WidgetDef> = {
  // ── hud.chrome — app chrome: present on every phase, refuses drops ──
  'hud.chrome.odometer': { peso: 'pill', obrigatorio: true },
  'hud.chrome.status-pill': { peso: 'pill', obrigatorio: true },
  // Shortcut to the stats portal (added after a screenshot flagged the gap on the
  // idle screen). Same fixed-pill family as the chrome, but
  // `obrigatorio: false` is DELIBERATE: the odometer/status pill are structural
  // status (they don't even qualify as "removable content", see comment above);
  // this one is a convenience shortcut — once the editor really exists, it's
  // reasonable for the user to turn it off. Only renders on the idle screen today
  // (Hud.tsx#Idle) — not unconditional presence, same spirit as the status pill
  // (which also isn't global).
  'hud.chrome.portal-link': { peso: 'pill', obrigatorio: false },
  // Session timer: a SEGMENT of the odometer pill (live mm:ss, fixed digits), not
  // a pill of its own — named here only so it lives in the same id registry, with
  // no cell of its own in the grid (same spirit as hud.chrome.odometer above).
  'hud.chrome.session-timer': { peso: 'pill', obrigatorio: false },

  // ── hud.live — scorebar, pressure, cards, top scorers, moment board, timeline, session ──
  'hud.live.scorebar': { peso: 'heroi', obrigatorio: true }, // the scoreboard
  'hud.live.pressure': { peso: 'faixa', obrigatorio: false },
  'hud.live.player-cards': { peso: 'painel', obrigatorio: false },
  'hud.live.top-scorers': { peso: 'painel', obrigatorio: false },
  'hud.live.moment-board': { peso: 'painel', obrigatorio: false },
  'hud.live.timeline': { peso: 'faixa', obrigatorio: false },
  'hud.live.session-panel': { peso: 'painel', obrigatorio: false },
  // Recaps the shot that just happened during the ~4s of loose ball after kickoff
  // — the only guaranteed window to glance at a second monitor. Triggered by the
  // best REAL signal available (entering the live phase), not by the countdown
  // itself — CountdownBegin doesn't reach the frontend today (see
  // web/src/hud/kickoff.ts for why). Toggleable (it isn't the scoreboard).
  'hud.live.kickoff': { peso: 'faixa', obrigatorio: false },

  // ── hud.idle — waiting screen: hero (wordmark+session), form tower, records ──
  'hud.idle.brand': { peso: 'heroi', obrigatorio: false }, // wordmark: identity, but toggleable (same spirit as the overlay's brand widget)
  'hud.idle.session-board': { peso: 'painel', obrigatorio: false },
  'hud.idle.form-tower': { peso: 'painel', obrigatorio: false },
  'hud.idle.bests-ticker': { peso: 'faixa', obrigatorio: false },

  // ── hud.freeplay — free training: arena pill, ephemeral stats, record to chase ──
  'hud.freeplay.arena': { peso: 'pill', obrigatorio: false },
  'hud.freeplay.stats': { peso: 'painel', obrigatorio: false },
  'hud.freeplay.record-chase': { peso: 'faixa', obrigatorio: false },

  // ── hud.intro — match found / resumed (stinger is the compact variant) ──
  'hud.intro.arena': { peso: 'pill', obrigatorio: false },
  'hud.intro.matchup': { peso: 'heroi', obrigatorio: false },
  'hud.intro.reencontros': { peso: 'painel', obrigatorio: false },
  'hud.intro.session-line': { peso: 'pill', obrigatorio: false },

  // hud.goal-replay.hero/goal-mouth/shot-map/strip REMOVED: the Carta do lance collapsed the pre-carta act-1/act-2
  // screens (a hero card + a separate goal-mouth/shot-map/strip layout) into
  // ONE persistent, non-arrangeable card — GoalReplay.tsx never reads
  // `arrangement` at all, there is nothing left to place. Per this file's own
  // contract: a widget that dies has its id removed, not aliased (WIDGET_ALIASES
  // is for renames of a still-living widget).

  // ── hud.postgame — podium + ratings + session + touch heatmap ──
  'hud.postgame.podium': { peso: 'heroi', obrigatorio: true }, // final result; same criterion as live.scorebar
  'hud.postgame.scoreboard': { peso: 'painel', obrigatorio: false },
  'hud.postgame.session-board': { peso: 'painel', obrigatorio: false },
  'hud.postgame.heatmap': { peso: 'painel', obrigatorio: false },
  // Postgame TIME block: wall duration, ball-stopped time, overtime and possession.
  // Lives in the touch-heatmap's column, but is its OWN widget — turning the map
  // off must not turn the time off with it, and a match with no recorded touches
  // must not take the time away along with the map.
  'hud.postgame.time-stats': { peso: 'painel', obrigatorio: false },
  // Simulated Tournament result strip: path to the title (run in progress) or
  // record of the close (run ended). A NORMAL registry widget — disappears on its
  // own with no active run (tournamentVisible in web/src/hud/tournament.ts),
  // repositionable like any other. The "SIMULATED SCENARIO" badge and the
  // advance SCENE (strip/eliminated/champion) are a different thing: CORE, always
  // mounted outside the preset system (TournamentAdvanceScene in Hud.tsx) — only
  // this widget's container follows the registry.
  'hud.postgame.tournament-result': { peso: 'faixa', obrigatorio: false },

  // ── overlay.widgets — compat: the 4 ids ALREADY public from overlayWidgets.ts (WidgetId) ──
  'overlay.widgets.ratings': { peso: 'painel', obrigatorio: false },
  'overlay.widgets.session': { peso: 'painel', obrigatorio: false },
  'overlay.widgets.goal': { peso: 'faixa', obrigatorio: false },
  'overlay.widgets.brand': { peso: 'pill', obrigatorio: false },
};

/** All named ids, in the order declared above. */
export const ALL_WIDGET_IDS: string[] = Object.keys(WIDGETS);

/**
 * Emergency exit (see the contract in the header): `old → new`. Starts empty —
 * each entry is an already-published rename, not a plan. Whoever reads the
 * arrangement document resolves through here BEFORE indexing into WIDGETS.
 */
export const WIDGET_ALIASES: Record<string, string> = {};

export function isWidgetId(id: string | null | undefined): boolean {
  return typeof id === 'string' && hasOwnKey(WIDGETS, id);
}

/** Resolves the alias (if any) and returns the canonical id — or the id itself, if it isn't an alias. */
export function resolveWidgetId(id: string): string {
  return ownValue(WIDGET_ALIASES, id) ?? id;
}
