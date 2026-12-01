// @vitest-environment jsdom
// web/src/hud/editor/useEditorMatchData.test.tsx
// Same pattern as useHudSocket.test.tsx (createRoot+act, no RTL). Proves the
// happy path (a real match found) and the fallback (no match → match null,
// which preview.ts already knows how to turn into SAMPLE).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEditorMatchData } from './useEditorMatchData';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let result: ReturnType<typeof useEditorMatchData> | null = null;
function Harness() {
  result = useEditorMatchData();
  return null;
}

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  result = null;
});

async function mount() {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Harness />));
  await act(async () => {}); // flush the fetch chain (matches → detail)
}

describe('useEditorMatchData', () => {
  it('with a match: fetches the list → the most recent one\'s detail, and uses the touches only if the id matches', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      calls.push(url);
      if (url === '/api/matches') return Promise.resolve({ ok: true, json: () => Promise.resolve([{ id: 42 }, { id: 7 }]) });
      if (url === '/api/hud/summary') return Promise.resolve({ ok: true, json: () => Promise.resolve({ windows: [], streak: { current: 0, best: 0, isRecord: false }, bests: [] }) });
      if (url === '/api/hud/last-touches') return Promise.resolve({ ok: true, json: () => Promise.resolve({ matchId: 42, myTeam: 0, points: [] }) });
      if (url === '/api/matches/42') return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 42, team0Score: 3, team1Score: 1, result: 'win', players: [] }) });
      return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    }));

    await mount();

    expect(calls).toEqual(expect.arrayContaining(['/api/matches', '/api/hud/summary', '/api/hud/last-touches', '/api/matches/42']));
    expect(result!.status).toBe('ready');
    expect(result!.data.match?.id).toBe(42);
    expect(result!.data.touches.matchId).toBe(42);
  });

  it('touches from another match (id doesn\'t match) don\'t leak into the preview', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url === '/api/matches') return Promise.resolve({ ok: true, json: () => Promise.resolve([{ id: 42 }]) });
      if (url === '/api/hud/last-touches') return Promise.resolve({ ok: true, json: () => Promise.resolve({ matchId: 999, myTeam: 0, points: [{ team: 0, x: 1, y: 1 }] }) });
      if (url === '/api/matches/42') return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 42, team0Score: 1, team1Score: 0, result: 'win', players: [] }) });
      return Promise.resolve({ ok: true, json: () => Promise.resolve(null) });
    }));

    await mount();

    expect(result!.data.touches).toEqual({ matchId: null, myTeam: null, points: [] });
  });

  it('no match at all: match stays null (preview.ts is the one that decides to fall back to SAMPLE)', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url === '/api/matches') return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
      return Promise.resolve({ ok: true, json: () => Promise.resolve(null) });
    }));

    await mount();

    expect(result!.status).toBe('ready');
    expect(result!.data.match).toBeNull();
  });

  it('a failing fetch (network down) does not get stuck in loading forever', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('network down'))));

    await mount();

    expect(result!.status).toBe('ready');
    expect(result!.data.match).toBeNull();
  });
});
