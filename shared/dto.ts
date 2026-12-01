// shared/dto.ts
// HTTP contracts between server and web (QUAL-008): every real API payload has ONE
// definition here, imported by both sides — server/src/stats.ts assembles the data,
// web/src/portal/api.ts just passes it through (re-export) to the pages. Direct
// relative import (no new workspace/package.json): NodeNext (server) requires the
// .js extension in the specifier; moduleResolution "bundler" (web) also accepts that
// way of writing it, so no tsconfig had to change (only the relative path varies with
// each file's depth).
// A type used on only one side (e.g. web's `Overview`/`Setting`, server's
// `Range`/`Dossier`) stays where it already was — it isn't duplication, it doesn't
// move here.

/**
 * Body of every API error response (I18N-003). `error` is the usual
 * pt-BR message (kept for compat — nothing that already reads this field breaks);
 * `code` is stable, short and snake_case — the client translates by it at a
 * single point (`web/src/portal/api.ts`, the `err.*` dictionary). An unknown `code`
 * on the client (or a missing one) falls back to showing the `error` string as-is.
 */
export interface ApiError { error: string; code: string }

export interface PeriodStats {
  matches: number; wins: number; losses: number; winRate: number;
  goals: number; assists: number; saves: number; shots: number; demos: number; mvps: number;
  perGame: { goals: number; assists: number; saves: number; shots: number; score: number };
  shotAccuracy: number;
  avgRating: number;
  /** percentile of the average (5pp bands, 0-100) within the local base of frozen
   *  ratings + the population's n — "6.4 · better than ~55% of this base (n=1115)".
   *  Absent if the base doesn't have a frozen rating yet. */
  notaPercentil?: { band: number; n: number };
  // 1st BallHit after my RoundStarted, summed over the period. Outside the rating.
  // Optional on purpose (not required): data first, without forcing a web/ fixture
  // that doesn't know the field yet (the visual surface is a separate ticket, out of
  // scope here).
  kickoffsWon?: number;
}

export interface MyMatch {
  id: number;
  guid: string;
  startedAt: string;
  endedAt: string;
  map: string | null;
  team: number;
  myScore: number;
  theirScore: number;
  outcome: 'win' | 'loss';
  minutes: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  demos: number;
  score: number;
  rating: number;
}

/**
 * GET /api/matches — MyMatch + the extra fields the listing filters and highlights.
 *
 * `outcome` is the ONLY field the listing widens relative to `MyMatch`: the list is
 * the only surface that shows an **abandoned** match, and abandoned has neither a W
 * nor an L. `MyMatch` stays binary on purpose — it's the base for EVERY aggregate
 * (periodStats, records, tournament, dashboards), and that's exactly why the
 * `countsAsMatch` rule doesn't change: the abandoned match shows up, but doesn't count.
 *
 * Heads-up for whoever's next: the compiler does NOT catch on its own what breaks with
 * the third value — `m.outcome === 'win'` still compiles, and the `total - wins` the
 * listing used to count losses would slip through silently, turning every power outage
 * into an invented loss. The listing's two counters were found by reading the code, and
 * are isolated in `resumoDaJanela` (Matches.tsx) with its own test. Any new surface that
 * consumes `MatchListRow` needs to ask itself the same question.
 */
export interface MatchListRow extends Omit<MyMatch, 'outcome'> {
  outcome: 'win' | 'loss' | 'abandoned';
  otSeconds: number | null;
  endedReason: string | null;
  /** 1 = W.O. detected (score differs, no OT, final clock above the threshold) ·
   *  0 = normal end (or our own forfeit, which already has its own endedReason) · NULL =
   *  unknown (history predating this feature, never reclassified).
   *  INFORMATIONAL badge only — Owner's call: does NOT change W/L or `endedReason`.
   *  Optional (same default as kickoffsWon): dedup from the server×portal merge — both
   *  branches had declared the field. */
  walkover?: number | null;
  /** ("carried and still lost"): a rating >= 8.0 in a loss — the case every player
   *  remembers and no scoreboard records. Badge on the portal; its own record in
   *  personalBests (ratingLoss). */
  carried?: boolean;
  /** biggest deficit my team faced (0 = never behind) → "comeback" filter */
  maxDeficit: number;
  /** hardest-hit goal of the match, by any scorer */
  bestGoalSpeed: number | null;
}

