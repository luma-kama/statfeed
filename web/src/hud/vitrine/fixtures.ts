// web/src/hud/vitrine/fixtures.ts
// FAKE data for showcase mode (community skins): a ServerMsg
// script per scene, folded over the SAME reducer in state.ts that the production
// WebSocket feeds — never a second, made-up state. Names, arena and value ranges
// are plausible (derived from the same fields server/src/recorder.ts emits, and
// from the real fixture server/fixtures/sample-session.ndjson), but the players
// are FICTIONAL — this module is never read by the collector/recorder, only by
// the client-side driver (useVitrine.ts). Everything here is literal and
// deterministic: zero Math.random(), zero I/O. The only real-clock dependency is
// `now` (an injectable parameter — defaults to Date.now() only at the production
// edge) for the relative `session.since` ("Xmin ago"), which needs to keep making
// sense no matter what day the showcase is opened.
import type { BrokenRecord, CareerGoalMoments, PersonalBest } from '../../../../shared/dto.js';
import { EMPTY_SESSION } from '../state';
import type { HudPlayer, LastGoal, PlayerScore, ServerMsg, SessionSummary } from '../state';
import type { MatchTime } from '../matchTime';
import type { TouchPoint } from '../heatmap';
import type { VitrineFlag, VitrineScene } from './vitrine';
// reused here on purpose: the "which record wins" priority
// rule lives in ONE place (Podium.tsx), never re-derived for the fixture.
import { pickRecord } from '../Podium';

export const VITRINE_ME = { primaryId: 'steam:vitrine-vantage', name: 'Vantage' };
const HALCYON = { primaryId: 'epic:vitrine-halcyon', name: 'Halcyon' };
const RIDGEBACK = { primaryId: 'psn:vitrine-ridgeback', name: 'Ridgeback' };
const COMET = { primaryId: 'xbl:vitrine-comet', name: 'Comet' };

// Roster of synthetic names (third-party nicks stay out of
// public media): third-party names for `?names=synthetic` (maskNames.ts) — same
// one-word call-sign style as the 3 above. Today's max is 4v4 (8 players, 7 third
// parties not counting the profile owner) — hence 7 names. Cinder/Onyx/Solstice/Meridian
// were added later.
// The list lives in shared/mask-names.ts (the mask now also runs
// in the server's publisher). Re-exported so the web imports that already point
// here don't have to change.
export { SYNTHETIC_NAMES } from '../../../../shared/mask-names.js';

export const VITRINE_ARENA = 'EuroStadium_Night_P';

/** The showcase's "current" session: the same in every scene. `since` is
 * relative to `now` (not a fixed ISO) — otherwise "Xmin ago" would be wrong, or
 * huge, days later. */
function vitrineSession(now: number): SessionSummary {
  return {
    wins: 5,
    losses: 2,
    streak: 3,
    goalDiff: 9,
    mvps: 2,
    avgRating: 7.4,
    form: ['V', 'V', 'V', 'D', 'V'], // most recent first — 3 in a row matches streak:3
    since: new Date(now - 47 * 60_000).toISOString(),
  };
}

/** `vitrineSession`'s value ONE MATCH EARLIER — the podium's "before" for the
 * session strip's count-up (4→5 wins, 2→3 streak).
 * Sent on a `live` tick BEFORE `match-ended` so the reducer's own sessionBefore
 * capture (state.ts) does the real work — same mechanism as production, not a
 * separate vitrine-only code path. */
function vitrineSessionBefore(now: number): SessionSummary {
  return {
    wins: 4,
    losses: 2,
    streak: 2,
    goalDiff: 5,
    mvps: 1,
    avgRating: 7.3,
    form: ['V', 'V', 'D', 'V'],
    since: new Date(now - 47 * 60_000).toISOString(),
  };
}

function player(over: Partial<HudPlayer> & { primaryId: string; name: string; team: number }): HudPlayer {
  return {
    rating: null,
    score: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    demos: 0,
    touches: 0,
    carTouches: 0,
    boost: null,
    bBoosting: false,
    bDemolished: false,
    attacker: null,
    boostSpent: 0,
    eventCounts: {},
    ...over,
  };
}

