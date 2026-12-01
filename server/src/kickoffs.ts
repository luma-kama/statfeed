// server/src/kickoffs.ts
// Kickoff won (backlog item for the SFS's invisible plays): whoever touches the
// ball first after a RoundStarted. Zero new schema — writes to stat_events
// (type='KickoffWon'). The RULE (1st real BallHit after RoundStarted, outside
// replay) lives in stat-event-interpreter.ts — the SAME one used by recorder.ts (live) and
// events-rebuild.ts (full rebuild). This CLI just filters the 'record' commands of type
// KickoffWon and persists them — reprocesses data/raw without running the full rebuild
// (CLEAR/CENTER etc). Reusing the interpreter is what guarantees parity: same raw ⇒ same
// event, here or live, by construction (not by two implementations kept in sync by hand).
// OUT of the rating by construction: statfeed-score.impactoDe has no `case 'KickoffWon'`, it
// falls through to `default: return 0` — see server/test/kickoffs.test.ts for proof.
import fs from 'node:fs';
import type { Db } from './db.js';
import { F } from './fields.js';
import { eachRawFile, type RawDiscard } from './raw-files.js';
import { computePreservedMatches, createOpenMatchTracker, createRawReplayContext } from './raw-replay-context.js';
import { interpret, newInterpState } from './stat-event-interpreter.js';

export interface KickoffBackfillResult {
  matches: number;
  kickoffs: number;
  // option D of the raw-doesn't-cover-the-start criterion: same guard used elsewhere
  // (raw-replay-context.ts#computePreservedMatches), applied here because the DELETE below is
  // unconditional on FINDING the match — a raw that only covers the tail would erase a KickoffWon
  // already recorded from a more complete raw that retention already removed. Omitted (not `0`)
  // for the same reason as BackfillResult in touches.ts: kickoffs.test.ts has exact, protected
  // `toEqual({matches, kickoffs})` assertions — always including it would break all of them
  // (changing a test to pass, forbidden).
  preserved?: number;
  // the raws the framer had to throw an unterminated object out of while this pass read them (per file; see
  // raw-files.ts#describeDiscards). Omitted, not `[]`, when there were none, for the same reason.
  discards?: RawDiscard[];
}

/**
 * Reprocesses data/raw and (re)populates stat_events(type='KickoffWon') for each match with a
 * known guid. Idempotent per match: clears its KickoffWon rows as soon as it's FOUND during
 * the scan (not just when something new gets inserted), always rebuilds from scratch whatever
 * today's rule derives, including nothing. Safe to run after (or before) a match already
 * captured live, or after a full `backfill:events`: the clear is always by type, never touches
 * the rest. Same chronological scan as events-rebuild.ts (files in order). A guid change
 * within the same file resets ONLY the pending-kickoff window (awaitingKickoff) — the
 * interpreter's other fields (scores/clock/inReplay/...) stay loose between matches in the
 * same file, exactly as events-rebuild.ts has always done for the other types.
 */
export function backfillKickoffs(db: Db, rawDir: string): KickoffBackfillResult {
  if (!fs.existsSync(rawDir)) return { matches: 0, kickoffs: 0 };

  const ctx = createRawReplayContext(db);
  // option D: single PRE-PASS, runs BEFORE any DELETE/INSERT — same function and
  // same result events-rebuild.ts/touches.ts use for the SAME match
  // (raw-replay-context.ts#computePreservedMatches).
  const preservedMatches = computePreservedMatches(db, rawDir, ctx);
  const clear = db.prepare("DELETE FROM stat_events WHERE match_id = ? AND type = 'KickoffWon'");
  const ins = db.prepare('INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (?, ?, ?, ?, ?)');
  // wiped: every cataloged match FOUND during the scan gets the DELETE, even if today's
  // rule derives zero kickoffs from it — the clear used to only fire inside the insert
  // loop, so a match whose only old credits were dead-ball ghosts (a looser rule from
  // before) never got cleaned up — the ghost stayed recorded forever. Real idempotency is
  // "today's set", including empty. cleared: only the ones that RECEIVED a kickoff this
  // run — the `matches` return contract is unchanged.
  const wiped = new Set<number>();
  const cleared = new Set<number>();
  let kickoffs = 0;

  // items 22/23: what decides who a message belongs to is the OPEN match. The `atual` below
  // is only left to detect a guid CHANGE (the `st` reset), which is this file's own
  // logic and not the tracker's.
  const partidaDaMensagem = createOpenMatchTracker();

  const discarded: RawDiscard[] = [];
  db.transaction(() => {
    for (const { file, msgs, discards, discardedChars } of eachRawFile(db, rawDir)) {
      if (discards > 0) discarded.push({ file, count: discards, chars: discardedChars });
      let st = newInterpState();
      let atual: string | null = null; // only for the `st` reset on a guid change
      for (const msg of msgs) {
        const name = F.eventName(msg);
        const data = F.eventData(msg);
        const guid = F.matchGuid(data);
        if (guid !== undefined && guid !== atual) {
          // guid change within the SAME file (join-in-progress: a new match whose 1st event
          // seen isn't RoundStarted, or a session that runs two matches together) — the
          // previous match's pending kickoff must NOT leak into the next match's 1st BallHit
          // (false credit). A real RoundStarted reopens the window on its own.
          st = { ...st, awaitingKickoff: false };
        }
        if (guid !== undefined) atual = guid;
        const g = partidaDaMensagem(name, guid);
        const matchIdCatalogado = g ? ctx.matchIdForGuid(g) : undefined;
        // a preserved match behaves like "uncataloged" for the rest of the loop —
        // no DELETE, no INSERT (same treatment as events-rebuild.ts/touches.ts).
        const matchId =
          matchIdCatalogado !== undefined && !preservedMatches.has(matchIdCatalogado) ? matchIdCatalogado : undefined;
        if (matchId !== undefined && !wiped.has(matchId)) {
          clear.run(matchId);
          wiped.add(matchId);
        }

        const step = interpret(st, name, data);
        st = step.state;

        for (const cmd of step.commands) {
          if (cmd.kind !== 'record' || cmd.type !== 'KickoffWon') continue;
          if (matchId === undefined) continue; // uncataloged match (freeplay, etc.)
          const playerName = F.playerName(cmd.player);
          const playerId = playerName ? ctx.playerIdForName(matchId, playerName) : null;
          // same metadata shape as the live/rebuild path (t0/t1/ot from the interpreter's
          // context) — '{}' here used to degrade what live capture had already recorded
          // whenever the CLI reprocesses on top of it.
          const metadata = JSON.stringify({ t0: st.scores[0], t1: st.scores[1], ot: st.ot });
          ins.run(matchId, playerId, 'KickoffWon', st.clock, metadata);
          cleared.add(matchId);
          kickoffs++;
        }
      }
    }
  })();

  return {
    matches: cleared.size,
    kickoffs,
    ...(preservedMatches.size > 0 ? { preserved: preservedMatches.size } : {}),
    ...(discarded.length > 0 ? { discards: discarded } : {}),
  };
}
