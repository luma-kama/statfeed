// server/src/stat-event-interpreter.ts
// ALL the Stats API's event rules, in one place. Pure: takes in
// state + message and returns new state + normalized commands. The
// adapters — recorder.ts (live capture) and
// events-rebuild.ts (raw reconstruction) — do the persisting/emitting; each used
// to reimplement its own way of handling replay, live/dead ball, Goal dedupe,
// shot origin, CrossbarHit, and the context score. Regression locked down by
// test/stat-event-parity.test.ts (same fixture through both paths).
import { F } from './fields.js';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Touch point with the TEAM of whoever touched it (null = no author: crossbar). Colors the
 * deflection in the HUD's ShotMap with the deflector's color, not the goal scorer's. */
export type TouchPoint = Vec3 & { team: number | null };

export interface InterpState {
  inReplay: boolean; // between GoalReplayStart and GoalReplayEnd: nothing from the replay counts
  inPlay: boolean; // ball live (default true: minimal data/hot-join still accumulates)
  scores: [number, number]; // score from the last UpdateState — context for stat_events
  // SFS-2.1: score consolidated at the START of the current round — the Goal's t0/t1 context.
  // `scores` lags behind UpdateState and in ~10% of the corpus's goals already included the
  // goal itself (an UpdateState→GoalScored race), paying leverage for the wrong situation.
  // Between the kickoff and a goal there's no other goal, so the score at RoundStarted is
  // by construction the pre-goal one; the goal itself increments it (a fallback if a
  // RoundStarted gets lost) and the next RoundStarted resyncs it with `scores`.
  roundScores: [number, number];
  clock: number | null; // clock from the last UpdateState
  ot: boolean; // overtime at the last UpdateState
  lastHit: TouchPoint | null; // last real touch on the ball (shot-origin fallback)
  lastHitByName: Map<string, TouchPoint>; // last touch PER AUTHOR: the origin is WHOEVER SCORED's
  shotFrom: Vec3 | null; // origin of the goal waiting for the replay echo
  // kickoff won: true between a RoundStarted and that round's 1st real BallHit
  // (outside replay) — whoever owns that touch won the kickoff.
  awaitingKickoff: boolean;
  // chronological buffer of real touches (BallHit + CrossbarHit) since the last
  // shotFrom — becomes the next goal's `via[]` (REAL intermediate points between the
  // shot's origin and it going in). Identity by REFERENCE (the same object created
  // at the touch), not by value: two touches can land on the same point on the field.
  touchBuffer: TouchPoint[];
  // The game emits 1 CrossbarHit per physical-contact TICK
  // (13 messages for 1 real touch — a case with the ball resting against the post).
  // Chain of the LAST recorded CrossbarHit (same player+match), to decide whether the
  // NEXT one is the same contact (edge-trigger) or a genuinely new touch.
  lastCrossbar: { player: string | undefined; clock: number | null; loc: Vec3 } | null;
}

export type Cmd =
  /** stat_event to record (+ live feed). `lastTouchName` in the metadata is resolved by the
   * adapter. `scores` present = context t0/t1 the adapter MUST use instead of the
   * current score (Goal: the round's pre-goal score, immune to the UpdateState race). */
  | { kind: 'record'; type: string; player: unknown; metadata: Record<string, unknown>; scores?: [number, number] }
  /** goal for the HUD (replay screen); doesn't persist anything by itself */
  | { kind: 'goal'; scorer: unknown; speed: number | null; shotFrom: Vec3 | null; via: TouchPoint[] }
  /** replay echo: stamps the shot's distance/height on the already-recorded goal */
  | {
      kind: 'update-goal-metadata';
      impact: Vec3;
      dist: number | null; // meters, unrounded (record comparison)
      shotDist: number | null; // what goes into the metadata
      height: number | null;
    }
  /** touch on the ball (heatmap + territorial pressure); outside replay */
  | { kind: 'touch'; x: number | undefined; y: number | undefined; z: number; player: unknown };

export interface Step {
  state: InterpState;
  commands: Cmd[];
}

export function newInterpState(): InterpState {
  return {
    inReplay: false,
    inPlay: true,
    scores: [0, 0],
    roundScores: [0, 0],
    clock: null,
    ot: false,
    lastHit: null,
    lastHitByName: new Map(),
    shotFrom: null,
    touchBuffer: [],
    awaitingKickoff: false,
    lastCrossbar: null,
  };
}

