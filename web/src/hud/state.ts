// web/src/hud/state.ts
// HUD broadcast data contract. The phase is authoritative from the server (state
// machine); the display session and the numeric derivations arrive ready-made in the
// payload. The reducer only accumulates/mirrors — nothing is derived from raw data here.
import type { TournamentAdvanceMsg } from './tournament';
import { hasOwnKey, ownValue } from './maskNames';
import { matchTimeDe, type MatchTime, type TempoPayload } from './matchTime';
import type { BrokenRecord, PlayerScore } from '../../../shared/dto.js';
export type { PlayerScore } from '../../../shared/dto.js';

export type HudPhase =
  | 'idle'
  | 'intro'
  | 'stinger'
  | 'live'
  | 'goal_replay'
  | 'paused'
  | 'postgame'
  | 'freeplay'; // free training: a match with no guid, solo roster — doesn't count as a match

export interface HudPlayer {
  primaryId?: string;
  name?: string;
  team?: number;
  rating: number | null; // live Statfeed Score (damped); null outside a match
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  demos: number;
  touches: number;
  carTouches: number;
  boost: number | null; // only for my team/spectating; null = no data (never 0 by absence)
  bBoosting: boolean;
  bDemolished: boolean;
  attacker: string | null; // name of whoever demoed them (conditional)
  boostSpent: number; // accumulated on the server (my team only)
  eventCounts: Record<string, number>; // EventName → count in the match
}

export interface TeamInfo {
  num: number;
  name?: string;
  colorPrimary?: string; // hex without #; gray (959595) outside a real match → frontend falls back to default
  colorSecondary?: string;
}

export interface SessionSummary {
  wins: number;
  losses: number;
  streak: number; // +N wins in a row, -N losses in a row
  goalDiff: number;
  mvps: number;
  avgRating: number; // average Statfeed Score for the session (0 with no data)
  form: string[]; // 'V' | 'D', most recent first
  since: string | null; // ISO of the session's 1st match (the between-matches screen shows the elapsed time)
}

// PlayerScore itself lives in shared/dto.ts — one
// definition instead of this file's copy drifting from the server's inferred object
// literal (server/src/recorder.ts#endMatch), already including `isMe`. Re-exported above; every existing
// importer of `PlayerScore` from this module keeps working unchanged.

/** Most recent goal (replay screen). Coordinates in uu (1 uu = 1 cm). */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
export interface LastGoal {
  playerName: string | null;
  team: number | null;
  speedKmh: number | null;
  shotFrom: Vec3 | null; // the SCORER's last BallHit before the goal (shot origin)
  via?: (Vec3 & { team?: number | null })[]; // REAL intermediate points (deflections by other players, crossbar...), oldest→newest; team = WHO deflected it (null: crossbar);
  // absent in an old/resumed payload — treat as [] (the wire contract, see goalgeom.shotPath)
  impact: Vec3 | null; // where the ball crossed the line — arrives with the ECHO, at the end of the replay
  speedRecord?: boolean; // personal speed record (only on MY goals)
  distRecord?: boolean; // personal distance record (arrives together with the echo)
  wallClock: number;
}

export interface FeedItem {
  eventType: string;
  playerName: string | null;
  team: number | null;
  gameTime: number | null;
  wallClock: number;
  goalSpeed?: number;
  overtime?: boolean; // the event happened in overtime (the timeline's OT segment)
  // only on CrossbarHit: ball speed (km/h) and side (geometry — shadow)
  ballSpeed?: number;
  side?: 'offensive' | 'defensive' | null;
  // MOMENT chip on the goal screen (goalMoment.ts) — only on the
  // Goal item, computed by the server (recorder.ts).
  // OPTIONAL: an old/resumed payload doesn't carry the three, and the absence is already
  // handled (the moment line disappears — never "—", never a filler "×1.0").
  leverage?: number; // engine leverage (situation × clock, capped at 3.0)
  diffAntes?: number; // goal difference BEFORE this goal, from the scorer's side
  esteveAtras?: boolean; // the scorer's team was behind at some earlier instant
}

// Per-player Statfeed Score ledger (`?view=score` dashboard, server's `sfs-ledger`
// message — server/src/sfs-ledger.ts). 1:1 mirror of the
// server's shape (LedgerLine/LedgerPlayer): raw data, no new computation
// here. The PLAYER's `nota` doesn't reach the screen — the chip is `players[].rating` from
// `live`, and only that (a second source would let the two disagree). The LINE's `nota` does: it's the frozen receipt for that play.
export interface SfsLedgerLine {
  id: number; // stat_events.id — the line's stable identity, it's the React key
  gameTime: number | null;
  overtime: boolean;
  type: string;
  peso: number | null; // engine leverage; null = a type the engine doesn't score
  nota: number;
}
export interface SfsLedgerPlayer {
  primaryId: string;
  name: string;
  team: 0 | 1;
  nota: number; // current liveNota — same as players[].rating in `live`
  linhas: SfsLedgerLine[]; // most recent FIRST
}

