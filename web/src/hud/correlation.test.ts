import { describe, expect, it } from 'vitest';
import { goalBadges } from './correlation';
import type { FeedItem } from './state';

const f = (eventType: string, playerName: string, wallClock: number): FeedItem => ({
  eventType,
  playerName,
  team: 0,
  gameTime: 100,
  wallClock,
});

describe('goal + flavor-badge correlation', () => {
  const goal = f('Goal', 'Zeca', 10_000);

  it('flavor from the same player within ±3s becomes a badge', () => {
    const recent = [f('AerialGoal', 'Zeca', 11_500), goal];
    expect(goalBadges(goal, recent)).toContain('AerialGoal');
  });

  it('flavor from ANOTHER player never becomes a badge', () => {
    const recent = [f('AerialGoal', 'R3tro', 10_100), goal];
    expect(goalBadges(goal, recent)).not.toContain('AerialGoal');
  });

  it('flavor outside the ±3s window never becomes a badge', () => {
    const recent = [f('LongGoal', 'Zeca', 14_000), goal]; // 4s later
    expect(goalBadges(goal, recent)).toHaveLength(0);
  });

  it('HatTrick also counts as a badge', () => {
    const recent = [f('HatTrick', 'Zeca', 9_000), goal];
    expect(goalBadges(goal, recent)).toContain('HatTrick');
  });

  it('non-flavor events (Shot) never become a badge', () => {
    const recent = [f('Shot', 'Zeca', 10_100), goal];
    expect(goalBadges(goal, recent)).toHaveLength(0);
  });

  // The feed doesn't dedupe (WS reconnect /
  // resume reinject) and the tape showed the same flavor twice + a duplicate key
  it('same flavor repeated in the feed becomes a SINGLE badge', () => {
    const recent = [f('AerialGoal', 'Zeca', 10_100), f('AerialGoal', 'Zeca', 10_100), goal];
    expect(goalBadges(goal, recent)).toEqual(['AerialGoal']);
  });
});
