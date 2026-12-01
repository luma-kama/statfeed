// @vitest-environment jsdom
// web/src/hud/Hud.phaseBridge.test.tsx
// The HUD, mounted inside a frame, announces its phase to the parent addressed to its OWN origin (not '*'):
// proves that Hud.tsx is wired to the bridge, not only that the bridge works on its own.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLDivElement;
let realParent: PropertyDescriptor | undefined;

afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  if (realParent) Object.defineProperty(window, 'parent', realParent);
  window.history.pushState({}, '', '/');
});

describe('Hud → phase bridge', () => {
  it('inside a frame, the first render announces the phase to the parent, to the page\'s own origin', async () => {
    const postMessage = vi.fn();
    realParent = Object.getOwnPropertyDescriptor(window, 'parent');
    Object.defineProperty(window, 'parent', { value: { postMessage }, configurable: true });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve(null) })));
    vi.stubGlobal('WebSocket', vi.fn(function (this: { close: () => void }) { this.close = vi.fn(); }));

    window.history.pushState({}, '', '/hud');
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<Hud />));

    expect(postMessage).toHaveBeenCalled();
    for (const [message, targetOrigin] of postMessage.mock.calls) {
      expect(message).toMatchObject({ type: 'statfeed:phase' });
      expect(typeof (message as { phase: unknown }).phase).toBe('string');
      expect(targetOrigin).toBe(window.location.origin);
      expect(targetOrigin).not.toBe('*');
    }
  });
});
