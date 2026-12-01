// server/src/score-delta.ts
// Pure engine for the CLEAR BALL / CENTER BALL detector, the internal spec
// from 08/03 on the CLEAR/CENTER derivatives (§3). The game
// credits these plays to the player's `Score` WITH NO `EventName` — and credits them in
// BATCHES, with up to ~1s of delay (not on the play's tick). The detector is "credit
// residue": it deducts the awards with a known EventName (table §1.1) within an
// attribution window and decomposes what's left over into units of 20 (CLEAR) and
// 10 (CENTER). THE SAME function for the recorder (live) and events-rebuild
// (backfill) — never two counts (accumulateRaw pattern, D4).
//
// RE-QA (a real finding in the 102-raw corpus): decomposing on the SAME tick as the
// credit duplicated CLEAR/CENTER — 25.6% of ClearBall and 12.5% of CenterBall shared
// match+player+tick with the Goal/Assist/Shot/... that actually explained them. Cause:
// the StatfeedEvent that names the award can arrive in the stream AFTER the UpdateState
// that already reflects the Score jump (ordering jitter between message types, not
// exclusive to reconnects — found in match_id=40 with no raw swap at all). Fix: a credit
// NEVER decomposes on its own tick — it stays pending until the 1-lag window closes on
// both sides (an award can arrive up to `lag` ticks BEFORE or AFTER the credit), only
// then does it sum what landed in the window and decompose. Same idea as the
// Goal/GoalScored dedupe: don't decide without waiting for what might still arrive.
//
// Pure: no I/O, no Date.now, no DB. The caller extracts the fields via `F` (fields.ts)
// and calls `advance` on every UpdateState, `noteAward` on every stat_event with an
// EventName from the API (the 'record' command `interpret()` already produces —
// Goal/GoalScored dedupe and goal-replay already resolved there) and `noteTouch` on
// every BallHit (the 'touch' command). Player key = NAME, not PrimaryId (ponytail:
// BallHit only carries a name — see fields.ts/goalLastTouch — and the rest of the
// recorder already treats name as the unique key within a match: boostSpent,
// eventCounts, lastHitByName; bringing PrimaryId in here would need a name↔PrimaryId
// bridge the rest of the code doesn't have).
import { F } from './fields.js';

export type Confidence = 'alta' | 'media' | 'baixa';

/** Score/clock context for ONE UpdateState — the same one every stat_event carries. */
export interface ScoreDeltaCtx {
  clock: number | null;
  t0: number;
  t1: number;
  ot: boolean;
}

export interface ScoreDeltaAward extends ScoreDeltaCtx {
  type: 'ClearBall' | 'CenterBall';
  playerKey: string; // player name (see note above)
  team: 0 | 1;
  tick: number; // 0-based index of the UpdateState where the credit was OBSERVED (not finalized)
  confidence: Confidence;
  side: number | null; // Yo of the last touch (positive = opponent's half); null = no touch in the window
  rate: number; // estimated packetSendRate at the moment of the credit
}

/** Residue that didn't close into units of 20/10 — a health metric (§3.4), NEVER an event. */
export interface ScoreDeltaResidue {
  playerKey: string;
  tick: number;
  amount: number;
}

interface WindowEntry {
  value: number;
  tick: number;
}

interface TouchEntry {
  team: 0 | 1;
  y: number;
  tick: number;
}

/** A Score credit that's been seen, waiting for the attribution window to close on both sides before decomposing. */
interface PendingCredit extends ScoreDeltaCtx {
  tick: number;
  delta: number;
  team: 0 | 1;
  yo: number | null;
  // ticket (c) (approved 20260816-1250): `lag` FROZEN at the moment
  // this credit was OBSERVED — not recalculated on every advance() with the ambient rate
  // (which jitters 9/10/11 at a nominal 10Hz). Root cause of the ghost found in re-QA,
  // reproduced on a real match at tick 3012: a low-rate tick shrank the ambient `lag`
  // and closed the window BEFORE the neighboring award (which would still arrive within
  // the real lag) — the credit lost the award and left a ghost CLEAR/CENTER behind.
  lag: number;
}

