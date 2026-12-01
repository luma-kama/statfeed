// web/src/portal/pages/match/timelineLayout.ts
// Pure geometry of the Transmissao's tape: fixed axes/lanes and the positioning
// of event marks along time, spreading apart what collides within the same lane.
import { ownValue } from '../../../../../shared/mask-names.js';
import type { Lance } from './shared';

export const X0 = 26, X1 = 974, AXIS = 118, TOPO = 14, BASE = 254, REGUA = 262;
/** lanes per side: shot attempts near the axis, defense in the middle, goal on the outer one */
export const MARCA: Record<string, { r: number; up: number; faixa: string }> = {
  Goal: { r: 10, up: 82, faixa: 'g' },
  EpicSave: { r: 7, up: 48, faixa: 'm' }, Save: { r: 6, up: 48, faixa: 'm' },
  Demolish: { r: 5, up: 48, faixa: 'm' }, CrossbarHit: { r: 5, up: 48, faixa: 'm' },
  Shot: { r: 4, up: 22, faixa: 's' },
  // its own lane for CENTER/CLEAR — in lane 's' (Shot) the 76+57 from
  // the Owner's recorded session would drown out the shot attempts.
  CenterBall: { r: 6, up: 34, faixa: 'c' }, ClearBall: { r: 6, up: 34, faixa: 'c' },
};
export const VELOCIDADE = 14; // ponytail: 14x — ~6 min of game time in ~26 s of playback

export interface MarcaLayout {
  l: Lance;
  cx: number;
  cy: number;
  spec: { r: number; up: number; faixa: string };
  dir: number;
}

/** positions the marks, spreading apart what collides within the same lane */
export function layoutTimelineMarkers(lances: Lance[], x: (el: number) => number): MarcaLayout[] {
  const postas: Record<string, { cx: number; cy: number; r: number }[]> = {};
  return lances.map((l) => {
    const spec = ownValue(MARCA, l.type) ?? { r: 4.5, up: 22, faixa: 's' };
    const dir = l.team === 0 ? -1 : 1;
    const cx = x(l.elapsed);
    const pista = `${dir}${spec.faixa}`;
    postas[pista] ??= [];
    let cy = AXIS + dir * spec.up;
    let guard = 0;
    while (guard++ < 6 && postas[pista].some((q) => Math.abs(q.cx - cx) < q.r + spec.r + 7 && Math.abs(q.cy - cy) < q.r + spec.r + 7)) {
      cy += dir * (spec.r * 2 + 8);
    }
    cy = Math.max(TOPO + spec.r + 6, Math.min(BASE - spec.r - 8, cy));
    postas[pista].push({ cx, cy, r: spec.r });
    return { l, cx, cy, spec, dir };
  });
}
