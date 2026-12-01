// web/src/hud/presets/arrangement.ts
//
// Arrangement document for the HUD presets editor. Pure logic: the schema of the
// saved document, the OFFICIAL arrangement (derived from what idle/postgame already
// do today, on the addressable grid), the resolver that applies the diff on top of
// the official one, and the compact serialization for shareable/pasteable code.
// ZERO UI, zero render wiring here — that lives in the editor component.
//
// VOCABULARY: PRESET is what the user sees/picks in the UI; ARRANGEMENT is this
// document (presence+position+phase); SKIN is the skin. "Theme"/"layout" never show
// up on screen (layout stays a technical term used only by /overlay).
//
// TOLERANCE (same spirit as parseWidgetList/parseLayout in overlayWidgets.ts): a
// missing key in the diff means the official arrangement applies; unknown
// id/phase/cell silently disappear when RESOLVING — the document itself is NEVER
// rewritten/mutated by this file. `fase` here is the kebab-case segment of the
// widget namespace (registry.ts), NOT the `HudPhase` from state.ts — note
// `goal-replay` (here) vs `goal_replay` (there); whoever bridges the two worlds
// does the translation.
import { isWidgetId, resolveWidgetId, WIDGETS } from './registry';
import { isSkin } from '../skins/registry';

/** Addressable cell `b<band>c<column>` (the grid's own grammar). The template
 *  literal catches typos at compile time in the hand-written arrangements below;
 *  a document coming from outside (persisted JSON/pasted code) is validated at
 *  runtime by CELL_RE, since it arrives as a loose string. */
export type Cell = `b${number}c${number}`;
export type CellOrOff = Cell | 'off';

/**
 * `{ fase: { widgetId: cell | 'off' } }` — diff on top of the official arrangement,
 * missing key = current rule applies. `v` is the grammar version (no migration yet —
 * only v1 exists; ponytail: add one when a real v2 shows up). `skin` is a WEAK
 * reference: the id is preserved even if the skin disappears (see resolveSkin).
 */
/** SIZE steps ("never a continuous slider") — 3 steps.
 *  Absence (in the doc) means 'normal', same spirit as `fases` (missing key = default). */
export type EscalaStep = 'compacto' | 'normal' | 'grande';
/** OPACITY steps — 2 steps. */
export type OpacidadeStep = 'normal' | 'recuado';
const ESCALA_STEPS: readonly EscalaStep[] = ['compacto', 'normal', 'grande'];
const OPACIDADE_STEPS: readonly OpacidadeStep[] = ['normal', 'recuado'];

export interface ArrangementDoc {
  v: 1;
  name: string;
  skin: string | null;
  fases: Partial<Record<string, Partial<Record<string, CellOrOff>>>>;
  /** Scale/opacity steps per phase+widget — an ADDITIVE map alongside `fases`, same
   *  tolerance (missing key = default 'normal'). Stays OUT of the shareable/pasteable
   *  code: it only travels in the persisted doc. */
  escala?: Partial<Record<string, Partial<Record<string, EscalaStep>>>>;
  opacidade?: Partial<Record<string, Partial<Record<string, OpacidadeStep>>>>;
  /** Single flag (not per widget): freezes the entry animation while a goal is being
   *  scored ("calm on live"). Absent/false = today's behavior. */
  calmoAoVivo?: boolean;
}

/**
 * OFFICIAL arrangement as data: the position of each `hud.idle.*`/`hud.postgame.*`
 * widget on the screens migrated to the addressable grid — full map in a comment on
 * hud.css (above `.idle`/`.postgame`) and in the `data-cell` attributes on Hud.tsx.
 * It's "just another arrangement": the base for the diff above AND the target for
 * the canonical snapshot preview. Screens that haven't moved to the grid yet
 * (live/freeplay/intro/goal-replay) have no entry here — the widget uses the fixed
 * position the JSX already draws, with no editor support for now.
 */
