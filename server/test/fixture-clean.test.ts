import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.js';
import { applyFixtureClean, planFixtureClean } from '../src/fixture-clean.js';

/** Seeds a match (+ minimal derivatives) with the given guid; returns the match_id. */
function seedMatch(db: ReturnType<typeof openDb>, guid: string, sessionId: number): number {
  db.prepare("INSERT OR IGNORE INTO sessions (id, connected_at) VALUES (?, 't')").run(sessionId);
  const m = db
    .prepare('INSERT INTO matches (session_id, started_at, match_guid) VALUES (?, ?, ?)')
    .run(sessionId, 't', guid);
  const matchId = Number(m.lastInsertRowid);
  const p = db
    .prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES (?, ?, 't', 't')")
    .run(`p-${guid}`, guid);
  const playerId = Number(p.lastInsertRowid);
  db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, 0)').run(matchId, playerId);
  db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'Goal')").run(matchId, playerId);
  db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (?, ?, 0, 1, 1)').run(matchId, playerId);
  return matchId;
}

describe('fixture-clean', () => {
  it('planFixtureClean finds only matches with the prefix, without writing anything', () => {
    const db = openDb(':memory:');
    seedMatch(db, 'SIM-0001', 1);
    const real = seedMatch(db, 'REAL-GUID-9', 2);

    const plan = planFixtureClean(db, 'SIM-');

    expect(plan.matches).toHaveLength(1);
    expect(plan.matches[0].matchGuid).toBe('SIM-0001');
    expect(plan.matchPlayers).toBe(1);
    expect(plan.statEvents).toBe(1);
    expect(plan.ballTouches).toBe(1);
    // nothing changed — the real match stays exactly as it came in
    expect(db.prepare('SELECT COUNT(*) AS n FROM matches').get()).toEqual({ n: 2 });
    expect(db.prepare('SELECT id FROM matches WHERE id = ?').get(real)).toBeTruthy();
  });

  it('with no fixture guid at all, an empty plan', () => {
    const db = openDb(':memory:');
    seedMatch(db, 'REAL-GUID-1', 1);
    const plan = planFixtureClean(db, 'SIM-');
    expect(plan.matches).toHaveLength(0);
    expect(plan.matchPlayers).toBe(0);
  });

  it('applyFixtureClean erases the fixture match and ALL its derivatives — only it disappears', () => {
    const db = openDb(':memory:');
    const fixtureId = seedMatch(db, 'SIM-0001', 1);
    const realId = seedMatch(db, 'REAL-GUID-9', 2);

    const before = {
      matches: db.prepare('SELECT * FROM matches ORDER BY id').all(),
      matchPlayers: db.prepare('SELECT * FROM match_players ORDER BY match_id').all(),
      statEvents: db.prepare('SELECT * FROM stat_events ORDER BY id').all(),
      ballTouches: db.prepare('SELECT * FROM ball_touches ORDER BY id').all(),
    };
    const realRowsBefore = {
      match: before.matches.find((m: any) => m.id === realId),
      matchPlayers: before.matchPlayers.filter((r: any) => r.match_id === realId),
      statEvents: before.statEvents.filter((r: any) => r.match_id === realId),
      ballTouches: before.ballTouches.filter((r: any) => r.match_id === realId),
    };

    const plan = applyFixtureClean(db, 'SIM-');
    expect(plan.matches.map((m) => m.id)).toEqual([fixtureId]);

    // the fixture match and everything that pointed to it are gone
    expect(db.prepare('SELECT id FROM matches WHERE id = ?').get(fixtureId)).toBeUndefined();
    expect(db.prepare('SELECT COUNT(*) AS n FROM match_players WHERE match_id = ?').get(fixtureId)).toEqual({ n: 0 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM stat_events WHERE match_id = ?').get(fixtureId)).toEqual({ n: 0 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM ball_touches WHERE match_id = ?').get(fixtureId)).toEqual({ n: 0 });

    // byte for byte: the real match and its derivatives stay EXACTLY as they were
    expect(db.prepare('SELECT * FROM matches WHERE id = ?').get(realId)).toEqual(realRowsBefore.match);
    expect(db.prepare('SELECT * FROM match_players WHERE match_id = ?').all(realId)).toEqual(realRowsBefore.matchPlayers);
    expect(db.prepare('SELECT * FROM stat_events WHERE match_id = ?').all(realId)).toEqual(realRowsBefore.statEvents);
    expect(db.prepare('SELECT * FROM ball_touches WHERE match_id = ?').all(realId)).toEqual(realRowsBefore.ballTouches);
    expect(db.prepare('SELECT COUNT(*) AS n FROM matches').get()).toEqual({ n: 1 });
  });

  it('clears the tournament_runs.last_signaled_match_id pointer without erasing the run', () => {
    const db = openDb(':memory:');
    const fixtureId = seedMatch(db, 'SIM-0001', 1);
    const run = db
      .prepare(
        "INSERT INTO tournament_runs (started_at, ruleset, last_signaled_match_id) VALUES ('t', '[]', ?)",
      )
      .run(fixtureId);
    const runId = Number(run.lastInsertRowid);

    const plan = applyFixtureClean(db, 'SIM-');
    expect(plan.tournamentPointers).toBe(1);

    const row = db
      .prepare('SELECT last_signaled_match_id AS ptr FROM tournament_runs WHERE id = ?')
      .get(runId) as { ptr: number | null };
    expect(row.ptr).toBeNull();
  });

  it('no fixture guid at all: apply is a no-op', () => {
    const db = openDb(':memory:');
    seedMatch(db, 'REAL-GUID-1', 1);
    const plan = applyFixtureClean(db, 'SIM-');
    expect(plan.matches).toHaveLength(0);
    expect(db.prepare('SELECT COUNT(*) AS n FROM matches').get()).toEqual({ n: 1 });
  });

  // QA round 2: a raw --guid-prefix used as a LIKE pattern let "%"/"_" become wildcards
  // (--guid-prefix "%" would erase EVERY match). The prefix has to be compared literally.
  it('"%" and "_" in the prefix are literal characters, never wildcards', () => {
    const db = openDb(':memory:');
    seedMatch(db, 'SIM-0001', 1);
    seedMatch(db, 'REAL-GUID-9', 2);

    expect(planFixtureClean(db, '%').matches).toHaveLength(0);
    expect(planFixtureClean(db, '_').matches).toHaveLength(0);
    expect(planFixtureClean(db, 'REAL_GUID').matches).toHaveLength(0); // "_" doesn't match "-"

    const plan = applyFixtureClean(db, '%');
    expect(plan.matches).toHaveLength(0);
    expect(db.prepare('SELECT COUNT(*) AS n FROM matches').get()).toEqual({ n: 2 }); // nothing erased
  });
});
