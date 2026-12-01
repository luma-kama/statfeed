// web/src/hud/goalChip.ts
// Pure logic for the animated rating chip on the goal screen. No DOM, no
// timer: just the derivation of the count's "frame" and the gold badge's delta —
// directly testable (the timer/CSS that consumes this lives in GoalReplay.tsx).
import { ownValue } from './maskNames';

export const GOAL_RATING_STEP = 0.1;

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Sequence of values from "before" (rating frozen on the tick before the goal) to
 * "after" (current live rating), in steps of 0.1 — a literal request
 * ("6.5 → 6.6 → 6.7 → 6.8 → 6.9 → 7.0"): "before" itself is NOT in the list, the
 * 1st step is already before+0.1. The last step is always the exact `after` value (never
 * leftover floating-point remainder, never missing the last 0.1 when the delta isn't a
 * clean multiple). With no "before" (match/player had no data on the tick before the
 * goal) or delta <= 0 (own goal, goal that doesn't move the rating) → empty list: NO
 * count, the chip shows `after` directly (the gold badge never comes from a
 * zero/negative delta).
 */
export function ratingSteps(before: number | null, after: number): number[] {
  if (before === null) return [];
  const delta = round1(after - before);
  if (delta <= 0) return [];
  const n = Math.round(delta / GOAL_RATING_STEP);
  const steps = Array.from({ length: n }, (_, i) => round1(before + (i + 1) * GOAL_RATING_STEP));
  steps[steps.length - 1] = after;
  return steps;
}

/**
 * Value to DISPLAY on the chip at "frame" `tick` of the shared count (0 = just
 * frozen at "before", each tick adds 0.1). `tick` can safely run past the end
 * of the list — `Math.min` clamps to `after`, which is how the chip
 * keeps tracking if `after` hasn't yet reached the real target (the live
 * rating can keep climbing while the goal screen is up — the chip just
 * won't ANIMATE a step beyond what the current data supports). With no "before" or
 * delta <= 0: goes straight to the final value, no count at all.
 */
export function ratingAtTick(before: number | null, after: number, tick: number): number {
  const steps = ratingSteps(before, after);
  if (steps.length === 0) return after;
  if (tick <= 0) return before as number;
  return steps[Math.min(tick, steps.length) - 1];
}

/**
 * Delta for the gold "+0.5" badge: `null` when there's no "before" or the delta is
 * <= 0 (an own goal or a goal that doesn't move the rating shows only the
 * chip, never a negative badge or a "+0.0" that misrepresents the badge).
 */
export function goalDelta(before: number | null, after: number): number | null {
  if (before === null) return null;
  const delta = round1(after - before);
  return delta > 0 ? delta : null;
}

/**
 * "Before"/"after" of the goal rating chip, from the TWO maps frozen in the
 * reducer (`state.goalRatingsBefore`/`goalRatingsAfter`, from the goal-chip-fix
 * and overlay-presence work) — the SINGLE source for the HUD chip
 * (GoalReplay.tsx) and the overlay's lower-third chip (Overlay.tsx). NEVER read
 * `state.players` (current live rating) or the retired
 * `prevPlayerRatings` directly for "before": the live rating is already
 * contaminated by the goal — reading it here would repeat
 * the two defects (almost never animates; drops during display) on someone else's
 * live, in the overlay.
 */
export function ratingBeforeGoal(goalRatingsBefore: Record<string, number>, name: string | null): number | null {
  return name ? (ownValue(goalRatingsBefore, name) ?? null) : null;
}

/** `after` not yet frozen (goal too recent, no tick has produced a difference yet)
 *  falls back to `players`' current LIVE rating — same behavior as before
 *  freezing; since current === before at that instant, it doesn't animate or decay. */
export function ratingAfterGoal(
  goalRatingsAfter: Record<string, number>,
  players: { name?: string; rating: number | null }[],
  name: string | null,
): number | null {
  if (!name) return null;
  return ownValue(goalRatingsAfter, name) ?? players.find((p) => p.name === name)?.rating ?? null;
}
