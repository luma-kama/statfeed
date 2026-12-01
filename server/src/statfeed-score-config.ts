// server/src/statfeed-score-config.ts
// Statfeed Score calibration constants — the values behind the scoring formula.
// Adjusting values does NOT require a migration — the score derives from stat_events on every read.

// SFS-2.0 (08/18/2026): the denominator becomes GAME CLOCK
// (game_seconds; wall-clock time was anticorrelated with the numerator — replay
// dead time only exists because a goal happened) and a punished own goal switches
// to FIXED leverage 1.0.
// Regression gauge against the real base (1075 samples × 271 matches, dbcopy 08/18):
// Spearman 0.9450, |Δscore| p95 0.80 → MAJOR (approved in full). History stays
// FROZEN under SFS-1.0-beta (match_players.sfs_nota) — zero
// retcon; the recompute is an explicit action (backfill:sfs-nota --recompute), never
// a side effect of a read.
//
// SFS-2.1 (08/23/2026, m516 analysis): two event-ORDER fixes, gauge untouched.
// (1) Assist inherits leverage from the team's NEXT goal (the feed records the
//     Assist before the Goal — 815/815 in the corpus; the old inheritance looked
//     backward and always fell into the 1.0 fallback, every assist in history was
//     worth bare base).
// (2) Goal records the score at ROUND START as t0/t1 (169/1771 goals in the corpus
//     had the UpdateState score already including the goal itself — a capture race
//     — and paid the wrong situation leverage). Future capture + rebuild; history
//     stays frozen under the version that computed it.
// Anchors recalibrated together (decided 08/23: "it was a bug, not the
// method") and history RECOMPUTED under SFS-2.1 — a deliberate exception to
// zero-retcon: a wrong score from a bug isn't history, it's an error; explicit
// recompute via backfill:sfs-nota --recompute.
//
// SFS-2.2 (09/02/2026): opens the weight for CenterBall/ClearBall/KickoffWon (decided
// from the measured weight menu — sections 2/3). Weights: center 6, clear 12
// (2:1, the game's cap — spec §1.3: the expectation only measures clear's OFFENSIVE
// value, 2.4; the defensive side — the goal that didn't happen — is an editorial
// price, same as Save), kickoff 3 (the first touch: ΔP 2.5pp of a goal within
// 10s, 95% CI [1.0, 4.1]). FIXED leverage 1.0 on all three (like Shot/Demolish —
// the score/clock table is flat, menu §1.2: context leverage would only buy
// ×1.22 of scale, without reordering anything).
// Regression gauge against the real base (395 matches, 1,580 player×match samples,
// dbcopy 09/02): Spearman 0.9925, |Δscore| p95 0.30, mass 13.2% under the 2.1
// denominator → 11.5% under 2.2 post-recompute (≤15%, `sfs-regua.ts`
// gate) → MINOR (none of the model's foundational decisions change). History RECOMPUTED
// and ANNOUNCED (a condition of that decision) — `backfill-sfs-version.ts
// --recompute` + `backfill:sfs-nota --recompute`, in that order.
// Mode filter (a BLOCKING condition for this rollout): matches with a variant-mode marker
// (`MARCADORES_MODO_VARIANTE` in stats.ts — today only Breakout, found in match
// 395: 110 ClearBall + 37 CenterBall in 5 min, p99 of the normal base is 8) have
// CenterBall/ClearBall excluded from the raw total in `loadSfsEvents` — the
// detector's empirical table (score-delta.ts) was calibrated on normal matches,
// it doesn't hold in variant mode.
export const SFS_VERSION = 'SFS-2.2';

export const SFS = {
  base: {
    goal: 120,
    assist: 80,
    save: 70,
    epicSave: 87.5, // 70 × 1.25 — EpicSave REPLACES Save in the feed (they don't add up)
    shot: 25,
    demo: 15,
    ownGoal: -120, // SFS-2.0: deducted with FIXED leverage 1.0 (not the mirror)
    // SFS-2.2: no leverage (impactoDe returns the bare base, like Shot/Demolish).
    centerBall: 6,
    clearBall: 12,
    kickoffWon: 3,
  },
  // multiplier by score situation (difference BEFORE the goal, from the scorer's side)
  situacao: {
    garbage: 0.6, // extends to >= +3
    amplia2: 0.9, // extends to +2
    desempata: 1.4, // was a tie
    empata: 1.3, // was -1
    reduz1: 1.0, // from -2 to -1
    reduzFundo: 0.8, // reduces but stays <= -2
  },
  // multiplier by clock (seconds REMAINING in regulation time)
  relogio: [
    { acima: 120, mult: 1.0 },
    { acima: 60, mult: 1.1 },
    { acima: 20, mult: 1.25 },
    { acima: 10, mult: 1.5 },
    { acima: 0, mult: 1.75 },
  ],
  relogioZerado: 2.0, // TimeSeconds === 0 with a live ball
  overtime: 2.2,
  capAlavanca: 3.0,
  // shot deviation: a goal whose last touch was the conceding team does NOT punish
  // the defender if the attacking team had a Shot within N seconds of game time from the goal
  ogJanelaShotSeg: 8,
  // percentile anchors → score: [raw_impact/min, score]; linear interpolation, clamp [0,10].
  // CALIBRATED under SFS-2.2 (canonical sfs:calibrate — accumulateRaw with center/
  // clear/kickoff, 1,580 samples / 395 matches, dbcopy 09/02/2026), option 2 from
  // the weight menu (center 6 / clear 12 / kickoff 3). Recalibration and weight
  // in the SAME commit — applying the weight without re-anchoring inflates the
  // population by +0.29 average score (menu finding §3, "the mistake not to make").
  // CAVEAT: the 9.5 anchor (p99) remains the least determined (~28-point-wide CI).
  // The top of the scale (9.5-10) only becomes precise with n ≳ 1500 — 1,580 samples,
  // we're getting there.
  // Regenerate after accumulating more matches: `npm run sfs:calibrate -w server` (prints the CI).
  anchors: [
    [0, 3.0],
    [26, 4.5],
    [63.9, 5.5],
    [110.4, 6.5],
    [164.4, 7.5],
    [220, 8.5],
    [269.7, 9.5],
    [892.3, 10],
  ] as [number, number][],
  liveK: 3, // live score damping: (6.5*k + score*min)/(k+min)
  ancora: 6.5,
};
