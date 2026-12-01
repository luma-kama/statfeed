// server/src/sfs-ledger.ts
// Per-player Statfeed Score ledger for the current match — the `sfs-ledger` message,
// ready for the `?view=score` dashboard (the live score HUD spec, §3). PURE module: the
// recorder reads `stat_events` + roster from the database and calls `ledgerOf`; here it's
// only the derivation, testable in isolation, no SQL and no Date.now(). Only CONSUMES the
// engine (accumulateRaw/alavancaGol/alavancaSave/liveNota) — engine untouched
// (statfeed-score.ts, statfeed-score-config.ts, sfs-live-steps.ts: empty git diff). In
// `stats.ts` the only change is `loadSfsEvents` returning `id`/`wall_clock` alongside the
// row: one extra column in a SELECT that already existed, zero new logic.
import { accumulateRaw, alavancaGol, alavancaSave, liveNota, type SfsRow } from './statfeed-score.js';
import { SHADOW_TYPES } from '../../shared/event-visibility.js';

// RL regulation time: clock counts DOWN from 300 to 0 (local copy, same rule as
// sfs-live-steps.ts/recorder.ts — YAGNI of a cross-import for one number).
const REGULATION_S = 300;

// A product decision (09/02, on the SFS weights, item j): a goal
// flavor and a "meta" event are NOT a PLAY — they're a rider on the Goal (the card's
// badge) or the match's epilogue. Without this cut a bicycle goal in overtime becomes 3
// ledger lines, two of them gray with "—" pushing a real play out of the window of 10,
// and the screen reads "your best play was worth nothing" (the opposite of what the
// badge exists to say).
//
// The source of truth is `EVENT_META` in web/src/hud/events.ts — the server does NOT
// import that module (it's web's), so this list is a deliberate COPY. The rule that
// generates it, item by item (a QA finding from 09/02: the rule written here used to say
// "`badge: true` + the two `tier: 'meta'`" and produced 10 of 11 — it left `MVP` out,
// even though the correct behavior is MVP OUT of the ledger):
//   1. `badge: true`   → goal flavor (8 types): rides on the Goal card;
//   2. `tier: 'meta'`  → match epilogue (`Win`, `LowFive`);
//   3. `MVP`, which in EVENT_META is `tier: 1, card: true` and doesn't fall into either —
//      it's included here because it's an epilogue all the same (the decision: MVP out
//      of the ledger).
// `sfs-ledger.test.ts` DERIVES the list from the events.ts source using this rule and
// fails if the two sides diverge: when touching EVENT_META, touch here too and let the
// test check it.
const NAO_VIRA_LINHA = new Set([
  // 1. badge: true (goal flavor — sticks to the Goal card, never opens its own line)
  'HatTrick', 'AerialGoal', 'LongGoal', 'BackwardsGoal', 'OvertimeGoal', 'TurtleGoal', 'PoolShot', 'BicycleGoal',
  // 2. tier: 'meta' + 3. MVP (match epilogue, not a player's play during the game)
  'MVP', 'Win', 'LowFive',
]);

/** A `stat_events` row with its identity: `id` (the row's stable key in the database
 *  — it's the React `key` over in `?view=score`) and the recorded `wall_clock`.
 *  `null` = an event with no wall_clock (a row from before that column existed, which
 *  should never exist in a match that's still open today — but the fallback below
 *  covers the case). Both come ready from `loadSfsEvents` (`SfsEventRow`): NOTHING here
 *  zips two SELECTs by index. */
export interface LedgerEvent extends SfsRow {
  id: number;
  wallClock: number | null;
  /** `false` = the variant-mode filter (SFS-2.2) pulled the line out of the RAW total. It
   *  still becomes a line on screen, with weight `—`: it happened, it didn't count. */
  contaNaNota: boolean;
}

/** A participant in the current match (match_players ⋈ players). */
export interface LedgerRosterEntry {
  id: number; // players.id — accumulateRaw's key
  primaryId: string;
  name: string;
  team: 0 | 1;
}

export interface LedgerLine {
  id: number; // stat_events.id — the line's stable identity (a React key)
  gameTime: number | null;
  overtime: boolean;
  type: string;
  peso: number | null; // engine leverage; null = a type the engine doesn't score
  nota: number;
}

