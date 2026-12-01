// web/src/hud/icons.tsx
// Core icon set: one per stat, per EVENT_META EventName, per platform,
// plus standalone ones. Consumers only know NAMES (`<Icon name="goal" />`); what
// the name draws is decided here.
//
// Stats and standalone icons are FIGURATIVE SVGs (ball with panels, open glove, crown,
// trophy…) stroked in currentColor — the color comes from the semantic token via CSS,
// as the skin contract requires. The first SVG set here failed for being ABSTRACT
// ("doesn't represent anything as anything"); the fix wasn't emoji (its own color,
// ignores currentColor, amateur look), it was drawing recognizable silhouettes. Rare
// EventNames (hat trick, bicycle…) still fall back to emoji until they get their own drawing.
import type { CSSProperties, ReactElement } from 'react';
import { hasOwnKey, ownValue } from './maskNames';

const EMOJI: Record<string, string> = {
  // ── events without their own drawing yet ──────
  hattrick: '🎩',
  aerial: '✈️',
  long: '🚀',
  backwards: '🔄',
  savior: '🛡️',
  playmaker: '🎨',
  flipreset: '🌀',
  bicycle: '🚲',
  lowfive: '🖐️',
  turtle: '🐢',
  pool: '🎱',
  skull: '💀',
  dot: '•',
};

// classic soccer ball: center panel + seams reaching the edge
const BALL = (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8.4l3.4 2.5-1.3 4H9.9l-1.3-4z" />
    <path d="M12 8.4V3M15.4 10.9l5.2-1.7M14.1 14.9l3.2 4.4M9.9 14.9l-3.2 4.4M8.6 10.9L3.4 9.2" />
  </>
);

const FLAME = (
  <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
);

