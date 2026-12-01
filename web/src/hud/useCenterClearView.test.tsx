// @vitest-environment jsdom
// web/src/hud/useCenterClearView.test.tsx
// Same no-RTL harness pattern as the rest of the repo (useHudSocket.test.tsx):
// mounts the real hook and proves the contract — default on, the toggle
// persists in localStorage, and the persistence survives a "new mount"
// (the requirement: "across matches").
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useCenterClearView } from './useCenterClearView';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = 'hud.viewCenterClear';

let captured: { visible: boolean; toggle: () => void };
function Harness() {
  captured = useCenterClearView();
  return null;
}

let root: Root;
let el: HTMLDivElement;
beforeEach(() => localStorage.clear());
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  localStorage.clear();
});

function mount() {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  return act(() => root.render(<Harness />));
}

describe('useCenterClearView — VIEW toggle', () => {
  it('default ON (visible) with nothing saved', async () => {
    await mount();
    expect(captured.visible).toBe(true);
  });

  it('toggle() turns it off and persists to localStorage', async () => {
    await mount();
    act(() => captured.toggle());
    expect(captured.visible).toBe(false);
    expect(localStorage.getItem(KEY)).toBe('0');
  });

  it('toggle() twice turns it back on', async () => {
    await mount();
    act(() => captured.toggle());
    act(() => captured.toggle());
    expect(captured.visible).toBe(true);
    expect(localStorage.getItem(KEY)).toBe('1');
  });

  it('persists ACROSS MATCHES: a new mount reads the saved value', async () => {
    await mount();
    act(() => captured.toggle()); // turns off
    act(() => root.unmount());
    el.remove();

    await mount(); // "new match" — the hook is born again
    expect(captured.visible).toBe(false);
  });
});