export interface LedgerPlayer {
  primaryId: string;
  name: string;
  team: 0 | 1;
  nota: number; // current liveNota — the SAME as players[].rating in `live`
  linhas: LedgerLine[]; // most recent FIRST
}

export interface SfsLedger {
  type: 'sfs-ledger';
  matchId: number;
  players: LedgerPlayer[];
}

/** `peso` = the leverage the ENGINE applies to the event (raw data, never a label — the
 *  action's name is i18n'd on the front end). `posteriores` are the events that COUNT
 *  after this one (not the line's prefix): the Assist's inheritance needs to see the
 *  goal that's still coming.
 *
 *  `null` means exactly one thing on screen — "happened and didn't count", in
 *  `--text-muted` with a colorless icon (spec §8, acceptance §10.3). So `null` is only
 *  honest when the engine truly pays ZERO for that line, and that's what
 *  `sfs-ledger.test.ts` locks down with a cross-assertion against `impactoDe`: weight
 *  `null` ⇔ impact 0. It was the lack of that assertion that let this pass — the
 *  `default` here used to say "the engine doesn't score CenterBall/ClearBall/KickoffWon",
 *  true until SFS-2.2 started paying 6/12/3 and the screen started denying the very
 *  decision this wave exists to implement. */
function pesoOf(ev: LedgerEvent, posteriores: LedgerEvent[]): number | null {
  // out of the raw total due to variant mode: the line appears, the weight is `—`
  // — and here that's literally true, because the event never entered any
  // `accumulateRaw` for the match.
  if (!ev.contaNaNota) return null;
  switch (ev.type) {
    case 'Goal':
      return alavancaGol(ev);
    case 'Save':
    case 'EpicSave':
      return alavancaSave(ev);
    // SFS-2.2 (decided): center 6, clear 12, kickoff 3, FIXED leverage 1.0 — the
    // score/clock table is flat, like Shot/Demolish. The engine pays; the line has to
    // show that it paid.
    case 'Shot':
    case 'Demolish':
    case 'CenterBall':
    case 'ClearBall':
    case 'KickoffWon':
      return 1.0;
    case 'Assist': {
      // same inheritance as accumulateRaw (statfeed-score.ts): leverage from the team's
      // NEXT goal. If the goal hasn't arrived yet in the known prefix, 1.0 — the next
      // emission, triggered by the Goal, recomputes the whole list and fixes this line.
      const gol = posteriores.find((g) => g.type === 'Goal' && g.team === ev.team);
      return gol ? alavancaGol(gol) : 1.0;
    }
    default:
      return null; // the engine pays 0 (CrossbarHit, BicycleHit, Savior, Playmaker, FlipReset...)
  }
}

/**
 * Wall-clock minutes at the event's instant. `wall_clock` is the normal source; a
 * line without it (rebuild/before that column existed) projects from the GAME clock the
 * way sfs-live-steps.ts does (~l.83-104) — except there the denominator is the match's
 * FINAL duration (already ended); here the match is live, so the analog is progress UP
 * TO NOW: elapsedS/totalGameS × nowMinutes. A rare path (only exists if the match was
 * open across the migration that added this column) —
 * ponytail: linear approximation, not worth rebuilding the post-hoc pipeline for a case
 * that shouldn't happen in production today.
 *
 * Never NEGATIVE (a QA finding from 09/02): a `wall_clock` from before an outage against an
 * anchor from after it produced a negative minute, and `liveNota` damps with denominator
 * `liveK + minutes` — at −3 min that's ZERO and the score comes out `NaN` on screen. The
 * recorder already rebuilds the database anchor on resume; the clamp here is the seatbelt,
 * and it lives in the LEDGER on purpose: the engine doesn't get a new guard because of one
 * caller.
 */
