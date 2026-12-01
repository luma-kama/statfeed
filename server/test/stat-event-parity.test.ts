// server/test/stat-event-parity.test.ts
// A GOLDEN parity test (QUAL-002): the SAME fixture goes through BOTH paths —
// live capture (Recorder) and raw reconstruction (rebuildEvents) — and the
// resulting stat_events sequence is frozen in a snapshot. The event rules
// (replay, Goal dedupe, live/dead ball, shot origin, CrossbarHit, t0/t1, OT,
// lastTouchId, shotDist and height) live in two places today; this file is
// the lock that proves when the two implementations agree — and the
// explicit diff records where they still diverge.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { Recorder } from '../src/recorder.js';
import { rebuildEvents } from '../src/events-rebuild.js';

const GUID = 'G-QUAL002';

const PLAYERS = [
  { PrimaryId: 'Steam|1|0', Name: 'Vantage', TeamNum: 0, Score: 240, Goals: 1, Saves: 1, Shots: 3 },
  { PrimaryId: 'PS4|2|0', Name: 'rival', TeamNum: 1, Score: 180, Goals: 1, Assists: 1, Shots: 2 },
];

const state = (t0: number, t1: number, time: number, ot = false) => ({
  MatchGuid: GUID,
  Playlist: 'Ranked Doubles',
  Players: PLAYERS,
  Game: {
    Arena: 'EuroStadium_Night_P',
    TimeSeconds: time,
    bOvertime: ot,
    Ball: { Speed: 3200, TeamNum: 0 },
    Teams: [
      { TeamNum: 0, Name: 'BLUE', Score: t0 },
      { TeamNum: 1, Name: 'ORANGE', Score: t1 },
    ],
  },
});

const hit = (name: string, team: number, x: number, y: number, z: number) => ({
  event: 'BallHit',
  data: { Players: [{ Name: name, TeamNum: team }], Ball: { Location: { X: x, Y: y, Z: z } } },
});

