// server/src/stat-totals.ts
// GET /api/stats/totals?period= — the period's inventory: "how much of each thing did I do,
// and what was the extreme". Contract: shared/dto.ts#StatTotals (written by the Direction before
// the two fronts that consume it).
//
// A new file because stats.ts already passed a thousand lines — but the RULE still lives there: everything
// here starts from `matchList`/`periodStats`, which already decide what a match is (countsAsMatch)
// and what an abandoned fragment is. No second rule for "what counts" is born here.

import type { Db } from './db.js';
import type { MatchListRow, SplitLine, StatExtreme, StatTotals } from '../../shared/dto.js';
import { SHADOW_TYPES } from '../../shared/event-visibility.js';
import type { Range } from './stats.js';
import { matchList, periodStats, round } from './stats.js';
import { OWNER_MATCH_CTE, ownerTouchFilter } from './owner.js';

/**
 * RL's regulation-time clock: counts 300 → 0 (and in overtime counts up from zero).
 * Same constant as `web/src/portal/pages/match/shared.tsx#REG`, and a goal's elapsed comes out
 * by the same formula on both sides — `300 - game_time`, or `300 + game_time` in OT.
 */
const REG = 300;

/** The goal metadata relevant here (the recorder records it; an old goal doesn't have all three). */
interface GoalMeta { goalSpeed?: number; shotDist?: number; height?: number; ot?: boolean }

/** An extreme candidate, already in the contract's format. */
type Cand = StatExtreme;

const maior = (a: number, b: number) => a > b;
const menor = (a: number, b: number) => a < b;

/**
 * The extreme of a list of candidates. STRICT comparison on purpose: with the list in
 * chronological order, a tie goes to the oldest one — same rule as `stats.personalBests`
 * (`bestOf`), so "best rating" doesn't switch matches between the Records page and this one.
 */
const extremo = (cs: Cand[], melhor: (a: number, b: number) => boolean): StatExtreme | null =>
  cs.reduce<StatExtreme | null>((out, c) => (out === null || melhor(c.value, out.value) ? c : out), null);

/** "a zero record isn't a record" (same rule as personalBests#bestOf). */
const pos = (n: number): number | null => (n > 0 ? n : null);

/** A usable number from a JSON metadata (an old goal brings `undefined`, a corrupted one brings garbage). */
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const soma = (ns: number[]): number => ns.reduce((a, b) => a + b, 0);

const media = (ns: number[], casas = 1): number | null => (ns.length ? round(soma(ns) / ns.length, casas) : null);

