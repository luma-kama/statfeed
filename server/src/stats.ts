import type { Db } from './db.js';
import { countsAsMatch } from './derived.js';
import { OWNER_MATCH_CTE, ownerInMatch, ownerResult, ownerTouchFilter, titularByMatch } from './owner.js';
import { accumulateRaw, alavancaGol, scoreMatchEvents, type SfsRow } from './statfeed-score.js';
import { SFS, SFS_VERSION } from './statfeed-score-config.js';
// QUAL-008: HTTP payload DTOs live in shared/dto.ts, imported here and by
// web/src/portal/api.ts — one definition per contract, no more manual copies. Direct
// relative import with a .js extension: NodeNext (here) requires it; "bundler" (web) accepts the
// same way of writing it, so no tsconfig needs to change.
import type {
  MyMatch, PeriodStats, MatchListRow, RatingPoint, RecentMatch, PersonalBest,
  StyleBadge, MatchPlayerRow, TimelineEvent, MatchDetail, CatalogEntry, CareerGoalMoments, BrokenRecord,
} from '../../shared/dto.js';
// Ticket A2: a shadow type doesn't show up in the payload's `timeline` — the only
// filter in this function (matchDetail); loadSfsEvents above still reads ALL
// stat_events (the rating needs the credit even without a surface).
import { SHADOW_TYPES } from '../../shared/event-visibility.js';
// Single source of the moment taxonomy (career goal-moment ticket) — the HUD's live
// chip (web/src/hud/GoalReplay.tsx) runs this SAME function.
import { momentoDoGol } from '../../shared/goal-moment.js';

export type { MyMatch, PeriodStats, MatchListRow, RatingPoint, RecentMatch, PersonalBest, StyleBadge, MatchPlayerRow, TimelineEvent, MatchDetail, CatalogEntry, CareerGoalMoments, BrokenRecord };

export interface Range {
  from?: string; // ISO date (inclusive)
  to?: string; // ISO date (exclusive)
}

/**
 * The listing's base: `MyMatch` with `outcome` widened to include `'abandoned'`
 * (see the `MatchListRow` comment in `shared/dto.ts`). Only the listing uses it; every
 * aggregate still speaks `MyMatch`, which is binary.
 */
type ListBase = Omit<MyMatch, 'outcome'> & { outcome: MatchListRow['outcome'] };

interface Row {
  id: number; match_guid: string; started_at: string; ended_at: string; map: string | null;
  team: number; team0_score: number; team1_score: number;
  goals: number; assists: number; saves: number; shots: number; demos: number; score: number;
  sfs_nota: number | null; game_seconds: number | null;
  /** myMatches only: the match's titular (the Owner's profile in it) */
  titularId: number;
}

/**
 * SFS-2.2, blocking condition: the empirical CenterBall/ClearBall table
 * (score-delta.ts) was calibrated on normal matches — match 395 (an internal finding)
 * is the only one in the corpus with
 * `BreakoutDamage` (Breakout mode, not soccar: `matches.map = 'ShatterShot_P'`,
 * `matches.playlist` is always NULL in this capture — not a usable signal) and produces 110
 * ClearBall + 37 CenterBall in 5 min against a normal-base p99 of 8. `BreakoutDamage`
 * is already recorded today (StatfeedEvent passes any EventName through `interpret()`), so the
 * cleanest signal available WITHOUT a new capture is its presence in the match's own
 * `stat_events`. ponytail: only covers the variant mode already seen (Breakout); a brand-new
 * variant mode with no known marker isn't caught — add it to the list when one shows up.
 */
export const MARCADORES_MODO_VARIANTE: ReadonlySet<string> = new Set(['BreakoutDamage', 'BreakoutDamageLarge']);

/**
 * `SfsRow` with the IDENTITY of the row that produced it: `id` (`stat_events.id`) and the
 * event's own `wall_clock`. No engine computation looks at either — they just pass
 * through. They exist because whoever needs to match event to event (the `sfs-ledger`) can't
 * zip by index against a second SELECT: the variant-mode `.filter()` below
 * removes rows, the two arrays end up with different lengths, and each event inherits
 * the `wall_clock` of an earlier one — smaller minutes, an inflated rating, silently (an
 * internal QA finding from a Sept 2 live-score review, item A-B2).
 */
export interface SfsEventRow extends SfsRow {
  id: number;
  wallClock: number | null;
  /**
   * `false` = the variant-mode filter took this row out of the RAW total (only CenterBall/ClearBall
   * in a match with a variant-mode marker). The event HAPPENED — it drops out of the rating, not
   * out of history. Whoever computes the rating uses `events` (already without them) and never
   * reads this field; whoever displays the match uses `todos` and reads it to say "it happened,
   * it didn't count" (an internal QA finding). In `events` it's
   * always `true`, by construction.
   */
  contaNaNota: boolean;
}

/**
 * A match's Statfeed Score events, ready for `accumulateRaw`/`scoreMatchEvents`, plus
 * each participant's team. The single read of `stat_events` for rating purposes — the podium
 * (final rating) and live (partial rating, same event prefix) both load through here, instead of
 * reimplementing the metadata parsing in two places. Being the single choke point (D4), the
 * variant-mode filter below covers both layers — live (matchRawImpact) and rebuild/backfill
 * (matchRatings/freezeMatchNotas) — without duplicating the check in recorder.ts/events-rebuild.ts.
 *
 * Returns BOTH projections of the same read (QA finding): `events` is what the RATING sees (the
 * mode filter already applied — the 5 rating consumers keep reading only this), `todos`
 * is what HAPPENED in the match, with `contaNaNota` marking what got left out of the raw total.
 * One query, one parse; `events` is literally `todos.filter(contaNaNota)`, so the
 * two can never disagree about which row goes in.
 */
export function loadSfsEvents(
  db: Db,
  matchId: number,
): { teamOf: Map<number, number>; events: SfsEventRow[]; todos: SfsEventRow[] } {
  const teamOf = new Map<number, number>();
  for (const t of db.prepare('SELECT player_id, team FROM match_players WHERE match_id = ?').all(matchId) as { player_id: number; team: number }[]) {
    teamOf.set(t.player_id, t.team);
  }
  const rows = db
    .prepare('SELECT id, player_id, type, game_time, metadata, wall_clock FROM stat_events WHERE match_id = ? ORDER BY id')
    .all(matchId) as { id: number; player_id: number | null; type: string; game_time: number | null; metadata: string; wall_clock: number | null }[];
  const modoVariante = rows.some((r) => MARCADORES_MODO_VARIANTE.has(r.type));
  const todos: SfsEventRow[] = rows.map((r) => {
    let meta: { t0?: number; t1?: number; ot?: boolean; lastTouchTeam?: number | null; lastTouchId?: number | null } = {};
    try { meta = JSON.parse(r.metadata || '{}'); } catch { /* metadata nula/antiga/corrompida */ }
    return {
      id: r.id, wallClock: r.wall_clock,
      // SFS-2.2: CenterBall/ClearBall don't count toward the rating in variant mode — they're left
      // out of the raw total (accumulateRaw) and the receipt (sfsReceipt), which read `events` from here.
      contaNaNota: !(modoVariante && (r.type === 'CenterBall' || r.type === 'ClearBall')),
      type: r.type, playerId: r.player_id,
      team: (r.player_id !== null ? teamOf.get(r.player_id) ?? null : null) as 0 | 1 | null,
      gameTime: r.game_time, overtime: meta.ot ?? false,
      t0: meta.t0 ?? 0, t1: meta.t1 ?? 0,
      lastTouchTeam: meta.lastTouchTeam ?? null, lastTouchId: meta.lastTouchId ?? null,
    };
  });
  return { teamOf, events: modoVariante ? todos.filter((e) => e.contaNaNota) : todos, todos };
}

/**
 * Statfeed Score ratings for ALL players in a match, derived from stat_events
 * (the same context leverage as the portal). `minutes` = match duration. Core piece
 * reused by the portal, by the session rating, and by the podium (everyone's rating at the end).
 */
export function matchRatings(db: Db, matchId: number, minutes: number): Map<number, number> {
  const { teamOf, events } = loadSfsEvents(db, matchId);
  return scoreMatchEvents(events, new Map([...teamOf.keys()].map((id) => [id, minutes])));
}

/**
 * Rating v1.1 denominator: GAME-CLOCK minutes when recorded
 * (`matches.game_seconds`), wall-clock otherwise. The replay/kickoff dead time only
 * exists BECAUSE a goal happened — dividing by it would punish whoever scores (a denominator
 * anti-correlated with the numerator, finding S2). Duration display still follows wall clock;
 * only the rating's divisor changes.
 */
