// @vitest-environment jsdom
// web/src/portal/pages/match/Transmissao.test.tsx
// The broadcast's navigation must not throw when the match has no plays.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { MatchDetail } from '../../api';
import Transmissao from './Transmissao';

function detalhe(timeline: MatchDetail['timeline']): MatchDetail {
  return {
    id: 1, guid: null, startedAt: '2026-01-01T00:00:00Z', endedAt: null, map: null,
    team0Score: timeline.filter((e) => e.type === 'Goal').length, team1Score: 0,
    myTeam: null, result: null, endedReason: null,
    overtime: false, otSeconds: null, minutes: 5,
    possession: null, boostSpent: {},
    players: [
      { primaryId: 'p1', name: 'Alice', team: 0, isMe: false, score: 100, goals: 1, assists: 0, saves: 0, shots: 1, demos: 0, rating: 5, touches: 10 },
      { primaryId: 'p2', name: 'Bob', team: 1, isMe: false, score: 50, goals: 0, assists: 0, saves: 1, shots: 0, demos: 0, rating: 4, touches: 8 },
    ],
    timeline,
    styleBadges: [],
  };
}

const UM_LANCE: MatchDetail['timeline'] = [
  { type: 'Goal', playerName: 'Alice', gameTime: 100, metadata: {}, leverage: 1, lastTouchName: null },
];
const DOIS_LANCES: MatchDetail['timeline'] = [
  { type: 'Shot', playerName: 'Alice', gameTime: 150, metadata: {}, lastTouchName: null },
  { type: 'Goal', playerName: 'Alice', gameTime: 100, metadata: {}, leverage: 1, lastTouchName: null },
];

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function montar(d: MatchDetail) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root!.render(<Transmissao d={d} />); });
  return container;
}

afterEach(() => {
  if (root) act(() => root!.unmount());
  if (container) container.remove();
  root = null; container = null;
});

function botao(texto: string): HTMLButtonElement {
  const btn = [...container!.querySelectorAll('button')].find((b) => b.textContent === texto);
  if (!btn) throw new Error(`button "${texto}" not found`);
  return btn;
}

describe('Transmissao — match with no plays', () => {
  it('renders with no throw with an empty timeline', () => {
    expect(() => montar(detalhe([]))).not.toThrow();
  });

  it('disables Previous, Play, and Next (DOM structure)', () => {
    montar(detalhe([]));
    expect(botao('◀ Anterior').disabled).toBe(true);
    expect(botao('▶ Reproduzir').disabled).toBe(true);
    expect(botao('Próximo ▶').disabled).toBe(true);
    // Start doesn't navigate plays: it stays usable to reset the playhead.
    expect(botao('Início').disabled).toBe(false);
  });

  it('clicking Previous/Next doesn\'t throw and doesn\'t change state', () => {
    const c = montar(detalhe([]));
    expect(() => act(() => botao('◀ Anterior').click())).not.toThrow();
    expect(() => act(() => botao('Próximo ▶').click())).not.toThrow();
    expect(c.querySelector('.oa-vazio')).not.toBeNull();
  });

  it('keyboard shortcuts (arrow and space) don\'t throw or change state with an empty timeline', () => {
    montar(detalhe([]));
    expect(() => act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
    })).not.toThrow();
    // space must not start playback: the label stays "Reproduzir", not "Pausar"
    expect(botao('▶ Reproduzir').disabled).toBe(true);
  });
});

describe('Transmissao — a single play', () => {
  it('enables the controls and doesn\'t escape the bounds while navigating', () => {
    const c = montar(detalhe(UM_LANCE));
    expect(botao('◀ Anterior').disabled).toBe(false);
    expect(botao('Próximo ▶').disabled).toBe(false);

    // clicking "Next" repeatedly must stay stuck on the single play, with no throw.
    expect(() => act(() => {
      botao('Próximo ▶').click();
      botao('Próximo ▶').click();
      botao('Próximo ▶').click();
    })).not.toThrow();
    expect(c.querySelector('.oa-vazio')).toBeNull();

    // clicking "Previous" repeatedly must stay stuck on the same play (index 0), with no throw.
    expect(() => act(() => {
      botao('◀ Anterior').click();
      botao('◀ Anterior').click();
      botao('◀ Anterior').click();
    })).not.toThrow();
  });
});

describe('Transmissao — several plays', () => {
  it('the controls stay enabled and keyboard navigation works', () => {
    montar(detalhe(DOIS_LANCES));
    expect(botao('◀ Anterior').disabled).toBe(false);
    expect(botao('▶ Reproduzir').disabled).toBe(false);
    expect(botao('Próximo ▶').disabled).toBe(false);
    expect(() => act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    })).not.toThrow();
  });
});

