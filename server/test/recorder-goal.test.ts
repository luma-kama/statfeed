// server/test/recorder-goal.test.ts
// The goal and its ECHO: the real GoalScored arrives with ImpactLocation zeroed out; the
// game re-fires GoalScored at the end of the replay (empty Scorer) with the point filled
// in. The echo enriches lastGoal — and NEVER becomes a second goal.
import { describe, expect, it } from 'vitest';
import { Recorder, type LastGoal } from '../src/recorder.js';
import { makeRecorder } from './helpers.js';

const PLAYERS = [
  { Name: 'Vantage', PrimaryId: 'Steam|1|0', TeamNum: 0, Score: 0 },
  { Name: 'rival', PrimaryId: 'PS4|2|0', TeamNum: 1, Score: 0 },
];

function playGoal() {
  const { db, rec } = makeRecorder();
  const goals: LastGoal[] = [];
  const histories: LastGoal[][] = [];
  rec.on('goal', (m: { goal: LastGoal; history: LastGoal[] }) => {
    goals.push(m.goal);
    histories.push([...m.history]);
  });
  rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
  rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
  rec.handle({ event: 'RoundStarted', data: {} });
  rec.handle({
    event: 'BallHit',
    data: { Players: [{ Name: 'Vantage', TeamNum: 0 }], Ball: { Location: { X: 100, Y: 3000, Z: 200 } } },
  });
  rec.handle({
    event: 'GoalScored',
    data: {
      MatchGuid: 'G1',
      GoalSpeed: 87.5,
      ImpactLocation: { X: 0, Y: 0, Z: 0 }, // real: zeroed out
      Scorer: { Name: 'Vantage', TeamNum: 0 },
      BallLastTouch: { Player: { Name: 'Vantage', TeamNum: 0 } },
    },
  });
  return { db, rec, goals, histories };
}

/** Seeds "me" + an old match with one of my goals (speed/distance PB). */
function seedMyHistory(db: ReturnType<typeof makeRecorder>['db'], metadata: string) {
  db.prepare(
    "INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('Steam|1|0', 'Vantage', 1, '2026-01-01', '2026-01-01')",
  ).run();
  db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, '2026-01-01', 'OLD')").run();
  db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Goal', 100, ?)").run(
    metadata,
  );
}

