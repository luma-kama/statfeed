// web/src/portal/pages/match/shared.test.ts
// A1: CENTER/CLEAR get tier-2 identity — covers what changed in
// shared.tsx (EV_KEY via labelDe, NAO_NARRADOS, contagemPorTipo). montarLances
// itself didn't change (just the dictionary), so it doesn't repeat the cases already
// covered by Cronica.test.tsx/dossieModel.test.ts.
import { describe, expect, it } from 'vitest';
import { contagemPorTipo, labelDe, montarLances, NAO_NARRADOS, type Lance } from './shared';
import type { MatchDetail } from '../../api';

function detalhe(timeline: MatchDetail['timeline']): MatchDetail {
  return {
    id: 1, guid: null, startedAt: '2026-01-01T00:00:00Z', endedAt: null, map: null,
    team0Score: 0, team1Score: 0, myTeam: 0, result: null, endedReason: null,
    overtime: false, otSeconds: null, minutes: 5, possession: null, boostSpent: {},
    players: [
      { primaryId: 'p1', name: 'Alice', team: 0, isMe: true, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, rating: 5, touches: 0 },
      { primaryId: 'p2', name: 'Bob', team: 1, isMe: false, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, rating: 5, touches: 0 },
    ],
    timeline, styleBadges: [],
  };
}

describe('labelDe — CENTER/CLEAR verbatim (confirmed against the game)', () => {
  it('a raw label, identical in both languages — game jargon, not prose', () => {
    expect(labelDe('pt-BR', 'CenterBall')).toBe('CENTER BALL');
    expect(labelDe('en', 'CenterBall')).toBe('CENTER BALL');
    expect(labelDe('pt-BR', 'ClearBall')).toBe('CLEAR BALL');
    expect(labelDe('en', 'ClearBall')).toBe('CLEAR BALL');
  });

  it('no fallback to the raw type — the original finding was exactly "centerball"/"clearball" leaking through', () => {
    expect(labelDe('pt-BR', 'CenterBall')).not.toBe('CenterBall');
    expect(labelDe('en', 'ClearBall')).not.toBe('ClearBall');
  });
});

describe('montarLances — CENTER/CLEAR pass through the timeline as normal plays', () => {
  it('aren\'t shadow: they show up in the array (feed suppression is the recorder\'s job, outside the portal)', () => {
    const lances = montarLances(detalhe([
      { type: 'CenterBall', playerName: 'Alice', gameTime: 200, metadata: {}, lastTouchName: null },
      { type: 'ClearBall', playerName: 'Bob', gameTime: 150, metadata: {}, lastTouchName: null },
    ]));
    expect(lances.map((l) => l.type)).toEqual(['CenterBall', 'ClearBall']);
  });
});

describe('NAO_NARRADOS', () => {
  it('CENTER/CLEAR are in; normally narrated types (Goal/Save/...) are out', () => {
    expect(NAO_NARRADOS.has('CenterBall')).toBe(true);
    expect(NAO_NARRADOS.has('ClearBall')).toBe(true);
    expect(NAO_NARRADOS.has('Goal')).toBe(false);
    expect(NAO_NARRADOS.has('CrossbarHit')).toBe(false);
  });
});

describe('contagemPorTipo', () => {
  const lances: Lance[] = [
    { type: 'CenterBall', playerName: 'Alice', gameTime: 200, metadata: {}, lastTouchName: null, elapsed: 100, team: 0, s0: 0, s1: 0, seals: [], assist: null },
    { type: 'CenterBall', playerName: 'Alice', gameTime: 100, metadata: {}, lastTouchName: null, elapsed: 200, team: 0, s0: 0, s1: 0, seals: [], assist: null },
    { type: 'ClearBall', playerName: 'Bob', gameTime: 150, metadata: {}, lastTouchName: null, elapsed: 150, team: 1, s0: 0, s1: 0, seals: [], assist: null },
    { type: 'Goal', playerName: 'Alice', gameTime: 50, metadata: {}, lastTouchName: null, elapsed: 250, team: 0, s0: 1, s1: 0, seals: [], assist: null },
  ];

  it('counts per player, only the requested type', () => {
    const centers = contagemPorTipo(lances, 'CenterBall');
    expect(centers.get('Alice')).toBe(2);
    expect(centers.has('Bob')).toBe(false);
    const clears = contagemPorTipo(lances, 'ClearBall');
    expect(clears.get('Bob')).toBe(1);
    expect(clears.has('Alice')).toBe(false);
  });

  it('a player with no event of that type: absent from the Map (the caller uses ?? 0)', () => {
    expect(contagemPorTipo(lances, 'CenterBall').get('Nobody')).toBeUndefined();
  });
});
