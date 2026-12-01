// server/src/machine.ts
// HUD state machine (section 3). Pure function: no I/O, no timers.
// The theatrical timing (the stinger's ~2s cut, the postgame timeout) lives in the frontend.

export type HudPhase =
  | 'idle' // outside a match
  | 'intro' // pre-game (rundown)
  | 'stinger' // hot-join: joined mid-match
  | 'live'
  | 'goal_replay'
  | 'paused'
  | 'postgame'
  | 'freeplay'; // free play: a match with no guid and a solo roster (doesn't count as a match)

export type MachineEvent =
  | 'matchCreated'
  | 'matchInitialized'
  | 'roundStarted'
  | 'updateStateWithGuid'
  | 'updateStateNoGuid'
  | 'freeplayTick' // UpdateState with no guid, match open, a single player (recorder decides)
  | 'goalReplayStart'
  | 'goalReplayEnd'
  | 'matchPaused'
  | 'matchUnpaused'
  | 'matchEnded'
  | 'matchDestroyed'
  | 'disconnect';

export function nextPhase(phase: HudPhase, ev: MachineEvent): HudPhase {
  switch (ev) {
    case 'matchDestroyed':
    case 'disconnect':
      return 'idle';
    case 'matchEnded':
      return 'postgame';
    case 'matchCreated':
      return 'intro';
    case 'matchInitialized':
      // empirically fires ~instantly after MatchCreated — does NOT cut the intro,
      // which lasts until the first kickoff (RoundStarted)
      return phase;
    case 'roundStarted':
      // kickoff: the only way out of the goal screen (see goalReplayEnd). In free play the
      // game also fires RoundStarted — it isn't live, the training screen holds.
      return phase === 'freeplay' ? 'freeplay' : 'live';
    case 'freeplayTick':
      return 'freeplay';
    case 'goalReplayStart':
      return 'goal_replay';
    case 'goalReplayEnd':
      // the goal screen HOLDS until the kickoff: the replay's echo (ImpactLocation, the
      // exact point the ball went in) arrives ~1s before this event — cutting here would
      // pull the stage out from under the stamp. The countdown (~4s) is the reading time.
      return 'goal_replay';
    case 'matchPaused':
      return 'paused';
    case 'matchUnpaused':
      return 'live';
    case 'updateStateWithGuid':
      // hot-join: arriving at a game already in progress without having seen MatchCreated
      // (only from idle). From postgame, the UpdateState is the PODIUM (same match) — not a
      // hot-join; the next match arrives via MatchCreated. Without this the podium would
      // flash stinger→live and vanish.
      if (phase === 'idle') return 'stinger';
      if (phase === 'stinger') return 'live';
      return phase; // intro/postgame hold; goal_replay isn't cut by a tick
    case 'updateStateNoGuid':
      return phase; // menu/queue: an empty guid changes nothing (idle stays idle)
    default:
      return phase;
  }
}
