// server/test/events-rebuild.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.js';
import { rebuildEvents } from '../src/events-rebuild.js';
import { Recorder } from '../src/recorder.js';

function makeRaw(dir: string, msgs: object[]): void {
  fs.writeFileSync(
    path.join(dir, 'session-1.raw.json'),
    msgs.map((m) => JSON.stringify({ Event: (m as { Event: string }).Event, Data: JSON.stringify((m as { Data: object }).Data) })).join(''),
  );
}

describe('rebuildEvents', () => {
  it('rebuilds stat_events with context, replay dedupe and no statfeed Goal', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-'));
    // cataloged match with two players
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-07-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-07-01', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', ''), (2, 'epic:b', 'B', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0), (1, 2, 1)').run();
    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 100, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      // real goal
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', GoalTime: 42, Scorer: { Name: 'A', TeamNum: 0 }, BallLastTouch: { Player: { Name: 'A', TeamNum: 0 } } } },
      // duplicate statfeed Goal — should be ignored
      { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Goal', MainTarget: { Name: 'A', TeamNum: 0 } } },
      // replay duplicate (empty scorer) — should be ignored
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', GoalTime: 0, Scorer: { Name: '', TeamNum: 0 } } },
      // save with context
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 60, Teams: [{ Score: 1 }, { Score: 0 }] }, Players: [] } },
      { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Save', MainTarget: { Name: 'B', TeamNum: 1 } } },
    ]);
    const r = rebuildEvents(db, dir);
    expect(r.matches).toBe(1);
    const rows = db.prepare('SELECT type, player_id, game_time, metadata FROM stat_events ORDER BY id').all() as
      { type: string; player_id: number; game_time: number; metadata: string }[];
    expect(rows.map((x) => x.type)).toEqual(['Goal', 'Save']);
    expect(rows[0].player_id).toBe(1);
    expect(rows[0].game_time).toBe(100);
    expect(JSON.parse(rows[1].metadata)).toMatchObject({ t0: 1, t1: 0, ot: false });
  });

  it("the replay echo fills in shotDist on the Goal (origin = the SCORER's touch, not the deflection)", () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs3-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-07-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-07-01', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', ''), (2, 'epic:b', 'B', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0), (1, 2, 1)').run();
    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'RoundStarted', Data: { MatchGuid: 'G1' } },
      { Event: 'BallHit', Data: { MatchGuid: 'G1', Players: [{ Name: 'A' }], Ball: { Location: { X: 100, Y: 3000, Z: 200 } } } },
      // B's deflection AFTER A's shot: can't become the origin of A's goal
      { Event: 'BallHit', Data: { MatchGuid: 'G1', Players: [{ Name: 'B' }], Ball: { Location: { X: 0, Y: 5000, Z: 100 } } } },
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', GoalSpeed: 60, Scorer: { Name: 'A', TeamNum: 0 } } },
      { Event: 'GoalReplayStart', Data: {} },
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', GoalSpeed: 0, ImpactLocation: { X: 417.06, Y: 5226.25, Z: 97.85 }, Scorer: { Name: '' } } },
      { Event: 'GoalReplayEnd', Data: {} },
    ]);
    rebuildEvents(db, dir);
    const row = db.prepare("SELECT metadata FROM stat_events WHERE type = 'Goal'").get() as { metadata: string };
    // hypot(317.06, 2226.25, -102.15) ≈ 2251 uu → 22.5 m (from A's touch)
    expect(JSON.parse(row.metadata).shotDist).toBeCloseTo(22.5, 1);
    // height of the shot's origin (Z: 200 uu from A's touch) → 2 m
    expect(JSON.parse(row.metadata).height).toBeCloseTo(2, 1);
  });

  it('rebuilds CrossbarHit linked to the BallLastTouch author', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs4-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-07-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-07-01', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      {
        Event: 'CrossbarHit',
        Data: {
          MatchGuid: 'G1',
          BallLocation: { X: 907.79, Y: -5024.37, Z: 536.49 },
          BallSpeed: 43.6,
          ImpactForce: 1491.06,
          BallLastTouch: { Player: { Name: 'A', TeamNum: 0 }, Speed: 37.49 },
        },
      },
    ]);
    const r = rebuildEvents(db, dir);
    expect(r.events).toBe(1);
    const ev = db.prepare("SELECT player_id, metadata FROM stat_events WHERE type = 'CrossbarHit'").get() as
      { player_id: number; metadata: string };
    expect(ev.player_id).toBe(1);
    // negative Y + team 0's touch = DEFENSIVE crossbar (team 0 defends Y-)
    const meta = JSON.parse(ev.metadata);
    expect(meta).toMatchObject({ x: 907.79, y: -5024.37, z: 536.49, ballSpeed: 43.6, side: 'defensive' });
  });

  it('CrossbarHit: rebuild is idempotent on metadata (running it 2x = same result)', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs5-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-07-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-07-01', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 1)').run();
    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      {
        Event: 'CrossbarHit',
        Data: {
          MatchGuid: 'G1',
          BallLocation: { X: 0, Y: 5100, Z: 300 },
          BallSpeed: 91.4,
          BallLastTouch: { Player: { Name: 'A', TeamNum: 1 } },
        },
      },
    ]);
    rebuildEvents(db, dir);
    const first = db.prepare("SELECT metadata FROM stat_events WHERE type = 'CrossbarHit'").get() as { metadata: string };
    rebuildEvents(db, dir); // second pass — legacy rows with no metadata gain the same fields
    const rows = db.prepare("SELECT metadata FROM stat_events WHERE type = 'CrossbarHit'").all() as { metadata: string }[];
    expect(rows).toHaveLength(1); // DELETE + reinsert, doesn't duplicate
    expect(rows[0].metadata).toBe(first.metadata);
    expect(JSON.parse(rows[0].metadata)).toMatchObject({ side: 'defensive', ballSpeed: 91.4 }); // team 1 in their own goal (Y+)
  });

  it('a cataloged match whose raw produces NO commands at all still clears old stat_events (found in QA round 3, analogous to kickoffs.ts)', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs6-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-07-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-07-01', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    // junk from an earlier run (e.g. a type an older rule used to generate and a
    // newer rule no longer produces) — has to disappear even when this raw produces
    // NO 'record'/'touch'/score-delta-credit command at all for that match.
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Shot', 100, '{}')").run();
    makeRaw(dir, [{ Event: 'MatchCreated', Data: { MatchGuid: 'G1' } }]);

    const r = rebuildEvents(db, dir);
    expect(r.matches).toBe(1); // the match was found and reconciled...
    expect(r.events).toBe(0); // ...even while generating zero new events
    expect((db.prepare('SELECT COUNT(*) AS n FROM stat_events').get() as { n: number }).n).toBe(0); // and the junk disappears
  });

  it('is idempotent: running it twice does not duplicate', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs2-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-07-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-07-01', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Shot', MainTarget: { Name: 'A', TeamNum: 0 } } },
    ]);
    rebuildEvents(db, dir);
    rebuildEvents(db, dir);
    expect((db.prepare('SELECT COUNT(*) AS n FROM stat_events').get() as { n: number }).n).toBe(1);
  });
});

