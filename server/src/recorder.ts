// server/src/recorder.ts
import { EventEmitter } from 'node:events';
import type { Db } from './db.js';
import { F } from './fields.js';
import { alavancaGol, liveNota } from './statfeed-score.js';
import { SFS_VERSION } from './statfeed-score-config.js';
import { OWNER_MATCH_CTE, OWNER_PROFILE_IDS_SQL, ownerInMatch, ownerProfiles, ownerResult } from './owner.js';
import {
  type Decay,
  type Poss,
  emptyDecay,
  emptyPoss,
  decayAdd,
  pressureOf,
  possAdd,
  possOf,
  boostDelta,
  countsAsMatch,
  currentSessionSlice,
  SESSION_GAP_MS,
} from './derived.js';
import { nextPhase, type HudPhase, type MachineEvent } from './machine.js';
import { freezeMatchNotas, loadSfsEvents, matchBrokenRecords, matchNotas, matchRatings, matchRawImpact, notaMinutes, periodStats } from './stats.js';
import { ledgerOf, matchStartMs, type LedgerRosterEntry } from './sfs-ledger.js';
import { advanceSignal } from './tournament.js';
import {
  type Cmd,
  type InterpState,
  interpret,
  newInterpState,
  resetMatchState,
  resolveMetadata,
} from './stat-event-interpreter.js';
import {
  advance,
  flush,
  newScoreDeltaState,
  noteAward,
  resumeScoreDeltaState,
  noteTouch,
  playersFromRaw,
  type ScoreDeltaAward,
  type ScoreDeltaResidue,
  type ScoreDeltaState,
} from './score-delta.js';
import { SHADOW_TYPES } from '../../shared/event-visibility.js';
import type { BrokenRecord, PlayerScore } from '../../shared/dto.js';

const PRESSURE_HALF_LIFE_MS = 10_000; // half-life of the territorial pressure decay
const REGULATION_SECONDS = 300; // RL's regulation time: the clock counts DOWN from 300 to 0 (sfs-live-steps.ts uses the same constant, a local copy — YAGNI to cross-import for a single number)
// W.O. threshold, in seconds of game clock remaining at MatchEnded.
// NOT a new number — there was already prior byte-for-byte investigation: 4
// real matches with a lopsided score and an early end were reconstructed against 2
// controls, straight from the raw — the opponent's roster disappears from Players[] and
// the clock "freezes" and jumps to 0 at MatchEnded, without the normal ClockUpdatedSeconds
// ticks. Running the rule against the database's 179 verifiable 'ended' matches: final
// clock ≤5s → natural end (81); >5s → early cutoff (75), validated by hand on 7 (5
// positive + 2 control, 0 contradictions). This confirms it again, now against 4
// anchor cases from that SAME recorded session: one match (clock=5, NORMAL END — the
// last play was an AerialGoal grazing the crossbar 5s before the end) and another
// (clock=0, normal end) against two others (clock=38 and clock=61), both showing a real
// "WINNER BY FORFEIT" on screen. An earlier proposal suggested "final clock > 0"; that
// would be a FALSE POSITIVE on the clock=5 case — the distribution of the production
// database's 175 'ended'/no-OT/different-score matches has no clean step near 0 (79 at
// clock=0, only 6 at clock=1, but then a continuous trail with no gap) — the
// "granularity risk" (the last sampled tick landing on clock=1) was optimistic; the real
// messaging gap near the final whistle reaches about 5s without being an abandonment,
// exactly what the earlier investigation had already measured. >5s is the cutoff with
// real evidence on both sides (5 normal, 38/61 W.O.) — not a new number invented for this.
const WALKOVER_CLOCK_THRESHOLD_S = 5;

// SHADOW: the decision of "which type gets no live feed" lives in
// shared/event-visibility.ts (SHADOW_TYPES), not here anymore — CenterBall came OUT of
// the shadow list and the real list is empty today; the consult site below
// (processScoreDelta) stays ready for the next type that's born shadowed.

export interface SessionSummary {
  wins: number;
  losses: number;
  streak: number; // +N wins in a row, -N losses in a row, 0 mixed
  form: string[]; // recent matches: 'V' | 'D' (most recent first)
  goalDiff: number;
  mvps: number;
  avgRating: number; // average Statfeed Score of "me" in the session (0 with no data)
  since: string | null; // ISO of the session's 1st match; the frontend derives "how long ago"
}
const EMPTY_SESSION: SessionSummary = {
  wins: 0,
  losses: 0,
  streak: 0,
  form: [],
  goalDiff: 0,
  mvps: 0,
  avgRating: 0,
  since: null,
};

/** Most recent goal, for the HUD's replay screen (coordinates in uu; 1 uu = 1 cm). */
export interface LastGoal {
  playerName: string | null;
  team: number | null;
  speedKmh: number | null;
  shotFrom: { x: number; y: number; z: number } | null; // last BallHit BY THE SCORER before the goal
  via: { x: number; y: number; z: number; team: number | null }[]; // real touches between shotFrom and the goal (crossbar included, team null); [] if none
  impact: { x: number; y: number; z: number } | null; // where it crossed the line (arrives with the replay echo)
  speedRecord: boolean; // my goal above the historical speed PB (badge on the goal screen)
  distRecord: boolean; // same for distance — only confirmable at the echo (distance needs the impact)
  wallClock: number;
}

/**
 * Match state machine. Consumes normalized messages from the Collector
 * and writes to SQLite. Emits events to the WebSocket hub:
 *  'live'        — snapshot for the HUD. `myRating` is the live rating of the Owner's TITULAR in the open match and is
 *                    `null` whenever no confirmed profile is on the field yet: in the lobby/intro frames (names only, no
 *                    PrimaryId, `match_players` still empty), for a spectator, or with no Owner at all. It used to be
 *                    `liveNota(0, min)` there (a rating for someone not playing); the first frame where the Owner
 *                    shows up BY ID already carries a number.
 *  'feed'        — event feed item
 *  'match-ended' — { result, team0, team1, scores: [{ name, team, rating, score, goals,
 *                    assists, saves, shots, touches, demos, mvp, isMe }] } — stats on the same row
 *                    as the podium (server-side join, see endMatch). `mvp` is RL's REAL MVP (statfeed,
 *                    `stat_events type='MVP'` — NOT `match_players.mvp`, always 0, see
 *                    the Stats API's internal inventory). `isMe` is true ONLY on the row of the match's titular (the
 *                    Owner's oldest confirmed profile in it; see owner.ts) — the records/careerMvps below are the USER's,
 *                    never another player's, even when THAT player is the real MVP. Also carries `brokenRecords?:
 *                    BrokenRecord[]` (personal records THIS match broke/tied, see
 *                    stats.ts#matchBrokenRecords — omitted, not [], when empty) and
 *                    `careerMvps: number` (career MVP total INCLUDING this match, podium
 *                    revamp 2026-09-26 — sent here instead of trusted from a later
 *                    /api/hud/summary fetch, an order this module doesn't control)
 *  'reencontro'  — history in common with a player
 *  'status'      — { phase: 'menu' | 'match' }
 *  'tournament-advance' — { round, seriesScore, status, event } when the Simulated Tournament
 *                    (tournament.ts) changes round/eliminates/crowns at the end of this match
 */
/**
 * W/L from the point of view of the Owner in THIS match — the titular (`owner.ts`), with no
 * `this`: the boot scan (boot-recover.ts) needs the same math and has no instance at all — the
 * process that opened the match died in the outage. The rule is `ownerResult`'s; this export
 * keeps its name and signature for its two callers.
 */
export function deriveResultOf(db: Db, matchId: number, t0: number, t1: number): string | null {
  return ownerResult(db, matchId, t0, t1);
}

/**
 * Closes ONE match that was left open, by the abandonment rule — the house's ONLY rule for
 * "match with no final whistle". Two callers: the live Recorder (`abandonOpenMatch`, which has
 * the state in memory) and the boot scan (`boot-recover.ts`), which has no `this` at all
 * because the process that opened the row died. Duplicating the rule there is exactly how
 * you get divergence between live capture and a recovery six months later.
 *
 * `endedAt` comes from the caller ON PURPOSE: live it's `now()`; at boot it's the raw's
 * mtime — with `now()`, a three-day-old orphan would become a `forfeit`, i.e. a loss that
 * never happened. `otMaxSeconds` is null when nobody knows (boot): the OT peak only
 * existed in the dead process's memory.
 *
 * Returns the `ended_reason` recorded, or null if the match was already closed.
 */
export function abandonMatch(
  db: Db,
  matchId: number,
  endedAt: string,
  otMaxSeconds: number | null,
): 'forfeit' | 'abandoned' | null {
  const m = db
    .prepare(
      `SELECT match_guid AS guid, started_at AS startedAt, team0_score AS t0, team1_score AS t1
       FROM matches WHERE id = ? AND ended_at IS NULL`,
    )
    .get(matchId) as { guid: string | null; startedAt: string; t0: number; t1: number } | undefined;
  if (m === undefined) return null; // already closed (endMatch) — nothing to rewrite
  const forfeit = countsAsMatch({ ...m, endedAt });
  // sfs_version unconditional (forfeit AND abandoned): forfeit counts for W/L and the
  // historical backfill stamps both — stamping only forfeit live would make live capture
  // disagree with the backfill. Stamping abandoned is harmless too (it never enters the rating).
  // forfeit is OUR OWN exit (`ended_reason='forfeit'` already describes the case —
  // "our own forfeit already has ended_reason, mark walkover=0", not
  // NULL) — never the opponent's-walkover that endMatch's detector measures.
  // abandoned (a fragment, undecided) stays NULL — with no real score, there's nothing to
  // classify.
  db.prepare(
    'UPDATE matches SET result = ?, ended_at = ?, ended_reason = ?, overtime_seconds = ?, sfs_version = ?, walkover = ? WHERE id = ?',
  ).run(
    forfeit ? deriveResultOf(db, matchId, m.t0, m.t1) : 'abandoned',
    endedAt,
    forfeit ? 'forfeit' : 'abandoned',
    otMaxSeconds,
    SFS_VERSION,
    forfeit ? 0 : null,
    matchId,
  );
  // forfeit counts for W/L and shows up with a rating — freezes it the same as a normal
  // end (abandoned stays out: it never enters the rating, freezing it would be invented data)
  if (forfeit) {
    const forfeitMinutes = (Date.parse(endedAt) - Date.parse(m.startedAt)) / 60000;
    if (forfeitMinutes > 0) freezeMatchNotas(db, matchId, forfeitMinutes);
  }
  return forfeit ? 'forfeit' : 'abandoned';
}

