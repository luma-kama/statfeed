// web/src/hud/widgetSlots.ts
// Render-facing helpers on top of presets/arrangement.ts's pure resolver — kept OUT
// of that file on purpose (its own header: "ZERO UI, zero render wiring here").
// Moved out of Hud.tsx so Podium.tsx
// can reuse them without importing from Hud.tsx (would create a cycle — Hud.tsx
// imports Postgame from Podium.tsx). Hud.tsx re-exports these 3 names so its own
// existing imports (Hud.test.ts) don't need to change.
import type { CSSProperties } from 'react';
import { hasOwnKey, ownValue } from './maskNames';
import { columnOf, resolveArrangement, resolveEscala, resolveOpacidade, type ArrangementDoc } from './presets/arrangement';

// Multipliers for the scale/opacity steps (arrangement.ts#EscalaStep/
// OpacidadeStep). ponytail: layout MECHANICS constants (like TILT_THRESHOLD in
// Hud.tsx), not a visual-identity token — color/font/easing stay only in
// skins/tokens.css. "The editor decides position/presence,
// never style" — scale/opacity here are treated as
// position-adjacent (size/recess in LAYOUT), not a brand decision.
const ESCALA_MULT: Record<'compacto' | 'normal' | 'grande', number> = { compacto: 0.85, normal: 1, grande: 1.15 };
const OPACIDADE_MULT: Record<'normal' | 'recuado', number> = { normal: 1, recuado: 0.6 };

/** true = the widget is present in this phase's resolved arrangement (registry.ts id). */
export function widgetOn(arrangement: ArrangementDoc, fase: string, id: string): boolean {
  return hasOwnKey(resolveArrangement(arrangement, fase), id);
}

/** `order`/`transform`/`opacity` for a SLOT (widget block in the addressable grid) derived
 * from the "anchor" widget that represents its position — works in grid AND
 * flex (CSS `order`), see hud.css. Only emits a property when it DIVERGES from
 * the default: under the official arrangement (no saved preset, every user
 * today) it returns `undefined` — React doesn't even write the `style`
 * attribute to the DOM, so the "today's DOM doesn't change" acceptance
 * criterion holds byte for byte, not just visually. Repositioning only
 * changes the COLUMN within the SAME band the widget already occupies (the
 * grid is per band, no moving between bands). */
export function slotStyle(arrangement: ArrangementDoc, fase: string, anchorId: string, defaultCell: string): CSSProperties | undefined {
  const resolved = resolveArrangement(arrangement, fase);
  const cell = ownValue(resolved, anchorId) ?? defaultCell;
  const escala = resolveEscala(arrangement, fase, anchorId);
  const opacidade = resolveOpacidade(arrangement, fase, anchorId);
  const style: CSSProperties = {};
  if (cell !== defaultCell) style.order = columnOf(cell);
  if (escala !== 'normal') style.transform = `scale(${ESCALA_MULT[escala]})`;
  if (opacidade !== 'normal') style.opacity = OPACIDADE_MULT[opacidade];
  return Object.keys(style).length > 0 ? style : undefined;
}

/** A slot's `data-cell`: the RESOLVED cell (not the hardcoded default) — it's
 * what `Handles.tsx` uses to find each group's physical block (`groupsByCell`).
 * A slot without an editor (bests-ticker/kickoff etc.) never diverges from the
 * default (single-column band), so this is a no-op outside the editor — same
 * invariant as slotStyle above. Reason:
 * a `data-cell` fixed to the default made a swapped
 * group's handle point to the WRONG physical element (the neighbor) after the
 * swap in moveGroup — the logical cell and the DOM cell had to match the same
 * block, and only matched under the official arrangement. */
export function resolvedCell(arrangement: ArrangementDoc, fase: string, anchorId: string, defaultCell: string): string {
  return ownValue(resolveArrangement(arrangement, fase), anchorId) ?? defaultCell;
}
