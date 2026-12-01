// server/src/tournament.ts
// Simulated Tournament.
// The mother rule: "turn the tournament off → every displayed number stays
// identical" — this module only READS matches/match_players (its own eligibility query in
// `loadTournamentMatches`, see its comment — NOT stats.myMatches: my own abandonment
// needs to be visible to the fold even when countsAsMatch would filter it out of the general stats)
// and writes ONE row of its own (tournament_runs) on closure + the signaling cursor.
// NEVER writes to matches/match_players/stat_events.
import type { Db } from './db.js';
import { countsAsMatch } from './derived.js';
import { OWNER_MATCH_CTE, OWNER_PROFILE_IDS_SQL } from './owner.js';

// ---- Real-world format (how RL tournaments are actually run) ----
// R1/R2/quarterfinals as single games; semi/final as best-of-3 (first to 2). Official Second
// Chance: losing R1 doesn't eliminate the first time, R1 restarts with the `usedSecondChance` stamp.
export type RoundId = 'R1' | 'R2' | 'QF' | 'SF' | 'F';
export interface RoundRule { round: RoundId; format: 'single' | 'md3' }

// Hardcoded literal array (YAGNI — only gets abstracted into a framework on
// the 2nd real side quest, e.g. T6 "boss run").
export const DEFAULT_RULESET: RoundRule[] = [
  { round: 'R1', format: 'single' },
  { round: 'R2', format: 'single' },
  { round: 'QF', format: 'single' },
  { round: 'SF', format: 'md3' },
  { round: 'F', format: 'md3' },
];

// Lifecycle: its OWN gap in hours — a level-1 decision recorded in an internal
// decision from Aug 13 about the tournament gap's expiration (neither derived.SESSION_GAP_MS's
// 60min, nor forever). 6h = a full day's worth of slack without turning into a notebook to track.
export const TOURNAMENT_GAP_HOURS = 6;
export const TOURNAMENT_GAP_MS = TOURNAMENT_GAP_HOURS * 60 * 60 * 1000;

export type TournamentStatus = 'em_andamento' | 'campeao' | 'eliminado' | 'expirada';
// What the LAST match processed by the fold caused — this is what the WS 'tournament-advance'
// event hangs on (recorder.ts). 'expirada' never generates an event: it dies quietly, by construction.
export type LastEvent = 'none' | 'advance' | 'segunda_chance' | 'eliminado' | 'campeao';

/** A real match eligible for the tournament (see `loadTournamentMatches` for the criterion —
 * it's NOT the same as countsAsMatch), in the minimal shape the fold needs — no
 * name/opponent here (the fold stays blind to names on purpose; whoever needs a name
 * looks it up by matchId later, in a batch — see `opponentNamesBatch`/`roundsView`). */
export interface TournamentMatchInput {
  id: number;
  startedAt: string;
  outcome: 'win' | 'loss';
  endedReason: string | null; // 'ended' | 'forfeit' | 'abandoned' | null
}

/** A processed match, tagged with the round it counted toward (a pending item: "opponent
 * PER ROUND" — the fold knows the round, whoever knows the
 * opponent's NAME is the wrapper with db access, see `roundsView`). */
export interface RoundMatch { matchId: number; round: RoundId; endedReason: string | null }

export interface TournamentProgress {
  status: TournamentStatus;
  round: RoundId;
  seriesScore: { mine: number; theirs: number };
  gamesPlayed: number;
  usedSecondChance: boolean;
  lastMatchId: number | null;
  lastEvent: LastEvent;
  history: RoundMatch[];
}

/**
 * Pure fold: A SINGLE PASS over `matches` (chronological order — the same order
 * `myMatches` returns). `startedAt` is the run's start (used when `matches` is empty,
 * to know how long the run has been "stopped"); `nowMs` only comes in to decide expiration
 * from inactivity — injectable for tests, production uses `Date.now()`.
 */
