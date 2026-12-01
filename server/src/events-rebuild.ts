// server/src/events-rebuild.ts
// Rebuilds stat_events from the raws with Statfeed Score context metadata
// (t0/t1 before the event, overtime, the goal's last touch). Idempotent per
// match (DELETE + reinsert). The RULES (dedupe of the statfeed 'Goal', replay
// echo, live/dead ball, shot origin, CrossbarHit) don't live here: they're the
// same as live capture's, in stat-event-interpreter.ts. This file is just the
// persistence adapter — parity locked down by test/stat-event-parity.test.ts.
//
// Also runs the CLEAR/CENTER detector (score-delta.ts) over the SAME scan — it
// isn't a second scanner. Per-match `prevScore`/window/rate (score-delta.ts) live
// OUTSIDE the file loop, keyed by match_id: a reconnect (a new TCP session
// mid-match, 10/158 matches in the reference corpus) spreads the same match_guid
// across 2+ raw files, and the detector needs to cross that boundary — hence
// `eachRawFile` (name = epoch ms = chronological order) processing the files in order.
import fs from 'node:fs';
import type { Db } from './db.js';
import { F } from './fields.js';
import { eachRawFile, type RawDiscard } from './raw-files.js';
import { computePreservedMatches, createOpenMatchTracker, createRawReplayContext } from './raw-replay-context.js';
import { interpret, newInterpState, resolveMetadata } from './stat-event-interpreter.js';
import {
  advance,
  flush,
  newScoreDeltaState,
  resumeScoreDeltaState,
  noteAward,
  noteTouch,
  playersFromRaw,
  type ScoreDeltaAward,
  type ScoreDeltaState,
} from './score-delta.js';

export interface RebuildResult {
  matches: number;
  events: number;
  residues: number; // §3.4 — Score credit that didn't decompose into CLEAR/CENTER (health signal, not an event)
  // option D of the raw-doesn't-cover-the-start criterion: matches where the
  // database already had a row from BEFORE the earliest point the available raw covers for
  // that guid. Preserved as they were — go into neither `matches` nor `events`.
  preserved: number;
  // the raws the framer had to throw an unterminated object out of while this pass read them (per file; see
  // raw-files.ts#describeDiscards). Omitted, not `[]`, when there were none: the shape stays what callers already know.
  discards?: RawDiscard[];
}