export const OFFICIAL_ARRANGEMENT: Record<string, Record<string, Cell>> = {
  idle: {
    'hud.idle.brand': 'b2c1', // stacked inside .idle-hero
    'hud.idle.session-board': 'b2c1', // same cell: SessionBoard lives inside the hero
    'hud.idle.form-tower': 'b2c2',
    'hud.idle.bests-ticker': 'b3c1',
  },
  postgame: {
    'hud.postgame.podium': 'b2c1', // stacked inside .postgame-main
    'hud.postgame.scoreboard': 'b2c1',
    'hud.postgame.session-board': 'b2c1',
    'hud.postgame.heatmap': 'b2c2',
    // Time block: SAME cell as the heatmap — it was built to fill the empty space
    // below it, and column b2c2 is that column. Separate ids (each toggles on its
    // own), shared spot.
    'hud.postgame.time-stats': 'b2c2',
    // Simulated Tournament: same cell as the narrative widget — the postgame epilogue,
    // after the session (see Hud.tsx#Postgame). Disappears on its own with no active run.
    'hud.postgame.tournament-result': 'b2c1',
  },
};

/**
 * The official arrangement expressed as an ArrangementDoc (empty diff = "I am the
 * official one"). Ready for the editor to use as the curated "Oficial" preset (the
 * list never opens empty) and for the canonical snapshot to reference by name.
 */
export const OFFICIAL_DOC: ArrangementDoc = { v: 1, name: 'Oficial', skin: null, fases: {} };

const CELL_RE = /^b\d+c\d+$/;
const isValidCellOrOff = (v: string): v is CellOrOff => v === 'off' || CELL_RE.test(v);

/**
 * Resolves the alias, checks membership in the given `fase`, and validates the
 * value. `null` = discardable token (unknown id/phase/cell) — used by both the
 * resolver and the shareable-code parser, same rule in both places. The phase
 * filter also deliberately weeds out `hud.chrome.*`: the app chrome never has a
 * `fase` that matches a real screen ("chrome stays outside the document").
 */
function resolveToken(fase: string, rawId: string, rawValue: string): { id: string; value: CellOrOff } | null {
  const id = resolveWidgetId(rawId);
  if (!isWidgetId(id)) return null;
  if (id.split('.')[1] !== fase) return null;
  if (!isValidCellOrOff(rawValue)) return null;
  return { id, value: rawValue as CellOrOff };
}

/**
 * (doc, fase) → widgetId→cell map. Empty/missing diff = pure official arrangement.
 * 'off' removes the cell from the result, EXCEPT on a `mandatory` widget (registry)
 * — a silent no-op, the document itself is untouched. Never throws on a corrupted
 * doc (tolerant reading, same spirit as layouts.ts on the server: external JSON can
 * arrive broken).
 */
export function resolveArrangement(doc: ArrangementDoc | null | undefined, fase: string): Record<string, string> {
  const base: Record<string, string> = { ...(OFFICIAL_ARRANGEMENT[fase] ?? {}) };
  const diff = doc && typeof doc === 'object' ? doc.fases?.[fase] : undefined;
  if (!diff || typeof diff !== 'object') return base;
  for (const [rawId, rawValue] of Object.entries(diff)) {
    if (typeof rawValue !== 'string') continue; // corrupted doc: skip the entry, don't crash
    const resolved = resolveToken(fase, rawId, rawValue);
    if (!resolved) continue;
    if (resolved.value === 'off') {
      if (WIDGETS[resolved.id].obrigatorio) continue; // chrome/scoreboard never disappears
      delete base[resolved.id];
    } else {
      base[resolved.id] = resolved.value;
    }
  }
  return base;
}

/**
 * Weak reference to the skin: the doc's id is always returned as-is, never erased —
 * this only flags when it doesn't match any installed skin (SKINS from
 * ../skins/registry.ts). The caller decides the fallback (falling back to the
 * default with a UI warning); this helper only informs.
 */