export function tournamentProgress(
  matches: TournamentMatchInput[],
  startedAt: string,
  ruleset: RoundRule[] = DEFAULT_RULESET,
  nowMs: number = Date.now(),
): TournamentProgress {
  let roundIdx = 0;
  let mine = 0;
  let theirs = 0;
  let gamesPlayed = 0;
  let usedSecondChance = false;
  let lastMatchId: number | null = null;
  let status: TournamentStatus = 'em_andamento';
  let lastEvent: LastEvent = 'none';
  // Activity pointer: starts at the run's beginning and walks forward to each
  // PROCESSED match's startedAt — this is what we measure the gap AGAINST, not just against
  // "now" at the end (finding (c) from adversarial QA T1/T2: comparing only the last match to now
  // lets a 6h+ gap slip through HIDDEN in the middle of the run, if the most recent match
  // is recent enough). Any CONSECUTIVE gap above the cap kills the run right there —
  // matches after the gap don't bring it back to life.
  let lastActivity = startedAt;
  // The round of each PROCESSED match, in order — a pending item ("opponent
  // PER ROUND", not just the final's). ruleset[roundIdx] at the moment of the push is the ACTIVE
  // round when the match happened (before any advance/second-chance/elimination that
  // IT ITSELF causes) — also includes forfeit/abandoned games, to label the W.O.
  const history: RoundMatch[] = [];

  for (const m of matches) {
    if (Date.parse(m.startedAt) - Date.parse(lastActivity) > TOURNAMENT_GAP_MS) {
      status = 'expirada';
      lastEvent = 'none'; // dies QUIETLY — never fires a WS event
      break;
    }
    lastActivity = m.startedAt;
    gamesPlayed++;
    lastMatchId = m.id;
    history.push({ matchId: m.id, round: ruleset[roundIdx].round, endedReason: m.endedReason });
    // Non-negotiable anti-leaver rule: my own abandonment/forfeit eliminates on the
    // spot — ONE comparison, never becomes a "series loss" subject to Second Chance/best-of-3
    // (leaving the game can never be advantageous, not even "just" falling back to a normal loss's treatment).
    if (m.endedReason === 'forfeit' || m.endedReason === 'abandoned') {
      status = 'eliminado';
      lastEvent = 'eliminado';
      break;
    }
    const rule = ruleset[roundIdx];
    if (m.outcome === 'win') {
      mine++;
      if (rule.format === 'single' || mine >= 2) {
        if (roundIdx === ruleset.length - 1) {
          status = 'campeao';
          lastEvent = 'campeao';
          break;
        }
        roundIdx++;
        mine = 0;
        theirs = 0;
        lastEvent = 'advance';
      } else {
        lastEvent = 'none'; // best-of-3, 1-0: the series is still open
      }
    } else {
      theirs++;
      if (rule.format === 'single' || theirs >= 2) {
        if (rule.round === 'R1' && !usedSecondChance) {
          usedSecondChance = true;
          mine = 0;
          theirs = 0;
          lastEvent = 'segunda_chance'; // restarts R1 with the stamp, the run continues
        } else {
          status = 'eliminado';
          lastEvent = 'eliminado';
          break;
        }
      } else {
        lastEvent = 'none';
      }
    }
  }

  if (status === 'em_andamento' && nowMs - Date.parse(lastActivity) > TOURNAMENT_GAP_MS) {
    status = 'expirada';
    lastEvent = 'none'; // dies QUIETLY — never fires a WS event
  }

  return { status, round: ruleset[roundIdx].round, seriesScore: { mine, theirs }, gamesPlayed, usedSecondChance, lastMatchId, lastEvent, history };
}

interface EligibilityRow {
  id: number; startedAt: string; endedAt: string; endedReason: string | null;
  guid: string | null; team: number | null; t0: number; t1: number;
}

