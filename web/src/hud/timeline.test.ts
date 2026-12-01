import { describe, expect, it } from 'vitest';
import { clusterTimeline, filterCenterClearView, placeMarks, minuteTicks, scoreProgression, clockPos, type Mark } from './timeline';
import type { FeedItem } from './state';

const ev = (eventType: string, playerName: string, gameTime: number, over: Partial<FeedItem> = {}): FeedItem => ({
  eventType,
  playerName,
  team: 0,
  gameTime,
  wallClock: (300 - gameTime) * 1000, // wall-clock grows as the game clock counts down
  ...over,
});

describe('timeline clustering', () => {
  it('Shot + Goal from the same player collapse: only the goal', () => {
    const marks = clusterTimeline([ev('Shot', 'Zeca', 100), ev('Goal', 'Zeca', 99, { goalSpeed: 95 })]);
    expect(marks).toHaveLength(1);
    expect(marks[0].eventType).toBe('Goal');
    expect(marks[0].goalSpeed).toBe(95); // speed preserved
  });

  it('Goal + HatTrick = a goal with a hat-trick badge', () => {
    const marks = clusterTimeline([ev('Goal', 'Zeca', 100), ev('HatTrick', 'Zeca', 100)]);
    expect(marks).toHaveLength(1);
    expect(marks[0].eventType).toBe('Goal');
    expect(marks[0].badges).toContain('HatTrick');
  });

  it('Assist + Playmaker = an assist with a badge (playmaker never becomes the mark)', () => {
    const marks = clusterTimeline([ev('Assist', 'Zeca', 100), ev('Playmaker', 'Zeca', 99)]);
    expect(marks).toHaveLength(1);
    expect(marks[0].eventType).toBe('Assist');
    expect(marks[0].badges).toContain('Playmaker');
  });

  it('Save + EpicSave = a single mark with the higher label', () => {
    const marks = clusterTimeline([ev('Save', 'Zeca', 100), ev('EpicSave', 'Zeca', 100)]);
    expect(marks).toHaveLength(1);
    expect(marks[0].eventType).toBe('EpicSave');
  });

  it('events from different players in the same window do NOT collapse', () => {
    const marks = clusterTimeline([ev('Save', 'Zeca', 100), ev('Goal', 'R3tro', 100)]);
    expect(marks).toHaveLength(2);
  });

  it('the same player outside the window (>3s) does not collapse', () => {
    const marks = clusterTimeline([ev('Shot', 'Zeca', 100), ev('Goal', 'Zeca', 95)]); // 5s apart
    expect(marks).toHaveLength(2);
  });
});

describe('VIEW toggle: filterCenterClearView', () => {
  it('show=true returns the same list, untouched', () => {
    const events = [ev('CenterBall', 'Zeca', 100), ev('Goal', 'Zeca', 90)];
    expect(filterCenterClearView(events, true)).toBe(events); // same reference, no needless copy
  });

  it('show=false removes CenterBall and ClearBall, keeps the rest', () => {
    const events = [
      ev('CenterBall', 'Zeca', 100),
      ev('ClearBall', 'R3tro', 95),
      ev('Goal', 'Zeca', 90),
      ev('Save', 'R3tro', 80),
    ];
    const out = filterCenterClearView(events, false);
    expect(out.map((e) => e.eventType)).toEqual(['Goal', 'Save']);
  });

  it('a list with no CENTER/CLEAR stays the same with show=false', () => {
    const events = [ev('Goal', 'Zeca', 90), ev('Save', 'R3tro', 80)];
    expect(filterCenterClearView(events, false)).toHaveLength(2);
  });
});

const mk = (gameTime: number | null, over: Partial<Mark> = {}): Mark => ({
  eventType: 'Shot', playerName: 'X', team: 0, gameTime, wallClock: 0, overtime: false, badges: [], ...over,
});

describe('positional ruler', () => {
  it('positions by gameTime: start 5:00 = 0%, midpoint = 50%, 0:00 = 100%', () => {
    const { reg } = placeMarks([mk(300), mk(150), mk(0)], 300);
    expect(reg.map((r) => r.pos)).toEqual([0, 50, 100]); // sorted by pos
  });

  it('clamps gameTime outside [0, clockMax] to 0..100%', () => {
    const { reg } = placeMarks([mk(400), mk(-50)], 300);
    expect(reg.map((r) => r.pos).sort((a, b) => a - b)).toEqual([0, 100]);
  });

  it('a null clockMax falls back to the 5:00 (300s) default', () => {
    const { reg } = placeMarks([mk(150)], null);
    expect(reg[0].pos).toBe(50);
  });

  it('OT events go to the OT segment, not the main ruler', () => {
    const { reg, ot } = placeMarks([mk(200), mk(30, { overtime: true })], 300);
    expect(reg).toHaveLength(1);
    expect(ot).toHaveLength(1);
    expect(ot[0].overtime).toBe(true);
  });

  it('pins too close together alternate lanes to avoid overlapping', () => {
    const { reg } = placeMarks([mk(300), mk(299)], 300); // ~0% and ~0.33%
    expect(reg.map((r) => r.lane)).toEqual([0, 1]);
  });

  it('minuteTicks returns the minute marks from 5:00 to 0:00', () => {
    const ticks = minuteTicks(300);
    expect(ticks.map((t) => t.label)).toEqual(['5:00', '4:00', '3:00', '2:00', '1:00', '0:00']);
    expect(ticks.map((t) => t.pos)).toEqual([0, 20, 40, 60, 80, 100]);
  });
});

describe('ruler narrative: accumulated score + playhead', () => {
  it('scoreProgression accumulates the score goal by goal (only goals count)', () => {
    const marks = [
      mk(280, { eventType: 'Goal', team: 0, wallClock: 1 }),
      mk(200, { eventType: 'Save', team: 1, wallClock: 2 }),
      mk(150, { eventType: 'Goal', team: 1, wallClock: 3 }),
      mk(90, { eventType: 'Goal', team: 0, wallClock: 4 }),
    ];
    const p = scoreProgression(marks);
    expect(p.get(1)).toEqual([1, 0]);
    expect(p.get(3)).toEqual([1, 1]);
    expect(p.get(4)).toEqual([2, 1]);
    expect(p.has(2)).toBe(false); // a save doesn't touch the score
  });

  it('clockPos maps the clock onto the ruler, clamps, and handles absence', () => {
    expect(clockPos(150, 300)).toBe(50);
    expect(clockPos(300, 300)).toBe(0);
    expect(clockPos(0, 300)).toBe(100);
    expect(clockPos(400, 300)).toBe(0); // clock above the observed max
    expect(clockPos(null, 300)).toBeNull();
    expect(clockPos(150, null)).toBe(50); // with no clockMax it falls back to the 5:00 default
  });
});
