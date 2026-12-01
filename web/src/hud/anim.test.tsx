// @vitest-environment jsdom
// web/src/hud/anim.test.tsx
// PlayerCards FLIP — regression test for the reordering bug:
// The bug captured an empty card lane + a card overlapping its neighbor during
// score-based reordering. jsdom doesn't do layout (offsetTop is always 0) nor
// implement WAAPI, so we stub both measurements and test the FLIP's ARITHMETIC,
// which is where the defect lives. The visual result of the 340ms is left to a screen capture.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFlipContainer } from './anim';

// simulated layout: card key → offsetTop jsdom would have computed
const layout = new Map<string, number>();
// current transform of each card (the residue of an in-flight animation)
const transformOf = new Map<string, string>();
// every call to element.animate(), in order
let calls: { key: string; from: string }[] = [];

const realGetComputedStyle = window.getComputedStyle;
let container: HTMLDivElement;
let root: Root;

function Lista({ keys }: { keys: string[] }) {
  const ref = useFlipContainer<HTMLDivElement>();
  return (
    <div ref={ref}>
      {keys.map((k) => (
        <div key={k} data-flip-key={k} />
      ))}
    </div>
  );
}

const render = (keys: string[]) => act(() => root.render(<Lista keys={keys} />));
const animatedKeys = () => calls.map((c) => c.key);
const fromOf = (key: string) => calls.find((c) => c.key === key)?.from;

beforeEach(() => {
  layout.clear();
  transformOf.clear();
  calls = [];

  Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
    configurable: true,
    get(this: HTMLElement) {
      return layout.get(this.dataset.flipKey ?? '') ?? 0;
    },
  });

  HTMLElement.prototype.animate = vi.fn(function (this: HTMLElement, frames: Keyframe[]) {
    calls.push({ key: this.dataset.flipKey ?? '', from: String(frames[0].transform) });
    return { cancel: vi.fn() } as unknown as Animation;
  }) as unknown as HTMLElement['animate'];

  vi.stubGlobal('getComputedStyle', (el: Element, pseudo?: string) => {
    const key = (el as HTMLElement).dataset?.flipKey;
    const t = key ? transformOf.get(key) : undefined;
    return t ? ({ transform: t } as CSSStyleDeclaration) : realGetComputedStyle(el, pseudo);
  });

  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetTop');
});

describe('useFlipContainer', () => {
  it('does not animate a card that left the list and came back, using the old position', () => {
    // Root cause A: the position Map was never pruned. The position of whoever left
    // stayed recorded and, on return, FLIP computed dy against a list composition
    // that no longer exists — the card got translated outside the container.
    layout.set('a', 0);
    layout.set('b', 60);
    render(['a', 'b']);

    layout.delete('b'); // b leaves the match (hot-join, lobby swap)
    render(['a']);

    calls = [];
    layout.set('b', 0); // b comes back, now at the top
    layout.set('a', 60);
    render(['b', 'a']);

    expect(animatedKeys()).toContain('a'); // a really moved down 0 → 60
    expect(animatedKeys()).not.toContain('b'); // b is new: nothing to interpolate
  });

  it('reordering mid-animation starts from the visual position, without jumping', () => {
    // Root cause B: offsetTop is pure layout and ignores the in-flight transform. A
    // second reorder within the 340ms computed dy without subtracting the residue,
    // and the card jumped by the size of the residue — half a card, in practice.
    layout.set('a', 0);
    render(['a']);

    layout.set('a', 60);
    render(['a']); // normal FLIP: starts at -60 and slides to 0

    expect(fromOf('a')).toBe('translateY(-60px)');

    // mid-animation the card is 25px above its destination...
    transformOf.set('a', 'matrix(1, 0, 0, 1, 0, -25)');
    calls = [];
    layout.set('a', 0); // ...and the list reorders again
    render(['a']);

    // current visual = 60 - 25 = 35; destination = 0 ⇒ starts at +35, not +60.
    expect(fromOf('a')).toBe('translateY(35px)');
  });
});