describe('rebuildEvents — matches spliced together in the same raw (found during SFS-2.1 QA)', () => {
  it("RoundStarted as the new match's 1st event does NOT reabsorb the previous match's score", () => {
    // the max() hole: without resetting `scores` on a guid change, match B's RoundStarted
    // (arriving before any of its UpdateState) computed max(A's scores, [0,0]), and B's
    // 1st goal recorded A's FINAL score as context
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-emenda-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-07-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-07-01', 'GA'), (2, 1, '2026-07-01', 'GB')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0), (2, 1, 0)').run();
    makeRaw(dir, [
      // match A: score runs up to 3-2
      { Event: 'MatchCreated', Data: { MatchGuid: 'GA' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'GA', Game: { TimeSeconds: 10, Teams: [{ Score: 3 }, { Score: 2 }] }, Players: [] } },
      // spliced-in match B: RoundStarted arrives BEFORE any of its UpdateState
      { Event: 'MatchCreated', Data: { MatchGuid: 'GB' } },
      { Event: 'RoundStarted', Data: { MatchGuid: 'GB' } },
      { Event: 'GoalScored', Data: { MatchGuid: 'GB', GoalSpeed: 60, Scorer: { Name: 'A', TeamNum: 0 }, BallLastTouch: { Player: { Name: 'A', TeamNum: 0 } } } },
    ]);
    rebuildEvents(db, dir);
    const row = db.prepare("SELECT metadata FROM stat_events WHERE match_id = 2 AND type = 'Goal'").get() as { metadata: string };
    expect(JSON.parse(row.metadata)).toMatchObject({ t0: 0, t1: 0 });
  });

  // The rebuild used to produce 8 Goals on match 588 against a 3-4 score. Live capture
  // zeroes out `matchGuid` in `endMatch` and `recordStatEvent` refuses everything after
  // that; the rebuild used to attribute by the "last guid seen", and swallowed BOTH
  // tails of the final whistle.
  it('nothing enters the match after the final whistle: not the podium (which still carries the guid) nor free play (which comes without one)', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-apito-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-08-28')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-08-28', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', ''), (2, 'epic:b', 'B', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0), (1, 2, 1)').run();
    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 100, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', GoalTime: 42, Scorer: { Name: 'A', TeamNum: 0 } } },
      { Event: 'MatchEnded', Data: { MatchGuid: 'G1' } },
      // tail 1 — podium: the message STILL carries the closed match's guid
      { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Save', MainTarget: { Name: 'B', TeamNum: 1 } } },
      // tail 2 — free play: the game sends an empty MatchGuid, and whoever was training scored
      { Event: 'MatchCreated', Data: { MatchGuid: '' } },
      { Event: 'GoalScored', Data: { MatchGuid: '', GoalTime: 2, Scorer: { Name: 'A', TeamNum: 0 } } },
    ]);

    rebuildEvents(db, dir);
    const tipos = (db.prepare('SELECT type FROM stat_events ORDER BY id').all() as { type: string }[]).map((r) => r.type);
    expect(tipos).toEqual(['Goal']); // without the fix: ['Goal', 'Save', 'Goal']
  });

  it('a raw that STARTS with the match already in progress (reconnect, no MatchCreated) still attributes correctly', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-recon-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-08-28')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-08-28', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    const escrever = (nome: string, msgs: object[]): void =>
      fs.writeFileSync(
        path.join(dir, nome),
        msgs
          .map((m) => JSON.stringify({ Event: (m as { Event: string }).Event, Data: JSON.stringify((m as { Data: object }).Data) }))
          .join(''),
      );
    // Found during the parity QA: this fixture used to have a `MatchCreated` here, and
    // that's why it didn't bite. The tracker lives OUTSIDE the file loop (on purpose: the
    // match spans the reconnect), so when file 2 arrived, `aberta` already held 'G1' from
    // file 1's MatchCreated — and the raw-already-in-progress clause was never exercised.
    // What protected it by accident were two old touches.test.ts fixtures that start
    // straight on a BallHit. Now the FIRST file already starts mid-game, which is the
    // real case: a collector that comes up with the match already rolling.
    escrever('session-1.raw.json', [
      { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Save', MainTarget: { Name: 'A', TeamNum: 0 } } },
    ]);
    // and the socket drops here: the new file ALSO starts mid-match, with no MatchCreated.
    // Live capture (same process, matchGuid intact) kept recording — the rebuild has to
    // keep up.
    escrever('session-2.raw.json', [
      { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Shot', MainTarget: { Name: 'A', TeamNum: 0 } } },
      { Event: 'MatchEnded', Data: { MatchGuid: 'G1' } },
    ]);

    rebuildEvents(db, dir);
    const tipos = (db.prepare('SELECT type FROM stat_events ORDER BY id').all() as { type: string }[]).map((r) => r.type);
    expect(tipos).toEqual(['Save', 'Shot']);
  });

  // Regression found in round 4b (m40: ClearBall 10 -> 20; m384: 9 -> 10), reproduced from
  // the real raw and reduced here. NOT from concurrent capture: it reproduces with the
  // OWNER file alone. The game emits `MatchDestroyed` + `MatchCreated` with the SAME guid
  // mid-match (a network blip — msgs 11430/11438 from session-1783268078626) and, during
  // the gap, the player disappears from Players[] and comes back with Score zeroed,
  // catching up the lag all at once (64 -> gone -> 0 -> +200, the case commented in
  // score-delta.ts's header, from this same match).
  // Before this fix, the gap's ticks used to get attributed and the engine SAW the
  // disappearance, so `justReset` absorbed the catch-up. With the gap outside the match,
  // the disappearance becomes invisible and the +200 decomposes into 10 phantom CLEARs.
  it('a mid-match blip (MatchDestroyed + MatchCreated with the SAME guid): the Score catch-up does not turn into a CLEAR', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-blip-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-07-05')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-07-05', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    const tick = (score: number | null, clock: number): object => ({
      Event: 'UpdateState',
      Data: {
        MatchGuid: 'G1',
        Game: { TimeSeconds: clock, Teams: [{ Score: 0 }, { Score: 0 }] },
        Players: score === null ? [] : [{ Name: 'A', PrimaryId: 'epic:a', TeamNum: 0, Score: score }],
      },
    });

    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      tick(64, 300), // baseline
      tick(64, 299),
      { Event: 'MatchDestroyed', Data: { MatchGuid: 'G1' } }, // the blip begins
      tick(null, 298), // during the gap the player disappears — and this belongs to NOBODY
      tick(null, 297),
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } }, // the SAME match comes back
      tick(0, 296), // the game gives back the Score zeroed out...
      tick(200, 295), // ...and catches up the lag all at once
      tick(200, 294),
      { Event: 'MatchEnded', Data: { MatchGuid: 'G1' } }, // the end-of-match drain releases whatever's left over
    ]);

    rebuildEvents(db, dir);
    const clears = db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'ClearBall'").get() as { n: number };
    expect(clears.n).toBe(0); // without the fix: 10 (200 / 20)
  });

  // Found during the parity QA (an adversarial-review finding, confirmed by reading the
  // code — the fixture for the full echo is this one here). `interpret` runs for EVERY
  // message: the tracker decides WHO it belongs to, not whether it gets interpreted. So a
  // FREE PLAY replay echo used to reach `update-goal-metadata`, which didn't check
  // `matchId`, and overwrote the distance of the last recorded goal.
  // The final-whistle fix above made the target worse before fixing it: BEFORE, the free
  // play goal also used to get recorded and `lastGoalRow` pointed at it (the echo
  // corrupted a goal that shouldn't even exist). AFTER, the free play goal is refused and
  // `lastGoalRow` stays on the REAL match's goal.
  it('a free play replay echo does not stamp the match goal\'s distance', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-eco-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-08-30')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-08-30', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    const hit = (y: number, guid: string | null): object => ({
      Event: 'BallHit',
      Data: { ...(guid ? { MatchGuid: guid } : {}), Players: [{ Name: 'A', TeamNum: 0 }], Ball: { Location: { X: 0, Y: y, Z: 100 } } },
    });

    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 100, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'RoundStarted', Data: { MatchGuid: 'G1' } },
      hit(-3000, 'G1'), // origin of the real shot
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', GoalTime: 42, Scorer: { Name: 'A', TeamNum: 0 } } },
      // the match's replay echo: EMPTY Scorer + ImpactLocation. 8000 uu from (0,-3000) to
      // (0,5000) = 80.0 m — this is the goal's honest distance.
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', Scorer: { Name: '' }, ImpactLocation: { X: 0, Y: 5000, Z: 100 } } },
      { Event: 'MatchEnded', Data: { MatchGuid: 'G1' } },

      // ...and now FREE PLAY, which comes with an empty MatchGuid
      { Event: 'MatchCreated', Data: { MatchGuid: '' } },
      { Event: 'RoundStarted', Data: {} },
      hit(4900, null), // training: a shot 1 meter from the goal
      { Event: 'GoalScored', Data: { MatchGuid: '', GoalTime: 2, Scorer: { Name: 'A', TeamNum: 0 } } },
      { Event: 'GoalScored', Data: { MatchGuid: '', Scorer: { Name: '' }, ImpactLocation: { X: 0, Y: 5000, Z: 100 } } },
    ]);

    rebuildEvents(db, dir);

    const gols = db.prepare("SELECT metadata FROM stat_events WHERE type = 'Goal'").all() as { metadata: string }[];
    expect(gols).toHaveLength(1); // the training goal doesn't get in
    const meta = JSON.parse(gols[0].metadata) as { shotDist: number };
    expect(meta.shotDist).toBe(80); // without the fix: 1 — the training shot's distance
  });

  // The ADJACENT REOPEN — `MatchDestroyed(G)` followed by `MatchCreated(G)` with NO
  // message in between. No other fixture has this sequence, and it's the one that
  // disarms the match-change guard: closing the tracker is deferred to the next message
  // (on purpose — MatchEnded itself still belongs to the match), and that next message
  // already reopens the same guid, so the guid never "changes". 52 pairs like this in the
  // real corpus.
  //
  // The fixture places the echo AFTER the back-to-back pair — that's what makes the test
  // bite (in an earlier version the echo came before, and the test passed with or without
  // the fix). Without the fix: the echo stamps `shotDist: 80` on a goal from BEFORE the
  // blip. With it: nothing.
  it('adjacent reopen: an echo that arrives after the back-to-back pair does not stamp the earlier goal', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-adj-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-08-30')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-08-30', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 100, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'RoundStarted', Data: { MatchGuid: 'G1' } },
      { Event: 'BallHit', Data: { MatchGuid: 'G1', Players: [{ Name: 'A', TeamNum: 0 }], Ball: { Location: { X: 0, Y: -3000, Z: 100 } } } },
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', GoalTime: 42, Scorer: { Name: 'A', TeamNum: 0 } } },
      // the BACK-TO-BACK pair: no message between the two
      { Event: 'MatchDestroyed', Data: { MatchGuid: 'G1' } },
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      // ...and only NOW the echo. The match was closed and reopened, so `matchId` stays
      // defined and the guid hasn't changed: none of the other guards see a problem here.
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', Scorer: { Name: '' }, ImpactLocation: { X: 0, Y: 5000, Z: 100 } } },
      { Event: 'MatchEnded', Data: { MatchGuid: 'G1' } },
    ]);

    rebuildEvents(db, dir);
    const gols = db.prepare("SELECT metadata FROM stat_events WHERE type = 'Goal'").all() as { metadata: string }[];
    expect(gols).toHaveLength(1);
    // without the fix: 80 — the echo from after the blip stamping the goal from before it
    expect((JSON.parse(gols[0].metadata) as { shotDist?: number }).shotDist).toBeUndefined();
  });
});