/**
 * The tournament's OWN eligibility query — deliberately does NOT use myMatches/
 * countsAsMatch. Finding from adversarial QA T1/T2 (pending item a): `countsAsMatch` excludes
 * a tied match or one under 1min of wall time — exactly the shape an Alt+F4
 * in the first 60s, or on a scoreline still 0-0, produces (`ended_reason='abandoned'`, see
 * recorder.ts::abandonOpenMatch). Since `myMatches` applied the SAME filter that classifies
 * the abandonment, those matches were structurally invisible to the fold — the "my own abandonment
 * ALWAYS eliminates" promise failed exactly in the case it exists to catch.
 * Direction decision (level 1): keep the promise and open a dedicated query here, without touching
 * `countsAsMatch` (full rationale in an internal decision from Aug 14 about tournament
 * abandonment eligibility).
 *
 * What THIS query catches that `countsAsMatch` wouldn't: any match with a real guid
 * (not freeplay/menu) that closed as `forfeit` or `abandoned` — it goes in unconditionally,
 * even tied or under 1 minute of wall-clock duration.
 * What it deliberately does NOT catch: matches with no guid (freeplay/menu, never a
 * real match — `abandonOpenMatch` also stamps these as `abandoned`, but they aren't
 * the "I left the tournament" this rule wants to punish) and matches still open
 * (`ended_at IS NULL`). `ended` matches (or with no `ended_reason`, pre-migration history)
 * follow the usual rule (`countsAsMatch`) — they only go in decided, with a minimum duration.
 *
 * `beforeIso` (optional, exclusive) limits the query to matches BEFORE that timestamp — used
 * only when recomputing the history of a run that's already CLOSED (`state()`), so matches
 * played after the closure don't leak into the `rounds` of a run that's already over (an active run
 * never passes this: only one `em_andamento` run exists at a time, so there's nothing to leak).
 *
 * LEFT JOIN on match_players (a pending item, QA T3/T4): an INSTANT abandonment
 * — Alt+F4 before the 1st UpdateState — closes the match with NO row at all in match_players
 * for me (the table is only populated in `recorder.ts::upsertPlayers`, called on every
 * UpdateState tick — no tick, no row). The old INNER JOIN made the whole row disappear: the
 * "my own abandonment ALWAYS eliminates" promise failed again, in exactly the fastest possible
 * way to leave. `team` comes out NULL in this case — harmless for the forfeit/abandoned branch
 * (outcome isn't read there, see the comment below).
 */
export function loadTournamentMatches(db: Db, startedAt: string, beforeIso?: string): TournamentMatchInput[] {
  const rows = db
    .prepare(
      // The DOOR stays: without a confirmed profile there are zero rows (zero state untouched; a bare
      // LEFT JOIN would let every W.O. of the database into a run with no Owner). With an Owner, ONE row
      // per match — LEFT JOIN on the match's titular (a join straight on the profiles would give each
      // match one row PER profile, and a W.O. would enter the bracket twice).
      `WITH ${OWNER_MATCH_CTE}
       SELECT m.id AS id, m.started_at AS startedAt, m.ended_at AS endedAt, m.ended_reason AS endedReason,
              m.match_guid AS guid, mp.team AS team, m.team0_score AS t0, m.team1_score AS t1
       FROM matches m
       LEFT JOIN owner_match om ON om.match_id = m.id
       LEFT JOIN match_players mp ON mp.match_id = m.id AND mp.player_id = om.player_id
       WHERE EXISTS (${OWNER_PROFILE_IDS_SQL})
         AND m.match_guid IS NOT NULL AND m.ended_at IS NOT NULL AND m.started_at >= ?
       ${beforeIso ? 'AND m.started_at < ?' : ''}
       ORDER BY m.started_at`,
    )
    .all(...(beforeIso ? [startedAt, beforeIso] : [startedAt])) as EligibilityRow[];

  const out: TournamentMatchInput[] = [];
  for (const r of rows) {
    const myScore = r.team === 0 ? r.t0 : r.t1;
    const theirScore = r.team === 0 ? r.t1 : r.t0;
    if (r.endedReason === 'forfeit' || r.endedReason === 'abandoned') {
      // my-own-abandonment-ALWAYS-eliminates: goes in unconditionally, even without match_players
      // (team NULL — instant abandonment). outcome only exists to satisfy the type — the
      // fold branches on endedReason before ever looking at it.
      out.push({ id: r.id, startedAt: r.startedAt, outcome: myScore >= theirScore ? 'win' : 'loss', endedReason: r.endedReason });
      continue;
    }
    if (r.team === null) continue; // no match_players and not an abandonment: shouldn't happen (a decided match always had a tick) — nothing to judge here
    if (!countsAsMatch({ guid: r.guid, startedAt: r.startedAt, endedAt: r.endedAt, t0: r.t0, t1: r.t1 })) continue;
    out.push({ id: r.id, startedAt: r.startedAt, outcome: myScore > theirScore ? 'win' : 'loss', endedReason: r.endedReason });
  }
  return out;
}

