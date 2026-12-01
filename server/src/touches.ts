// server/src/touches.ts
// Extracts touch points (BallHit) from the raw logs into ball_touches. Idempotent
// per match: clears a match's touches before reinserting. Used by the
// backfill-touches.ts script and testable in isolation (takes db + rawDir).
import fs from 'node:fs';
import type { Db } from './db.js';
import { F } from './fields.js';
import { eachRawFile, type RawDiscard } from './raw-files.js';
import { computePreservedMatches, createOpenMatchTracker, createRawReplayContext } from './raw-replay-context.js';

export interface BackfillResult {
  matches: number;
  touches: number;
  // option D of the raw-doesn't-cover-the-start decision: matches where the database
  // already had a stat_events row from BEFORE the earliest point the available raw covers for
  // that guid (same pre-pass as events-rebuild.ts — ball_touches doesn't store its own time, so
  // it uses stat_events's clock as the source, same session/same stream). Omitted (not `0`)
  // when there were none — keeps the older shape for callers that only looked at
  // {matches, touches}.
  preserved?: number;
  // the raws the framer had to throw an unterminated object out of while this pass read them (per file; see
  // raw-files.ts#describeDiscards). Omitted, not `[]`, when there were none, like `preserved`.
  discards?: RawDiscard[];
}

/** Reprocesses data/raw and (re)populates ball_touches for each match with a known guid. */
export function backfillTouches(db: Db, rawDir: string): BackfillResult {
  if (!fs.existsSync(rawDir)) return { matches: 0, touches: 0 };

  const ctx = createRawReplayContext(db);
  // option D: single PRE-PASS, runs BEFORE any DELETE/INSERT — same function and
  // same result events-rebuild.ts uses, for the SAME match (raw-replay-context.ts#
  // computePreservedMatches). This had to be this way: deciding "on the 1st BallHit" (as this
  // file used to do) and "on the 1st message of any type" (as events-rebuild.ts did) are
  // DIFFERENT points of the same pass — they could disagree about the SAME match (finding from the data review).
  const preservedMatches = computePreservedMatches(db, rawDir, ctx);

  const clear = db.prepare('DELETE FROM ball_touches WHERE match_id = ?');
  const ins = db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (?, ?, ?, ?, ?)');
  const cleared = new Set<number>();
  let touches = 0;

  // same root cause elsewhere: "last guid seen" used to let the free-play touch and the
  // podium's (after the final whistle) get attributed to the previous match — live capture
  // records neither, because `onTouch` stops at the `matchId === null` that `endMatch` leaves behind.
  const partidaDaMensagem = createOpenMatchTracker();

  const discarded: RawDiscard[] = [];
  db.transaction(() => {
    for (const { file, msgs, discards, discardedChars } of eachRawFile(db, rawDir)) {
      if (discards > 0) discarded.push({ file, count: discards, chars: discardedChars });
      for (const msg of msgs) {
        const data = F.eventData(msg);
        // one call per MESSAGE, before any filter: this is what sees MatchEnded.
        // (Filtering BallHit first would hide the final whistle from the tracker.)
        const g = partidaDaMensagem(F.eventName(msg), F.matchGuid(data));
        if (F.eventName(msg) !== 'BallHit') continue;
        if (!g) continue;
        const matchIdCatalogado = ctx.matchIdForGuid(g);
        if (matchIdCatalogado === undefined) continue; // uncataloged match (freeplay, etc.)
        if (preservedMatches.has(matchIdCatalogado)) continue; // preserved — neither wiped nor inserted
        const matchId = matchIdCatalogado;
        if (!cleared.has(matchId)) {
          clear.run(matchId);
          cleared.add(matchId);
        }
        const x = F.ballLocationX(data);
        const y = F.ballLocationY(data);
        if (x === undefined || y === undefined) continue;
        const toucher = F.ballHitPlayer(data);
        const team = F.playerTeam(toucher);
        if (team === undefined) continue;
        const name = F.playerName(toucher);
        ins.run(matchId, name ? ctx.playerIdForName(matchId, name) : null, team, x, y);
        touches++;
      }
    }
  })();

  return {
    matches: cleared.size,
    touches,
    ...(preservedMatches.size > 0 ? { preserved: preservedMatches.size } : {}),
    ...(discarded.length > 0 ? { discards: discarded } : {}),
  };
}
