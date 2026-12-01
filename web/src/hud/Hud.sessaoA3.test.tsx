// @vitest-environment jsdom
// web/src/hud/Hud.sessaoA3.test.tsx
// A3 Chase — "CURRENT SESSION" panel on the live screen.
//
// Harness via `preview` (VitrineOutput) — same design as
// Hud.postgameTempoFonte.test.tsx: injects `state`/`resumo` directly, no WS or
// fetch. Chosen on purpose here because A3 needs to control TWO clocks for the
// SAME number at the same time — `state.session.streak` (WebSocket) and
// `resumo.streak` (REST) — and it's exactly that desync that proves the
// menu's ceiling: "current" is ALWAYS the WebSocket one, never the REST one.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import { buildVitrineState } from './vitrine/vitrine';
import { VITRINE_ME, VITRINE_RESUMO, VITRINE_TOUCHES } from './vitrine/fixtures';
import type { VitrineOutput, VitrineResumo } from './vitrine/useVitrine';
import type { HudState, SessionSummary } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AGORA = Date.UTC(2026, 8, 1, 22, 0, 0);
const ESTADO_LIVE = buildVitrineState('live', AGORA);

function fonte(session: SessionSummary, streak: VitrineResumo['streak']): VitrineOutput {
  const state: HudState = { ...ESTADO_LIVE, session };
  return {
    scene: 'live',
    state,
    mePrimaryId: VITRINE_ME.primaryId,
    meName: VITRINE_ME.name,
    resumo: { ...VITRINE_RESUMO, streak },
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
});

async function mount(preview: VitrineOutput) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud preview={preview} />));
}

describe('A3 Chase — "CURRENT SESSION" panel on the live screen', () => {
  it('chasing a goal: full-width StreakGoal with the WebSocket CURRENT value (never REST), average chip in W/L, balance/MVP in the footer', async () => {
    const session: SessionSummary = {
      wins: 5, losses: 2, streak: 3, goalDiff: 9, mvps: 2, avgRating: 6.8,
      form: ['V', 'V', 'V', 'D', 'V'], since: null,
    };
    // menu ceiling: REST says current=1 (stale, only changes on phase switch)
    // and best=6 — the bar HAS to show 3 (session.streak, WebSocket), not 1.
    await mount(fonte(session, { current: 1, best: 6, isRecord: false }));

    const chase = el.querySelector('.session-chase .streak-goal');
    expect(chase, 'StreakGoal did not render in the previously empty strip').not.toBeNull();
    expect(el.querySelector('.session-chase .sg-now')?.textContent, 'current value has to come from the WebSocket, not from REST').toBe('3');
    expect(el.querySelector('.session-chase .sg-best')?.textContent).toContain('6');

    const chip = el.querySelector('.session-grid .pcard-rating');
    expect(chip, 'average chip in the W/L block did not render').not.toBeNull();
    expect(chip!.querySelector('.pcard-rating-val')?.textContent).toBe('6.8');
    expect(el.querySelector('.session-grid .session-extra'), 'match count should not show with an active goal').toBeNull();

    const trend = el.querySelector('.session-foot .trend')?.textContent ?? '';
    expect(trend, 'goal difference should have moved down to the footer').toContain('+9');
    expect(trend, 'mvp should have moved down to the footer').toContain('2');
  });

  it('empty state (streak.best === 0): no bar, the average rises to the center at hero size — the panel never goes back to an empty strip', async () => {
    const session: SessionSummary = {
      wins: 1, losses: 1, streak: 1, goalDiff: 1, mvps: 0, avgRating: 6.2,
      form: ['D', 'V'], since: null,
    };
    await mount(fonte(session, { current: 0, best: 0, isRecord: false }));

    expect(el.querySelector('.session-chase .streak-goal'), 'with no record at all, StreakGoal has to return null').toBeNull();
    const hero = el.querySelector('.session-chase .pcard-rating.session-hero');
    expect(hero, 'average did not move up to the center at hero size').not.toBeNull();
    expect(hero!.querySelector('.pcard-rating-val')?.textContent).toBe('6.2');

    // with no goal, the V/D slot shows the match count — doesn't duplicate the
    // average (it's already the hero in the center)
    expect(el.querySelector('.session-grid .session-extra')?.textContent).toContain('2');
    expect(el.querySelector('.session-grid .pcard-rating'), 'average chip must not repeat in the W/L block when it is already the hero').toBeNull();
  });
});
