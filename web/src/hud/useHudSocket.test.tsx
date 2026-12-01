// @vitest-environment jsdom
// web/src/hud/useHudSocket.test.tsx
// Runtime guardrail for showcase mode: "fake data never touches the real
// pipeline" needs to be more than a code promise — this test MOUNTS the hook
// (same no-RTL pattern used across the rest of the repo, see
// portal/pages/Config.test.tsx) and proves that `disabled=true` never builds a
// WebSocket nor calls fetch. The second test (disabled=false) is the
// regression pair: it proves the mock would really have caught the real call,
// or the first test would pass by accident (WebSocket never called by mistake).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useHudSocket } from './useHudSocket';
import type { HudState } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Harness({ disabled }: { disabled: boolean }) {
  useHudSocket(disabled);
  return null;
}

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

function mount(disabled: boolean) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  return act(async () => root.render(<Harness disabled={disabled} />));
}

describe('useHudSocket — showcase mode guardrail', () => {
  it('disabled=true: zero WebSocket, zero fetch', async () => {
    const wsSpy = vi.fn();
    vi.stubGlobal('WebSocket', wsSpy);
    const fetchSpy = vi.fn(() => Promise.resolve({ json: () => Promise.resolve({}) }));
    vi.stubGlobal('fetch', fetchSpy);

    await mount(true);

    expect(wsSpy).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('disabled=false (real production use): opens a WebSocket and fetches /api/me — proves the mock above tests something real', async () => {
    const wsSpy = vi.fn(function (this: { close: () => void }) {
      this.close = vi.fn();
    });
    vi.stubGlobal('WebSocket', wsSpy);
    const fetchSpy = vi.fn(() => Promise.resolve({ json: () => Promise.resolve({}) }));
    vi.stubGlobal('fetch', fetchSpy);

    await mount(false);

    expect(wsSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith('/api/me');
  });
});

// `?names=synthetic` masks at the ONLY entry point of the WS transport
// (ws.onmessage) — maskNames.ts holds the pure logic; here we prove the
// WIRING (the flag really turns on/off in the real hook, with the Owner
// coming from /api/me like in production).
const OWNER = { primaryId: 'steam:owner-real', name: 'VANTAGE' };
const THIRD = { primaryId: 'epic:random-1', name: 'Xeno_77' };

function stubOwnerFetch() {
  return vi.fn(() => Promise.resolve({ json: () => Promise.resolve({ primaryId: OWNER.primaryId, name: OWNER.name }) }));
}

function stubWs(): { instance: { onmessage?: (ev: { data: string }) => void; close: () => void } } {
  const box: { instance?: { onmessage?: (ev: { data: string }) => void; close: () => void } } = {};
  vi.stubGlobal(
    'WebSocket',
    vi.fn(function (this: { close: () => void }) {
      this.close = vi.fn();
      box.instance = this as unknown as { onmessage?: (ev: { data: string }) => void; close: () => void };
    }),
  );
  return box as { instance: { onmessage?: (ev: { data: string }) => void; close: () => void } };
}

function liveMsgWithThird() {
  return {
    type: 'live',
    phase: 'live',
    score: [0, 0],
    clock: 120,
    overtime: false,
    players: [
      { primaryId: OWNER.primaryId, name: OWNER.name, team: 0, rating: 6, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {} },
      { primaryId: THIRD.primaryId, name: THIRD.name, team: 1, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {} },
    ],
  };
}

let lastState: HudState;
function StateHarness() {
  const { state } = useHudSocket(false);
  lastState = state;
  return null;
}

async function mountStateHarness() {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<StateHarness />));
}

describe('?names=synthetic — masks at the WS entry point', () => {
  it('flag on: third-party name becomes synthetic; Owner (/api/me) untouched', async () => {
    window.history.pushState({}, '', '/hud?names=synthetic');
    vi.stubGlobal('fetch', stubOwnerFetch());
    const ws = stubWs();
    await mountStateHarness();
    await act(async () => ws.instance.onmessage?.({ data: JSON.stringify(liveMsgWithThird()) }));

    expect(lastState.players[0].name).toBe(OWNER.name);
    expect(lastState.players[1].name).not.toBe(THIRD.name);
  });

  it('without the flag: production untouched, original names arrive intact', async () => {
    vi.stubGlobal('fetch', stubOwnerFetch());
    const ws = stubWs();
    await mountStateHarness();
    await act(async () => ws.instance.onmessage?.({ data: JSON.stringify(liveMsgWithThird()) }));

    expect(lastState.players[0].name).toBe(OWNER.name);
    expect(lastState.players[1].name).toBe(THIRD.name);
  });
});