export interface ScoreDeltaState {
  readonly nextTick: number;
  readonly rate: number;
  readonly lastClock: number | null;
  readonly ticksSinceClockChange: number;
  // ticket (c): the biggest `lag` measured so far in this match — the retention ceiling
  // for pruning the `window` (API awards) is `2 × maxLag`, not `2 ×` the ambient lag. A
  // momentary dip in the rate shrank `lag` (and the pruning ceiling with it) and erased
  // an award that an older pending credit (with a bigger `lag`, frozen while the rate was
  // right) would still need — monotonic (never shrinks), cheap (1 number, no iterating
  // `pending`).
  readonly maxLag: number;
  readonly prevScore: ReadonlyMap<string, number>;
  readonly window: ReadonlyMap<string, readonly WindowEntry[]>;
  readonly lastTouch: ReadonlyMap<string, TouchEntry>;
  readonly pending: ReadonlyMap<string, readonly PendingCredit[]>;
  // whoever has appeared at least once in this match — NEVER removed (unlike prevScore,
  // which evicts when a player drops out of Players[]). Distinguishes the REAL 1st
  // appearance (an initial hot-join: no grace period, the first play is a real play) from
  // a REAPPEARANCE after dropping out (with a grace period — see justReset).
  readonly everSeen: ReadonlySet<string>;
  // a player who rebaselined by reappearing after dropping out (not a hot-join): the
  // NEXT positive reading still doesn't decompose (it could be the game's resync
  // catch-up, not real plays — found in the real corpus). Drops out of the set once
  // that reading is consumed; trusted normally after that.
  readonly justReset: ReadonlySet<string>;
}

const FALLBACK_RATE = 10; // "not undetermined" (spec §3.1) — 10Hz is the corpus's most common mode
const MIN_RATE = 5;
const MAX_RATE = 60; // 10 or 30 Hz are the only ones observed; the slack covers measurement variance
// Attribution window (§0) — saturates above this, never hard-code in ticks. Widened from
// 1.0s to 1.1s on 08/16: re-QA round 2 (08/14) found 4 cases + 1 partial in the real
// corpus where an API award (Assist/Save/EpicSave+Savior) arrives EXACTLY 1 tick past
// the old boundary — always +1, systematic — and the residue decomposed into ghost
// clear/center (~0.2% of the corpus).
const LAG_SECONDS = 1.1;
const GEO_LOOKBACK_SECONDS = 3.0; // geometric disambiguator (§3.2)

// EMPIRICAL table §1.1 — only the awards that actually pay Score (>0). Demolish,
// BicycleHit, FlipReset, MVP, Win are worth 0: omitted on purpose, consuming them or not
// nets the same sum (ponytail: less state, same result).
const VALOR: Readonly<Record<string, number>> = {
  Goal: 100,
  Assist: 50,
  Save: 50,
  EpicSave: 75,
  Shot: 10,
  HatTrick: 25,
  OvertimeGoal: 25,
  Savior: 25,
  Playmaker: 25,
  AerialGoal: 20,
  LongGoal: 20,
  PoolShot: 20,
  BackwardsGoal: 20,
  TurtleGoal: 20,
  BicycleGoal: 20,
  LowFive: 5,
};

/**
 * Extracts {name, team, score} from an UpdateState's `Players[]` — THE SAME extraction for
 * the recorder and events-rebuild (never two counts). Discards an incomplete player
 * (mid-frame hot-join, missing team), same as the rest of the pipeline.
 */
export function playersFromRaw(data: unknown): { name: string; team: 0 | 1; score: number }[] {
  const out: { name: string; team: 0 | 1; score: number }[] = [];
  for (const raw of F.players(data)) {
    const name = F.playerName(raw);
    const team = F.playerTeam(raw);
    const score = F.playerStat(raw, 'score');
    if (name !== undefined && (team === 0 || team === 1) && score !== undefined) out.push({ name, team, score });
  }
  return out;
}

export function newScoreDeltaState(rate = FALLBACK_RATE): ScoreDeltaState {
  return {
    nextTick: 0,
    rate,
    lastClock: null,
    ticksSinceClockChange: 0,
    maxLag: Math.round(LAG_SECONDS * rate),
    prevScore: new Map(),
    window: new Map(),
    lastTouch: new Map(),
    pending: new Map(),
    everSeen: new Set(),
    justReset: new Set(),
  };
}