export interface RatingPoint { startedAt: string; rating: number; outcome: 'win' | 'loss' }

/**
 * Career goal count broken down by goal-moment key (shared/goal-moment.ts —
 * `momentoDoGol`'s `chave`, e.g. "momentoVirada"), for the GOAL screen's ordinal
 * ("12th COMEBACK GOAL OF THE CAREER"). Field on
 * HudSummary (GET /api/hud/summary), OPTIONAL: an old server doesn't send it, and no
 * persisted name changes because of it.
 */
export interface CareerGoalMoments {
  /** every ended, decided match's Goal by the Owner (every confirmed profile, read through each match's titular) — same denominator as PeriodStats.goals for the 'all' window. */
  total: number;
  /** count per momentoDoGol `chave`. A goal below LEVERAGE_GATE or matching no branch
   *  isn't here (same "no moment" outcome the live HUD chip already shows — not missing data). */
  byMoment: Record<string, number>;
  /** counted in `total` but too old to classify — see `unclassifiableReasons`. */
  unclassifiable: number;
  /** which INPUT is missing for the `unclassifiable` goals (e.g. "t0/t1 before the goal,
   *  not persisted before this metadata scheme existed"). Empty when everything's reconstructible. */
  unclassifiableReasons: string[];
}

export interface RecentMatch extends MyMatch {
  mvp: boolean;
  otSeconds: number | null;
  playlist: string | null;
  bestGoal: { speed: number | null; dist: number | null };
  /** same rule as MatchListRow.carried — computed on the server, in one place only */
  carried?: boolean;
}

export interface PersonalBest {
  id: string;
  label: string;
  value: number;
  display: string; // already formatted (the unit varies too much for the front-end to guess)
  at: string | null; // ISO of the match's start
  matchId: number | null;
}

/**
 * A personal record (same `id`/`label` as PersonalBest) that a just-ended match broke or
 * tied, on `match-ended` (server/src/recorder.ts) — podium revamp. A design
 * decision: the record comes from the SERVER so the HUD never compares against a
 * `/api/stats/bests` snapshot that might already include this very match.
 *
 * Compares this match against the best value STRICTLY BEFORE it (the match itself is
 * excluded from the "previous" side). No earlier record for this id at all (this match
 * sets the first one) does NOT appear here: with no earlier record there is nothing to
 * have beaten — the old "previous: null counts as broken" behavior invented a phantom
 * "streak of 1" record on someone's first-ever win. `previous` is therefore always a
 * real, positive earlier value here.
 * The very FIRST match of a career never appears here for ANY id either (same reason,
 * one level up — see server/src/stats.ts#matchBrokenRecords).
 */
export interface BrokenRecord {
  id: string;
  label: string;
  previous: number;
  value: number;
  /** true = matched `previous` exactly */
  tied: boolean;
}

/**
 * One row of `match-ended`'s `scores` (WebSocket, server/src/recorder.ts#endMatch) — not
 * an HTTP payload like the rest of this file, but declared here anyway (podium revision
 * t1, 2026-09-27) so `isMe` has one definition instead of the server's inferred object
 * literal and web/src/hud/state.ts's hand-copied type drifting apart. web/src/hud/state.ts
 * re-exports this as `PlayerScore` — its existing callers are unaffected.
 */