describe('Recorder — goal + replay echo', () => {
  it('a real goal emits lastGoal with the shot\'s origin and NO impact (zeroed = absent)', () => {
    const { goals } = playGoal();
    expect(goals).toHaveLength(1);
    expect(goals[0]).toMatchObject({
      playerName: 'Vantage',
      team: 0,
      speedKmh: 87.5,
      shotFrom: { x: 100, y: 3000, z: 200 },
      impact: null,
    });
  });

  it('a NON-zeroed impact on a real goal is also discarded (it\'s STALE from the previous goal)', () => {
    const { rec, goals } = playGoal();
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: {
        MatchGuid: 'G1',
        GoalSpeed: 60,
        // the plugin repeats the PREVIOUS goal's ImpactLocation here (raw from 2026-07-23)
        ImpactLocation: { X: -123, Y: -5255, Z: 178 },
        Scorer: { Name: 'rival', TeamNum: 1 },
      },
    });
    expect(goals.at(-1)!.playerName).toBe('rival');
    expect(goals.at(-1)!.impact).toBeNull();
  });

  it('an echo during the replay fills in the impact while preserving the scorer — and does not count as a goal', () => {
    const { db, rec, goals } = playGoal();
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: {
        MatchGuid: 'G1',
        GoalSpeed: 0,
        ImpactLocation: { X: 417.06, Y: 5226.25, Z: 97.85 },
        Scorer: { Name: '', TeamNum: 0 },
      },
    });
    expect(goals).toHaveLength(2);
    expect(goals[1].playerName).toBe('Vantage');
    expect(goals[1].impact).toEqual({ x: 417.06, y: 5226.25, z: 97.85 });
    const n = db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'Goal'").get() as { n: number };
    expect(n.n).toBe(1); // only the real goal became a stat_event
  });

  it('a touch DURING the replay does not become the shot origin (it\'s a recording, not live play)', () => {
    const { rec, goals } = playGoal();
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({
      event: 'BallHit',
      data: { Players: [{ Name: 'rival', TeamNum: 1 }], Ball: { Location: { X: 999, Y: -999, Z: 999 } } },
    });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 50, Scorer: { Name: 'rival', TeamNum: 1 } },
    });
    // the next goal does NOT inherit the replay's BallHit: shotFrom is the last REAL touch
    expect(goals.at(-1)!.shotFrom).toMatchObject({ x: 100, y: 3000, z: 200 });
  });

  it('shotFrom is the SCORER\'S OWN touch: someone else\'s deflection after the shot does not steal the origin', () => {
    const { rec, goals } = playGoal();
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    // rival shoots from far away; Vantage deflects it near the goal; the goal is RIVAL's
    rec.handle({
      event: 'BallHit',
      data: { Players: [{ Name: 'rival', TeamNum: 1 }], Ball: { Location: { X: 0, Y: -300, Z: 90 } } },
    });
    rec.handle({
      event: 'BallHit',
      data: { Players: [{ Name: 'Vantage', TeamNum: 0 }], Ball: { Location: { X: 40, Y: -4900, Z: 120 } } },
    });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 95, Scorer: { Name: 'rival', TeamNum: 1 } },
    });
    expect(goals.at(-1)!.shotFrom).toMatchObject({ x: 0, y: -300, z: 90 });
  });

  it('history tracks the match\'s goals and the echo stamps the last one', () => {
    const { rec, goals, histories } = playGoal();
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 0, ImpactLocation: { X: 417, Y: 5226, Z: 98 }, Scorer: { Name: '' } },
    });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({
      event: 'BallHit',
      data: { Players: [{ Name: 'Vantage', TeamNum: 0 }], Ball: { Location: { X: -200, Y: 4000, Z: 100 } } },
    });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 55, Scorer: { Name: 'Vantage', TeamNum: 0 } },
    });
    // 4 emissions: goal1, echo1, ... goal2 — the last one's history has BOTH goals,
    // with the first one already stamped (impact preserved in the array)
    const last = histories.at(-1)!;
    expect(last).toHaveLength(2);
    expect(last[0].impact).toEqual({ x: 417, y: 5226, z: 98 });
    expect(last[1].impact).toBeNull();
    expect(goals.at(-1)!.playerName).toBe('Vantage');
  });

  it('speed record: my goal above the historical PB turns on speedRecord', () => {
    const { db, rec } = makeRecorder();
    seedMyHistory(db, '{"goalSpeed":80}');
    const goals: LastGoal[] = [];
    rec.on('goal', (m: { goal: LastGoal }) => goals.push(m.goal));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 95, Scorer: { Name: 'Vantage', TeamNum: 0 } },
    });
    expect(goals.at(-1)!.speedRecord).toBe(true);
    // the PB advances in memory: a second, weaker goal is NOT a record
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 90, Scorer: { Name: 'Vantage', TeamNum: 0 } },
    });
    expect(goals.at(-1)!.speedRecord).toBe(false);
    // the rival's goal beats everything: the record is PERSONAL, doesn't turn on
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 200, Scorer: { Name: 'rival', TeamNum: 1 } },
    });
    expect(goals.at(-1)!.speedRecord).toBe(false);
  });

  it('the echo calculates the distance, records shotDist on the stat_event and turns on distRecord', () => {
    const { db, rec } = makeRecorder();
    seedMyHistory(db, '{"goalSpeed":80,"shotDist":20}');
    const goals: LastGoal[] = [];
    rec.on('goal', (m: { goal: LastGoal }) => goals.push(m.goal));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({
      event: 'BallHit',
      data: { Players: [{ Name: 'Vantage', TeamNum: 0 }], Ball: { Location: { X: 100, Y: 3000, Z: 200 } } },
    });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 60, Scorer: { Name: 'Vantage', TeamNum: 0 } },
    });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 0, ImpactLocation: { X: 417.06, Y: 5226.25, Z: 97.85 }, Scorer: { Name: '' } },
    });
    // hypot(317.06, 2226.25, -102.15) ≈ 2251 uu → 22.5 m > 20 m PB
    expect(goals.at(-1)!.distRecord).toBe(true);
    const dist = db
      .prepare(
        `SELECT CAST(json_extract(metadata, '$.shotDist') AS REAL) AS d
         FROM stat_events WHERE type = 'Goal' ORDER BY id DESC LIMIT 1`,
      )
      .get() as { d: number };
    expect(dist.d).toBeCloseTo(22.5, 1);
  });

  it('the echo also records the height of the shot\'s origin', () => {
    const { db, rec } = makeRecorder();
    seedMyHistory(db, '{"goalSpeed":80,"shotDist":20}');
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec.handle({ event: 'RoundStarted', data: {} });
    // BallHit at Z: 200 uu → shot origin at 2 m height
    rec.handle({
      event: 'BallHit',
      data: { Players: [{ Name: 'Vantage', TeamNum: 0 }], Ball: { Location: { X: 100, Y: 3000, Z: 200 } } },
    });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 60, Scorer: { Name: 'Vantage', TeamNum: 0 } },
    });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 0, ImpactLocation: { X: 417.06, Y: 5226.25, Z: 97.85 }, Scorer: { Name: '' } },
    });
    const row = db
      .prepare(
        `SELECT CAST(json_extract(metadata, '$.height') AS REAL) AS h
         FROM stat_events WHERE type = 'Goal' ORDER BY id DESC LIMIT 1`,
      )
      .get() as { h: number };
    expect(row.h).toBeCloseTo(2, 1);
  });

  it('the first distance of a lifetime is NOT a record (no PB to beat)', () => {
    const { db, rec } = makeRecorder();
    seedMyHistory(db, '{"goalSpeed":80}'); // history WITHOUT shotDist
    const goals: LastGoal[] = [];
    rec.on('goal', (m: { goal: LastGoal }) => goals.push(m.goal));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({
      event: 'BallHit',
      data: { Players: [{ Name: 'Vantage', TeamNum: 0 }], Ball: { Location: { X: 100, Y: 3000, Z: 200 } } },
    });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 60, Scorer: { Name: 'Vantage', TeamNum: 0 } },
    });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 0, ImpactLocation: { X: 417, Y: 5226, Z: 98 }, Scorer: { Name: '' } },
    });
    expect(goals.at(-1)!.distRecord).toBe(false);
  });
});