export interface Reencontro {
  primaryId: string;
  name: string;
  encounters: number;
  history: {
    startedAt?: string;
    team0?: number;
    team1?: number;
    result?: string | null;
    wasAlly?: boolean;
    goals?: number;
    assists?: number;
    saves?: number;
    shots?: number;
  }[];
}

export interface HudState {
  phase: HudPhase;
  score: [number, number];
  clock: number | null;
  clockMax: number | null; // largest TimeSeconds observed in the match → the timeline ruler's max
  overtime: boolean;
  myRating: number | null;
  pressure: number | null; // -1..1: +1 = blue pressuring (ball on the orange side)
  possession: [number, number]; // fractions summing to 1
  ballSpeed: number | null; // already in km/h
  teams: TeamInfo[];
  arena: string | null; // asset name (e.g. EuroStadium_Night_P)
  players: HudPlayer[];
  feed: FeedItem[]; // most recent first (moment board + goal+badge correlation)
  timeline: FeedItem[]; // full chronological order (the timeline ruler)
  reencontros: Reencontro[];
  session: SessionSummary;
  /** `session` the instant BEFORE `match-ended` overwrote it — i.e. the LIVE value,
   *  which does NOT yet count the just-ended match (the podium's "before → after"
   *  session strip). `null` before the first match-ended arrives at all (matches
   *  `session`'s own "no session yet" case) — same discipline as `matchTime`: the
   *  strip counts up FROM this value, never invents one by subtracting a guessed 1. */
  sessionBefore: SessionSummary | null;
  lastResult: {
    result: string | null;
    team0: number;
    team1: number;
    scores?: PlayerScore[];
    /** Personal records this match broke or tied (podium's "RECORDE PESSOAL" banner).
     *  Optional: an old server doesn't send it — the banner just doesn't show. */
    brokenRecords?: BrokenRecord[];
    /** Career MVP count INCLUDING this match — see ServerMsg's own comment
     *  (state.ts's 'match-ended' case just carries it through unchanged). */
    careerMvps?: number;
  } | null;
  /** Times for the last finished match. `null` = the payload didn't carry it (the case
   *  for all production until that lands) — the block disappears, never invents data. */
  matchTime: MatchTime | null;
  lastGoal: LastGoal | null;
  matchGoals: LastGoal[]; // every goal of the match (the countdown's crossbar/field)
  // Frozen "before"/"after" for the goal screen's animated rating chip (replaces
  // the `prevPlayerRatings` buffer, which froze too late: by then the live rating
  // was already contaminated by the goal).
  // `goalRatingsBefore`: name→rating, captured at the instant of the 'goal' event from
  // `s.players` — which STILL carries the pre-impact rating, because the goal's stat_event
  // only changes the rating on the FOLLOWING 'live' tick (Goal and GoalReplayStart are
  // separate Stats API events, 1-3s apart; the screen only mounts on the second one).
  // `goalRatingsAfter`: name→rating, captured on the FIRST 'live' tick after the goal where that
  // player's rating differs from "before"; from then on the chip STOPS mirroring the
  // current rating (which drops on its own during the replay — liveNota divides by wall-clock
  // time while the raw data is stalled, the 2nd defect reported). If no tick brings a
  // difference ⇒ it never freezes ⇒ the reader falls back to the current live rating, which in that
  // case always equals "before" (no count, no badge — correct behavior). Both
  // reset on every new 'goal' and together with the rest of the ephemeral state on intro/stinger.
  // Consumed by GoalReplay.tsx (the HUD chip) and Overlay.tsx (the lower-third chip)
  // via ratingBeforeGoal/ratingAfterGoal in goalChip.ts — never read directly.
  goalRatingsBefore: Record<string, number>;
  goalRatingsAfter: Record<string, number>;
  // The wallClock of the goal that OWNS the current
  // before/after window — set only on the branch below that actually opens one.
  // `lastGoal` is the wrong echo key: every 'live' tick can overwrite it too
  // (`lastGoal: msg.lastGoal ?? s.lastGoal`, mirroring the server's `lastLive`),
  // e.g. on a WS reconnect that lost a goal's own 'goal' dispatch. Comparing the
  // echo against `lastGoal.wallClock` in that case wrongly matched a window
  // that was never opened for it, leaking the PREVIOUS goal's rating/delta.
  goalRatingsWallClock: number | null;
  // Simulated Tournament: a ONE-OFF advance signal (WS 'tournament-advance',
  // same pattern as emit('goal')) — the advance scene (Tournament.tsx) consumes it and
  // self-dismisses; the PERSISTENT state (round/series/status
  // to display outside the scene) comes from REST (GET /api/tournament, useTournament),
  // not from here — same as `resumo`/`bests`, historical, not live. Each
  // message arrives as a NEW object (JSON.parse on every dispatch), so the
  // scene detects "I already showed this one" by reference identity, with no
  // need for a sequence number/timestamp.
  tournamentAdvance: TournamentAdvanceMsg | null;
  // Statfeed Score ledger (`?view=score` dashboard): the message REPLACES
  // the previous one entirely (the server sends the full recomputed list on every stat_event,
  // never a delta) — the reducer doesn't accumulate. Clears along with the rest of the ephemeral state (CLEARED).
  sfsLedger: SfsLedgerPlayer[];
  // The match the current ledger belongs to. Only the `?view=score` screen uses it: it's what
  // says "this is a different match, forget the column order you froze".
  // `null` = no ledger (start, or a phase outside a match).
  sfsMatchId: number | null;
}

