// server/src/fixture-clean.ts
// The QA simulator's fixture (guid SIM-0001, server/fixtures/*.ndjson) leaked into
// production (the collector and the simulator default to the same RL_PORT/SIM_PORT —
// see index.ts) and became a cataloged `match_id=46` with degenerate stats. The guard in
// collector.ts/index.ts prevents it from happening again; this is the cleanup tool for
// what already leaked. Same guid PREFIX target used by the guard (`blockGuidPrefix`) — if
// SIM-0002 ever exists, both sides agree on what counts as a fixture without needing to
// edit two places.
import type { Db } from './db.js';

export interface FixtureMatch {
  id: number;
  matchGuid: string;
  startedAt: string;
}

export interface FixtureCleanPlan {
  matches: FixtureMatch[];
  matchPlayers: number;
  statEvents: number;
  ballTouches: number;
  tournamentPointers: number; // tournament_runs.last_signaled_match_id pointing at one of them
}

const EMPTY_PLAN: FixtureCleanPlan = { matches: [], matchPlayers: 0, statEvents: 0, ballTouches: 0, tournamentPointers: 0 };

/**
 * Read-only — works with a readonly-opened Database. Never writes.
 * LITERAL prefix (substr, not LIKE): "%" and "_" in `guidPrefix` are ordinary
 * characters, not wildcards — testing found that `--guid-prefix "%"` with a raw LIKE
 * would match EVERY match (a destructive tool can't have that footgun).
 */
export function planFixtureClean(db: Db, guidPrefix: string): FixtureCleanPlan {
  const matches = db
    .prepare('SELECT id, match_guid AS matchGuid, started_at AS startedAt FROM matches WHERE substr(match_guid, 1, length(?)) = ?')
    .all(guidPrefix, guidPrefix) as FixtureMatch[];
  if (matches.length === 0) return EMPTY_PLAN;

  const ids = matches.map((m) => m.id);
  const placeholders = ids.map(() => '?').join(',');
  const countIn = (table: string, column = 'match_id') =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} IN (${placeholders})`).get(...ids) as { n: number }).n;

  return {
    matches,
    matchPlayers: countIn('match_players'),
    statEvents: countIn('stat_events'),
    ballTouches: countIn('ball_touches'),
    tournamentPointers: countIn('tournament_runs', 'last_signaled_match_id'),
  };
}

/**
 * Deletes the fixture match(es) and everything derived from them, in a single transaction
 * (all or nothing — if any DELETE fails, nothing changes). Derived rows first, the match
 * last; `tournament_runs` isn't deleted, only its stale pointer is cleared (the run
 * itself never referenced just that). Returns the same plan `planFixtureClean`
 * would report BEFORE the cleanup, so the caller can log what disappeared.
 */
export function applyFixtureClean(db: Db, guidPrefix: string): FixtureCleanPlan {
  const plan = planFixtureClean(db, guidPrefix);
  if (plan.matches.length === 0) return plan;

  const ids = plan.matches.map((m) => m.id);
  const placeholders = ids.map(() => '?').join(',');
  const run = db.transaction(() => {
    db.prepare(`UPDATE tournament_runs SET last_signaled_match_id = NULL WHERE last_signaled_match_id IN (${placeholders})`).run(...ids);
    db.prepare(`DELETE FROM ball_touches WHERE match_id IN (${placeholders})`).run(...ids);
    db.prepare(`DELETE FROM stat_events WHERE match_id IN (${placeholders})`).run(...ids);
    db.prepare(`DELETE FROM match_players WHERE match_id IN (${placeholders})`).run(...ids);
    db.prepare(`DELETE FROM matches WHERE id IN (${placeholders})`).run(...ids);
  });
  run();
  return plan;
}