/**
 * QUAL-016: a resume on the same guid used to preserve the match in the database but
 * zero out the accumulators — the next `live` sent matchGoals: [] and the HUD lost the
 * goals (the countdown's crossbar/field, the dashboard's best goal). Resume != new match.
 */
describe('Recorder — reconnect mid-match', () => {
  const hit = (name: string, team: number, x: number, y: number, z: number) => ({
    event: 'BallHit',
    data: { Players: [{ Name: name, TeamNum: team }], Ball: { Location: { X: x, Y: y, Z: z } } },
  });

  /** Two goals (the 1st with an echo) in match G1; leaves the recorder inside the match. */
  function doisGols(rec: Recorder) {
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle(hit('Vantage', 0, 100, 3000, 200));
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 87.5, Scorer: { Name: 'Vantage', TeamNum: 0 } },
    });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 0, ImpactLocation: { X: 417, Y: 5226, Z: 98 }, Scorer: { Name: '' } },
    });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle(hit('rival', 1, -800, -2500, 120));
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 61, Scorer: { Name: 'rival', TeamNum: 1 } },
    });
  }

  /** The last `live`'s matchGoals — this is what the HUD's reducer copies over. */
  function ultimoLive(rec: Recorder, guid = 'G1'): LastGoal[] {
    let gols: LastGoal[] = [];
    const on = (l: { matchGoals: LastGoal[] }) => {
      gols = l.matchGoals;
    };
    rec.on('live', on);
    rec.handle({ event: 'UpdateState', data: { MatchGuid: guid, Players: PLAYERS } });
    rec.off('live', on);
    return gols;
  }

  it('a socket drop and reconnect on the same guid: both goals stay in live', () => {
    const { rec } = makeRecorder();
    doisGols(rec);
    rec.sessionEnded(); // socket dropped: the open match is closed, matchId goes back to null
    rec.sessionStarted('raw2.json');
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    const gols = ultimoLive(rec);
    expect(gols.map((g) => g.playerName)).toEqual(['Vantage', 'rival']);
    // live process: the geometry (only exists in memory) survives along with it
    expect(gols[0].impact).toEqual({ x: 417, y: 5226, z: 98 });
    expect(gols[0].shotFrom).toMatchObject({ x: 100, y: 3000, z: 200 });
  });

  /** The player's eventCounts in the last `live` — ticket 13. */
  function eventCountsDe(rec: Recorder, name: string, guid = 'G1'): Record<string, number> {
    let counts: Record<string, number> = {};
    const on = (l: { players: { name: string | null; eventCounts: Record<string, number> }[] }) => {
      const p = l.players.find((x) => x.name === name);
      if (p) counts = p.eventCounts;
    };
    rec.on('live', on);
    rec.handle({ event: 'UpdateState', data: { MatchGuid: guid, Players: PLAYERS } });
    rec.off('live', on);
    return counts;
  }

  it('ticket 13: a socket drop and reconnect on the same guid rehydrates eventCounts (does not stay undercounted)', () => {
    const { rec } = makeRecorder();
    doisGols(rec); // Vantage: KickoffWon+Goal; rival: KickoffWon+Goal (see doisGols above)
    rec.sessionEnded(); // socket dropped: the open match is closed, matchId goes back to null
    rec.sessionStarted('raw2.json');
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    expect(eventCountsDe(rec, 'Vantage')).toEqual({ KickoffWon: 1, Goal: 1 });
    expect(eventCountsDe(rec, 'rival')).toEqual({ KickoffWon: 1, Goal: 1 });
  });

  it('ticket 13: a new process mid-match rebuilds eventCounts from what\'s persisted', () => {
    const { db, rec } = makeRecorder();
    doisGols(rec);
    // server restarted: a fresh Recorder over the SAME database (same scenario as the goals test above)
    const rec2 = new Recorder(db);
    rec2.sessionStarted('raw2.json');
    rec2.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    expect(eventCountsDe(rec2, 'Vantage')).toEqual({ KickoffWon: 1, Goal: 1 });
    expect(eventCountsDe(rec2, 'rival')).toEqual({ KickoffWon: 1, Goal: 1 });
  });

  it('a new goal after the reconnect adds on, without duplicating the earlier ones', () => {
    const { rec } = makeRecorder();
    doisGols(rec);
    rec.sessionEnded();
    rec.sessionStarted('raw2.json');
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle(hit('Vantage', 0, -300, 1200, 95));
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 104, Scorer: { Name: 'Vantage', TeamNum: 0 } },
    });
    // and the replay echo stamps the last one — never becomes a fourth goal
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 0, ImpactLocation: { X: -120, Y: 5226, Z: 150 }, Scorer: { Name: '' } },
    });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    const gols = ultimoLive(rec);
    expect(gols.map((g) => g.playerName)).toEqual(['Vantage', 'rival', 'Vantage']);
    expect(gols.at(-1)!.impact).toEqual({ x: -120, y: 5226, z: 150 });
  });

  it('a new process mid-match rebuilds the goals from what\'s persisted', () => {
    const { db, rec } = makeRecorder();
    doisGols(rec);
    // server restarted: a fresh Recorder over the SAME database
    const rec2 = new Recorder(db);
    rec2.sessionStarted('raw2.json');
    rec2.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    const gols = ultimoLive(rec2);
    expect(gols.map((g) => g.playerName)).toEqual(['Vantage', 'rival']);
    expect(gols.map((g) => g.speedKmh)).toEqual([87.5, 61]);
    expect(gols.map((g) => g.team)).toEqual([0, 1]);
    // geometry isn't persisted: no ghost on the map, and the card doesn't repeat a badge
    expect(gols.every((g) => g.impact === null && g.shotFrom === null)).toBe(true);
    // the next goal adds on to the rebuilt history
    rec2.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec2.handle({ event: 'RoundStarted', data: {} });
    rec2.handle({
      event: 'GoalScored',
      data: { MatchGuid: 'G1', GoalSpeed: 70, Scorer: { Name: 'Vantage', TeamNum: 0 } },
    });
    expect(ultimoLive(rec2)).toHaveLength(3);
  });

  it('reopening ANOTHER match does not inherit the previous one\'s history', () => {
    const { db, rec } = makeRecorder();
    doisGols(rec);
    // G2 already exists in the database (a fragment of an earlier match, with no goals)
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, '2026-01-01', 'G2')").run();
    rec.handle({ event: 'MatchDestroyed', data: {} });
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G2' } });
    expect(ultimoLive(rec, 'G2')).toEqual([]);
  });

  it('the same guid AFTER MatchEnded is a re-run (simulator --loop): history starts over', () => {
    const { rec } = makeRecorder();
    doisGols(rec);
    rec.handle({ event: 'MatchEnded', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    expect(ultimoLive(rec)).toEqual([]);
  });
});