// ── resumo (HudSummary): between-match screen aggregates, the same across every
// scene — record dates fixed in the past (never "today", so BestsTicker always
// falls into the same deterministic branch, see Hud.tsx#BestsTicker). ──
export const VITRINE_RESUMO = {
  streak: { current: 3, best: 5, isRecord: false },
  bests: [
    { id: 'goals', label: 'Mais gols numa partida', value: 4, display: '4 gols', at: '2026-02-02T20:00:00.000Z', matchId: 101 },
    { id: 'assists', label: 'Mais assistências', value: 3, display: '3 assistências', at: '2026-03-10T19:00:00.000Z', matchId: 118 },
    { id: 'saves', label: 'Mais defesas numa partida', value: 6, display: '6 defesas', at: '2026-04-22T21:00:00.000Z', matchId: 140 },
    { id: 'demos', label: 'Mais demolições numa partida', value: 3, display: '3 demolições', at: '2026-05-01T18:30:00.000Z', matchId: 151 },
    { id: 'goalSpeed', label: 'Gol mais forte', value: 132, display: '132 km/h', at: '2026-06-14T22:00:00.000Z', matchId: 170 },
    { id: 'winStreak', label: 'Maior sequência de vitórias', value: 5, display: '5 vitórias seguidas', at: '2026-07-02T20:00:00.000Z', matchId: 180 },
  ] as PersonalBest[],
  windows: [
    { id: 'today', label: 'HOJE', matches: 3, wins: 2, losses: 1, goals: 5, assists: 3, saves: 4, mvps: 1, avgRating: 7.1, series: [6.6, 7.9, 6.8] },
    {
      id: 'week',
      label: '7 DIAS',
      matches: 11,
      wins: 7,
      losses: 4,
      goals: 19,
      assists: 12,
      saves: 15,
      mvps: 3,
      avgRating: 6.9,
      series: [6.1, 7.2, null, 6.8, 7.5, 6.4, 7.0, 6.9, 7.8, 6.2, 7.1],
    },
    {
      id: 'month',
      label: '30 DIAS',
      matches: 34,
      wins: 19,
      losses: 15,
      goals: 58,
      assists: 31,
      saves: 47,
      mvps: 9,
      avgRating: 6.8,
      series: [6.4, 7.0, 6.7, null, 7.3, 6.5, 6.9, 7.6, 6.3, 7.0],
    },
    { id: 'all', label: 'SEMPRE', matches: 187, wins: 101, losses: 86, goals: 301, assists: 188, saves: 242, mvps: 41, avgRating: 6.7 },
  ],
  // Carta do lance's career ribbon (the optional field, shared/dto.ts):
  // goal C below (goalReplayScript) is a `momentoVirada` (leverage 2.1,
  // diffAntes 0, esteveAtras true) — with this field present the showcase
  // shows the FULL "12th comeback goal of the career" line (11 before this match +
  // this one), not just the "all"-window fallback (goalCard.ts#careerRibbon).
  career: { total: 301, byMoment: { momentoVirada: 11 }, unclassifiable: 6, unclassifiableReasons: ['leverage not persisted before the moment-fields schema'] } as CareerGoalMoments,
};

/**
 * Time + possession for the `postgame` scene. Plausible numbers that are CONSISTENT WITH EACH OTHER, not
 * pretty numbers: 4×2 is 6 goals × ~15s of replay + the initial kickoff ≈ 1:47
 * paused; 7:01 of wall time minus that 1:47 gives 5:14, which is regulation time
 * (5:00) plus the seconds spent on kickoff exits. `otSeconds: null` because **a
 * 4×2 never goes to overtime** — OT ends on the first goal, always by a margin of
 * 1; it's the "no overtime" case, where the field disappears from the screen (see
 * matchTime.ts). Until `match-ended` carries this itself, this is the ONLY source
 * for the block: in production `tempo` comes back `undefined` and the block
 * doesn't show up.
 */
export const VITRINE_TEMPO: MatchTime = {
  wallSeconds: 421,
  pausedSeconds: 107,
  otSeconds: null,
  possession: [0.54, 0.46],
};

/** 20 touches (10/10), spread across the field (uu) — the same on every run. */
export const VITRINE_TOUCHES: { matchId: number | null; myTeam: number | null; points: TouchPoint[] } = {
  matchId: 999,
  myTeam: 0,
  points: [
    { team: 0, x: -800, y: -3600 },
    { team: 0, x: 200, y: -3000 },
    { team: 0, x: -1600, y: -1800 },
    { team: 0, x: 900, y: -900 },
    { team: 0, x: -300, y: 400 },
    { team: 0, x: 1400, y: 1200 },
    { team: 0, x: -2000, y: 2600 },
    { team: 0, x: 600, y: 3400 },
    { team: 0, x: -700, y: 4300 },
    { team: 0, x: 1800, y: -4200 },
    { team: 1, x: 700, y: 3800 },
    { team: 1, x: -500, y: 3100 },
    { team: 1, x: 1700, y: 1900 },
    { team: 1, x: -1400, y: 900 },
    { team: 1, x: 300, y: -200 },
    { team: 1, x: -1900, y: -1500 },
    { team: 1, x: 1100, y: -2700 },
    { team: 1, x: -600, y: -3900 },
    { team: 1, x: 2200, y: -4600 },
    { team: 1, x: -2400, y: 4700 },
  ],
};

/** Zero-touches variant (podium `&v=zero`): first match of the session/career
 * — no touches recorded yet. `myTeam: null` matches `matchId: null`'s own "no
 * match on file" discipline (LastTouches, Hud.tsx/Podium.tsx) rather than
 * guessing a team for data that doesn't exist. */
export const VITRINE_TOUCHES_ZERO: { matchId: number | null; myTeam: number | null; points: TouchPoint[] } = {
  matchId: null,
  myTeam: null,
  points: [],
};

