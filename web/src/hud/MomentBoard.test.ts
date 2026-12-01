// web/src/hud/MomentBoard.test.ts
// The live moment board does NOT classify a Goal's rarity from `EVENT_META.Goal.rare`
// (always `undefined`): the Carta do lance classifies it via `isRareGoal`/
// `momentoDoGol` (goalCard.ts), and a second criterion would read an overtime goal
// or a hat-trick as RARE on the carta and COMMON on this board, for the exact same
// goal. Goal moments on this board go through the SAME source, `isRareGoalMoment`
// (exported below). Non-Goal events (FlipReset, BicycleHit...) are untouched
// — only GOL moments need a single source.
//
// `isRareGoalMoment` must not count goals from `feed` (FeedItem[]), which
// state.ts caps at 12 entries: a match running long enough to drop the scorer's
// 1st goal would turn their 4th goal into a false hat-trick, and
// `speedRecord`/`distRecord` would never be carried at all (those live only on
// `LastGoal`, never on `FeedItem`). It takes
// `matchGoals` (`state.matchGoals`, `LastGoal[]`, UNCAPPED) — the same
// history GoalReplay.tsx already uses — via the shared
// `goalCard.ts#goalRarityContext`.
//
// Pure logic, no rendering (same idiom as goalCard.test.ts/TopScorers.test.ts).
// The COMPONENT-level behavior (a companion badge arriving after the moment
// already opened, recomputing live) is covered separately in
// MomentBoard.raridade.test.tsx — a helper test alone can't prove that.
import { describe, expect, it } from 'vitest';
import { isRareGoalMoment } from './MomentBoard';
import type { FeedItem, LastGoal } from './state';

const goal = (over: Partial<FeedItem> & { playerName: string }): FeedItem => ({
  eventType: 'Goal',
  team: 0,
  gameTime: 100,
  wallClock: 0,
  ...over,
});

const lastGoal = (over: Partial<LastGoal> & { playerName: string; wallClock: number }): LastGoal => ({
  team: 0,
  speedKmh: null,
  shotFrom: null,
  impact: null,
  ...over,
});

