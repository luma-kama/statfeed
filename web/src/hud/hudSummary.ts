// web/src/hud/hudSummary.ts
// Shapes for GET /api/hud/summary — moved out of Hud.tsx
// so Podium.tsx can type its `resumo` prop without importing
// from Hud.tsx (would create a cycle — Hud.tsx imports Postgame from Podium.tsx).
// Pure types, zero React: `useHudSummary` (the fetch hook) stays in Hud.tsx, the
// only place that calls it.
import type { CareerGoalMoments, PersonalBest } from '../../../shared/dto.js';

export interface HudWindow {
  id: string;
  label: string;
  matches: number;
  wins: number;
  losses: number;
  goals: number;
  assists: number;
  saves: number;
  mvps: number;
  avgRating: number;
  // Statfeed Score sparkline: today = per match; 7/30 days = daily average
  // (null = a day with no match, the line breaks); all-time = [] (no series)
  series?: (number | null)[];
}

export interface WinStreak {
  current: number;
  best: number;
  isRecord: boolean;
}

export interface HudSummary {
  windows: HudWindow[];
  streak: WinStreak;
  bests: PersonalBest[];
  /** career goal count by moment key (GOL screen ordinal) — absent on an old server. */
  career?: CareerGoalMoments;
}
