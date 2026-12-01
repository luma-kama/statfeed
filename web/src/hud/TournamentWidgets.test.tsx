// @vitest-environment jsdom
// web/src/hud/TournamentWidgets.test.tsx
// Runtime guardrails for the Simulated Tournament:
// (a) the invariant — "tournament turned off →
//     every displayed number stays identical" — proven here as "with no real
//     run, the tournament widget/scene/banner draws NOTHING" (same pattern as
//     useHudSocket.test.tsx: mounts for real, looks at the DOM, doesn't just
//     trust reading the code);
// (b) "the HUD never summons it" — the advance scene only appears when the
//     `msg` PROP arrives ready (server signal); with no msg, zero DOM, zero timer;
// (c) the advance scene's declared cap (4-6s) — TOURNAMENT_SCENE_MS
//     within range, and the scene self-dismisses within that time.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TOURNAMENT_SCENE_MS, type TournamentAdvanceMsg, type TournamentView } from './tournament';
import {
  TournamentAdvanceScene,
  TournamentLowerThirdBody,
  TournamentResultWidget,
  TournamentRoundBanner,
  useTournament,
} from './TournamentWidgets';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mount(node: React.ReactElement) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  return act(async () => root.render(node));
}

const NENHUMA: TournamentView = {
  status: 'nenhuma', round: null, seriesScore: null, gamesPlayed: null, usedSecondChance: false,
  startedAt: null, closedAt: null, finalOpponent: null, lastEvent: 'none',
};

describe('TOURNAMENT_SCENE_MS — declared cap (champion 4-6s)', () => {
  it('is within the 4000-6000ms range', async () => {
    await mount(<></>); // keeps root/el defined for the file's common afterEach
    expect(TOURNAMENT_SCENE_MS).toBeGreaterThanOrEqual(4000);
    expect(TOURNAMENT_SCENE_MS).toBeLessThanOrEqual(6000);
  });
});