/**
 * Resume of the SAME match — a live reconnect, or the network blip that shows up in the
 * raw as `MatchDestroyed` + `MatchCreated` with the SAME guid mid-game. Resets what's
 * per-tick (prevScore, award window, touches, queue) and PRESERVES `everSeen` — along
 * with the measured `rate`, which is a property of the CAPTURE, not the match: the
 * game's Hz doesn't change because the socket dropped, and re-measuring from scratch
 * would send the detector back to the fallback for a few ticks.
 *
 * It's `everSeen` that makes the difference, and it's the reason this function exists
 * instead of a bare `newScoreDeltaState()`: without it, a player who comes back looks like
 * a genuine hot-join ("their first play is real", §3.3) and the game's catch-up —
 * measured in the corpus, match 00000000000000000000000000000003 (id replaced): 64 →
 * drops out of Players[] → back to 0 → +200 all at once — turns into a legitimate delta
 * and decomposes into 10 ghost CLEAR. With it, the comeback is a REAPPEARANCE: `justReset`
 * absorbs the first positive reading, which is exactly what it exists for.
 */
export function resumeScoreDeltaState(state: ScoreDeltaState): ScoreDeltaState {
  return { ...newScoreDeltaState(state.rate), everSeen: new Set(state.everSeen) };
}

/** An API award with a known EventName — call for every 'record' command from the interpreter. */
export function noteAward(state: ScoreDeltaState, playerKey: string, type: string): ScoreDeltaState {
  const value = VALOR[type];
  if (!value) return state; // doesn't pay Score — nothing to accumulate (table default 0)
  const window = new Map(state.window);
  window.set(playerKey, [...(window.get(playerKey) ?? []), { value, tick: state.nextTick }]);
  return { ...state, window };
}

/** A real touch on the ball (BallHit) — call for every 'touch' command from the interpreter. */
export function noteTouch(state: ScoreDeltaState, playerKey: string, team: 0 | 1, y: number): ScoreDeltaState {
  const lastTouch = new Map(state.lastTouch);
  lastTouch.set(playerKey, { team, y, tick: state.nextTick });
  return { ...state, lastTouch };
}

function confidenceOf(type: 'ClearBall' | 'CenterBall', yo: number | null): Confidence {
  if (yo === null) return 'baixa';
  if (type === 'ClearBall') {
    if (yo < -2500) return 'alta';
    return yo < 0 ? 'media' : 'baixa';
  }
  return yo > 0 ? 'media' : 'baixa';
}

/** Estimated packetSendRate per match (§3.1): ticks between two Game.TimeSeconds changes. */
function advanceRate(
  state: ScoreDeltaState,
  clock: number | null,
): Pick<ScoreDeltaState, 'rate' | 'lastClock' | 'ticksSinceClockChange'> {
  // found in the backlog (08/16): returning the whole `state` here type-checked (Pick is
  // structural, TS lets it through) but carried ALL the fields — nextTick included.
  // `advance()` spreads this AFTER fixing `nextTick: tick + 1` in the return literal; an
  // extra `nextTick` in the middle of the spread reverts the increment on the NEXT
  // advance(). Never fired on a real raw (Game.TimeSeconds always comes populated), only
  // in a synthetic test with a null clock — but the fix is one line, fixed along with it.
  if (clock === null) return { rate: state.rate, lastClock: state.lastClock, ticksSinceClockChange: state.ticksSinceClockChange };
  if (state.lastClock === null) return { rate: state.rate, lastClock: clock, ticksSinceClockChange: 1 };
  if (clock === state.lastClock) {
    return { rate: state.rate, lastClock: clock, ticksSinceClockChange: state.ticksSinceClockChange + 1 };
  }
  const measured = Math.min(MAX_RATE, Math.max(MIN_RATE, state.ticksSinceClockChange));
  return { rate: measured, lastClock: clock, ticksSinceClockChange: 1 };
}

/** Decomposes a credit whose window has already closed into CLEAR/CENTER awards + health residue. */
function decompose(
  credit: PendingCredit,
  playerKey: string,
  conhecido: number,
  rate: number,
  commands: ScoreDeltaAward[],
  residues: ScoreDeltaResidue[],
): void {
  let r = credit.delta - conhecido;
  if (r % 10 === 2) r -= 2; // deducts the embedded touch (§1.2)
  const base = { playerKey, team: credit.team, tick: credit.tick, clock: credit.clock, t0: credit.t0, t1: credit.t1, ot: credit.ot, side: credit.yo, rate };
  while (r >= 20) {
    r -= 20;
    commands.push({ ...base, type: 'ClearBall', confidence: confidenceOf('ClearBall', credit.yo) });
  }
  while (r >= 10) {
    r -= 10;
    commands.push({ ...base, type: 'CenterBall', confidence: confidenceOf('CenterBall', credit.yo) });
  }
  if (r !== 0) residues.push({ playerKey, tick: credit.tick, amount: r }); // §3.4 — health, never an event
}

