// server/test/recorder-golden.test.ts
// GOLDEN for the recorder: a whole match WITHOUT reconnection, with everything the HUD
// receives (status/phase/live/goal/feed/match-ended) serialized into a snapshot. Acts as
// a behavior lock for changes to the match lifecycle (QUAL-016): what's frozen here is
// the normal flow — new match, goals, replay echo, session summary and the emitted live.
// Fixed clock (fake timers) because wallClock/rating/pressure read Date.now(); the
// recorder's `now()` follows the same clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/db.js';
import { Recorder } from '../src/recorder.js';

const T0 = Date.parse('2026-08-10T20:00:00.000Z');
const GUID = 'G-GOLD';

const PLAYERS = [
  { Name: 'Vantage', PrimaryId: 'Steam|1|0', TeamNum: 0, Score: 240, Goals: 2, Saves: 1, Shots: 3, Touches: 12, Boost: 47 },
  { Name: 'rival', PrimaryId: 'PS4|2|0', TeamNum: 1, Score: 180, Goals: 1, Saves: 0, Shots: 2, Touches: 9, Boost: 22 },
];

const state = (t0: number, t1: number, time: number) => ({
  MatchGuid: GUID,
  Playlist: 'Ranked Doubles',
  Players: PLAYERS,
  Game: {
    Arena: 'EuroStadium_Night_P',
    TimeSeconds: time,
    bOvertime: false,
    Ball: { Speed: 3200, TeamNum: 0 },
    Teams: [
      { TeamNum: 0, Name: 'BLUE', Score: t0, ColorPrimary: '1f6fdd' },
      { TeamNum: 1, Name: 'ORANGE', Score: t1, ColorPrimary: 'dd6f1f' },
    ],
  },
});

const ballHit = (name: string, team: number, x: number, y: number, z: number) => ({
  event: 'BallHit',
  data: { Players: [{ Name: name, TeamNum: team }], Ball: { Location: { X: x, Y: y, Z: z } } },
});

describe('Recorder — golden of a match with no reconnection', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('emits the same message sequence from the start to the end of the match', () => {
    vi.setSystemTime(T0);
    const db = openDb(':memory:');
    db.prepare(
      "INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('Steam|1|0', 'Vantage', 1, '2026-08-01', '2026-08-01')",
    ).run();
    const rec = new Recorder(db);
    const out: Record<string, unknown>[] = [];
    for (const ev of ['status', 'phase', 'live', 'goal', 'feed', 'reencontro', 'match-ended', 'session-ended']) {
      rec.on(ev, (m: Record<string, unknown> | undefined) => out.push({ ev, ...(m ?? {}) }));
    }

    rec.sessionStarted('raw-golden.json');
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    rec.handle({ event: 'MatchInitialized', data: { MatchGuid: GUID } });
    rec.handle({ event: 'UpdateState', data: state(0, 0, 300) });
    rec.handle({ event: 'RoundStarted', data: {} });

    // goal 1 (mine): the author's touch becomes the shot origin, replay echo stamps the impact
    vi.setSystemTime(T0 + 60_000);
    rec.handle(ballHit('Vantage', 0, 100, 3000, 200));
    rec.handle({
      event: 'GoalScored',
      data: {
        MatchGuid: GUID,
        GoalSpeed: 87.5,
        ImpactLocation: { X: 0, Y: 0, Z: 0 }, // zeroed on the real goal
        Scorer: { Name: 'Vantage', TeamNum: 0 },
        BallLastTouch: { Player: { Name: 'Vantage', TeamNum: 0 } },
      },
    });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: GUID, GoalSpeed: 0, ImpactLocation: { X: 417.06, Y: 5226.25, Z: 97.85 }, Scorer: { Name: '' } },
    });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({ event: 'UpdateState', data: state(1, 0, 240) });

    // goal 2 (rival's, no echo: replay skipped)
    vi.setSystemTime(T0 + 120_000);
    rec.handle(ballHit('rival', 1, -800, -2500, 120));
    rec.handle({
      event: 'GoalScored',
      data: {
        MatchGuid: GUID,
        GoalSpeed: 61.25,
        Scorer: { Name: 'rival', TeamNum: 1 },
        BallLastTouch: { Player: { Name: 'rival', TeamNum: 1 } },
      },
    });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'Save', MainTarget: { Name: 'Vantage', TeamNum: 0 } } });
    rec.handle({ event: 'UpdateState', data: state(1, 1, 180) });

    // goal 3 (mine, decides the match)
    vi.setSystemTime(T0 + 180_000);
    rec.handle(ballHit('Vantage', 0, -300, 1200, 95));
    rec.handle({
      event: 'GoalScored',
      data: {
        MatchGuid: GUID,
        GoalSpeed: 104.2,
        Scorer: { Name: 'Vantage', TeamNum: 0 },
        BallLastTouch: { Player: { Name: 'Vantage', TeamNum: 0 } },
      },
    });
    rec.handle({ event: 'UpdateState', data: state(2, 1, 60) });

    vi.setSystemTime(T0 + 300_000);
    rec.handle({ event: 'MatchEnded', data: { MatchGuid: GUID } });
    rec.handle({ event: 'MatchDestroyed', data: {} });
    rec.sessionEnded();

    expect(out).toMatchSnapshot();
  });
});
