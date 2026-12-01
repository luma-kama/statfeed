import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { backfillSfsVersion, migrate, openDb } from '../src/db.js';

describe('openDb', () => {
  it('creates the schema and accepts basic inserts', () => {
    const db = openDb(':memory:');
    db.prepare(
      "INSERT INTO sessions (connected_at, raw_log_path) VALUES ('2026-07-04T00:00:00Z', 'x.raw.json')",
    ).run();
    const m = db
      .prepare(
        "INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, '2026-07-04T00:01:00Z', 'GUID-1')",
      )
      .run();
    expect(m.lastInsertRowid).toBe(1);
  });

  it('match_guid is unique', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    const ins = db.prepare(
      "INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, 't', 'G')",
    );
    ins.run();
    expect(() => ins.run()).toThrow();
  });

  it('players has a unique primary_id and default flags', () => {
    const db = openDb(':memory:');
    db.prepare(
      "INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:1', 'Diego', 't', 't')",
    ).run();
    const row = db
      .prepare('SELECT is_me, previous_names FROM players WHERE primary_id = ?')
      .get('steam:1') as { is_me: number; previous_names: string };
    expect(row.is_me).toBe(0);
    expect(row.previous_names).toBe('[]');
  });
});

describe('migrations', () => {
  it('erases stat_events from matches with no guid (training goals recorded before the guard)', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at) VALUES (1, 't')").run(); // freeplay: no guid
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, 't', 'G')").run();
    db.prepare("INSERT INTO stat_events (match_id, type, metadata) VALUES (1, 'Goal', '{}')").run();
    db.prepare("INSERT INTO stat_events (match_id, type, metadata) VALUES (2, 'Goal', '{}')").run();
    migrate(db); // re-running the boot: clears the junk, preserves the rest
    expect(db.prepare('SELECT match_id FROM stat_events').all()).toEqual([{ match_id: 2 }]);
  });

  it('a new database (columns already in the SCHEMA): a repeated migrate does not throw', () => {
    const db = openDb(':memory:');
    expect(() => migrate(db)).not.toThrow();
    expect(() => migrate(db)).not.toThrow();
  });

  it('an old database (without the new columns): migrate adds them and a repeated migrate does not throw', () => {
    const db = new Database(':memory:');
    db.exec(`
      CREATE TABLE matches (
        id INTEGER PRIMARY KEY,
        match_guid TEXT UNIQUE,
        session_id INTEGER NOT NULL,
        started_at TEXT NOT NULL
      );
      CREATE TABLE stat_events (
        id INTEGER PRIMARY KEY,
        match_id INTEGER NOT NULL,
        player_id INTEGER,
        type TEXT NOT NULL,
        game_time REAL,
        metadata TEXT
      );
    `);
    expect(() => migrate(db)).not.toThrow();
    const columns = (db.pragma('table_info(matches)') as Array<{ name: string }>).map((c) => c.name);
    expect(columns).toEqual(
      expect.arrayContaining(['aggregates', 'ended_reason', 'overtime_seconds', 'sfs_version', 'game_seconds', 'walkover']),
    );
    expect(() => migrate(db)).not.toThrow(); // 2nd pass: columns already exist, no ALTER runs
  });

  it('game_seconds and walkover are born NULL, a repeated migrate is idempotent', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, 't', 'G')").run();
    expect(db.prepare('SELECT game_seconds, walkover FROM matches').get()).toEqual({ game_seconds: null, walkover: null });
    migrate(db);
    migrate(db);
    expect(db.prepare('SELECT game_seconds, walkover FROM matches').get()).toEqual({ game_seconds: null, walkover: null });
  });

  it('wall_clock (stat_events) — an old database without the column gets it, a repeated migrate is idempotent', () => {
    const db = new Database(':memory:');
    db.exec(`
      CREATE TABLE matches (id INTEGER PRIMARY KEY, match_guid TEXT UNIQUE, session_id INTEGER NOT NULL, started_at TEXT NOT NULL);
      CREATE TABLE stat_events (id INTEGER PRIMARY KEY, match_id INTEGER NOT NULL, player_id INTEGER, type TEXT NOT NULL, game_time REAL, metadata TEXT);
    `);
    expect(() => migrate(db)).not.toThrow();
    const columns = (db.pragma('table_info(stat_events)') as Array<{ name: string }>).map((c) => c.name);
    expect(columns).toContain('wall_clock');
    expect(() => migrate(db)).not.toThrow(); // 2nd pass: column already exists, no ALTER runs
  });

  it('sfs_version: a new column, null by default, a repeated migrate is idempotent', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, 't', 'G')").run();
    expect(db.prepare('SELECT sfs_version FROM matches').get()).toEqual({ sfs_version: null });
    migrate(db);
    migrate(db);
    expect(db.prepare('SELECT sfs_version FROM matches').get()).toEqual({ sfs_version: null });
  });

  it("propagates an ALTER error that isn't a duplicate column (e.g. a read-only database)", () => {
    const db = new Database(':memory:');
    db.exec('CREATE TABLE matches (id INTEGER PRIMARY KEY, match_guid TEXT UNIQUE)'); // old schema, without the 3 columns
    db.pragma('query_only = ON');
    expect(() => migrate(db)).toThrow(/readonly/i);
  });
});

