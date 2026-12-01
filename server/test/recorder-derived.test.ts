import { describe, expect, it } from 'vitest';
import { makeRecorder } from './helpers.js';

// A loose type for the live payload so tests can read the new fields.
type Live = {
  possession: [number, number];
  ballSpeed: number | null;
  teams: { num: number; name?: string; colorPrimary?: string }[];
  arena: string | null;
  session: { wins: number; losses: number; streak: number };
  players: {
    name?: string;
    touches: number;
    carTouches: number;
    demos: number;
    bBoosting: boolean;
    bDemolished: boolean;
    attacker: string | null;
    boostSpent: number;
    eventCounts: Record<string, number>;
  }[];
};

function capture(rec: { on: (e: string, f: (x: Live) => void) => void }) {
  const lives: Live[] = [];
  rec.on('live', (l) => lives.push(l));
  return lives;
}

describe('Recorder — broadcast derivations', () => {
  it('possession accumulates by team in-match, ignores 255 and freezes out of match', () => {
    const { rec } = makeRecorder();
    const lives = capture(rec);
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    const tick = (team: number) =>
      rec.handle({ event: 'UpdateState', data: { Game: { Ball: { TeamNum: team } }, Players: [] } });
    tick(0);
    tick(0);
    tick(1);
    tick(255); // untouched: ignored
    rec.handle({ event: 'GoalScored', data: { Scorer: { Name: 'X' }, GoalSpeed: 50 } }); // out of match
    tick(1); // frozen: doesn't count
    const p = lives.at(-1)!.possession;
    expect(p[0]).toBeCloseTo(2 / 3);
    expect(p[1]).toBeCloseTo(1 / 3);
  });

  it('boost spent only sums drops, and is 0 for whoever has no Boost key', () => {
    const { rec } = makeRecorder();
    const lives = capture(rec);
    rec.handle({ event: 'MatchCreated', data: {} });
    const tick = (boost: number) =>
      rec.handle({
        event: 'UpdateState',
        data: {
          Players: [
            { PrimaryId: 'me', Name: 'Me', TeamNum: 0, Boost: boost },
            { PrimaryId: 'opp', Name: 'Opp', TeamNum: 1 }, // no Boost
          ],
        },
      });
    tick(80);
    tick(50); // -30
    tick(70); // refill: ignored
    tick(40); // -30
    const players = lives.at(-1)!.players;
    expect(players.find((p) => p.name === 'Me')!.boostSpent).toBe(60);
    expect(players.find((p) => p.name === 'Opp')!.boostSpent).toBe(0);
  });

  it("eventCounts counts the player's statfeeds in the match (by name)", () => {
    const { rec } = makeRecorder();
    const lives = capture(rec);
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-EC' } });
    const upd = () =>
      rec.handle({ event: 'UpdateState', data: { Players: [{ PrimaryId: 'me', Name: 'Me', TeamNum: 0 }] } });
    upd();
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'Save', MainTarget: { Name: 'Me' } } });
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'Save', MainTarget: { Name: 'Me' } } });
    upd();
    expect(lives.at(-1)!.players[0].eventCounts.Save).toBe(2);
  });

  it('passes through per-player telemetry: touches, carTouches, flags and attacker', () => {
    const { rec } = makeRecorder();
    const lives = capture(rec);
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({
      event: 'UpdateState',
      data: {
        Players: [
          { PrimaryId: 'x', Name: 'X', TeamNum: 0, Touches: 9, CarTouches: 3, Demos: 1, bBoosting: true, bDemolished: true, Attacker: { Name: 'Y' } },
        ],
      },
    });
    const p = lives.at(-1)!.players[0];
    expect(p).toMatchObject({ touches: 9, carTouches: 3, demos: 1, bBoosting: true, bDemolished: true, attacker: 'Y' });
  });

  it("exposes the API's raw team colors and arena in live", () => {
    const { rec } = makeRecorder();
    const lives = capture(rec);
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({
      event: 'UpdateState',
      data: {
        Game: {
          Arena: 'EuroStadium_Night_P',
          Teams: [
            { Name: 'Blue', TeamNum: 0, Score: 0, ColorPrimary: '1873FF' },
            { Name: 'Orange', TeamNum: 1, Score: 0, ColorPrimary: 'C26418' },
          ],
        },
        Players: [],
      },
    });
    const l = lives.at(-1)!;
    expect(l.arena).toBe('EuroStadium_Night_P');
    expect(l.teams[0].colorPrimary).toBe('1873FF');
    expect(l.teams[1].colorPrimary).toBe('C26418');
  });

  it('MatchEnded persists the aggregates (possession + boost spent) into matches.aggregates', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({
      event: 'UpdateState',
      data: { Game: { Ball: { TeamNum: 0 } }, Players: [{ PrimaryId: 'me', Name: 'Me', TeamNum: 0, Boost: 80 }] },
    });
    rec.handle({
      event: 'UpdateState',
      data: { Game: { Ball: { TeamNum: 0 } }, Players: [{ PrimaryId: 'me', Name: 'Me', TeamNum: 0, Boost: 30 }] },
    });
    rec.handle({ event: 'MatchEnded', data: { WinnerTeamNum: 0 } });
    const row = db.prepare('SELECT aggregates FROM matches ORDER BY id DESC LIMIT 1').get() as { aggregates: string };
    const agg = JSON.parse(row.aggregates);
    expect(agg.possession[0]).toBeCloseTo(1);
    expect(agg.boostSpent.Me).toBe(50);
  });

  it('the display session counts W/L from matches within the inactivity window', () => {
    const { db, rec } = makeRecorder();
    const lives = capture(rec);
    // marks "me" in the database before the matches, so deriveResult works
    const playMatch = (guid: string, t0: number, t1: number) => {
      rec.handle({ event: 'MatchCreated', data: { MatchGuid: guid } });
      rec.handle({
        event: 'UpdateState',
        data: {
          MatchGuid: guid,
          Game: { Teams: [{ Score: t0 }, { Score: t1 }] },
          Players: [{ PrimaryId: 'me', Name: 'Me', TeamNum: 0 }],
        },
      });
      db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'me'").run();
      db.prepare('UPDATE matches SET team0_score = ?, team1_score = ? WHERE match_guid = ?').run(t0, t1, guid);
      rec.handle({ event: 'MatchEnded', data: { WinnerTeamNum: t0 > t1 ? 0 : 1 } });
    };
    playMatch('G1', 3, 1); // win
    playMatch('G2', 2, 0); // win
    // a third match in progress reflects the accumulated session
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G3' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G3', Players: [{ PrimaryId: 'me', Name: 'Me', TeamNum: 0 }] },
    });
    const s = lives.at(-1)!.session;
    expect(s.wins).toBe(2);
    expect(s.losses).toBe(0);
    expect(s.streak).toBe(2); // 2 wins in a row
  });
});
