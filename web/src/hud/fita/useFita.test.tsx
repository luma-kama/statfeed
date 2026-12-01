// @vitest-environment jsdom
// web/src/hud/fita/useFita.test.tsx
// The player mounted for real (same no-RTL harness as the rest of the repo, see
// useHudSocket.test.tsx). This is where the three guarantees the table demanded
// live, the ones fita.test.ts's pure arithmetic can't reach on its own: source
// PRECEDENCE, CATCH-UP when the tab comes back from the background, and the
// badge that NEVER flashes green before knowing what's playing.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFita, type FitaOutput } from './useFita';
import type { ServerMsg } from '../state';
import { FITA_REAL_CURTA, OWNER_REAL } from './amostraReal';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const linha = (dt: number, msg: ServerMsg) => JSON.stringify({ dt, msg });
const FITA = [
  linha(0, { type: 'phase', phase: 'intro' }),
  linha(250, { type: 'phase', phase: 'live' }),
  linha(250, { type: 'phase', phase: 'goal_replay' }),
  linha(250, { type: 'phase', phase: 'postgame' }),
].join('\n');

let visto: FitaOutput | null = null;
function Harness() {
  visto = useFita();
  return null;
}

let root: Root;
let el: HTMLDivElement;

/** `fetch` for a static file: `ok` + text + Last-Modified, as Pages serves it. */
function stubFetch(resposta: { ok: boolean; texto?: string; lastModified?: string; segurar?: boolean }) {
  let solta = () => {};
  const porta = new Promise<void>((r) => {
    solta = () => r();
  });
  const spy = vi.fn(() =>
    (resposta.segurar ? porta : Promise.resolve()).then(() => ({
      ok: resposta.ok,
      status: resposta.ok ? 200 : 404,
      headers: { get: (h: string) => (h.toLowerCase() === 'last-modified' ? (resposta.lastModified ?? null) : null) },
      text: () => Promise.resolve(resposta.texto ?? ''),
    })),
  );
  vi.stubGlobal('fetch', spy);
  return Object.assign(spy, { solta: () => solta() });
}

async function montar(search: string) {
  window.history.pushState({}, '', `/hud${search}`);
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Harness />));
}

let agora = 0;
const avancaRelogio = (ms: number) => {
  agora += ms;
};
/** ONE driver tick, with the clock wherever `avancaRelogio` left it. */
const umTick = () => act(async () => void vi.advanceTimersByTime(100));

beforeEach(() => {
  visto = null;
  agora = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => agora);
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
});

