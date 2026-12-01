// web/src/portal/pages/match/dossieModel.test.ts
// buildDossieModel extracted from the component — covers the score
// cases that move the lead steps (tie, comeback, overtime, no goals) and the
// absence of the "me" player in the sheet.
import { describe, expect, it } from 'vitest';
import type { MatchDetail } from '../../api';
import { buildDossieModel } from './dossieModel';

function detalhe(o: {
  timeline: MatchDetail['timeline'];
  players: MatchDetail['players'];
  team0Score: number;
  team1Score: number;
  myTeam: number | null;
  otSeconds?: number | null;
  overtime?: boolean;
}): MatchDetail {
  return {
    id: 1, guid: null, startedAt: '2026-01-01T00:00:00Z', endedAt: null, map: null,
    team0Score: o.team0Score, team1Score: o.team1Score,
    myTeam: o.myTeam, result: null, endedReason: null,
    overtime: o.overtime ?? false, otSeconds: o.otSeconds ?? null, minutes: 5,
    possession: null, boostSpent: {},
    players: o.players, timeline: o.timeline, styleBadges: [],
  };
}

const ALICE = { primaryId: 'p1', name: 'Alice', team: 0, isMe: true, score: 300, goals: 1, assists: 0, saves: 0, shots: 2, demos: 0, rating: 6, touches: 20 };
const BOB = { primaryId: 'p2', name: 'Bob', team: 1, isMe: false, score: 300, goals: 1, assists: 0, saves: 0, shots: 2, demos: 0, rating: 6, touches: 20 };

describe('buildDossieModel', () => {
  it('tie: the last step ends at zero lead', () => {
    const timeline: MatchDetail['timeline'] = [
      { type: 'Goal', playerName: 'Alice', gameTime: 200, metadata: {}, leverage: 1, lastTouchName: null },
      { type: 'Goal', playerName: 'Bob', gameTime: 100, metadata: {}, leverage: 1, lastTouchName: null },
    ];
    const d = detalhe({ timeline, players: [ALICE, BOB], team0Score: 1, team1Score: 1, myTeam: 0 });
    const m = buildDossieModel(d);

    expect([m.meu, m.dele]).toEqual([1, 1]);
    expect(m.totGols).toBe(2);
    const ultimo = m.degraus[m.degraus.length - 1];
    expect(ultimo).toEqual([200, m.total, 0]);
    expect(m.eu?.name).toBe('Alice');
    expect(m.melhor.name === 'Alice' || m.melhor.name === 'Bob').toBe(true); // rating tie: either one is fine
  });

  it('comeback: the steps record the deficit before ending ahead', () => {
    const timeline: MatchDetail['timeline'] = [
      { type: 'Goal', playerName: 'Bob', gameTime: 250, metadata: {}, leverage: 1, lastTouchName: null }, // elapsed 50, opponent takes the lead
      { type: 'Goal', playerName: 'Alice', gameTime: 150, metadata: {}, leverage: 1, lastTouchName: null }, // elapsed 150, ties
      { type: 'Goal', playerName: 'Alice', gameTime: 50, metadata: {}, leverage: 1, lastTouchName: null }, // elapsed 250, comeback
    ];
    const players = [{ ...ALICE, rating: 8 }, { ...BOB, rating: 4 }];
    const d = detalhe({ timeline, players, team0Score: 2, team1Score: 1, myTeam: 0 });
    const m = buildDossieModel(d);

    expect(m.atraso).toBe(1); // was down 1 goal
    expect(m.degraus.some(([, , v]) => v < 0)).toBe(true); // went through a deficit
    const ultimo = m.degraus[m.degraus.length - 1];
    expect(ultimo[2]).toBe(1); // ends ahead
    expect(m.melhor.name).toBe('Alice'); // higher rating
  });

  it('overtime: the total includes otSeconds and the last step covers the OT goal', () => {
    const timeline: MatchDetail['timeline'] = [
      { type: 'Goal', playerName: 'Alice', gameTime: 200, metadata: {}, leverage: 1, lastTouchName: null }, // elapsed 100
      { type: 'Goal', playerName: 'Bob', gameTime: 100, metadata: {}, leverage: 1, lastTouchName: null }, // elapsed 200
      { type: 'Goal', playerName: 'Alice', gameTime: 20, metadata: { ot: true }, leverage: 1.5, lastTouchName: null }, // elapsed 320
    ];
    const d = detalhe({
      timeline, players: [ALICE, BOB], team0Score: 2, team1Score: 1, myTeam: 0,
      otSeconds: 45, overtime: true,
    });
    const m = buildDossieModel(d);

    expect(m.total).toBe(345); // REG(300) + otSeconds(45)
    const golOt = m.gols.find((g) => g.metadata.ot);
    expect(golOt?.elapsed).toBe(320);
    const ultimo = m.degraus[m.degraus.length - 1];
    expect(ultimo).toEqual([320, 345, 1]);
    expect(m.melhor.name === 'Alice' || m.melhor.name === 'Bob').toBe(true);
  });

  it('no goals: a single flat step and no goal extremes', () => {
    const timeline: MatchDetail['timeline'] = [
      { type: 'Shot', playerName: 'Alice', gameTime: 200, metadata: {}, lastTouchName: null },
      { type: 'Save', playerName: 'Bob', gameTime: 100, metadata: {}, lastTouchName: null },
    ];
    const d = detalhe({ timeline, players: [ALICE, BOB], team0Score: 0, team1Score: 0, myTeam: 0 });
    const m = buildDossieModel(d);

    expect(m.totGols).toBe(0);
    expect(m.degraus).toEqual([[0, m.total, 0]]);
    expect(m.rapido).toBeUndefined();
    expect(m.longe).toBeUndefined();
    expect(m.melhor.name === 'Alice' || m.melhor.name === 'Bob').toBe(true);
  });

  it('missing player: no isMe in the sheet, but the best player is still set by rating', () => {
    const timeline: MatchDetail['timeline'] = [
      { type: 'Goal', playerName: 'Alice', gameTime: 200, metadata: {}, leverage: 1, lastTouchName: null },
    ];
    const players = [
      { ...ALICE, isMe: false, rating: 5 },
      { ...BOB, rating: 9 },
    ];
    const d = detalhe({ timeline, players, team0Score: 1, team1Score: 0, myTeam: null });
    const m = buildDossieModel(d);

    expect(m.eu).toBeUndefined();
    expect(m.melhor.name).toBe('Bob'); // higher rating, even while losing the match
  });
});