export function resolveSkin(doc: ArrangementDoc | null | undefined): { skin: string | null; skinUnknown: boolean } {
  const skin = doc?.skin ?? null;
  return { skin, skinUnknown: skin !== null && !isSkin(skin) };
}

function resolveDegree<T extends string>(
  map: Partial<Record<string, Partial<Record<string, T>>>> | undefined,
  fase: string,
  widgetId: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const v = map?.[fase]?.[widgetId];
  return v && (allowed as readonly string[]).includes(v) ? v : fallback;
}

/** Size step of the widget on this phase — never throws on a corrupted doc (same
 *  tolerant spirit as resolveArrangement); an unknown step falls back to the default. */
export function resolveEscala(doc: ArrangementDoc | null | undefined, fase: string, widgetId: string): EscalaStep {
  return resolveDegree(doc?.escala, fase, widgetId, ESCALA_STEPS, 'normal');
}

export function resolveOpacidade(doc: ArrangementDoc | null | undefined, fase: string, widgetId: string): OpacidadeStep {
  return resolveDegree(doc?.opacidade, fase, widgetId, OPACIDADE_STEPS, 'normal');
}

export function resolveCalmoAoVivo(doc: ArrangementDoc | null | undefined): boolean {
  return doc?.calmoAoVivo === true;
}

/** Column (the number after the "c" in the cell) — used to ORDER the slots within a
 *  band (CSS `order`, works in both grid AND flex, see hud.css). A cell outside the
 *  grammar (shouldn't happen — resolveArrangement already filtered it) falls back to 1. */
export function columnOf(cell: string): number {
  const m = /c(\d+)$/.exec(cell);
  return m ? Number(m[1]) : 1;
}

export interface ParsedArrangement {
  name: string;
  author: string;
  fases: ArrangementDoc['fases'];
}

/**
 * Compact serialization: `name|author|fase.widgetId=cell,fase.widgetId=off` — the
 * SAME string that fits in a querystring or turns into shareable code (e.g. posted
 * on Discord). Only name+author+diff travel here; skin/v stay in the persisted doc,
 * outside the "training code" that gets shared. Tokens come out sorted (phase, then
 * id) — deterministic, good for text diffs and for the roundtrip with
 * parseArrangement.
 * ponytail: name/author must not contain "|" (the delimiter) — a short sharing
 * string, no escaping; not an arbitrary payload.
 */
export function serializeArrangement(doc: Pick<ArrangementDoc, 'name' | 'fases'>, author: string): string {
  const tokens: string[] = [];
  for (const fase of Object.keys(doc.fases).sort()) {
    const widgets = doc.fases[fase] ?? {};
    for (const id of Object.keys(widgets).sort()) {
      tokens.push(`${fase}.${id}=${widgets[id]}`);
    }
  }
  return [doc.name, author, tokens.join(',')].join('|');
}

/**
 * `parse`, symmetric to `serialize`: tolerant, in line with the overlay's
 * `parseLayout` — a token without "=", a phase without "." before the widget, or an
 * unknown id/phase/cell silently disappear. `null`/`''` = no shared arrangement
 * (same spirit as parseWidgetList/parseLayout: free-form field, never throws).
 */
export function parseArrangement(raw: string | null): ParsedArrangement | null {
  if (raw === null || raw === '') return null;
  const parts = raw.split('|');
  const name = parts[0] ?? '';
  const author = parts[1] ?? '';
  const diffPart = parts.slice(2).join('|');
  const fases: ArrangementDoc['fases'] = {};
  for (const token of diffPart.split(',').map((s) => s.trim()).filter(Boolean)) {
    const eq = token.indexOf('=');
    if (eq === -1) continue;
    const left = token.slice(0, eq).trim();
    const value = token.slice(eq + 1).trim();
    const dot = left.indexOf('.');
    if (dot === -1) continue;
    const fase = left.slice(0, dot);
    const resolved = resolveToken(fase, left.slice(dot + 1), value);
    if (!resolved) continue;
    (fases[fase] ??= {})[resolved.id] = resolved.value;
  }
  return { name, author, fases };
}