export function notaMinutes(gameSeconds: number | null, startedAt: string, endedAt: string): number {
  if (gameSeconds !== null && gameSeconds > 0) return gameSeconds / 60;
  return (Date.parse(endedAt) - Date.parse(startedAt)) / 60000;
}

/**
 * The DISPLAYED rating of a match: the one frozen in `match_players.sfs_nota`
 * when it exists; the current derivation is only a fallback (open match / history not yet
 * frozen). This is what keeps a recalibration from silently rewriting an old rating — recomputing
 * history is an explicit action (running the backfill again), never the default.
 */
export function matchNotas(db: Db, matchId: number, minutes: number): Map<number, number> {
  const frozen = new Map(
    (db.prepare('SELECT player_id, sfs_nota FROM match_players WHERE match_id = ? AND sfs_nota IS NOT NULL')
      .all(matchId) as { player_id: number; sfs_nota: number }[]).map((r) => [r.player_id, r.sfs_nota]),
  );
  if (frozen.size > 0) return frozen;
  return matchRatings(db, matchId, minutes);
}

/**
 * Freezes the rating for ALL players in the match (normal end and forfeit — both count
 * toward W/L; abandoned is excluded, it never enters the rating). Re-freezes if called again: this
 * is the EXPLICIT recompute path ("under the current version"), used by the backfill.
 */
export function freezeMatchNotas(db: Db, matchId: number, minutes: number): void {
  const notas = matchRatings(db, matchId, minutes);
  const up = db.prepare('UPDATE match_players SET sfs_nota = ? WHERE match_id = ? AND player_id = ?');
  for (const [pid, nota] of notas) up.run(nota, matchId, pid);
}

/**
 * A rating's percentile in the LOCAL base of frozen ratings: returns the 5pp BAND
 * ("better than ~55%") + the population's n, never
 * a plain integer pretending a precision the confidence interval can't support. Declared local
 * base: every frozen rating of every player on this installation — the frontend states this.
 */
export function sfsPercentil(db: Db, nota: number): { band: number; n: number } | undefined {
  const r = db
    .prepare('SELECT COUNT(*) AS n, SUM(CASE WHEN sfs_nota < ? THEN 1 ELSE 0 END) AS abaixo FROM match_players WHERE sfs_nota IS NOT NULL')
    .get(nota) as { n: number; abaixo: number | null };
  if (!r.n) return undefined;
  const band = Math.min(95, Math.max(0, Math.round(((100 * (r.abaixo ?? 0)) / r.n) / 5) * 5));
  return { band, n: r.n };
}

/**
 * The rating receipt: the package that lets a THIRD PARTY redo the
 * math without access to the engine — the events that went in, each one's context, the
 * denominator used, the CURRENT version's parameters, and the frozen ratings. Structural honesty:
 * `parametrosCorrespondemANota` flags when the match was frozen under a different version —
 * in that case, redoing the math with the printed parameters reproduces the current derivation, not
 * the frozen one (which is historical by decision).
 */
export function sfsReceipt(db: Db, id: number): Record<string, unknown> | null {
  const m = db
    .prepare(
      `SELECT id, match_guid, started_at, ended_at, team0_score, team1_score,
              sfs_version, game_seconds, ended_reason FROM matches WHERE id = ?`,
    )
    .get(id) as
    | { id: number; match_guid: string | null; started_at: string; ended_at: string | null;
        team0_score: number; team1_score: number; sfs_version: string | null;
        game_seconds: number | null; ended_reason: string | null }
    | undefined;
  if (!m || !m.ended_at) return null;
  const players = db
    .prepare(
      `SELECT p.id, p.name, mp.team, mp.sfs_nota FROM match_players mp
       JOIN players p ON p.id = mp.player_id WHERE mp.match_id = ? ORDER BY mp.team, p.name`,
    )
    .all(id) as { id: number; name: string; team: number; sfs_nota: number | null }[];
  const { events } = loadSfsEvents(db, id);
  const minutos = notaMinutes(m.game_seconds, m.started_at, m.ended_at);
  const raw = accumulateRaw(events);
  const nameOf = new Map(players.map((p) => [p.id, p.name]));
  return {
    formato: 'sfs-receipt/1',
    partida: {
      id: m.id, guid: m.match_guid, inicio: m.started_at, fim: m.ended_at,
      placar: [m.team0_score, m.team1_score], encerramento: m.ended_reason,
    },
    notaVersao: m.sfs_version,
    parametrosVersao: SFS_VERSION,
    parametrosCorrespondemANota: m.sfs_version === SFS_VERSION,
    denominador: {
      minutos: Math.round(minutos * 100) / 100,
      fonte: m.game_seconds !== null && m.game_seconds > 0 ? 'relogio_de_jogo' : 'relogio_de_parede',
    },
    parametros: {
      base: SFS.base, situacao: SFS.situacao, relogio: SFS.relogio,
      relogioZerado: SFS.relogioZerado, overtime: SFS.overtime, capAlavanca: SFS.capAlavanca,
      ogJanelaShotSeg: SFS.ogJanelaShotSeg, anchors: SFS.anchors,
    },
    eventos: events.map((ev) => ({
      tipo: ev.type,
      jogador: ev.playerId !== null ? nameOf.get(ev.playerId) ?? null : null,
      time: ev.team, relogioJogo: ev.gameTime, overtime: ev.overtime,
      placarAntes: [ev.t0, ev.t1],
      ultimoToque: ev.lastTouchId !== null ? nameOf.get(ev.lastTouchId) ?? null : null,
    })),
    impactoBruto: players.map((p) => ({ jogador: p.name, time: p.team, raw: Math.round((raw.get(p.id) ?? 0) * 100) / 100 })),
    notas: players.map((p) => ({ jogador: p.name, time: p.team, nota: p.sfs_nota })),
  };
}

/**
 * Raw impact accumulated per player (without mapping through the anchors or damping) from the
 * PREFIX of events already recorded — used by the live path (`recorder.ts`), which sums over
 * `liveNota` to damp against the anchor. Same pass as `matchRatings`; the difference between the
 * live rating and the podium rating at the end of the match is only the damping (`liveK`), never
 * the event weight — both read from here.
 */
export function matchRawImpact(db: Db, matchId: number): Map<number, number> {
  const { events } = loadSfsEvents(db, matchId);
  return accumulateRaw(events);
}

/** My real matches, normalized. Base for every aggregate. */
export function myMatches(db: Db, range: Range = {}): MyMatch[] {
  const rows = db
    .prepare(
      `WITH ${OWNER_MATCH_CTE}
       SELECT m.id, m.match_guid, m.started_at, m.ended_at, m.map, m.game_seconds,
              mp.team, m.team0_score, m.team1_score,
              mp.goals, mp.assists, mp.saves, mp.shots, mp.demos, mp.score, mp.sfs_nota,
              mp.player_id AS titularId
       FROM matches m
       JOIN owner_match om ON om.match_id = m.id
       JOIN match_players mp ON mp.match_id = m.id AND mp.player_id = om.player_id
       WHERE m.match_guid IS NOT NULL
         AND m.ended_at IS NOT NULL
         AND m.team0_score != m.team1_score
         AND (? IS NULL OR m.started_at >= ?)
         AND (? IS NULL OR m.started_at < ?)
       ORDER BY m.started_at`,
    )
    .all(range.from ?? null, range.from ?? null, range.to ?? null, range.to ?? null) as Row[];

  // rating is now the Statfeed Score: the "this is me" rating derived from the
  // match's stat_events (matchRatings does the full pass over everyone).
  // (of the match's TITULAR — the Owner's profile in that match)
  const ratingOf = (matchId: number, titularId: number, minutes: number): number =>
    matchRatings(db, matchId, minutes).get(titularId) ?? 0;

  const out: MyMatch[] = [];
  for (const r of rows) {
    const minutes = (new Date(r.ended_at).getTime() - new Date(r.started_at).getTime()) / 60000;
    // the WHERE above is an index pre-filter; the rule for "a real match" is a single one
    // (derived.countsAsMatch), the same one the recorder uses to separate forfeit from fragment
    if (!countsAsMatch({ guid: r.match_guid, startedAt: r.started_at, endedAt: r.ended_at, t0: r.team0_score, t1: r.team1_score })) continue;
    const myScore = r.team === 0 ? r.team0_score : r.team1_score;
    const theirScore = r.team === 0 ? r.team1_score : r.team0_score;
    const outcome: 'win' | 'loss' = myScore > theirScore ? 'win' : 'loss';
    out.push({
      id: r.id, guid: r.match_guid, startedAt: r.started_at, endedAt: r.ended_at, map: r.map,
      team: r.team, myScore, theirScore, outcome, minutes: Math.round(minutes * 10) / 10,
      goals: r.goals, assists: r.assists, saves: r.saves, shots: r.shots, demos: r.demos, score: r.score,
      // the frozen one when it exists; current derivation only as a fallback
      rating: r.sfs_nota ?? ratingOf(r.id, r.titularId, notaMinutes(r.game_seconds, r.started_at, r.ended_at)),
    });
  }
  return out;
}

