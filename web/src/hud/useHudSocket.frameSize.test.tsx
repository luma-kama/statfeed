// @vitest-environment jsdom
// web/src/hud/useHudSocket.frameSize.test.tsx
// A frame whose TEXT is larger than the ceiling is refused before `JSON.parse` runs (parsing tens of megabytes is
// itself the damage), logged, and the next frame carries on.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSkippedFrameLog, useHudSocket } from './useHudSocket';
import type { HudState } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLDivElement;
let last: HudState;
function Harness() {
  last = useHudSocket(false).state;
  return null;
}

afterEach(() => {
  act(() => root?.unmount());
  el?.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
beforeEach(() => resetSkippedFrameLog());

describe('the size of the frame text', () => {
  it('a text over the ceiling is never handed to JSON.parse; it is logged once and the next frame is applied', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve(null) })));
    const box: { ws?: { onmessage?: (ev: { data: string }) => void; close: () => void } } = {};
    vi.stubGlobal(
      'WebSocket',
      vi.fn(function (this: { close: () => void }) {
        this.close = vi.fn();
        box.ws = this as unknown as { onmessage?: (ev: { data: string }) => void; close: () => void };
      }),
    );
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<Harness />));

    const parse = vi.spyOn(JSON, 'parse');
    const huge = JSON.stringify({ type: 'phase', phase: 'live', pad: 'a'.repeat(4_000_001) });
    await act(async () => box.ws?.onmessage?.({ data: huge }));
    await act(async () => box.ws?.onmessage?.({ data: huge }));
    expect(parse.mock.calls.some((c) => String(c[0]).length > 1_000_000)).toBe(false);
    expect(last.phase).toBe('idle'); // skipped
    const logged = error.mock.calls.map((c) => String(c[0])).filter((m) => m.startsWith('[HUD] frame skipped:'));
    expect(logged).toEqual(['[HUD] frame skipped: MalformedFrameError: frame has a malformed field: frame size']);

    await act(async () => box.ws?.onmessage?.({ data: JSON.stringify({ type: 'phase', phase: 'live' }) }));
    expect(last.phase).toBe('live');
  });
});
