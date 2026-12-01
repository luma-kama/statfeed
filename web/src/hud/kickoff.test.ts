import { describe, expect, it } from 'vitest';
import { KICKOFF_WINDOW_MS, kickoffEligible, kickoffGoalNumber } from './kickoff';
import type { LastGoal } from './state';

function goal(over: Partial<LastGoal> = {}): LastGoal {
  return { playerName: 'Fulano', team: 0, speedKmh: 90, shotFrom: null, impact: null, wallClock: 1, ...over };
}

describe('kickoff: pure eligibility', () => {
  it('only exists in the live phase', () => {
    expect(kickoffEligible('live', 0)).toBe(true);
    expect(kickoffEligible('goal_replay', 0)).toBe(false); // where the REAL countdown runs (GoalReplay.tsx)
    expect(kickoffEligible('intro', 0)).toBe(false);
    expect(kickoffEligible('stinger', 0)).toBe(false);
    expect(kickoffEligible('paused', 0)).toBe(false);
    expect(kickoffEligible('postgame', 0)).toBe(false);
    expect(kickoffEligible('idle', 0)).toBe(false);
    expect(kickoffEligible('freeplay', 0)).toBe(false);
  });

  it('disappears as soon as the reading window closes — the ball is already live', () => {
    expect(kickoffEligible('live', 0)).toBe(true);
    expect(kickoffEligible('live', KICKOFF_WINDOW_MS - 1)).toBe(true);
    expect(kickoffEligible('live', KICKOFF_WINDOW_MS)).toBe(false);
    expect(kickoffEligible('live', KICKOFF_WINDOW_MS + 5000)).toBe(false);
  });

  it('no measurement yet (null) or negative (impossible/garbage) is never eligible', () => {
    expect(kickoffEligible('live', null)).toBe(false);
    expect(kickoffEligible('live', -1)).toBe(false);
  });

  it('kickoffGoalNumber: no goal in the match (opening kickoff) => null; with goals, counts both teams', () => {
    expect(kickoffGoalNumber([])).toBeNull();
    expect(kickoffGoalNumber([goal()])).toBe(1);
    expect(kickoffGoalNumber([goal({ team: 0 }), goal({ team: 1 }), goal({ team: 0 })])).toBe(3);
  });
});
