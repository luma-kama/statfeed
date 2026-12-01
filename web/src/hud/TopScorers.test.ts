import { describe, expect, it } from 'vitest';
import { topScorers } from './TopScorers';
import type { FeedItem, HudPlayer } from './state';

const pl = (name: string, goals: number, team = 0): HudPlayer => ({
  name, team, rating: null, score: 0, goals, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0,
  boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
});
const goal = (name: string, gameTime: number): FeedItem => ({ eventType: 'Goal', playerName: name, team: 0, gameTime, wallClock: 0 });

describe('top scorers', () => {
  it('aggregates only players with a goal and sorts by count desc', () => {
    const s = topScorers([pl('A', 1), pl('B', 3), pl('C', 0)], []);
    expect(s.map((x) => x.name)).toEqual(['B', 'A']); // C (0 goals) is left out
    expect(s[0].goals).toBe(3);
  });

  it('minute of the last goal = the most recent Goal in the timeline (chronological)', () => {
    const s = topScorers([pl('A', 2)], [goal('A', 200), goal('A', 120)]);
    expect(s[0].lastGoalTime).toBe(120);
  });

  it('no goal event in the timeline → minute is null, but still counts from the score', () => {
    const s = topScorers([pl('A', 1)], []);
    expect(s[0].goals).toBe(1);
    expect(s[0].lastGoalTime).toBeNull();
  });
});
