// server/test/raw-replay-context.test.ts
// dbMinElapsedS used to throw "malformed JSON" when a stat_events row (with game_time
// filled in) had metadata that wasn't valid JSON — json_extract doesn't tolerate
// malformed text (better-sqlite3, confirmed in a scratchpad test before this fix).
// NULL was always safe (json_extract(NULL,...) returns NULL); the hole was a NON-JSON string.
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.js';
import { dbMinElapsedS } from '../src/raw-replay-context.js';

describe('dbMinElapsedS — non-JSON metadata must not bring down the query', () => {
  it('a row with malformed (non-JSON) metadata is treated as having no "ot" (regulation), does not throw', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, 't')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, 't', 'G')").run();
    // corrupted/legacy metadata — not JSON. Before the fix, any call with this row in the
    // result would throw "malformed JSON" and bring down the entire pre-pass
    // (events-rebuild, touches, now kickoffs too).
    db.prepare(
      "INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, NULL, 'Goal', 250, 'não é json')",
    ).run();

    expect(() => dbMinElapsedS(db, 1)).not.toThrow();
    expect(dbMinElapsedS(db, 1)).toBe(50); // elapsed = 300 - 250, an absent/unreadable "ot" counts as regulation
  });

  it('malformed metadata coexists with a valid JSON row — takes the minimum between the two', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, 't')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, 't', 'G')").run();
    db.prepare(
      "INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, NULL, 'Save', 100, 'lixo'), (1, NULL, 'Goal', 250, '{\"ot\":false}')",
    ).run();

    expect(dbMinElapsedS(db, 1)).toBe(50); // the Goal (elapsed 50) is earlier than the Save (elapsed 200)
  });

  it('with no rows that have game_time, returns null (no evidence of a clock)', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, 't')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, 't', 'G')").run();
    expect(dbMinElapsedS(db, 1)).toBeNull();
  });
});