afterEach(() => {
  act(() => root?.unmount());
  el?.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

describe('source precedence', () => {
  it('without ?fita= the hook returns null and never even fetches — the vitrine takes over', async () => {
    const spy = stubFetch({ ok: true, texto: FITA });
    await montar('?vitrine=intro');
    expect(visto).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it.each(['https://atacante.example/live/x.ndjson', '//atacante.example/x.ndjson', '/app/index.html', '/live/../x.ndjson'])(
    '?fita=%s (another origin or outside /live/) is ignored: no fetch at all, the vitrine takes over (release-review B10)',
    async (v) => {
      const spy = stubFetch({ ok: true, texto: FITA });
      await montar(`?fita=${encodeURIComponent(v)}`);
      await act(async () => {});
      expect(spy).not.toHaveBeenCalled();
      expect(visto).toBeNull();
    },
  );

  it('404 tape returns null (falls back to the vitrine), no error screen', async () => {
    stubFetch({ ok: false });
    await montar('?fita=/live/nao-existe.ndjson');
    await act(async () => {});
    expect(visto).toBeNull();
  });

  it('empty tape counts as absent — doesn’t leave the HUD stuck in a dead state', async () => {
    stubFetch({ ok: true, texto: '\n  \n' });
    await montar('?fita=/live/vazia.ndjson');
    await act(async () => {});
    expect(visto).toBeNull();
  });

  it('a good tape plays, and NEVER loads the EXAMPLE stamp (it is a real match)', async () => {
    stubFetch({ ok: true, texto: FITA });
    await montar('?fita=/live/boa.ndjson');
    await act(async () => {});
    expect(visto).not.toBeNull();
    expect(visto?.isExample).toBe(false);
    expect(visto?.state.phase).toBe('intro'); // first frame already landed
  });
});

describe('the badge', () => {
  it('paints NOTHING before the first frame — a green flash is impossible', async () => {
    const f = stubFetch({ ok: true, texto: FITA, segurar: true });
    await montar('?fita=/live/boa.ndjson');
    // tape still downloading: the source already exists (the HUD doesn't flash
    // the vitrine), but the badge is null — nothing declares what the screen is before there is something to declare
    expect(visto).not.toBeNull();
    expect(visto?.selo).toBeNull();
    await act(async () => {
      f.solta();
    });
    expect(visto?.selo?.estado).toBe('reprise'); // and the first state IS replay, never live
  });

  it('in Phase 0 the badge is always REPLAY — live is unreachable without a publisher', async () => {
    stubFetch({ ok: true, texto: FITA, lastModified: 'Thu, 28 Aug 2026 21:47:00 GMT' });
    await montar('?fita=/live/boa.ndjson');
    await act(async () => {});
    expect(visto?.selo?.estado).toBe('reprise');
    expect(visto?.selo?.gravadaEm?.getUTCDate()).toBe(28); // date comes from Last-Modified
  });

  it('without Last-Modified the badge stays honest: says REPLAY, just doesn’t say when', async () => {
    stubFetch({ ok: true, texto: FITA });
    await montar('?fita=/live/boa.ndjson');
    await act(async () => {});
    expect(visto?.selo?.estado).toBe('reprise');
    expect(visto?.selo?.gravadaEm).toBeUndefined();
  });
});

describe('driver: absolute `t` and batch catch-up', () => {
  it('the tab comes back from the background: ONE tick dispatches every due frame', async () => {
    stubFetch({ ok: true, texto: FITA });
    await montar('?fita=/live/boa.ndjson');
    await act(async () => {});
    expect(visto?.state.phase).toBe('intro'); // t=0

    // The browser clamps an inactive tab's timer to ~1/s: the clock moved 800ms
    // but the driver only woke up ONCE. A player chained on `setTimeout(dt)` would
    // still be on the 2nd frame; with absolute `t`, this single tick has to dispatch all three.
    avancaRelogio(800);
    await umTick();
    expect(visto?.state.phase).toBe('postgame'); // tape's last frame
  });

  it('advances frame by frame when the clock moves normally', async () => {
    stubFetch({ ok: true, texto: FITA });
    await montar('?fita=/live/boa.ndjson');
    await act(async () => {});
    avancaRelogio(250);
    await umTick();
    expect(visto?.state.phase).toBe('live');
    avancaRelogio(250);
    await umTick();
    expect(visto?.state.phase).toBe('goal_replay');
  });

  it('cuts and goes back to the start at the end of the tape, no error screen', async () => {
    stubFetch({ ok: true, texto: FITA });
    await montar('?fita=/live/boa.ndjson');
    await act(async () => {});
    avancaRelogio(800);
    await umTick();
    expect(visto?.state.phase).toBe('postgame');

    // past the last frame + the reading pause: the state RESETS (that's the cut)
    avancaRelogio(2_500);
    await umTick();
    expect(visto?.state.phase).toBe('idle'); // initialHudState
    expect(visto).not.toBeNull(); // and it keeps playing: no error screen

    // and the tape restarts from the first frame
    avancaRelogio(50);
    await umTick();
    expect(visto?.state.phase).toBe('intro');
  });
});

describe('?me= (no /api/me on Pages)', () => {
  it('resolves the Owner by NAME and pulls the primaryId from the roster itself (REAL tape)', async () => {
    stubFetch({ ok: true, texto: FITA_REAL_CURTA });
    await montar(`?fita=/live/session-1788034711122.ndjson&me=${OWNER_REAL}`);
    await act(async () => {});
    avancaRelogio(250);
    await umTick();
    expect(visto?.meName).toBe(OWNER_REAL);
    // the token comes from the live-publish gate, not from a fixture of mine
    expect(visto?.mePrimaryId).toBe('Steam|me|0');
  });

  it('without ?me= it does not make up an owner', async () => {
    stubFetch({ ok: true, texto: FITA });
    await montar('?fita=/live/boa.ndjson');
    await act(async () => {});
    expect(visto?.meName).toBeNull();
    expect(visto?.mePrimaryId).toBeNull();
  });
});