function minutesAt(ev: LedgerEvent, matchStartedAtMs: number, nowMinutes: number, totalGameS: number): number {
  // (nowMinutes already comes clamped from the caller — only the wall_clock branch needs it here)
  if (ev.wallClock !== null) return Math.max(0, (ev.wallClock - matchStartedAtMs) / 60000);
  if (ev.gameTime === null || totalGameS <= 0) return nowMinutes;
  const elapsedS = ev.overtime ? REGULATION_S + ev.gameTime : REGULATION_S - ev.gameTime;
  return (Math.max(0, Math.min(elapsedS, totalGameS)) / totalGameS) * nowMinutes;
}

/**
 * Match WALL-CLOCK start, rebuilt from what the database keeps — for resume, where the
 * new process doesn't have the instant the match started (a QA finding from 09/02: using
 * `Date.now()` there throws every old line to a negative minute, flattening the ledger to
 * 6.5 and producing `NaN` when `liveNota`'s damping divides by `liveK + minutes`).
 *
 * The math is the projection `minutesAt` above already uses, in reverse: the first event
 * with a `wall_clock` says WHEN, and its GAME clock says how much of the match had already
 * passed at that instant. `matches.started_at` doesn't work: it's written by the
 * injectable `now()` clock, which in tests (and on boot from an old raw) isn't the same
 * scale as `wall_clock`.
 *
 * ponytail: the error is the DEAD time (goal replay, kickoff) between the start and the
 * first event, on the order of seconds — it doesn't move the displayed digit. A new
 * column on `matches` only if that ever moves.
 */
export function matchStartMs(events: LedgerEvent[]): number | null {
  const primeiro = events.find((e) => e.wallClock !== null);
  if (primeiro === undefined || primeiro.wallClock === null) return null;
  if (primeiro.gameTime === null) return primeiro.wallClock;
  const elapsedS = primeiro.overtime ? REGULATION_S + primeiro.gameTime : REGULATION_S - primeiro.gameTime;
  return primeiro.wallClock - Math.max(0, elapsedS) * 1000;
}

/**
 * Per-player ledger from ALL `stat_events` known for the match so far (recording order,
 * increasing id). Recomputes from scratch on every call — the recorder calls it on every
 * RECORDED stat_event, never on a `live` tick. Quadratic in the number of events (one
 * prefix per line), plus a cubic term in the worst case: an Assist whose team has no goal
 * after it scans the whole tail looking for one. Median of 15 runs, 6 players: a realistic
 * mix of types (the cost test's reference match: 8 types round-robin, 3 players per team)
 * takes ~0.3 ms at 80 events, ~3 ms at 300 and ~13 ms at 600; a bad case (every other event
 * an Assist, no goals at all, so each Assist scans the whole tail) ~0.6 ms, ~12 ms and ~85
 * ms. Not the worst possible: every Assist adds to the cubic term. A typical match has 80
 * events and the largest in the corpus 213, so this is cheap per call; the cost guard
 * lives in sfs-ledger.test.ts.
 */
