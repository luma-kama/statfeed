// @vitest-environment jsdom
// web/src/hud/GoalReplay.useNickFit.test.tsx
// `useNickFit` regression. `measure()` resets
// `--nick-scale` to '1' on the DOM directly (to get an accurate baseline
// width), computes the real scale `s`, then only called `setScale(s)` — when
// a REMEASURE computes the SAME `s` the state already holds (which is exactly
// what happens on `ResizeObserver.observe()`'s own "fires once on observe()"
// notification, and often on `document.fonts.ready` too), React bails out on
// the same-value `setState` (Object.is) and never re-renders — so the JSX's
// `style={{ '--nick-scale': nick.scale }}` never reapplies, and the DOM is
// left holding the '1' the reset line just wrote. Every long nick got stuck
// un-shrunk, live, 100% of the time — jsdom has no ResizeObserver, so no
// render test caught it (this file supplies a minimal fake one specifically
// to exercise that path).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useNickFit } from './GoalReplay';
import { nickFitScale } from './goalCard';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  FakeResizeObserver.observed = [];
});

function Harness({ text, goalKey }: { text: string; goalKey: string }) {
  const nick = useNickFit(text, goalKey);
  return (
    <div ref={nick.wrapRef}>
      <b ref={nick.ref} style={{ ['--nick-scale' as string]: nick.scale }}>
        {nick.text}
      </b>
    </div>
  );
}

async function mount(text: string, goalKey: string) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Harness text={text} goalKey={goalKey} />));
  // flushes the FakeResizeObserver's queued microtask (and any state update
  // it triggers) — matches a real ResizeObserver's post-mount, pre-paint timing.
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

/** Real ResizeObserver implementations call the callback once, ASYNCHRONOUSLY
 *  ("before the next paint", per spec — never inline within `observe()`
 *  itself), even with no actual size change. That timing matters here: by the
 *  time it fires, the FIRST render (from the mount's own `useLayoutEffect`
 *  measure) has already committed — a synchronous fake callback would instead
 *  let React coalesce both `setScale` calls into the SAME commit, masking
 *  exactly the bug this file exists to catch. jsdom ships no ResizeObserver at
 *  all (guarded by `typeof ResizeObserver === 'undefined'` in the hook), so
 *  this fake exists purely to reproduce that async "fires once" contract. */
class FakeResizeObserver {
  /** every node passed to `observe()` across every instance — asserts
   *  the hook watches the stable WRAPPER (`.gc-name`), not
   *  the nick itself, which is exactly the node whose size changes as
   *  `--nick-scale` is applied (a self-observing loop). */
  static observed: Element[] = [];
  constructor(private cb: () => void) {}
  observe(target: Element) {
    FakeResizeObserver.observed.push(target);
    queueMicrotask(() => this.cb());
  }
  disconnect() {}
}

describe('useNickFit', () => {
  it('a remeasure that computes the SAME scale the state already holds still leaves the CORRECT value on the DOM (not the "1" reset baseline)', async () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    // every element reports the SAME overflow (clientWidth/scrollWidth) on
    // every measurement — reproduces the exact condition where a remeasure's
    // computed scale matches the one already in React state.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(210);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300);

    await mount('the.longest.nick.ever__', 'goal-1');

    const nickEl = el.querySelector('b')!;
    const expected = nickFitScale(210, 300);
    expect(expected).toBeLessThan(1); // sanity: this scenario DOES shrink
    expect(nickEl.style.getPropertyValue('--nick-scale')).toBe(String(expected));
    // The hook observes the WRAPPER (the harness's outer <div>,
    // standing in for `.gc-name`) — never the nick <b> itself, which resizes
    // as `--nick-scale` is applied and would self-trigger.
    expect(FakeResizeObserver.observed).toEqual([el.querySelector('div')]);
    expect(FakeResizeObserver.observed).not.toContain(nickEl);
  });

  it('no overflow at all: scale stays 1, DOM matches', async () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300);

    await mount('Vantage', 'goal-2');

    const nickEl = el.querySelector('b')!;
    expect(nickEl.style.getPropertyValue('--nick-scale')).toBe('1');
  });
});