/**
 * One UpdateState: advances the tick, observes each player's residue with a numeric Score
 * (credit stays PENDING, doesn't decompose yet), and finalizes credits whose attribution
 * window (1 lag on each side of the credit's tick) has already closed, returning the
 * decomposed CLEAR/CENTER awards (and the health residue that didn't decompose).
 * `players` is already filtered to those with a valid name+team+score (see fields.ts).
 */
export function advance(
  state: ScoreDeltaState,
  ctx: ScoreDeltaCtx,
  players: { name: string; team: 0 | 1; score: number }[],
): { state: ScoreDeltaState; commands: ScoreDeltaAward[]; residues: ScoreDeltaResidue[] } {
  const tick = state.nextTick;
  const rateInfo = advanceRate(state, ctx.clock);
  const lag = Math.round(LAG_SECONDS * rateInfo.rate);
  const geoLookback = Math.round(GEO_LOOKBACK_SECONDS * rateInfo.rate);
  // ticket (c): the `window` pruning ceiling never shrinks — monotonic against the
  // jittery rate (see the comment on ScoreDeltaState.maxLag).
  const maxLag = Math.max(state.maxLag, lag);

  const prevScore = new Map(state.prevScore);
  const window = new Map(state.window);
  const pending = new Map(state.pending);
  const everSeen = new Set(state.everSeen);
  const justReset = new Set(state.justReset);
  const commands: ScoreDeltaAward[] = [];
  const residues: ScoreDeltaResidue[] = [];

  // found in the real corpus (match 00000000000000000000000000000003, id replaced): a
  // player can drop out of Players[] for 1-2 ticks (network blip) and come back with
  // Score RESET by the game (seen: 64 → dropped out → 0 → +200 all at once) — without
  // this, the comeback turned into a giant delta decomposing into dozens of ghost CLEAR.
  // Whoever didn't appear THIS tick loses their prevScore: the next appearance rebases
  // (same rule as the hot-join, §3.3), never sums.
  const present = new Set(players.map((p) => p.name));
  for (const name of prevScore.keys()) if (!present.has(name)) prevScore.delete(name);

  for (const p of players) {
    // pruning: an award can still be claimed by a pending credit up to `lag` ticks after
    // finalizing (which itself only finalizes `lag` ticks after being observed) — the
    // retention ceiling is 2×maxLag, not 2× the ambient lag (ticket (c): a momentary dip
    // in the rate can't erase an award that an older credit, with a bigger frozen `lag`,
    // will still need).
    const pruned = (window.get(p.name) ?? []).filter((e) => tick - e.tick <= 2 * maxLag);
    window.set(p.name, pruned);

    const prev = prevScore.get(p.name);
    prevScore.set(p.name, p.score);
    if (prev === undefined) {
      // grace period only for a REAPPEARANCE (seen before, dropped out, came back) — a
      // genuine hot-join (1st time in this match) has no catch-up to be suspicious of,
      // their 1st play is real
      if (everSeen.has(p.name)) justReset.add(p.name);
      everSeen.add(p.name);
      continue;
    }

    const delta = p.score - prev;
    if (delta <= 0) continue; // silent rebaseline (§3.3) — never "corrects" score backward; justReset stays as is

    if (justReset.has(p.name)) {
      // 1st POSITIVE reading after a baseline: could be the game's resync catch-up
      // (found in the real corpus: dropping out of Players[] + Score back to 0 + jumps
      // everything at once), not necessarily real plays. Absorbs it ONCE; trusted after that.
      justReset.delete(p.name);
      continue;
    }

    const touch = state.lastTouch.get(p.name);
    const yo = touch && tick - touch.tick <= geoLookback ? touch.y * (touch.team === 0 ? 1 : -1) : null;
    // ticket (c): the `lag` from the MOMENT this credit is observed, frozen into the
    // credit itself — the rest of its life (finalization + eligibility window) uses
    // `credit.lag`, never the ambient (jittery) `lag` from a future advance().
    pending.set(p.name, [
      ...(pending.get(p.name) ?? []),
      { tick, delta, team: p.team, yo, clock: ctx.clock, t0: ctx.t0, t1: ctx.t1, ot: ctx.ot, lag },
    ]);
  }

  // finalizes credits whose window has already closed on both sides (re-QA finding: an
  // award can arrive AFTER the UpdateState that already reflects the credit, not just before)
  finalizePending(pending, window, rateInfo.rate, (c) => tick - c.tick >= c.lag, commands, residues);

  return {
    state: { nextTick: tick + 1, ...rateInfo, maxLag, prevScore, window, lastTouch: state.lastTouch, pending, everSeen, justReset },
    commands,
    residues,
  };
}