export function statTotals(db: Db, range: Range = {}): StatTotals {
  // ONE read of the period's history: matchList = myMatches ∪ abandonedMatches (sets that are
  // disjoint by construction, see the abandonedMatches comment), already with maxDeficit,
  // otSeconds, endedReason, and walkover — the four contract fields that would otherwise take an
  // extra query. `ms` is what COUNTS (W/L, averages, extremes); an abandoned match only exists in the counter.
  const todas = matchList(db, range);
  const ms = todas.filter((m) => m.outcome !== 'abandoned');
  const abandoned = todas.length - ms.length;
  // chronological order: the streaks walk forward and an extreme tie goes to the
  // oldest match (matchList delivers newest to oldest)
  const asc = [...ms].reverse();
  const ids = asc.map((m) => m.id);
  const ph = ids.map(() => '?').join(',');
  // ponytail: the same IN (...) as matchList — 1 parameter per match, SQLite's cap is 32k
  // variables. Becomes a temp table the day a period blows past that.
  const rows = <T>(sql: string): T[] => (ids.length === 0 ? [] : (db.prepare(sql).all(...ids) as T[]));

  // the Owner's names IN EACH MATCH: the titular's current name plus `previous_names` (the
  // boost is stored under the name the player had back then). With several profiles each match
  // looks at its own titular, never at "the first profile".
  const ownerNames = new Map<number, string[]>();
  for (const r of rows<{ matchId: number; name: string; previous_names: string }>(
    `WITH ${OWNER_MATCH_CTE}
     SELECT om.match_id AS matchId, p.name, p.previous_names FROM owner_match om
     JOIN players p ON p.id = om.player_id WHERE om.match_id IN (${ph})`,
  )) {
    let prev: unknown = [];
    try { prev = JSON.parse(r.previous_names || '[]'); } catch { /* corrupted history */ }
    ownerNames.set(r.matchId, [r.name, ...(Array.isArray(prev) ? prev.filter((n): n is string => typeof n === 'string') : [])]);
  }

  // ── per-match extremes ──────────────────────────────────────────────────────
  const porPartida = (valor: (m: MatchListRow) => number | null): Cand[] =>
    asc.flatMap((m) => {
      const v = valor(m);
      return v === null ? [] : [{ value: v, matchId: m.id, startedAt: m.startedAt }];
    });
  const saldo = (m: MatchListRow) => m.myScore - m.theirScore;

  // ── time and overtime ─────────────────────────────────────────────────────
  // `overtime` (flag) and `overtime_seconds` (duration) tell the same story from different
  // eras of the database: the seconds column only exists for matches ended after the
  // podium fix (see personalBests). A match with either ONE had overtime.
  const extra = new Map(
    rows<{ id: number; overtime: number; aggregates: string | null }>(
      `SELECT id, overtime, aggregates FROM matches WHERE id IN (${ph})`,
    ).map((r) => [r.id, r]),
  );

  // ── my stat_events for the period ─────────────────────────────────────────
  // ALL types, no fixed list (a new game type shows up without changing the contract). A shadow
  // type is excluded by the shared rule — shadow means "no surface", and this page
  // is a surface (SHADOW_TYPES is empty today; the filter is what stops tomorrow's leak).
  const events: Record<string, number> = {};
  for (const r of rows<{ type: string; n: number }>(
    `WITH ${OWNER_MATCH_CTE}
     SELECT se.type AS type, COUNT(*) AS n FROM stat_events se
     JOIN owner_match om ON om.match_id = se.match_id AND om.player_id = se.player_id
     WHERE se.match_id IN (${ph})
     GROUP BY se.type`,
  )) {
    if (!SHADOW_TYPES.has(r.type)) events[r.type] = r.n;
  }
  // crossbar hit split by side (an offensive one is a ready-made credit, a defensive
  // one isn't) — both buckets are ADDED ON TOP of the total, which still lives in `CrossbarHit`.
  // A crossbar hit with no `side` (raw not yet reprocessed by backfill:events) only exists in the total, as before.
  for (const r of rows<{ side: string | null; n: number }>(
    `WITH ${OWNER_MATCH_CTE}
     SELECT json_extract(se.metadata, '$.side') AS side, COUNT(*) AS n FROM stat_events se
     JOIN owner_match om ON om.match_id = se.match_id AND om.player_id = se.player_id
     WHERE se.type = 'CrossbarHit' AND se.match_id IN (${ph})
     GROUP BY side`,
  )) {
    if (r.side === 'offensive') events.CrossbarHitOffensive = r.n;
    if (r.side === 'defensive') events.CrossbarHitDefensive = r.n;
  }

  // ── os gols ───────────────────────────────────────────────────────────────
  const startedAtDe = new Map(asc.map((m) => [m.id, m.startedAt]));
  const gols = rows<{ matchId: number; gameTime: number | null; metadata: string }>(
    `WITH ${OWNER_MATCH_CTE}
     SELECT se.match_id AS matchId, se.game_time AS gameTime, se.metadata AS metadata FROM stat_events se
     JOIN owner_match om ON om.match_id = se.match_id AND om.player_id = se.player_id
     WHERE se.type = 'Goal' AND se.match_id IN (${ph})
     ORDER BY se.id`,
  ).map((g) => {
    let meta: GoalMeta = {};
    try { meta = JSON.parse(g.metadata || '{}') as GoalMeta; } catch { /* old/corrupted metadata */ }
    const ot = meta.ot === true;
    return {
      matchId: g.matchId,
      startedAt: startedAtDe.get(g.matchId) ?? '',
      gameTime: g.gameTime,
      ot,
      speed: num(meta.goalSpeed),
      dist: num(meta.shotDist),
      height: num(meta.height),
      // ELAPSED game seconds — same formula as match/shared.tsx#montarLances
      elapsed: g.gameTime === null ? null : ot ? REG + g.gameTime : REG - g.gameTime,
    };
  });
  type Gol = (typeof gols)[number];
  const porGol = (valor: (g: Gol) => number | null): Cand[] =>
    gols.flatMap((g) => {
      const v = valor(g);
      // 1 decimal like the rest of the payload: `shotDist`/`height` already arrive rounded from
      // the interpreter, but `goalSpeed` comes raw from the game (168.19198608398438 km/h)
      return v === null ? [] : [{ value: round(v, 1), matchId: g.matchId, startedAt: g.startedAt, gameTime: g.gameTime, ot: g.ot }];
    });
  const speeds = gols.map((g) => g.speed).filter((v): v is number => v !== null);
  const dists = gols.map((g) => g.dist).filter((v): v is number => v !== null);
  const heights = gols.map((g) => g.height).filter((v): v is number => v !== null);

  // EVERYONE's goals and assists, with the scorer's team — one pass serves both
  // uses: the assist that attaches to my goal, and the goal I conceded in the last minute.
  const meuTime = new Map(asc.map((m) => [m.id, m.team]));
  const lances = rows<{ matchId: number; type: string; gameTime: number | null; ot: number | null; team: number }>(
    `SELECT se.match_id AS matchId, se.type AS type, se.game_time AS gameTime,
            COALESCE(json_extract(se.metadata, '$.ot'), 0) AS ot, mp.team AS team
     FROM stat_events se
     JOIN match_players mp ON mp.match_id = se.match_id AND mp.player_id = se.player_id
     WHERE se.type IN ('Goal', 'Assist') AND se.match_id IN (${ph})`,
  );
  // assisted: an Assist from MY team at the same clock mark as the goal — the same rule the
  // portal uses to attach the assist to the goal (match/shared.tsx#montarLances)
  const assists = new Set(
    lances
      .filter((a) => a.type === 'Assist' && a.team === meuTime.get(a.matchId))
      .map((a) => `${a.matchId}|${a.gameTime}|${a.ot ? 1 : 0}`),
  );
  // "conceded in the last minute" (amendment 1): the regulation-time clock counts 300 → 0, so the
  // last minute is game_time <= 60. In overtime it counts UP, and there 60 would be the
  // first minute — that's why `ot` is excluded, as the contract requires.
  const goalsAgainstLastMinute = lances.filter(
    (g) => g.type === 'Goal' && g.team !== meuTime.get(g.matchId) && !g.ot && g.gameTime !== null && g.gameTime <= 60,
  ).length;

  // ── possession, boost, and touches ────────────────────────────────────────
  // aggregates is opaque JSON recorded by the recorder: possession = [t0, t1] as a fraction (0..1),
  // boostSpent = { player name → boost spent }.
  const possoes: number[] = [];
  const boosts: number[] = [];
  // the name may have changed after the match: `previous_names` history counts too (see `ownerNames`)
  for (const m of asc) {
    const nomes = ownerNames.get(m.id) ?? [];
    let agg: { possession?: unknown; boostSpent?: Record<string, unknown> } = {};
    try { agg = JSON.parse(extra.get(m.id)?.aggregates || '{}'); } catch { /* old/corrupted aggregates */ }
    const poss = agg.possession;
    if (Array.isArray(poss) && num(poss[m.team]) !== null) possoes.push(poss[m.team] as number);
    for (const nome of nomes) {
      const b = num(agg.boostSpent?.[nome]);
      if (b !== null) { boosts.push(b); break; }
    }
  }

  const touches = rows<{ n: number }>(
    // profiles first, titular as a filter: joining owner_match straight onto ball_touches costs seconds
    `WITH ${OWNER_MATCH_CTE}
     SELECT COUNT(*) AS n FROM ball_touches bt
     WHERE ${ownerTouchFilter('bt')} AND bt.match_id IN (${ph})`,
  )[0]?.n ?? 0;

  // ── streaks FOR THE PERIOD ──────────────────────────────────────────────
  // derived from the period's matches (winStreaks() is all-time and answers a different question);
  // `current` is the streak that ends on the period's LAST match, not on today.
  let winStreakBest = 0;
  let winStreakCurrent = 0;
  let lossStreakWorst = 0;
  let lossRun = 0;
  for (const m of asc) {
    winStreakCurrent = m.outcome === 'win' ? winStreakCurrent + 1 : 0;
    if (winStreakCurrent > winStreakBest) winStreakBest = winStreakCurrent;
    lossRun = m.outcome === 'loss' ? lossRun + 1 : 0;
    if (lossRun > lossStreakWorst) lossStreakWorst = lossRun;
  }

  // ── splits (amendment 1) ────────────────────────────────────────────────
  // "adding 3v3 to 2v2 into one single total says nothing". The mode comes from the size of MY
  // team in the match — the database doesn't keep a reliable playlist for every match, but it keeps
  // who played; the arena comes from the raw `matches.map` (the portal dresses it up with arenaLabel).
  const tamanhoDoMeuTime = new Map(
    rows<{ matchId: number; team: number; n: number }>(
      `SELECT match_id AS matchId, team, COUNT(*) AS n FROM match_players
       WHERE match_id IN (${ph}) GROUP BY match_id, team`,
    )
      .filter((r) => r.team === meuTime.get(r.matchId))
      .map((r) => [r.matchId, r.n]),
  );
  const linha = (list: MatchListRow[]): SplitLine => {
    const wins = list.filter((m) => m.outcome === 'win').length;
    return {
      matches: list.length,
      wins,
      losses: list.length - wins,
      winRate: round((wins / list.length) * 100),
      avgRating: round(soma(list.map((m) => m.rating)) / list.length, 2),
    };
  };
  /** Groups the period's matches by a key; `null` = match outside the split
   *  (unknown arena, e.g.) — a split doesn't need to add up to the total. Deterministic
   *  order: most played first, then alphabetical. */
  const split = (chave: (m: MatchListRow) => string | null): Record<string, SplitLine> => {
    const acc = new Map<string, MatchListRow[]>();
    for (const m of asc) {
      const k = chave(m);
      if (k === null) continue;
      (acc.get(k) ?? acc.set(k, []).get(k)!).push(m);
    }
    return Object.fromEntries(
      [...acc.entries()]
        .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
        .map(([k, list]) => [k, linha(list)]),
    );
  };

  const n = ms.length;
  const minutos = round(soma(asc.map((m) => m.minutes)), 1);
  const otSegundos = soma(asc.map((m) => m.otSeconds ?? 0));
  // amendment 2: the scoreline is TEAM-wide on both sides — comparing MY individual goals against
  // the opposing TEAM's goals gave a "goal differential" of −531 on a base that ties on goals (−30 for real).
  const goalsFor = soma(asc.map((m) => m.myScore));
  const goalsAgainst = soma(asc.map((m) => m.theirScore));
  const teveOt = (m: MatchListRow) => (extra.get(m.id)?.overtime ?? 0) === 1 || (m.otSeconds ?? 0) > 0;
  const vd = (aplica: (m: MatchListRow) => boolean) => {
    const list = asc.filter(aplica);
    const wins = list.filter((m) => m.outcome === 'win').length;
    return { wins, losses: list.length - wins };
  };

  const base = periodStats(db, range);

  return {
    range: { from: range.from ?? null, to: range.to ?? null },
    base,
    score: soma(asc.map((m) => m.score)),
    time: {
      minutes: minutos,
      avgMinutes: n ? round(minutos / n, 1) : null,
      longest: extremo(porPartida((m) => pos(m.minutes)), maior),
      overtimeMatches: asc.filter(teveOt).length,
      overtimeSeconds: otSegundos,
      longestOvertime: extremo(porPartida((m) => pos(m.otSeconds ?? 0)), maior),
    },
    results: {
      // comeback: same rule as the listing's filter (maxDeficit comes from matchList, not from here)
      comebacks: asc.filter((m) => m.outcome === 'win' && m.maxDeficit >= 2).length,
      hatTricks: asc.filter((m) => m.goals >= 3).length,
      forfeits: asc.filter((m) => m.endedReason === 'forfeit').length,
      walkovers: asc.filter((m) => m.walkover === 1).length,
      abandoned,
      best: {
        goals: extremo(porPartida((m) => pos(m.goals)), maior),
        assists: extremo(porPartida((m) => pos(m.assists)), maior),
        saves: extremo(porPartida((m) => pos(m.saves)), maior),
        shots: extremo(porPartida((m) => pos(m.shots)), maior),
        demos: extremo(porPartida((m) => pos(m.demos)), maior),
        score: extremo(porPartida((m) => pos(m.score)), maior),
        rating: extremo(porPartida((m) => pos(m.rating)), maior),
        rout: extremo(porPartida((m) => (m.outcome === 'win' ? pos(saldo(m)) : null)), maior),
      },
      worst: {
        rating: extremo(porPartida((m) => pos(m.rating)), menor),
        // worst loss: NEGATIVE goal differential (−4 is worse than −1)
        rout: extremo(porPartida((m) => (m.outcome === 'loss' ? saldo(m) : null)), menor),
      },
      winStreakBest,
      winStreakCurrent,
      lossStreakWorst,
      // amendment 1 + 2: the other side of the scoreline, and both sides on the SAME scale (the
      // "team goals · conceded · differential" trio). My own goals still live in `base.goals`.
      goalsFor,
      goalsAgainst,
      goalDiff: goalsFor - goalsAgainst,
      cleanSheets: asc.filter((m) => m.theirScore === 0).length,
      goalsAgainstLastMinute,
      overtimeRecord: vd(teveOt),
      oneGoalRecord: vd((m) => Math.abs(saldo(m)) === 1),
    },
    splits: {
      byMode: split((m) => {
        const t = tamanhoDoMeuTime.get(m.id);
        // 5v5 never existed in RL, but if a new mode shows up it gets its own line instead
        // of vanishing — the same philosophy as `events` (a new type needs no deploy)
        return t ? `${t}v${t}` : null;
      }),
      byArena: split((m) => m.map),
    },
    events,
    goals: {
      withSpeed: speeds.length,
      withDist: dists.length,
      withHeight: heights.length,
      avgSpeed: media(speeds),
      avgDist: media(dists),
      avgHeight: media(heights),
      fastest: extremo(porGol((g) => g.speed), maior),
      slowest: extremo(porGol((g) => g.speed), menor),
      farthest: extremo(porGol((g) => g.dist), maior),
      closest: extremo(porGol((g) => g.dist), menor),
      highest: extremo(porGol((g) => g.height), maior),
      earliest: extremo(porGol((g) => g.elapsed), menor),
      latest: extremo(porGol((g) => g.elapsed), maior),
      overtimeGoals: gols.filter((g) => g.ot).length,
      assisted: gols.filter((g) => assists.has(`${g.matchId}|${g.gameTime}|${g.ot ? 1 : 0}`)).length,
    },
    possession: { avg: media(possoes, 3), matches: possoes.length },
    boost: { total: round(soma(boosts)), avgPerMatch: media(boosts, 0), matches: boosts.length },
    touches: { total: touches, perMatch: n ? round(touches / n, 1) : null },
  };
}
