// @vitest-environment jsdom
// web/src/hud/Hud.postgameTempoFonte.test.tsx
// Without this test, NO test mounted Postgame with
// an injected source (the tape player, the vitrine), so the line that decides where `MatchTime` comes from
// passed `tsc` and the whole suite and would have broken silently at render.
//
// The line in question (Hud.tsx):
//   fonte && 'tempo' in fonte && fonte.tempo ? fonte.tempo : state.matchTime
//
// It's intentionally not symmetric with its neighbors (`resumo`, `touches`),
// and that's where the trap lives: "injected source" is NOT synonymous with
// "source that brings everything ready".
//  - the VITRINE injects a fixture MatchTime (fabricated data, stamped);
//  - the TAPE and the SOCKET load the REAL `match-ended`, so their time
//    arrives via `reduce()` into `state.matchTime` — the tape is an injected
//    source that does NOT have `tempo`.
// Copying the shape of the neighboring lines (`fonte ? fonte.tempo : ...`)
// would erase the block on tape playback. These tests are what keeps that
// from coming back.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import { buildVitrineState } from './vitrine/vitrine';
import { VITRINE_ME, VITRINE_RESUMO, VITRINE_TOUCHES } from './vitrine/fixtures';
import type { VitrineOutput } from './vitrine/useVitrine';
import type { MatchTime } from './matchTime';
import type { HudState } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** two DIFFERENT times: the difference is what proves which one the screen read. */
const TEMPO_DA_FONTE: MatchTime = { wallSeconds: 421, pausedSeconds: 107, otSeconds: null, possession: [0.54, 0.46] };
const TEMPO_DO_ESTADO: MatchTime = { wallSeconds: 489, pausedSeconds: 62, otSeconds: 68, possession: [0.6, 0.4] };

const ESTADO_POSTGAME = buildVitrineState('postgame', Date.UTC(2026, 7, 29, 21, 47));

/** Postgame `VitrineOutput`. `tempo` leaves the object when `comTempo` is false —
 *  it doesn't become `undefined`: the key disappears, which is FitaOutput's shape. */
function fonte(opts: { comTempo: boolean; matchTime: MatchTime | null }): VitrineOutput {
  const state: HudState = { ...ESTADO_POSTGAME, matchTime: opts.matchTime };
  const base = {
    scene: 'postgame' as const,
    state,
    mePrimaryId: VITRINE_ME.primaryId,
    meName: VITRINE_ME.name,
    resumo: VITRINE_RESUMO,
    touches: VITRINE_TOUCHES,
    isExample: true,
  };
  return opts.comTempo ? { ...base, tempo: TEMPO_DA_FONTE } : base;
}

let root: Root;
let el: HTMLDivElement;

beforeEach(() => {
  // no server: preview already disables socket/summary, but useSkin still fetches
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve(null) })),
  );
});

afterEach(() => {
  act(() => root?.unmount());
  el?.remove();
  vi.unstubAllGlobals();
});

async function montar(preview: VitrineOutput) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud preview={preview} />));
  await act(async () => {});
}

/** label → value for the time block's plates, in the screen's order. */
const placas = () =>
  [...document.querySelectorAll('.pgt-tile')].map((t) => [
    t.querySelector('.pgt-k')?.textContent,
    t.querySelector('.pgt-v')?.textContent,
  ]);

const valores = () => placas().map(([, v]) => v);

describe('Postgame: where MatchTime comes from', () => {
  it('VITRINE — the source brings `tempo` ready and it BEATS the state', async () => {
    // both are populated and different: if the screen reads the state's, the
    // numbers match TEMPO_DO_ESTADO and the test bites
    await montar(fonte({ comTempo: true, matchTime: TEMPO_DO_ESTADO }));
    expect(valores()).toEqual(['7:01', '1:47']); // 421s / 107s, the SOURCE's
    expect(valores()).not.toContain('8:09'); // 489s, the state's
    expect(document.querySelectorAll('.pgt-tile')).toHaveLength(2); // otSeconds null: the plate disappears
  });

  it('TAPE/SOCKET — source WITHOUT `tempo` falls back to `state.matchTime`, which came from reduce', async () => {
    await montar(fonte({ comTempo: false, matchTime: TEMPO_DO_ESTADO }));
    expect(valores()).toEqual(['8:09', '1:02', '1:08']); // 489s / 62s / 68s
    expect(document.querySelectorAll('.pgt-tile')).toHaveLength(3); // otSeconds 68: the plate appears
  });

  it('no time anywhere, the block does not render — and the map is still there', async () => {
    await montar(fonte({ comTempo: false, matchTime: null }));
    expect(document.querySelector('.pg-tempo')).toBeNull();
    expect(document.querySelector('.ph-canvas')).not.toBeNull(); // the map doesn't disappear with it
  });

  it('the drawn possession is the winning source\'s', async () => {
    await montar(fonte({ comTempo: true, matchTime: TEMPO_DO_ESTADO }));
    const pcts = [...document.querySelectorAll('.pgt-pcts b')].map((b) => b.textContent);
    expect(pcts).toEqual(['54%', '46%']); // from the SOURCE; the state would give 60/40
  });
});
