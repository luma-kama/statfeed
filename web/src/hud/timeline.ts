// web/src/hud/timeline.ts
// Timeline clustering: events from the SAME player within ~3s
// collapse into a single mark. Flavors (HatTrick/Playmaker/Aerial…) become a badge; among
// base events the highest rank becomes the mark (Goal > EpicSave > Save; Shot falls under Goal).
import type { FeedItem } from './state';
import { CENTER_CLEAR_TYPES } from './events';
import { ownValue } from './maskNames';

export interface Mark {
  eventType: string;
  playerName: string | null;
  team: number | null;
  gameTime: number | null;
  wallClock: number;
  goalSpeed?: number;
  overtime: boolean; // happened in OT → goes to the ruler's OT segment
  badges: string[]; // collapsed flavors (most recent last)
}

// events that never become the mark: they're flavors/modifiers of a base event
const FLAVOR = new Set(['HatTrick', 'AerialGoal', 'LongGoal', 'BackwardsGoal', 'OvertimeGoal', 'Playmaker']);

// rank among base events to pick the mark (highest wins)
const RANK: Record<string, number> = {
  FlipReset: 96,
  BicycleHit: 96,
  MVP: 95,
  Goal: 100,
  Savior: 92,
  EpicSave: 90,
  Save: 80,
  Demolish: 70,
  CrossbarHit: 65,
  Assist: 60,
  Shot: 40,
};
const rankOf = (t: string) => ownValue(RANK, t) ?? 50;

interface Cluster {
  events: FeedItem[];
  lastGameTime: number | null;
  lastWall: number;
}

function within(c: Cluster, e: FeedItem, windowSec: number): boolean {
  if (c.lastGameTime != null && e.gameTime != null) {
    return Math.abs(c.lastGameTime - e.gameTime) <= windowSec;
  }
  return Math.abs(c.lastWall - e.wallClock) <= windowSec * 1000;
}

/** VIEW toggle: `show=false` removes CENTER+CLEAR from the slice that
 * goes into clustering — `events` (state.timeline) doesn't change, only what the ruler
 * draws. Call it BEFORE clusterTimeline. */
export function filterCenterClearView(events: FeedItem[], show: boolean): FeedItem[] {
  return show ? events : events.filter((e) => !CENTER_CLEAR_TYPES.has(e.eventType));
}

export function clusterTimeline(events: FeedItem[], windowSec = 3): Mark[] {
  const clusters: Cluster[] = [];
  for (const e of events) {
    // rolling window: joins the most recent open cluster from the same player within the window
    const open = [...clusters].reverse().find((c) => c.events[0].playerName === e.playerName && within(c, e, windowSec));
    if (open) {
      open.events.push(e);
      open.lastGameTime = e.gameTime;
      open.lastWall = e.wallClock;
    } else {
      clusters.push({ events: [e], lastGameTime: e.gameTime, lastWall: e.wallClock });
    }
  }
  return clusters.map(toMark);
}

function toMark(c: Cluster): Mark {
  const bases = c.events.filter((e) => !FLAVOR.has(e.eventType));
  const flavors = c.events.filter((e) => FLAVOR.has(e.eventType));
  const primary = (bases.length ? bases : c.events).reduce((a, b) => (rankOf(b.eventType) > rankOf(a.eventType) ? b : a));
  const goalSpeed = c.events.find((e) => e.goalSpeed != null)?.goalSpeed;
  return {
    eventType: primary.eventType,
    playerName: primary.playerName,
    team: primary.team,
    gameTime: primary.gameTime,
    wallClock: primary.wallClock,
    goalSpeed,
    overtime: c.events.some((e) => e.overtime),
    badges: flavors.map((e) => e.eventType),
  };
}

// ── positional ruler: the timestamp becomes the position ─────────────
const DEFAULT_MAX = 300; // 5:00 default when clockMax hasn't been observed yet

export interface PlacedMark extends Mark {
  pos: number; // 0..100% on the regulation ruler (0 = start 5:00, 100 = 0:00)
  lane: 0 | 1; // vertical tiebreak so nearby pins don't overlap
}

/** Splits marks into regulation (positioned by gameTime) and OT (segment on the right). */
export function placeMarks(marks: Mark[], clockMax: number | null): { reg: PlacedMark[]; ot: Mark[] } {
  const max = clockMax && clockMax > 0 ? clockMax : DEFAULT_MAX;
  const reg: PlacedMark[] = [];
  const ot: Mark[] = [];
  for (const m of marks) {
    if (m.overtime) {
      ot.push(m);
      continue;
    }
    const gt = m.gameTime ?? 0;
    const pos = Math.max(0, Math.min(100, ((max - gt) / max) * 100));
    reg.push({ ...m, pos, lane: 0 });
  }
  // two lanes: pins less than GAP% apart alternate lanes
  reg.sort((a, b) => a.pos - b.pos);
  const GAP = 4.5;
  let lastLane0 = -Infinity;
  let lastLane1 = -Infinity;
  for (const p of reg) {
    if (p.pos - lastLane0 >= GAP) {
      p.lane = 0;
      lastLane0 = p.pos;
    } else if (p.pos - lastLane1 >= GAP) {
      p.lane = 1;
      lastLane1 = p.pos;
    } else {
      p.lane = 0; // too dense: accepts an overlap on lane 0 (rare after the 3s clustering)
      lastLane0 = p.pos;
    }
  }
  return { reg, ot };
}

/**
 * Accumulated score AFTER each goal, keyed by the mark's wallClock. The progression
 * ("1–0", "1–1", "2–1") is the ruler's narrative — it matters more than the km/h on the pin.
 */
export function scoreProgression(marks: Mark[]): Map<number, [number, number]> {
  const out = new Map<number, [number, number]>();
  let s0 = 0;
  let s1 = 0;
  for (const m of [...marks].sort((a, b) => a.wallClock - b.wallClock)) {
    if (m.eventType !== 'Goal' || m.team == null) continue;
    if (m.team === 0) s0++;
    else s1++;
    out.set(m.wallClock, [s0, s1]);
  }
  return out;
}

/** Position (0..100%) of a clock instant on the ruler; null with no clock. */
export function clockPos(clock: number | null, clockMax: number | null): number | null {
  if (clock == null) return null;
  const max = clockMax && clockMax > 0 ? clockMax : DEFAULT_MAX;
  return Math.max(0, Math.min(100, ((max - clock) / max) * 100));
}

/** Minute marks for the ruler's footer (5:00 → 0:00). */
export function minuteTicks(clockMax: number | null): { label: string; pos: number }[] {
  const max = clockMax && clockMax > 0 ? clockMax : DEFAULT_MAX;
  const ticks: { label: string; pos: number }[] = [];
  for (let t = Math.floor(max / 60) * 60; t >= 0; t -= 60) {
    ticks.push({ label: `${Math.floor(t / 60)}:00`, pos: ((max - t) / max) * 100 });
  }
  return ticks;
}
