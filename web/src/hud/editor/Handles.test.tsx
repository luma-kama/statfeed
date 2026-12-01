// @vitest-environment jsdom
// web/src/hud/editor/Handles.test.tsx
// Same pattern as useHudSocket.test.tsx (createRoot+act, no RTL). Proves (a) the
// handle measures the block's REAL position via getBoundingClientRect (never
// redraws the widget) and (b) only the handle layer turns on pointer-events —
// the invariant that has to be locked down.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRef } from 'react';
import { Handles, type HandleGroup } from './Handles';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.restoreAllMocks();
});

function Harness({ groups, onSelect }: { groups: HandleGroup[]; onSelect: (cell: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div data-cell="b2c1" id="hero">hero</div>
      <div data-cell="b2c2" id="tower">tower</div>
      <Handles containerRef={ref} groups={groups} selectedCell={null} onSelect={onSelect} deps={[]} />
    </div>
  );
}

async function mount(groups: HandleGroup[], onSelect: (cell: string) => void) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Harness groups={groups} onSelect={onSelect} />));
}

describe('Handles', () => {
  it('measures the position via getBoundingClientRect of the real block — never redraws the widget', async () => {
    const rectByCell: Record<string, DOMRect> = {
      hero: { top: 10, left: 0, width: 200, height: 80 } as DOMRect,
      tower: { top: 10, left: 220, width: 150, height: 80 } as DOMRect,
      container: { top: 0, left: 0, width: 400, height: 100 } as DOMRect,
    };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const id = (this as HTMLElement).id;
      if (id === 'hero') return rectByCell.hero;
      if (id === 'tower') return rectByCell.tower;
      return rectByCell.container;
    });

    await mount([{ cell: 'b2c1', widgetIds: ['hud.idle.brand'] }, { cell: 'b2c2', widgetIds: ['hud.idle.form-tower'] }], () => {});

    const heroHandle = el.querySelector('[data-editor-handle="b2c1"]') as HTMLElement;
    expect(heroHandle.style.top).toBe('10px');
    expect(heroHandle.style.left).toBe('0px');
    expect(heroHandle.style.width).toBe('200px');
  });

  it('only the handle layer (and the handles themselves) turn on pointer-events — inline, testable without CSS', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 0, left: 0, width: 10, height: 10 } as DOMRect);
    await mount([{ cell: 'b2c1', widgetIds: ['hud.idle.brand'] }], () => {});

    const layer = el.querySelector('[data-editor-handles-layer]') as HTMLElement;
    expect(layer.style.pointerEvents).toBe('auto');
    // the "hero" block underneath (the real HUD) never gets inline pointer-events
    const hero = el.querySelector('#hero') as HTMLElement;
    expect(hero.style.pointerEvents).toBe('');
  });

  it('clicking a handle calls onSelect with the cell', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 0, left: 0, width: 10, height: 10 } as DOMRect);
    const onSelect = vi.fn();
    await mount([{ cell: 'b2c1', widgetIds: ['hud.idle.brand'] }], onSelect);

    const handle = el.querySelector('[data-editor-handle="b2c1"]') as HTMLElement;
    act(() => handle.click());

    expect(onSelect).toHaveBeenCalledWith('b2c1');
  });

  it('a cell with no matching DOM element does not break (widget off, cell gone)', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 0, left: 0, width: 10, height: 10 } as DOMRect);
    await mount([{ cell: 'b3c1', widgetIds: ['hud.idle.bests-ticker'] }], () => {});

    expect(el.querySelector('[data-editor-handle="b3c1"]')).toBeNull();
  });
});