// option D (option B failed in an adversarial review: false premise, see the next
// describe block). D doesn't use MatchCreated for anything — it compares the oldest
// game clock the DATABASE already has against the oldest one the AVAILABLE RAW shows
// for the guid (raw-replay-context.ts#computePreservedMatches).
describe("rebuildEvents — a partial raw does not erase what's already there (criterion D)", () => {
  it('found during review: the only available raw only covers the tail — preserves the earlier stat_events', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-parcial-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-09-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-09-01', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    // already recorded by an earlier rebuild, with a complete raw that no longer exists
    // today — game_time 250/200 (elapsed 50s/100s) is much EARLIER than anything the raw
    // below shows
    db.prepare(
      "INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Goal', 250, '{\"ot\":false}'), (1, 1, 'Save', 200, '{\"ot\":false}')",
    ).run();

    // the only raw available for this pass: only shows the match already at elapsed=250s (game_time=50)
    makeRaw(dir, [
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 50, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Demolish', MainTarget: { Name: 'A', TeamNum: 0 } } },
    ]);

    const r = rebuildEvents(db, dir);
    expect(r.preserved).toBe(1);
    expect(r.matches).toBe(0); // wasn't "reconciled" — stayed untouched
    const tipos = (db.prepare('SELECT type FROM stat_events ORDER BY id').all() as { type: string }[]).map((x) => x.type);
    expect(tipos).toEqual(['Goal', 'Save']); // preserved — without the fix it would become ['Demolish']
  });

  it("a match split across two raws in the same pass: the database's earliest point predates the earliest point of the two files COMBINED — current rule, clears the junk", () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-cobre-2raws-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-09-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-09-01', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    // junk from an old rule, at elapsed=299s (almost over — well AFTER the kickoff file 1 shows)
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Shot', 1, '{\"ot\":false}')").run();

    const escrever = (nome: string, msgs: object[]): void =>
      fs.writeFileSync(
        path.join(dir, nome),
        msgs
          .map((m) => JSON.stringify({ Event: (m as { Event: string }).Event, Data: JSON.stringify((m as { Data: object }).Data) }))
          .join(''),
      );
    // file 1: MatchCreated + the earliest instant the raw shows (elapsed=0, kickoff)
    escrever('session-1.raw.json', [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 300, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Save', MainTarget: { Name: 'A', TeamNum: 0 } } },
    ]);
    // reconnect: a new file, no MatchCreated — the pass's minimum already came from file 1
    escrever('session-2.raw.json', [
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 150, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Shot', MainTarget: { Name: 'A', TeamNum: 0 } } },
      { Event: 'MatchEnded', Data: { MatchGuid: 'G1' } },
    ]);

    const r = rebuildEvents(db, dir);
    expect(r.preserved).toBe(0);
    expect(r.matches).toBe(1);
    const tipos = (db.prepare('SELECT type FROM stat_events ORDER BY id').all() as { type: string }[]).map((x) => x.type);
    expect(tipos).toEqual(['Save', 'Shot']); // old junk gone, both files got in
  });
});

