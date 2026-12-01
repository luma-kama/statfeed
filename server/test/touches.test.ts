import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { openDb } from '../src/db.js';
import { lastMatchTouches } from '../src/stats.js';
import { backfillTouches } from '../src/touches.js';

// writes a raw in the real format: {"Event":"...","Data":"<escaped json>"}, concatenated
function rawDirWith(events: { Event: string; Data: unknown }[], gz = false): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-touches-'));
  const body = events.map((e) => JSON.stringify({ Event: e.Event, Data: JSON.stringify(e.Data) })).join('');
  const name = gz ? 'session-1.raw.json.gz' : 'session-1.raw.json';
  fs.writeFileSync(path.join(dir, name), gz ? zlib.gzipSync(body) : body);
  return dir;
}

describe('backfillTouches', () => {
  it('extracts touches from the raw, matches by guid/name and is idempotent', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:me','Diego','t','t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    const dir = rawDirWith([
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Diego', TeamNum: 0 }], Ball: { Location: { X: 5, Y: 6 } } } },
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Fulano', TeamNum: 1 }], Ball: { Location: { X: 7, Y: 8 } } } },
    ]);

    expect(backfillTouches(db, dir)).toEqual({ matches: 1, touches: 2 });
    backfillTouches(db, dir); // 2nd pass must not duplicate
    expect(db.prepare('SELECT COUNT(*) AS n FROM ball_touches').get()).toEqual({ n: 2 });
    expect(db.prepare('SELECT team, x, y, player_id FROM ball_touches WHERE team = 0').get()).toEqual({
      team: 0, x: 5, y: 6, player_id: 1,
    });
    // name not cataloged in match_players → null player_id, team preserved
    expect(db.prepare('SELECT player_id FROM ball_touches WHERE team = 1').get()).toEqual({ player_id: null });
  });

  it('reads a compressed raw (.raw.json.gz) transparently, same as .raw.json', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','G')").run();

    const dir = rawDirWith(
      [{ Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Diego', TeamNum: 0 }], Ball: { Location: { X: 1, Y: 2 } } } }],
      true,
    );

    expect(backfillTouches(db, dir)).toEqual({ matches: 1, touches: 1 });
  });

  // option D: ball_touches doesn't store its own time, so the decision uses the SAME
  // match's stat_events clock (the same pre-pass events-rebuild.ts uses —
  // raw-replay-context.ts#computePreservedMatches).
  it('a partial raw (only covers the tail) with stat_events and ball_touches from before: preserves, neither clears nor inserts', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:me','Diego','t','t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    // already recorded by an earlier backfill, with a complete raw that no longer exists
    // today — game_time 250 (elapsed 50s) is much EARLIER than anything the raw below shows
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Goal', 250, '{\"ot\":false}')").run();
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (1, 1, 0, 10, 20)').run();

    // the only raw available: only shows the match already at elapsed=250s (game_time=50)
    const dir = rawDirWith([
      { Event: 'UpdateState', Data: { MatchGuid: 'G', Game: { TimeSeconds: 50, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Diego', TeamNum: 0 }], Ball: { Location: { X: 5, Y: 6 } } } },
    ]);

    expect(backfillTouches(db, dir)).toEqual({ matches: 0, touches: 0, preserved: 1 });
    expect(db.prepare('SELECT x, y FROM ball_touches').all()).toEqual([{ x: 10, y: 20 }]); // untouched
  });

  // Regression found in an adversarial review (round 1): touches.ts had the SAME false
  // premise as option B — `recorder.ts#onTouch` records ball_touches without ever seeing
  // MatchCreated (a match implicitly opened by `updateState`). D no longer gets stuck on
  // this: with no stat_events from BEFORE what the raw shows, there's no preservation —
  // current rule, clears and rebuilds.
  it('a match with no earlier stat_events (a shallow database): current rule, clears and rebuilds', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:me','Diego','t','t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    // junk from an earlier backfill, with no stat_events at all to anchor time — nothing to compare
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (1, 1, 0, 999, 999)').run();

    const dir = rawDirWith([
      { Event: 'UpdateState', Data: { MatchGuid: 'G', Game: { TimeSeconds: 200, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Diego', TeamNum: 0 }], Ball: { Location: { X: 5, Y: 6 } } } },
    ]);

    expect(backfillTouches(db, dir)).toEqual({ matches: 1, touches: 1 });
    expect(db.prepare('SELECT x, y FROM ball_touches').all()).toEqual([{ x: 5, y: 6 }]); // old junk gone
  });
});

describe('lastMatchTouches', () => {
  it('ignores a touchless fragment with a more recent ended_at (lobby between matches)', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    // real match, with a touch
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid, ended_at) VALUES (1,'t','G','2026-07-23T22:04:00Z')").run();
    db.prepare('INSERT INTO ball_touches (match_id, team, x, y) VALUES (1, 0, 5, 6)').run();
    // a lobby fragment AFTER it: no guid, no touches — can't steal its turn
    db.prepare("INSERT INTO matches (session_id, started_at, ended_at, ended_reason) VALUES (1,'t','2026-07-23T22:06:00Z','abandoned')").run();
    const r = lastMatchTouches(db);
    expect(r.matchId).toBe(1);
    expect(r.points).toHaveLength(1);
  });

  // Same root cause as elsewhere: the free play touch and the podium's used to get
  // attributed to the previous match (189 matches diverging in the corpus, almost all
  // toward MORE). Live capture records neither one — `onTouch` stops at the
  // `matchId === null` that `endMatch` leaves behind.
  it('a touch after the final whistle does not enter the closed match (podium with a guid, free play without)', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:me','Diego','t','t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    const hit = (guid: string, x: number, y: number) => ({
      Event: 'BallHit',
      Data: { MatchGuid: guid, Players: [{ Name: 'Diego', TeamNum: 0 }], Ball: { Location: { X: x, Y: y } } },
    });
    const dir = rawDirWith([
      { Event: 'MatchCreated', Data: { MatchGuid: 'G' } },
      hit('G', 1, 1),
      { Event: 'MatchEnded', Data: { MatchGuid: 'G' } },
      hit('G', 2, 2), // podium: still carries the guid
      { Event: 'MatchCreated', Data: { MatchGuid: '' } },
      hit('', 3, 3), // free play: no guid at all
    ]);

    expect(backfillTouches(db, dir)).toEqual({ matches: 1, touches: 1 }); // without the fix: 3
    expect(db.prepare('SELECT x, y FROM ball_touches').all()).toEqual([{ x: 1, y: 1 }]);
  });
});