/** New/resumed match: whatever belongs to the game resets; the clock and any pending goal stay with the adapter. */
export function resetMatchState(st: InterpState): InterpState {
  return {
    ...st,
    inReplay: false,
    inPlay: true,
    scores: [0, 0],
    roundScores: [0, 0],
    lastHit: null,
    lastHitByName: new Map(),
    touchBuffer: [],
    // a pending round doesn't cross a resume/reconnect — the next real RoundStarted
    // is what reopens the window (avoids crediting a kickoff from a round that already passed)
    awaitingKickoff: false,
    lastCrossbar: null,
  };
}

// ponytail: touch-buffer cap — 32 covers any real possession between a
// shot and the goal (or the crossbar echo) without growing unbounded during a long
// possession that never becomes a goal. Cap exceeded → via[] falls back to empty (goalScored).
const TOUCH_BUFFER_CAP = 32;

function pushTouch(buf: TouchPoint[], v: TouchPoint): TouchPoint[] {
  return [...buf, v].slice(-TOUCH_BUFFER_CAP);
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

// ball radius in uu — a displacement smaller than this between two
// consecutive CrossbarHits from the same player is the ball bouncing/resting against the SAME
// contact, not a genuine 2nd touch (13 messages with a median displacement of
// 10.3uu in one real case; a ball grazing the post and going in in another
// case moves ~15.5uu per tick — both well under the radius).
const CROSSBAR_BALL_RADIUS = 91.25;

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Crossbar side: OFFENSIVE when the last touch's team was attacking that goal
 * (a real chance, the game pays zero); DEFENSIVE when it's the toucher's own
 * crossbar (a deflection/clearance near their own goal). Field convention (heatmap.ts,
 * confirmed by prior investigation — 0% indeterminate in the real corpus):
 * team 0 attacks Y+, team 1 attacks Y−. With no last-touch team, the side stays
 * indeterminate (null) — never invents geometry with no author.
 */
export function crossbarSide(y: number, lastTouchTeam: number | undefined): 'offensive' | 'defensive' | null {
  if (lastTouchTeam !== 0 && lastTouchTeam !== 1) return null;
  const attackingTeam = y >= 0 ? 0 : 1;
  return lastTouchTeam === attackingTeam ? 'offensive' : 'defensive';
}

/**
 * The adapter swaps `lastTouchName` (the name, what the payload carries) for
 * `lastTouchId` (the database id) — the interpreter doesn't know about the database.
 */
export function resolveMetadata(
  metadata: Record<string, unknown>,
  byName: (name: string) => number | null,
): Record<string, unknown> {
  if (!('lastTouchName' in metadata)) return metadata;
  const { lastTouchName, ...rest } = metadata;
  return { ...rest, lastTouchId: typeof lastTouchName === 'string' && lastTouchName ? byName(lastTouchName) : null };
}

export function interpret(st: InterpState, name: string | undefined, data: unknown): Step {
  switch (name) {
    case 'GoalReplayStart':
      return { state: { ...st, inReplay: true, inPlay: false }, commands: [] };
    case 'GoalReplayEnd':
      // the ball only counts again at the next RoundStarted
      return { state: { ...st, inReplay: false }, commands: [] };
    case 'RoundStarted': // kickoff: opens the window for the round's 1st real BallHit
      // roundScores resyncs here with a per-component MAX: normally `scores` has
      // already consolidated the previous goal, but the kickoff can arrive before the
      // post-goal UpdateState (golden fixture) — the score never drops within a match, so
      // max preserves the advance the goal itself made without regressing the reference.
      return {
        state: {
          ...st,
          inPlay: true,
          awaitingKickoff: true,
          roundScores: [Math.max(st.scores[0], st.roundScores[0]), Math.max(st.scores[1], st.roundScores[1])],
        },
        commands: [],
      };
    case 'MatchUnpaused':
      return { state: { ...st, inPlay: true }, commands: [] };
    case 'CountdownBegin': // countdown: ball dead
    case 'MatchPaused':
      return { state: { ...st, inPlay: false }, commands: [] };
    case 'UpdateState': {
      const clock = F.gameTime(data);
      const scores = F.teamScores(data);
      // a score that DROPS = the match restarted (within a match it never drops):
      // resyncs roundScores downward — this is what stops RoundStarted's max from
      // dragging along a previous match's score in the same raw (a spliced rebuild)
      const roundScores =
        scores[0] < st.roundScores[0] || scores[1] < st.roundScores[1] ? scores : st.roundScores;
      return {
        state: { ...st, scores, roundScores, clock: clock ?? st.clock, ot: F.isOvertime(data) },
        commands: [],
      };
    }
    case 'BallHit':
      return ballHit(st, data);
    case 'GoalScored':
      return goalScored(st, data);
    case 'StatfeedEvent': {
      const t = F.statfeedType(data) ?? 'Unknown';
      // the game emits statfeed 'Goal' alongside GoalScored — this one is authoritative
      // (has speed); AerialGoal/LongGoal are flavor and pass through normally
      if (t === 'Goal' || st.inReplay) return { state: st, commands: [] };
      return { state: st, commands: [{ kind: 'record', type: t, player: F.statfeedPlayer(data), metadata: {} }] };
    }
    case 'CrossbarHit': {
      // its own event (not a StatfeedEvent) — the author comes in BallLastTouch.Player,
      // the same format the goal echo uses (F.goalLastTouch). Lights up the "OFF THE
      // CROSSBAR" card (web/src/hud/events.ts) via 'feed', same as any other
      // stat_event. Metadata (position, speed, side) is a SHADOW field:
      // impactoDe still returns 0 for CrossbarHit — the rating is gated by a speed
      // cutoff, neither of which is decided here.
      if (st.inReplay) return { state: st, commands: [] };
      // the crossbar bounce IS a real point on the trajectory: it enters the `via`
      // buffer like any touch (confirmed against real raws: BallLocation.X/Y/Z).
      const loc = F.crossbarLocation(data);
      // the crossbar has no author: team null → the point gets the shot's neutral color
      const touchBuffer = loc ? pushTouch(st.touchBuffer, { ...loc, team: null }) : st.touchBuffer;
      const toucher = F.goalLastTouch(data);
      const metadata: Record<string, unknown> = {};
      if (loc) {
        metadata.x = loc.x;
        metadata.y = loc.y;
        metadata.z = loc.z;
        metadata.side = crossbarSide(loc.y, F.playerTeam(toucher));
      }
      const ballSpeed = F.crossbarSpeed(data);
      if (ballSpeed !== undefined) metadata.ballSpeed = ballSpeed;
      // edge-trigger: same player, ≤1s of game clock since the
      // last recorded CrossbarHit, and displacement < ball radius = the SAME physical contact,
      // don't record it again (the chain's 1st hit already captured the real moment of
      // impact; the dedupe clears on a match change, see resetMatchState).
      const toucherName = F.playerName(toucher);
      const last = st.lastCrossbar;
      const sameContact =
        last !== null &&
        toucherName !== undefined &&
        last.player === toucherName &&
        loc !== undefined &&
        st.clock !== null &&
        last.clock !== null &&
        Math.abs(st.clock - last.clock) <= 1 &&
        dist3(last.loc, loc) < CROSSBAR_BALL_RADIUS;
      const lastCrossbar = loc ? { player: toucherName, clock: st.clock, loc } : st.lastCrossbar;
      if (sameContact) return { state: { ...st, touchBuffer, lastCrossbar }, commands: [] };
      return {
        state: { ...st, touchBuffer, lastCrossbar },
        commands: [{ kind: 'record', type: 'CrossbarHit', player: toucher, metadata }],
      };
    }
    default:
      return { state: st, commands: [] }; // lifecycle and unknown events
  }
}

function ballHit(st: InterpState, data: unknown): Step {
  const x = F.ballLocationX(data);
  const y = F.ballLocationY(data);
  const player = F.ballHitPlayer(data);
  if (st.inReplay) return { state: st, commands: [] }; // recording, not gameplay
  let state = st;
  // origin for the next goal's shot: last real touch with the ball live
  if (st.inPlay && x !== undefined && y !== undefined) {
    const hit: TouchPoint = { x, y, z: F.ballLocationZ(data) ?? 0, team: F.playerTeam(player) ?? null };
    const lastHitByName = new Map(st.lastHitByName);
    const hitter = F.playerName(player);
    if (hitter !== undefined) lastHitByName.set(hitter, hit);
    state = { ...st, lastHit: hit, lastHitByName, touchBuffer: pushTouch(st.touchBuffer, hit) };
  }
  const commands: Cmd[] = [];
  // the 1st REAL BallHit (ball in play, outside replay) after a RoundStarted
  // wins the kickoff — only the first one counts, the following ones just become normal
  // 'touch'. A dead ball (countdown/pause: inPlay false) does NOT consume the window —
  // found during QA: a recording/glitch touch during CountdownBegin/MatchPaused must not
  // steal the credit from the real kickoff that comes after, when the game counts again.
  if (state.awaitingKickoff && state.inPlay) {
    state = { ...state, awaitingKickoff: false };
    commands.push({ kind: 'record', type: 'KickoffWon', player, metadata: {} });
  }
  commands.push({ kind: 'touch', x, y, z: F.ballLocationZ(data) ?? 0, player });
  return { state, commands };
}

function goalScored(st: InterpState, data: unknown): Step {
  const scorer = F.goalScorer(data);
  const scorerName = F.playerName(scorer);
  // Replay ECHO: the game re-fires GoalScored when the ball re-crosses the line in the
  // simulation — empty Scorer, speed 0, but a REAL ImpactLocation. The only source for the
  // exact point the ball went in, and NEVER a second goal. An empty Scorer identifies the
  // echo even outside the replay window.
  if (st.inReplay || !scorerName) {
    const impact = F.impactLocation(data);
    if (!impact) return { state: st, commands: [] };
    const from = st.shotFrom;
    const dist = from ? Math.hypot(impact.x - from.x, impact.y - from.y, impact.z - from.z) / 100 : null;
    // shot origin height (uu → meters, 1 uu = 1 cm) — basis for the AERIAL badge
    const height = from ? from.z / 100 : null;
    return {
      state: st,
      commands: [
        {
          kind: 'update-goal-metadata',
          impact,
          dist,
          shotDist: dist === null ? null : round1(dist),
          height: height === null ? null : round1(height),
        },
      ],
    };
  }
  // origin = the AUTHOR's last touch: someone else's deflection after the shot doesn't
  // steal the origin (the global lastHit is only a fallback for an author with no touch)
  const shotFrom = st.lastHitByName.get(scorerName) ?? st.lastHit;
  // via: REAL touches between the shot's origin and the goal — everything that came AFTER
  // shotFrom in the buffer (by reference, not value). shotFrom outside the buffer (cap
  // exceeded, or no touch at all) falls back safely: an empty via.
  const shotFromIdx = shotFrom ? st.touchBuffer.indexOf(shotFrom) : -1;
  const via = shotFromIdx === -1 ? [] : st.touchBuffer.slice(shotFromIdx + 1);
  const lastTouch = F.goalLastTouch(data);
  // the Goal's t0/t1 = the score at the start of the round (pre-goal by construction), not
  // `scores` (which in ~10% of the corpus's goals already included this goal — the
  // UpdateState race). The goal itself advances roundScores: chained goals with no
  // RoundStarted in between (a lost message) still record the right context.
  const scorerTeam = F.playerTeam(scorer);
  // roundScores can be STALE (a raw that starts mid-match — reconnect, no RoundStarted
  // seen yet): if `scores` advanced beyond what this goal's race explains (+1 only on the
  // author's team), the current score is the one to trust.
  // ponytail: an ACCEPTED residue of 6/1784 in the corpus (0.3%, used to be 9.5%) — two
  // doors: (a) reconnect + race on the SAME goal; (b) a race BEFORE the RoundStarted (an
  // UpdateState that arrives early, which the kickoff's max absorbs as legitimate —
  // requires GoalScored to lag past the next kickoff, ~nonexistent live). Telling the two
  // apart would require looking into the stream's future.
  const [r0, r1] = st.roundScores;
  const [s0, s1] = st.scores;
  const defasado =
    scorerTeam === 0 ? s1 > r1 || s0 > r0 + 1
    : scorerTeam === 1 ? s0 > r0 || s1 > r1 + 1
    : s0 > r0 || s1 > r1;
  const pre: [number, number] = defasado ? st.scores : st.roundScores;
  const roundScores: [number, number] =
    scorerTeam === 0 ? [pre[0] + 1, pre[1]] : scorerTeam === 1 ? [pre[0], pre[1] + 1] : pre;
  return {
    // goal: dead ball until the next kickoff; buffer resets (the next goal starts from scratch)
    state: { ...st, inPlay: false, shotFrom, touchBuffer: [], roundScores },
    commands: [
      { kind: 'goal', scorer, speed: F.goalSpeed(data) ?? null, shotFrom, via },
      {
        kind: 'record',
        type: 'Goal',
        player: scorer,
        scores: pre,
        metadata: {
          goalSpeed: F.goalSpeed(data),
          lastTouchTeam: F.playerTeam(lastTouch) ?? null,
          lastTouchName: F.playerName(lastTouch) ?? null,
        },
      },
    ],
  };
}
