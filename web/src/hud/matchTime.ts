// web/src/hud/matchTime.ts
// Match TIME stats:
// how long it lasted on the wall clock, how long it stood still in replay/pause, how much was
// overtime, and how possession split between the teams.
//
// A separate module (not in state.ts) on purpose: the object's source can be the
// showcase (fixtures.ts), via the SAME injection path `touchesOverride` already
// uses, or the `match-ended` payload (see `TempoPayload` below). Only WHO fills in
// `MatchTime` changes — the screen doesn't.

export interface MatchTime {
  /** Wall clock: from kickoff to the final whistle, PAUSES INCLUDED. null = we don't know. */
  wallSeconds: number | null;
  /** Game stopped: goal replays + pauses. null = we don't know (nobody measures it yet). */
  pausedSeconds: number | null;
  /** Overtime. **null = there wasn't any** — the field disappears from the screen; it never
   *  becomes "0:00", which would read as "there was a zero-second overtime". */
  otSeconds: number | null;
  /** Fractions [time0, time1] summing to ~1. null = not measured (match with no possession data). */
  possession: [number, number] | null;
}

/**
 * What `match-ended` actually carries — checked against `recorder.ts`'s `endMatch`:
 * it emits the SAME names as `MatchTime`, and `pausedSeconds` always comes as a number
 * (`Math.round(pausadoMs / 1000)`), never null.
 */
export interface TempoPayload {
  wallSeconds?: number | null;
  pausedSeconds?: number | null;
  otSeconds?: number | null;
  possession?: [number, number] | null;
}

/**
 * Payload → `MatchTime`. `undefined` (old payload) returns `null` and the block doesn't
 * render. A missing field becomes `null` — "we don't know" (an em dash), never zero.
 *
 * The `pausedSeconds: 0` case is a product decision and deserves the comment:
 * the recorder only just started MEASURING the pause, so every match recorded before
 * that arrives with zero — and zero there means "nobody measured it", not "there was no
 * pause at all". The screen prefers an em dash over asserting 0:00.
 * Accepted trade-off: a match legitimately without any pause (0x0, no goal,
 * nobody paused) also shows the em dash. It's rare and it's the safe side of the error —
 * saying "I don't know" about something measured bothers people less than asserting zero about
 * something that was never measured.
 */
export function matchTimeDe(tempo: TempoPayload | null | undefined): MatchTime | null {
  if (!tempo || typeof tempo !== 'object') return null;
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
  const pausado = num(tempo.pausedSeconds);
  const poss = tempo.possession;
  return {
    wallSeconds: num(tempo.wallSeconds),
    pausedSeconds: pausado === 0 ? null : pausado,
    otSeconds: num(tempo.otSeconds),
    possession: Array.isArray(poss) && poss.length === 2 && poss.every((n) => typeof n === 'number') ? [poss[0], poss[1]] : null,
  };
}

/**
 * "8:12" / "1:02:33" from seconds. null → "—" (em dash), never "0:00":
 * the screen needs to distinguish "we don't know" from "it was zero" — same discipline as
 * `fmtClock` (which returns "--:--") and the goal chip's delta ≤ 0 criterion.
 */
export function fmtMinSec(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—';
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(rest).padStart(2, '0')}`;
}

/** Integer percentage of a fraction (0.538 → 54). */
export const pct = (f: number): number => Math.round(f * 100);

/**
 * Pie slice in `stroke-dasharray`, using the radius-15.9155 trick: the
 * circumference comes out to exactly 100, so the slice IS the percentage — zero
 * trigonometry at render time and zero library (house rule). With
 * `stroke-width` = 2r the ring closes at the center and becomes a full pie, not a donut.
 * The `offset` of 25 puts the start of the first slice at 12 o'clock.
 */
export const PIE_R = 15.9155;

export function fatia(fracao: number, anteriores: number): { dash: string; offset: number } {
  const p = Math.max(0, Math.min(100, fracao * 100));
  return { dash: `${p} ${100 - p}`, offset: 25 - anteriores * 100 };
}
