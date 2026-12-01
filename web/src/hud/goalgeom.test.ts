// web/src/hud/goalgeom.test.ts
import { describe, expect, it } from 'vitest';
import {
  BALL_RADIUS,
  GOAL_HALF_WIDTH,
  GOAL_HEIGHT,
  goalMouthPoint,
  previousGoalsOf,
  shotDistanceM,
  shotHeightM,
  shotMapPoint,
  shotPath,
} from './goalgeom';
import type { LastGoal } from './state';

// real echo captured in the 2026-07-23 raw (blue team goal on the orange goal, Y>0)
const IMPACT = { x: 417.06, y: 5226.25, z: 97.85 };

describe('shotDistanceM', () => {
  it('converts uu to meters (1 uu = 1 cm)', () => {
    expect(shotDistanceM({ x: 0, y: 0, z: 0 }, { x: 0, y: 5120, z: 0 })).toBeCloseTo(51.2);
  });
  it('3D distance, not 2D', () => {
    expect(shotDistanceM({ x: 0, y: 0, z: 0 }, { x: 300, y: 400, z: 1200 })).toBeCloseTo(13);
  });
});

describe('shotHeightM', () => {
  it('converts the shot origin\'s height (Z) from uu to meters', () => {
    expect(shotHeightM({ x: 100, y: 3000, z: 200 })).toBeCloseTo(2);
  });
});

describe('goalMouthPoint', () => {
  it('clamps the ball center inside the goal mouth (independent of the mirror)', () => {
    const p = goalMouthPoint({ x: 2000, y: 5200, z: 9000 }, 0);
    expect(Math.abs(p.x)).toBe(GOAL_HALF_WIDTH);
    expect(p.z).toBe(GOAL_HEIGHT);
    expect(goalMouthPoint({ x: 0, y: 5200, z: 0 }, 0).z).toBe(BALL_RADIUS);
  });
  it('opposing teams see the same goal mirrored (each from their own perspective)', () => {
    const azul = goalMouthPoint(IMPACT, 0);
    const laranja = goalMouthPoint({ ...IMPACT, y: -IMPACT.y }, 1);
    expect(azul.x).toBeCloseTo(-laranja.x);
    expect(azul.z).toBeCloseTo(laranja.z);
  });
});

describe('previousGoalsOf', () => {
  const goal = (playerName: string | null, wallClock: number, impact: LastGoal['impact']): LastGoal => ({
    playerName,
    team: 0,
    speedKmh: 60,
    shotFrom: null,
    impact,
    wallClock,
  });
  it('only PREVIOUS goals by the SAME scorer, and only with an entry point', () => {
    const atual = goal('Vantage', 400, { x: 0, y: 5200, z: 100 });
    const history = [
      goal('Vantage', 100, { x: -300, y: 5200, z: 90 }), // matches
      goal('rival', 200, { x: 300, y: -5200, z: 90 }), // different scorer
      goal('Vantage', 300, null), // no echo (replay skipped)
      atual, // the current one is excluded by wallClock identity
    ];
    expect(previousGoalsOf(history, atual)).toEqual([history[0]]);
  });
  it('a null scorer never matches (a goal with no Scorer produces no ghost)', () => {
    const atual = goal(null, 400, { x: 0, y: 5200, z: 100 });
    expect(previousGoalsOf([goal(null, 100, { x: 1, y: 5200, z: 90 }), atual], atual)).toEqual([]);
  });
});

describe('shotPath', () => {
  const from = { x: 0, y: 0, z: 0 };
  const v1 = { x: 50, y: 2000, z: 100 };
  const v2 = { x: 80, y: 3000, z: 150 };
  const impact = { x: 100, y: 5120, z: 200 };
  // expected point: shotMapPoint geometry + the TOUCH's team (null with no scorer)
  const pt = (p: { x: number; y: number; z: number }, t: number, team: number | null = null) => ({
    ...shotMapPoint(p, t),
    team,
  });

  it('with no via: just origin → entry, same as the old drawing (2 points)', () => {
    expect(shotPath({ shotFrom: from, impact, team: 0 })).toEqual([pt(from, 0), pt(impact, 0)]);
  });

  it('missing via (old payload/resume) behaves exactly like via: []', () => {
    expect(shotPath({ shotFrom: from, impact, team: 0 })).toEqual(
      shotPath({ shotFrom: from, via: [], impact, team: 0 }),
    );
  });

  it('1 point in via lands between origin and entry, in order', () => {
    expect(shotPath({ shotFrom: from, via: [v1], impact, team: 0 })).toEqual([
      pt(from, 0),
      pt(v1, 0),
      pt(impact, 0),
    ]);
  });

  it('2 points in via land in oldest→newest order', () => {
    expect(shotPath({ shotFrom: from, via: [v1, v2], impact, team: 0 })).toEqual([
      pt(from, 0),
      pt(v1, 0),
      pt(v2, 0),
      pt(impact, 0),
    ]);
  });

  it('with no shotFrom, starts at the first available point (via[0]) — never invents an origin', () => {
    expect(shotPath({ shotFrom: null, via: [v1], impact, team: 0 })).toEqual([
      pt(v1, 0),
      pt(impact, 0),
    ]);
  });

  it('with no shotFrom and no via: just the entry point (1 point, no segment)', () => {
    expect(shotPath({ shotFrom: null, impact, team: 0 })).toEqual([pt(impact, 0)]);
  });

  it('applies shotMapPoint\'s SAME per-team flip to EVERY point, via included', () => {
    const azul = shotPath({ shotFrom: from, via: [v1], impact: IMPACT, team: 0 });
    const laranja = shotPath({ shotFrom: from, via: [v1], impact: IMPACT, team: 1 });
    expect(azul).toEqual([pt(from, 0), pt(v1, 0), pt(IMPACT, 0)]);
    expect(laranja).toEqual([pt(from, 1), pt(v1, 1), pt(IMPACT, 1)]);
    expect(azul).not.toEqual(laranja); // different conventions per team — the polyline never mixes them
  });

  it('the touch\'s team carries through: the rival\'s deflection carries THEIR team, the crossbar carries null', () => {
    const desvio = { ...v1, team: 1 };
    const trave = { ...v2, team: null };
    expect(shotPath({ shotFrom: from, via: [desvio, trave], impact, team: 0 })).toEqual([
      pt(from, 0),
      pt(v1, 0, 1),
      pt(v2, 0, null),
      pt(impact, 0),
    ]);
  });
});

describe('shotMapPoint', () => {
  it('the attacked goal is always at the top: an attack toward -Y rotates 180°', () => {
    const p = shotMapPoint({ x: 1000, y: -3000, z: 0 }, 1);
    expect(p.y).toBe(3000); // top (+Y on screen)
  });
  it('the goal mouth and the map use the SAME mirror convention', () => {
    const boca = goalMouthPoint(IMPACT, 0);
    const mapa = shotMapPoint(IMPACT, 0);
    expect(Math.sign(boca.x)).toBe(Math.sign(mapa.x));
  });
});