function idleScript(now: number): ServerMsg[] {
  return [{ type: 'phase', phase: 'idle', session: vitrineSession(now) }];
}

function liveScript(now: number, flags: ReadonlySet<VitrineFlag> = new Set()): ServerMsg[] {
  const session = vitrineSession(now);
  const goal1: LastGoal = {
    playerName: RIDGEBACK.name,
    team: 1,
    speedKmh: 88,
    shotFrom: null,
    impact: { x: 300, y: -5120, z: 250 },
    wallClock: 90_000,
  };
  const goal2: LastGoal = {
    playerName: VITRINE_ME.name,
    team: 0,
    speedKmh: 102,
    shotFrom: { x: -800, y: 2200, z: 180 },
    via: [],
    impact: { x: -150, y: 5120, z: 340 },
    wallClock: 151_000,
  };
  const players: HudPlayer[] = [
    player({ ...VITRINE_ME, team: 0, rating: 6.8, score: 240, goals: 1, saves: 1, shots: 3, touches: 34, carTouches: 19, boost: 55, bBoosting: true, boostSpent: 260, eventCounts: { Shot: 3, Save: 1, Goal: 1 } }),
    player({ ...HALCYON, team: 0, rating: 6.1, score: 150, assists: 1, shots: 1, touches: 21, carTouches: 10, boost: 22, boostSpent: 140, eventCounts: { Assist: 1, Shot: 1 } }),
    player({ ...RIDGEBACK, team: 1, rating: 6.9, score: 210, goals: 1, saves: 1, shots: 2, demos: 1, touches: 27, carTouches: 14, eventCounts: { Goal: 1, Save: 1, Demolish: 1 } }),
    player({ ...COMET, team: 1, rating: 5.4, score: 80, shots: 1, touches: 15, carTouches: 6, eventCounts: { Shot: 1 } }),
  ];
  // `zero` (the mock's "estado zero" button): kickoff of the SESSION's 1st
  // match — score 0×0, clock at the max, no rating yet (the engine hasn't
  // scored anything), roster present but blanked (same 4
  // seats, every stat zeroed, boost at a flat kickoff level) — NOT an empty
  // roster, that's a different (pre-roster) state the real `live` payload
  // also sends briefly but the mock never shows.
  //
  // Session: NOT `EMPTY_SESSION` (`since: null`) — that shape is
  // unreal: the server's `beginMatch()` INSERTs the new
  // match row and calls `computeSessionSummary()` BEFORE the first `live`
  // tick ever goes out (server/src/recorder.ts), so `since` is ALREADY the
  // in-progress match's own `startedAt` on the very first tick of a brand
  // new session — never `null` in production. `EMPTY_SESSION` masked a bug
  // in `Hud.tsx`'s old gate (`session.since === null`, fixed to
  // `wins + losses === 0`) that this fixture would never have caught on its
  // own. `since` here mirrors the real shape: THIS match's own start time.
  if (flags.has('zero')) {
    const blanked: HudPlayer[] = players.map((p) => ({
      ...p, rating: null, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, touches: 0, carTouches: 0, demos: 0,
      boost: p.boost === null ? null : 33, boostSpent: 0, bBoosting: false, eventCounts: {},
    }));
    const zeroSession: SessionSummary = { ...EMPTY_SESSION, since: new Date(now).toISOString() };
    return [{
      type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false, myRating: null,
      pressure: 0, possession: [0.5, 0.5], ballSpeed: null, teams: [], arena: VITRINE_ARENA,
      session: zeroSession, players: blanked,
    }];
  }
  return [
    // kickoff: only to pin clockMax=300 (the largest `clock` ever seen — the
    // timeline ruler uses this, not the feed events' `gameTime`) — without this
    // the feed pins (gameTime up to 250) fall OFF the ruler and stack up at the end.
    { type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false, players: [] },
    { type: 'feed', eventType: 'Shot', playerName: VITRINE_ME.name, team: 0, gameTime: 250, wallClock: 5_000 },
    { type: 'feed', eventType: 'Save', playerName: RIDGEBACK.name, team: 1, gameTime: 200, wallClock: 42_000 },
    { type: 'feed', eventType: 'Goal', playerName: RIDGEBACK.name, team: 1, gameTime: 170, wallClock: 90_000, goalSpeed: 88 },
    { type: 'goal', goal: goal1, history: [goal1] },
    { type: 'feed', eventType: 'Assist', playerName: HALCYON.name, team: 0, gameTime: 110, wallClock: 150_500 },
    { type: 'feed', eventType: 'Goal', playerName: VITRINE_ME.name, team: 0, gameTime: 108, wallClock: 151_000, goalSpeed: 102 },
    { type: 'goal', goal: goal2, history: [goal1, goal2] },
    // `rare` (the mock's "momento raro (exemplo)" button): the moment
    // board's LAST card-worthy feed item decides what's on screen — swap the
    // common Demolish for an extended-celebration flavor (FlipReset,
    // EVENT_META's own `rare: true`) to prove the foil/breathe treatment.
    flags.has('rare')
      ? { type: 'feed', eventType: 'FlipReset', playerName: HALCYON.name, team: 0, gameTime: 96, wallClock: 170_000 }
      : { type: 'feed', eventType: 'Demolish', playerName: RIDGEBACK.name, team: 1, gameTime: 96, wallClock: 170_000 },
    {
      type: 'live',
      phase: 'live',
      score: [1, 1],
      clock: 96,
      overtime: false,
      myRating: 6.8,
      pressure: 0.22,
      possession: [0.54, 0.46],
      ballSpeed: 76,
      teams: [],
      arena: VITRINE_ARENA,
      session,
      players,
    },
  ];
}