export interface PlayerScore {
  name: string;
  team: number;
  rating: number | null; // match's final Statfeed Score
  // Individual podium stats (wire contract, 08/13 dispatch — the recorder squad
  // enriches the query in server/src/recorder.ts, ~l.451). All 7
  // arrive TOGETHER or NONE at all: the old payload has no such field (it's not 0!) —
  // presence is detected by `hasStatColumns` (postgameStats.ts). A real 0 (a player
  // who did nothing) is a legitimate value and renders dimmed, see leader().
  score?: number;
  goals?: number;
  assists?: number;
  saves?: number;
  shots?: number;
  touches?: number;
  demos?: number;
  // RL's REAL MVP (the "RL MVP" column, 08/13 afternoon dispatch — source: stat_events
  // type='MVP', see server/src/recorder.ts#endMatch). Same wire contract as the
  // 7 stats above: arrives on EVERY row (true or false) in the new payload, absent
  // (undefined) in the old payload — presence detected by `hasMvpColumn`
  // (postgameStats.ts), the whole column disappears when absent.
  mvp?: boolean;
  /**
   * `players.is_me` for this row — with several Owner profiles, `true` ONLY on the titular's
   * row of the match (the oldest confirmed profile in it; server/src/owner.ts): the personal
   * record and career-MVP blocks are the USER's, never
   * another player's, even when that OTHER player is the match's real MVP — the podium
   * checks THIS field before hanging `brokenRecords`/`careerMvps` off the MVP block.
   * Optional: an old payload doesn't send it (same presence discipline as `mvp`).
   */
  isMe?: boolean;
}

export interface StyleBadge { type: string; playerId: number; playerName: string; count: number }

export interface MatchPlayerRow {
  primaryId: string; name: string; team: number;
  /** a confirmed Owner profile (`players.is_me`): can be `true` on more than one row of a match. The titular is `MatchDetail.myPrimaryId`. */
  isMe: boolean;
  score: number; goals: number; assists: number; saves: number; shots: number; demos: number;
  rating: number; touches: number;
  // how many kickoffs (1st BallHit after RoundStarted) in this match. Optional for
  // the same reason as PeriodStats.kickoffsWon (see there).
  kickoffsWon?: number;
}

/**
 * Metadata for a timeline event. The real shape varies by `type` (only Goal uses
 * goalSpeed/shotDist/height/lastTouch*), but it's always a subset of these fields —
 * it's what the recorder records (see server/src/stat-event-interpreter.ts). QUAL-008:
 * the two manual copies had drifted here — the server annotated `Record<string,
 * unknown>` (wider than the real data), the web side already used this specific shape.
 */
export interface TimelineEventMetadata {
  t0?: number; t1?: number; ot?: boolean;
  goalSpeed?: number; shotDist?: number; height?: number;
  lastTouchId?: number | null; lastTouchTeam?: number | null;
  /** CrossbarHit only: BallLocation (uu) + BallSpeed (km/h) + side (geometry, shadow) */
  x?: number; y?: number; z?: number; ballSpeed?: number;
  side?: 'offensive' | 'defensive' | null;
}

export interface TimelineEvent {
  type: string; playerName: string | null; gameTime: number | null;
  metadata: TimelineEventMetadata;
  /** Goal only: the Statfeed Score's leverage (score × clock situation, capped at 3.0) */
  leverage?: number;
  /** Goal only: who had the last touch (metadata stores the id; the front-end only knows names) */
  lastTouchName?: string | null;
}

/** GET /api/matches/:id — everything the match's three read surfaces consume. */
export interface MatchDetail {
  id: number; guid: string | null; startedAt: string; endedAt: string | null; map: string | null;
  team0Score: number; team1Score: number;
  /** the Owner's team in this match = the TITULAR's team (the oldest confirmed profile in it); null if no confirmed profile played it */
  myTeam: number | null;
  /** the titular's `primaryId` (the Owner in THIS match); null when no confirmed profile played it. */
  myPrimaryId?: string | null;
  /** win/loss is derived on read from the titular and the score (never the stored orientation); null without a titular */
  result: string | null;
  endedReason: string | null;
  /** same informational badge as MatchListRow.walkover — see there. */
  walkover?: number | null;
  overtime: boolean;
  otSeconds: number | null;
  minutes: number;
  /** goals that paid the garbage-time cut (situation 0.6) — the post-game row DECLARES
   *  the cut instead of leaving the player reading "the rating robbed me". */
  garbageGoals?: number;
  /** percentile of MY rating in this match (5pp bands) within the local base. */
  notaPercentil?: { band: number; n: number };
  /** [team0, team1] in 0..1; null in matches predating the aggregates column */
  possession: [number, number] | null;
  /** name → boost spent. The Stats API does NOT send the opponent's boost — only my team is reliable. */
  boostSpent: Record<string, number>;
  players: MatchPlayerRow[];
  timeline: TimelineEvent[];
  styleBadges: StyleBadge[];
}