export function rebuildEvents(db: Db, rawDir: string): RebuildResult {
  if (!fs.existsSync(rawDir)) return { matches: 0, events: 0, residues: 0, preserved: 0 };

  const ctx = createRawReplayContext(db);
  // option D: single PRE-PASS, runs BEFORE any DELETE/INSERT — same function,
  // same result `touches.ts` uses (raw-replay-context.ts#computePreservedMatches). Doesn't
  // depend on `MatchCreated`/`OpenMatchTracker.coberta` (an earlier option used that and
  // failed: a `MatchCreated` from a blip REOPEN is indistinguishable from a real start's).
  const preservedMatches = computePreservedMatches(db, rawDir, ctx);

  // KickoffWon now comes from the interpreter (stat-event-interpreter.ts), just like
  // any other type — the rebuild RECONSTRUCTS, so it needs to clear it like the rest.
  // Excluding it here (an old guard from when only backfill-kickoffs.ts wrote it
  // outside this stream) would duplicate it: the DELETE would preserve the old KickoffWon
  // while the loop below inserts the new one.
  const clear = db.prepare('DELETE FROM stat_events WHERE match_id = ?');
  const ins = db.prepare(
    'INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (?, ?, ?, ?, ?)',
  );
  // shot origin height (uu → meters) alongside the distance: same source (the replay
  // echo), historical basis for the AERIAL badge
  const setShotMeta = db.prepare(
    "UPDATE stat_events SET metadata = json_set(metadata, '$.shotDist', ?, '$.height', ?) WHERE id = ?",
  );
  const cleared = new Set<number>();
  let events = 0;
  let residueCount = 0;
  const ensureCleared = (matchId: number): void => {
    if (cleared.has(matchId)) return;
    clear.run(matchId);
    cleared.add(matchId);
  };

  // per-match score-delta state — survives a raw file change (reconnect)
  const scoreDeltaByMatch = new Map<number, ScoreDeltaState>();
  const scoreDeltaFor = (matchId: number): ScoreDeltaState => {
    let s = scoreDeltaByMatch.get(matchId);
    if (!s) {
      s = newScoreDeltaState();
      scoreDeltaByMatch.set(matchId, s);
    }
    return s;
  };
  // decomposed credit → stat_event, in the SAME format as live capture (recorder.ts#emitScoreDelta).
  // context from the credit ITSELF (c.clock/t0/t1/ot), not the current tick's — the engine only
  // decomposes `lag` ticks after observing it (finding from score-delta.ts's review).
  const gravarDerivados = (matchId: number, commands: ScoreDeltaAward[]): void => {
    for (const c of commands) {
      ins.run(
        matchId,
        ctx.playerIdForName(matchId, c.playerKey),
        c.type,
        c.clock,
        JSON.stringify({
          source: 'derived',
          detector: 'score-delta-v1',
          confidence: c.confidence,
          side: c.side,
          rate: c.rate,
          t0: c.t0,
          t1: c.t1,
          ot: c.ot,
        }),
      );
      events++;
    }
  };

  // "who this message belongs to" stops being "last guid seen" and becomes the
  // OPEN match (raw-replay-context.ts). Stays OUTSIDE the file loop because the match
  // crosses a reconnect — the file changes, the match doesn't.
  const partidaDaMensagem = createOpenMatchTracker();
  // match assigned to the PREVIOUS message — outside the file loop, like the tracker:
  // a file change mid-game (reconnect) isn't a reopen.
  let anterior: string | null = null;

  const discarded: RawDiscard[] = [];
  db.transaction(() => {
    for (const { file, msgs, discards, discardedChars } of eachRawFile(db, rawDir)) {
      if (discards > 0) discarded.push({ file, count: discards, chars: discardedChars });
      let st = newInterpState();
      // only left to detect a guid CHANGE (the `st` reset right below): what decides
      // who a message belongs to now is the open-match tracker.
      let atual: string | null = null;
      let lastGoalRow: number | null = null; // the goal the replay echo will stamp

      for (const msg of msgs) {
        const name = F.eventName(msg);
        const data = F.eventData(msg);
        const guid = F.matchGuid(data);
        if (guid !== undefined && guid !== atual) {
          // a pending kickoff from a previous match in the SAME file (guid change —
          // join-in-progress, or a session that runs two matches together) must not leak
          // into the next match's 1st BallHit (false credit). Resets whatever contaminates
          // the next match: awaitingKickoff (a pending kickoff becomes a false credit),
          // roundScores (RoundStarted's max would never let it drop to the new match's
          // score) and scores: if the new match's 1st event is a RoundStarted (before any
          // UpdateState), the max would reabsorb the previous match's leftover score.
          // clock/inReplay/... stay loose (they resync with no side effect).
          st = { ...st, awaitingKickoff: false, scores: [0, 0], roundScores: [0, 0] };
        }
        if (guid !== undefined) atual = guid;
        const g = partidaDaMensagem(name, guid);

        const matchIdCatalogado = g === null ? undefined : ctx.matchIdForGuid(g);
        // the decision already came ready-made from the pre-pass (`preservedMatches`,
        // above) — this just applies it. A preserved match behaves like "uncataloged" for the
        // rest of the loop: no DELETE, no INSERT, no score-delta state.
        const matchId =
          matchIdCatalogado !== undefined && !preservedMatches.has(matchIdCatalogado) ? matchIdCatalogado : undefined;
        // Match REOPENED (a network blip: `MatchDestroyed` + `MatchCreated` with the SAME guid
        // mid-game). Live capture handles this in
        // `beginMatch` -> `resetMatchAccumulators`; here it's the same resumption, and it
        // matters because the messages in the gap belong to nobody: without
        // resuming, the `prevScore` from before the blip stays valid against the Score
        // afterward, and the game's catch-up (64 → disappears → comes back at 0 → +200 all at
        // once) decomposes into 10 phantom CLEARs.
        if (g !== null && g !== anterior && matchId !== undefined) {
          const s = scoreDeltaByMatch.get(matchId);
          if (s !== undefined) scoreDeltaByMatch.set(matchId, resumeScoreDeltaState(s));
        }
        // ...and the echo's target goal dies with it: `lastGoalRow` points at a row from the
        // PREVIOUS match, and an echo arriving after it closed must not stamp it.
        if (g !== anterior) lastGoalRow = null;
        // The comparison above doesn't catch an ADJACENT REOPEN: closing and reopening the
        // same match in neighboring messages. The tracker's closing is deferred by one
        // message on purpose (MatchEnded itself still belongs to the match), and if the next
        // message already reopens the same guid, `g` holds the same value in both steps and
        // the comparison doesn't fire. Closing the cycle clears the target without relying on that.
        //
        // NUMBERS, corrected and reconfirmed against the same 140 raws — an earlier
        // measurement quoted here ("52 occurrences") was wrong by method: it filled in the
        // `MatchDestroyed`'s missing guid with the last guid seen, which invented pairs. Correct count:
        //   `MatchDestroyed` → adjacent `MatchCreated` pair, any guid ................ 62
        //   with the SAME guid written on both ..................................... 0
        //   where the tracker returns the same value on both passes (which disarms it) ... 0
        //   echoes that stamp right after a MatchEnded or MatchDestroyed ............. 0
        // In other words: this is a LATENT guard, not a fix for measured damage — the
        // corpus rebuild doesn't change a single goal with or without these lines. It stays
        // because the path exists in the code and costs one comparison.
        //
        // Clears on BOTH closing events (closed symmetrically): only the Destroyed one was
        // kept at first because of "10 echoes arrive after MatchEnded". That 10 was the right
        // answer to the wrong question — it counted an echo that APPEARS after the whistle in
        // the byte stream, not one that STAMPS. Simulating the real target, it's 0: by the
        // time the echo arrives, the tracker has already closed (the deferral is ONE
        // message), `g` changed, and the target was already cleared by the comparison above.
        // Clearing on the whistle too is redundant and not destructive — and it covers the
        // back-to-back `MatchEnded`+`MatchCreated` pair, which has the same blind spot
        // (measured: without this, the next echo stamps `shotDist: 80`).
        if (name === 'MatchDestroyed' || name === 'MatchEnded') lastGoalRow = null;
        anterior = g;
        // found during QA (same bug as kickoffs.ts): clear used to only fire inside the
        // commands loop — a cataloged match whose raw produces NO 'record' at all and no
        // score-delta credit (e.g. an instant forfeit, or old orphaned stat_events from a
        // rule that got stricter, like the KickoffWon dead-ball gate) never got the DELETE,
        // and the old garbage stayed forever. Real idempotency is "today's set", including
        // empty — clear fires when the match is FOUND, not when its 1st event is generated.
        if (matchId !== undefined) ensureCleared(matchId);

        const step = interpret(st, name, data);
        st = step.state;

        for (const cmd of step.commands) {
          if (cmd.kind === 'record') {
            if (matchId === undefined) continue; // uncataloged match
            const pname = F.playerName(cmd.player);
            if (pname !== undefined) scoreDeltaByMatch.set(matchId, noteAward(scoreDeltaFor(matchId), pname, cmd.type));
            const metadata = resolveMetadata(cmd.metadata, (n) => ctx.playerIdForName(matchId, n));
            // cmd.scores present (Goal): t0/t1 from the start of the round, not st.scores —
            // which may already include the goal itself (an UpdateState race; parity with
            // recorder.apply). st here has already advanced through this msg's interpret, so
            // the pre-goal score has to come stamped on the command.
            const [t0, t1] = cmd.scores ?? st.scores;
            const r = ins.run(
              matchId,
              pname ? ctx.playerIdForName(matchId, pname) : null,
              cmd.type,
              st.clock,
              JSON.stringify({ ...metadata, t0, t1, ot: st.ot }),
            );
            events++;
            if (cmd.type === 'Goal') lastGoalRow = Number(r.lastInsertRowid);
          } else if (cmd.kind === 'update-goal-metadata') {
            // BELT AND SUSPENDERS, on purpose. The echo's two guards cover
            // DIFFERENT sequences, and neither is redundant with the other:
            //  - the `matchId` check right below catches an echo that arrives with the match
            //    CLOSED (free play after the whistle) — the one that bites in today's corpus;
            //  - clearing `lastGoalRow` on close (above) catches an ADJACENT reopen,
            //    where `matchId` stays defined and the guid doesn't change.
            // Measured, and reconfirmed during QA: with both wired up, the corpus rebuild
            // doesn't change a single goal (2,036 goals in one pass, 2,125 in another, 0
            // differences in both). The second one guards a LATENT path, not a fix for active
            // corruption — it's here because the path exists in the code, and because the
            // only proof available is "doesn't happen in THIS corpus".
            //
            // Found in a later adversarial review, confirmed afterward: the `matchId` check
            // was missing. `interpret` runs for EVERY message — the tracker decides who it
            // belongs to, not whether it gets interpreted —, so a replay echo coming from FREE
            // PLAY reached here and overwrote `shotDist`/`height` on the last recorded goal.
            // And the guid tracker change flipped the target for the worse: before, the free-play goal was
            // also recorded and `lastGoalRow` pointed at IT (the echo corrupted a goal that
            // shouldn't even exist); with the gate, the free-play goal is rejected and
            // `lastGoalRow` stays on the REAL match's goal — the echo started corrupting the
            // right goal instead. Same class of finding as the one that failed the proof piece
            // in an earlier review round: the goal's distance.
            if (matchId !== undefined && cmd.shotDist !== null && lastGoalRow !== null) {
              setShotMeta.run(cmd.shotDist, cmd.height, lastGoalRow);
            }
          } else if (cmd.kind === 'touch') {
            if (matchId === undefined || cmd.x === undefined || cmd.y === undefined) continue;
            const pname = F.playerName(cmd.player);
            const team = F.playerTeam(cmd.player);
            if (pname === undefined || (team !== 0 && team !== 1)) continue;
            scoreDeltaByMatch.set(matchId, noteTouch(scoreDeltaFor(matchId), pname, team, cmd.y));
          }
          // 'goal' belongs to live capture (the replay screen): has no effect here
        }

        // Score residue → CLEAR/CENTER, outside goal replay (§3.3, parity with the recorder)
        if (name === 'UpdateState' && matchId !== undefined && !st.inReplay) {
          const sdCtx = { clock: st.clock, t0: st.scores[0], t1: st.scores[1], ot: st.ot };
          const { state, commands, residues } = advance(scoreDeltaFor(matchId), sdCtx, playersFromRaw(data));
          scoreDeltaByMatch.set(matchId, state);
          // clear already fired when the match was found, above — no need to do it again here
          gravarDerivados(matchId, commands);
          residueCount += residues.length;
        }

        // the final whistle — whatever's left in the queue decomposes HERE, at the
        // same point in the sequence where live capture drains it (recorder.ts#endMatch).
        // Draining only at the end of the file loop would give the same events in a
        // DIFFERENT order, and the parity check (score-delta-parity.test.ts) compares the insertion sequence.
        if (name === 'MatchEnded' && matchId !== undefined) {
          const { state, commands, residues } = flush(scoreDeltaFor(matchId));
          scoreDeltaByMatch.set(matchId, state);
          gravarDerivados(matchId, commands);
          residueCount += residues.length;
        }
      }
    }
  })();

  return { matches: cleared.size, events, residues: residueCount, preserved: preservedMatches.size, ...(discarded.length > 0 ? { discards: discarded } : {}) };
}