export class Recorder extends EventEmitter {
  private sessionId: number | null = null;
  private matchId: number | null = null;
  // guid of the open match. null = freeplay/offline: stat_events are NOT recorded
  // (a training goal used to become the career's "GOL MAIS FORTE") — the live HUD still works normally.
  private matchGuid: string | null = null;
  // event rules (replay, live/dead ball, goal dedupe, shot origin,
  // context score): live in the interpreter, shared with the rebuild
  private st: InterpState = newInterpState();
  // In regulation the clock counts DOWN (300→0); in overtime it counts UP
  // from 0. So the OT duration is the MAXIMUM seen with bOvertime on — not the
  // last value, which the podium returns as zero.
  private otMaxSeconds: number | null = null;
  private matchStartedAtMs = 0;
  // Who's ON THE FIELD right now (players.id, in the order of the game's `Players[]`) — the
  // PRESENTATION roster for `sfs-ledger`. `match_players` remains the
  // match's history and never loses a row; this list does. Empty = no UpdateState
  // seen yet (a process freshly started mid-match).
  private rosterEmCampo: number[] = [];
  // match accumulators (reset in beginMatch)
  private pressure: Decay = emptyDecay();
  private poss: Poss = emptyPoss();
  // most recent goal, for the HUD's replay screen. impact arrives LATER: the game
  // re-fires GoalScored at the end of the replay with ImpactLocation filled in (the echo).
  private lastGoal: LastGoal | null = null;
  // every goal in the match (the echo stamps the last one): crossbar/field for the countdown.
  // Lives OUTSIDE resetMatchAccumulators (clearGoals/resumeGoals): resuming isn't a
  // new match — reconnecting mid-game keeps the visual history.
  private matchGoals: LastGoal[] = [];
  // which match the history above belongs to: only this authorizes reusing the memory on
  // a resume (without it, reopening ANOTHER match would inherit the previous one's goals)
  private goalsMatchId: number | null = null;
  // momentum chip: [team0, team1] was behind at some point in the match — reset per
  // match in resetMatchAccumulators, RECOMPUTED (not zeroed) on resume, see recomputeEverBehind.
  private everBehind: [boolean, boolean] = [false, false];
  // the Owner's best goals SCORED IN THIS MATCH, per scorer, with the REAL values (the database keeps shotDist rounded to
  // 0.1 m, and writes nothing at all for a match with no guid or a goal whose record failed). Reset per match.
  private matchBests = new Map<number, { speed: number; dist: number }>();
  private lastGoalEventId: number | null = null; // stat_event of the last goal (receives shotDist at the echo)
  private boostSpent = new Map<string, number>(); // name → boost spent (only players with the key)
  private lastBoost = new Map<string, number>(); // name → last boost seen
  private eventCounts = new Map<string, Record<string, number>>(); // name → EventName → count
  // CLEAR/CENTER detector — reset per match in resetMatchAccumulators.
  // profiling is PER PROCESS (not per match): a real number for reporting.
  private scoreDelta: ScoreDeltaState = newScoreDeltaState();
  // "time the game spent paused (replays)". This is the ONLY one of the four time
  // statistics that nobody measured — the other three were already in the database and just
  // needed to be sent over. Measured HERE and nowhere else: the raw carries no time stamp,
  // so this is irreproducible by a rebuild.
  private pausadoMs = 0;
  private pausadoDesde: number | null = null;
  private scoreDeltaProfiling = { calls: 0, totalNs: 0 };
  private session: SessionSummary = EMPTY_SESSION; // display session (cache; recalculated in begin/endMatch)
  private phase: HudPhase = 'idle'; // HUD phase (state machine, section 3)
  private reencontroChecked = new Set<number>(); // playerIds already evaluated for a reunion this match
  private namedChecked = new Set<string>(); // lobby names already looked up during the intro (no PrimaryId)

  constructor(
    private db: Db,
    private now: () => string = () => new Date().toISOString(),
  ) {
    super();
  }

  /** Cost of the CLEAR/CENTER detector on the live path — MEASURED, not assumed. */
  scoreDeltaProfilingSnapshot(): { calls: number; avgUs: number } {
    const { calls, totalNs } = this.scoreDeltaProfiling;
    return { calls, avgUs: calls ? totalNs / calls / 1000 : 0 };
  }

  sessionStarted(rawLogPath: string): void {
    const r = this.db
      .prepare('INSERT INTO sessions (connected_at, raw_log_path) VALUES (?, ?)')
      .run(this.now(), rawLogPath);
    this.sessionId = Number(r.lastInsertRowid);
    this.emit('status', { type: 'status', phase: 'menu' });
  }

  sessionEnded(): void {
    this.abandonOpenMatch();
    if (this.sessionId !== null) {
      this.db
        .prepare('UPDATE sessions SET disconnected_at = ? WHERE id = ?')
        .run(this.now(), this.sessionId);
    }
    this.sessionId = null;
    this.advancePhase('disconnect');
    this.emit('session-ended');
  }

  /**
   * Enters a STOPPED-GAME window — a goal replay or a pause. Reentrant on purpose: a
   * replay that starts inside a pause doesn't count twice, the first opening is what
   * counts. Closing without having opened is a no-op (the game sends `GoalReplayEnd` for a
   * replay that started before the collector connected).
   */
  private abrirPausa(): void {
    if (this.pausadoDesde === null) this.pausadoDesde = Date.parse(this.now());
  }

  private fecharPausa(ateIso = this.now()): void {
    if (this.pausadoDesde === null) return;
    this.pausadoMs += Math.max(0, Date.parse(ateIso) - this.pausadoDesde);
    this.pausadoDesde = null;
  }

  /** Updates the phase via the state machine and emits 'phase' only when it changes. */
  private advancePhase(ev: MachineEvent): void {
    const next = nextPhase(this.phase, ev);
    if (next === this.phase) return;
    this.phase = next;
    this.emit('phase', { type: 'phase', phase: next, session: this.session });
  }

  handle(msg: unknown): void {
    const name = F.eventName(msg);
    const data = F.eventData(msg);
    // the event's rules (what it changes and what it produces) belong to the interpreter;
    // what's left here is what belongs to LIVE CAPTURE: lifecycle, phase, SQL, and emission
    const { state, commands } = interpret(this.st, name, data);
    this.st = state;
    switch (name) {
      case 'MatchCreated':
      case 'MatchInitialized':
      case 'GoalReplayStart':
      case 'GoalReplayEnd':
      case 'RoundStarted':
      case 'MatchPaused':
      case 'MatchUnpaused':
      case 'MatchEnded':
      case 'MatchDestroyed':
        this.handleLifecycle(name, data);
        break;
      case 'UpdateState':
        this.handleUpdateState(data);
        break;
      default:
        break; // unknown events: already in the raw, ignored here
    }
    for (const cmd of commands) this.apply(cmd);
  }

  /** Runs one command from the interpreter: persists it and emits it to the HUD. */
  private apply(cmd: Cmd): void {
    switch (cmd.kind) {
      case 'record': {
        // cmd.scores present (Goal): t0/t1 from the start of the round, not the current score
        // (which may already include the goal itself — an UpdateState race)
        const id = this.recordStatEvent(
          cmd.type,
          cmd.player,
          cmd.metadata,
          cmd.scores
            ? { clock: this.st.clock, t0: cmd.scores[0], t1: cmd.scores[1], ot: this.st.ot }
            : undefined,
        );
        if (cmd.type === 'Goal') this.lastGoalEventId = id; // the echo records the distance on it
        // CLEAR/CENTER detector window: every API award with a known EventName
        // discounts from the residue of the next silent Score credit.
        const pname = F.playerName(cmd.player);
        if (pname !== undefined) this.scoreDelta = noteAward(this.scoreDelta, pname, cmd.type);
        break;
      }
      case 'goal':
        this.pushGoal(cmd);
        break;
      case 'update-goal-metadata':
        this.stampGoalEcho(cmd);
        break;
      case 'touch':
        this.onTouch(cmd);
        // CLEAR/CENTER's geometric disambiguator: the player's last real touch.
        if (cmd.y !== undefined) {
          const pname = F.playerName(cmd.player);
          const team = F.playerTeam(cmd.player);
          if (pname !== undefined && (team === 0 || team === 1)) {
            this.scoreDelta = noteTouch(this.scoreDelta, pname, team, cmd.y);
          }
        }
        break;
    }
  }

  /** Match/phase lifecycle events (no geometry, no stat_event SQL). */
  private handleLifecycle(name: string | undefined, data: unknown): void {
    switch (name) {
      case 'MatchCreated':
        this.beginMatch(data);
        this.advancePhase('matchCreated');
        break;
      case 'MatchInitialized':
        this.beginMatch(data);
        this.advancePhase('matchInitialized');
        break;
      case 'GoalReplayStart':
        this.abrirPausa();
        this.advancePhase('goalReplayStart');
        break;
      case 'GoalReplayEnd':
        this.fecharPausa();
        this.advancePhase('goalReplayEnd');
        break;
      case 'RoundStarted':
        this.advancePhase('roundStarted');
        break;
      case 'MatchPaused':
        this.abrirPausa();
        this.advancePhase('matchPaused');
        break;
      case 'MatchUnpaused':
        this.fecharPausa();
        this.advancePhase('matchUnpaused');
        break;
      case 'MatchEnded':
        this.endMatch();
        this.advancePhase('matchEnded');
        break;
      case 'MatchDestroyed':
        this.abandonOpenMatch();
        this.advancePhase('matchDestroyed');
        this.emit('status', { type: 'status', phase: 'menu' });
        break;
    }
  }

