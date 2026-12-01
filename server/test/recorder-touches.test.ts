import { describe, expect, it } from 'vitest';
import { makeRecorder } from './helpers.js';

const PLAYERS = [
  { PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0, Score: 0 },
  { PrimaryId: 'epic:r3', Name: 'R3tro', TeamNum: 1, Score: 0 },
];

describe('Recorder — touch capture (heatmap)', () => {
  it('BallHit becomes a row in ball_touches with player, team and position', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-1', Players: PLAYERS } });
    rec.handle({
      event: 'BallHit',
      data: { MatchGuid: 'G-1', Players: [{ Name: 'Diego', TeamNum: 0 }], Ball: { Location: { X: 100, Y: -200, Z: 50 } } },
    });
    const me = db.prepare("SELECT id FROM players WHERE primary_id = 'steam:me'").get() as { id: number };
    const row = db.prepare('SELECT team, x, y, player_id FROM ball_touches').get();
    expect(row).toEqual({ team: 0, x: 100, y: -200, player_id: me.id });
  });

  it('a touch with no resolved name gets a null player_id but keeps the team', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({
      event: 'BallHit',
      data: { MatchGuid: 'G-1', Players: [{ Name: 'Desconhecido', TeamNum: 1 }], Ball: { Location: { X: 0, Y: 0 } } },
    });
    const row = db.prepare('SELECT team, player_id FROM ball_touches').get();
    expect(row).toEqual({ team: 1, player_id: null });
  });

  it('does not record a touch during goal replay (avoids double counting)', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({
      event: 'BallHit',
      data: { MatchGuid: 'G-1', Players: [{ Name: 'x', TeamNum: 0 }], Ball: { Location: { X: 1, Y: 2 } } },
    });
    expect(db.prepare('SELECT COUNT(*) AS n FROM ball_touches').get()).toEqual({ n: 0 });
  });
});