export const EMPTY_SESSION: SessionSummary = {
  wins: 0,
  losses: 0,
  streak: 0,
  goalDiff: 0,
  mvps: 0,
  avgRating: 0,
  form: [],
  since: null,
};

type LivePayload = {
  phase?: HudPhase;
  score: [number, number];
  clock: number | null;
  overtime: boolean;
  myRating?: number | null;
  pressure?: number | null;
  possession?: [number, number];
  ballSpeed?: number | null;
  teams?: TeamInfo[];
  arena?: string | null;
  session?: SessionSummary;
  players: HudPlayer[];
  lastGoal?: LastGoal | null;
  matchGoals?: LastGoal[];
};

export type ServerMsg =
  | ({ type: 'live' } & LivePayload)
  | ({ type: 'feed' } & FeedItem)
  | ({ type: 'reencontro' } & Reencontro)
  | { type: 'goal'; goal: LastGoal; history?: LastGoal[] }
  | {
      type: 'match-ended';
      result: string | null;
      team0: number;
      team1: number;
      scores?: PlayerScore[];
      session?: SessionSummary;
      /** Match times. Optional: an old payload and today's
       *  production don't send it, and then the time block doesn't render. */
      tempo?: TempoPayload;
      /** Personal records this match broke or tied (podium's "RECORDE PESSOAL" banner).
       *  Optional: an old server doesn't send it — the banner just doesn't show. */
      brokenRecords?: BrokenRecord[];
      /** Career MVP count INCLUDING this match, sent here so the podium never depends on
       *  fetch order against /api/hud/summary. Optional: an old server doesn't send it. */
      careerMvps?: number;
    }
  | { type: 'phase'; phase: HudPhase; session?: SessionSummary }
  | { type: 'status'; phase: string; newMatch?: boolean } // legacy: the phase now comes from 'phase'
  | { type: 'session-ended' }
  | ({ type: 'tournament-advance' } & TournamentAdvanceMsg)
  | { type: 'sfs-ledger'; matchId: number; players: SfsLedgerPlayer[] };

export const initialHudState: HudState = {
  phase: 'idle',
  score: [0, 0],
  clock: null,
  clockMax: null,
  overtime: false,
  myRating: null,
  pressure: null,
  possession: [0.5, 0.5],
  ballSpeed: null,
  teams: [],
  arena: null,
  players: [],
  feed: [],
  timeline: [],
  reencontros: [],
  session: EMPTY_SESSION,
  sessionBefore: null,
  lastResult: null,
  matchTime: null,
  lastGoal: null,
  matchGoals: [],
  // defense in depth: nothing writes straight into a stored map (freezeGoalAfter copies through nickMap first); the
  // invariant "no prototype" is pinned by inheritedKeys.defenses.test.ts
  goalRatingsBefore: nickMap(),
  goalRatingsAfter: nickMap(),
  goalRatingsWallClock: null,
  tournamentAdvance: null,
  sfsLedger: [],
  sfsMatchId: null,
};

const FEED_MAX = 12; // recent window (moment board + goal+badge correlation)