/**
 * My ABANDONED matches — what a power outage left half-finished and
 * `boot-recover` closed out.
 *
 * A complement to `myMatches`, never a substitute: the two sets are **disjoint by
 * construction**, because a single rule stamps `ended_reason` (`recorder.abandonMatch`)
 * and it writes `'abandoned'` exactly when `countsAsMatch` says no — when it says yes,
 * it writes `'forfeit'` and the match goes through the normal path, with W/L and a rating. That's
 * why this SELECT filters by `ended_reason`, not by "whatever countsAsMatch left over": the
 * house rule stays a single one, and this file neither reimplements it nor relaxes it.
 *
 * Stays OUT of `myMatches` on purpose. `myMatches` is the base for every product aggregate
 * (periodStats, records, tournament, player catalog); letting an abandoned match slip in there
 * would be a silent leak into W/L, into the average rating, and into the percentile. The only
 * surface that wants to see these rows is the /matches listing, so only `matchList` calls this.
 *
 * `rating: 0` means absence, not zero: an abandoned match has no frozen rating (the
 * `abandonMatch` call doesn't freeze one) and deriving one from a fragment makes no sense. Whoever
 * displays it shows "—" for `outcome`, never the number.
 */
export function abandonedMatches(db: Db, range: Range = {}): ListBase[] {
  const rows = db
    .prepare(
      `WITH ${OWNER_MATCH_CTE}
       SELECT m.id, m.match_guid, m.started_at, m.ended_at, m.map, m.game_seconds,
              mp.team, m.team0_score, m.team1_score,
              mp.goals, mp.assists, mp.saves, mp.shots, mp.demos, mp.score, mp.sfs_nota
       FROM matches m
       JOIN owner_match om ON om.match_id = m.id
       JOIN match_players mp ON mp.match_id = m.id AND mp.player_id = om.player_id
       WHERE m.match_guid IS NOT NULL
         AND m.ended_at IS NOT NULL
         AND m.ended_reason = 'abandoned'
         AND (? IS NULL OR m.started_at >= ?)
         AND (? IS NULL OR m.started_at < ?)
       ORDER BY m.started_at`,
    )
    .all(range.from ?? null, range.from ?? null, range.to ?? null, range.to ?? null) as Row[];

  return rows.map((r) => ({
    id: r.id, guid: r.match_guid, startedAt: r.started_at, endedAt: r.ended_at, map: r.map,
    team: r.team,
    myScore: r.team === 0 ? r.team0_score : r.team1_score,
    theirScore: r.team === 0 ? r.team1_score : r.team0_score,
    outcome: 'abandoned' as const,
    minutes: Math.round(((new Date(r.ended_at).getTime() - new Date(r.started_at).getTime()) / 60000) * 10) / 10,
    goals: r.goals, assists: r.assists, saves: r.saves, shots: r.shots, demos: r.demos, score: r.score,
    rating: 0,
  }));
}

/** Counts my stat_events of one TYPE in the given matches — same shape for MVP and
 * kickoff won, both "how many times did I do X" derived from stat_events. */
function myEventCountIn(db: Db, type: string, matchIds: number[]): number {
  if (matchIds.length === 0) return 0;
  const ph = matchIds.map(() => '?').join(',');
  const row = db
    .prepare(
      `WITH ${OWNER_MATCH_CTE}
       SELECT COUNT(*) AS n FROM stat_events se
       JOIN owner_match om ON om.match_id = se.match_id AND om.player_id = se.player_id
       WHERE se.type = ? AND se.match_id IN (${ph})`,
    )
    .get(type, ...matchIds) as { n: number };
  return row.n;
}

/** My MVPs in the given matches (come from stat_events, not match_players). */
function mvpsIn(db: Db, matchIds: number[]): number {
  return myEventCountIn(db, 'MVP', matchIds);
}

/** My kickoffs won in the given matches (first BallHit after RoundStarted). */
function kickoffsWonIn(db: Db, matchIds: number[]): number {
  return myEventCountIn(db, 'KickoffWon', matchIds);
}

/** The house's display rounding (1 decimal by default). Exported so stat-totals.ts
 *  uses the SAME rule as the aggregates here, instead of keeping a parallel round. */
export function round(n: number, d = 1): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

export function periodStats(db: Db, range: Range = {}): PeriodStats {
  const ms = myMatches(db, range);
  const n = ms.length;
  const sum = (f: (m: MyMatch) => number) => ms.reduce((a, m) => a + f(m), 0);
  const goals = sum((m) => m.goals);
  const shots = sum((m) => m.shots);
  const wins = ms.filter((m) => m.outcome === 'win').length;
  const matchIds = ms.map((m) => m.id);
  return {
    matches: n,
    wins,
    losses: n - wins,
    winRate: n ? round((wins / n) * 100) : 0,
    goals,
    assists: sum((m) => m.assists),
    saves: sum((m) => m.saves),
    shots,
    demos: sum((m) => m.demos),
    mvps: mvpsIn(db, matchIds),
    kickoffsWon: kickoffsWonIn(db, matchIds),
    perGame: {
      goals: n ? round(goals / n, 2) : 0,
      assists: n ? round(sum((m) => m.assists) / n, 2) : 0,
      saves: n ? round(sum((m) => m.saves) / n, 2) : 0,
      shots: n ? round(shots / n, 2) : 0,
      score: n ? round(sum((m) => m.score) / n) : 0,
    },
    shotAccuracy: shots ? round((goals / shots) * 100) : 0,
    avgRating: n ? round(sum((m) => m.rating) / n, 2) : 0,
    // the average compared to the local base's distribution of performances
    notaPercentil: n ? sfsPercentil(db, round(sum((m) => m.rating) / n, 2)) : undefined,
  };
}

/**
 * List of my matches (most recent first) with the extras that the /matches
 * page filters and highlights. Enrichment in 3 batched queries — not one
 * per match (recentMatches does N+1 and only serves the Dashboard's 14).
 */
export function matchList(db: Db, range: Range = {}): MatchListRow[] {
  // Abandoned matches go in HERE, in the same chronological order as the others — they're
  // history rows, not an appendix tacked on at the end of the list. No other consumer of
  // `myMatches` sees this union: W/L and the averages
  // still come from there.
  const ms = [...myMatches(db, range), ...abandonedMatches(db, range)]
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  if (ms.length === 0) return [];
  // ponytail: IN (...) with 1 parameter per match; SQLite's limit is 32k
  // variables (999 on older builds). Becomes a temp table if that's ever blown past.
  const ids = ms.map((m) => m.id);
  const ph = ids.map(() => '?').join(',');

  const extra = new Map(
    (db.prepare(`SELECT id, overtime_seconds AS ot, ended_reason AS er, walkover AS wo FROM matches WHERE id IN (${ph})`)
      .all(...ids) as { id: number; ot: number | null; er: string | null; wo: number | null }[]).map((r) => [r.id, r]),
  );

  const golsPor = new Map<number, { t0: number; t1: number; speed: number | null }[]>();
  for (const g of db
    .prepare(`SELECT match_id AS mid, metadata FROM stat_events WHERE type = 'Goal' AND match_id IN (${ph}) ORDER BY id`)
    .all(...ids) as { mid: number; metadata: string }[]) {
    let meta: { t0?: number; t1?: number; goalSpeed?: number } = {};
    try { meta = JSON.parse(g.metadata || '{}'); } catch { /* old/corrupted metadata */ }
    (golsPor.get(g.mid) ?? golsPor.set(g.mid, []).get(g.mid)!)
      .push({ t0: meta.t0 ?? 0, t1: meta.t1 ?? 0, speed: meta.goalSpeed ?? null });
  }

  return ms.map((m) => {
    const gols = golsPor.get(m.id) ?? [];
    // t0/t1 is the scoreline BEFORE the goal — the state AFTER the last goal is the final
    // scoreline, otherwise a loss decided on the very last goal would read as "never behind" (found in QA)
    const maxDeficit = Math.max(
      0,
      m.theirScore - m.myScore,
      gols.reduce((max, g) => {
        const meu = m.team === 0 ? g.t0 : g.t1;
        const dele = m.team === 0 ? g.t1 : g.t0;
        return Math.max(max, dele - meu);
      }, 0),
    );
    const speeds = gols.map((g) => g.speed).filter((s): s is number => s !== null);
    const e = extra.get(m.id);
    return {
      ...m,
      otSeconds: e?.ot ?? null,
      endedReason: e?.er ?? null,
      // B2: an informational badge only (like "Forfeit"); NULL = unknown
      // (legacy history, never reclassified — gate: 2nd recorded session).
      walkover: e?.wo ?? null,
      // "carried and lost" — a high rating in a loss is the respect the scoreline denies
      carried: m.outcome === 'loss' && m.rating >= 8.0,
      maxDeficit,
      bestGoalSpeed: speeds.length ? Math.max(...speeds) : null,
    };
  });
}

