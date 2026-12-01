// @vitest-environment jsdom
// web/src/hud/presets/useActiveArrangement.test.tsx
// Same pattern as useHudSocket.test.tsx (no RTL, direct createRoot+act): proves
// that `disabled=true` (editor canvas showing a draft) never calls fetch, and
// that the production path (disabled=false, no saved pointer) stays on
// OFFICIAL_DOC — the basis for the "today's DOM doesn't change" acceptance
// criterion.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ARRANGEMENT_POLL_MS, useActiveArrangement } from './useActiveArrangement';
import { OFFICIAL_DOC, resolveArrangement } from './arrangement';
import { OFFICIAL_ARRANGEMENT } from './arrangement';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let result: ReturnType<typeof useActiveArrangement> | null = null;
function Harness({ disabled }: { disabled: boolean }) {
  result = useActiveArrangement(disabled);
  return null;
}

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  // A couple of tests below call vi.useFakeTimers() and/or vi.spyOn(); restoring
  // them at the end of the test body would be skipped by a failed assertion
  // mid-test and leak fake timers / mocks into the next test. Centralized here
  // so it always runs, pass or fail.
  vi.useRealTimers();
  vi.restoreAllMocks();
  result = null;
});

function mount(disabled: boolean) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  return act(async () => root.render(<Harness disabled={disabled} />));
}

describe('useActiveArrangement', () => {
  it('disabled=true: zero fetch — the editor draft rules, not the persisted preset', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await mount(true);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result).toBe(OFFICIAL_DOC);
  });

  it('disabled=false, no layout.active saved: stays on OFFICIAL_DOC — resolves the same as today\'s hardcoded values', async () => {
    const fetchSpy = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ key: 'layout.active', value: null }) }));
    vi.stubGlobal('fetch', fetchSpy);

    await mount(false);

    // Both fetches carry an AbortSignal, so
    // the exact call signature includes it — checked with objectContaining, not dropped.
    expect(fetchSpy).toHaveBeenCalledWith('/api/settings/layout.active', expect.objectContaining({ signal: expect.anything() }));
    expect(resolveArrangement(result, 'idle')).toEqual(OFFICIAL_ARRANGEMENT.idle);
  });

  it('disabled=false, with layout.active saved: fetches the layout and starts resolving by it', async () => {
    const doc = { v: 1, name: 'Custom', skin: null, fases: { idle: { 'hud.idle.bests-ticker': 'off' } } };
    const fetchSpy = vi.fn((url: string) => {
      if (url === '/api/settings/layout.active') return Promise.resolve({ ok: true, json: () => Promise.resolve({ key: 'layout.active', value: '7' }) });
      if (url === '/api/layouts/7') return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 7, name: 'Custom', doc, updatedAt: '' }) });
      return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    });
    vi.stubGlobal('fetch', fetchSpy);

    await mount(false);
    // the second fetch (layout/:id) resolves in an additional promise — one more microtask flush
    await act(async () => {});

    expect(fetchSpy).toHaveBeenCalledWith('/api/layouts/7', expect.objectContaining({ signal: expect.anything() }));
    expect(resolveArrangement(result, 'idle')).not.toHaveProperty('hud.idle.bests-ticker');
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Two failure modes reproduced in the polling path.
describe('useActiveArrangement — poll resilience', () => {
  it('a later poll returning a non-ok HTTP response (e.g. 503) keeps the last valid document instead of falling back to OFFICIAL_DOC', async () => {
    vi.useFakeTimers();
    const doc = { v: 1, name: 'Custom', skin: null, fases: { idle: { 'hud.idle.bests-ticker': 'off' } } };
    let settingsOk = true;
    const fetchSpy = vi.fn((url: string) => {
      if (url === '/api/settings/layout.active') {
        if (!settingsOk) return Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve(null) });
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ key: 'layout.active', value: '7' }) });
      }
      if (url === '/api/layouts/7') return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 7, name: 'Custom', doc, updatedAt: '' }) });
      return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    });
    vi.stubGlobal('fetch', fetchSpy);

    await mount(false);
    await act(async () => {}); // flush the 2nd leg (layouts/7) of the 1st cycle
    expect(resolveArrangement(result, 'idle'), 'precondition: custom doc loaded').not.toHaveProperty('hud.idle.bests-ticker');

    settingsOk = false; // next poll: the settings endpoint goes down transiently
    await act(async () => {
      vi.advanceTimersByTime(ARRANGEMENT_POLL_MS);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result, 'a transient 503 must not discard the last valid document').not.toBe(OFFICIAL_DOC);
    expect(resolveArrangement(result, 'idle')).not.toHaveProperty('hud.idle.bests-ticker');
  });

  it('the very first load, with no valid document yet, still falls back to OFFICIAL_DOC on a non-ok response (unchanged behavior)', async () => {
    const fetchSpy = vi.fn(() => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve(null) }));
    vi.stubGlobal('fetch', fetchSpy);

    await mount(false);
    await act(async () => {});

    expect(result).toBe(OFFICIAL_DOC);
  });

  it('does not start an overlapping poll while the previous cycle is still in flight, so a stale response can never overwrite a newer one', async () => {
    vi.useFakeTimers();
    let resolveFirstSettings: (v: unknown) => void = () => {};
    let settingsCallCount = 0;
    const fetchSpy = vi.fn((url: string) => {
      if (url === '/api/settings/layout.active') {
        settingsCallCount++;
        if (settingsCallCount === 1) {
          return new Promise((resolve) => {
            resolveFirstSettings = resolve;
          });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ key: 'layout.active', value: null }) });
      }
      return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    });
    vi.stubGlobal('fetch', fetchSpy);

    await mount(false); // 1st cycle starts; its settings fetch is left pending on purpose
    expect(settingsCallCount).toBe(1);
    expect(result, 'still the default while the 1st cycle has not resolved').toBe(OFFICIAL_DOC);

    // the interval fires 3 times while the 1st cycle's request is still in flight
    await act(async () => {
      vi.advanceTimersByTime(ARRANGEMENT_POLL_MS * 3);
      await Promise.resolve();
    });
    expect(settingsCallCount, 'no new request starts while one is already in flight').toBe(1);

    // now let the 1st (old) request resolve
    await act(async () => {
      resolveFirstSettings({ ok: true, json: () => Promise.resolve({ key: 'layout.active', value: null }) });
      await Promise.resolve();
      await Promise.resolve();
    });

    // polling resumes normally once the in-flight request completes
    await act(async () => {
      vi.advanceTimersByTime(ARRANGEMENT_POLL_MS);
      await Promise.resolve();
    });
    expect(settingsCallCount, 'polling resumes after the in-flight request settles').toBe(2);
  });
});

