// web/src/hud/events.ts
// SINGLE source of event metadata, shared by player cards,
// the moment board, and the timeline.
//
// `label` is a dictionary KEY (web/src/i18n/{pt-BR,en}/hud.ts), not ready-made
// text — the renderer calls `t(meta.label)`. An unknown event (outside
// EVENT_META) returns its own raw name as the "key": `t()` won't find it and falls
// back to the raw key (contract of `t` in ../i18n/index.ts), which is exactly
// the desired text in that case.
import { clipForLog } from './format';
import { ownValue } from './maskNames';

export type Tier = 1 | 2 | 3 | 'meta';

export interface EventMeta {
  label: string; // i18n key (see web/src/i18n/{pt-BR,en}/hud.ts)
  icon: string; // icon name from the core set (see icons.tsx), not an emoji
  tier: Tier;
  card: boolean; // does it open a moment card on the right-hand board?
  rare?: boolean; // extended celebration (FlipReset, BicycleHit)
  badge?: boolean; // goal flavor (becomes a badge on the goal card, doesn't open its own card)
}

export const EVENT_META: Record<string, EventMeta> = {
  Goal: { label: 'evGoal', icon: 'goal', tier: 1, card: true },
  HatTrick: { label: 'evHatTrick', icon: 'hattrick', tier: 1, card: false, badge: true },
  AerialGoal: { label: 'evAerialGoal', icon: 'aerial', tier: 1, card: false, badge: true },
  LongGoal: { label: 'evLongGoal', icon: 'long', tier: 1, card: false, badge: true },
  BackwardsGoal: { label: 'evBackwardsGoal', icon: 'backwards', tier: 1, card: false, badge: true },
  OvertimeGoal: { label: 'evOvertimeGoal', icon: 'overtime', tier: 1, card: false, badge: true },
  TurtleGoal: { label: 'evTurtleGoal', icon: 'turtle', tier: 1, card: false, badge: true },
  PoolShot: { label: 'evPoolShot', icon: 'pool', tier: 1, card: false, badge: true },
  BicycleGoal: { label: 'evBicycleGoal', icon: 'bicycle', tier: 1, card: false, badge: true },
  EpicSave: { label: 'evEpicSave', icon: 'save', tier: 1, card: true },
  Savior: { label: 'evSavior', icon: 'savior', tier: 1, card: true },
  Playmaker: { label: 'evPlaymaker', icon: 'playmaker', tier: 1, card: true },
  FlipReset: { label: 'evFlipReset', icon: 'flipreset', tier: 1, card: true, rare: true },
  BicycleHit: { label: 'evBicycleHit', icon: 'bicycle', tier: 1, card: true, rare: true },
  MVP: { label: 'evMVP', icon: 'mvp', tier: 1, card: true },
  Save: { label: 'evSave', icon: 'save', tier: 2, card: true },
  Demolish: { label: 'evDemolish', icon: 'demo', tier: 2, card: true },
  CrossbarHit: { label: 'evCrossbarHit', icon: 'crossbar', tier: 2, card: true },
  // CLEAR BALL: the 'ClearBall' stat_event
  // is derived by the score-delta-v1 detector (server/src/score-delta.ts),
  // with no native EventName — but the CREDIT itself is native (the in-game statfeed pays
  // +20 with this label; the label is the same in every language). Badge/
  // stat only (no card — too common an event for the center board,
  // unlike the rare aerial). RATING untouched (no new weight for this type). Counts
  // ALL confidence levels (no cutoff on the clear-badge confidence).
  ClearBall: { label: 'evClearBall', icon: 'clear', tier: 2, card: false },
  // CENTER BALL (no longer a shadow event): same
  // score-delta-v1 detector as ClearBall, same shape (tier 2, no card — too
  // common for the center board). VERBATIM label "CENTER BALL" (the game's own
  // popup writes it that way, 19/19 checked against the session recording — not
  // "Centered Ball"). NO confidence/side cutoff (these
  // columns measure ATTRIBUTION quality, not whether the label is correct — a
  // negative side can be a genuine center coming from the player's own half). DISPLAY
  // can be hidden by the VIEW toggle (CENTER_CLEAR_TYPES below), but
  // that's a window preference, not a data cutoff.
  CenterBall: { label: 'evCenterBall', icon: 'center', tier: 2, card: false },
  Shot: { label: 'evShot', icon: 'shot', tier: 3, card: false },
  Assist: { label: 'evAssist', icon: 'assist', tier: 3, card: false },
  // 1st Touch (dashboard ?view=score — without this the readout
  // showed raw "KICKOFFWON" in the fallback). The pt-BR label "1º toque"
  // is a shortened phrase; en is "1st Touch" (not "Kickoff" — see the comment in
  // web/src/i18n/en/hud.ts, it's intentional and should not be "harmonized" with kickoffLabel).
  KickoffWon: { label: 'evKickoffWon', icon: 'kickoff', tier: 3, card: false },
  Win: { label: 'vitoria', icon: 'win', tier: 'meta', card: false }, // reuses the portal's key (same text)
  LowFive: { label: 'evLowFive', icon: 'lowfive', tier: 'meta', card: false },
};

// VIEW toggle: CENTER and CLEAR hide TOGETHER ("one toggle for the
// two cousins, not two") from the timeline tape + MomentBoard tables.
// Pure by design: the caller decides WHETHER to filter (useCenterClearView.ts
// holds the preference); this only marks WHO is part of the cut.
export const CENTER_CLEAR_TYPES = new Set(['CenterBall', 'ClearBall']);

const warned = new Set<string>();

/** Event metadata, with a generic fallback + a one-time warning for unknown events. */
export function metaFor(eventName: string): EventMeta {
  const m = ownValue(EVENT_META, eventName);
  if (m) return m;
  if (!warned.has(eventName)) {
    warned.add(eventName);
    console.warn(`[HUD] Unknown EventName: ${clipForLog(eventName)} (add it to EVENT_META)`);
  }
  return { label: eventName.toUpperCase(), icon: 'dot', tier: 3, card: false };
}
