// web/src/hud/editor/Handles.tsx
// Editor handle layer ("the canvas is the real HUD, NEVER a second renderer").
// Draws none of the HUD itself — reads the REAL position of the blocks already
// rendered by <Hud/> (the same production component, see HudEditor.tsx) via
// `getBoundingClientRect()` and overlays a clickable rectangle per CELL
// (`data-cell`, today's addressable granularity; the reason it isn't per
// individual widget inside a stacked cell is a deliberate product decision).
//
// POINTER-EVENTS ("locked outside the editing route"): only THIS layer turns on
// `pointer-events: auto`, and only via INLINE style (not external CSS) — that's
// what makes the test in Handles.test.tsx pass without depending on stylesheet
// cascade. Hud.tsx never imports this module (structural proof in
// HudEditor.test.tsx: grepping Hud.tsx/Overlay.tsx source never finds "editor/"),
// so outside of /hud/editor this layer doesn't even exist in the DOM.
import { useEffect, useRef, useState, type RefObject } from 'react';

export interface HandleGroup {
  /** Addressable cell (b<band>c<column>) — matching key for the
   *  `data-cell` that Hud.tsx already draws. */
  cell: string;
  /** Widget ids (registry.ts) resolved for this cell, in registry
   *  declaration order — what the handle shows/lets you select. */
  widgetIds: string[];
}

export interface HandleRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** Measures the container's `[data-cell]` elements that match `groups` —
 *  recalculates on resize and whenever `groups`/`deps` change (the real
 *  content may have changed size even without the cell set changing, e.g.
 *  longer text). */
export function useHandleRects(containerRef: RefObject<HTMLElement | null>, groups: HandleGroup[], deps: unknown[]): Record<string, HandleRect> {
  const [rects, setRects] = useState<Record<string, HandleRect>>({});

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    function measure() {
      if (!el) return;
      const containerBox = el.getBoundingClientRect();
      const next: Record<string, HandleRect> = {};
      for (const g of groups) {
        const node = el.querySelector<HTMLElement>(`[data-cell="${g.cell}"]`);
        if (!node) continue;
        const box = node.getBoundingClientRect();
        next[g.cell] = { top: box.top - containerBox.top, left: box.left - containerBox.left, width: box.width, height: box.height };
      }
      setRects(next);
    }
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef, groups, ...deps]);

  return rects;
}

export function Handles({
  containerRef,
  groups,
  selectedCell,
  onSelect,
  deps,
}: {
  containerRef: RefObject<HTMLElement | null>;
  groups: HandleGroup[];
  selectedCell: string | null;
  onSelect: (cell: string) => void;
  deps: unknown[];
}) {
  const rects = useHandleRects(containerRef, groups, deps);
  const layerRef = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={layerRef}
      data-editor-handles-layer=""
      // pointer-events ONLY on this layer, ONLY here, inline (see file header)
      style={{ position: 'absolute', inset: 0, pointerEvents: 'auto' }}
    >
      {groups.map((g) => {
        const r = rects[g.cell];
        if (!r) return null;
        return (
          <button
            key={g.cell}
            type="button"
            data-editor-handle={g.cell}
            aria-pressed={selectedCell === g.cell}
            onClick={() => onSelect(g.cell)}
            style={{
              position: 'absolute',
              top: r.top,
              left: r.left,
              width: r.width,
              height: r.height,
              pointerEvents: 'auto',
            }}
            className={`editor-handle${selectedCell === g.cell ? ' selected' : ''}`}
          >
            <span className="editor-handle-label">{g.cell}</span>
          </button>
        );
      })}
    </div>
  );
}
