// @vitest-environment jsdom
// web/src/hud/Hud.placarPrimeiraPartida.test.tsx
// SessionPanel's
// "primeira partida" branch used to gate on `session.since === null`, but
// server/src/recorder.ts's `beginMatch()` INSERTs the new match row and calls
// `computeSessionSummary()` BEFORE the first `live` tick ever goes out — so
// `since` is ALREADY the in-progress match's own `startedAt` on the very
// first tick of a brand-new session, never `null` in real play (see
// recorder.ts's `computeSessionSummary`, `since = slice[slice.length -
// 1].startedAt`). The old gate meant a REAL first match kept showing "0V·0D"
// instead of "Primeira partida" — only the vitrine's own EMPTY_SESSION
// fixture (an unreal shape) ever satisfied `since === null`. Fixed gate:
// `wins === 0 && losses === 0` (the same quantity the non-zero branch already
// keys "0 partidas" off of) — this file proves it against the REAL contract
// shape (non-null `since`), not just the fixture.
//
// Harness: same as Hud.sessaoA3.test.tsx (preview injects state directly, no
// WS/fetch).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import { buildVitrineState } from './vitrine/vitrine';
import { VITRINE_ME, VITRINE_RESUMO, VITRINE_TOUCHES } from './vitrine/fixtures';
import type { VitrineOutput } from './vitrine/useVitrine';
import type { HudState, SessionSummary } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AGORA = Date.UTC(2026, 8, 1, 22, 0, 0);
const ESTADO_LIVE = buildVitrineState('live', AGORA);

function fonte(session: SessionSummary): VitrineOutput {
  const state: HudState = { ...ESTADO_LIVE, session };
  return {
    scene: 'live',
    state,
    mePrimaryId: VITRINE_ME.primaryId,
    meName: VITRINE_ME.name,
    resumo: VITRINE_RESUMO,
    touches: VITRINE_TOUCHES,
    isExample: false,
  };
}

let root: Root;
let el: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve(null) })));
});

afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

async function mount(preview: VitrineOutput) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud preview={preview} />));
}

const ZERO_SESSAO: SessionSummary = { wins: 0, losses: 0, streak: 0, goalDiff: 0, mvps: 0, avgRating: 0, form: [], since: null };

describe('scoreboard: "primeira partida" gate uses the REAL server contract, not `since === null`', () => {
  // text content is language-dependent (the test harness's resolved locale
  // isn't pinned to pt-BR) — asserted by CLASS/structure, same idiom as
  // Hud.sessaoA3.test.tsx's own numeric-only assertions, never a hardcoded
  // translated string.
  it('REAL contract (recorder.ts): since is the in-progress match\'s own startedAt, NEVER null, on the session\'s 1st match — still shows the "primeira partida" branch', async () => {
    await mount(fonte({ ...ZERO_SESSAO, since: new Date(AGORA).toISOString() }));

    expect(el.querySelector('.placar-first-match')).not.toBeNull();
    // the normal V/D block must NOT also render
    expect(el.querySelector('.session-vd .w')).toBeNull();
    expect(el.querySelector('.session-extra')).toBeNull();
  });

  it('the OLD fixture shape (since: null) still works too — not a regression, just no longer the ONLY shape that works', async () => {
    await mount(fonte({ ...ZERO_SESSAO, since: null }));
    expect(el.querySelector('.placar-first-match')).not.toBeNull();
  });

  it('any decisive result at all (even 1 win, real `since`) goes back to the normal 0V/1D-style panel — "primeira partida" never lingers once there is real data', async () => {
    await mount(fonte({ wins: 1, losses: 0, streak: 1, goalDiff: 2, mvps: 0, avgRating: 7.1, form: ['V'], since: new Date(AGORA).toISOString() }));

    expect(el.querySelector('.placar-first-match')).toBeNull();
    expect(el.querySelector('.session-vd .w')?.textContent).toContain('1');
  });

  it('0 decisive matches but a REAL, non-null `since` from an earlier (undecided/aborted) match in the same session still reads as "primeira partida" — the panel has nothing else to show either way (V=0, D=0, avg=0)', async () => {
    const umDiaAntes = new Date(AGORA - 24 * 3600_000).toISOString();
    await mount(fonte({ ...ZERO_SESSAO, since: umDiaAntes }));
    expect(el.querySelector('.placar-first-match')).not.toBeNull();
  });
});
