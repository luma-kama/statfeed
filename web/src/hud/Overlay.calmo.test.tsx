// @vitest-environment jsdom
// web/src/hud/Overlay.calmo.test.tsx
// Overlay.tsx reads the SAME layout.active as Hud.tsx (useActiveArrangement, with no `disabled`
// — /overlay is never the editor) and writes data-calmo on the documentElement. The proof
// that the choreography REALLY turns off lives in hudCss.test.ts (cascade over
// overlay.css); this file only proves the consumer's WIRING — same pattern, no RTL,
// as useHudSocket.test.tsx/useActiveArrangement.test.tsx (direct createRoot+act).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Overlay from './Overlay';
import { ARRANGEMENT_POLL_MS } from './presets/useActiveArrangement';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function stubWs() {
  vi.stubGlobal(
    'WebSocket',
    vi.fn(function (this: { close: () => void }) {
      this.close = vi.fn();
    }),
  );
}

// `calmoAoVivo`: null = no layout.active saved (production today, OFFICIAL_DOC).
// true/false = layout.active points at id 9, whose resolved doc has the flag set.
function stubFetch(calmoAoVivo: boolean | null) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url === '/api/settings/layout.active') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ key: 'layout.active', value: calmoAoVivo === null ? null : '9' }),
        });
      }
      if (url === '/api/layouts/9') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 9, name: 'Custom', doc: { v: 1, name: 'Custom', skin: null, fases: {}, calmoAoVivo }, updatedAt: '' }),
        });
      }
      // /api/me, /api/settings/overlay.widgets, /api/settings/overlay.layout: no
      // settings server in the test — same fallback production uses (404).
      return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    }),
  );
}

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  document.documentElement.dataset.calmo = '';
});

async function mount() {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Overlay />));
}

describe('Overlay follows the same "calm live" state as the HUD', () => {
  it('no layout.active saved (production today): OFFICIAL_DOC — calm stays off', async () => {
    stubWs();
    stubFetch(null);
    await mount();
    await act(async () => {});

    expect(document.documentElement.dataset.calmo).toBe('');
  });

  it('layout.active resolves with calmoAoVivo=true: turns on — same mount, no remount/reload (reacts to state, not a manual re-render)', async () => {
    stubWs();
    stubFetch(true);
    await mount();
    // 1st fetch (layout.active) already resolved at mount; the 2nd (layouts/:id) is
    // still pending — one more microtask flush, same caveat as useActiveArrangement.test.tsx.
    await act(async () => {});

    expect(document.documentElement.dataset.calmo).toBe('1');
  });

  it('layout.active resolves with calmoAoVivo=false: stays off — not hardcoded on (turning on/off is the same mechanism both ways)', async () => {
    stubWs();
    stubFetch(false);
    await mount();
    await act(async () => {});

    expect(document.documentElement.dataset.calmo).toBe('');
  });
});

// ─────────────────────────────────────────────────────────────────────────
// The 3 tests above mount FIXED values in SEPARATE mounts; none proves
// that an /overlay already open in OBS reacts to a real change (streamer turns
// calm on in the editor with the browser source already live). useActiveArrangement.ts
// does light polling of the SAME pointer (see the comment there — there is no
// settings WS); this describe proves,
// IN THE SAME mount, that false→true and true→false change data-calmo.
describe('Overlay reacts to layout.active changing with /overlay already open (poll, no remount)', () => {
  it('same doc (id=9), only the flag changes between polls: turns on and off without remounting', async () => {
    vi.useFakeTimers();
    stubWs();
    const box: { calmo: boolean } = { calmo: false };
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/settings/layout.active') {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ key: 'layout.active', value: '9' }) });
        }
        if (url === '/api/layouts/9') {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ id: 9, name: 'Custom', doc: { v: 1, name: 'Custom', skin: null, fases: {}, calmoAoVivo: box.calmo }, updatedAt: '' }),
          });
        }
        return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
      }),
    );

    await mount();
    await act(async () => {}); // flush of the 1st cycle's 2nd leg (layouts/9)
    expect(document.documentElement.dataset.calmo, 'initial state (box.calmo=false)').toBe('');

    box.calmo = true;
    await act(async () => {
      vi.advanceTimersByTime(ARRANGEMENT_POLL_MS);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(document.documentElement.dataset.calmo, 'turns on in the SAME mount, no remount/reload').toBe('1');

    box.calmo = false;
    await act(async () => {
      vi.advanceTimersByTime(ARRANGEMENT_POLL_MS);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(document.documentElement.dataset.calmo, 'on/off is the same mechanism — turns off again').toBe('');

    vi.useRealTimers();
  });
});