  private handleUpdateState(data: unknown): void {
    // phase before emitLive, so live carries the already-updated phase.
    // No guid + open match + ONE player = free-play training. The
    // pre-match fragment is also born with no guid, but with the whole lobby.
    const comGuid = F.matchGuid(data) !== undefined;
    const solo = !comGuid && this.matchId !== null && F.players(data).length === 1;
    this.advancePhase(comGuid ? 'updateStateWithGuid' : solo ? 'freeplayTick' : 'updateStateNoGuid');
    this.updateState(data);
  }

  /** New goal on the HUD's replay screen (the echo stamps the impact later). */
  private pushGoal(cmd: Extract<Cmd, { kind: 'goal' }>): void {
    const scorerName = F.playerName(cmd.scorer) ?? null;
    const speed = cmd.speed;
    const scorerId = this.ownerScorerId(scorerName);
    // the best goal BEFORE this one, read now (this goal is only added to the in-memory bests after the comparison)
    const best = scorerId !== null ? this.ownerBests() : null;
    this.lastGoal = {
      playerName: scorerName,
      team: F.playerTeam(cmd.scorer) ?? null,
      speedKmh: speed,
      shotFrom: cmd.shotFrom,
      via: cmd.via,
      // NEVER use the real GoalScored's ImpactLocation: it's a STALE variable from the
      // plugin — it carries the PREVIOUS goal's point (zeroed only on the process's 1st
      // goal; verified against the raw). Only the echo is trustworthy.
      impact: null,
      speedRecord: best !== null && speed !== null && best.speed > 0 && speed > best.speed,
      distRecord: false,
      wallClock: Date.now(),
    };
    if (scorerId !== null && speed !== null) this.noteMatchBest(scorerId, { speed });
    this.matchGoals.push(this.lastGoal);
    this.emit('goal', { type: 'goal', goal: this.lastGoal, history: this.matchGoals });
  }

  /** Replay echo: the impact point completes the pending goal (screen + stat_event). */
  private stampGoalEcho(cmd: Extract<Cmd, { kind: 'update-goal-metadata' }>): void {
    const g = this.lastGoal;
    if (!g) return;
    const scorerId = this.ownerScorerId(g.playerName);
    // compared BEFORE this goal's distance is added (to the database below, and to the in-memory bests)
    const best = scorerId !== null ? this.ownerBests() : null;
    this.lastGoal = {
      ...g,
      impact: cmd.impact,
      distRecord: best !== null && cmd.dist !== null && best.dist > 0 && cmd.dist > best.dist,
    };
    if (scorerId !== null && cmd.dist !== null) this.noteMatchBest(scorerId, { dist: cmd.dist });
    this.matchGoals[this.matchGoals.length - 1] = this.lastGoal;
    if (cmd.shotDist !== null && this.lastGoalEventId !== null) {
      // persists distance and height on the stat_event: historical basis for the record and the AERIAL badge
      this.db
        .prepare("UPDATE stat_events SET metadata = json_set(metadata, '$.shotDist', ?, '$.height', ?) WHERE id = ?")
        .run(cmd.shotDist, cmd.height, this.lastGoalEventId);
    }
    this.emit('goal', { type: 'goal', goal: this.lastGoal, history: this.matchGoals });
  }

  /**
   * Touch on the ball: doesn't become a stat_event (152/match is noise) — only feeds the
   * territorial pressure and the heatmap (ball_touches).
   */
  private onTouch(cmd: Extract<Cmd, { kind: 'touch' }>): void {
    if (this.matchId === null) return;
    if (cmd.y !== undefined && this.st.inPlay) {
      this.pressure = decayAdd(this.pressure, cmd.y, Date.now(), PRESSURE_HALF_LIFE_MS);
    }
    if (cmd.x === undefined || cmd.y === undefined) return;
    const team = F.playerTeam(cmd.player);
    if (team === undefined) return; // no team, can't color the map
    const name = F.playerName(cmd.player);
    this.db
      .prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (?, ?, ?, ?, ?)')
      .run(this.matchId, name ? this.playerIdInMatch(name) : null, team, cmd.x, cmd.y);
  }

  private beginMatch(data: unknown): void {
    const guid = F.matchGuid(data) ?? null;
    if (this.matchId !== null) {
      const current = this.db
        .prepare('SELECT match_guid FROM matches WHERE id = ?')
        .get(this.matchId) as { match_guid: string | null };
      // a lifecycle event with no guid while a match is open (e.g. MatchInitialized
      // right after MatchCreated) is the same match — don't abandon it
      if (guid === null || current.match_guid === guid) return;
      this.abandonOpenMatch();
    }
    if (guid !== null) {
      // dedupe/resume: same guid = same match (a reconnect mid-game,
      // or the simulator in --loop repeating the fixture — never duplicate the row)
      const existing = this.db
        .prepare('SELECT id, ended_reason AS endedReason FROM matches WHERE match_guid = ?')
        .get(guid) as { id: number; endedReason: string | null } | undefined;
      if (existing) {
        this.matchId = existing.id;
        this.matchGuid = guid;
        // full reopening: without this, an inherited ended_at makes a second
        // abandonment a silent no-op (WHERE ended_at IS NULL never matches)
        this.db
          .prepare('UPDATE matches SET ended_at = NULL, duration_seconds = NULL, result = NULL WHERE id = ?')
          .run(existing.id);
        // the rating's clock restarts: in a fresh process matchStartedAtMs would be 0
        // and the wall-clock minutes would collapse myRating to 0.
        // A bare `Date.now()`, though, throws EVERY already-recorded row into a
        // NEGATIVE minute in the ledger — the `wall_clock` values are from before the
        // outage. `liveNota` flattens everything to the 6.5 anchor, and at −3 min the
        // damping divides by zero and the screen gets `NaN`. `matchStartMs` reconstructs
        // the start from what the database has (the 1st event with a wall_clock + its GAME
        // clock); the `min` covers the case where the reconstruction lands in the future.
        // This applies to `live` too, not just the ledger: the live rating after an outage
        // used to start counting minutes from zero again and inflate.
        // Only on a RESUME, by the same rule as the three lines below: a returning 'ended'
        // guid is a RE-RUN (simulator --loop), and there the clock really does restart —
        // reconstructing it would anchor the new run at the previous one's start, aging the
        // whole match. `todos`, not `events`: the anchor is WHEN the match started, and the
        // first row recorded answers that even if the mode filter excludes it from the
        // rating — in Breakout the first one is often exactly a ClearBall.
        this.matchStartedAtMs =
          existing.endedReason === 'ended'
            ? Date.now()
            : Math.min(Date.now(), matchStartMs(loadSfsEvents(this.db, existing.id).todos) ?? Infinity);
        // RESUME only when the match did NOT end: a reconnect/blip inherits `everSeen` (this
        // is what prevents a phantom CLEAR). A returning 'ended' guid is a RE-RUN — the
        // simulator's `--loop`, browser QA, the media recapture pipeline — and there
        // inheriting `everSeen` would swallow the 1st credit for every player in the new
        // run. The data that decides is the same as the line below.
        this.resetMatchAccumulators(existing.endedReason !== 'ended');
        // resuming preserves the goals already shown; but 'ended' = the match REALLY
        // ended, and a MatchCreated with the same guid after that is a re-run
        // (simulator --loop), not a reconnect — there the visual history restarts.
        if (existing.endedReason === 'ended') this.clearGoals(existing.id);
        else {
          this.resumeGoals(existing.id);
          // `eventCounts` is born empty in resetMatchAccumulators() and had no
          // equivalent to resumeGoals — a mid-game reconnect used to undercount until the
          // end of the match (with CENTER live, the undercount's reach grew). Same
          // resume path, same tolerance rule: rehydrates from what's already been
          // persisted; wherever resume doesn't know, this doesn't either.
          this.resumeEventCounts(existing.id);
        }
        this.session = this.computeSessionSummary();
        this.emit('status', { type: 'status', phase: 'match' });
        // resuming (a reconnect/outage mid-game): the ledger's source is the database, not
        // process memory — recomputes from the stat_events already persisted and comes out
        // correct for free, without waiting for the next event.
        this.emitLedger();
        return;
      }
    }
    const r = this.db
      .prepare('INSERT INTO matches (session_id, started_at, match_guid) VALUES (?, ?, ?)')
      .run(this.sessionId, this.now(), guid);
    this.matchId = Number(r.lastInsertRowid);
    this.matchGuid = guid;
    this.matchStartedAtMs = Date.now();
    this.st = { ...this.st, clock: null, ot: false };
    this.resetMatchAccumulators();
    this.clearGoals(this.matchId); // new match: visual history starts empty
    this.session = this.computeSessionSummary();
    // newMatch tells the HUD to clear the feed/timeline/reunions from the previous
    // match — an abandoned match never emits match-ended, so the cleanup happens here.
    // Reopening (above) does NOT carry the flag: a mid-game reconnect preserves the feed.
    this.emit('status', { type: 'status', phase: 'match', newMatch: true });
    // zeroes the previous match's ledger for the reconnecting client (no roster/stat_events
    // yet — upsertPlayers runs on the next UpdateState): the same role as the nulled
    // lastLive in server.ts, but here as a genuinely empty ledger, not `null`.
    this.emitLedger();
  }