/**
 * `via[]`: REAL intermediate points between the shot's origin (shotFrom) and it
 * going in — touches from other players and crossbar hits, in the order they
 * happened. NEVER an invented "trajectory" (the Stats API doesn't give the ball's
 * continuous position) — only what a BallHit/CrossbarHit actually marked.
 */
describe("Recorder — a goal's via[] (real intermediate points)", () => {
  const hit = (name: string, team: number, x: number, y: number, z: number) => ({
    event: 'BallHit',
    data: { Players: [{ Name: name, TeamNum: team }], Ball: { Location: { X: x, Y: y, Z: z } } },
  });
  const crossbar = (x: number, y: number, z: number, name: string, team: number) => ({
    event: 'CrossbarHit',
    data: { BallLocation: { X: x, Y: y, Z: z }, BallSpeed: 40, BallLastTouch: { Player: { Name: name, TeamNum: team } } },
  });

  it("A touches it, B deflects it, A's goal → via = [B's point]", () => {
    const { rec, goals } = makeGoalsFeed();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle(hit('Vantage', 0, 100, 3000, 200)); // shotFrom
    rec.handle(hit('rival', 1, 150, 3200, 210)); // deflection AFTER the shot
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 90, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    // team = WHO deflected it (rival, 1) — the HUD paints the point with the right color
    expect(goals.at(-1)!.via).toEqual([{ x: 150, y: 3200, z: 210, team: 1 }]);
  });

  it('a direct goal with no intermediate touch → via = []', () => {
    const { rec, goals } = makeGoalsFeed();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle(hit('Vantage', 0, 100, 3000, 200));
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 90, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    expect(goals.at(-1)!.via).toEqual([]);
  });

  it("touches BEFORE the scorer's last touch do not enter via", () => {
    const { rec, goals } = makeGoalsFeed();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle(hit('rival', 1, 0, -300, 90)); // someone else's touch, well before — doesn't enter
    rec.handle(hit('Vantage', 0, 10, 10, 10)); // the scorer's 1st touch — NOT shotFrom (will be overwritten)
    rec.handle(hit('rival', 1, 20, 20, 20)); // between the scorer's two touches — doesn't enter
    rec.handle(hit('Vantage', 0, 100, 3000, 200)); // the scorer's last touch = the real shotFrom
    rec.handle(hit('rival', 1, 150, 3200, 210)); // AFTER shotFrom — this one does enter
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 90, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    expect(goals.at(-1)!.shotFrom).toMatchObject({ x: 100, y: 3000, z: 200 });
    expect(goals.at(-1)!.via).toEqual([{ x: 150, y: 3200, z: 210, team: 1 }]);
  });

  it("the buffer resets on a goal: a stale shotFrom (the scorer didn't touch it this play) does not inherit someone else's touch from the next cycle", () => {
    const { rec, goals } = makeGoalsFeed();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle(hit('Vantage', 0, 100, 3000, 200)); // goal 1's shotFrom
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 90, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    expect(goals.at(-1)!.via).toEqual([]);
    // next kickoff: Vantage does NOT touch it again this play — the goal reuses the
    // old shotFrom (an already-existing fallback), but rival's touch is from ANOTHER
    // cycle and can't show up as a "deflection" of that old shot.
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle(hit('rival', 1, -900, -900, 90));
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 40, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    expect(goals.at(-1)!.shotFrom).toMatchObject({ x: 100, y: 3000, z: 200 }); // stale fallback, as it already was
    expect(goals.at(-1)!.via).toEqual([]); // but WITHOUT inheriting rival's touch from the next cycle
  });

  it('CrossbarHit enters via: the crossbar between the touch and the goal shows up drawable', () => {
    const { rec, goals } = makeGoalsFeed();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: PLAYERS } });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle(hit('Vantage', 0, 100, 3000, 200)); // shotFrom
    rec.handle(crossbar(907.79, -5024.37, 536.49, 'Vantage', 0)); // hits the crossbar and bounces back into the goal
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 90, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    // a crossbar has no scorer: team null (the HUD keeps the shot's neutral color)
    expect(goals.at(-1)!.via).toEqual([{ x: 907.79, y: -5024.37, z: 536.49, team: null }]);
  });
});