/** "goal_replay" scene: ends at ACT 1 of the 3rd goal (`impact: null` —
 * GoalReplay.tsx only draws the post/field, "act 2", once the echo arrives; see
 * `goalgeom.test.ts` for independent, complete coverage of that
 * geometry/ghosts, which doesn't depend on this scene). Act 1 is where the chip lives (GoalReplay.tsx only
 * draws it next to gr-scorer/gr-assist), and this is the act used to judge the
 * skin, and the one media gets recaptured from — goal C gives way
 * to act 1 so the showcase ALWAYS shows the new animation. The two earlier goals
 * (A/B) still carry a real `impact`, so `matchGoals` keeps carrying genuine act-2
 * data (it's just not what this scene DISPLAYS now) — real history, not removed.
 * Chip determinism: the 'live' BEFORE goal C pins `state.goalRatingsBefore`
 * at the instant of the 'goal' event (from `s.players`, see reduce()); the final
 * 'live' (after 'goal', already in goal_replay) carries the rating that differs
 * from the "before" and freezes `state.goalRatingsAfter`. Scorer 6.5→7.0
 * crosses the yellow→green band; assist
 * 6.0→6.3, smaller and without crossing a band, to show both cases (with and
 * without a color swap) work. */
function goalReplayScript(now: number, flags: ReadonlySet<VitrineFlag> = new Set()): ServerMsg[] {
  const session = vitrineSession(now);
  // `longnick`: a long nick to prove the shrink-to-fit
  // live — applies to every message that carries the scorer's name (goal
  // B/C, the roster entries, every feed event) so the rating-chip lookup
  // (keyed by NAME, ratingsByName) keeps working.
  const scorerName = flags.has('longnick') ? 'the.longest.nick.ever__' : VITRINE_ME.name;
  const goalA: LastGoal = { playerName: RIDGEBACK.name, team: 1, speedKmh: 88, shotFrom: null, impact: { x: 300, y: -5120, z: 250 }, wallClock: 60_000 };
  const goalB: LastGoal = { playerName: scorerName, team: 0, speedKmh: 95, shotFrom: null, impact: { x: -650, y: 5120, z: 200 }, wallClock: 180_000 };
  // The fixed scene only ever showed ONE
  // combination (blue, aerial, with assist, rare) — no way to compare the
  // mock's other cells without a 2nd, parametrized showcase mode. `?v=` flags
  // (parseVitrineFlags, vitrine.ts) only touch THIS goal's own fields — the
  // roster's team assignments elsewhere stay put on purpose: the goal_replay
  // phase is a full-screen takeover, no other panel is ever visible next to it.
  const orange = flags.has('t1');
  const ground = flags.has('ground');
  const common = flags.has('common');
  const goalC: LastGoal = {
    playerName: scorerName,
    team: orange ? 1 : 0,
    speedKmh: 128,
    // x AND y both flip sign for orange — shotMapPoint's team-normalizing
    // transform (goalgeom.ts) multiplies both by attackedSign(team), so
    // reusing the SAME raw {x, y} for team 1 lands the origin at a
    // DIFFERENT mapped position (found live: the ball/halo/label fell
    // outside the figure's crop window and got clipped) — flipping both
    // reproduces the equivalent visual geometry, just recoloured.
    shotFrom: { x: orange ? 1200 : -1200, y: orange ? -1400 : 1400, z: ground ? 30 : 120 },
    impact: null, // act 1 — see the function's comment
    speedRecord: !common,
    wallClock: 301_000,
  };
  // rating BEFORE goal C: becomes `state.goalRatingsBefore` at the instant of
  // the 'goal' event — same stats/roster as `players`, just the rating (and what
  // goal C hasn't credited yet: VITRINE_ME's goal and HALCYON's assist) lower.
  const playersBeforeGoalC: HudPlayer[] = [
    player({ ...VITRINE_ME, name: scorerName, team: 0, rating: 6.5, score: 380, goals: 1, assists: 0, saves: 1, shots: 5, touches: 52, carTouches: 28, boost: 45, boostSpent: 420, eventCounts: { Shot: 5, Save: 1, Goal: 1 } }),
    player({ ...HALCYON, team: 0, rating: 6.0, score: 240, assists: 0, shots: 2, touches: 34, carTouches: 15, boost: 68, boostSpent: 230, eventCounts: { Shot: 2 } }),
    player({ ...RIDGEBACK, team: 1, rating: 7.0, score: 310, goals: 1, saves: 2, shots: 3, demos: 1, touches: 44, carTouches: 22, eventCounts: { Goal: 1, Save: 2, Demolish: 1 } }),
    player({ ...COMET, team: 1, rating: 5.1, score: 130, shots: 2, touches: 26, carTouches: 11, eventCounts: { Shot: 2 } }),
  ];
  // rating AFTER goal C: scorer 6.5→7.0, assist
  // 6.0→6.3 — the other stats already credit the goal/assist.
  const players: HudPlayer[] = [
    player({ ...VITRINE_ME, name: scorerName, team: 0, rating: 7.0, score: 420, goals: 2, assists: 0, saves: 1, shots: 6, touches: 58, carTouches: 31, boost: 40, boostSpent: 480, eventCounts: { Shot: 6, Save: 1, Goal: 2 } }),
    player({ ...HALCYON, team: 0, rating: 6.3, score: 260, assists: 1, shots: 2, touches: 37, carTouches: 17, boost: 65, boostSpent: 260, eventCounts: { Assist: 1, Shot: 2 } }),
    player({ ...RIDGEBACK, team: 1, rating: 7.0, score: 310, goals: 1, saves: 2, shots: 3, demos: 1, touches: 44, carTouches: 22, eventCounts: { Goal: 1, Save: 2, Demolish: 1 } }),
    player({ ...COMET, team: 1, rating: 5.1, score: 130, shots: 2, touches: 26, carTouches: 11, eventCounts: { Shot: 2 } }),
  ];
  // `common`: a NAMED but non-rare moment ("botou na frente" is common, team
  // frame) instead of the default virada.
  // Leverage 1.3 with diffAntes 0 at gameTime
  // 18s doesn't exist in the engine (situation "ahead" alone is already ~1.4,
  // and 18s-remaining always carries at least the "above:10" clock multiplier
  // on top of it) — reuses the SAME real value the virada branch already
  // documents (1.4 tiebreak × 1.5 above:10 = 2.1), same clock window.
  const momentFeed: ServerMsg = common
    ? { type: 'feed', eventType: 'Goal', playerName: scorerName, team: goalC.team, gameTime: 18, wallClock: 301_000, goalSpeed: 128, leverage: 2.1, diffAntes: 0, esteveAtras: false }
    : {
        // leverage 2.1 = the engine's real value (situation "tiebreak" 1.4 ×
        // clock 18s "above:10" 1.5 — fictional but plausible data,
        // stamped as an example on the showcase).
        type: 'feed', eventType: 'Goal', playerName: scorerName, team: goalC.team, gameTime: 18, wallClock: 301_000, goalSpeed: 128, leverage: 2.1, diffAntes: 0, esteveAtras: true,
      };
  return [
    // kickoff: only to pin clockMax=300 (same reason as liveScript above).
    { type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false, players: [] },
    { type: 'feed', eventType: 'Shot', playerName: scorerName, team: 0, gameTime: 248, wallClock: 55_000 },
    { type: 'feed', eventType: 'Goal', playerName: RIDGEBACK.name, team: 1, gameTime: 245, wallClock: 60_000, goalSpeed: 88 },
    { type: 'goal', goal: goalA, history: [goalA] },
    { type: 'feed', eventType: 'Save', playerName: HALCYON.name, team: 0, gameTime: 210, wallClock: 95_000 },
    { type: 'feed', eventType: 'Shot', playerName: scorerName, team: 0, gameTime: 133, wallClock: 175_000 },
    { type: 'feed', eventType: 'Goal', playerName: scorerName, team: 0, gameTime: 130, wallClock: 180_000, goalSpeed: 95 },
    { type: 'goal', goal: goalB, history: [goalA, goalB] },
    { type: 'feed', eventType: 'Shot', playerName: scorerName, team: 0, gameTime: 20, wallClock: 300_500 },
    // `noassist`: no Assist feed event at all — goalAssister (correlation.ts)
    // then finds nothing within the window, same as a real unassisted goal.
    ...(flags.has('noassist') ? [] : [{ type: 'feed', eventType: 'Assist', playerName: HALCYON.name, team: 0, gameTime: 19, wallClock: 300_800 } as ServerMsg]),
    // `ground`: no AerialGoal flavor — the height stat cell is gated on this
    // flavor (badges.includes('AerialGoal')), not on shotFrom.z alone.
    ...(ground ? [] : [{ type: 'feed', eventType: 'AerialGoal', playerName: scorerName, team: 0, gameTime: 19, wallClock: 300_900 } as ServerMsg]),
    // 2 'live' ticks with the rating BEFORE goal C — see the function's comment.
    { type: 'live', phase: 'live', score: [1, 1], clock: 16, overtime: false, players: playersBeforeGoalC },
    { type: 'live', phase: 'live', score: [1, 1], clock: 16, overtime: false, players: playersBeforeGoalC },
    // MOMENT chip: 1x1 before goal C, VITRINE_ME's team was
    // behind (0x1 after goal A) → COMEBACK GOAL (or the `common` variant above).
    momentFeed,
    { type: 'goal', goal: goalC, history: [goalA, goalB, goalC] },
    {
      type: 'live',
      phase: 'goal_replay',
      score: [2, 1],
      clock: 15,
      overtime: false,
      myRating: 7.0,
      pressure: 0.4,
      possession: [0.58, 0.42],
      ballSpeed: null,
      teams: [],
      arena: VITRINE_ARENA,
      session,
      players,
    },
  ];
}