  private updateState(data: unknown): void {
    if (this.matchId === null) {
      // outside a match (menu/podium/queue) the game keeps sending UpdateState with the
      // players but an empty guid; only creates an implicit match if there's a real guid
      // (connecting mid-way through an online match) — otherwise it would become a
      // "ghost match" that would make everyone rematch each other in the next match
      const guid = F.matchGuid(data);
      if (guid === undefined) return;
      // PODIUM: after MatchEnded the game sends ~180 UpdateState with the SAME guid.
      // Letting that reopen the match used to erase ended_at/result (beginMatch treats a
      // known guid as a reconnect), and the row ended up stamped 'abandoned' by the
      // next match — no win was ever counted. A TICK never resurrects a closed
      // match; a MatchCreated with the same guid still reopens it (simulator --loop).
      // The criterion is ended_reason='ended': only MatchEnded closes it for good. Forfeit
      // and a fragment remain reopenable — a socket drop mid-game has to be resumable.
      const encerrada = this.db
        .prepare("SELECT 1 FROM matches WHERE match_guid = ? AND ended_reason = 'ended'")
        .get(guid);
      if (encerrada) return;
      const tick = this.st; // opening the match zeroes the accumulators, but THIS tick still counts
      this.beginMatch(data);
      // roundScores too: a mid-round reconnect can't go back to [0,0] —
      // a goal before the next RoundStarted would record a zeroed context
      this.st = { ...this.st, scores: tick.scores, roundScores: tick.scores, clock: tick.clock, ot: tick.ot };
    }
    // The match's roster is born HERE, one tick after beginMatch — and that's why the
    // ledger emitted there came out empty. Without re-emitting on a roster change,
    // `?view=score` has NO COLUMN AT ALL (no name, no chip, no "no plays yet")
    // until the Stats API's first award: the first 30s of every match, which is
    // exactly the presentation screen the spec describes. The trigger is a roster
    // CHANGE, never the `live` tick — a player joining is rare, the tick runs at 30 Hz.
    if (this.upsertPlayers(data)) this.emitLedger();
    this.detectNamedReencontros(data); // reunion by name (lobby/intro with no PrimaryId)
    this.updateAccumulators(data);
    this.processScoreDelta(data);
    // score/clock/OT already came from the interpreter (this.st) — what's left here is just the SQL
    const [t0, t1] = this.st.scores;
    const time = F.gameTime(data);
    if (this.st.ot && time !== undefined && time > (this.otMaxSeconds ?? 0)) {
      this.otMaxSeconds = time;
    }
    this.db
      .prepare(
        `UPDATE matches SET team0_score = ?, team1_score = ?, overtime = ?,
         playlist = COALESCE(?, playlist), map = COALESCE(?, map) WHERE id = ?`,
      )
      .run(t0, t1, this.st.ot ? 1 : 0, F.playlist(data) ?? null, F.mapName(data) ?? null, this.matchId);
    this.emitLive(data, t0, t1);
  }

  /** Possession (only in play) and boost spent per player (only drops). */
  private updateAccumulators(data: unknown): void {
    if (this.st.inPlay) this.poss = possAdd(this.poss, F.ballTeam(data));
    for (const p of F.players(data)) {
      const name = F.playerName(p);
      if (name === undefined) continue;
      const boost = F.playerStat(p, 'boost') ?? null;
      const spent = boostDelta(this.lastBoost.get(name) ?? null, boost);
      if (spent > 0) this.boostSpent.set(name, (this.boostSpent.get(name) ?? 0) + spent);
      if (boost !== null) this.lastBoost.set(name, boost);
    }
  }

  /**
   * CLEAR/CENTER detector: this UpdateState's Score-credit residue,
   * the SAME function (score-delta.ts) the backfill (events-rebuild.ts) uses — never two logics.
   * Outside goal replay and only for a cataloged match (freeplay doesn't record it).
   */
  private processScoreDelta(data: unknown): void {
    if (this.matchGuid === null || this.st.inReplay) return;
    const startNs = process.hrtime.bigint();
    const ctx = { clock: this.st.clock, t0: this.st.scores[0], t1: this.st.scores[1], ot: this.st.ot };
    const { state, commands, residues } = advance(this.scoreDelta, ctx, playersFromRaw(data));
    this.scoreDelta = state;
    this.scoreDeltaProfiling.calls++;
    this.scoreDeltaProfiling.totalNs += Number(process.hrtime.bigint() - startNs);
    this.emitScoreDelta(commands, residues);
  }

  /** Decomposed credits → stat_events. Same pipeline live (advance) and at the whistle (flush). */
  private emitScoreDelta(commands: ScoreDeltaAward[], residues: ScoreDeltaResidue[]): void {
    for (const r of residues) {
      // health metric, NEVER becomes a stat_event
      console.warn(`[score-delta] undecomposed residue: match=${this.matchId} player=${r.playerKey} tick=${r.tick} amount=${r.amount}`);
    }
    for (const c of commands) {
      // context from the credit ITSELF (c.clock/t0/t1/ot), not the current one — it decomposes
      // `lag` ticks after being observed, the current score/clock have already moved on.
      this.recordStatEvent(
        c.type,
        { Name: c.playerKey, TeamNum: c.team },
        { source: 'derived', detector: 'score-delta-v1', confidence: c.confidence, side: c.side, rate: c.rate },
        { clock: c.clock, t0: c.t0, t1: c.t1, ot: c.ot },
        { feed: !SHADOW_TYPES.has(c.type) },
      );
    }
  }

  /** Player id by name AMONG THE MATCH'S PLAYERS (real payloads don't carry a PrimaryId). */
  private playerIdInMatch(name: string): number | null {
    const row = this.db
      .prepare(
        `SELECT p.id FROM players p
         JOIN match_players mp ON mp.player_id = p.id AND mp.match_id = ?
         WHERE p.name = ?`,
      )
      .get(this.matchId, name) as { id: number } | undefined;
    return row?.id ?? null;
  }