/** OPPONENT team names for every match, in ONE query for the whole batch (allergic to
 * N+1: `rounds` needs this for up to 9 matches per run — a loop of 9 SELECTs would be N+1
 * in plain sight). `mine` is a self-join on match_players to find my team WITHOUT a
 * per-row correlated subquery. A match with NO row at all in match_players (instant
 * abandonment, pending item (i)) simply doesn't show up in the map — `.get() ?? []` covers it. */
function opponentNamesBatch(db: Db, matchIds: number[]): Map<number, string[]> {
  const out = new Map<number, string[]>();
  if (matchIds.length === 0) return out;
  const ph = matchIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `WITH ${OWNER_MATCH_CTE}
       SELECT mp.match_id AS matchId, p.name AS name
       FROM match_players mp
       JOIN players p ON p.id = mp.player_id
       JOIN owner_match om ON om.match_id = mp.match_id
       JOIN match_players mine ON mine.match_id = mp.match_id AND mine.player_id = om.player_id
       WHERE mp.match_id IN (${ph}) AND mp.team != mine.team`,
    )
    .all(...matchIds) as { matchId: number; name: string }[];
  for (const r of rows) {
    (out.get(r.matchId) ?? out.set(r.matchId, []).get(r.matchId)!).push(r.name);
  }
  return out;
}

/** OPPONENT team names for a single match — used on closure ("final's opponent
 * via the last match's match_players"). Zero new fields. */
function opponentNames(db: Db, matchId: number): string[] {
  return opponentNamesBatch(db, [matchId]).get(matchId) ?? [];
}

/** The view's `rounds` (a pending item): opponent PER ROUND + each match's
 * `endedReason`, not just the decisive/final one's. One batched query for the names, zero N+1. */
function roundsView(db: Db, history: RoundMatch[]): TournamentView['rounds'] {
  const names = opponentNamesBatch(db, history.map((h) => h.matchId));
  return history.map((h) => ({ round: h.round, matchId: h.matchId, opponent: names.get(h.matchId) ?? [], endedReason: h.endedReason }));
}

// ---- Minimal persistence (tournament_runs — db.ts's SCHEMA) ----

export interface TournamentRun {
  id: number;
  startedAt: string;
  ruleset: RoundRule[];
  status: TournamentStatus | 'abandonada';
  closedAt: string | null;
  gamesPlayed: number | null;
  finalOpponent: string[] | null;
  // cursor for the last match already signaled via WS (QA T1/T2 pending item b): without this,
  // reopening the same match (same guid, reconnection/simulator's `--loop`) and reprocessing
  // endMatch would re-emit 'tournament-advance' to the HUD for the SAME advance — see advanceSignal.
  lastSignaledMatchId: number | null;
}

function rowToRun(r: {
  id: number; started_at: string; ruleset: string; status: string;
  closed_at: string | null; games_played: number | null; final_opponent: string | null;
  last_signaled_match_id: number | null;
}): TournamentRun {
  return {
    id: r.id,
    startedAt: r.started_at,
    ruleset: JSON.parse(r.ruleset) as RoundRule[],
    status: r.status as TournamentRun['status'],
    closedAt: r.closed_at,
    gamesPlayed: r.games_played,
    finalOpponent: r.final_opponent ? (JSON.parse(r.final_opponent) as string[]) : null,
    lastSignaledMatchId: r.last_signaled_match_id,
  };
}

/** The most recent run (open or closed) — it's the only one that matters for the screen; T1 doesn't
 * ask for a list/history (YAGNI, see the concurrency decision). */
function latestRun(db: Db): TournamentRun | undefined {
  const row = db
    .prepare(
      `SELECT id, started_at, ruleset, status, closed_at, games_played, final_opponent, last_signaled_match_id
       FROM tournament_runs ORDER BY id DESC LIMIT 1`,
    )
    .get() as
    | {
        id: number; started_at: string; ruleset: string; status: string; closed_at: string | null;
        games_played: number | null; final_opponent: string | null; last_signaled_match_id: number | null;
      }
    | undefined;
  return row ? rowToRun(row) : undefined;
}

function closeRun(db: Db, id: number, status: 'campeao' | 'eliminado' | 'abandonada', gamesPlayed: number, closedAt: string, finalOpponent: string[] | null): void {
  db.prepare('UPDATE tournament_runs SET status = ?, closed_at = ?, games_played = ?, final_opponent = ? WHERE id = ?')
    .run(status, closedAt, gamesPlayed, finalOpponent ? JSON.stringify(finalOpponent) : null, id);
}