// ── Style badges (backlog score.md #1) ──────────────────────────────────────
// Per-match counters for style plays, straight from the stat_events the
// recorder already records — NO new schema and NO touching the Statfeed Score
// (statfeed-score.ts): it's a showcase, it doesn't enter the rating. The list = rare/
// flashy plays; outside it sit the base stats (Goal/Assist/Save/Shot/Demolish,
// already in match_players) and awards (MVP/Win, already shown as a flag on the dashboard).
export const STYLE_EVENT_TYPES = [
  'FlipReset', 'BicycleHit', 'BicycleGoal', 'AerialGoal', 'TurtleGoal', 'PoolShot',
  'LongGoal', 'BackwardsGoal', 'OvertimeGoal', 'HatTrick', 'Savior', 'EpicSave',
  'Playmaker', 'CrossbarHit',
] as const;

/**
 * A match's style badges: count per player × type, from stat_events.
 * CrossbarHit splits into TWO buckets (CrossbarHitOffensive/Defensive) by the metadata's
 * `side` (an offensive crossbar hit is a ready-made credit, a defensive one isn't);
 * without metadata yet (raw not reprocessed by backfill:events) it falls into the
 * generic `CrossbarHit` bucket, same behavior as before.
 */
export function matchStyleBadges(db: Db, matchId: number): StyleBadge[] {
  const placeholders = STYLE_EVENT_TYPES.map(() => '?').join(',');
  // the CASE repeats in the GROUP BY on purpose: an alias named "type" collides
  // with the real se.type column, and SQLite's GROUP BY resolves the
  // ambiguous identifier against the INPUT column, not the output alias —
  // it was grouping every CrossbarHit together before side came into play (found while
  // running the test: 2 rows with a different side collapsed into a single group).
  const sideCase = `CASE WHEN se.type = 'CrossbarHit' AND json_extract(se.metadata, '$.side') = 'offensive' THEN 'CrossbarHitOffensive'
              WHEN se.type = 'CrossbarHit' AND json_extract(se.metadata, '$.side') = 'defensive' THEN 'CrossbarHitDefensive'
              ELSE se.type END`;
  return db
    .prepare(
      `SELECT ${sideCase} AS type, se.player_id AS playerId, p.name AS playerName, COUNT(*) AS count
       FROM stat_events se JOIN players p ON p.id = se.player_id
       WHERE se.match_id = ? AND se.player_id IS NOT NULL AND se.type IN (${placeholders})
       GROUP BY ${sideCase}, se.player_id
       ORDER BY count DESC, type`,
    )
    .all(matchId, ...STYLE_EVENT_TYPES) as StyleBadge[];
}

export function matchDetail(db: Db, id: number): MatchDetail | null {
  const m = db
    .prepare(
      `SELECT id, match_guid, started_at, ended_at, map, team0_score, team1_score,
              result, ended_reason, overtime, overtime_seconds, aggregates, walkover, game_seconds
       FROM matches WHERE id = ?`,
    )
    .get(id) as
    | { id: number; match_guid: string | null; started_at: string; ended_at: string | null; map: string | null;
        team0_score: number; team1_score: number; result: string | null; ended_reason: string | null;
        overtime: number; overtime_seconds: number | null; aggregates: string | null; walkover: number | null;
        game_seconds: number | null }
    | undefined;
  if (!m) return null;

  // rating divisor (v1.1: game clock > wall clock); DISPLAY duration still follows wall clock
  const minutes = m.ended_at ? (Date.parse(m.ended_at) - Date.parse(m.started_at)) / 60000 : 0;
  const notaMin = m.ended_at ? notaMinutes(m.game_seconds, m.started_at, m.ended_at) : 0;
  const ratings = matchNotas(db, id, notaMin); // frozen > derived
  const touches = new Map(
    (db.prepare('SELECT player_id AS id, COUNT(*) AS n FROM ball_touches WHERE match_id = ? AND player_id IS NOT NULL GROUP BY player_id')
      .all(id) as { id: number; n: number }[]).map((r) => [r.id, r.n]),
  );
  // kickoffs won per player — same shape as touches, different table
  // (stat_events instead of ball_touches; zero new schema, see kickoffs.ts).
  const kickoffs = new Map(
    (db.prepare("SELECT player_id AS id, COUNT(*) AS n FROM stat_events WHERE match_id = ? AND type = 'KickoffWon' AND player_id IS NOT NULL GROUP BY player_id")
      .all(id) as { id: number; n: number }[]).map((r) => [r.id, r.n]),
  );

  const players = db
    .prepare(
      `SELECT p.id, p.primary_id AS primaryId, p.name, p.is_me AS isMe, mp.team,
              mp.score, mp.goals, mp.assists, mp.saves, mp.shots, mp.demos
       FROM match_players mp JOIN players p ON p.id = mp.player_id
       WHERE mp.match_id = ? ORDER BY mp.team, mp.score DESC`,
    )
    .all(id) as (Omit<MatchPlayerRow, 'isMe' | 'rating' | 'touches' | 'kickoffsWon'> & { id: number; isMe: number })[];

  const timeline = db
    .prepare(
      `SELECT se.type, p.name AS playerName, se.game_time AS gameTime, se.metadata
       FROM stat_events se LEFT JOIN players p ON p.id = se.player_id
       WHERE se.match_id = ?
       ORDER BY COALESCE(json_extract(se.metadata, '$.ot'), 0) ASC,
                CASE WHEN COALESCE(json_extract(se.metadata, '$.ot'), 0)
                     THEN se.game_time ELSE -se.game_time END ASC,
                se.id ASC`,
    )
    .all(id) as { type: string; playerName: string | null; gameTime: number | null; metadata: string }[];

  const teamOf = new Map(players.map((p) => [p.name, p.team]));
  const nameOf = new Map(players.map((p) => [p.id, p.name]));
  let agg: { possession?: [number, number]; boostSpent?: Record<string, number> } = {};
  try { agg = JSON.parse(m.aggregates || '{}'); } catch { /* old/corrupted aggregates — carry on without it */ }

  // goals that took the garbage-time cut (situation 0.6) — declared, not
  // hidden inside the leverage. Same criterion as the engine: the scorer's side diff +1 >= 3.
  const { events: sfsEvents } = loadSfsEvents(db, id);
  const garbageGoals = sfsEvents.filter((ev) => {
    if (ev.type !== 'Goal' || ev.team === null) return false;
    const diff = ev.team === 0 ? ev.t0 - ev.t1 : ev.t1 - ev.t0;
    return diff + 1 >= 3;
  }).length;
  // the Owner in THIS match is the titular (the oldest confirmed profile in it), never "the first isMe row"
  const titular = ownerInMatch(db, id);
  const myPid = titular?.id;
  const myNota = myPid !== undefined ? ratings.get(myPid) : undefined;
  // win/loss is READ from the titular and the score, never from the orientation stored in `result`
  // (it is the orientation of whoever was the titular the day it was written); the column only says
  // "decided and counts". Without a titular it is null. `abandoned`/null pass as they are.
  const result = m.result === 'win' || m.result === 'loss' ? (titular ? ownerResult(db, id, m.team0_score, m.team1_score) : null) : m.result;

  return {
    id: m.id, guid: m.match_guid, startedAt: m.started_at, endedAt: m.ended_at, map: m.map,
    team0Score: m.team0_score, team1Score: m.team1_score,
    myTeam: titular?.team ?? null,
    myPrimaryId: titular?.primaryId ?? null,
    result, endedReason: m.ended_reason, walkover: m.walkover,
    overtime: m.overtime === 1, otSeconds: m.overtime_seconds,
    minutes: Math.round(minutes * 10) / 10,
    garbageGoals,
    notaPercentil: myNota !== undefined ? sfsPercentil(db, myNota) : undefined,
    possession: agg.possession ?? null,
    boostSpent: agg.boostSpent ?? {},
    players: players.map(({ id: pid, ...p }) => ({
      ...p, isMe: p.isMe === 1, rating: ratings.get(pid) ?? 0, touches: touches.get(pid) ?? 0,
      kickoffsWon: kickoffs.get(pid) ?? 0,
    })),
    timeline: timeline.filter((e) => !SHADOW_TYPES.has(e.type)).map((e) => {
      const meta = JSON.parse(e.metadata || '{}') as { t0?: number; t1?: number; ot?: boolean };
      const ev: TimelineEvent = { type: e.type, playerName: e.playerName, gameTime: e.gameTime, metadata: meta };
      if (e.type === 'Goal') {
        // the same leverage the rating uses — the production engine, not a copy
        const team = (e.playerName !== null ? teamOf.get(e.playerName) ?? null : null) as 0 | 1 | null;
        ev.leverage = Math.round(alavancaGol({
          team, gameTime: e.gameTime, overtime: meta.ot ?? false, t0: meta.t0 ?? 0, t1: meta.t1 ?? 0,
        }) * 100) / 100;
        const lt = (meta as { lastTouchId?: number | null }).lastTouchId;
        ev.lastTouchName = lt != null ? nameOf.get(lt) ?? null : null;
      }
      return ev;
    }),
    styleBadges: matchStyleBadges(db, id),
  };
}