  private endMatch(): void {
    if (this.matchId === null) return;
    // nobody calls advance() after the whistle, and the score-delta queue only unlocks
    // from the head — whatever's still pending decomposes HERE, before the podium's
    // ratings and the freeze (which read stat_events). See score-delta.ts#flush.
    const drenado = flush(this.scoreDelta);
    this.scoreDelta = drenado.state;
    this.emitScoreDelta(drenado.commands, drenado.residues);
    const m = this.db
      .prepare('SELECT team0_score, team1_score, started_at AS startedAt FROM matches WHERE id = ?')
      .get(this.matchId) as { team0_score: number; team1_score: number; startedAt: string };
    const result = this.deriveResult(m.team0_score, m.team1_score);
    const endedAt = this.now();
    // The match almost always ends INSIDE the decisive goal's replay (in OT, always): without
    // closing the open window here, the very replay that decided the game is what wouldn't count.
    this.fecharPausa(endedAt);
    const aggregates = JSON.stringify({
      possession: possOf(this.poss),
      boostSpent: Object.fromEntries(this.boostSpent),
      // stays in the aggregate that already exists instead of becoming a column — zero new
      // schema, the smallest possible fix for one number per match.
      pausedMs: this.pausadoMs,
    });
    // seconds of GAME CLOCK consumed — 300 (full regulation time,
    // since OT only exists after 300s run out) + the OT peak seen, or 300 minus the
    // final clock when there was no OT (a final clock > 0 feeds the W.O. detector).
    const gameSeconds =
      this.otMaxSeconds !== null
        ? REGULATION_SECONDS + this.otMaxSeconds
        : this.st.clock !== null
          ? REGULATION_SECONDS - this.st.clock
          : null;
    // W.O. detector — does NOT rewrite `ended_reason`
    // (the immutability rule) and does NOT change the W/L count (decided:
    // walkover is just an informational badge, like "Forfeit"). MatchEnded ALSO fires on a
    // real walkover ("WINNER BY FORFEIT" on screen with ended_reason='ended' in the
    // database) — a different score + no OT + a final clock above the calibrated threshold is the signal.
    const walkover =
      this.otMaxSeconds === null &&
      m.team0_score !== m.team1_score &&
      (this.st.clock ?? 0) > WALKOVER_CLOCK_THRESHOLD_S
        ? 1
        : 0;
    this.db
      .prepare(
        `UPDATE matches SET ended_at = ?, duration_seconds = ?, result = ?, aggregates = ?,
         overtime_seconds = ?, ended_reason = 'ended', sfs_version = ?, game_seconds = ?, walkover = ? WHERE id = ?`,
      )
      .run(endedAt, this.st.clock, result, aggregates, this.otMaxSeconds, SFS_VERSION, gameSeconds, walkover, this.matchId);
    // podium: Statfeed Score rating for EVERYONE at the end (same pass as the portal), sorted desc.
    // REAL match duration (robust to reopenings/reconnects; same as the portal)
    // the rating's denominator = game clock when it exists
    const podiumMinutes =
      gameSeconds !== null && gameSeconds > 0
        ? gameSeconds / 60
        : (Date.parse(endedAt) - Date.parse(m.startedAt)) / 60000;
    const notas = matchRatings(this.db, this.matchId, podiumMinutes);
    // freezes the displayed rating at the final whistle — from here on, recalibration
    // doesn't rewrite this match (the sfs_version above stops being a decorative stamp)
    freezeMatchNotas(this.db, this.matchId, podiumMinutes);
    // touches per player — same query as the portal (stats.ts matchDetail), a separate pass
    // because ball_touches has no column in match_players.
    const touches = new Map(
      (
        this.db
          .prepare(
            'SELECT player_id AS id, COUNT(*) AS n FROM ball_touches WHERE match_id = ? AND player_id IS NOT NULL GROUP BY player_id',
          )
          .all(this.matchId) as { id: number; n: number }[]
      ).map((r) => [r.id, r.n]),
    );
    // RL's REAL MVP: statfeed (stat_events type='MVP'), NOT match_players.mvp — the
    // `Players[].MVP` key never arrives in any raw, that column stays 0 (the
    // Stats API's inventory). Normally 1 row; a forfeit/abandonment may generate none (all false);
    // if more than one comes in (a duplicated raw) we use the LAST one (highest id).
    const mvpRow = this.db
      .prepare(`SELECT player_id AS id FROM stat_events WHERE match_id = ? AND type = 'MVP' ORDER BY id DESC LIMIT 1`)
      .get(this.matchId) as { id: number } | undefined;
    const mvpPlayerId = mvpRow?.id ?? null;
    // the Owner in this match is ONE profile, the titular: only that row carries `isMe` (and the record / career MVP
    // that hang off it) — two confirmed profiles in the same match must not both light up.
    const titularId = ownerInMatch(this.db, this.matchId)?.id ?? null;
    const scores: PlayerScore[] = (
      this.db
        .prepare(
          `SELECT p.id AS id, p.name AS name, mp.team AS team, mp.score AS score, mp.goals AS goals,
                  mp.assists AS assists, mp.saves AS saves, mp.shots AS shots, mp.demos AS demos
           FROM match_players mp JOIN players p ON p.id = mp.player_id WHERE mp.match_id = ?`,
        )
        .all(this.matchId) as {
        id: number;
        name: string;
        team: number;
        score: number;
        goals: number;
        assists: number;
        saves: number;
        shots: number;
        demos: number;
      }[]
    )
      .map((r) => ({
        name: r.name,
        team: r.team,
        rating: notas.get(r.id) ?? null,
        score: r.score,
        goals: r.goals,
        assists: r.assists,
        saves: r.saves,
        shots: r.shots,
        touches: touches.get(r.id) ?? 0,
        // the podium needs to know whose row this is, because the records and career
        // MVPs are the USER's and must NOT hang off another player's MVP row.
        isMe: r.id === titularId,
        demos: r.demos,
        mvp: r.id === mvpPlayerId,
      }))
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    // Podium revamp (2026-09-26): personal records THIS match broke/tied, from the
    // server (single source — see stats.ts#matchBrokenRecords) so the podium never
    // compares against a /api/stats/bests snapshot that might already include this
    // match. Career MVP count sent here too (rather than trusting the HUD to fetch
    // /api/hud/summary AFTER this event, an ordering this module doesn't control) —
    // it's already the same query the "all-time" HUD window uses (periodStats), so
    // this is not a second rule for "how many MVPs", just a second delivery of it.
    //
    // BOTH wrapped in ONE try/catch (found in an adversarial review,
    // BLOCKING): a career with a malformed stat_events.metadata (an old, corrupted
    // Goal — json_extract/JSON.parse in stats.ts have no guard of their own) used to
    // throw HERE and skip the emit below entirely — match-ended never fired, `matchId`
    // stayed stuck at null-but-not-really (the podium never appears, the NEXT match
    // can't open). The podium is worth losing, the podium NEVER APPEARING is not:
    // both fields fall back to `undefined` (same "absent" shape an old server sends)
    // and the match still ends normally. Logged WITHOUT a nick — matchId is a number,
    // never a player's name.
    let brokenRecords: BrokenRecord[] | undefined;
    let careerMvps: number | undefined;
    try {
      const broken = matchBrokenRecords(this.db, this.matchId);
      brokenRecords = broken.length ? broken : undefined;
      careerMvps = periodStats(this.db, {}).mvps;
    } catch (err) {
      console.error(`[podium] matchBrokenRecords/periodStats failed for match id=${this.matchId} — brokenRecords/careerMvps omitted:`, err);
    }
    this.matchId = null;
    this.matchGuid = null;
    this.session = this.computeSessionSummary(); // now with this match closed
    this.emit('match-ended', {
      type: 'match-ended',
      result,
      team0: m.team0_score,
      team1: m.team1_score,
      scores,
      session: this.session,
      // empty/failed → undefined (never []) on purpose — same "absent, don't show an
      // empty banner" discipline as `tempo` below and as `walkover`/`carried` in
      // shared/dto.ts. Already undefined-or-populated from the try/catch above.
      brokenRecords,
      careerMvps,
      // field names follow `web/src/hud/matchTime.ts`'s mockup.
      // Three pitfalls, all avoided here:
      //  - WALL time is `ended_at − started_at`. It's NOT `duration_seconds`, which holds the
      //    RAW final clock (the W.O. detector's input) and would show "0:12" on a 7-minute match;
      //  - OT is null when there wasn't one — the field DISAPPEARS from the screen; "0:00" would
      //    read as if there had been a zero-second overtime;
      //  - POSSESSION is null when it was never measured. `possOf` returns [0.5, 0.5] with zero
      //    ticks, which is indistinguishable from a genuinely even match — and the HUD's default
      //    state is exactly [0.5, 0.5]. With no owner at all, the pie chart disappears instead of lying.
      tempo: {
        wallSeconds: Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(m.startedAt)) / 1000)),
        pausedSeconds: Math.round(this.pausadoMs / 1000),
        otSeconds: this.otMaxSeconds,
        possession: this.poss.t0 + this.poss.t1 > 0 ? possOf(this.poss) : null,
      },
    });
    // Simulated Tournament: a ONE-SHOT signal for advance/elimination/champion for the HUD,
    // only at this hook (not in abandonOpenMatch — a forfeit-eliminate shows up on the next GET
    // the same way, the engine is derived). null = no active run or nothing changed.
    const advance = advanceSignal(this.db, Date.parse(endedAt));
    if (advance) this.emit('tournament-advance', { type: 'tournament-advance', ...advance });
    // no status:menu here — the podium (match-ended) stays on screen until the game
    // emits MatchDestroyed (leaving the podium) or MatchCreated (the next match)
  }

  /**
   * Closes a match that never saw MatchEnded. Two VERY different cases:
   *  - FORFEIT: a valid match with the score already decided — leaving doesn't undo the
   *    result, it was already decided. Becomes win/loss and COUNTS in the W/L record.
   *  - a fragment: no guid (menu/freeplay), tied, or under 1min — leftover from a
   *    restart or a match that never really happened. Stays 'abandoned' and doesn't count.
   */
  private abandonOpenMatch(): void {
    if (this.matchId === null) return;
    const reason = abandonMatch(this.db, this.matchId, this.now(), this.otMaxSeconds);
    this.matchId = null;
    this.matchGuid = null;
    if (reason === null) return; // was already closed (endMatch) — nothing changed, not even the session
    // symmetric to endMatch: closing on a forfeit counts in the W/L record, so the display
    // session needs to reflect that RIGHT NOW — otherwise the next advancePhase emits the
    // old session and the central scoreboard only catches up on the next match.
    this.session = this.computeSessionSummary();
  }

  /** NEW match: the visual goal history starts empty. */
  private clearGoals(matchId: number): void {
    this.lastGoal = null;
    this.matchGoals = [];
    this.lastGoalEventId = null;
    this.goalsMatchId = matchId;
  }

  /**
   * RESUME (same guid): the HUD can't lose the goals already shown. If the memory
   * is from this match (a socket drop with the process alive), it stays as is — including
   * shotFrom/impact, which only exist here. A fresh process (server restarted mid-game)
   * reconstructs from what's persisted in stat_events: no geometry, so the replay's
   * ghost points disappear, but the visual score, author, and speed come back.
   */
  private resumeGoals(matchId: number): void {
    if (this.goalsMatchId === matchId) return;
    const rows = this.db
      .prepare(
        `SELECT se.id AS id, p.name AS name, mp.team AS team,
                CAST(json_extract(se.metadata, '$.goalSpeed') AS REAL) AS speed
         FROM stat_events se
         LEFT JOIN players p ON p.id = se.player_id
         LEFT JOIN match_players mp ON mp.match_id = se.match_id AND mp.player_id = se.player_id
         WHERE se.match_id = ? AND se.type = 'Goal'
         ORDER BY se.id`,
      )
      .all(matchId) as { id: number; name: string | null; team: number | null; speed: number | null }[];
    const wallClock = Date.now();
    this.matchGoals = rows.map((r) => ({
      playerName: r.name,
      team: r.team,
      speedKmh: r.speed,
      shotFrom: null,
      via: [], // same as shotFrom: geometry isn't persisted, the reconstruction starts empty
      impact: null,
      speedRecord: false, // the badge is for the moment of the goal; a reconstruction doesn't repeat it
      distRecord: false,
      wallClock,
    }));
    this.lastGoal = this.matchGoals.at(-1) ?? null;
    this.lastGoalEventId = rows.at(-1)?.id ?? null;
    this.goalsMatchId = matchId;
  }

  /**
   * `eventCounts` (name → EventName → count, the live HUD's counter rail)
   * is born empty in `resetMatchAccumulators()` — same as the goals, but without an
   * equivalent to `resumeGoals` above, so a mid-game reconnect used to undercount
   * until the end of the match. Rehydrates from `stat_events` (ALL types, no shadow filter
   * — the same rule as `recordStatEvent`, which increments unconditionally). Always called
   * after `resetMatchAccumulators()` has already cleared the map (same path/order as
   * `resumeGoals`), so it doesn't need the `goalsMatchId` guard: the in-memory map has
   * already been zeroed either way, rehydrating from the database never loses anything that was still there.
   * Honest limitation: a null `stat_events.player_id` (a player not resolved at the
   * moment of recording) can't be turned back into a name via SQL — the same kind of loss
   * `resumeGoals` accepts for shotFrom/via (geometry isn't persisted).
   */
  private resumeEventCounts(matchId: number): void {
    const rows = this.db
      .prepare(
        `SELECT p.name AS name, se.type AS type, COUNT(*) AS n
         FROM stat_events se JOIN players p ON p.id = se.player_id
         WHERE se.match_id = ? AND se.player_id IS NOT NULL
         GROUP BY p.name, se.type`,
      )
      .all(matchId) as { name: string; type: string; n: number }[];
    for (const r of rows) {
      const counts = this.eventCounts.get(r.name) ?? {};
      counts[r.type] = r.n;
      this.eventCounts.set(r.name, counts);
    }
  }

  private resetMatchAccumulators(retomada = false): void {
    // replay/live ball/touches/score go back to zero; the clock, OT, and the echo's pending
    // goal cross the resume (a mid-game reconnect isn't a new match)
    this.st = resetMatchState(this.st);
    // resume: reconstructs from the stat_events already recorded (doesn't zero it —
    // reconnecting mid-game after already having been behind can't go back to lying "never behind").
    this.everBehind = retomada ? this.recomputeEverBehind() : [false, false];
    this.otMaxSeconds = null;
    this.matchBests.clear();
    // who's on the field always comes from the next UpdateState, even on a resume (the new
    // process hasn't seen a single tick yet) — emitLedger falls back to history meanwhile.
    this.rosterEmCampo = [];
    // same accepted ceiling as this function's other accumulators (possession, boost,
    // eventCounts): a mid-game reconnect restarts the count. The gain from preserving it
    // doesn't pay for the extra state to carry between processes.
    this.pausadoMs = 0;
    this.pausadoDesde = null;
    this.pressure = emptyDecay();
    this.poss = emptyPoss();
    this.boostSpent.clear();
    this.lastBoost.clear();
    this.eventCounts.clear();
    this.reencontroChecked.clear();
    this.namedChecked.clear();
    // resets per match (including a live reconnect) — the profiling above belongs to the
    // process, it survives; only the detector's state (prevScore/window/rate) zeroes here.
    // On RESUME it zeroes prevScore/window/queue and PRESERVES `everSeen` — and also the
    // measured `rate`, which is a property of the capture (the game's Hz doesn't change
    // because the socket dropped). Without preserving `everSeen`,
    // a player returning from a blip (`MatchDestroyed` + `MatchCreated` from the SAME guid
    // mid-game) looks like a genuine hot-join, and the Score catch-up the game sends all at
    // once turns into phantom CLEARs — measured on one match: 10 of them, and live capture
    // produced the same 10 as the rebuild. See score-delta.ts#resumeScoreDeltaState.
    this.scoreDelta = retomada ? resumeScoreDeltaState(this.scoreDelta) : newScoreDeltaState();
  }

  /**
   * Reconstructs `everBehind` on resume from the score trajectory (t0/t1) already
   * recorded on each `stat_events` Goal: each pre-score is by construction an instant
   * "before a goal". Each goal's team comes from the JOIN with `match_players.team`
   * (same join as sfs-live-steps.ts/stats.ts) just to project the score AFTER the last
   * goal — without that last step, a player whose connection drops right after falling
   * behind (with no goal afterward to reveal it) would reconnect with the lie "never
   * behind". Doesn't use `matches.team0_score/team1_score`: that column is only
   * persisted on the next UpdateState, which might never arrive before the drop.
   */
  private recomputeEverBehind(): [boolean, boolean] {
    const everBehind: [boolean, boolean] = [false, false];
    const mark = (t0: number, t1: number) => {
      if (t0 < t1) everBehind[0] = true;
      if (t1 < t0) everBehind[1] = true;
    };
    const rows = this.db
      .prepare(
        `SELECT se.metadata AS metadata, mp.team AS team
         FROM stat_events se
         LEFT JOIN match_players mp ON mp.match_id = se.match_id AND mp.player_id = se.player_id
         WHERE se.match_id = ? AND se.type = 'Goal'
         ORDER BY se.id`,
      )
      .all(this.matchId) as { metadata: string; team: number | null }[];
    let last: { t0: number; t1: number; team: number | null } | undefined;
    for (const row of rows) {
      const { t0, t1 } = JSON.parse(row.metadata) as { t0?: number; t1?: number };
      if (t0 === undefined || t1 === undefined) continue;
      mark(t0, t1); // instant BEFORE this goal
      last = { t0, t1, team: row.team };
    }
    if (last && (last.team === 0 || last.team === 1)) {
      // score AFTER the last goal seen — the "now" the resume restarts from
      mark(last.team === 0 ? last.t0 + 1 : last.t0, last.team === 1 ? last.t1 + 1 : last.t1);
    }
    return everBehind;
  }

  /**
   * Display session: W/L of the matches within the 60min inactivity window. The Owner in each match is its
   * TITULAR (owner.ts): the session sums the matches of every confirmed profile, a match counts once,
   * and "decisive" means `matches.result` is win/loss (fact of the match) AND the match has a titular today.
   * Win or loss is derived on read by `ownerResult` — the stored orientation is the titular-of-the-day's and is
   * never read (spec §4.3).
   */
  private computeSessionSummary(): SessionSummary {
    const rows = this.db
      .prepare(
        `WITH ${OWNER_MATCH_CTE}
         SELECT m.id AS id, m.started_at AS startedAt, m.ended_at AS endedAt, m.result AS result,
                m.team0_score AS t0, m.team1_score AS t1, mine.team AS myTeam, om.player_id AS titularId,
                m.game_seconds AS gameSeconds
         FROM matches m
         LEFT JOIN owner_match om ON om.match_id = m.id
         LEFT JOIN match_players mine ON mine.match_id = m.id AND mine.player_id = om.player_id
         ORDER BY m.started_at DESC`,
      )
      .all() as {
      id: number;
      startedAt: string;
      endedAt: string | null;
      result: string | null;
      t0: number;
      t1: number;
      myTeam: number | null;
      titularId: number | null;
      gameSeconds: number | null;
    }[];
    const slice = currentSessionSlice(
      rows.map((r) => ({ ...r, startedAtMs: Date.parse(r.startedAt) })),
      SESSION_GAP_MS,
    );
    // decisive = decided (win/loss stored) and with a titular; V/D = the titular's point of view
    const decisive = slice
      .filter((r) => (r.result === 'win' || r.result === 'loss') && r.titularId !== null)
      .map((r) => ({ ...r, outcome: ownerResult(this.db, r.id, r.t0, r.t1) }))
      .filter((r): r is typeof r & { outcome: 'win' | 'loss' } => r.outcome !== null);
    const wins = decisive.filter((r) => r.outcome === 'win').length;
    const losses = decisive.length - wins;
    let streak = 0;
    for (const r of decisive) {
      const s = r.outcome === 'win' ? 1 : -1;
      if (streak === 0 || Math.sign(streak) === s) streak += s;
      else break;
    }
    const form = decisive.slice(0, 5).map((r) => (r.outcome === 'win' ? 'V' : 'D'));
    const goalDiff = decisive.reduce((acc, r) => {
      if (r.myTeam == null) return acc;
      const mine = r.myTeam === 0 ? r.t0 : r.t1;
      const theirs = r.myTeam === 0 ? r.t1 : r.t0;
      return acc + (mine - theirs);
    }, 0);
    // MVPs: the titular's, match by match (a non-titular profile's MVP in a two-profile match is not the Owner's)
    const titularRows = slice.filter((r) => r.titularId !== null);
    let mvps = 0;
    if (titularRows.length) {
      const ph = titularRows.map(() => '(?, ?)').join(',');
      const row = this.db
        .prepare(`SELECT COUNT(*) AS n FROM stat_events WHERE type = 'MVP' AND (match_id, player_id) IN (VALUES ${ph})`)
        .get(...titularRows.flatMap((r) => [r.id, r.titularId])) as { n: number };
      mvps = row.n;
    }
    // session average Statfeed Score: the titular's rating in each decisive match
    let avgRating = 0;
    {
      let soma = 0;
      let n = 0;
      for (const r of decisive) {
        const minutes = r.endedAt ? notaMinutes(r.gameSeconds, r.startedAt, r.endedAt) : 0;
        if (minutes <= 0) continue;
        const nota = matchNotas(this.db, r.id, minutes).get(r.titularId!); // congelada > derivada
        if (nota !== undefined) {
          soma += nota;
          n++;
        }
      }
      avgRating = n ? Math.round((soma / n) * 10) / 10 : 0;
    }
    // slice comes in descending order: the last row is the session's oldest match
    const since = slice.length ? slice[slice.length - 1].startedAt : null;
    return { wins, losses, streak, form, goalDiff, mvps, avgRating, since };
  }

  /** 'win' | 'loss' | null — depends on the team of the player flagged as "me". */
  private deriveResult(t0: number, t1: number): string | null {
    return this.matchId === null ? null : deriveResultOf(this.db, this.matchId, t0, t1);
  }

  private emitLive(data: unknown, t0: number, t1: number): void {
    // the Owner in the OPEN match: its titular — null when no confirmed profile is playing it (a spectator, someone
    // else at the PC): there is no "my rating" then, instead of the ghost number of a player who is not on the field.
    // Read from the database on every frame (no cache): a profile confirmed mid-match shows up on the next one.
    const me = this.matchId !== null ? ownerInMatch(this.db, this.matchId) : undefined;
    // live per-player rating (damped Statfeed Score). The raw impact comes from
    // matchRawImpact, the SAME pass (accumulateRaw) the podium uses over stat_events —
    // engine parity: the only difference between live and podium is liveNota's
    // damping, never the event's weight. maps primaryId→id for the match's participants.
    // wall clock on purpose: independent of the game clock's direction.
    const minutes = this.matchId !== null ? (Date.now() - this.matchStartedAtMs) / 60000 : 0;
    const idByPrimary = new Map<string, number>();
    const raw = this.matchId !== null ? matchRawImpact(this.db, this.matchId) : new Map<number, number>();
    if (this.matchId !== null) {
      for (const r of this.db
        .prepare(
          `SELECT p.id AS id, p.primary_id AS pid FROM players p
           JOIN match_players mp ON mp.player_id = p.id AND mp.match_id = ?`,
        )
        .all(this.matchId) as { id: number; pid: string }[]) {
        idByPrimary.set(r.pid, r.id);
      }
    }
    const ratingOfPrimary = (primaryId: string | undefined): number | null => {
      if (this.matchId === null || primaryId === undefined) return null;
      const id = idByPrimary.get(primaryId);
      return id === undefined ? null : liveNota(raw.get(id) ?? 0, minutes);
    };
    const myRating = me ? liveNota(raw.get(me.id) ?? 0, minutes) : null;
    // territorial pressure ∈ [-1, 1]; +1 = ball in the orange half (blue is pressuring)
    const pressure = pressureOf(this.pressure);
    this.emit('live', {
      type: 'live',
      phase: this.phase,
      myRating,
      pressure,
      possession: possOf(this.poss),
      ballSpeed: F.ballSpeed(data) ?? null, // already in km/h; the frontend just rounds it
      score: [t0, t1],
      clock: this.st.clock,
      overtime: F.isOvertime(data),
      teams: F.teamColors(data),
      arena: F.mapName(data) ?? null,
      session: this.session,
      lastGoal: this.lastGoal,
      matchGoals: this.matchGoals,
      players: F.players(data).map((p) => {
        const name = F.playerName(p);
        const primaryId = F.playerId(p);
        return {
          primaryId,
          name,
          team: F.playerTeam(p),
          rating: ratingOfPrimary(primaryId),
          score: F.playerStat(p, 'score') ?? 0,
          goals: F.playerStat(p, 'goals') ?? 0,
          assists: F.playerStat(p, 'assists') ?? 0,
          saves: F.playerStat(p, 'saves') ?? 0,
          shots: F.playerStat(p, 'shots') ?? 0,
          demos: F.playerStat(p, 'demos') ?? 0,
          touches: F.playerStat(p, 'touches') ?? 0,
          carTouches: F.playerStat(p, 'carTouches') ?? 0,
          boost: F.playerStat(p, 'boost') ?? null,
          bBoosting: F.bBoosting(p),
          bDemolished: F.bDemolished(p),
          attacker: F.playerName(F.attacker(p)) ?? null,
          boostSpent: (name && this.boostSpent.get(name)) ?? 0,
          eventCounts: (name && this.eventCounts.get(name)) ?? {},
        };
      }),
    });
  }

  /**
   * Per-player Statfeed Score ledger (the `sfs-ledger` message, `?view=score` dashboard).
   * Recomputes from `stat_events` — NEVER on a `live` tick — called on every stat_event
   * RECORDED, on both ends of `beginMatch` (zeroed for a new match; on a resume the database
   * already has everything), and whenever the SET OF PLAYERS ON THE FIELD changes
   * (updateState — without this the dashboard had no column at all until the 1st award,
   * because the roster is only born on the first UpdateState, after beginMatch — and also on a player leaving).
   * `loadSfsEvents` is the SAME reader as `stats.ts` and returns `id`/`wall_clock` right on
   * the row, plus two projections: `todos` is used here, because the ledger shows what
   * HAPPENED; what each row is WORTH already comes flagged in `contaNaNota`.
   */
  private emitLedger(): void {
    if (this.matchId === null) return;
    const { todos } = loadSfsEvents(this.db, this.matchId);
    const naPartida = this.db
      .prepare(
        `SELECT p.id AS id, p.primary_id AS primaryId, p.name AS name, mp.team AS team FROM players p
         JOIN match_players mp ON mp.player_id = p.id AND mp.match_id = ?`,
      )
      .all(this.matchId) as LedgerRosterEntry[];
    // The screen shows who's ON THE FIELD, not the history. Since
    // `match_players` never loses a row, a player leaving used to leave an orphaned column
    // and the substitute would be ADDED — 7 columns in a 3v3, and it was measured that the
    // 7th one clips its label at both resolutions (the typographic scale is sized for
    // 2/4/6). Order = the game's `Players[]` order, same as `live`. If the player comes
    // back, their column comes back with their ledger — which stays in the database, intact.
    // An empty list = no UpdateState has arrived yet (a resume on a fresh process): falls
    // back to history so the ledger shows up right away, and the first tick corrects it in ~33 ms.
    const roster =
      this.rosterEmCampo.length > 0
        ? this.rosterEmCampo.flatMap((id) => naPartida.filter((r) => r.id === id))
        : naPartida;
    this.emit('sfs-ledger', ledgerOf(this.matchId, todos, roster, this.matchStartedAtMs, Date.now()));
  }

  /** `true` if the SET of players on the field changed on this pass — someone joining or leaving.
   *  This is what triggers re-emitting the ledger in `updateState`, and it comes straight
   *  out of the upsert itself, no SELECT per tick: the data is already here. */
  private upsertPlayers(data: unknown): boolean {
    const emCampo: number[] = [];
    let incompletos = 0;
    const now = this.now();
    for (const p of F.players(data)) {
      const primaryId = F.playerId(p);
      const name = F.playerName(p);
      const team = F.playerTeam(p);
      if (primaryId === undefined || name === undefined || team === undefined) {
        incompletos++;
        continue;
      }

      const existing = this.db
        .prepare('SELECT id, name, previous_names FROM players WHERE primary_id = ?')
        .get(primaryId) as { id: number; name: string; previous_names: string } | undefined;

      let playerId: number;
      if (!existing) {
        const r = this.db
          .prepare(
            'INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES (?, ?, ?, ?)',
          )
          .run(primaryId, name, now, now);
        playerId = Number(r.lastInsertRowid);
        this.onPlayerFirstSeenInMatch(playerId, primaryId, name, false);
      } else {
        playerId = existing.id;
        if (existing.name !== name) {
          const prev: string[] = JSON.parse(existing.previous_names);
          if (!prev.includes(existing.name)) prev.push(existing.name);
          this.db
            .prepare('UPDATE players SET name = ?, previous_names = ?, last_seen = ? WHERE id = ?')
            .run(name, JSON.stringify(prev), now, playerId);
        } else {
          this.db.prepare('UPDATE players SET last_seen = ? WHERE id = ?').run(now, playerId);
        }
        const seen = this.db
          .prepare('SELECT 1 FROM match_players WHERE match_id = ? AND player_id = ?')
          .get(this.matchId, playerId);
        if (!seen) this.onPlayerFirstSeenInMatch(playerId, primaryId, name, true);
      }
      emCampo.push(playerId);

      this.db
        .prepare(
          `INSERT INTO match_players (match_id, player_id, team, score, goals, assists, saves, shots, demos, mvp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(match_id, player_id) DO UPDATE SET
             team = excluded.team, score = excluded.score, goals = excluded.goals,
             assists = excluded.assists, saves = excluded.saves, shots = excluded.shots,
             demos = excluded.demos, mvp = excluded.mvp`,
        )
        .run(
          this.matchId,
          playerId,
          team,
          F.playerStat(p, 'score') ?? 0,
          F.playerStat(p, 'goals') ?? 0,
          F.playerStat(p, 'assists') ?? 0,
          F.playerStat(p, 'saves') ?? 0,
          F.playerStat(p, 'shots') ?? 0,
          F.playerStat(p, 'demos') ?? 0,
          F.playerStat(p, 'mvp') ? 1 : 0,
        );
    }
    // A tick with a player the payload hasn't resolved yet (lobby/intro sends an object with
    // just a Name) or with no player at all isn't "the field emptied out" — it's a transient
    // payload. Treating it as a change would make the column flicker 30 times a second.
    if (incompletos > 0 || emCampo.length === 0) return false;
    const mudou =
      emCampo.length !== this.rosterEmCampo.length || emCampo.some((id) => !this.rosterEmCampo.includes(id));
    // The order is only rewritten when the SET changes: reordering `Players[]` doesn't move
    // a column (the order is fixed from the 1st to the last second) nor trigger an emission.
    if (mudou) this.rosterEmCampo = emCampo;
    return mudou;
  }

  protected onPlayerFirstSeenInMatch(
    playerId: number,
    primaryId: string,
    _name: string,
    _known: boolean,
  ): void {
    this.emitReencontro(playerId, primaryId);
  }

  /** Reunion during the intro: matches lobby objects (Name only, no PrimaryId) by name. */
  private detectNamedReencontros(data: unknown): void {
    if (this.matchId === null) return;
    for (const p of F.players(data)) {
      if (F.playerId(p) !== undefined) continue; // with a PrimaryId it falls into the upsert flow
      const name = F.playerName(p);
      if (!name || this.namedChecked.has(name)) continue;
      this.namedChecked.add(name);
      const row = this.db.prepare('SELECT id, primary_id FROM players WHERE name = ?').get(name) as
        | { id: number; primary_id: string }
        | undefined;
      if (row) this.emitReencontro(row.id, row.primary_id);
    }
  }

  /** Emits a reunion once per player/match when there's shared history. */
  private emitReencontro(playerId: number, primaryId: string): void {
    if (this.matchId === null || this.reencontroChecked.has(playerId)) return;
    this.reencontroChecked.add(playerId);
    // every recorded match is YOUR match — shared history doesn't require an Owner to be set.
    // Without one, the user themself can generate a "reunion" card against themself; cosmetic,
    // and it disappears as soon as they identify themself. Once confirmed, NO profile of the
    // Owner gets a card (one Owner, several Profiles: not only the oldest one).
    const mine = this.db.prepare('SELECT is_me AS isMe FROM players WHERE id = ?').get(playerId) as { isMe: number } | undefined;
    if (mine?.isMe === 1) return;
    const name = (this.db.prepare('SELECT name FROM players WHERE id = ?').get(playerId) as { name: string }).name;

    // `wasAlly` is against the TITULAR of each past match; `result` is derived the same way (never the stored
    // orientation — spec §4.3) and is null when the match has no Owner today.
    const rows = this.db
      .prepare(
        `WITH ${OWNER_MATCH_CTE}
         SELECT m.id AS matchId, m.match_guid AS matchGuid, m.started_at AS startedAt,
                m.team0_score AS team0, m.team1_score AS team1, m.result AS stored,
                (mp.team = mine.team) AS wasAlly, om.player_id AS titularId,
                mp.goals, mp.assists, mp.saves, mp.shots
         FROM match_players mp
         JOIN matches m ON m.id = mp.match_id
         LEFT JOIN owner_match om ON om.match_id = mp.match_id
         LEFT JOIN match_players mine
           ON mine.match_id = mp.match_id AND mine.player_id = om.player_id
         WHERE mp.player_id = ? AND mp.match_id != ?
           AND m.match_guid IS NOT NULL
         ORDER BY m.started_at DESC
         LIMIT 5`,
      )
      .all(playerId, this.matchId) as {
      matchId: number;
      matchGuid: string;
      startedAt: string;
      team0: number;
      team1: number;
      stored: string | null;
      wasAlly: number | null;
      titularId: number | null;
      goals: number;
      assists: number;
      saves: number;
      shots: number;
    }[];
    if (rows.length === 0) return;
    const history = rows.map((h) => ({
      matchGuid: h.matchGuid,
      startedAt: h.startedAt,
      team0: h.team0,
      team1: h.team1,
      result:
        h.titularId === null
          ? null
          : h.stored === 'win' || h.stored === 'loss'
            ? ownerResult(this.db, h.matchId, h.team0, h.team1)
            : h.stored,
      wasAlly: h.wasAlly === null ? null : h.wasAlly === 1,
      goals: h.goals,
      assists: h.assists,
      saves: h.saves,
      shots: h.shots,
    }));

    this.emit('reencontro', {
      type: 'reencontro',
      primaryId,
      name,
      encounters: history.length,
      history,
    });
  }

  /**
   * The Owner's personal bests (goal speed, shot distance) over the goals ALREADY recorded: every confirmed profile,
   * each match read through its titular (a goal of a non-titular profile of a match that has another titular
   * doesn't count). Read at the instant of the goal — never cached per match — so confirming or removing a profile
   * with the match open changes what a record is compared with from the very next goal.
   */
  private ownerBests(): { speed: number; dist: number } {
    const pb = this.db
      .prepare(
        `WITH ${OWNER_MATCH_CTE}
         SELECT MAX(CAST(json_extract(metadata, '$.goalSpeed') AS REAL)) AS speed,
                MAX(CAST(json_extract(metadata, '$.shotDist') AS REAL)) AS dist
         FROM stat_events
         WHERE type = 'Goal' AND player_id IN (${OWNER_PROFILE_IDS_SQL})
           AND NOT EXISTS (SELECT 1 FROM owner_match om WHERE om.match_id = stat_events.match_id AND om.player_id != stat_events.player_id)`,
      )
      .get() as { speed: number | null; dist: number | null };
    let speed = pb.speed ?? 0;
    let dist = pb.dist ?? 0;
    // plus the goals of THIS match that the database may not hold (no guid, a record that failed, a distance that is
    // rounded there): only those of scorers who are still confirmed profiles of the Owner
    const confirmed = new Set(ownerProfiles(this.db).map((p) => p.id));
    for (const [id, b] of this.matchBests) {
      if (!confirmed.has(id)) continue;
      speed = Math.max(speed, b.speed);
      dist = Math.max(dist, b.dist);
    }
    return { speed, dist };
  }

  private noteMatchBest(scorerId: number, v: { speed?: number; dist?: number }): void {
    const cur = this.matchBests.get(scorerId) ?? { speed: 0, dist: 0 };
    this.matchBests.set(scorerId, { speed: Math.max(cur.speed, v.speed ?? 0), dist: Math.max(cur.dist, v.dist ?? 0) });
  }

  /**
   * Id of the scorer when the goal is the Owner's (the match's titular), else null. Personal records only count the Owner's own goals. The Stats API gives only a
   * NAME for the scorer, so the name is resolved to a player id AMONG THE MATCH'S PLAYERS and compared with the
   * match's titular. A name that matches more than one participant (a third party with the Owner's nick) is
   * ambiguous and is NOT a record: when in doubt, no record. A name nobody in the match has isn't either.
   */
  private ownerScorerId(name: string | null): number | null {
    if (name === null || this.matchId === null) return null;
    const ids = this.db
      .prepare(
        `SELECT p.id FROM players p
         JOIN match_players mp ON mp.player_id = p.id AND mp.match_id = ?
         WHERE p.name = ?`,
      )
      .all(this.matchId, name) as { id: number }[];
    if (ids.length !== 1) return null;
    return ownerInMatch(this.db, this.matchId)?.id === ids[0].id ? ids[0].id : null;
  }

  /**
   * Returns the id of the inserted stat_event (the goal echo stores the distance on it). `ctx`
   * is optional: by default it uses the CURRENT score/clock (this.st) — every common type
   * (Goal, Assist, ...) is recorded on the same tick it happens, so "current" is already
   * "at the time it happened". The CLEAR/CENTER detector passes an explicit `ctx`
   * because it decomposes the credit `lag` ticks AFTER observing it (found during re-QA —
   * see score-delta.ts): without it, the recorded score/clock would be the current ones, not
   * the ones from when the play actually happened.
   */
  private recordStatEvent(
    type: string,
    playerData: unknown,
    rawMetadata: Record<string, unknown>,
    ctx: { clock: number | null; t0: number; t1: number; ot: boolean } = {
      clock: this.st.clock,
      t0: this.st.scores[0],
      t1: this.st.scores[1],
      ot: this.st.ot,
    },
    opts: { feed?: boolean } = {},
  ): number | null {
    // matchGuid null = freeplay/offline: nothing goes into the records/rating base.
    // The 'goal' event (lastGoal/matchGoals, in memory) still gets emitted to the HUD.
    if (this.matchId === null || this.matchGuid === null) return null;
    const metadata = resolveMetadata(rawMetadata, (n) => this.playerIdInMatch(n));
    const primaryId = F.playerId(playerData);
    let player =
      primaryId === undefined
        ? undefined
        : (this.db.prepare('SELECT id FROM players WHERE primary_id = ?').get(primaryId) as
            | { id: number }
            | undefined);
    if (!player) {
      // real Scorer/MainTarget payloads don't carry a PrimaryId — link by
      // name among the current match's participants (upsertPlayers already created them)
      const name = F.playerName(playerData);
      if (name) {
        const id = this.playerIdInMatch(name);
        if (id !== null) player = { id };
      }
    }
    // wall_clock is the Date.now() that was already being computed for the WS feed (line
    // below) and thrown away before persisting — a single value for both uses; live
    // capture always records it (rebuild/backfill leave it NULL, a separate path with no
    // real wall clock).
    const wallClock = Date.now();
    const inserted = this.db
      .prepare(
        'INSERT INTO stat_events (match_id, player_id, type, game_time, metadata, wall_clock) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(
        this.matchId,
        player?.id ?? null,
        type,
        ctx.clock,
        JSON.stringify({ ...metadata, t0: ctx.t0, t1: ctx.t1, ot: ctx.ot }),
        wallClock,
      );
    // sfs-ledger (dashboard ?view=score): recomputes from the database on every RECORDED
    // stat_event, never on a `live` tick — the statement is cheaper to redo than to keep a
    // separate incremental accumulator around (measures <5ms in sfs-ledger.test.ts).
    this.emitLedger();
    // The live rating (emitLive) recalculates from `stat_events` via matchRawImpact — there's
    // no parallel accumulator here. That's what gives it parity with the podium: same read,
    // same pass (accumulateRaw), the only difference is liveNota's damping.
    // Momentum chip (spec 20260901-hud-chip-momento-spec.md §3.2): Goal only, 3 fields
    // NEW to `feed` — raw data, never a label (the display name is i18n, lives in the
    // front-end). `leverage`/`diffAntes` come from the SAME ctx that records t0/t1 in
    // stat_events (the authoritative pre-goal score, immune to the UpdateState race —
    // SFS-2.1); `esteveAtras` is accumulated in `this.everBehind` (reset in beginMatch,
    // recomputed on resume — see recomputeEverBehind) because rebuilding it client-side
    // would depend on own-goal team attribution, the same class of error SFS-2.1 already paid for.
    let goalFields: { leverage: number; diffAntes: number; esteveAtras: boolean } | undefined;
    if (type === 'Goal') {
      const team = (F.playerTeam(playerData) ?? null) as 0 | 1 | null;
      if (team === 0 || team === 1) {
        const diffAntes = team === 0 ? ctx.t0 - ctx.t1 : ctx.t1 - ctx.t0;
        const leverage = alavancaGol({ team, gameTime: ctx.clock, overtime: ctx.ot, t0: ctx.t0, t1: ctx.t1 });
        const esteveAtras = this.everBehind[team];
        // POST-goal score: `this.st` has already gone through the interpreter (line ~314,
        // before `apply()` calls this method) — `roundScores` here already includes this
        // goal. Marks the history for the NEXT goals; this goal's own esteveAtras was
        // already read above, from the strictly earlier history.
        const [postT0, postT1] = this.st.roundScores;
        if (postT0 < postT1) this.everBehind[0] = true;
        if (postT1 < postT0) this.everBehind[1] = true;
        goalFields = { leverage, diffAntes, esteveAtras };
      }
    }
    const name = F.playerName(playerData) ?? null;
    if (name !== null) {
      const counts = this.eventCounts.get(name) ?? {};
      counts[type] = (counts[type] ?? 0) + 1;
      this.eventCounts.set(name, counts);
    }
    // Found in an adversarial review: the SHADOW_TYPES check used to live only at
    // score-delta's call site — ANY other producer (the interpreter's generic path,
    // where future shadow types will be born) emitted feed unconditionally and would reopen the same leak
    // through another door. The guard lives HERE, at the single emission funnel; an
    // explicit opts.feed still wins.
    if (opts.feed ?? !SHADOW_TYPES.has(type)) {
      this.emit('feed', {
        type: 'feed',
        eventType: type,
        playerName: name,
        team: F.playerTeam(playerData) ?? null, // colors the timeline marker by team color
        gameTime: ctx.clock,
        overtime: ctx.ot, // the ruler's OT segment
        wallClock, // orders/animates the timeline by real time (no event carries a timestamp) — same value recorded above
        ...metadata,
        ...goalFields, // leverage/diffAntes/esteveAtras — only present when type === 'Goal'
      });
    }
    return Number(inserted.lastInsertRowid);
  }
}
