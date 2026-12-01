// @vitest-environment jsdom
// web/src/portal/pages/match/Dossie.test.tsx
// Locks down the Dossie's DOM structure/classes (sections, counts) so
// extracting buildDossieModel and DossieKpis/MatchFlow/PlayerAnalysis/
// GoalBook/MatchAggregates doesn't change what's rendered.
// PENDING HUMAN VALIDATION: the final *visual* equivalence (pixels/CSS) still
// depends on a human eye; this test only guarantees the structure (tags/classes/counts).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { MatchDetail } from '../../api';
import Dossie, { type TouchesPorJogador } from './Dossie';

function fixtureRica(): MatchDetail {
  const timeline: MatchDetail['timeline'] = [
    { type: 'Shot', playerName: 'Alice', gameTime: 280, metadata: {}, lastTouchName: null },
    { type: 'Save', playerName: 'Bob', gameTime: 260, metadata: {}, lastTouchName: null },
    { type: 'EpicSave', playerName: 'Carol', gameTime: 240, metadata: {}, lastTouchName: null },
    { type: 'Demolish', playerName: 'Dave', gameTime: 220, metadata: {}, lastTouchName: null },
    { type: 'CrossbarHit', playerName: 'Alice', gameTime: 200, metadata: {}, lastTouchName: null },
    { type: 'Assist', playerName: 'Carol', gameTime: 150, metadata: {}, lastTouchName: null },
    { type: 'Goal', playerName: 'Alice', gameTime: 150, metadata: { goalSpeed: 120, shotDist: 30 }, leverage: 1.2, lastTouchName: null },
    { type: 'Goal', playerName: 'Bob', gameTime: 100, metadata: { goalSpeed: 80, shotDist: 50 }, leverage: 0.8, lastTouchName: null },
    { type: 'Goal', playerName: 'Dave', gameTime: 10, metadata: { ot: true, goalSpeed: 150, shotDist: 10 }, leverage: 1.5, lastTouchName: null },
  ];
  return {
    id: 1, guid: null, startedAt: '2026-01-01T00:00:00Z', endedAt: null, map: null,
    team0Score: 1, team1Score: 2,
    myTeam: 0, result: 'loss', endedReason: null,
    overtime: true, otSeconds: 30, minutes: 6,
    possession: [0.55, 0.45], boostSpent: { Alice: 40, Carol: 60 },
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

const TOUCHES_RICAS: TouchesPorJogador = [
  { primaryId: 'p1', name: 'Alice', isMe: false, team: 0, points: [{ x: 0, y: 0 }, { x: 10, y: 20 }] },
  { primaryId: 'p2', name: 'Carol', isMe: true, team: 0, points: [{ x: 5, y: 5 }] },
];

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function montar(d: MatchDetail, touches: TouchesPorJogador) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root!.render(<Dossie d={d} touches={touches} />); });
  return container;
}

afterEach(() => {
  if (root) act(() => root!.unmount());
  if (container) container.remove();
  root = null; container = null;
});

describe('Dossie — rich fixture (DOM structure locks the refactor)', () => {
  it('renders the sections in the expected order, with a touch map', () => {
    const c = montar(fixtureRica(), TOUCHES_RICAS);

    // order of the sections inside .mt-b: kpis, flow, per-player analysis, touches, goal book, aggregates
    const secoes = [...c.querySelector('.mt-b')!.children].map((el) => el.className);
    expect(secoes).toEqual(['v3-kpis', 'panel-2 fluxo', 'mt-cols', 'panel-2', 'panel-2', 'panel-2 agregados']);

    // kpis: score, my score, possession, goals, strongest goal, farthest goal — every fixture condition matches
    expect(c.querySelectorAll('.v3-kpis .v3-kpi').length).toBe(6);

    // flow: 1 mark per play (Assist doesn't become its own play, it sticks to the goal) + an overtime band
    expect(c.querySelectorAll('svg.fluxo-svg g.mk').length).toBe(8);
    expect(c.querySelector('svg.fluxo-svg')!.textContent).toContain('PRORROGAÇÃO');

    // per-player analysis: 2 panels (rating and conversion), 4 bars each (1 per player)
    const painéisAnalise = c.querySelectorAll('.mt-cols > .panel-2');
    expect(painéisAnalise.length).toBe(2);
    expect(painéisAnalise[0].querySelectorAll('.barra').length).toBe(4);
    expect(painéisAnalise[1].querySelectorAll('.barra').length).toBe(4);

    // touch map: 1 cell per player with touches
    expect(c.querySelectorAll('.touch-grid .touch-cell').length).toBe(2);

    // goal book: 1 row per goal, with the overtime goal flagged
    expect(c.querySelectorAll('.v3-table tbody tr').length).toBe(3);
    expect(c.querySelectorAll('.v3-table .flag.ot').length).toBe(1);

    // aggregates: possession + boost (only my team) + clock
    expect(c.querySelectorAll('.agg-grid > div').length).toBe(3);
    expect(c.querySelector('.poss')).not.toBeNull();
  });

  it('no touches: the touch-map section disappears and the rest still render', () => {
    const c = montar(fixtureRica(), []);
    const secoes = [...c.querySelector('.mt-b')!.children].map((el) => el.className);
    expect(secoes).toEqual(['v3-kpis', 'panel-2 fluxo', 'mt-cols', 'panel-2', 'panel-2 agregados']);
    expect(c.querySelector('.touch-grid')).toBeNull();
  });
});