export interface CatalogEntry {
  primaryId: string; name: string;
  matchesTogether: number; asAlly: number; asOpponent: number;
  winsWith: number; lossesWith: number; winsAgainst: number; lossesAgainst: number;
  lastSeen: string;
}

// ── Statistics (GET /api/stats/totals?period=) ──
// Contract written before the two squads implemented their sides (one assembles it on
// the server, the other consumes it on the portal) — this is what let the two tracks
// run in parallel without seeing each other's code.
// Everything is about the Owner (every confirmed profile, through each match's titular) and follows the same `countsAsMatch` rule as
// myMatches: an abandoned match doesn't count toward ANYTHING (only the
// `results.abandoned` counter).

/** An extreme: the value + the match it happened in (link) + the clock when it's a play. */
export interface StatExtreme {
  value: number;
  matchId: number;
  startedAt: string;
  /** PLAY extremes only (goal): seconds on the game clock, like stat_events.game_time */
  gameTime?: number | null;
  ot?: boolean;
}

/** A breakdown row (by mode / by arena). */
export interface SplitLine { matches: number; wins: number; losses: number; winRate: number; avgRating: number }

export interface StatTotals {
  /** window the server resolved from `period` (ISO; null = open-ended) */
  range: { from: string | null; to: string | null };
  /** the usual aggregate — matches/W/L/winRate/goals/…/perGame/shotAccuracy/avgRating/mvps/kickoffsWon */
  base: PeriodStats;
  /** points (match_players.score) summed over the period */
  score: number;
  time: {
    /** minutes played, summed (MyMatch.minutes), and the average per match */
    minutes: number;
    avgMinutes: number | null;
    /** longest match (value = minutes) */
    longest: StatExtreme | null;
    overtimeMatches: number;
    /** overtime seconds summed (matches.overtime_seconds) */
    overtimeSeconds: number;
    /** longest overtime (value = seconds) */
    longestOvertime: StatExtreme | null;
  };
  results: {
    /** wins with maxDeficit >= 2 — the SAME rule as the listing (Matches.tsx#buildMatchRows) */
    comebacks: number;
    /** matches with 3+ goals of mine */
    hatTricks: number;
    forfeits: number;
    walkovers: number;
    /** fragments of an outage in the period — informational, outside everything else */
    abandoned: number;
    /** best match of the period by metric (value = the metric; rout = margin in the win) */
    best: Record<'goals' | 'assists' | 'saves' | 'shots' | 'demos' | 'score' | 'rating' | 'rout', StatExtreme | null>;
    /** worst rating and worst loss (value = a NEGATIVE margin, e.g. -4) */
    worst: Record<'rating' | 'rout', StatExtreme | null>;
    winStreakBest: number;
    winStreakCurrent: number;
    lossStreakWorst: number;
    // the other side of the score — everything derived from MyMatch.theirScore
    /** Everything about the TEAM, not the player (found while reviewing: my goals minus
     *  the opponent's goals gave -531, a number meaningless to the player). goalsFor = my
     *  score summed, goalsAgainst = their score summed, goalDiff = goalsFor − goalsAgainst
     *  (the score margin, -30 in the real base). MY goals stay in base.goals. */
    goalsFor: number;
    goalsAgainst: number;
    goalDiff: number;
    /** matches without conceding a goal */
    cleanSheets: number;
    /** the OPPONENT team's Goal with game_time <= 60 in regulation (ot=false) — "conceded in the last minute" */
    goalsAgainstLastMinute: number;
    /** W/L only in matches that went to overtime */
    overtimeRecord: { wins: number; losses: number };
    /** W/L in matches decided by 1 goal */
    oneGoalRecord: { wins: number; losses: number };
  };
  /**
   * Adding 3v3 and 2v2 into one single total says nothing — split by mode and by
   * arena instead. byMode's key = "1v1" | "2v2" | "3v3" | "4v4" (players on MY team in
   * the match, match_players); byArena's key is the raw matches.map (the portal
   * prettifies it with arenaLabel). Only matches that count (countsAsMatch).
   */
  splits: { byMode: Record<string, SplitLine>; byArena: Record<string, SplitLine> };
  /**
   * MY stat_events by type in the period — EVERY type recorded, no fixed list
   * (CenterBall, ClearBall, KickoffWon, EpicSave, Savior, BicycleHit, BicycleGoal,
   * AerialGoal, LongGoal, PoolShot, BackwardsGoal, TurtleGoal, FlipReset, HatTrick,
   * Playmaker, OvertimeGoal, LowFive, BreakoutDamage, CrossbarHit, Demolish, Shot,
   * Goal, Save, Assist, MVP, Win…). CrossbarHit also comes split into
   * CrossbarHitOffensive/CrossbarHitDefensive by `side` (the same CASE as
   * stats.ts#matchStyleBadges). A new type in the game shows up here without changing
   * the contract; the portal labels the ones it knows and shows the raw name for the rest.
   */
  events: Record<string, number>;
  goals: {
    /** denominators for the averages: how many of my goals have each metadata field (an old goal has none) */
    withSpeed: number;
    withDist: number;
    withHeight: number;
    avgSpeed: number | null;
    avgDist: number | null;
    avgHeight: number | null;
    /** km/h */
    fastest: StatExtreme | null;
    slowest: StatExtreme | null;
    /** meters (shotDist) */
    farthest: StatExtreme | null;
    closest: StatExtreme | null;
    /** meters (height) */
    highest: StatExtreme | null;
    /** clock: value = seconds ELAPSED in the match (300 - game_time; OT adds 300 + game_time) */
    earliest: StatExtreme | null;
    latest: StatExtreme | null;
    overtimeGoals: number;
    /** my goals that had an Assist from my team at the same instant (same rule as match/shared.tsx#montarLances) */
    assisted: number;
  };
  /** average possession of MY team (0..1) in matches that have `aggregates` */
  possession: { avg: number | null; matches: number };
  /** boost spent by me (aggregates.boostSpent under my name) */
  boost: { total: number; avgPerMatch: number | null; matches: number };
  /** my ball_touches */
  touches: { total: number; perMatch: number | null };
}

