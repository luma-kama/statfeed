// server/src/raw-replay-context.ts
// Context shared by the rebuilds that reprocess data/raw (events-rebuild.ts,
// touches.ts): a GUID→match_id index and a name→player_id cache scoped per
// match (names can collide across different matches). Persistence
// (the specific DELETE/INSERT) stays in each rebuild, not here.
import fs from 'node:fs';
import type { Db } from './db.js';
import { F } from './fields.js';
import { eachRawFile } from './raw-files.js';

/**
 * "OPEN match" for whoever reprocesses a raw — the concept live capture has and the
 * rebuilds didn't. In the recorder, `endMatch`/`abandonOpenMatch`
 * zero out `this.matchGuid`, and `recordStatEvent` refuses EVERYTHING while it's null. In
 * the rebuilds, `guid ?? lastGuidSeen` used to assign two things to the already-closed
 * match that live capture never recorded:
 *  - **free play after the final whistle** (those messages come with `MatchGuid: ""`, no
 *    guid — real finding: a training goal landed in match 588, which closed with 8 Goals
 *    against a 3-4 score);
 *  - the **podium's UpdateState messages**, which still carry the closed match's guid (2,048
 *    of them in the same match) — score-delta ran on them and invented CLEAR/CENTER.
 *
 * Call it ONCE per message, BEFORE processing it, and use the return value as "who this
 * message belongs to" (null = nobody). Closing is deferred to the next message on
 * purpose: MatchEnded itself still belongs to the match it closes.
 */
export type OpenMatchTracker = (eventName: unknown, guid: string | undefined) => string | null;

export function createOpenMatchTracker(): OpenMatchTracker {
  let aberta: string | null = null;
  let fechando = false;
  const encerradas = new Set<string>();
  return (eventName, guid) => {
    if (fechando) {
      fechando = false;
      if (aberta !== null) encerradas.add(aberta);
      aberta = null;
    }
    const g = guid ?? null;
    if ((eventName === 'MatchCreated' || eventName === 'MatchInitialized') && g !== null) {
      // whatever opens it is the same event that calls `beginMatch` in live capture — including
      // REOPENING one that already had its final whistle (reconnect and the `--loop`
      // simulator, cases `beginMatch` handles explicitly).
      encerradas.delete(g);
      aberta = g;
    } else if (aberta === null && g !== null && !encerradas.has(g)) {
      // raw that STARTS with the match already in progress: on a reconnect the new file
      // doesn't carry MatchCreated, and live capture (same process, matchGuid intact) kept
      // recording. Only applies to a guid that hasn't had its final whistle yet — otherwise
      // the podium, which keeps carrying the closed match's guid, would reopen it on the
      // next tick and the rule would undo itself.
      aberta = g;
    }
    if (eventName === 'MatchEnded' || eventName === 'MatchDestroyed') fechando = true;
    return aberta;
  };
}

// the raw-doesn't-cover-the-start decision, option D (approved
// after option B failed an adversarial review: false premise —
// `recorder.ts#updateState` opens a match IMPLICITLY without MatchCreated and records
// `stat_events` live, so "the collector never saw the start" does NOT imply "never recorded
// anything"). B used `MatchCreated` sightings as its criterion — and a `MatchCreated` from a
// BLIP REOPEN (same guid, mid-match) is indistinguishable from a `MatchCreated` at a real
// start, so a truncated raw that only contains the reopen would become "covered" and get
// rebuilt from scratch, erasing the head (finding from the data review). D doesn't use
// `MatchCreated`/`OpenMatchTracker` for ANYTHING — it only compares the GAME CLOCK: the
// match is preserved when the database already has a row from BEFORE the earliest point the
// available raw shows for that guid, ANYWHERE in the pass (not just the 1st message — another
// finding from the reviewer: deciding "on first encounter" would let `events-rebuild.ts`
// (decides on any message) and `touches.ts` (used to decide only on the 1st BallHit) see
// different points of the same pass and potentially disagree). That's why the decision is a
// single PRE-PASS (`computePreservedMatches`), run BEFORE any DELETE/INSERT, with the SAME
// result for both paths — neither one reads the "live" clock during its own write loop.

const REGULATION_S = 300; // RL's regulation time: the clock counts DOWN from 300 to 0 (local
// copy, same pattern as recorder.ts/sfs-ledger.ts/sfs-live-steps.ts — YAGNI to cross-import
// for a single number)

/** Seconds elapsed since the match's REAL start (not regulation's) — same formula as
 *  sfs-ledger.ts#matchStartMs/minutesAt. This is what lets you compare "when" between an
 *  already-recorded row (`game_time` + `ot` from the metadata) and a point in the raw
 *  (`Game.TimeSeconds` + `bOvertime`), even across overtime (which has no cap). */
export function elapsedS(gameTime: number, overtime: boolean): number {
  return overtime ? REGULATION_S + gameTime : REGULATION_S - gameTime;
}

