import { describe, expect, it } from 'vitest';
import { nextPhase, type HudPhase, type MachineEvent } from '../src/machine.js';

// table: [current phase, event, expected phase]
const T: [HudPhase, MachineEvent, HudPhase][] = [
  // normal opening
  ['idle', 'matchCreated', 'intro'],
  ['intro', 'matchInitialized', 'intro'], // MatchInitialized is instantaneous: does NOT cut the intro short
  ['intro', 'roundStarted', 'live'], // the intro lasts until the first kickoff
  ['intro', 'updateStateWithGuid', 'intro'], // lobby filling up: still intro
  // hot-join (no prior MatchCreated)
  ['idle', 'updateStateWithGuid', 'stinger'],
  ['stinger', 'updateStateWithGuid', 'live'],
  ['postgame', 'updateStateWithGuid', 'postgame'], // podium: UpdateState is not a hot-join, holds the result
  // goal replay: the goal screen lives on the replay until the KICKOFF (the echo with
  // ImpactLocation arrives ~1s before GoalReplayEnd; the countdown is its stage)
  ['live', 'goalReplayStart', 'goal_replay'],
  ['goal_replay', 'goalReplayEnd', 'goal_replay'], // holds until the kickoff
  ['goal_replay', 'roundStarted', 'live'], // the kickoff ends the goal screen
  ['goal_replay', 'updateStateWithGuid', 'goal_replay'], // ticks during the replay don't cut it short
  // pause
  ['live', 'matchPaused', 'paused'],
  ['paused', 'matchUnpaused', 'live'],
  // end
  ['live', 'matchEnded', 'postgame'],
  ['postgame', 'matchDestroyed', 'idle'],
  ['postgame', 'matchCreated', 'intro'], // next match
  // an empty guid in the menu doesn't create a phantom match
  ['idle', 'updateStateNoGuid', 'idle'],
  // free training: a match with no guid and a solo roster — the recorder sends freeplayTick
  ['intro', 'freeplayTick', 'freeplay'], // entered training (MatchCreated with no guid → intro; the 1st solo tick lands here)
  ['freeplay', 'freeplayTick', 'freeplay'],
  ['freeplay', 'roundStarted', 'freeplay'], // a training kickoff is not live
  ['freeplay', 'updateStateNoGuid', 'freeplay'], // an empty tick doesn't drop the training screen
  ['freeplay', 'matchCreated', 'intro'], // the queue found a match during training
];

describe('HUD state machine', () => {
  for (const [from, ev, to] of T) {
    it(`${from} --${ev}--> ${to}`, () => {
      expect(nextPhase(from, ev)).toBe(to);
    });
  }

  it('MatchDestroyed goes back to idle from any state', () => {
    const all: HudPhase[] = ['idle', 'intro', 'stinger', 'live', 'goal_replay', 'paused', 'postgame', 'freeplay'];
    for (const p of all) expect(nextPhase(p, 'matchDestroyed')).toBe('idle');
  });

  it('a socket disconnect goes back to idle from any state', () => {
    const all: HudPhase[] = ['idle', 'intro', 'stinger', 'live', 'goal_replay', 'paused', 'postgame', 'freeplay'];
    for (const p of all) expect(nextPhase(p, 'disconnect')).toBe('idle');
  });

  it('matchEnded leads to postgame from any in-match state', () => {
    for (const p of ['live', 'goal_replay', 'paused'] as HudPhase[])
      expect(nextPhase(p, 'matchEnded')).toBe('postgame');
  });
});