// Phases where a match is still in progress. Outside them, the Statfeed Score ledger is
// from a match that's OVER — and `?view=score` would show it under the "current match"
// label (a stale-ledger bug). Same rule as `lastLive` on the
// server. An inclusion list: a new phase falls on the safe side (clears the ledger).
const EM_PARTIDA: readonly HudPhase[] = ['intro', 'stinger', 'live', 'goal_replay', 'paused'];

// fields reset when entering a new match (intro/stinger) or the waiting screen
const CLEARED = {
  feed: [] as FeedItem[],
  timeline: [] as FeedItem[],
  reencontros: [] as Reencontro[],
  players: [] as HudPlayer[],
  score: [0, 0] as [number, number],
  clock: null,
  clockMax: null,
  overtime: false,
  myRating: null,
  pressure: null,
  possession: [0.5, 0.5] as [number, number],
  ballSpeed: null,
  sessionBefore: null as SessionSummary | null,
  lastResult: null,
  matchTime: null as MatchTime | null,
  lastGoal: null,
  matchGoals: [] as LastGoal[],
  goalRatingsBefore: nickMap(),
  goalRatingsAfter: nickMap(),
  goalRatingsWallClock: null as number | null,
  sfsLedger: [] as SfsLedgerPlayer[],
  sfsMatchId: null as number | null,
};

/** A map keyed by a player's nick that can hold ANY nick: it has no prototype, so `constructor`,
 *  `toString` or `__proto__` are ordinary keys (on a plain object, assigning `__proto__` is a no-op and the
 *  other names read back as functions inherited from `Object.prototype`). Read it with `ownValue`. */
function nickMap(from?: Record<string, number>): Record<string, number> {
  return Object.assign(Object.create(null) as Record<string, number>, from);
}

/** name → rating (skips a player with no name or no rating) — the basis for freezing "before". */
function ratingsByName(players: HudPlayer[]): Record<string, number> {
  const out = nickMap();
  for (const p of players) {
    if (p.name && p.rating !== null) out[p.name] = p.rating;
  }
  return out;
}

/** Freezes, per player, the first post-goal 'live' rating that differs from "before"
 *  (`before` = goalRatingsBefore) — see the field's comment in HudState. With no entry in
 *  `before` for the name (a player with no rating at the instant of the goal), any rating already
 *  counts as a difference, so it freezes on the 1st tick. Once frozen, the name never changes
 *  again: that's what stops the chip from following the rating as it keeps decaying afterward (the
 *  2nd defect above). Returns the SAME reference when nothing changes (avoids a new object on
 *  every tick unnecessarily — there are ~22 ticks/s). */
function freezeGoalAfter(
  before: Record<string, number>,
  after: Record<string, number>,
  players: HudPlayer[],
): Record<string, number> {
  let next = after;
  for (const p of players) {
    if (!p.name || p.rating === null || hasOwnKey(next, p.name)) continue;
    const frozenBefore = ownValue(before, p.name);
    if (frozenBefore === undefined || p.rating !== frozenBefore) {
      if (next === after) next = nickMap(after);
      next[p.name] = p.rating;
    }
  }
  return next;
}