// ── The Owner and their profiles (GET/POST/DELETE /api/me) ──
// Only ADDS: no existing field changes name or type. One Owner, several Profiles: `players.is_me = 1`
// can be on more than one row. Built by server/src/owner.ts.

/** A confirmed profile of the Owner (a `players` row with `is_me = 1`). */
export interface OwnerProfileDto {
  primaryId: string;
  name: string;
  isMe: true;
  lastSeen: string;
  /** real matches in which this profile is the TITULAR — the sum over profiles is the career total */
  matches: number;
}

/** A player who might be another account of the Owner (a suggestion, never a confirmation). */
export interface OwnerCandidate {
  primaryId: string;
  name: string;
  /** orphan matches (real matches with no confirmed profile) this player is in */
  matches: number;
  /** same nick (case-insensitive) as the CURRENT name of a confirmed profile */
  sameName: boolean;
  suggested: boolean;
  dismissed: boolean;
  /** > 0: already shared a match with a confirmed profile — never suggested; confirming needs `confirm: true` */
  sharedMatches: number;
}

export interface OwnerMe {
  /** compatibility nickname: the confirmed profile seen last (null without an Owner) */
  primaryId: string | null;
  name: string | null;
  /** titular precedence: the oldest first */
  profiles: OwnerProfileDto[];
  /**
   * Every `suggested` (no cap) + every `dismissed` one still eligible (no cap, highest presence first: it is the
   * list the portal uses to undo a dismissal) + up to 5 other eligibles + up to 3 with `sharedMatches > 0`;
   * [] without an Owner or without orphan matches. Clients decide by the error `code`, never by HTTP status
   * (there are two 409s: `profile_shares_matches` on `POST /api/me` and `profile_is_confirmed` on `/api/me/dismiss`).
   */
  candidates: OwnerCandidate[];
  /** 'off' = the Owner said "I have no other account": no candidate comes `suggested` */
  suggestions: 'on' | 'off';
  /** real matches with no confirmed profile */
  orphanMatches: number;
}
