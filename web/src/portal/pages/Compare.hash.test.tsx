// @vitest-environment jsdom
// web/src/portal/pages/Compare.hash.test.tsx
// The contract between fronts: Seasons emits
// "#/comparar?a=month:YYYY-MM" and Compare has to open ALREADY on that month.
// parseHash is tested in router.test.ts; what this file locks down is the
// wiring — the page reading the query and sending it to /api/stats/compare.
// Model: Dashboard.test.tsx (mocks only `fetch`, exercises the real get()).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Compare from './Compare';

const PS = { matches: 1, wins: 1, losses: 0, winRate: 100, goals: 1, assists: 0, saves: 0, shots: 1, demos: 0, mvps: 0, perGame: { goals: 0, assists: 0, saves: 0, shots: 0, score: 0 }, shotAccuracy: 0, avgRating: 7 };

/** URLs the component requested from /api/stats/compare, in order. */
function mockFetch(): string[] {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.startsWith('/api/stats/compare')) chamadas.push(url);
    const body = url.startsWith('/api/periods')
      ? { auto: ['2026-08'], custom: [] }
      : { a: PS, b: PS, delta: { winRate: 0, goals: 0, assists: 0, saves: 0, shots: 0, avgRating: 0, perGameGoals: 0 } };
    return { ok: true, status: 200, url, json: async () => body } as Response;
  }));
  return chamadas;
}

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLDivElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  el?.remove();
  root = null; el = null;
  vi.unstubAllGlobals();
  window.location.hash = '';
});

async function montar(): Promise<HTMLDivElement> {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root!.render(<Compare />); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  return el;
}

describe('Compare — periods coming from the hash', () => {
  // toEqual on the WHOLE list, not .at(-1): the sync effect alone would also
  // end up at the right period, just after one throwaway query with
  // "all". One call, already on the month — that's what the useState initializer buys.
  it('opens on the month the Seasons link sent, in a single query', async () => {
    window.location.hash = '#/comparar?a=month:2026-08&b=all';
    const chamadas = mockFetch();
    const container = await montar();
    expect(chamadas).toEqual([`/api/stats/compare?a=${encodeURIComponent('month:2026-08')}&b=all`]);
    const selects = [...container.querySelectorAll('select')].map((s) => s.value);
    expect(selects).toEqual(['month:2026-08', 'all']);
  });

  it('with no query, both periods stay at "all"', async () => {
    window.location.hash = '#/comparar';
    const chamadas = mockFetch();
    await montar();
    expect(chamadas.at(-1)).toBe('/api/stats/compare?a=all&b=all');
  });

  // comparar → comparar doesn't remount the page (the Portal only swaps `route.page`),
  // so the useState initializer doesn't run again: without the sync effect
  // the link/history wouldn't change anything. That's the only reason it exists.
  it('a hash change with no remount (back/forward) redoes the query', async () => {
    window.location.hash = '#/comparar?a=days:7';
    const chamadas = mockFetch();
    await montar();
    await act(async () => {
      window.location.hash = '#/comparar?a=month:2026-08';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(chamadas.at(-1)).toBe(`/api/stats/compare?a=${encodeURIComponent('month:2026-08')}&b=all`);
  });

  it('only `a` in the link: `b` stays at its default instead of disappearing', async () => {
    window.location.hash = '#/comparar?a=days:7';
    const chamadas = mockFetch();
    await montar();
    expect(chamadas.at(-1)).toBe(`/api/stats/compare?a=${encodeURIComponent('days:7')}&b=all`);
  });
});