/**
 * Every player ever faced (except me), with counters derived from the
 * point of view of MY real matches. asAlly/asOpponent by relative team.
 */
export function playerCatalog(db: Db, opts: { minMatches?: number } = {}): CatalogEntry[] {
  const min = opts.minMatches ?? 1;
  const mine = myMatches(db); // my real matches
  const validIds = new Set(mine.map((m) => m.id));
  const myTeamByMatch = new Map<number, number>(mine.map((m) => [m.id, m.team]));
  const outcomeByMatch = new Map<number, 'win' | 'loss'>(mine.map((m) => [m.id, m.outcome]));

  const rows = db
    .prepare(
      `SELECT p.primary_id AS primaryId, p.name, p.last_seen AS lastSeen, mp.match_id AS matchId, mp.team
       FROM match_players mp JOIN players p ON p.id = mp.player_id
       WHERE p.is_me = 0`,
    )
    .all() as { primaryId: string; name: string; lastSeen: string; matchId: number; team: number }[];

  const acc = new Map<string, CatalogEntry>();
  for (const r of rows) {
    if (!validIds.has(r.matchId)) continue;
    const myTeam = myTeamByMatch.get(r.matchId)!;
    const outcome = outcomeByMatch.get(r.matchId)!;
    const ally = r.team === myTeam;
    let e = acc.get(r.primaryId);
    if (!e) {
      e = { primaryId: r.primaryId, name: r.name, matchesTogether: 0, asAlly: 0, asOpponent: 0, winsWith: 0, lossesWith: 0, winsAgainst: 0, lossesAgainst: 0, lastSeen: r.lastSeen };
      acc.set(r.primaryId, e);
    }
    e.name = r.name;
    e.lastSeen = r.lastSeen;
    e.matchesTogether++;
    if (ally) {
      e.asAlly++;
      if (outcome === 'win') e.winsWith++; else e.lossesWith++;
    } else {
      e.asOpponent++;
      if (outcome === 'win') e.winsAgainst++; else e.lossesAgainst++;
    }
  }
  return [...acc.values()]
    .filter((e) => e.matchesTogether >= min)
    .sort((a, b) => b.matchesTogether - a.matchesTogether || b.lastSeen.localeCompare(a.lastSeen));
}

export interface Dossier {
  primaryId: string; name: string;
  summary: CatalogEntry;
  // map/rating (Aug 17, final-iteration Players spec): already computed in mine (myMatches),
  // they just weren't projected into the payload — the portal's Chip/RsBadge/arenaLabel (dash/shared.tsx)
  // need them to give the same visual treatment Matches.tsx already has. Zero new queries.
  matches: { matchId: number; startedAt: string; wasAlly: boolean; myScore: number; theirScore: number; outcome: 'win' | 'loss'; theirGoals: number; map: string | null; rating: number }[];
}

export function playerDossier(db: Db, primaryId: string): Dossier | null {
  const player = db.prepare('SELECT id, name FROM players WHERE primary_id = ?').get(primaryId) as { id: number; name: string } | undefined;
  if (!player) return null;
  const summary = playerCatalog(db, { minMatches: 1 }).find((e) => e.primaryId === primaryId);
  if (!summary) return null;

  const mine = myMatches(db);
  const mineById = new Map(mine.map((m) => [m.id, m]));
  const rows = db
    .prepare('SELECT match_id AS matchId, team, goals FROM match_players WHERE player_id = ?')
    .all(player.id) as { matchId: number; team: number; goals: number }[];

  const matches = rows
    .filter((r) => mineById.has(r.matchId))
    .map((r) => {
      const m = mineById.get(r.matchId)!;
      return { matchId: r.matchId, startedAt: m.startedAt, wasAlly: r.team === m.team, myScore: m.myScore, theirScore: m.theirScore, outcome: m.outcome, theirGoals: r.goals, map: m.map, rating: m.rating };
    })
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  return { primaryId, name: player.name, summary, matches };
}

export interface MonthStats extends PeriodStats { month: string }

export function monthlyBreakdown(db: Db): MonthStats[] {
  const ms = myMatches(db);
  const months = [...new Set(ms.map((m) => m.startedAt.slice(0, 7)))].sort();
  return months.map((month) => ({
    month,
    ...periodStats(db, { from: `${month}-01`, to: nextMonth(month) }),
  }));
}

function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

export function ratingSeries(db: Db, range: Range = {}): RatingPoint[] {
  return myMatches(db, range).map((m) => ({ startedAt: m.startedAt, rating: m.rating, outcome: m.outcome }));
}

export interface Comparison {
  a: PeriodStats; b: PeriodStats;
  delta: { winRate: number; goals: number; assists: number; saves: number; shots: number; avgRating: number; perGameGoals: number };
}

export function comparePeriods(db: Db, a: Range, b: Range): Comparison {
  const A = periodStats(db, a);
  const B = periodStats(db, b);
  return {
    a: A, b: B,
    delta: {
      winRate: round(B.winRate - A.winRate),
      goals: B.goals - A.goals,
      assists: B.assists - A.assists,
      saves: B.saves - A.saves,
      shots: B.shots - A.shots,
      avgRating: round(B.avgRating - A.avgRating, 2),
      perGameGoals: round(B.perGame.goals - A.perGame.goals, 2),
    },
  };
}

// ── HUD widgets on the waiting screen ───────────────────────────────────────
// Windows over the SAME aggregation function (periodStats), so there isn't a
// second rule for "what counts". The session ISN'T here: it's the waiting screen's
// central block, served by the recorder over WebSocket.

export interface HudWindow {
  id: 'today' | 'week' | 'month' | 'all';
  label: string;
  matches: number;
  wins: number;
  losses: number;
  goals: number;
  assists: number;
  saves: number;
  mvps: number;
  avgRating: number; // average Statfeed Score for the period
  /** Statfeed Score sparkline for the form tower. TODAY = one rating per match that day
   *  (chronological); 7/30 DAYS = one point per DAY (daily average; a day without a match is null,
   *  the line breaks instead of inventing a value). ALWAYS has no series ([]). */
  series: (number | null)[];
}

