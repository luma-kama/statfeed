// web/src/hud/kickoff.ts
// KICKOFF widget — the second-monitor HUD's guaranteed glance window: on the
// opening kickoff (3s, repeats on every point, 8-15x/match) the player is
// stopped, looking forward. Pure eligibility, same *Eligible pattern as
// overlayWidgets.ts.
//
// REAL SIGNAL vs. THE LITERAL KICKOFF-COUNTDOWN REQUEST — documented divergence (we
// didn't invent a game-clock heuristic to close the gap):
// `CountdownBegin` (the event that MARKS the start of the countdown) is only
// consumed internally in server/src/stat-event-interpreter.ts:115-117 (becomes
// the `inPlay` flag, used only for possession/touch buffering in recorder.ts)
// — it's never emitted to the socket, neither as a 'live' field nor as its own
// phase (server/src/machine.ts: `MachineEvent` doesn't even list the event —
// zero transition to CountdownBegin). Furthermore, the state machine itself
// guarantees the 'live' phase is only reached ONCE RoundStarted has already
// fired (`nextPhase('roundStarted')` → 'live') — meaning "ball stopped waiting
// for the kickoff" is NEVER observable in the 'live' phase: it runs entirely
// inside the previous phase (goal_replay for the restart after a goal —
// GoalReplay.tsx:9 "the countdown is the stage" — or intro/stinger for the
// match's opening kickoff), screens outside this widget's scope.
//
// The REAL signal used here: ENTERING the 'live' phase — the only 1:1 data
// point caused by RoundStarted that the frontend actually receives. The
// widget becomes a "recap of what just happened" in the first instants of the
// ball being live, not "tracks the countdown" (the frontend never sees that).
// Fixed reading window: the same ~4s already documented as the countdown's
// reading time in machine.ts:55 (same order of magnitude as the real event,
// not a game clock read blindly).
import type { HudPhase, LastGoal } from './state';

export const KICKOFF_WINDOW_MS = 4000;

// Why it is OFF by default: the widget appears in the first ~4s of the
// ball ALREADY being live — a zone vetoed for peripheral-vision movement.
// Born OFF (a KICKOFF_ENABLED constant = false) until validated in-game. After
// the editor landed: the constant DIED — it became a user preference in the
// registry (registry.ts#hud.live.kickoff), resolved by the ACTIVE arrangement
// (Hud.tsx#widgetOn(arrangement, 'live', 'hud.live.kickoff')). Still OFF by
// default: 'live' has no entry in OFFICIAL_ARRANGEMENT (a phase with no grid),
// so resolveArrangement('live') starts empty WITHOUT this key — same result
// as before, just that now it's turned on through the editor, not by editing code.

/** Eligible only in the 'live' phase, and only within the reading window since
 *  entering it. `msSinceLive` is measured by the caller — mounting the Live
 *  screen already IS the real entry into the phase (Hud.tsx only switches to
 *  <Live> when the phase CHANGES to 'live', never reuses the instance coming
 *  from <GoalReplay>/<Intro>); `null` = not known yet. */
export function kickoffEligible(phase: HudPhase, msSinceLive: number | null): boolean {
  return phase === 'live' && msSinceLive !== null && msSinceLive >= 0 && msSinceLive < KICKOFF_WINDOW_MS;
}

/** Number of the match's most recent goal ("3rd of the match") — null with no
 *  goal yet (the match's opening kickoff). Counts BOTH teams: it's "how many
 *  goals has this match had so far", not "how many goals has this player
 *  scored" (that's the scorer's own goal count, GoalReplay.tsx's "Nº na
 *  partida" stat cell — different data, different context). */
export function kickoffGoalNumber(matchGoals: LastGoal[]): number | null {
  return matchGoals.length > 0 ? matchGoals.length : null;
}