describe("isRareGoalMoment — Goal moments share the Carta do lance's OWN rarity source", () => {
  it('overtime goal: rare on the carta (isRareGoal({momentChave: "evOvertimeGoal"})) — must be rare here too', () => {
    const g = goal({ playerName: 'zeca', overtime: true, leverage: 2.2, diffAntes: 0, esteveAtras: false, wallClock: 1000 });
    const history = [lastGoal({ playerName: 'zeca', wallClock: 1000 })];
    expect(isRareGoalMoment(g, history, [])).toBe(true);
  });

  it('a virada (comeback) goal: rare — diffAntes 0 + esteveAtras true is momentoVirada, a RARE_MOMENTS entry', () => {
    const g = goal({ playerName: 'zeca', diffAntes: 0, esteveAtras: true, leverage: 1.4, gameTime: 90, wallClock: 1000 });
    const history = [lastGoal({ playerName: 'zeca', wallClock: 1000 })];
    expect(isRareGoalMoment(g, history, [])).toBe(true);
  });

  it('"botou na frente" (diffAntes 0, never behind) is COMMON on the carta — must be common here too', () => {
    const g = goal({ playerName: 'zeca', diffAntes: 0, esteveAtras: false, leverage: 1.4, gameTime: 90, wallClock: 1000 });
    const history = [lastGoal({ playerName: 'zeca', wallClock: 1000 })];
    expect(isRareGoalMoment(g, history, [])).toBe(false);
  });

  it('hat-trick by GOAL COUNT (exactly 3 in the FULL match history): rare, even with no named moment at all', () => {
    const g = goal({ playerName: 'zeca', wallClock: 3000, leverage: undefined });
    const history: LastGoal[] = [
      lastGoal({ playerName: 'zeca', wallClock: 1000 }),
      lastGoal({ playerName: 'zeca', wallClock: 2000 }),
      lastGoal({ playerName: 'zeca', wallClock: 3000 }),
    ];
    expect(isRareGoalMoment(g, history, [])).toBe(true);
  });

  // Exact reproduction: 4 real goals, but the FEED (capped at 12 items elsewhere
  // in a long match) only has the last 2 or 3 — counting from `feed` would read
  // this as a hat-trick. `matchGoals` is the FULL, uncapped history — the 4th
  // goal is correctly NOT a hat-trick (the rule is `=== 3`, not `>= 3`), and a
  // truncated `feed` passed alongside changes nothing (feed only feeds `badges`
  // now). `isRareGoalMoment` never receives the feed; the consumer-level test
  // (a capped feed passed to MomentBoard) lives in MomentBoard.raridade.test.tsx.
  it('4 goals in the history is not a hat-trick (the rule is `=== 3`, not `>= 3`)', () => {
    const g = goal({ playerName: 'zeca', wallClock: 4000, leverage: undefined });
    const history: LastGoal[] = [
      lastGoal({ playerName: 'zeca', wallClock: 1000 }),
      lastGoal({ playerName: 'zeca', wallClock: 2000 }),
      lastGoal({ playerName: 'zeca', wallClock: 3000 }),
      lastGoal({ playerName: 'zeca', wallClock: 4000 }),
    ];
    expect(isRareGoalMoment(g, history, [])).toBe(false);
  });

  it("the 3rd goal of a match still reads as a hat-trick even when the feed has ALREADY dropped the 1st (a long match's feed cap doesn't cost the true hat-trick its rarity)", () => {
    const g = goal({ playerName: 'zeca', wallClock: 3000, leverage: undefined });
    const history: LastGoal[] = [
      lastGoal({ playerName: 'zeca', wallClock: 1000 }),
      lastGoal({ playerName: 'zeca', wallClock: 2000 }),
      lastGoal({ playerName: 'zeca', wallClock: 3000 }),
    ];
    expect(isRareGoalMoment(g, history, [])).toBe(true);
  });

  it('hat-trick by BADGE (a companion HatTrick feed item within the correlation window, same as GoalReplay.tsx\'s own badges): rare even with only 1 goal in history', () => {
    const g = goal({ playerName: 'zeca', wallClock: 1000, leverage: undefined });
    const history = [lastGoal({ playerName: 'zeca', wallClock: 1000 })];
    // badges is passed in ALREADY COMPUTED (MomentBoard.tsx calls goalBadges once, not twice) —
    // this test exercises the isRareGoalMoment side of the contract directly.
    expect(isRareGoalMoment(g, history, ['HatTrick'])).toBe(true);
  });

  // speedRecord/distRecord live on LastGoal (matchGoals),
  // never on FeedItem. Found via the matching
  // history entry (same playerName + wallClock as the current goal).
  it('a personal SPEED record on the matching history entry: rare, even with no named moment and no hat-trick', () => {
    const g = goal({ playerName: 'zeca', diffAntes: 0, esteveAtras: false, leverage: 1.4, gameTime: 90, wallClock: 1000 });
    const history = [lastGoal({ playerName: 'zeca', wallClock: 1000, speedRecord: true })];
    expect(isRareGoalMoment(g, history, [])).toBe(true);
  });

  it('a personal DISTANCE record on the matching history entry: rare, same treatment as speedRecord', () => {
    const g = goal({ playerName: 'zeca', diffAntes: 0, esteveAtras: false, leverage: 1.4, gameTime: 90, wallClock: 1000 });
    const history = [lastGoal({ playerName: 'zeca', wallClock: 1000, distRecord: true })];
    expect(isRareGoalMoment(g, history, [])).toBe(true);
  });

  it("a record on a DIFFERENT goal in history (different wallClock) doesn't leak into this one — matched by playerName AND wallClock together", () => {
    const g = goal({ playerName: 'zeca', diffAntes: 0, esteveAtras: false, leverage: 1.4, gameTime: 90, wallClock: 2000 });
    const history: LastGoal[] = [
      lastGoal({ playerName: 'zeca', wallClock: 1000, speedRecord: true }),
      lastGoal({ playerName: 'zeca', wallClock: 2000 }), // the CURRENT goal — no record of its own
    ];
    expect(isRareGoalMoment(g, history, [])).toBe(false);
  });

  it('only 2 goals (no hat-trick), no record, no named moment: common', () => {
    const g = goal({ playerName: 'zeca', wallClock: 2000, leverage: undefined });
    const history: LastGoal[] = [lastGoal({ playerName: 'zeca', wallClock: 1000 }), lastGoal({ playerName: 'zeca', wallClock: 2000 })];
    expect(isRareGoalMoment(g, history, [])).toBe(false);
  });

  it("someone ELSE's 3 goals don't count toward MY hat-trick — matchGoalCount filters by playerName", () => {
    const g = goal({ playerName: 'zeca', wallClock: 3000, leverage: undefined });
    const history: LastGoal[] = [
      lastGoal({ playerName: 'zeca', wallClock: 3000 }),
      lastGoal({ playerName: 'kaique', wallClock: 2500 }),
      lastGoal({ playerName: 'kaique', wallClock: 2000 }),
      lastGoal({ playerName: 'kaique', wallClock: 1000 }),
    ];
    expect(isRareGoalMoment(g, history, [])).toBe(false); // zeca has only 1
  });

  it('no leverage at all (below LEVERAGE_GATE / absent): momentoDoGol returns null, isRareGoal falls back to hatTrick/records only — common with no hat-trick', () => {
    const g = goal({ playerName: 'zeca', leverage: undefined, wallClock: 1000 });
    const history = [lastGoal({ playerName: 'zeca', wallClock: 1000 })];
    expect(isRareGoalMoment(g, history, [])).toBe(false);
  });
});
