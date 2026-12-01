// web/src/hud/goalgeom.ts
// Goal geometry for the replay screen. (goals.ts, plural, is ANOTHER thing: the
// "next match" goals for the waiting screen.) Units in uu (1 uu = 1 cm), standard
// soccar-arena measurements: goal line at Y = ±5120, goal mouth X ∈ ±893 and
// Z ∈ 0..643 (crossbar), field X ∈ ±4096, ball with radius ≈ 93.
import type { LastGoal, Vec3 } from './state';

export const GOAL_HALF_WIDTH = 893;
export const GOAL_HEIGHT = 643;
export const FIELD_HALF_X = 4096;
export const FIELD_HALF_Y = 5120;
export const BALL_RADIUS = 93;

// Left/right mirror convention CALIBRATED IN-GAME (2026-07-23):
// with +1 the drawings came out horizontally mirrored; -1 is faithful. Goal
// mouth and map share this sign — flipping here flips both together.
export const MIRROR_X = -1;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 3D distance in METERS between the shot's origin and the entry point. */
export function shotDistanceM(from: Vec3, to: Vec3): number {
  return Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / 100;
}

/** Height (Z) of the shot's origin in METERS — the base for the number on the AERIAL badge. */
export function shotHeightM(from: Vec3): number {
  return from.z / 100;
}

/** Side attacked by the scoring team: blue (0) attacks +Y (orange goal), orange attacks -Y. */
export function attackedSign(team: number | null): 1 | -1 {
  return team === 1 ? -1 : 1;
}

/**
 * Point on the GOAL MOUTH viewed head-on (attacker's perspective): x ∈ ±893 (0 =
 * center), z ∈ radius..height (ball center never below the radius nor above the crossbar).
 */
export function goalMouthPoint(impact: Vec3, team: number | null): { x: number; z: number } {
  const s = attackedSign(team);
  return {
    x: clamp(MIRROR_X * s * impact.x, -GOAL_HALF_WIDTH, GOAL_HALF_WIDTH),
    z: clamp(impact.z, BALL_RADIUS, GOAL_HEIGHT),
  };
}

/**
 * PREVIOUS goals by the same scorer in this match, with a known entry point —
 * the "ghosts" on the countdown's crossbar/field. The current one is excluded by
 * wallClock identity (history contains the current goal as its last element).
 */
export function previousGoalsOf(history: LastGoal[], current: LastGoal): LastGoal[] {
  return history.filter(
    (g) =>
      g.wallClock !== current.wallClock &&
      g.playerName !== null &&
      g.playerName === current.playerName &&
      g.impact !== null,
  );
}

/**
 * Field point viewed from above with the ATTACKED GOAL ALWAYS AT THE TOP: rotates 180°
 * when the attack direction is -Y, so the drawing always reads as "shooting upward".
 */
export function shotMapPoint(p: Vec3, team: number | null): { x: number; y: number } {
  const s = attackedSign(team);
  return {
    x: clamp(MIRROR_X * s * p.x, -FIELD_HALF_X, FIELD_HALF_X),
    y: clamp(s * p.y, -FIELD_HALF_Y, FIELD_HALF_Y),
  };
}

/**
 * Sequence of REAL shot points, in map coordinates: origin → deflections
 * (`via`, oldest→newest) → entry point. Missing/empty `via` (old payload
 * or no deflection at all) doesn't break anything. With no origin, the sequence
 * starts at the first available point — displayed data is real data, never an
 * invented segment (the ShotMap never CLAIMS a path it doesn't have).
 * `shotMapPoint` applies the SAME team flip to every point, so the polyline never
 * "breaks" from a mismatched convention.
 */
export function shotPath(goal: {
  shotFrom: Vec3 | null;
  via?: (Vec3 & { team?: number | null })[];
  impact: Vec3;
  team: number | null;
}): { x: number; y: number; team: number | null }[] {
  const pts: (Vec3 & { team?: number | null })[] = [
    ...(goal.shotFrom ? [goal.shotFrom] : []),
    ...(goal.via ?? []),
    goal.impact,
  ];
  // the POINT's team (who deflected it there) carries along — origin/entry stay null
  return pts.map((p) => ({ ...shotMapPoint(p, goal.team), team: p.team ?? null }));
}