function markSignaled(db: Db, runId: number, matchId: number): void {
  db.prepare('UPDATE tournament_runs SET last_signaled_match_id = ? WHERE id = ?').run(matchId, runId);
}

/** Fold + eligibility query together — used by state/advanceSignal/abandonRun, which
 * used to repeat the same pair of calls 3x (DRY; none of them needs to know HOW the
 * progress gets built, only the result).
 *
 * `run.closedAt` becomes the query's (exclusive) ceiling once the run has closed: without this,
 * recomputing the fold of a CLOSED run to build `rounds` (state(), below) would leak matches played
 * AFTER the closure (e.g.: abandoned the tournament and kept playing ranked without starting a new one)
 * into the history of a run that's already over. A run still `em_andamento` has no ceiling (closedAt
 * null) — there was never anything to leak there: only one active run exists at a time (guarded by
 * `startRun`), so everything after `startedAt` IS its own, until it itself ends. */
function progressOf(db: Db, run: TournamentRun, nowMs: number): TournamentProgress {
  return tournamentProgress(loadTournamentMatches(db, run.startedAt, run.closedAt ?? undefined), run.startedAt, run.ruleset, nowMs);
}

export interface TournamentView {
  status: TournamentStatus | 'abandonada' | 'nenhuma';
  round: RoundId | null;
  seriesScore: { mine: number; theirs: number } | null;
  gamesPlayed: number | null;
  usedSecondChance: boolean;
  startedAt: string | null;
  closedAt: string | null;
  finalOpponent: string[] | null;
  lastEvent: LastEvent;
  // A pending item (QA T3/T4): opponent PER ROUND (not just the final's) +
  // each match's `endedReason` (W.O. label when forfeit/abandoned). The frontend will consume it
  // later — this payload only adds a field, nothing existing changes shape.
  rounds: { round: RoundId; matchId: number; opponent: string[]; endedReason: string | null }[];
}

const EMPTY_VIEW: TournamentView = {
  status: 'nenhuma', round: null, seriesScore: null, gamesPlayed: null, usedSecondChance: false,
  startedAt: null, closedAt: null, finalOpponent: null, lastEvent: 'none', rounds: [],
};

/**
 * State derived from the most recent run — GET /api/tournament and the WS hook both go
 * through here. Closure is append-only: if the run is already closed, the "result"
 * fields (status/gamesPlayed/finalOpponent) come from the FROZEN record, never reprocessed — only
 * `rounds` recomputes the fold (pure and deterministic: the same matches within `progressOf`'s
 * ceiling always give the same history, there's nothing to spoil). If it's not closed and
 * the fold just reached a terminal state (champion/eliminated), it closes now (1 write,
 * the only new one).
 */
export function state(db: Db, nowMs: number = Date.now()): TournamentView {
  const run = latestRun(db);
  if (!run) return EMPTY_VIEW;
  if (run.closedAt) {
    const rounds = roundsView(db, progressOf(db, run, nowMs).history);
    return { status: run.status, round: null, seriesScore: null, gamesPlayed: run.gamesPlayed, usedSecondChance: false, startedAt: run.startedAt, closedAt: run.closedAt, finalOpponent: run.finalOpponent, lastEvent: 'none', rounds };
  }
  const progress = progressOf(db, run, nowMs);
  const rounds = roundsView(db, progress.history);
  if (progress.status === 'campeao' || progress.status === 'eliminado') {
    const closedAt = new Date(nowMs).toISOString();
    const finalOpponent = progress.lastMatchId !== null ? opponentNames(db, progress.lastMatchId) : null;
    closeRun(db, run.id, progress.status, progress.gamesPlayed, closedAt, finalOpponent);
    return { status: progress.status, round: progress.round, seriesScore: progress.seriesScore, gamesPlayed: progress.gamesPlayed, usedSecondChance: progress.usedSecondChance, startedAt: run.startedAt, closedAt, finalOpponent, lastEvent: progress.lastEvent, rounds };
  }
  return { status: progress.status, round: progress.round, seriesScore: progress.seriesScore, gamesPlayed: progress.gamesPlayed, usedSecondChance: progress.usedSecondChance, startedAt: run.startedAt, closedAt: null, finalOpponent: null, lastEvent: progress.lastEvent, rounds };
}