export function ledgerOf(
  matchId: number,
  events: LedgerEvent[],
  roster: LedgerRosterEntry[],
  matchStartedAtMs: number,
  nowMs: number,
): SfsLedger {
  // no guard for "matchStartedAtMs > 0": the recorder only calls this with matchId set,
  // and the two are born together in beginMatch — a test with a time anchor at 0 is
  // legitimate (that was exactly the case the old guard confused with "match hasn't
  // started").
  // Clamp ≥ 0 for the same reason as minutesAt: an anchor after the clock = NaN.
  const nowMinutes = Math.max(0, (nowMs - matchStartedAtMs) / 60000);
  // OT observed in the known prefix — only feeds the projection fallback above.
  const otSeconds = events.reduce(
    (max, ev) => (ev.overtime && ev.gameTime !== null ? Math.max(max, ev.gameTime) : max),
    0,
  );
  const totalGameS = REGULATION_S + otSeconds;

  // SCREEN and SCORE are two projections of the SAME source.
  // `events` is everything that happened; `contam` is what the engine pays. The
  // variant-mode filter (SFS-2.2) splits the two in Breakout: the empirical center/clear
  // table was calibrated in soccar, so they drop out of the RAW total — but the play
  // happened, and erasing it from the screen would be the ledger lying by omission. It
  // appears with weight `—`: it happened, it didn't count.
  const contam = events.filter((ev) => ev.contaNaNota);
  // 670 of the corpus's 671 matches have no variant mode — there `contam` IS `events`, and
  // a `.filter()` per line would be a needless copy on the hot path (the same care as the
  // goal tail below). With a filter, you pay for the filter; without one, you pay nothing.
  const temFiltrado = contam.length !== events.length;
  const queContam = (lista: LedgerEvent[]) => (temFiltrado ? lista.filter((ev) => ev.contaNaNota) : lista);

  // visible lines: ALL types are included (a product decision), respecting SHADOW_TYPES —
  // empty today, guard ready for the next type born shadowed (same funnel as
  // recordStatEvent) — and NAO_VIRA_LINHA (the decision: goal flavor/meta). Neither of
  // the two removes the event from the raw total (the raw below uses the whole `contam`),
  // only from the screen — and since goal flavor/meta already pay 0 in impactoDe, this cut
  // doesn't change anyone's score.
  const visible = events
    .map((ev, i) => ({ ev, i }))
    .filter(({ ev }) => !SHADOW_TYPES.has(ev.type) && !NAO_VIRA_LINHA.has(ev.type));

  // raw SO FAR (most recent event included) — same read as matchRawImpact/emitLive: the
  // top-level `nota` is byte-for-byte the same math as players[].rating in `live`.
  const totalRaw = accumulateRaw(contam);

  // Found in the 09/02 QA: the line's score used to be `accumulateRaw` of a pure PREFIX,
  // and in it the Assist's inheritance (which looks for the goal in
  // `events.slice(i + 1)`) never finds anything — the prefix ends at the Assist itself.
  // Result: a ×1.4 weight shown next to a score computed with ×1.0, a permanent
  // divergence (Δ 0.20 in the repro), against spec §5.4, which requires weight AND
  // score fixed on the SAME line.
  // Goals that haven't happened yet enter the prefix NEUTRALIZED — with no `playerId` and
  // no `lastTouch*`, the engine's `add()` ignores both and so does the own-goal
  // heuristic (it only looks backward). They only exist so the inheritance can see the
  // assisted goal, using the SAME search as the engine: no weight constant is
  // reimplemented here.
  // With no Assist in the match there's no inheritance to see: the tail would be pure
  // cost (the prefix is already O(n) per line), and that's exactly the detector's bench
  // case — 2,000 ticks of nothing but Shot.
  const golsFuturos = contam.some((e) => e.type === 'Assist')
    ? events
        .map((ev, i) => ({ i, ev: { ...ev, playerId: null, lastTouchTeam: null, lastTouchId: null } }))
        .filter(({ ev }) => ev.type === 'Goal' && ev.contaNaNota)
    : [];
  // one prefix per visible LINE, not per line × player: the math doesn't depend on who's
  // reading (cuts the cost by roster size — 6× in a 3v3). The prefix is that of
  // the lines that COUNT: a line outside the raw total doesn't change anyone's score, not
  // even its own.
  const prefixRaws = visible.map(({ i }) =>
    accumulateRaw([
      ...queContam(events.slice(0, i + 1)),
      ...golsFuturos.filter((g) => g.i > i).map((g) => g.ev),
    ]),
  );

  const players: LedgerPlayer[] = roster.map((r) => {
    const linhas: LedgerLine[] = visible
      .map((v, k) => ({ ...v, k }))
      .filter(({ ev }) => ev.playerId === r.id)
      .map(({ ev, i, k }) => {
        const minutes = minutesAt(ev, matchStartedAtMs, nowMinutes, totalGameS);
        return {
          id: ev.id,
          gameTime: ev.gameTime,
          overtime: ev.overtime,
          type: ev.type,
          peso: pesoOf(ev, queContam(events.slice(i + 1))),
          nota: liveNota(prefixRaws[k].get(r.id) ?? 0, minutes),
        };
      })
      .reverse(); // most recent FIRST
    return {
      primaryId: r.primaryId,
      name: r.name,
      team: r.team,
      nota: liveNota(totalRaw.get(r.id) ?? 0, nowMinutes),
      linhas,
    };
  });

  return { type: 'sfs-ledger', matchId, players };
}