/**
 * Smallest `elapsedS` the available RAW shows for each guid, scanning the ENTIRE pass (every
 * file, every message) — not just the 1st appearance, because a blip reopen can resurface at
 * any point, and what matters is the earliest point the raw actually has, not the first one
 * reading finds. Only looks at `UpdateState` (the only message with a game clock); a guid
 * that never appears in an `UpdateState` in this pass is left out of the map — whoever
 * consumes it treats "no clock" as "no evidence of truncation" (doesn't block the current rule).
 */
export function rawCoverageByGuid(db: Db, rawDir: string): Map<string, number> {
  const min = new Map<string, number>();
  if (!fs.existsSync(rawDir)) return min;
  const tracker = createOpenMatchTracker();
  for (const { msgs } of eachRawFile(db, rawDir)) {
    for (const msg of msgs) {
      const name = F.eventName(msg);
      const data = F.eventData(msg);
      const g = tracker(name, F.matchGuid(data));
      if (g === null || name !== 'UpdateState') continue;
      const gt = F.gameTime(data);
      if (gt === undefined) continue;
      const e = elapsedS(gt, F.isOvertime(data));
      const atual = min.get(g);
      if (atual === undefined || e < atual) min.set(g, e);
    }
  }
  return min;
}

/** Smallest `elapsedS` among the match's already-recorded `stat_events` (BEFORE this rebuild
 *  runs) — `null` if there's no row with a usable `game_time`. `ot` lives in `metadata.ot`
 *  (every INSERT, live or rebuild, writes that field —
 *  `events-rebuild.ts`/`recorder.ts#recordStatEvent`); a pre-historic row without `ot` in its
 *  metadata counts as regulation (`false`), an accepted approximation for the same reason as
 *  `sfs-ledger.ts#matchStartMs` (error on the order of seconds, not in the verdict).
 *  `json_extract` throws "malformed JSON" if ANY row in the result has
 *  non-JSON metadata (legacy/corrupted) — that would take down the whole query, not just the
 *  bad row. `json_valid` guards per row; unreadable metadata falls into the same `NULL` as
 *  "no ot" above. */
export function dbMinElapsedS(db: Db, matchId: number): number | null {
  const rows = db
    .prepare(
      "SELECT game_time AS gameTime, CASE WHEN json_valid(metadata) THEN json_extract(metadata, '$.ot') ELSE NULL END AS ot " +
        'FROM stat_events WHERE match_id = ? AND game_time IS NOT NULL',
    )
    .all(matchId) as { gameTime: number; ot: unknown }[];
  let min: number | null = null;
  for (const r of rows) {
    const e = elapsedS(r.gameTime, r.ot === 1 || r.ot === true);
    if (min === null || e < min) min = e;
  }
  return min;
}

/**
 * Preservation decision (option D) — the ONE place this is decided, called BEFORE
 * any DELETE/INSERT, by both `events-rebuild.ts` AND `touches.ts`. Preserves (neither wipes
 * nor reinserts) `matchId` when the database already had a row from BEFORE what this raw
 * covers for its guid.
 *
 * Known and accepted gap: a cataloged match with NO prior `stat_events` at all (0 rows with
 * `game_time`) never gets preserved by this criterion, even if `ball_touches` already has
 * data — there's no clock at all in the database to compare against. `ball_touches` doesn't
 * store its own time (the schema has no `game_time`/`wall_clock`); changing that is a schema
 * decision for the backend architecture, out of scope here.
 */
export function computePreservedMatches(db: Db, rawDir: string, ctx: RawReplayContext): Set<number> {
  const coverage = rawCoverageByGuid(db, rawDir);
  const preserved = new Set<number>();
  for (const [guid, rawMin] of coverage) {
    const matchId = ctx.matchIdForGuid(guid);
    if (matchId === undefined) continue;
    const dbMin = dbMinElapsedS(db, matchId);
    if (dbMin !== null && dbMin < rawMin) preserved.add(matchId);
  }
  return preserved;
}

export interface RawReplayContext {
  matchIdForGuid(guid: string): number | undefined;
  playerIdForName(matchId: number, name: string): number | null;
}

export function createRawReplayContext(db: Db): RawReplayContext {
  const idOf = new Map<string, number>();
  for (const r of db
    .prepare('SELECT id, match_guid AS guid FROM matches WHERE match_guid IS NOT NULL')
    .all() as { id: number; guid: string }[]) {
    idOf.set(r.guid, r.id);
  }

  const nameCache = new Map<number, Map<string, number>>();
  const playerIdForName = (matchId: number, name: string): number | null => {
    let m = nameCache.get(matchId);
    if (!m) {
      m = new Map();
      for (const row of db
        .prepare(
          `SELECT p.name AS name, p.id AS id FROM players p
           JOIN match_players mp ON mp.player_id = p.id AND mp.match_id = ?`,
        )
        .all(matchId) as { name: string; id: number }[]) {
        m.set(row.name, row.id);
      }
      nameCache.set(matchId, m);
    }
    return m.get(name) ?? null;
  };

  return { matchIdForGuid: (guid) => idOf.get(guid), playerIdForName };
}