function makeGoalsFeed() {
  const { db, rec } = makeRecorder();
  const goals: LastGoal[] = [];
  rec.on('goal', (m: { goal: LastGoal }) => goals.push(m.goal));
  return { db, rec, goals };
}

/**
 * Momentum chip (spec §3.2, §1.3): every Goal's `feed` gains leverage/diffAntes/esteveAtras.
 * The server sends DATA (number/boolean), never a label — the client is the one that names it.
 */
describe("Recorder — momentum chip: leverage/diffAntes/esteveAtras in the Goal's feed", () => {
  const state = (t0: number, t1: number, time: number, overtime = false) => ({
    MatchGuid: 'G1',
    Players: PLAYERS,
    Game: { TimeSeconds: time, bOvertime: overtime, Teams: [{ TeamNum: 0, Score: t0 }, { TeamNum: 1, Score: t1 }] },
  });

  function feedGoals(rec: Recorder): Record<string, unknown>[] {
    const items: Record<string, unknown>[] = [];
    rec.on('feed', (m: Record<string, unknown>) => {
      if (m.eventType === 'Goal') items.push(m);
    });
    return items;
  }

  it('an OT goal is always worth ×3.0 — 1.4 (tiebreaker, OT always starts tied) × 2.2 (overtime) = 3.08 → capped at 3.0', () => {
    const { rec } = makeRecorder();
    const feed = feedGoals(rec);
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: state(2, 2, 45, true) });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 90, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ leverage: 3, diffAntes: 0, esteveAtras: false });
  });

  it('match 668: 3x3 → 4x3 at 83s = 1.54 (tiebreaker 1.4 × clock 1.1)', () => {
    const { rec } = makeRecorder();
    const feed = feedGoals(rec);
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: state(3, 3, 83) });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 90, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    expect(feed[0]).toMatchObject({ leverage: 1.54, diffAntes: 0 });
  });

  it("match 668: 0x3 → 1x3 at 117s = 0.88 (reduzFundo 0.8 × clock 1.1; diffAntes from the scorer's side)", () => {
    const { rec } = makeRecorder();
    const feed = feedGoals(rec);
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: state(0, 3, 117) });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 90, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    // leverage is the engine's RAW number (0.8 × 1.1 stumbles on floating point) — the
    // client is the one that rounds to 1 decimal place, via fmtNota (spec §1.3)
    expect(feed[0].leverage as number).toBeCloseTo(0.88, 10);
    expect(feed[0]).toMatchObject({ diffAntes: -3 });
  });

  it("esteveAtras tracks each team and only becomes a COMEBACK GOAL (diffAntes 0 + esteveAtras) when it's true", () => {
    const { rec } = makeRecorder();
    const feed = feedGoals(rec);
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: state(0, 0, 300) });
    rec.handle({ event: 'RoundStarted', data: {} });
    // rival opens 0x1: Vantage (team 0) falls behind for the 1st time in the match
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 50, Scorer: { Name: 'rival', TeamNum: 1 } } });
    // Vantage ties it 1x1: diffAntes -1 — not "diff 0", so it's not a comeback case yet
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 50, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    // rival goes back ahead 1x2 from the tie (diffAntes 0), but rival was NEVER behind
    // in this match — it's a GO-AHEAD GOAL, not a COMEBACK GOAL
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 50, Scorer: { Name: 'rival', TeamNum: 1 } } });
    // Vantage ties it again 2x2: diffAntes -1, esteveAtras true (since the 0x1 earlier)
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 50, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    // Vantage takes the lead 3x2 from the tie: diffAntes 0 AND esteveAtras true → a real COMEBACK GOAL
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 50, Scorer: { Name: 'Vantage', TeamNum: 0 } } });

    expect(feed.map((f) => ({ player: f.playerName, diffAntes: f.diffAntes, esteveAtras: f.esteveAtras }))).toEqual([
      { player: 'rival', diffAntes: 0, esteveAtras: false },
      { player: 'Vantage', diffAntes: -1, esteveAtras: true },
      { player: 'rival', diffAntes: 0, esteveAtras: false },
      { player: 'Vantage', diffAntes: -1, esteveAtras: true },
      { player: 'Vantage', diffAntes: 0, esteveAtras: true },
    ]);
  });

  it('resume RECOMPUTES esteveAtras from stat_events — a reconnect does not forget the team was already behind', () => {
    const { rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: state(0, 0, 300) });
    rec.handle({ event: 'RoundStarted', data: {} });
    // rival opens 0x1: Vantage falls behind — and the connection drops BEFORE any following
    // UpdateState persists the new score in `matches` (that's the trap the recompute avoids)
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 50, Scorer: { Name: 'rival', TeamNum: 1 } } });
    rec.sessionEnded();

    rec.sessionStarted('raw2.json');
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } }); // same guid, not yet 'ended' → resume
    const feed = feedGoals(rec);
    rec.handle({ event: 'UpdateState', data: state(0, 1, 250) });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 50, Scorer: { Name: 'Vantage', TeamNum: 0 } } });
    expect(feed[0]).toMatchObject({ diffAntes: -1, esteveAtras: true });
  });
});