/**
 * "goal_replay_act2" scene (DIRECT ACCESS ONLY — `?vitrine=goal_replay_act2`,
 * not in the LOOP): the SAME script as goal_replay, plus the replay's echo
 * arriving for goal C (`impact`/no `via`, a post-less entry) — the transition
 * the Carta do lance's figure animates IN PLACE (GoalReplay.tsx#CardFigure,
 * `.act2`), never a 2nd screen. Needed because goal_replay itself deliberately
 * freezes at act 1 (see that function's own comment — it's still the scene the
 * skin gets judged from) and, until this scene existed, there was NO showcase
 * access to act 2 at all.
 */
function goalReplayAct2Script(now: number, flags: ReadonlySet<VitrineFlag> = new Set()): ServerMsg[] {
  const scorerName = flags.has('longnick') ? 'the.longest.nick.ever__' : VITRINE_ME.name;
  const goalA: LastGoal = { playerName: RIDGEBACK.name, team: 1, speedKmh: 88, shotFrom: null, impact: { x: 300, y: -5120, z: 250 }, wallClock: 60_000 };
  const goalB: LastGoal = { playerName: scorerName, team: 0, speedKmh: 95, shotFrom: null, impact: { x: -650, y: 5120, z: 200 }, wallClock: 180_000 };
  const orange = flags.has('t1');
  const ground = flags.has('ground');
  // SAME goal C as goalReplayScript (SAME flags), now with the echo: entry
  // point near the top-left of the goal mouth, a plausible landing spot for
  // the shot origin below — mirrored to the other post when `t1` flips the
  // attacked side.
  const goalCWithEcho: LastGoal = {
    playerName: scorerName,
    team: orange ? 1 : 0,
    speedKmh: 128,
    // same x/y flip as goalReplayScript's goalC — see its comment.
    shotFrom: { x: orange ? 1200 : -1200, y: orange ? -1400 : 1400, z: ground ? 30 : 120 },
    // y flips too — orange attacks -Y, so
    // their goal line sits at y=-5120, not +5120. Only flipping x left the
    // impact point OUTSIDE the pitch for `t1` (shotPath/shotMapPoint clamp to
    // the real field bounds, so the trajectory's entry point landed on the
    // wrong goal line and the distance stat came out ~66m instead of a
    // believable shot distance).
    impact: { x: orange ? 300 : -300, y: orange ? -5120 : 5120, z: 280 },
    speedRecord: !flags.has('common'),
    wallClock: 301_000,
  };
  return [
    ...goalReplayScript(now, flags),
    { type: 'goal', goal: goalCWithEcho, history: [goalA, goalB, goalCWithEcho] },
  ];
}