/**
 * Walks each player's FIFO, finalizing the credits `maduro()` accepts. The queue only
 * unlocks FROM THE HEAD on purpose: the oldest decides first and only claims the awards
 * closest TO IT (two neighboring plays don't steal an award from each other). Mutates
 * `pending`/`window` and pushes into `commands`/`residues`.
 */
function finalizePending(
  pending: Map<string, readonly PendingCredit[]>,
  window: Map<string, readonly WindowEntry[]>,
  rate: number,
  maduro: (credit: PendingCredit) => boolean,
  commands: ScoreDeltaAward[],
  residues: ScoreDeltaResidue[],
): void {
  for (const [name, queue] of pending) {
    let cursor = 0;
    while (cursor < queue.length && maduro(queue[cursor])) {
      const credit = queue[cursor];
      cursor++;
      const w = window.get(name) ?? [];
      // eligible: within the window (of the credit's OWN frozen lag) AND no other
      // pending credit from the SAME player (including one that hasn't even matured yet)
      // is closer in tick — two nearby plays don't steal an award from each other. Sorted
      // closest to farthest: whoever decides first (the oldest) only claims the ones
      // closest TO IT.
      const eligible = w
        .filter((e) => Math.abs(e.tick - credit.tick) <= credit.lag)
        .filter((e) => !queue.some((other) => other !== credit && Math.abs(e.tick - other.tick) < Math.abs(e.tick - credit.tick)))
        .sort((a, b) => Math.abs(a.tick - credit.tick) - Math.abs(b.tick - credit.tick));
      // found live (real corpus finding, match_id=19): "closest" isn't enough — a +2
      // touch was tick-adjacent to a 100-point Goal and ended up closer than the goal's
      // own credit, stealing the whole award and leaving the goal with nothing. A credit
      // can never "explain" more points than it actually received — capped at
      // `credit.delta`.
      const claimed = new Set<WindowEntry>();
      let conhecido = 0;
      for (const e of eligible) {
        if (conhecido + e.value > credit.delta) continue;
        conhecido += e.value;
        claimed.add(e);
      }
      window.set(name, w.filter((e) => !claimed.has(e)));
      decompose(credit, name, conhecido, rate, commands, residues);
    }
    if (cursor > 0) pending.set(name, queue.slice(cursor));
  }
}

/**
 * Final whistle (a MEDIUM finding from an adversarial review): after MatchEnded
 * nobody calls `advance()` again, and the queue only unlocks
 * from the head — a NEW credit (with a smaller `lag`, already matured) can be stuck
 * behind an older one that hasn't matured yet. Without draining, the OBSERVED credit dies
 * without ever becoming a stat_event.
 *
 * Here the attribution window ended along with the match (no more awards will arrive):
 * decomposes EVERYTHING left, in the same FIFO order and with the same eligibility
 * rules — the only difference from `advance()` is the maturity criterion. Idempotent:
 * calling it again with an empty queue returns zero commands.
 */
export function flush(state: ScoreDeltaState): {
  state: ScoreDeltaState;
  commands: ScoreDeltaAward[];
  residues: ScoreDeltaResidue[];
} {
  const pending = new Map(state.pending);
  const window = new Map(state.window);
  const commands: ScoreDeltaAward[] = [];
  const residues: ScoreDeltaResidue[] = [];
  finalizePending(pending, window, state.rate, () => true, commands, residues);
  return { state: { ...state, pending, window }, commands, residues };
}
