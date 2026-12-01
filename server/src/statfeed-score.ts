// server/src/statfeed-score.ts
// Pure engine for the Statfeed Score, the per-match player rating. Score 0-10 per player per match:
// raw_impact = Σ base_value × leverage(situation × clock), per minute,
// mapped onto percentile anchors. Neutral to result and to style.
import { SFS } from './statfeed-score-config.js';

export interface SfsCtx {
  team: 0 | 1 | null;
  gameTime: number | null; // TimeSeconds at the moment (regular time: remaining)
  overtime: boolean;
  t0: number; // score BEFORE the event
  t1: number;
}

export interface SfsRow extends SfsCtx {
  type: string; // 'Goal' | 'Assist' | 'Save' | 'EpicSave' | 'Shot' | 'Demolish' | ...
  playerId: number | null;
  lastTouchTeam: number | null; // Goal only
  lastTouchId: number | null; // Goal only
}

function situacaoMult(diffAntes: number): number {
  const depois = diffAntes + 1;
  if (depois >= 3) return SFS.situacao.garbage;
  if (depois === 2) return SFS.situacao.amplia2;
  if (diffAntes === 0) return SFS.situacao.desempata;
  if (diffAntes === -1) return SFS.situacao.empata;
  if (diffAntes === -2) return SFS.situacao.reduz1;
  return SFS.situacao.reduzFundo;
}

function relogioMult(gameTime: number | null, overtime: boolean): number {
  if (overtime) return SFS.overtime;
  if (gameTime === null) return 1.0;
  if (gameTime === 0) return SFS.relogioZerado;
  for (const { acima, mult } of SFS.relogio) if (gameTime > acima) return mult;
  return SFS.relogio[SFS.relogio.length - 1].mult;
}

/** Leverage of a goal by team `ctx.team` with score `t0/t1` BEFORE the goal. */
export function alavancaGol(ctx: SfsCtx): number {
  const diff = ctx.team === 0 ? ctx.t0 - ctx.t1 : ctx.t1 - ctx.t0;
  return Math.min(SFS.capAlavanca, situacaoMult(diff) * relogioMult(ctx.gameTime, ctx.overtime));
}

/** Leverage of a save: mirror of the OPPONENT's goal that it prevented. */
export function alavancaSave(ctx: SfsCtx): number {
  const adversario = ctx.team === 0 ? 1 : 0;
  return alavancaGol({ ...ctx, team: adversario as 0 | 1 });
}

/**
 * Maps raw_impact/min → score through the anchors (linear interpolation + clamp).
 * `anchors` is only passed by the calibration tool, which compares candidate
 * scales against the current one without touching the global config.
 */
export function notaOf(rawPerMin: number, anchors: [number, number][] = SFS.anchors): number {
  const a = anchors;
  // impact <= 1st anchor (includes the negative from an own goal): extrapolate along the 1st
  // segment with a floor of 0 — an own goal MUST land below someone who scored nothing
  // (raw 0 → 3.0); a hard floor at 3.0 would tie the two.
  if (rawPerMin <= a[0][0]) {
    const [x0, y0] = a[0];
    const [x1, y1] = a[1];
    const nota = y0 + ((rawPerMin - x0) / (x1 - x0)) * (y1 - y0);
    return Math.max(0, Math.round(nota * 10) / 10);
  }
  for (let i = 1; i < a.length; i++) {
    if (rawPerMin <= a[i][0]) {
      const [x0, y0] = a[i - 1];
      const [x1, y1] = a[i];
      const t = (rawPerMin - x0) / (x1 - x0);
      return Math.round((y0 + t * (y1 - y0)) * 10) / 10;
    }
  }
  return a[a.length - 1][1];
}

/** Live score with Bayesian damping starting from the 6.5 anchor. */
export function liveNota(rawTotal: number, minutes: number): number {
  const nota = minutes > 0 ? notaOf(rawTotal / minutes) : SFS.ancora;
  const damped = (SFS.ancora * SFS.liveK + nota * minutes) / (SFS.liveK + minutes);
  return Math.round(damped * 10) / 10;
}

