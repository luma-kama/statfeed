// web/src/hud/correlation.ts
// Correlates a goal with flavors (Aerial/Long/Backwards/Overtime/HatTrick) from the
// same player within a ±3s window — events don't carry a link,
// so we match by player + wall-clock time.
import type { FeedItem } from './state';
import { metaFor } from './events';

export function goalBadges(goal: FeedItem, recent: FeedItem[], windowSec = 3): string[] {
  const windowMs = windowSec * 1000;
  // Set: the feed doesn't dedupe (WS reconnect / resume reinject the same
  // statfeed) and the same flavor showed up twice in the tape. Deduped here, not
  // in the 3 callers (GoalReplay, MomentBoard, overlay).
  return [
    ...new Set(
      recent
        .filter(
          (e) =>
            metaFor(e.eventType).badge === true &&
            e.playerName === goal.playerName &&
            Math.abs(e.wallClock - goal.wallClock) <= windowMs,
        )
        .map((e) => e.eventType),
    ),
  ];
}

/** Goal assist: 'Assist' statfeed within a ±4s window (no explicit link in the API). */
export function goalAssister(goal: FeedItem, recent: FeedItem[], windowMs = 4000): string | null {
  return (
    recent.find((e) => e.eventType === 'Assist' && Math.abs(e.wallClock - goal.wallClock) <= windowMs)
      ?.playerName ?? null
  );
}
