// web/src/hud/editor/draft.ts
// Pure mutations of the arrangement draft being edited — always return a NEW
// ArrangementDoc (never mutate the argument), same immutable spirit as the
// resolver in presets/arrangement.ts. Zero DOM/fetch: HudEditor.tsx is the one
// that calls this inside setState.
import { EDITOR_SLOTS, OFFICIAL_ARRANGEMENT, resolveArrangement, type ArrangementDoc, type Cell, type CellOrOff, type EscalaStep, type OpacidadeStep } from '../presets/arrangement';
import type { EditorScene } from './preview';

/** Arbitrary cell for a widget with no official position (e.g. hud.live.kickoff —
 *  'live' isn't a grid screen, turning it on/off draws nothing, it just needs
 *  ONE value valid for the CellOrOff grammar). */
const NO_GRID_CELL: Cell = 'b1c1';

function withFaseEntry(doc: ArrangementDoc, fase: string, widgetId: string, value: CellOrOff | undefined): ArrangementDoc {
  const fases = { ...doc.fases };
  const entradas = { ...(fases[fase] ?? {}) };
  if (value === undefined) delete entradas[widgetId];
  else entradas[widgetId] = value;
  fases[fase] = entradas;
  return { ...doc, fases };
}

/** Turns a widget on/off. Widget with an OFFICIAL position (idle/postgame):
 *  'off' when turning it off, removes the diff when turning it on (goes back
 *  to inheriting the official one — document stays minimal). Widget with no
 *  official position (kickoff/live): ABSENCE already means "off"
 *  (resolveArrangement('live') starts empty), so turning it on writes some
 *  cell and turning it off removes the entry. */
export function toggleWidget(doc: ArrangementDoc, fase: string, widgetId: string, currentlyOn: boolean): ArrangementDoc {
  const officialCell = OFFICIAL_ARRANGEMENT[fase]?.[widgetId];
  if (currentlyOn) return withFaseEntry(doc, fase, widgetId, officialCell ? 'off' : undefined);
  return withFaseEntry(doc, fase, widgetId, officialCell ? undefined : NO_GRID_CELL);
}

/** Moves ALL widgets of a group (cell selected in the editor) to another
 *  column of the SAME band — the group stacks together in the new cell, same
 *  "a cell stacks, never overlaps" guarantee. SWAP: if the target cell already
 *  has an occupant (another group), that occupant swaps places with the one
 *  moving — it goes to the group's ORIGIN cell. By construction, two groups
 *  never contend for the same cell after the move (a past defect: blind
 *  writes used to merge the two groups into a single cell and lose a handle). */
export function moveGroup(doc: ArrangementDoc, fase: string, widgetIds: string[], targetCell: Cell): ArrangementDoc {
  const resolved = resolveArrangement(doc, fase);
  const moving = new Set(widgetIds);
  const originCell = resolved[widgetIds[0]] as Cell | undefined;
  let next = doc;
  if (originCell) {
    for (const [id, cell] of Object.entries(resolved)) {
      if (cell === targetCell && !moving.has(id)) next = withFaseEntry(next, fase, id, originCell);
    }
  }
  for (const id of widgetIds) next = withFaseEntry(next, fase, id, targetCell);
  return next;
}

export function setEscala(doc: ArrangementDoc, fase: string, anchorId: string, step: EscalaStep): ArrangementDoc {
  const mapa = { ...(doc.escala ?? {}) };
  const entradas = { ...(mapa[fase] ?? {}) };
  if (step === 'normal') delete entradas[anchorId];
  else entradas[anchorId] = step;
  mapa[fase] = entradas;
  return { ...doc, escala: mapa };
}

export function setOpacidade(doc: ArrangementDoc, fase: string, anchorId: string, step: OpacidadeStep): ArrangementDoc {
  const mapa = { ...(doc.opacidade ?? {}) };
  const entradas = { ...(mapa[fase] ?? {}) };
  if (step === 'normal') delete entradas[anchorId];
  else entradas[anchorId] = step;
  mapa[fase] = entradas;
  return { ...doc, opacidade: mapa };
}

export function setCalmoAoVivo(doc: ArrangementDoc, value: boolean): ArrangementDoc {
  return { ...doc, calmoAoVivo: value };
}

/** Slot (anchor + band columns) that contains `widgetId` in its resolved group
 *  — used by the side panel to know which anchor to write scale/opacity to
 *  when the user selects a cell with several stacked widgets. */
export function slotContaining(scene: EditorScene, doc: ArrangementDoc, widgetId: string) {
  if (scene !== 'idle' && scene !== 'postgame') return undefined;
  const resolved = resolveArrangement(doc, scene);
  const cell = resolved[widgetId];
  if (!cell) return undefined;
  return EDITOR_SLOTS[scene].find((s) => resolveArrangement(doc, scene)[s.anchorId] === cell);
}

/** Groups a phase's resolved widgets by cell — what Handles.tsx draws (one
 *  handle per occupied cell, not per individual widget). */
export function groupsByCell(scene: EditorScene, doc: ArrangementDoc): { cell: string; widgetIds: string[] }[] {
  if (scene !== 'idle' && scene !== 'postgame') return [];
  const resolved = resolveArrangement(doc, scene);
  const byCell = new Map<string, string[]>();
  for (const [id, cell] of Object.entries(resolved)) {
    (byCell.get(cell) ?? byCell.set(cell, []).get(cell)!).push(id);
  }
  return [...byCell.entries()].map(([cell, widgetIds]) => ({ cell, widgetIds }));
}