// A rich fixture (goals, overtime, several play types) — locks down
// the Transmissao's DOM structure/classes so extracting useReplayController,
// layoutTimelineMarkers, and the Scorebug/TimelineTape/ReplayControls/
// GoalLadder/MatchSheet components doesn't change what's rendered.
// PENDING HUMAN VALIDATION: the final *visual* equivalence (pixels/CSS) still
// depends on a human eye; this test only guarantees the structure (tags/classes/counts).
function fixtureRica(): MatchDetail {
  const timeline: MatchDetail['timeline'] = [
    { type: 'Shot', playerName: 'Alice', gameTime: 280, metadata: {}, lastTouchName: null },
    { type: 'Save', playerName: 'Bob', gameTime: 260, metadata: {}, lastTouchName: null },
    { type: 'EpicSave', playerName: 'Carol', gameTime: 240, metadata: {}, lastTouchName: null },
    { type: 'Demolish', playerName: 'Dave', gameTime: 220, metadata: {}, lastTouchName: null },
    { type: 'CrossbarHit', playerName: 'Alice', gameTime: 200, metadata: {}, lastTouchName: null },
    { type: 'Assist', playerName: 'Carol', gameTime: 150, metadata: {}, lastTouchName: null },
    { type: 'Goal', playerName: 'Alice', gameTime: 150, metadata: {}, leverage: 1.2, lastTouchName: null },
    { type: 'Goal', playerName: 'Bob', gameTime: 100, metadata: {}, leverage: 0.8, lastTouchName: null },
    { type: 'Goal', playerName: 'Dave', gameTime: 10, metadata: { ot: true }, leverage: 1.5, lastTouchName: null },
  ];
  return {
    id: 1, guid: null, startedAt: '2026-01-01T00:00:00Z', endedAt: null, map: null,
    team0Score: 1, team1Score: 2,
    myTeam: 0, result: 'loss', endedReason: null,
    overtime: true, otSeconds: 30, minutes: 6,
    possession: null, boostSpent: {},
    players: [
      { primaryId: 'p1', name: 'Alice', team: 0, isMe: false, score: 300, goals: 1, assists: 0, saves: 0, shots: 2, demos: 0, rating: 6, touches: 40 },
      { primaryId: 'p2', name: 'Carol', team: 0, isMe: true, score: 250, goals: 0, assists: 1, saves: 1, shots: 0, demos: 0, rating: 5, touches: 35 },
      { primaryId: 'p3', name: 'Bob', team: 1, isMe: false, score: 400, goals: 1, assists: 0, saves: 1, shots: 0, demos: 0, rating: 7, touches: 50 },
      { primaryId: 'p4', name: 'Dave', team: 1, isMe: false, score: 350, goals: 1, assists: 0, saves: 0, shots: 0, demos: 1, rating: 6, touches: 45 },
    ],
    timeline,
    styleBadges: [],
  };
}

describe('Transmissao — rich fixture (DOM structure locks the refactor)', () => {
  it('renders the sections in the expected order with one element per play/goal/player', () => {
    const c = montar(fixtureRica());

    // order of the sections inside .mt-a: scorebug, tape, columns (on-air + ladder), sheet
    const secoes = [...c.querySelector('.mt-a')!.children].map((el) => el.className);
    expect(secoes).toEqual(['scorebug', 'fita-wrap', 'mt-cols', 'panel-2 ficha']);

    // scorebug: two teams
    expect(c.querySelectorAll('.scorebug .sb-team').length).toBe(2);
    expect(c.querySelector('.scorebug .sb-team.t0')).not.toBeNull();
    expect(c.querySelector('.scorebug .sb-team.t1')).not.toBeNull();
    expect(c.querySelector('.scorebug .who')!.textContent).toContain('★ Carol');

    // tape: 1 mark per play (Assist doesn't become its own play, it sticks to the goal) + an overtime band
    expect(c.querySelectorAll('svg.fita g.mk').length).toBe(8);
    expect(c.querySelector('svg.fita')!.textContent).toContain('PRORROGAÇÃO');
    expect(c.querySelector('.fita-wrap .eyebrow:nth-of-type(2)')!.textContent).toBe('8 lances');

    // score ladder: 1 rung per goal, including the overtime one
    expect(c.querySelectorAll('.escada .degrau').length).toBe(3);
    expect(c.querySelector('.escada')!.textContent).toContain('OT');

    // match sheet: 1 row per player, with the "me" one highlighted
    expect(c.querySelectorAll('.ficha tbody tr').length).toBe(4);
    expect(c.querySelectorAll('.ficha tr.me').length).toBe(1);
  });
});