export function hudSummary(db: Db, now: Date = new Date()): HudWindow[] {
  const ms = now.getTime();
  const DIA = 24 * 60 * 60 * 1000;
  const meiaNoiteLocal = new Date(now);
  meiaNoiteLocal.setHours(0, 0, 0, 0); // "today" is ITS day, not the UTC day

  // average Statfeed Score per LOCAL DAY, over the last `dias` days (oldest → newest).
  // Math.round on the index absorbs 23/25h days (daylight saving).
  const seriePorDia = (range: Range, dias: number): (number | null)[] => {
    const buckets = Array.from({ length: dias }, () => ({ soma: 0, n: 0 }));
    for (const m of myMatches(db, range)) {
      const d = new Date(m.startedAt);
      d.setHours(0, 0, 0, 0);
      const idx = dias - 1 - Math.round((meiaNoiteLocal.getTime() - d.getTime()) / DIA);
      if (idx < 0 || idx >= dias) continue;
      buckets[idx].soma += m.rating;
      buckets[idx].n++;
    }
    return buckets.map((b) => (b.n ? round(b.soma / b.n, 2) : null));
  };

  // no "session" window here: it's already the waiting screen's central block, coming from the
  // recorder over WebSocket — repeating it in the rail would spend a card on the same number
  const janelas: { id: HudWindow['id']; label: string; range: Range; serie: (r: Range) => (number | null)[] }[] = [
    {
      id: 'today',
      label: 'HOJE',
      range: { from: meiaNoiteLocal.toISOString() },
      serie: (r) => myMatches(db, r).map((m) => round(m.rating, 2)),
    },
    { id: 'week', label: '7 DIAS', range: { from: new Date(ms - 7 * DIA).toISOString() }, serie: (r) => seriePorDia(r, 7) },
    { id: 'month', label: '30 DIAS', range: { from: new Date(ms - 30 * DIA).toISOString() }, serie: (r) => seriePorDia(r, 30) },
    { id: 'all', label: 'SEMPRE', range: {}, serie: () => [] },
  ];

  return janelas.map(({ id, label, range, serie }) => {
    const s = periodStats(db, range);
    return {
      id,
      label,
      matches: s.matches,
      wins: s.wins,
      losses: s.losses,
      goals: s.goals,
      assists: s.assists,
      saves: s.saves,
      mvps: s.mvps,
      avgRating: s.avgRating,
      series: serie(range),
    };
  });
}

// ── Career goal-moment count (GOL screen ordinal) ───────────────────────────
// Single query, no N+1: one pass over every Goal stat_event ever recorded, grouped by
// match in JS (ORDER BY match_id, se.id keeps each match's goals in chronological
// order). `diffAntes`/`esteveAtras`/`leverage` are NEVER persisted (recorder.ts only
// puts them on the live 'feed' event) — they're reconstructed here from what IS
// persisted on every Goal (`t0`/`t1`/`ot` in metadata, same fields recomputeEverBehind
// uses to rebuild `everBehind` on resume). A Goal whose metadata lacks t0/t1 (older
// recording scheme, or team unknown) can't be classified — counted in `total`,
// bucketed into `unclassifiable`, never guessed.
interface CareerGoalRow {
  matchId: number;
  gameTime: number | null;
  metadata: string;
  team: number | null;
  isMe: number | null;
  guid: string | null;
  startedAt: string;
  endedAt: string | null;
  t0Score: number;
  t1Score: number;
}

export function careerGoalMoments(db: Db): CareerGoalMoments {
  const rows = db
    .prepare(
      `WITH ${OWNER_MATCH_CTE}
       SELECT se.match_id AS matchId, se.game_time AS gameTime, se.metadata AS metadata,
              mp.team AS team, (om.player_id IS NOT NULL) AS isMe,
              m.match_guid AS guid, m.started_at AS startedAt, m.ended_at AS endedAt,
              m.team0_score AS t0Score, m.team1_score AS t1Score
       FROM stat_events se
       JOIN matches m ON m.id = se.match_id
       LEFT JOIN match_players mp ON mp.match_id = se.match_id AND mp.player_id = se.player_id
       LEFT JOIN owner_match om ON om.match_id = se.match_id AND om.player_id = se.player_id
       WHERE se.type = 'Goal'
       ORDER BY se.match_id, se.id`,
    )
    .all() as CareerGoalRow[];

  let total = 0;
  let unclassifiable = 0;
  let missingScoreBefore = false;
  const byMoment: Record<string, number> = {};

  let currentMatch: number | null = null;
  let matchCounts = false;
  let everBehind: [boolean, boolean] = [false, false];

  for (const row of rows) {
    if (row.matchId !== currentMatch) {
      currentMatch = row.matchId;
      everBehind = [false, false];
      matchCounts = countsAsMatch({ guid: row.guid, startedAt: row.startedAt, endedAt: row.endedAt, t0: row.t0Score, t1: row.t1Score });
    }
    if (!matchCounts) continue;

    const meta = JSON.parse(row.metadata || '{}') as { t0?: number; t1?: number; ot?: boolean };
    const team = row.team === 0 || row.team === 1 ? (row.team as 0 | 1) : null;
    const overtime = meta.ot ?? false;
    const scoreBeforeKnown = team !== null && meta.t0 !== undefined && meta.t1 !== undefined;

    if (row.isMe === 1) {
      total++;
      if (!scoreBeforeKnown) {
        unclassifiable++;
        missingScoreBefore = true;
      } else {
        const diffAntes = team === 0 ? meta.t0! - meta.t1! : meta.t1! - meta.t0!;
        const esteveAtras = everBehind[team!];
        const leverage = alavancaGol({ team, gameTime: row.gameTime, overtime, t0: meta.t0!, t1: meta.t1! });
        const moment = momentoDoGol({ diffAntes, gameTime: row.gameTime, overtime, esteveAtras, leverage });
        // no moment (below LEVERAGE_GATE / no branch) is a REAL classification, same as
        // the live chip showing nothing — not counted as unclassifiable.
        if (moment) byMoment[moment.chave] = (byMoment[moment.chave] ?? 0) + 1;
      }
    }

    // trajectory advances regardless of who's "me" — esteveAtras needs the WHOLE
    // match's history, not just my own goals.
    if (scoreBeforeKnown) {
      const postT0 = team === 0 ? meta.t0! + 1 : meta.t0!;
      const postT1 = team === 1 ? meta.t1! + 1 : meta.t1!;
      if (postT0 < postT1) everBehind[0] = true;
      if (postT1 < postT0) everBehind[1] = true;
    }
  }

  return {
    total,
    byMoment,
    unclassifiable,
    unclassifiableReasons: missingScoreBefore
      ? ['pre-goal score (t0/t1) missing from stat_events.metadata — goal predates this recording scheme']
      : [],
  };
}

// ── Win streak (personal record) ────────────────────────────────────────────
// DERIVED from history, not recorded in a field: recalculating is cheap and a stored
// number would fall out of sync on the first backfill/result correction — that's
// exactly what happened with `matches.result` until 2026-07-18.

export interface WinStreak {
  current: number; // consecutive wins so far (0 if the last one was a loss)
  best: number; // longest streak of all time (includes the current one)
  isRecord: boolean; // the current streak IS the record (tied or beat it)
  bestAt: string | null; // ISO of the match that CLOSED the longest streak
}

/** Pure — no I/O — so matchBrokenRecords can compare a "before" slice against an "after" one. */
function winStreaksOf(ms: MyMatch[]): WinStreak {
  let best = 0;
  let run = 0;
  let bestAt: string | null = null;
  for (const m of ms) {
    run = m.outcome === 'win' ? run + 1 : 0;
    if (run > best) {
      best = run;
      bestAt = m.startedAt; // the win that took the streak to the record
    }
  }
  return { current: run, best, isRecord: run > 0 && run >= best, bestAt };
}

export function winStreaks(db: Db): WinStreak {
  return winStreaksOf(myMatches(db)); // chronological order
}

// ── Personal records ─────────────────────────────────────────────────────────
// All DERIVED (see winStreaks). Each record states the value, when it happened, and
// in which match — so the HUD can show "how long ago" and so it can be checked.

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const plural = (v: number, um: string, muitos: string) => `${v} ${v === 1 ? um : muitos}`;

/** The highest value of a per-match metric, with the match where it happened. */
function bestOf(
  ms: MyMatch[],
  id: string,
  label: string,
  valor: (m: MyMatch) => number,
  display: (v: number) => string,
): PersonalBest | null {
  let melhor: MyMatch | null = null;
  let v = 0;
  for (const m of ms) {
    const atual = valor(m);
    if (atual > v) {
      v = atual;
      melhor = m;
    }
  }
  if (!melhor || v <= 0) return null; // a zero record isn't a record
  return { id, label, value: v, display: display(v), at: melhor.startedAt, matchId: melhor.id };
}

/**
 * The per-match metrics (a single MyMatch is enough to compute them) — hoisted out of
 * personalBests so matchBrokenRecords reuses the EXACT same id/label/valor, never a
 * second copy of "what counts as a goals/rating/rout record".
 */