describe('schema', () => {
  it('creates the ball_touches table', () => {
    const db = openDb(':memory:');
    const t = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ball_touches'")
      .get();
    expect(t).toEqual({ name: 'ball_touches' });
  });
});

describe('backfillSfsVersion (historical stamping, idempotent)', () => {
  function insertMatch(db: Database.Database, guid: string, endedAt: string | null): void {
    db.prepare(
      `INSERT INTO matches (session_id, started_at, match_guid, ended_at) VALUES (1, 't', ?, ?)`,
    ).run(guid, endedAt);
  }

  it('stamps only closed matches with no version; ignores open ones', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    insertMatch(db, 'G-fechada', '2026-08-13T00:00:00Z');
    insertMatch(db, 'G-aberta', null);
    const n = backfillSfsVersion(db, 'SFS-1.0-beta');
    expect(n).toBe(1);
    const rows = db.prepare('SELECT match_guid, sfs_version FROM matches ORDER BY match_guid').all();
    expect(rows).toEqual([
      { match_guid: 'G-aberta', sfs_version: null },
      { match_guid: 'G-fechada', sfs_version: 'SFS-1.0-beta' },
    ]);
  });

  it('idempotent: a second run does not overwrite a version already stamped (e.g. by endMatch live)', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    insertMatch(db, 'G-1', '2026-08-13T00:00:00Z');
    db.prepare("UPDATE matches SET sfs_version = 'SFS-1.0-beta' WHERE match_guid = 'G-1'").run();
    const n = backfillSfsVersion(db, 'SFS-2.0');
    expect(n).toBe(0);
    expect(db.prepare('SELECT sfs_version FROM matches').get()).toEqual({ sfs_version: 'SFS-1.0-beta' });
  });

  // SFS-2.2: --recompute re-stamps EVERYTHING, symmetric to backfill-sfs-nota.ts's
  // --recompute — otherwise history recomputed under the new rating would keep the old
  // stamp, and `parametrosCorrespondemANota` (stats.ts) would lie.
  it('recompute=true re-stamps ALL closed matches, even already-stamped ones; ignores open ones', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    insertMatch(db, 'G-1', '2026-08-13T00:00:00Z');
    insertMatch(db, 'G-aberta', null);
    db.prepare("UPDATE matches SET sfs_version = 'SFS-2.1' WHERE match_guid = 'G-1'").run();
    const n = backfillSfsVersion(db, 'SFS-2.2', true);
    expect(n).toBe(1);
    const rows = db.prepare('SELECT match_guid, sfs_version FROM matches ORDER BY match_guid').all();
    expect(rows).toEqual([
      { match_guid: 'G-1', sfs_version: 'SFS-2.2' },
      { match_guid: 'G-aberta', sfs_version: null },
    ]);
  });
});
