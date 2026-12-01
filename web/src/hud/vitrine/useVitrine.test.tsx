// @vitest-environment jsdom
// web/src/hud/vitrine/useVitrine.test.tsx
// The showcase fallback lives here. The frame's URL contract is
// `/app/hud?fita=<url>&me=<nick>` — WITHOUT `?vitrine=`. As long as no real tape has
// been recorded yet, that `?fita=` responds 404 on every visit; without the
// forced showcase the HUD would fall back to the local WebSocket, which doesn't
// exist on Cloudflare Pages, and the public page would keep trying to reconnect
// forever.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { useVitrine, type VitrineOutput } from './useVitrine';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let visto: VitrineOutput | null = null;
function Harness({ forcar }: { forcar: boolean }) {
  visto = useVitrine(forcar);
  return null;
}

let root: Root;
let el: HTMLDivElement;

afterEach(() => {
  act(() => root?.unmount());
  el?.remove();
  window.history.pushState({}, '', '/');
});

async function montar(search: string, forcar: boolean) {
  visto = null;
  window.history.pushState({}, '', `/hud${search}`);
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Harness forcar={forcar} />));
}

describe('useVitrine — forced fallback', () => {
  it('without ?vitrine= and without forcing: off, as it always was', async () => {
    await montar('', false);
    expect(visto).toBeNull();
  });

  it('without ?vitrine= but forced (404 tape): enters loop WITH the EXAMPLE stamp', async () => {
    await montar('?fita=/live/nao-existe.ndjson', true);
    expect(visto).not.toBeNull();
    expect(visto?.isExample).toBe(true); // the stamp is what keeps the page from lying
  });

  it('an explicit `?vitrine=` still calls the shot on the scene, forced or not', async () => {
    await montar('?vitrine=postgame', true);
    expect(visto?.scene).toBe('postgame');
  });
});
