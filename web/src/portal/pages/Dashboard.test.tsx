// @vitest-environment jsdom
// web/src/portal/pages/Dashboard.test.tsx
// Public-media capture (site tone/typography/carousel +
// nicks in public media): end-to-end proof
// that `?names=synthetic` — applied in api.ts#get, not the component — already covers
// the Dashboard for free, including the "Familiar face" card (reencontroTitulo),
// which is exactly the site screenshot that motivated the feature. Mocks only `fetch`
// (like api.test.ts) to exercise the real `get()`, not already-masked data.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Overview } from '../api';
import Dashboard from './Dashboard';

const NICK = 'Xeno_77'; // fictional — outside SYNTHETIC_NAMES (shared/mask-names.ts); proves the mask swaps whatever comes in

const PS = { matches: 1, wins: 1, losses: 0, winRate: 100, goals: 1, assists: 0, saves: 0, shots: 1, demos: 0, mvps: 0, perGame: { goals: 0, assists: 0, saves: 0, shots: 0, score: 0 }, shotAccuracy: 0, avgRating: 7 };

function overviewFixture(): Overview {
  return {
    stats: PS, stats7: PS, series: [], recent: [], bests: [],
    streaks: { current: 0, best: 0, isRecord: false, bestAt: null },
    reencontro: [{ name: NICK, n: 4 }],
  };
}

function mockFetchByUrl(): void {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    let body: unknown = { key: url, value: null }; // fallback: settings (dash.variant/dash.switcher)
    if (url.startsWith('/api/stats/overview')) body = overviewFixture();
    else if (url.startsWith('/api/periods')) body = { auto: [], custom: [] };
    return { ok: true, status: 200, url, json: async () => body } as Response;
  }));
}

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLDivElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  el?.remove();
  root = null; el = null;
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

async function montar(): Promise<HTMLDivElement> {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root!.render(<Dashboard />); });
  // useApi resolves the mocked fetch in microtasks separate from the initial render.
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  return el;
}

describe('Dashboard — ?names=synthetic flag', () => {
  it('without the flag: the original nick shows up in the DOM ("Familiar face" card)', async () => {
    mockFetchByUrl();
    const container = await montar();
    expect(container.textContent).toContain(NICK);
  });

  it('with the flag: no original name in the DOM', async () => {
    window.history.pushState({}, '', '/?names=synthetic');
    mockFetchByUrl();
    const container = await montar();
    expect(container.textContent).not.toContain(NICK);
  });
});
