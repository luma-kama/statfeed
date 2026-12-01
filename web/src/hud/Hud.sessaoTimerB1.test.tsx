// @vitest-environment jsdom
// web/src/hud/Hud.sessaoTimerB1.test.tsx
// Live mm:ss session timer, at the top, next to the match number.
// The format is h:mm:ss (not h:mm), with two constraints: (a) fixed
// digit slots — the pill doesn't change width when crossing 1h; (b) 1Hz
// render confined to the clock segment.
//
// Harness via `preview` (VitrineOutput) — same design as
// Hud.postgameTempoFonte.test.tsx: injects `state`/`resumo` directly, no WS or
// fetch, which gives fine control over `session.since` without having to
// build a WS message script just for that.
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
  // no server: preview already disables socket/summary, but useSkin still fetches
  // (same comment/setup as Hud.postgameTempoFonte.test.tsx)
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve(null) })));
});

afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function mount(preview: VitrineOutput) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud preview={preview} />));
}

const SESSAO_ZERADA: SessionSummary = { wins: 0, losses: 0, streak: 0, goalDiff: 0, mvps: 0, avgRating: 0, form: [], since: null };

describe('live mm:ss session timer in the odometer', () => {
  it("since null (before the session's 1st match): no segment, no rule — odometer as today", async () => {
    await mount(fonte(SESSAO_ZERADA));

    expect(el.querySelector('.odo-time')).toBeNull();
    expect(el.querySelector('.odo-sep')).toBeNull();
  });

  it('since present: live h:mm:ss, fixed digit slots (hour dimmed), tick every second confined to the segment', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(AGORA);
    const since = new Date(AGORA - (12 * 60 + 5) * 1000).toISOString(); // 12min05s ago
    await mount(fonte({ ...SESSAO_ZERADA, since }));

    const digits = () => el.querySelector('.odo-time .odo-digits')?.textContent;
    expect(digits(), 'constant-width h:mm:ss format, hour dimmed (0h)').toBe('0:12:05');
    const dimmed = [...el.querySelectorAll('.odo-time .odo-digits b.zero')].map((b) => b.textContent);
    // Guard: the ":" glued to the dimmed hour
    // must dim WITH it — the mm:ss separator never dims (minutes/seconds always real)
    expect(dimmed, 'the hour AND its own separator dim, never the mm:ss separator').toEqual(['0', ':']);
    expect(el.querySelector('.odo-sep'), 'thin rule separating it from the match number').not.toBeNull();

    // 1 Hz CONFINED to the segment (ceiling b): the rest of the screen
    // (scorebar, for example) doesn't re-render when the session clock ticks.
    const placarAntes = el.querySelector('.scorebar')?.innerHTML;
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(digits(), 'ticked 1s — only the clock segment changes').toBe('0:12:06');
    expect(el.querySelector('.scorebar')?.innerHTML, 'the rest of the HUD should not re-render because of the timer').toBe(placarAntes);
  });

  it('first instant of the session (0:00:05): hour AND its separator dimmed', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(AGORA);
    const since = new Date(AGORA - 5000).toISOString(); // 5s ago
    await mount(fonte({ ...SESSAO_ZERADA, since }));

    expect(el.querySelector('.odo-time .odo-digits')?.textContent).toBe('0:00:05');
    const dimmed = [...el.querySelectorAll('.odo-time .odo-digits b.zero')].map((b) => b.textContent);
    expect(dimmed, 'the hour AND its own separator dim from the very first tick').toEqual(['0', ':']);
  });

  it("crosses 1h: the pill doesn't change width (same digit count), only the hour lights up", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(AGORA);
    const since = new Date(AGORA - (3600 + 4 * 60 + 22) * 1000).toISOString(); // 1:04:22 ago
    await mount(fonte({ ...SESSAO_ZERADA, since }));

    expect(el.querySelector('.odo-time .odo-digits')?.textContent).toBe('1:04:22');
    expect(el.querySelector('.odo-time .odo-digits b.zero'), 'a non-zero hour is not dimmed').toBeNull();
  });
});