/**
 * Podium ("Capa do jogo") variant flags:
 *  - `t1`: my team (VITRINE_ME/HALCYON) plays as team 1 (orange) instead of 0 —
 *    same flag name/meaning as goal_replay's, reused rather than minting a 2nd one.
 *  - `loss`: I lose 2×4 instead of winning 4×2 — no stinger/slam/confetti (Podium.tsx).
 *  - `record`: `brokenRecords` ships a broken (not tied) personal record.
 *  - `tied`: `brokenRecords` ships a TIED record (`tied: true`) — its own ribbon text.
 *  - `zero`: 1st match of the session AND the career — sessionBefore is all-zero,
 *    careerMvps is 1, and touches come back empty (useVitrine.ts swaps the fixture).
 * A `live` tick precedes `match-ended` carrying the session's "before" value, so
 * the reducer's own sessionBefore capture (state.ts) does the real work — the
 * vitrine never bypasses the production mechanism it's showing off.
 */
function postgameScript(now: number, flags: ReadonlySet<VitrineFlag> = new Set()): ServerMsg[] {
  const t1 = flags.has('t1');
  const isLoss = flags.has('loss');
  const isZero = flags.has('zero');
  // A vitrine that ALWAYS puts the user as MVP hides a whole bug class (the
  // record/ordinal would happen to be on the right row by accident, every single
  // time). `otherMvp` puts the crown on a TEAMMATE instead — the user (isMe: true)
  // stops being the MVP, but the record fields (always the user's, server-side)
  // don't move with the crown.
  const otherMvp = flags.has('otherMvp');
  const noMvp = flags.has('noMvp'); // nobody wears the crown
  const meTeam = t1 ? 1 : 0;
  const oppTeam = t1 ? 0 : 1;
  const meScore = isLoss ? 2 : 4;
  const oppScore = isLoss ? 4 : 2;
  const team0 = t1 ? oppScore : meScore;
  const team1 = t1 ? meScore : oppScore;

  // A loss RESETS the streak (2→0, not 2→3 like a win) — reusing
  // `vitrineSession`'s WIN numbers for `&v=loss` would never show the streak
  // counting DOWN. Realistic loss numbers: losses +1 from
  // `vitrineSessionBefore`, wins unchanged, streak reset to 0 — this is what
  // makes PodiumSessionStrip's "land directly, no count-down" behavior
  // (Podium.tsx) observable at all.
  const sessionAfter = isZero
    ? { wins: 1, losses: 0, streak: 1, goalDiff: meScore - oppScore, mvps: 1, avgRating: 8.2, form: ['V'], since: new Date(now - 6 * 60_000).toISOString() }
    : isLoss
      ? { wins: 4, losses: 3, streak: 0, goalDiff: 3, mvps: 1, avgRating: 7.1, form: ['D', 'V', 'V', 'D', 'V'], since: new Date(now - 47 * 60_000).toISOString() }
      : vitrineSession(now);
  const sessionBeforeMsg = isZero ? { ...sessionAfter, wins: 0, losses: 0, streak: 0, goalDiff: 0, mvps: 0, avgRating: 0, form: [] } : vitrineSessionBefore(now);

  // `&v=tied,record` together exercises the priority
  // rule (a broken record beats a tied one) with BOTH present in the SAME
  // match — different ids on purpose (goals/saves), so neither display
  // contradicts the other row's own stat.
  const brokenRecordsList: BrokenRecord[] = [];
  if (flags.has('tied')) brokenRecordsList.push({ id: 'goals', label: 'Mais gols numa partida', previous: 2, value: 2, tied: true });
  if (flags.has('record')) brokenRecordsList.push({ id: 'saves', label: 'Mais defesas numa partida', previous: 3, value: 4, tied: false });
  const brokenRecords = brokenRecordsList.length ? brokenRecordsList : undefined;
  // Driven by the SAME priority pickRecord
  // uses (Podium.tsx), reused here instead of a 2nd "which one wins" rule:
  // the record is always the USER's (VITRINE_ME), regardless of who's MVP.
  const picked = pickRecord(brokenRecords);
  const meSaves = picked?.id === 'saves' ? picked.value : 1;

  return [
    // the "before" tick — same wire shape a real live match sends (LivePayload.session).
    { type: 'live', phase: 'live', score: [0, 0], clock: 0, overtime: false, players: [], session: sessionBeforeMsg },
    {
      type: 'match-ended',
      result: isLoss ? 'loss' : 'win',
      team0,
      team1,
      // individual stats: complete fields on every row —
      // the showcase always displays the NEW payload (the old one was already
      // proven in production before the showcase mode, with no scene of its own).
      // mvp: the "RL MVP" column. isMe: the user's OWN row (an optional field —
      // CODED AGAINST THE OPTIONAL TYPE, same discipline as Podium.tsx). VITRINE_ME is always `isMe: true`; `otherMvp` moves ONLY
      // the crown, never `isMe`.
      scores: [
        { name: VITRINE_ME.name, team: meTeam, rating: 8.2, score: 612, goals: 2, assists: 1, saves: meSaves, shots: 5, touches: 61, demos: 1, mvp: !otherMvp && !noMvp, isMe: true },
        { name: HALCYON.name, team: meTeam, rating: 6.6, score: 341, goals: 1, assists: 0, saves: 2, shots: 3, touches: 44, demos: 0, mvp: otherMvp && !noMvp, isMe: false },
        { name: RIDGEBACK.name, team: oppTeam, rating: 6.9, score: 388, goals: 1, assists: 1, saves: 3, shots: 4, touches: 52, demos: 2, mvp: false, isMe: false },
        { name: COMET.name, team: oppTeam, rating: 4.8, score: 190, goals: 0, assists: 0, saves: 0, shots: 2, touches: 38, demos: 0, mvp: false, isMe: false },
        // `3v3`/`4v4`: bigger lobbies, so the podium's table can be checked with 6 / 8 REAL rows.
        ...extraRows(flags, meTeam, oppTeam),
      ],
      session: sessionAfter,
      brokenRecords,
      careerMvps: isZero ? 1 : 42,
    },
  ];
}