/** A complete match: a goal with a deflection, replay echo, crossbar, pause, countdown and OT. */
const FIXTURE: { event: string; data: Record<string, unknown> }[] = [
  { event: 'MatchCreated', data: { MatchGuid: GUID } },
  { event: 'MatchInitialized', data: { MatchGuid: GUID } },
  { event: 'UpdateState', data: state(0, 0, 300) },
  { event: 'RoundStarted', data: {} },

  // Vantage's goal: rival's deflection comes AFTER the shot and can't steal the origin
  hit('Vantage', 0, 100, 3000, 200),
  hit('rival', 1, 0, 5000, 100),
  {
    event: 'GoalScored',
    data: {
      MatchGuid: GUID,
      GoalSpeed: 87.5,
      ImpactLocation: { X: 0, Y: 0, Z: 0 }, // zeroed out on the real goal
      Scorer: { Name: 'Vantage', TeamNum: 0 },
      BallLastTouch: { Player: { Name: 'rival', TeamNum: 1 } },
    },
  },
  // statfeed 'Goal' is a duplicate of GoalScored (authoritative) — disappears on both paths
  { event: 'StatfeedEvent', data: { MatchGuid: GUID, EventName: 'Goal', MainTarget: { Name: 'Vantage', TeamNum: 0 } } },
  // assist BEFORE the next UpdateState: the context score is still the pre-goal one
  { event: 'StatfeedEvent', data: { MatchGuid: GUID, EventName: 'Assist', MainTarget: { Name: 'rival', TeamNum: 1 } } },

  { event: 'GoalReplayStart', data: {} },
  hit('rival', 1, 999, -999, 999), // a touch from the recording: not live play, doesn't become an origin
  { event: 'StatfeedEvent', data: { MatchGuid: GUID, EventName: 'Shot', MainTarget: { Name: 'rival', TeamNum: 1 } } },
  {
    event: 'GoalScored', // ECO: Scorer vazio, speed 0, ImpactLocation REAL
    data: { MatchGuid: GUID, GoalSpeed: 0, ImpactLocation: { X: 417.06, Y: 5226.25, Z: 97.85 }, Scorer: { Name: '' } },
  },
  { event: 'GoalReplayEnd', data: {} },
  { event: 'RoundStarted', data: {} },
  { event: 'UpdateState', data: state(1, 0, 240) },

  {
    event: 'CrossbarHit',
    data: {
      MatchGuid: GUID,
      BallLocation: { X: 907.79, Y: -5024.37, Z: 536.49 },
      BallSpeed: 43.6,
      BallLastTouch: { Player: { Name: 'rival', TeamNum: 1 }, Speed: 37.49 },
    },
  },

  // dead ball: countdown and pause don't let the touch become a shot origin
  { event: 'CountdownBegin', data: {} },
  hit('Vantage', 0, -4000, -4000, 50),
  { event: 'RoundStarted', data: {} },
  { event: 'MatchPaused', data: {} },
  hit('rival', 1, 4000, 4000, 50),
  { event: 'MatchUnpaused', data: {} },

  // overtime: the clock counts up and the ot flag enters the metadata
  { event: 'UpdateState', data: state(1, 1, 0, true) },
  { event: 'RoundStarted', data: {} },
  hit('rival', 1, -200, -1500, 120),
  {
    event: 'GoalScored',
    data: {
      MatchGuid: GUID,
      GoalSpeed: 61.25,
      Scorer: { Name: 'rival', TeamNum: 1 },
      BallLastTouch: { Player: { Name: 'rival', TeamNum: 1 } },
    },
  },
  { event: 'GoalReplayStart', data: {} },
  {
    event: 'GoalScored',
    data: { MatchGuid: GUID, GoalSpeed: 0, ImpactLocation: { X: -120, Y: -5226.5, Z: 150 }, Scorer: { Name: '' } },
  },
  { event: 'GoalReplayEnd', data: {} },
  { event: 'MatchEnded', data: { MatchGuid: GUID } },
];

interface Row {
  type: string;
  player: string | null;
  gameTime: number | null;
  metadata: unknown;
}

function dump(db: Db): Row[] {
  return (
    db
      .prepare(
        `SELECT se.type AS type, p.name AS player, se.game_time AS gameTime, se.metadata AS metadata
         FROM stat_events se LEFT JOIN players p ON p.id = se.player_id ORDER BY se.id`,
      )
      .all() as { type: string; player: string | null; gameTime: number | null; metadata: string }[]
  ).map((r) => ({ ...r, metadata: JSON.parse(r.metadata) }));
}

/** Runs the fixture live and then rebuilds from the raw over the SAME database. */
function run(): { live: Row[]; rebuilt: Row[] } {
  const db = openDb(':memory:');
  const rec = new Recorder(db, () => '2026-08-10T20:00:00.000Z');
  rec.sessionStarted('session-1.raw.json');
  for (const m of FIXTURE) rec.handle(m);
  const live = dump(db);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-parity-'));
  fs.writeFileSync(
    path.join(dir, 'session-1.raw.json'),
    FIXTURE.map((m) => JSON.stringify({ Event: m.event, Data: JSON.stringify(m.data) })).join(''),
  );
  rebuildEvents(db, dir);
  return { live, rebuilt: dump(db) };
}

describe('rule parity between live capture and rebuild', () => {
  it('golden: the stat_events sequence of both paths', () => {
    const { live, rebuilt } = run();
    expect({ live, rebuilt }).toMatchSnapshot();
  });

  it('golden: where the two paths disagree today', () => {
    const { live, rebuilt } = run();
    const diff = live
      .map((l, i) => ({ i, live: l, rebuilt: rebuilt[i] }))
      .filter((d) => JSON.stringify(d.live) !== JSON.stringify(d.rebuilt));
    expect({ n: live.length, nRebuilt: rebuilt.length, diff }).toMatchSnapshot();
  });
});
