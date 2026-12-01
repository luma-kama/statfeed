// shared/goal-moment.ts
// Pure logic for the MOMENT chip on the goal screen (option 3 from the "+0.3"
// menu: "the screen shows the MOMENT and the weight of the play; the delta becomes a
// footer" — internal decision from 09/01 on the goal-moment chip spec §1, corrected
// by a later review (goal-moment-chip review §5 — takes precedence over the
// spec wherever the two diverge: taxonomy, labels, English wording). Statfeed
// Score engine untouched: only CONSUMES `leverage`/`diffAntes`/`esteveAtras` that the
// server already computes (statfeed-score.ts), never reimplements the situation/clock rule.
//
// The rule in one sentence: the situation names the goal, the clock weighs the goal —
// except in OT, which names it on its own. Corollary: only stamp it when it adds value.
//
// SINGLE SOURCE (career goal-moment ticket, 2026-09-26): moved here from
// web/src/hud/goalMoment.ts so the SERVER (career count, server/src/stats.ts) and the
// WEB (live HUD chip, GoalReplay.tsx) run the exact same function — never a second copy
// of the taxonomy. web/src/hud/goalMoment.ts is now a plain re-export; import from
// there on the web side (GoalReplay.tsx does) or from here on the server side.

export interface GoalMomentInput {
  /** goal difference BEFORE this goal, from the scorer's side (server). */
  diffAntes?: number;
  /** seconds remaining in regulation (gameTime from the feed's Goal item). */
  gameTime: number | null;
  /** the goal happened in overtime. */
  overtime?: boolean;
  /** the scorer's team was behind at some point BEFORE this goal (server). */
  esteveAtras?: boolean;
  /** engine leverage (situation × clock, capped at 3.0) — server. */
  leverage?: number;
}

export interface GoalMoment {
  /** i18n key for the label (web/src/i18n/<lang>/hud.ts). */
  chave: string;
  /** already-formatted "×1.5" — U+00D7 + 1 decimal, invariant across all 11 languages. */
  carimbo: string;
}

/** Below this threshold the ENTIRE line disappears — no label, no stamp. */
export const LEVERAGE_GATE = 1.25;

/**
 * Final taxonomy (6 branches, evaluated in order; the first
 * match wins). With no `leverage` (old payload/resume/freeplay) or below
 * the gate: `null` — never "—", never a filler "×1.0" (same discipline as
 * `matchTime: null`). With no branch matching: `null` too (line disappears).
 */
export function momentoDoGol(input: GoalMomentInput): GoalMoment | null {
  const { diffAntes, gameTime, overtime, esteveAtras, leverage } = input;
  if (leverage === undefined || leverage < LEVERAGE_GATE) return null;

  let chave: string | null = null;
  if (overtime) chave = 'evOvertimeGoal'; // branch 1: OT names itself
  else if (diffAntes === 0 && esteveAtras) chave = 'momentoVirada'; // branch 2
  else if (diffAntes === 0) chave = 'momentoBotouNaFrente'; // branch 3
  else if (diffAntes === -1) chave = 'momentoEmpatou'; // branch 4
  else if (gameTime === 0) chave = 'momentoNoEstouro'; // branch 5: ball live, clock at zero
  else if (gameTime !== null && gameTime <= 30 && diffAntes !== undefined && diffAntes >= -2) {
    chave = 'momentoClutch'; // branch 6: CLUTCH requires diff >= -2 (a dead game isn't clutch)
  }

  // ×N.N formatting inlined (fmtNota is `v.toFixed(1)`, a web/hud-only helper this
  // shared file has no business depending on).
  return chave === null ? null : { chave, carimbo: `×${leverage.toFixed(1)}` };
}

/**
 * Secondary clock badge on the `.gr-badges` strip: only when
 * the SITUATION named the line (branches 2-4 above — momentoVirada/BotouNaFrente/
 * Empatou), never in OT (there the clock is already the label) or when the line
 * disappears. Cuttable spec item — "the × already covers the clock" — no cost if cut.
 */
export function selosDoGol(chaveMomento: string | null, gameTime: number | null): string | null {
  const situacaoNomeouALinha =
    chaveMomento === 'momentoVirada' || chaveMomento === 'momentoBotouNaFrente' || chaveMomento === 'momentoEmpatou';
  if (!situacaoNomeouALinha) return null;
  if (gameTime === 0) return 'momentoNoEstouro';
  if (gameTime !== null && gameTime <= 30) return 'momentoClutch';
  return null;
}