/**
 * Addressable editor slots by phase — the SAME "widget = block" granularity: each
 * slot has an "anchor" widget (the one that carries the position/scale/opacity of
 * the WHOLE block — Hud.tsx only reads the anchor's step, not each widget stacked
 * inside it) and the valid columns within the SAME band (repositioning never
 * crosses bands).
 */
export interface EditorSlot {
  anchorId: string;
  defaultCell: Cell;
  /** Columns the editor can offer for this slot (same band). */
  columns: Cell[];
}
export const EDITOR_SLOTS: Record<'idle' | 'postgame', EditorSlot[]> = {
  idle: [
    { anchorId: 'hud.idle.brand', defaultCell: 'b2c1', columns: ['b2c1', 'b2c2'] },
    { anchorId: 'hud.idle.form-tower', defaultCell: 'b2c2', columns: ['b2c1', 'b2c2'] },
    { anchorId: 'hud.idle.bests-ticker', defaultCell: 'b3c1', columns: ['b3c1'] },
  ],
  postgame: [
    { anchorId: 'hud.postgame.podium', defaultCell: 'b2c1', columns: ['b2c1', 'b2c2'] },
    { anchorId: 'hud.postgame.heatmap', defaultCell: 'b2c2', columns: ['b2c1', 'b2c2'] },
  ],
};

const COMPACTO_DOC: ArrangementDoc = {
  v: 1,
  name: 'Compacto',
  skin: null,
  fases: {
    idle: { 'hud.idle.bests-ticker': 'off' },
    postgame: { 'hud.postgame.heatmap': 'off' },
  },
};

const ESSENCIAL_DOC: ArrangementDoc = {
  v: 1,
  name: 'Só o essencial',
  skin: null,
  fases: {
    idle: { 'hud.idle.form-tower': 'off', 'hud.idle.bests-ticker': 'off' },
    postgame: {
      'hud.postgame.scoreboard': 'off',
      'hud.postgame.session-board': 'off',
      'hud.postgame.heatmap': 'off',
      'hud.postgame.tournament-result': 'off',
    },
  },
};

/**
 * Curated list the editor opens with ("never opens empty"). `Oficial` is
 * OFFICIAL_DOC itself (empty diff); the other two turn off NON-mandatory widgets
 * (the resolver already guarantees the scoreboard/podium never disappear). `name`
 * is the PERSISTED preset label (like a skin id) — it travels into `settings` the
 * moment the editor saves without renaming, so it NEVER translates; see
 * CURATED_PRESET_LABEL_KEY below for the DISPLAY-only translation, keyed by
 * object identity (not by this string), so renaming a doc here can never make the
 * lookup silently miss.
 */
export const CURATED_PRESETS: ArrangementDoc[] = [OFFICIAL_DOC, COMPACTO_DOC, ESSENCIAL_DOC];

/**
 * DISPLAY-only i18n for the 3 factory presets above. Keyed by object
 * IDENTITY (the exact doc reference), not by `.name` — a rename of the persisted
 * `name` string above can't silently break this mapping, and it never touches what
 * gets saved to `settings` (HudEditor.tsx reads `preset.name` for that, untouched).
 * A user-saved preset (never in this map) falls back to its own `.name` as typed.
 */
export const CURATED_PRESET_LABEL_KEY: Map<ArrangementDoc, string> = new Map([
  [OFFICIAL_DOC, 'editorPresetOficial'],
  [COMPACTO_DOC, 'editorPresetCompacto'],
  [ESSENCIAL_DOC, 'editorPresetEssencial'],
]);
