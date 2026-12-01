// @vitest-environment jsdom
// web/src/hud/Hud.namesSynthetic.test.tsx
// End-to-end guardrail (mask third-party nicknames in
// public media): the ACTUALLY MOUNTED HUD (not just the isolated hook/reducer)
// fed by WS messages in the real format (ServerMsg) — with `?names=synthetic`
// no original third-party name appears in the DOM; without the flag, the
// original names arrive intact (the pair proves the test actually bites, same
// design as useHudSocket.test.tsx).
//
// Third-party names here are DELIBERATELY different from the synthetic roster
// (SYNTHETIC_NAMES, vitrine/fixtures.ts) — reusing the vitrine mode's script as
// "real data" would collide with the synthetic vocabulary itself (Halcyon/
// Ridgeback/Comet) and the test would bite the wrong finger (a masked
// third party still "contains" the original string of another third party
// from the same roster).
// maskNames.ts itself is tested without a DOM in maskNames.test.ts;
// useHudSocket.ts (the transport wiring) in useHudSocket.test.tsx.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import { SYNTHETIC_NAMES } from './vitrine/fixtures';
import type { ServerMsg } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

async function mount() {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud />));
}

const OWNER = { primaryId: 'steam:owner-real', name: 'VANTAGE' };
const RANDOM1 = { primaryId: 'epic:random-1', name: 'PLAYER_A1' };
const RANDOM2 = { primaryId: 'psn:random-2', name: 'Xeno_77' };

function stubFetch() {
  return vi.fn((url: string) => {
    if (url === '/api/me') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ primaryId: OWNER.primaryId, name: OWNER.name }) });
    }
    return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
  });
}

function stubWs() {
  const box: { instance?: { onmessage?: (ev: { data: string }) => void; close: () => void } } = {};
  vi.stubGlobal(
    'WebSocket',
    vi.fn(function (this: { close: () => void }) {
      this.close = vi.fn();
      box.instance = this as unknown as { onmessage?: (ev: { data: string }) => void; close: () => void };
    }),
  );
  return {
    deliver: (msg: ServerMsg) => act(async () => box.instance?.onmessage?.({ data: JSON.stringify(msg) })),
  };
}

const player = (p: { primaryId: string; name: string; team: number }) => ({
  ...p, rating: 6, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0,
  carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
});

const LIVE_MSG: ServerMsg = {
  type: 'live', phase: 'live', score: [1, 0], clock: 120, overtime: false,
  players: [player({ ...OWNER, team: 0 }), player({ ...RANDOM1, team: 1 })],
};
const FEED_MSG: ServerMsg = { type: 'feed', eventType: 'Goal', playerName: RANDOM2.name, team: 1, gameTime: 90, wallClock: 5000 };
const ENDED_MSG: ServerMsg = {
  type: 'match-ended', result: 'win', team0: 3, team1: 1,
  scores: [
    { name: OWNER.name, team: 0, rating: 7.5 },
    { name: RANDOM1.name, team: 1, rating: 5.1 },
    { name: RANDOM2.name, team: 1, rating: 4.8 },
  ],
};

async function deliverScript(ws: ReturnType<typeof stubWs>) {
  await ws.deliver(LIVE_MSG);
  await ws.deliver(FEED_MSG);
  await ws.deliver(ENDED_MSG); // switches the phase to postgame — podium on screen
}

describe('Hud + ?names=synthetic — public media', () => {
  it('flag on: DOM has no original third-party name; Owner intact', async () => {
    window.history.pushState({}, '', '/hud?names=synthetic');
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();

    await deliverScript(ws);

    const html = el.innerHTML;
    expect(html).not.toContain(RANDOM1.name);
    expect(html).not.toContain(RANDOM2.name);
    expect(html).toContain(OWNER.name);
    // both third parties use names from the synthetic roster — and are
    // consistent between 'live' (RANDOM1) and 'match-ended' (RANDOM1 again + new RANDOM2)
    const usedSynthetic = SYNTHETIC_NAMES.filter((n) => html.includes(n));
    expect(usedSynthetic.length).toBeGreaterThanOrEqual(2);
  });

  it('flag off: DOM has the original names (production untouched) — proves the pair actually bites', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();

    await deliverScript(ws);

    const html = el.innerHTML;
    expect(html).toContain(RANDOM1.name);
    expect(html).toContain(RANDOM2.name);
    expect(html).toContain(OWNER.name);
  });
});