const SIMPLE_RECORD_METRICS: { id: string; label: string; valor: (m: MyMatch) => number; display: (v: number) => string }[] = [
  { id: 'goals', label: 'MAIS GOLS NUMA PARTIDA', valor: (m) => m.goals, display: (v) => plural(v, 'gol', 'gols') },
  { id: 'assists', label: 'MAIS ASSISTÊNCIAS', valor: (m) => m.assists, display: (v) => plural(v, 'assist.', 'assist.') },
  { id: 'saves', label: 'MAIS DEFESAS', valor: (m) => m.saves, display: (v) => plural(v, 'defesa', 'defesas') },
  { id: 'demos', label: 'MAIS DEMOLIÇÕES', valor: (m) => m.demos, display: (v) => plural(v, 'demo', 'demos') },
  { id: 'score', label: 'MAIOR PONTUAÇÃO', valor: (m) => m.score, display: (v) => `${v} pts` },
  { id: 'rating', label: 'MELHOR NOTA', valor: (m) => m.rating, display: (v) => v.toFixed(1) },
  // 4 goals in a lost 5-4 is the case every player remembers and no
  // scoreline records — the rating in a loss becomes its own record, not a footnote
  { id: 'ratingLoss', label: 'MELHOR NOTA EM DERROTA', valor: (m) => (m.outcome === 'loss' ? m.rating : 0), display: (v) => v.toFixed(1) },
  {
    id: 'rout', label: 'MAIOR GOLEADA',
    valor: (m) => (m.outcome === 'win' ? m.myScore - m.theirScore : 0),
    display: (v) => `+${v} de saldo`,
  },
];

/** Longest overtime STRICTLY BEFORE `beforeStartedAt` (null = no cutoff, i.e. all-time). */
function otBest(db: Db, beforeStartedAt: string | null): PersonalBest | null {
  const ot = db
    .prepare(
      `WITH ${OWNER_MATCH_CTE}
       SELECT m.id, m.started_at AS startedAt, m.overtime_seconds AS seg
       FROM matches m
       JOIN owner_match om ON om.match_id = m.id
       WHERE m.overtime_seconds IS NOT NULL AND (? IS NULL OR m.started_at < ?)
       ORDER BY m.overtime_seconds DESC LIMIT 1`,
    )
    .get(beforeStartedAt, beforeStartedAt) as { id: number; startedAt: string; seg: number } | undefined;
  return ot ? { id: 'overtime', label: 'MAIOR PRORROGAÇÃO', value: ot.seg, display: mmss(ot.seg), at: ot.startedAt, matchId: ot.id } : null;
}

/** Most kickoffs won IN A SINGLE MATCH, strictly before `beforeStartedAt` (null = all-time).
 *  My first BallHit after RoundStarted, per match — outside the rating (impactoDe has no case
 *  for 'KickoffWon', statfeed-score.ts doesn't change; see server/test/kickoffs.test.ts). */
function kickoffBest(db: Db, beforeStartedAt: string | null): PersonalBest | null {
  const k = db
    .prepare(
      `WITH ${OWNER_MATCH_CTE}
       SELECT se.match_id AS matchId, m.started_at AS startedAt, COUNT(*) AS n
       FROM stat_events se JOIN matches m ON m.id = se.match_id
       JOIN owner_match om ON om.match_id = se.match_id AND om.player_id = se.player_id
       WHERE se.type = 'KickoffWon'
         AND (? IS NULL OR m.started_at < ?)
       GROUP BY se.match_id
       ORDER BY n DESC, m.started_at ASC LIMIT 1`,
    )
    .get(beforeStartedAt, beforeStartedAt) as { matchId: number; startedAt: string; n: number } | undefined;
  return k
    ? { id: 'kickoffsWon', label: 'MAIS KICKOFFS GANHOS NUMA PARTIDA', value: k.n, display: plural(k.n, 'kickoff', 'kickoffs'), at: k.startedAt, matchId: k.matchId }
    : null;
}

/** Hardest goal (km/h, from the GoalScored metadata), strictly before `beforeStartedAt`
 *  (null = all-time). */
function goalSpeedBest(db: Db, beforeStartedAt: string | null): PersonalBest | null {
  const gols = db
    .prepare(
      `WITH ${OWNER_MATCH_CTE}
       SELECT se.match_id AS matchId, se.metadata, m.started_at AS startedAt
       FROM stat_events se JOIN matches m ON m.id = se.match_id
       JOIN owner_match om ON om.match_id = se.match_id AND om.player_id = se.player_id
       WHERE se.type = 'Goal'
         AND (? IS NULL OR m.started_at < ?)`,
    )
    .all(beforeStartedAt, beforeStartedAt) as { matchId: number; metadata: string; startedAt: string }[];
  let maisForte: { v: number; matchId: number; at: string } | null = null;
  for (const g of gols) {
    const v = Number(JSON.parse(g.metadata || '{}').goalSpeed);
    if (Number.isFinite(v) && v > (maisForte?.v ?? 0)) maisForte = { v, matchId: g.matchId, at: g.startedAt };
  }
  return maisForte
    ? { id: 'goalSpeed', label: 'GOL MAIS FORTE', value: maisForte.v, display: `${Math.round(maisForte.v)} km/h`, at: maisForte.at, matchId: maisForte.matchId }
    : null;
}

export function personalBests(db: Db): PersonalBest[] {
  // ALL-TIME only — every call site (api.ts, matchBrokenRecords below) agrees; a `range`
  // parameter here was dead API (nothing ever called it).
  // matchBrokenRecords needs a per-match "before" cutoff AND this match's own isolated
  // value, which personalBests(db, {to}) alone can't give — it uses otBest/kickoffBest/
  // goalSpeedBest directly instead, which DO keep their cutoff parameter (real caller).
  const ms = myMatches(db);

  const bests: (PersonalBest | null)[] = SIMPLE_RECORD_METRICS.map((m) => bestOf(ms, m.id, m.label, m.valor, m.display));
  bests.push(otBest(db, null), kickoffBest(db, null), goalSpeedBest(db, null));

  const streak = winStreaksOf(ms);
  if (streak.best > 0) {
    bests.push({
      id: 'winStreak',
      label: 'SEQUÊNCIA DE VITÓRIAS',
      value: streak.best,
      display: plural(streak.best, 'vitória', 'vitórias'),
      at: streak.bestAt,
      matchId: null,
    });
  }

  return bests.filter((b): b is PersonalBest => b !== null);
}

// ── Broken/tied records on match-ended (podium revamp) ────
// The podium needs to know, right when a match ends, which personal records IT broke or
// tied — from the SERVER (a design decision), so the HUD never has to compare against a
// /api/stats/bests snapshot that might already include this very match. Compares each
// metric against the best value STRICTLY BEFORE this match — via bestOf(beforeMs, …) for
// the MyMatch-derived ones, and otBest/kickoffBest/goalSpeedBest(db, current.startedAt)
// for the 3 that need their own query — never against a value that already folds this
// match in, and never through personalBests itself (it has no cutoff to give: it only
// answers "all-time", see personalBests above).
//
// Decisions:
//  - The FIRST match of the career signals NOTHING: there's no "before" to compare
//    against, and "everything is a record" would be noise, not a signal.
//  - No earlier record for a specific id (`previous === null`, e.g. first-ever overtime)
//    does NOT signal either — "no earlier record means it is not a record"
//    (there's nothing to have beaten). It used to count as broken; that invented a
//    phantom "streak of 1" record on someone's first-ever win, which is exactly the case
//    this rule exists for.
//  - A tie only fires when this match's own value equals a REAL earlier value.
//  - `winStreak` is the one metric that isn't a single match's own stat (it's the
//    sequence) — handled separately via winStreaksOf on the before/after slices.
export function matchBrokenRecords(db: Db, matchId: number): BrokenRecord[] {
  const ms = myMatches(db); // chronological; includes this match if it counts
  const idx = ms.findIndex((m) => m.id === matchId);
  if (idx <= 0) return []; // not my match (is_me absent / doesn't count) OR the very first one
  const current = ms[idx];
  const beforeMs = ms.slice(0, idx);
  const out: BrokenRecord[] = [];

  const consider = (id: string, label: string, value: number, previous: number | null) => {
    if (value <= 0 || previous === null) return; // "a zero record isn't a record", and no
    // earlier record at all means nothing was there to beat
    if (value > previous) out.push({ id, label, previous, value, tied: false });
    else if (value === previous) out.push({ id, label, previous, value, tied: true });
  };

  for (const m of SIMPLE_RECORD_METRICS) {
    consider(m.id, m.label, m.valor(current), bestOf(beforeMs, m.id, m.label, m.valor, m.display)?.value ?? null);
  }

  const otRow = db.prepare('SELECT overtime_seconds AS seg FROM matches WHERE id = ?').get(matchId) as { seg: number | null } | undefined;
  if (otRow?.seg) consider('overtime', 'MAIOR PRORROGAÇÃO', otRow.seg, otBest(db, current.startedAt)?.value ?? null);

  // the records of THIS match are the titular's (the profile that actually played it)
  const meRow = ownerInMatch(db, matchId);
  if (meRow) {
    const kRow = db
      .prepare("SELECT COUNT(*) AS n FROM stat_events WHERE match_id = ? AND type = 'KickoffWon' AND player_id = ?")
      .get(matchId, meRow.id) as { n: number };
    if (kRow.n) consider('kickoffsWon', 'MAIS KICKOFFS GANHOS NUMA PARTIDA', kRow.n, kickoffBest(db, current.startedAt)?.value ?? null);

    const gRow = db
      .prepare(
        `SELECT MAX(CAST(json_extract(metadata, '$.goalSpeed') AS REAL)) AS v
         FROM stat_events WHERE match_id = ? AND type = 'Goal' AND player_id = ?`,
      )
      .get(matchId, meRow.id) as { v: number | null };
    if (gRow.v) consider('goalSpeed', 'GOL MAIS FORTE', gRow.v, goalSpeedBest(db, current.startedAt)?.value ?? null);
  }

  // winStreak: only a WIN can extend it, and it's the sequence up to and including this
  // match — not a value `current` itself carries.
  if (current.outcome === 'win') {
    const before = winStreaksOf(beforeMs).best;
    const after = winStreaksOf(ms.slice(0, idx + 1)).current;
    consider('winStreak', 'SEQUÊNCIA DE VITÓRIAS', after, before > 0 ? before : null);
  }

  return out;
}