/** Raw impact of ONE event already with leverage applied (no assist / own-goal inheritance). */
export function impactoDe(ev: SfsRow): number {
  switch (ev.type) {
    case 'Goal': return SFS.base.goal * alavancaGol(ev);
    case 'Save': return SFS.base.save * alavancaSave(ev);
    case 'EpicSave': return SFS.base.epicSave * alavancaSave(ev);
    case 'Shot': return SFS.base.shot;
    case 'Demolish': return SFS.base.demo;
    // SFS-2.2: no leverage, like Shot/Demolish (menu §1.2 — the score/clock table is
    // flat; context leverage would only buy scale, not order).
    case 'CenterBall': return SFS.base.centerBall;
    case 'ClearBall': return SFS.base.clearBall;
    case 'KickoffWon': return SFS.base.kickoffWon;
    default: return 0; // Assist handled in the pass with inheritance; style/Savior out of v1
  }
}

/**
 * Raw impact accumulated per player from the match's event list (recording order,
 * a valid prefix at any point — used both by the podium with the full list and by
 * the live path with the prefix seen so far). Implements leverage inheritance for
 * the Assist and the own-goal heuristic (spec §7.3): the conceding team's last touch
 * is only punished without an attacking Shot within <= ogJanelaShotSeg seconds of
 * game time from the goal. THE ONLY accumulation function — podium and live both
 * call this one, never reimplement the per-event weight.
 */
export function accumulateRaw(events: SfsRow[]): Map<number, number> {
  const raw = new Map<number, number>();
  const add = (id: number | null, v: number) => {
    if (id !== null) raw.set(id, (raw.get(id) ?? 0) + v);
  };

  events.forEach((ev, i) => {
    if (ev.type === 'Goal') {
      add(ev.playerId, SFS.base.goal * alavancaGol(ev));
      // own-goal heuristic
      if (ev.lastTouchTeam !== null && ev.team !== null && ev.lastTouchTeam !== ev.team) {
        const houveShot = events.some(
          (s, j) =>
            j < i &&
            s.type === 'Shot' &&
            s.team === ev.team &&
            s.gameTime !== null &&
            ev.gameTime !== null &&
            Math.abs(s.gameTime - ev.gameTime) <= SFS.ogJanelaShotSeg,
        );
        // v1.1: FIXED leverage 1.0 — the mirror assumed the defender's decision was
        // symmetric to the attacker's, and the 8s window itself admits we can't tell
        // error from bad luck; punishing the last man under pressure with full leverage
        // is mathematical symmetry without emotional fairness.
        if (!houveShot) add(ev.lastTouchId, SFS.base.ownGoal);
      }
    } else if (ev.type === 'Assist') {
      // SFS-2.1: the feed records the Assist BEFORE the Goal of the play (23/08 audit: 815
      // assists before, 0 after) — inheriting from the PREVIOUS goal fell into the 1.0
      // fallback 100% of the time and every assist was worth bare base. Inherits from the
      // NEXT goal by the same team (the assisted goal); in a live prefix where the goal
      // hasn't arrived yet → 1.0, and the next pass (live recomputes the whole prefix)
      // corrects itself.
      // ponytail: O(n²) linear search — n≈40 events/match, not worth an index.
      const gol = events.slice(i + 1).find((g) => g.type === 'Goal' && g.team === ev.team);
      add(ev.playerId, SFS.base.assist * (gol ? alavancaGol(gol) : 1.0));
    } else {
      add(ev.playerId, impactoDe(ev));
    }
  });

  return raw;
}

/**
 * Score per player from the COMPLETE list of match events + minutes per player.
 * Maps the raw impact (`accumulateRaw`) through the anchors, no damping (podium/final).
 */
export function scoreMatchEvents(
  events: SfsRow[],
  minutesByPlayer: Map<number, number>,
): Map<number, number> {
  const raw = accumulateRaw(events);
  const notas = new Map<number, number>();
  for (const [id, minutes] of minutesByPlayer) {
    const rawPerMin = minutes > 0 ? (raw.get(id) ?? 0) / minutes : 0;
    notas.set(id, notaOf(rawPerMin));
  }
  return notas;
}