export interface TournamentError { error: string; code: string }

/** An explicit commitment: the start is ALWAYS 0-0, never retroactive. Blocks if
 * a run is already `em_andamento` — a level-1 decision recorded in an internal decision
 * from Aug 13 about tournament abandonment concurrency. */
export function startRun(db: Db, nowIso: string, ruleset: RoundRule[] = DEFAULT_RULESET): TournamentRun | TournamentError {
  if (state(db, Date.parse(nowIso)).status === 'em_andamento') {
    return { error: 'a tournament is already in progress', code: 'tournament_already_active' };
  }
  const id = Number(
    db.prepare('INSERT INTO tournament_runs (started_at, ruleset, status) VALUES (?, ?, ?)').run(nowIso, JSON.stringify(ruleset), 'em_andamento').lastInsertRowid,
  );
  return { id, startedAt: nowIso, ruleset, status: 'em_andamento', closedAt: null, gamesPlayed: null, finalOpponent: null, lastSignaledMatchId: null };
}

/** Closes the active run by the player's own choice. If the fold had already decided champion/eliminated
 * on its own (the decisive game happened and nobody had called GET to close it yet), it respects
 * the real result — abandoning never overwrites a result that already happened. */
export function abandonRun(db: Db, nowIso: string): TournamentRun | TournamentError {
  const run = latestRun(db);
  if (!run || run.closedAt) return { error: 'no tournament in progress', code: 'tournament_not_active' };
  const progress = progressOf(db, run, Date.parse(nowIso));
  if (progress.status === 'campeao' || progress.status === 'eliminado') {
    const finalOpponent = progress.lastMatchId !== null ? opponentNames(db, progress.lastMatchId) : null;
    closeRun(db, run.id, progress.status, progress.gamesPlayed, nowIso, finalOpponent);
  } else {
    closeRun(db, run.id, 'abandonada', progress.gamesPlayed, nowIso, null);
  }
  return latestRun(db)!;
}

/** Called by the recorder right after a match closes (endMatch) — a ONE-SHOT advance
 * signal for the HUD (T3, advance scene; the same pattern as emit('goal')). null if there's no active
 * run, or if the last game didn't change anything visible (round in progress, run already closed, expired).
 *
 * Anti-reemission cursor (QA T1/T2 pending item b): champion/eliminated were already protected
 * for free by the append-only closure (closeRun only writes once; the 2nd call finds
 * `run.closedAt` already set and exits right there, in the top guard). The gap was the
 * NON-terminal event ('advance'/'segunda_chance') — the run stays `em_andamento`, so
 * `state()`/`progressOf` recomputed from scratch on every call, and reopening the SAME match
 * (same guid — a reconnection or the simulator's `--loop`, see recorder.ts::beginMatch) would fire
 * `endMatch` again for a game that had already advanced, re-emitting the same signal to the HUD.
 * `last_signaled_match_id` records how far we've already signaled; reprocessing the same `lastMatchId`
 * becomes a no-op here, without touching the result (the fold itself stays pure/idempotent).
 */
export function advanceSignal(db: Db, nowMs: number = Date.now()): { round: RoundId; seriesScore: { mine: number; theirs: number }; status: TournamentStatus; event: LastEvent } | null {
  const run = latestRun(db);
  if (!run || run.closedAt) return null;
  const progress = progressOf(db, run, nowMs);
  if (progress.lastEvent === 'none') return null; // round in progress, or expired quietly
  if (progress.lastMatchId !== null && progress.lastMatchId === run.lastSignaledMatchId) return null; // already signaled
  if (progress.lastMatchId !== null) markSignaled(db, run.id, progress.lastMatchId);
  if (progress.status === 'campeao' || progress.status === 'eliminado') {
    const closedAt = new Date(nowMs).toISOString();
    const finalOpponent = progress.lastMatchId !== null ? opponentNames(db, progress.lastMatchId) : null;
    closeRun(db, run.id, progress.status, progress.gamesPlayed, closedAt, finalOpponent);
  }
  return { round: progress.round, seriesScore: progress.seriesScore, status: progress.status, event: progress.lastEvent };
}