const EXTRA_PLAYERS = ['ORBITAL', 'NIMBUS', 'SPECTRE', 'TURBINE'] as const;
/** Rows beyond the usual 2v2: 3v3 adds one per team, 4v4 adds two per team (names are invented, like every fixture here). */
function extraRows(flags: ReadonlySet<string>, meTeam: number, oppTeam: number): PlayerScore[] {
  const perTeam = flags.has('4v4') ? 4 : flags.has('3v3') ? 3 : 2;
  const rows: PlayerScore[] = [];
  for (let i = 0; i < (perTeam - 2) * 2; i++) {
    rows.push({ name: EXTRA_PLAYERS[i], team: i % 2 === 0 ? meTeam : oppTeam, rating: 5.5 + i * 0.3, score: 260 - i * 20, goals: i % 2, assists: 0, saves: 1, shots: 2, touches: 40 - i, demos: 0, mvp: false, isMe: false });
  }
  return rows;
}

/** "intro" scene: a matched found, with the full reunion storyline — the case
 * the real intro almost never delivers right when someone wants to look at it (3
 * out of 3 opponents/allies who have already crossed the user's path). This is
 * WHY the intro became a direct-access scene (see VITRINE_DIRECT_SCENES).
 *
 * Message order matters: `phase: 'intro'` CLEARS reunions/players (the reducer's
 * CLEARED, state.ts) — so the 'reencontro' (reunion) messages come after it, and
 * the final 'live' (which clears nothing) carries the roster/arena with the phase
 * still at 'intro'. The three stories cover the three cases the card has to
 * withstand: ally-only, opponent-only and MIXED (it's the mixed one that surfaces
 * the last-encounter role). Dates relative to `now` for the same reason as
 * `vitrineSession`: "2 weeks ago" has to stay true months later. */