const SVG: Record<string, ReactElement> = {
  // ── stats ──────────────────────────────────
  ball: BALL,
  goal: BALL,
  assist: (
    <>
      <circle cx="16" cy="12" r="5.5" />
      <path d="M2.5 7.5H9M2.5 12H8M2.5 16.5H9" />
    </>
  ),
  save: (
    <>
      <path d="M18 11V6a2 2 0 0 0-4 0v5" />
      <path d="M14 10V4a2 2 0 0 0-4 0v2" />
      <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
    </>
  ),
  shot: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
  touch: (
    <>
      <path d="M3.5 16H19.3c1.5 0 2.4-1.5 1.3-2.6-1.9-1.9-5-2-6.8-3.4C12.4 9 11.8 7.5 10 7.5H3.5z" />
      <path d="M5.5 16v2.5M10 16v2.5M14.5 16v2.5M18.5 16v2.5" />
    </>
  ),
  demo: (
    <path d="M12 3l1.7 4.8 4.7-2.2-2.2 4.7L21 12l-4.8 1.7 2.2 4.7-4.7-2.2L12 21l-1.7-4.8-4.7 2.2 2.2-4.7L3 12l4.8-1.7-2.2-4.7 4.7 2.2z" />
  ),
  // cut gem: score/prize drawn figuratively (request from the podium-with-
  // stats work). NOT the prototype's bar-chart drawing (abstract,
  // rejected by the prototype itself): a recognizable silhouette, matching the set.
  pts: (
    <>
      <path d="M6.5 4h11l3.5 5-9 11-9-11z" />
      <path d="M3 9h18M6.5 4L9.5 9 12 20M17.5 4L14.5 9 12 20" />
    </>
  ),
  boost: FLAME,
  fire: FLAME,

  // ── events with their own drawing ────────────
  // ── CENTER/CLEAR pair ───────────────────────
  // The SAME area seen from above (goal box: 6.5 depth × 15 mouth width)
  // and the SAME arrow (14.5 length) — what mirrors is the BOX, and the arrow's
  // tip sits where the play ENDS: inside the box on center, outside the box on
  // clear. They read as a pair because they are one: same stroke, mirrored mass.
  center: (
    <>
      <path d="M14.5 4.5H21v15h-6.5" />
      <path d="M3 12h14.5" />
      <path d="M14 8.5l3.5 3.5-3.5 3.5" />
    </>
  ),
  clear: (
    <>
      <path d="M9.5 4.5H3v15h6.5" />
      <path d="M6.5 12H21" />
      <path d="M17.5 8.5l3.5 3.5-3.5 3.5" />
    </>
  ),
  // crossbar: goal seen HEAD-ON (16×8, RL's low-and-wide proportion — not a doorway) with
  // the ball touching the crossbar and the two sparks of the rebound. 🥅 used to draw the
  // NET; what the event is about is the HIT.
  crossbar: (
    <>
      <circle cx="12" cy="8.2" r="2.6" />
      <path d="M7 3.4l1.4 1.4M17 3.4l-1.4 1.4" />
      <path d="M4 21V13h16v8" />
    </>
  ),
  mvp: (
    <>
      <path d="M3.5 8l4.4 3.2L12 5.4l4.1 5.8L20.5 8l-1.3 9.1H4.8z" />
      <path d="M5.5 20.5h13" />
    </>
  ),
  win: (
    <>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0Z" />
    </>
  ),
  overtime: (
    <>
      <circle cx="12" cy="13.5" r="7" />
      <path d="M12 6.5V4M9.5 4h5M12 13.5l3.2-2.6" />
    </>
  ),
  // 1st touch (?view=score): midfield line + center circle + the ball
  // already on the OTHER side — that's what "winning the first touch" means.
  kickoff: (
    <>
      <path d="M12 3v18" />
      <circle cx="12" cy="12" r="4.4" />
      <circle cx="18.4" cy="12" r="2" />
    </>
  ),

  // ── standalone ────────────────────────────────
  star: (
    <path d="m12 3.6 2.6 5.3 5.8.9-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.9z" />
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" fill="currentColor" stroke="none" />
    </>
  ),
  // RL's octagonal arena seen from above: midline + center circle
  arena: (
    <>
      <path d="M8.2 3h7.6l5.2 5.2v7.6l-5.2 5.2H8.2L3 15.8V8.2z" />
      <path d="M3 12h18" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),

  // ── platforms: marks ───────────────
  steam: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="15" cy="9.5" r="2.6" />
      <circle cx="9" cy="15" r="1.9" fill="currentColor" stroke="none" />
      <path d="M13 11.2l-3.4 2.6" />
    </>
  ),
  epic: (
    <>
      <path d="M6 3h12v13c0 2-6 5-6 5s-6-3-6-5z" />
      <path d="M10 7h4M10 11h3M10 15h4" />
    </>
  ),
  psn: (
    <>
      <path d="M9 4.5v11l3 1V8.2c1 0 1.8.6 1.8 1.9S12.9 12 12 12" />
      <path d="M5 16.5l5.5 2 8-2.2v-2l-8 2.2-5.5-2z" />
    </>
  ),
  xbox: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M7 6.5c3 2 7 8 10 12.5M17 6.5c-3 2-7 8-10 12.5" />
    </>
  ),
  switch: (
    <>
      <rect x="4" y="4" width="7" height="16" rx="3" />
      <rect x="13" y="4" width="7" height="16" rx="3" />
      <circle cx="7.5" cy="8" r="1" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="16" r="1.2" />
    </>
  ),
  platform: (
    <>
      <rect x="3" y="8" width="18" height="9" rx="4.5" />
      <path d="M7 11v3M5.5 12.5h3" />
      <circle cx="16" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="18" cy="14.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
};

/** true = `name` has a drawing (SVG) or a fallback (emoji) — never falls back to `Icon`'s
 * silent `•`. A cheap safety net for events.test.ts to
 * flag EVENT_META pointing at an icon nobody drew. */
export function hasIcon(name: string): boolean {
  return hasOwnKey(SVG, name) || hasOwnKey(EMOJI, name);
}

export function Icon({ name, className, style }: { name: string; className?: string; style?: CSSProperties }) {
  const svg = ownValue(SVG, name);
  if (svg) {
    return (
      <svg
        className={className}
        style={style}
        viewBox="0 0 24 24"
        width="1em"
        height="1em"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        {svg}
      </svg>
    );
  }
  return (
    <span className={className} style={style} aria-hidden="true">
      {ownValue(EMOJI, name) ?? EMOJI.dot}
    </span>
  );
}