// ── Dashboard: enriched recents + headline reencounters ─────────────────────

/** Last n matches (most recent first) with the extras the Dashboard shows. */
export function recentMatches(db: Db, n = 14): RecentMatch[] {
  const recent = myMatches(db).slice(-n).reverse();
  const titulares = titularByMatch(db, recent.map((m) => m.id)); // one query, not one per match
  return recent
    .map((m) => {
      const meId = titulares.get(m.id) ?? -1;
      const mvp =
        db.prepare("SELECT 1 FROM stat_events WHERE match_id = ? AND type = 'MVP' AND player_id = ?").get(m.id, meId) !==
        undefined;
      const extra = db
        .prepare('SELECT overtime_seconds AS ot, playlist FROM matches WHERE id = ?')
        .get(m.id) as { ot: number | null; playlist: string | null };
      const bestGoal = db
        .prepare(
          `SELECT MAX(CAST(json_extract(metadata, '$.goalSpeed') AS REAL)) AS speed,
                  MAX(CAST(json_extract(metadata, '$.shotDist') AS REAL)) AS dist
           FROM stat_events WHERE match_id = ? AND type = 'Goal' AND player_id = ?`,
        )
        .get(m.id, meId) as { speed: number | null; dist: number | null };
      // same rule as matchList — the rule lives on the server, never in two places
      return { ...m, mvp, otSeconds: extra.ot, playlist: extra.playlist, bestGoal, carried: m.outcome === 'loss' && m.rating >= 8.0 };
    });
}

export interface TopReencontro {
  name: string;
  n: number;
}

/** Randoms who crossed paths the most (Dashboard storyline). */
export function topReencontros(db: Db, limit = 3): TopReencontro[] {
  // same pre-filter as myMatches: a match with a guid, ended, and not a draw
  return db
    .prepare(
      `WITH ${OWNER_MATCH_CTE}
       SELECT p.name AS name, COUNT(DISTINCT mp.match_id) AS n
       FROM match_players mp
       JOIN players p ON p.id = mp.player_id
       JOIN matches m ON m.id = mp.match_id
       WHERE p.is_me = 0 AND m.match_guid IS NOT NULL AND m.ended_at IS NOT NULL
         AND m.team0_score != m.team1_score
         AND mp.match_id IN (SELECT match_id FROM owner_match)
       GROUP BY p.id ORDER BY n DESC, p.name LIMIT ?`,
    )
    .all(limit) as TopReencontro[];
}

// ── Touch heatmap ────────────────────────────────────────────────────────────
export interface TouchPoint {
  team: number;
  x: number;
  y: number;
}
export interface LastTouches {
  matchId: number | null;
  myTeam: number | null; // render orientation (my team attacks upward)
  points: TouchPoint[];
}

/** Touches from the last ended match, for the post-game heatmap. */
export function lastMatchTouches(db: Db): LastTouches {
  // EXISTS touches: fragments (menu/lobby, 0 touches) have a more recent ended_at than the
  // real match and would steal the slot — no touches means no map, so they don't even compete
  const m = db
    .prepare(
      `SELECT id FROM matches
       WHERE ended_at IS NOT NULL
         AND EXISTS (SELECT 1 FROM ball_touches t WHERE t.match_id = matches.id)
       ORDER BY ended_at DESC LIMIT 1`,
    )
    .get() as { id: number } | undefined;
  if (!m) return { matchId: null, myTeam: null, points: [] };
  const mine = ownerInMatch(db, m.id);
  const points = db
    .prepare('SELECT team, x, y FROM ball_touches WHERE match_id = ?')
    .all(m.id) as TouchPoint[];
  return { matchId: m.id, myTeam: mine?.team ?? null, points };
}

// ── Heatmap — Phase 2 (portal: per-player + profile) ────────────────────────
// Reuses the same ball_touches table and the same orientation geometry from Phase 1
// (web/src/hud/heatmap.ts) — only the query changes here.

export interface PlayerTouches {
  primaryId: string;
  name: string;
  isMe: boolean;
  team: number;
  points: { x: number; y: number }[];
}
export interface MatchTouches {
  matchId: number;
  myTeam: number | null; // orientation (my team attacks upward), same as post-game
  players: PlayerTouches[];
}

/** Touches from ONE match grouped by player — the match page's grid of maps. */
export function matchTouches(db: Db, matchId: number): MatchTouches | null {
  if (!db.prepare('SELECT 1 FROM matches WHERE id = ?').get(matchId)) return null;

  const players = db
    .prepare(
      `SELECT p.id AS id, p.primary_id AS primaryId, p.name, p.is_me AS isMe, mp.team
       FROM match_players mp JOIN players p ON p.id = mp.player_id
       WHERE mp.match_id = ? ORDER BY mp.team, p.name`,
    )
    .all(matchId) as { id: number; primaryId: string; name: string; isMe: number; team: number }[];

  const touches = db
    .prepare('SELECT player_id AS playerId, x, y FROM ball_touches WHERE match_id = ? AND player_id IS NOT NULL')
    .all(matchId) as { playerId: number; x: number; y: number }[];
  const byPlayer = new Map<number, { x: number; y: number }[]>();
  for (const t of touches) {
    (byPlayer.get(t.playerId) ?? byPlayer.set(t.playerId, []).get(t.playerId)!).push({ x: t.x, y: t.y });
  }

  return {
    matchId,
    myTeam: ownerInMatch(db, matchId)?.team ?? null, // the titular's team (several confirmed profiles can be in the match)
    players: players.map((p) => ({
      primaryId: p.primaryId, name: p.name, isMe: p.isMe === 1, team: p.team,
      points: byPlayer.get(p.id) ?? [],
    })),
  };
}

export interface TouchProfile { points: TouchPoint[] }

/**
 * The Owner's touch signature for the period (the titular's touches in each match): all my touches,
 * pre-oriented per match (team 1 mirrors Y — same rule as post-game) so that
 * the density lines up correctly between matches where I was team 0 or team 1. `team` always
 * comes out as 0 (already normalized); the frontend renders with flipY=false.
 */
export function touchProfile(db: Db, range: Range = {}): TouchProfile {
  const matchIds = myMatches(db, range).map((m) => m.id);
  if (matchIds.length === 0) return { points: [] };
  const ph = matchIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      // profiles first, titular as a filter: joining owner_match straight onto ball_touches costs seconds
      `WITH ${OWNER_MATCH_CTE}
       SELECT bt.team AS team, bt.x AS x, bt.y AS y FROM ball_touches bt
       WHERE ${ownerTouchFilter('bt')} AND bt.match_id IN (${ph})`,
    )
    .all(...matchIds) as { team: number; x: number; y: number }[];
  return { points: rows.map((r) => ({ team: 0, x: r.x, y: r.team === 1 ? -r.y : r.y })) };
}