function introScript(now: number): ServerMsg[] {
  const dia = 86_400_000;
  const players: HudPlayer[] = [
    player({ ...VITRINE_ME, team: 0 }),
    player({ ...HALCYON, team: 0 }),
    player({ ...RIDGEBACK, team: 1 }),
    player({ ...COMET, team: 1 }),
  ];
  return [
    { type: 'phase', phase: 'intro', session: vitrineSession(now) },
    // longtime ally: 3 encounters, always on the same team
    {
      type: 'reencontro',
      primaryId: HALCYON.primaryId,
      name: HALCYON.name,
      encounters: 3,
      history: [
        { startedAt: new Date(now - 1 * dia).toISOString(), team0: 5, team1: 3, result: 'win', wasAlly: true },
        { startedAt: new Date(now - 9 * dia).toISOString(), team0: 2, team1: 4, result: 'loss', wasAlly: true },
        { startedAt: new Date(now - 26 * dia).toISOString(), team0: 3, team1: 1, result: 'win', wasAlly: true },
      ],
    },
    // rival: 5 encounters, always on the other side, negative record
    {
      type: 'reencontro',
      primaryId: RIDGEBACK.primaryId,
      name: RIDGEBACK.name,
      encounters: 5,
      history: [
        { startedAt: new Date(now - 16 * dia).toISOString(), team0: 3, team1: 4, result: 'loss', wasAlly: false },
        { startedAt: new Date(now - 22 * dia).toISOString(), team0: 2, team1: 5, result: 'loss', wasAlly: false },
        { startedAt: new Date(now - 40 * dia).toISOString(), team0: 4, team1: 2, result: 'win', wasAlly: false },
        { startedAt: new Date(now - 61 * dia).toISOString(), team0: 1, team1: 3, result: 'loss', wasAlly: false },
        { startedAt: new Date(now - 95 * dia).toISOString(), team0: 5, team1: 4, result: 'win', wasAlly: false },
      ],
    },
    // MIXED history: has been both — the case that shows the last-encounter role
    {
      type: 'reencontro',
      primaryId: COMET.primaryId,
      name: COMET.name,
      encounters: 2,
      history: [
        { startedAt: new Date(now - 3 * dia).toISOString(), team0: 4, team1: 2, result: 'win', wasAlly: false },
        { startedAt: new Date(now - 34 * dia).toISOString(), team0: 6, team1: 5, result: 'win', wasAlly: true },
      ],
    },
    {
      type: 'live',
      phase: 'intro',
      score: [0, 0],
      clock: 300,
      overtime: false,
      teams: [],
      arena: VITRINE_ARENA,
      session: vitrineSession(now),
      players,
    },
  ];
}

/** The scene's ServerMsg script — the driver (vitrine.ts) folds it over `reduce()`.
 * `flags` (`?v=`, vitrine.ts#parseVitrineFlags) affects goal_replay/
 * goal_replay_act2 (t1/noassist/ground/common/longnick, goalReplayScript) AND
 * postgame (t1/loss/record/tied/zero, postgameScript) — every other
 * scene ignores it. */
export function vitrineScript(scene: VitrineScene, now: number, flags: ReadonlySet<VitrineFlag> = new Set()): ServerMsg[] {
  switch (scene) {
    case 'idle':
      return idleScript(now);
    case 'intro':
      return introScript(now);
    case 'live':
      return liveScript(now, flags);
    case 'goal_replay':
      return goalReplayScript(now, flags);
    case 'goal_replay_act2':
      return goalReplayAct2Script(now, flags);
    case 'postgame':
      return postgameScript(now, flags);
  }
}