// Found in an adversarial review: option B's premise
// ("a collector that never saw the start never recorded anything live") is FALSE —
// `recorder.ts#updateState` opens a match IMPLICITLY with no MatchCreated and RECORDS
// stat_events through the live path. B treated "no MatchCreated" as synonymous with
// "nothing to lose" and froze the match forever (never cleared junk again). Faithful
// repro: a real Recorder records ['Save','Shot'] without ever seeing MatchCreated, junk
// from an old rule gets inserted from outside, and the rebuild — running over the SAME
// raw the recorder just wrote — has to clear the junk and keep only what the raw
// supports.
describe('rebuildEvents — adversarial-review regression: an implicitly opened match does not freeze', () => {
  it('a match implicitly opened (no MatchCreated) by the live recorder: rebuild still clears old junk', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-adversarial-'));
    const G = 'G-29';
    const players = [
      { PrimaryId: 'X|1|0', Name: 'a', TeamNum: 0, Score: 0 },
      { PrimaryId: 'X|2|0', Name: 'b', TeamNum: 1, Score: 0 },
    ];
    const st = (t: number) => ({
      MatchGuid: G,
      Playlist: 'Ranked Doubles',
      Players: players,
      Game: { TimeSeconds: t, bOvertime: false, Ball: { Speed: 0, TeamNum: 0 }, Teams: [{ TeamNum: 0, Score: 0 }, { TeamNum: 1, Score: 0 }] },
    });
    // the collector comes up with the match already rolling — no MatchCreated
    const FIX = [
      { event: 'UpdateState', data: st(200) },
      { event: 'StatfeedEvent', data: { MatchGuid: G, EventName: 'Save', MainTarget: { Name: 'b', TeamNum: 1 } } },
      { event: 'UpdateState', data: st(150) },
      { event: 'StatfeedEvent', data: { MatchGuid: G, EventName: 'Shot', MainTarget: { Name: 'a', TeamNum: 0 } } },
      { event: 'MatchEnded', data: { MatchGuid: G } },
    ];
    const rec = new Recorder(db, () => '2026-09-01T20:00:00.000Z');
    rec.sessionStarted('session-1.raw.json');
    for (const m of FIX) rec.handle(m);
    const live = (db.prepare('SELECT type FROM stat_events ORDER BY id').all() as { type: string }[]).map((r) => r.type);
    expect(live).toEqual(['Save', 'Shot']); // live capture recorded it, even without ever seeing MatchCreated

    // junk from an old rule (e.g. a type the current rule no longer produces)
    const matchId = (db.prepare('SELECT id FROM matches WHERE match_guid = ?').get(G) as { id: number }).id;
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (?, NULL, 'Goal', 1, '{\"ot\":false}')").run(
      matchId,
    );

    fs.writeFileSync(
      path.join(dir, 'session-1.raw.json'),
      FIX.map((m) => JSON.stringify({ Event: m.event, Data: JSON.stringify(m.data) })).join(''),
    );

    const r = rebuildEvents(db, dir);
    expect(r.preserved).toBe(0); // not a partial raw: the database has NOTHING before what the raw shows
    expect(r.matches).toBe(1);
    const after = (db.prepare('SELECT type FROM stat_events ORDER BY id').all() as { type: string }[]).map((x) => x.type);
    expect(after).toEqual(['Save', 'Shot']); // junk cleared — without the fix (B) it would stay ['Save','Shot','Goal'] forever
  });
});