export function reduce(s: HudState, msg: ServerMsg): HudState {
  switch (msg.type) {
    case 'live': {
      const clock = msg.clock;
      const clockMax = clock != null ? Math.max(s.clockMax ?? 0, clock) : s.clockMax;
      return {
        ...s,
        phase: msg.phase ?? 'live',
        score: msg.score,
        clock,
        clockMax,
        overtime: msg.overtime,
        myRating: msg.myRating ?? null,
        pressure: msg.pressure ?? null,
        possession: msg.possession ?? s.possession,
        ballSpeed: msg.ballSpeed ?? null,
        teams: msg.teams ?? s.teams,
        arena: msg.arena ?? s.arena,
        session: msg.session ?? s.session,
        players: msg.players,
        // Freezes goalRatingsAfter on the 1st post-goal tick where each
        // player's rating differs from "before" (goalRatingsBefore, captured in the 'goal' case below).
        goalRatingsAfter: freezeGoalAfter(s.goalRatingsBefore, s.goalRatingsAfter, msg.players),
        lastGoal: msg.lastGoal ?? s.lastGoal,
        matchGoals: msg.matchGoals ?? s.matchGoals,
      };
    }
    case 'goal': {
      // The replay ECHO re-sends the
      // SAME goal (recorder.ts#stampGoalEcho only adds `impact`, wallClock
      // never changes) — a 2nd, genuinely DIFFERENT goal always gets a NEW
      // wallClock. Resetting the before/after window on the echo wiped the
      // Carta do lance's delta pill the instant act 2 arrived (before was
      // re-captured from `s.players`, which by then already reflects the
      // POST-goal rating — before caught up to after, delta silently became
      // 0/null). The window freezes ONCE, on the real goal; the echo only
      // updates `lastGoal`/`matchGoals`.
      //
      // Keyed off `s.lastGoal.wallClock` this broke
      // across a WS reconnect — every 'live' tick can ALSO overwrite `lastGoal`
      // (`lastGoal: msg.lastGoal ?? s.lastGoal`, mirroring the server's
      // `lastLive`), so a reconnect that lost this goal's OWN 'goal' dispatch
      // left `lastGoal` already pointing at it, with no window ever opened —
      // the next echo then wrongly matched and kept the PREVIOUS goal's
      // before/after. Fixed by keying off `goalRatingsWallClock`, which is
      // ONLY ever written by this branch, below.
      const isEcho = s.goalRatingsWallClock === msg.goal.wallClock;
      return {
        ...s,
        lastGoal: msg.goal,
        matchGoals: msg.history ?? s.matchGoals,
        // `s.players` here is still the 'live' tick before this event — the
        // goal's impact only reaches the rating on the FOLLOWING 'live' tick (measured: ~800ms of
        // delay). Freezing here, in the reducer, is deterministic: it doesn't depend on when the
        // goal_replay screen mounts (which only happens 1-3s later, on GoalReplayStart).
        goalRatingsBefore: isEcho ? s.goalRatingsBefore : ratingsByName(s.players),
        // new goal, new capture window for "after" (born without a prototype: see the note on initialHudState)
        goalRatingsAfter: isEcho ? s.goalRatingsAfter : nickMap(),
        goalRatingsWallClock: isEcho ? s.goalRatingsWallClock : msg.goal.wallClock,
      };
    }
    case 'feed': {
      const item: FeedItem = {
        eventType: msg.eventType,
        playerName: msg.playerName,
        team: msg.team ?? null,
        gameTime: msg.gameTime,
        wallClock: msg.wallClock,
        goalSpeed: msg.goalSpeed,
        overtime: msg.overtime,
        ballSpeed: msg.ballSpeed,
        side: msg.side,
        leverage: msg.leverage,
        diffAntes: msg.diffAntes,
        esteveAtras: msg.esteveAtras,
      };
      return {
        ...s,
        feed: [item, ...s.feed].slice(0, FEED_MAX),
        timeline: [...s.timeline, item],
      };
    }
    case 'reencontro':
      return {
        ...s,
        reencontros: [
          ...s.reencontros,
          { primaryId: msg.primaryId, name: msg.name, encounters: msg.encounters, history: msg.history },
        ],
      };
    case 'phase': {
      const entering = msg.phase === 'intro' || msg.phase === 'stinger';
      return {
        ...s,
        phase: msg.phase,
        session: msg.session ?? s.session,
        ...(entering ? CLEARED : {}),
        // Leaving the match (idle/postgame/freeplay) discards the ledger. The full
        // CLEARED doesn't work here — the podium still reads players/score/lastResult.
        ...(EM_PARTIDA.includes(msg.phase) ? {} : { sfsLedger: [], sfsMatchId: null }),
      };
    }
    case 'match-ended':
      return {
        ...s,
        phase: 'postgame',
        // `s.session` (BEFORE this line overwrites it) is the live value the HUD already
        // held during the match — it does NOT count the match that just ended. That's
        // exactly the podium's "before" for the session strip's count-up; the "after" is
        // `msg.session` itself, already in `session` below.
        sessionBefore: s.session,
        session: msg.session ?? s.session,
        lastResult: {
          result: msg.result,
          team0: msg.team0,
          team1: msg.team1,
          scores: msg.scores,
          brokenRecords: msg.brokenRecords,
          careerMvps: msg.careerMvps,
        },
        matchTime: matchTimeDe(msg.tempo),
        feed: [],
        timeline: [],
        reencontros: [],
        sfsLedger: [], // the ledger dies with the match, like the feed and the timeline
        sfsMatchId: null,
      };
    case 'session-ended':
      return { ...initialHudState, session: s.session };
    case 'status':
      return s; // legacy: the phase is driven by 'phase' messages and live's phase field
    case 'tournament-advance':
      return { ...s, tournamentAdvance: { round: msg.round, seriesScore: msg.seriesScore, status: msg.status, event: msg.event } };
    case 'sfs-ledger':
      return { ...s, sfsLedger: msg.players, sfsMatchId: msg.matchId };
    default:
      return s;
  }
}