describe('useTournament — same showcase guardrail as useHudSocket', () => {
  it('disabled=true: zero fetch', async () => {
    const fetchSpy = vi.fn(() => Promise.resolve({ json: () => Promise.resolve(NENHUMA) }));
    vi.stubGlobal('fetch', fetchSpy);
    function Harness() { useTournament('idle', true); return null; }
    await mount(<Harness />);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('disabled=false: fetches /api/tournament', async () => {
    const fetchSpy = vi.fn(() => Promise.resolve({ json: () => Promise.resolve(NENHUMA) }));
    vi.stubGlobal('fetch', fetchSpy);
    function Harness() { useTournament('idle', false); return null; }
    await mount(<Harness />);
    expect(fetchSpy).toHaveBeenCalledWith('/api/tournament');
  });
});

describe('TournamentResultWidget — master rule: with no real run, identical DOM (nothing)', () => {
  it('view null → nothing in the DOM', async () => {
    await mount(<TournamentResultWidget view={null} />);
    expect(el.innerHTML).toBe('');
  });
  it("status 'nenhuma' → nothing in the DOM", async () => {
    await mount(<TournamentResultWidget view={NENHUMA} />);
    expect(el.innerHTML).toBe('');
  });
  it("status 'expirada' (dies silently) → nothing in the DOM", async () => {
    await mount(<TournamentResultWidget view={{ ...NENHUMA, status: 'expirada', round: 'R2' }} />);
    expect(el.innerHTML).toBe('');
  });

  it('active run (QF) draws the title path with the seal', async () => {
    const view: TournamentView = { ...NENHUMA, status: 'em_andamento', round: 'QF', seriesScore: { mine: 0, theirs: 0 } };
    await mount(<TournamentResultWidget view={view} />);
    expect(el.querySelector('.tournament-path')).not.toBeNull();
    expect(el.querySelector('.tournament-seal')?.textContent).toBe('Cenário simulado');
    expect(el.querySelectorAll('.tp-slot.current')).toHaveLength(1);
    expect(el.querySelectorAll('.tp-slot.hollow')).toHaveLength(2); // SF, F
  });

  it('closed run (champion) draws the closure record with a trophy', async () => {
    const view: TournamentView = { ...NENHUMA, status: 'campeao', gamesPlayed: 8, finalOpponent: ['Rival'] };
    await mount(<TournamentResultWidget view={view} />);
    expect(el.querySelector('.tr-closure.campeao')).not.toBeNull();
    expect(el.querySelector('.trophy-icon')).not.toBeNull();
    expect(el.querySelector('.tr-status')?.textContent).toBe('Campeão');
    expect(el.querySelector('.tr-games')?.textContent).toBe('8 jogos');
    expect(el.querySelector('.tr-opponent')?.textContent).toContain('Rival');
  });
});

describe('TournamentRoundBanner — intro banner', () => {
  it('view null → nothing', async () => {
    await mount(<TournamentRoundBanner view={null} />);
    expect(el.innerHTML).toBe('');
  });
  it('no active run → nothing', async () => {
    await mount(<TournamentRoundBanner view={NENHUMA} />);
    expect(el.innerHTML).toBe('');
  });
  it('single-game round (QF) does not show "game N"', async () => {
    const view: TournamentView = { ...NENHUMA, status: 'em_andamento', round: 'QF', seriesScore: { mine: 0, theirs: 0 } };
    await mount(<TournamentRoundBanner view={view} />);
    expect(el.textContent).toContain('Quartas de final');
    expect(el.textContent).not.toContain('Jogo');
  });
  it('MD3 round (SF) shows "Game N"', async () => {
    const view: TournamentView = { ...NENHUMA, status: 'em_andamento', round: 'SF', seriesScore: { mine: 1, theirs: 0 } };
    await mount(<TournamentRoundBanner view={view} />);
    expect(el.textContent).toContain('Semifinal');
    expect(el.textContent).toContain('Jogo 2');
  });
});

describe('TournamentLowerThirdBody — body of the idle lower-third (priority)', () => {
  it('round null → nothing (whoever decides IF it shows is the caller, BestsTicker)', async () => {
    await mount(<TournamentLowerThirdBody view={NENHUMA} />);
    expect(el.innerHTML).toBe('');
  });
  it('active run → shows round + series (MD3)', async () => {
    const view: TournamentView = { ...NENHUMA, status: 'em_andamento', round: 'F', seriesScore: { mine: 1, theirs: 1 } };
    await mount(<TournamentLowerThirdBody view={view} />);
    expect(el.textContent).toContain('Final');
    expect(el.textContent).toContain('1');
  });
});

describe('TournamentAdvanceScene — advance scene: ONLY appears with a real server signal (item b: HUD never summons it)', () => {
  it('msg null → zero DOM, zero timer scheduled', async () => {
    vi.useFakeTimers();
    await mount(<TournamentAdvanceScene msg={null} />);
    expect(el.innerHTML).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it("'advance' event → plain intensity", async () => {
    const msg: TournamentAdvanceMsg = { round: 'R2', seriesScore: { mine: 0, theirs: 0 }, status: 'em_andamento', event: 'advance' };
    await mount(<TournamentAdvanceScene msg={msg} />);
    expect(el.querySelector('.tournament-scene.faixa')).not.toBeNull();
    expect(el.querySelector('.ts-status')?.textContent).toBe('Avançou');
    expect(el.querySelector('.trophy-icon')).toBeNull(); // trophy only on champion
  });

  it("'eliminado' event → PLAIN intensity (--neutral, no red X)", async () => {
    const msg: TournamentAdvanceMsg = { round: 'QF', seriesScore: { mine: 0, theirs: 0 }, status: 'eliminado', event: 'eliminado' };
    await mount(<TournamentAdvanceScene msg={msg} />);
    expect(el.querySelector('.tournament-scene.eliminado')).not.toBeNull();
    expect(el.querySelector('.ts-status')?.textContent).toBe('Eliminado');
  });

  it("'campeao' event → golden take-over with trophy", async () => {
    const msg: TournamentAdvanceMsg = { round: 'F', seriesScore: { mine: 2, theirs: 0 }, status: 'campeao', event: 'campeao' };
    await mount(<TournamentAdvanceScene msg={msg} />);
    expect(el.querySelector('.tournament-scene.campeao')).not.toBeNull();
    expect(el.querySelector('.trophy-icon')).not.toBeNull();
    expect(el.querySelector('.ts-status')?.textContent).toBe('Campeão');
  });

  it('self-dismisses within the declared cap (TOURNAMENT_SCENE_MS)', async () => {
    vi.useFakeTimers();
    const msg: TournamentAdvanceMsg = { round: 'F', seriesScore: { mine: 2, theirs: 0 }, status: 'campeao', event: 'campeao' };
    await mount(<TournamentAdvanceScene msg={msg} />);
    expect(el.querySelector('.tournament-scene')).not.toBeNull();
    await act(async () => { vi.advanceTimersByTime(TOURNAMENT_SCENE_MS); });
    expect(el.querySelector('.tournament-scene')).toBeNull();
  });
});
