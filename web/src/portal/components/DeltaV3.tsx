// web/src/portal/components/DeltaV3.tsx
// Visual revision — the Cockpit's <Delta>
// (pages/dash/Cockpit.tsx) generalized for Compare and Monthly Report.
// The Cockpit keeps its own: there the delta always sits glued to "vs all time",
// which is the panel's phrasing, not the component's.
import { fmtNota, nf } from '../format';

/**
 * Rounds BEFORE deciding the direction: with `dec` decimals on screen, 6.4 − 6.4 =
 * 0.0000000000000009 has to read "no change", never "▲ 0.00". A tie is a
 * dash (same reading as these two pages' old <Delta>) — a green arrow
 * on top of zero would say it improved.
 */
export function deltaOf(cur: number, base: number, dec = 1): { dir: 'up' | 'down' | 'flat'; abs: number } {
  const d = Number((cur - base).toFixed(dec));
  return { dir: d > 0 ? 'up' : d < 0 ? 'down' : 'flat', abs: Math.abs(d) };
}

/** `nota`: Statfeed Score delta — comes out with a DOT, like the cells it accompanies
 *  (fmtNota; a review finding: "6.75 / 6.51 / ▼ 0,24" in Compare's rating row). */
export default function DeltaV3({ cur, base, dec = 1, pp = false, nota = false }: { cur: number; base: number; dec?: number; pp?: boolean; nota?: boolean }) {
  const { dir, abs } = deltaOf(cur, base, dec);
  if (dir === 'flat') return <span className="delta flat">—</span>;
  return <span className={`num ${dir}`}>{dir === 'up' ? '▲' : '▼'} {(nota ? fmtNota : nf)(abs, dec)}{pp ? ' pp' : ''}</span>;
}