// Adversarial-review round 2 (data re-review + adversarial review of D, 0 blockers):
// cheap coverage requested to pin down `elapsedS`'s OT branch and the WHOLE pass's
// aggregation (raw-replay-context.ts) against a future refactor that simplifies it to
// "1st UpdateState".
describe('rebuildEvents — option D: additional coverage (round 2)', () => {
  it('overtime: a raw starting already in OT (game_time=30) preserves an earlier OT Goal (game_time=10) the database already had', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-ot-parcial-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-09-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-09-01', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    // OT goal at 10s into overtime (elapsed = 300+10 = 310) — from an earlier rebuild with a complete raw
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Goal', 10, '{\"ot\":true}')").run();

    // the only raw available: already starts in OT, 30s into overtime (elapsed = 300+30 = 330) — doesn't
    // show the [310,330) stretch where the Goal happened
    makeRaw(dir, [
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 30, bOvertime: true, Teams: [{ Score: 1 }, { Score: 1 }] }, Players: [] } },
      { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Demolish', MainTarget: { Name: 'A', TeamNum: 0 } } },
    ]);

    const r = rebuildEvents(db, dir);
    expect(r.preserved).toBe(1);
    expect(r.matches).toBe(0);
    const tipos = (db.prepare('SELECT type FROM stat_events ORDER BY id').all() as { type: string }[]).map((x) => x.type);
    expect(tipos).toEqual(['Goal']); // preserved — without covering the OT branch correctly, it would become ['Demolish']
  });

  it('control: a whole raw spanning regulation into OT (with the same OT Goal) does not preserve — current rule clears the junk', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-ot-inteiro-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-09-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-09-01', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    // junk from an old rule INSIDE OT (elapsed = 300+5 = 305) — if elapsedS's OT branch
    // were inverted (a classic copy-paste-the-regulation-branch bug), this would look
    // "earlier" than the kickoff (elapsed=0) and would preserve it by mistake
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Shot', 5, '{\"ot\":true}')").run();

    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 300, bOvertime: false, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 30, bOvertime: true, Teams: [{ Score: 1 }, { Score: 1 }] }, Players: [] } },
      // GoalScored, not StatfeedEvent 'Goal' (the interpreter suppresses StatfeedEvent 'Goal'
      // on purpose — GoalScored is authoritative, see the interpreter's comment around lines 202-207)
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', GoalTime: 30, Scorer: { Name: 'A', TeamNum: 0 }, BallLastTouch: { Player: { Name: 'A', TeamNum: 0 } } } },
    ]);

    const r = rebuildEvents(db, dir);
    expect(r.preserved).toBe(0); // the pass covers from the kickoff (elapsed=0) — nothing to preserve
    expect(r.matches).toBe(1);
    const tipos = (db.prepare('SELECT type FROM stat_events ORDER BY id').all() as { type: string }[]).map((x) => x.type);
    expect(tipos).toEqual(['Goal']); // old junk ('Shot' from OT) gone — current rule held
  });

  // Real finding from the corpus (46/552 matches): the game sends PRE-GAME readings with
  // the clock "advancing" (137→150) BEFORE the real whistle, which resyncs to 300 after
  // ClockUpdatedSeconds/CountdownBegin. A refactor that swapped "scan the whole pass" for
  // "only the 1st UpdateState" would read 150 (elapsed=150) as the start of the raw's
  // coverage — later than the real whistle (elapsed=0, which only appears LATER in message
  // order) — and would preserve, by mistake, junk that the complete raw actually covers.
  // This test has to FAIL on that refactor.
  it('pre-game clock (137→150 before the real whistle): the minimum is from the WHOLE PASS, not the 1st UpdateState', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-prejogo-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-09-01')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-09-01', 'G1')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    // junk from an old rule at elapsed=50s (game_time=250) — only stays OUTSIDE the
    // dangerous [0,150) interval if the whole pass's minimum (elapsed=0, from the real
    // whistle) is computed correctly
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Shot', 250, '{\"ot\":false}')").run();

    makeRaw(dir, [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      // pre-game readings (real finding): clock "advancing" before the real whistle
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 137, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 150, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'ClockUpdatedSeconds', Data: { MatchGuid: 'G1', Seconds: 300 } },
      { Event: 'CountdownBegin', Data: { MatchGuid: 'G1' } },
      // the real whistle: the clock JUMPS to 300 (elapsed=0) — comes LATER in message
      // order, but it's the earliest point the raw actually shows
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 300, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 250, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Save', MainTarget: { Name: 'A', TeamNum: 0 } } },
    ]);

    const r = rebuildEvents(db, dir);
    expect(r.preserved).toBe(0); // the WHOLE pass shows elapsed=0 — it isn't truncated
    expect(r.matches).toBe(1);
    const tipos = (db.prepare('SELECT type FROM stat_events ORDER BY id').all() as { type: string }[]).map((x) => x.type);
    expect(tipos).toEqual(['Save']); // old junk gone — didn't preserve it by mistake
  });
});