// ─────────────────────────────────────────────────────────────────────────
// The `emVoo` in-flight guard above has its own failure mode — a fetch with no
// timeout. If a request hangs (server paused, half-open connection) `emVoo`
// never goes back to false and the overlay stops following calm-mode for the
// rest of the live. So the hook passes `signal: AbortSignal.timeout(ARRANGEMENT_POLL_MS * 2)` to both
// fetches in the cycle — the abort lands on the same error path (keeps the
// current doc) and `.finally()` still releases the guard.
//
// `AbortSignal.timeout`'s internal timer runs on the real clock and is NOT
// advanced by `vi.useFakeTimers()` (verified empirically), so this test replaces it with a fake-timer-driven equivalent for the
// duration of the test only — via `vi.spyOn` (not a direct assignment), so
// the shared `afterEach` above restores it with `vi.restoreAllMocks()` even
// if an assertion in this test fails.
describe('useActiveArrangement — fetch timeout', () => {
  it('a fetch that never resolves does not wedge the poll forever — a new fetch happens once the abort timeout elapses', async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('signal timed out', 'TimeoutError')), ms);
      return controller.signal;
    });

    let settingsCallCount = 0;
    const fetchSpy = vi.fn((url: string, init?: { signal?: AbortSignal }) => {
      if (url === '/api/settings/layout.active') {
        settingsCallCount++;
        if (settingsCallCount === 1) {
          // simulates a hung request: never resolves on its own, only reacts to the abort signal
          return new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')));
          });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ key: 'layout.active', value: null }) });
      }
      return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    });
    vi.stubGlobal('fetch', fetchSpy);

    await mount(false); // 1st cycle's fetch hangs on purpose
    expect(settingsCallCount).toBe(1);
    expect(fetchSpy).toHaveBeenCalledWith('/api/settings/layout.active', expect.objectContaining({ signal: expect.anything() }));

    // one poll tick while still hung: guard holds, no 2nd request yet
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ARRANGEMENT_POLL_MS);
    });
    expect(settingsCallCount, 'still hung, guard keeps skipping ticks').toBe(1);

    // advance past the abort timeout (2 poll intervals) plus one more tick so the
    // now-unstuck guard lets the next interval fire a fresh request
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ARRANGEMENT_POLL_MS * 2);
    });

    expect(settingsCallCount, 'a new fetch happens once the hung request is aborted by the timeout').toBeGreaterThan(1);
    expect(result, 'the abort must not crash the hook or leave a stale doc reference').toBeDefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// `AbortSignal.timeout` does not exist on
// CEF < 103 (OBS 28/29 ship older CEF) — the product declares no minimum OBS
// version, so this is a real case, not a hypothetical one. Calling it
// unconditionally throws synchronously inside the effect with no
// ErrorBoundary around the HUD/overlay, so the whole thing unmounts blank.
describe('useActiveArrangement — CEF < 103 (no AbortSignal.timeout) feature-detect', () => {
  it('falls back to no timeout when AbortSignal.timeout does not exist (older OBS/CEF) — the overlay still renders and the poll still runs', async () => {
    const realTimeout = AbortSignal.timeout;
    // @ts-expect-error simulating CEF < 103 (OBS 28/29), which never shipped AbortSignal.timeout
    delete AbortSignal.timeout;
    try {
      vi.useFakeTimers();
      let callCount = 0;
      const fetchSpy = vi.fn(() => {
        callCount++;
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ key: 'layout.active', value: null }) });
      });
      vi.stubGlobal('fetch', fetchSpy);

      await mount(false); // must not throw synchronously even without AbortSignal.timeout
      expect(callCount, 'the overlay/HUD still renders and does its first fetch').toBe(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(ARRANGEMENT_POLL_MS);
      });
      expect(callCount, 'the poll keeps running without a timeout signal').toBe(2);
    } finally {
      AbortSignal.timeout = realTimeout;
    }
  });
});
