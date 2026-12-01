// @vitest-environment jsdom
// web/src/hud/useSkin.test.tsx
// `?skin=` is a DEV override. On the public live-preview page (`?fita=`) the URL is
// guessable, and a community skin there would be third-party work served under our
// brand — plus a roadmap leak. This pair of tests
// exists because the first one alone would pass by accident if `?skin=` were never
// applied: the second proves the query WORKS when there's no tape.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSkin } from './useSkin';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Harness() {
  useSkin();
  return null;
}

let root: Root;
let el: HTMLDivElement;

afterEach(() => {
  act(() => root?.unmount());
  el?.remove();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
  delete document.documentElement.dataset.theme;
});

async function montar(search: string) {
  // no skins/settings server (this is the Pages case): empty catalog, default
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve({}) })),
  );
  window.history.pushState({}, '', `/hud${search}`);
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Harness />));
  await act(async () => {});
}

describe('?skin= on the public page', () => {
  it('with ?fita= the query skin is IGNORED — the house skin stays', async () => {
    await montar('?fita=/live/a.ndjson&skin=reference');
    expect(document.documentElement.dataset.theme).toBe('broadcast'); // DEFAULT_SKIN
  });

  it('without ?fita= the same query applies (proves the test above does not pass by accident)', async () => {
    await montar('?skin=reference');
    expect(document.documentElement.dataset.theme).toBe('reference');
  });
});
