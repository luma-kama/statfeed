// server/test/goal-moment-parity.test.ts
// Parity (career goal-moment ticket, acceptance #2): for a REAL goal driven through the
// live recorder, the key careerGoalMoments() reconstructs from what's PERSISTED
// (t0/t1/ot on the Goal's metadata) must equal the key the live HUD chip would have
// shown from the recorder's 'feed' event (leverage/diffAntes/esteveAtras — computed
// live from `ctx`/`this.everBehind`, never persisted). Same function
// (shared/goal-moment.ts#momentoDoGol) on both ends; this test proves the SAME inputs
// come out of the two different paths (live feed vs. DB reconstruction).
import { describe, expect, it } from 'vitest';
import { momentoDoGol } from '../../shared/goal-moment.js';
import { careerGoalMoments } from '../src/stats.js';
import { makeRecorder } from './helpers.js';

const PLAYERS = [
  { Name: 'Vantage', PrimaryId: 'Steam|1|0', TeamNum: 0, Score: 0 },
  { Name: 'rival', PrimaryId: 'PS4|2|0', TeamNum: 1, Score: 0 },
];

function updateState(guid: string, time: number, t0: number, t1: number) {
  return {
    event: 'UpdateState',
    data: { MatchGuid: guid, Game: { TimeSeconds: time, Teams: [{ Score: t0 }, { Score: t1 }] }, Players: PLAYERS },
  };
}

function goalScored(scorer: 'Vantage' | 'rival', team: 0 | 1) {
  return { event: 'GoalScored', data: { MatchGuid: 'G1', Scorer: { Name: scorer, TeamNum: team } } };
}

describe('careerGoalMoments vs. the live feed — same key, same real recorder', () => {
  it('a comeback goal (behind → ties → takes the lead): live feed and DB reconstruction agree', () => {
    const { db, rec } = makeRecorder();
    const liveMoments: (string | null)[] = [];
    rec.on('feed', (f) => {
      const g = f as { eventType?: string; playerName?: string; gameTime?: number | null; overtime?: boolean; diffAntes?: number; esteveAtras?: boolean; leverage?: number };
      if (g.eventType === 'Goal' && g.playerName === 'Vantage') {
        liveMoments.push(
          momentoDoGol({ diffAntes: g.diffAntes, gameTime: g.gameTime ?? null, overtime: g.overtime, esteveAtras: g.esteveAtras, leverage: g.leverage })?.chave ?? null,
        );
      }
    });

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle(updateState('G1', 300, 0, 0));
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'Steam|1|0'").run(); // "Vantage" is me
    rec.handle({ event: 'RoundStarted', data: {} });

    rec.handle(goalScored('rival', 1)); // 0-1, I'm behind
    rec.handle(updateState('G1', 250, 0, 1));
    rec.handle({ event: 'RoundStarted', data: {} });

    rec.handle(goalScored('Vantage', 0)); // ties it, 1-1 (diffAntes -1 → momentoEmpatou)
    rec.handle(updateState('G1', 150, 1, 1));
    rec.handle({ event: 'RoundStarted', data: {} });

    rec.handle(goalScored('Vantage', 0)); // takes the lead, 2-1 (diffAntes 0, esteveAtras → momentoVirada)
    rec.handle(updateState('G1', 100, 2, 1));
    rec.handle({ event: 'MatchEnded', data: {} });
    // the simulated match runs in a few real milliseconds — countsAsMatch's MIN_MATCH_MINUTES
    // gate needs a real gap, so stretch started_at back 6 minutes (ISO, same shape the recorder writes).
    const { startedAt } = db.prepare('SELECT started_at AS startedAt FROM matches WHERE id = 1').get() as { startedAt: string };
    db.prepare('UPDATE matches SET started_at = ? WHERE id = 1').run(new Date(Date.parse(startedAt) - 6 * 60_000).toISOString());

    expect(liveMoments).toEqual(['momentoEmpatou', 'momentoVirada']); // what the HUD showed, live

    const fromDb = careerGoalMoments(db);
    expect(fromDb.byMoment).toEqual({ momentoEmpatou: 1, momentoVirada: 1 }); // same keys, reconstructed
    expect(fromDb.unclassifiable).toBe(0);
  });
});
