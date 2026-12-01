// server/test/stat-totals.test.ts
// GET /api/stats/totals (StatTotals): the period's inventory. In-memory database, the same
// pattern as server/test/stats.test.ts — what's tested here is the AGGREGATION; the rule for
// "what is a match" has its own tests in stats.test.ts/derived.test.ts and isn't repeated here.
import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { openDb, type Db } from '../src/db.js';
import { registerApi } from '../src/api.js';
import { statTotals } from '../src/stat-totals.js';

function seed(): { db: Db; me: number } {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  const me = Number(
    db.prepare(
      "INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('me', 'Eu', 1, 't', 't')",
    ).run().lastInsertRowid,
  );
  return { db, me };
}

let outros = 0;
/** Any other player (ally or opponent) in a match. */
function outro(db: Db, matchId: number, team: number): number {
  outros++;
  const id = Number(
    db.prepare(
      "INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES (?, ?, 0, 't', 't')",
    ).run(`p${outros}`, `Jogador ${outros}`).lastInsertRowid,
  );
  db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, ?)').run(matchId, id, team);
  return id;
}

interface MatchOpts {
  guid?: string | null; started: string; ended: string | null;
  myTeam?: number; myScore: number; theirScore: number;
  goals?: number; assists?: number; saves?: number; shots?: number; demos?: number; score?: number;
  nota?: number; map?: string | null; endedReason?: string | null;
  overtime?: number; otSeconds?: number | null; walkover?: number | null; aggregates?: string | null;
  /** allies BEYOND me / opponents — just to give the mode split a team size */
  mates?: number; foes?: number;
}

/** A match "of mine", with the minimum to pass countsAsMatch. */
function match(db: Db, me: number, o: MatchOpts): number {
  const myTeam = o.myTeam ?? 0;
  const t0 = myTeam === 0 ? o.myScore : o.theirScore;
  const t1 = myTeam === 0 ? o.theirScore : o.myScore;
  const id = Number(
    db.prepare(
      `INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score,
                            map, ended_reason, overtime, overtime_seconds, walkover, aggregates)
       VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      o.guid === undefined ? 'g-' + o.started : o.guid, o.started, o.ended, t0, t1,
      o.map ?? null, o.endedReason ?? null, o.overtime ?? 0, o.otSeconds ?? null,
      o.walkover ?? null, o.aggregates ?? null,
    ).lastInsertRowid,
  );
  db.prepare(
    `INSERT INTO match_players (match_id, player_id, team, score, goals, assists, saves, shots, demos, sfs_nota)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, me, myTeam, o.score ?? 0, o.goals ?? 0, o.assists ?? 0, o.saves ?? 0, o.shots ?? 0, o.demos ?? 0, o.nota ?? null);
  for (let i = 0; i < (o.mates ?? 0); i++) outro(db, id, myTeam);
  for (let i = 0; i < (o.foes ?? 0); i++) outro(db, id, myTeam === 0 ? 1 : 0);
  return id;
}

function evento(db: Db, matchId: number, playerId: number | null, type: string, gameTime: number | null, meta = '{}'): void {
  db.prepare('INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (?, ?, ?, ?, ?)')
    .run(matchId, playerId, type, gameTime, meta);
}

/** A 5-minute match starting at a given time — the minimum duration is 1 min (countsAsMatch). */
const cinco = (dia: string) => ({ started: `${dia}T20:00:00Z`, ended: `${dia}T20:05:00Z` });

describe('statTotals — empty period', () => {
  it('returns zeros and nulls, with no NaN anywhere', () => {
    const { db } = seed();
    const t = statTotals(db);
    expect(t.base.matches).toBe(0);
    expect(t.score).toBe(0);
    expect(t.time).toMatchObject({ minutes: 0, avgMinutes: null, longest: null, overtimeMatches: 0, overtimeSeconds: 0 });
    expect(t.results).toMatchObject({
      comebacks: 0, hatTricks: 0, forfeits: 0, walkovers: 0, abandoned: 0,
      winStreakBest: 0, winStreakCurrent: 0, lossStreakWorst: 0,
      goalsFor: 0, goalsAgainst: 0, goalDiff: 0, cleanSheets: 0, goalsAgainstLastMinute: 0,
      overtimeRecord: { wins: 0, losses: 0 }, oneGoalRecord: { wins: 0, losses: 0 },
    });
    expect(t.results.best.goals).toBeNull();
    expect(t.results.worst.rating).toBeNull();
    expect(t.events).toEqual({});
    expect(t.splits).toEqual({ byMode: {}, byArena: {} });
    expect(t.goals).toMatchObject({ withSpeed: 0, avgSpeed: null, fastest: null, earliest: null, overtimeGoals: 0, assisted: 0 });
    expect(t.possession).toEqual({ avg: null, matches: 0 });
    expect(t.boost).toEqual({ total: 0, avgPerMatch: null, matches: 0 });
    expect(t.touches).toEqual({ total: 0, perMatch: null });
    // no NaN makes it through the JSON (which would turn into `null` in the payload and "NaN" on screen)
    expect(JSON.stringify(t)).not.toContain('NaN');
  });

  it('echoes the resolved window in `range`', () => {
    const { db } = seed();
    expect(statTotals(db, { from: '2026-08-01', to: '2026-09-01' }).range).toEqual({ from: '2026-08-01', to: '2026-09-01' });
    expect(statTotals(db).range).toEqual({ from: null, to: null });
  });
});

describe('statTotals — abandoned', () => {
  it('stays out of everything but the `abandoned` counter', () => {
    const { db, me } = seed();
    match(db, me, { ...cinco('2026-06-01'), myScore: 3, theirScore: 1, goals: 2, score: 400 });
    // a crash fragment: 30s (countsAsMatch says no) and ended_reason stamped by boot-recover
    match(db, me, {
      started: '2026-06-02T20:00:00Z', ended: '2026-06-02T20:00:30Z',
      myScore: 1, theirScore: 0, goals: 1, score: 999, endedReason: 'abandoned',
    });
    const t = statTotals(db);
    expect(t.results.abandoned).toBe(1);
    expect(t.base.matches).toBe(1);
    expect(t.score).toBe(400); // the fragment's 999 doesn't go in
    expect(t.results.best.score?.value).toBe(400);
    expect(t.time.minutes).toBe(5);
  });
});

describe('statTotals — plays (events)', () => {
  it('counts EVERY type of mine and splits the crossbar by side, keeping the total', () => {
    const { db, me } = seed();
    const id = match(db, me, { ...cinco('2026-06-01'), myScore: 3, theirScore: 1 });
    const rival = outro(db, id, 1);
    evento(db, id, me, 'CenterBall', 200);
    evento(db, id, me, 'CenterBall', 180);
    evento(db, id, me, 'EpicSave', 150);
    evento(db, id, me, 'CrossbarHit', 120, '{"side":"offensive"}');
    evento(db, id, me, 'CrossbarHit', 100, '{"side":"defensive"}');
    evento(db, id, me, 'CrossbarHit', 90); // old raw, no side: total only
    evento(db, id, rival, 'EpicSave', 80); // from the opponent: not mine
    const t = statTotals(db);
    expect(t.events).toMatchObject({
      CenterBall: 2, EpicSave: 1,
      CrossbarHit: 3, CrossbarHitOffensive: 1, CrossbarHitDefensive: 1,
    });
  });
});

describe('statTotals — the goals', () => {
  it('a goal with no metadata stays out of the average\'s denominator', () => {
    const { db, me } = seed();
    const id = match(db, me, { ...cinco('2026-06-01'), myScore: 3, theirScore: 1, goals: 3 });
    evento(db, id, me, 'Goal', 200, '{"goalSpeed":100.44444,"shotDist":20,"height":5}'); // km/h comes raw from the game
    evento(db, id, me, 'Goal', 150, '{"goalSpeed":80,"shotDist":40}');
    evento(db, id, me, 'Goal', 100, '{}'); // an old goal, with no metadata at all
    const t = statTotals(db);
    expect(t.goals.withSpeed).toBe(2);
    expect(t.goals.withDist).toBe(2);
    expect(t.goals.withHeight).toBe(1);
    expect(t.goals.avgSpeed).toBe(90.2); // (100.44 + 80) / 2 — the third goal doesn't divide in
    expect(t.goals.avgDist).toBe(30);
    expect(t.goals.avgHeight).toBe(5);
    // an extreme goes in rounded like the rest of the payload (the game sends km/h with 14 decimals)
    expect(t.goals.fastest).toMatchObject({ value: 100.4, matchId: id, gameTime: 200, ot: false });
    expect(t.goals.slowest?.value).toBe(80);
    expect(t.goals.farthest?.value).toBe(40);
    expect(t.goals.closest?.value).toBe(20);
    expect(t.goals.highest?.value).toBe(5);
  });

  it('earliest/latest in elapsed seconds, with overtime after regulation time', () => {
    const { db, me } = seed();
    const id = match(db, me, { ...cinco('2026-06-01'), myScore: 3, theirScore: 2, goals: 3, overtime: 1, otSeconds: 45 });
    evento(db, id, me, 'Goal', 290, '{}'); // 10s into the game
    evento(db, id, me, 'Goal', 20, '{}'); // 280s
    evento(db, id, me, 'Goal', 30, '{"ot":true}'); // 330s — the latest one, despite the smaller clock value
    const t = statTotals(db);
    expect(t.goals.earliest).toMatchObject({ value: 10, gameTime: 290, ot: false });
    expect(t.goals.latest).toMatchObject({ value: 330, gameTime: 30, ot: true });
    expect(t.goals.overtimeGoals).toBe(1);
  });

  it('assisted = my goal with an Assist from MY team at the same clock mark', () => {
    const { db, me } = seed();
    const id = match(db, me, { ...cinco('2026-06-01'), myScore: 2, theirScore: 1, goals: 2 });
    const aliado = outro(db, id, 0);
    const rival = outro(db, id, 1);
    evento(db, id, me, 'Goal', 200, '{}');
    evento(db, id, aliado, 'Assist', 200, '{}');
    evento(db, id, me, 'Goal', 100, '{}');
    evento(db, id, rival, 'Assist', 100, '{}'); // an assist from the other team: not the one for my goal
    expect(statTotals(db).goals.assisted).toBe(1);
  });
});

describe('statTotals — matches, streaks, and extremes', () => {
  it('per-match best/worst and streaks for the PERIOD', () => {
    const { db, me } = seed();
    match(db, me, { ...cinco('2026-06-01'), myScore: 5, theirScore: 1, goals: 3, saves: 1, nota: 8.5 });
    match(db, me, { ...cinco('2026-06-02'), myScore: 4, theirScore: 0, goals: 1, saves: 4, nota: 6 });
    match(db, me, { ...cinco('2026-06-03'), myScore: 1, theirScore: 5, goals: 0, saves: 2, nota: 3.2 });
    match(db, me, { ...cinco('2026-06-04'), myScore: 2, theirScore: 3, goals: 2, saves: 0, nota: 7 });
    const t = statTotals(db);
    expect(t.results.best.goals?.value).toBe(3);
    expect(t.results.best.saves?.value).toBe(4);
    expect(t.results.best.rating?.value).toBe(8.5);
    expect(t.results.best.rout?.value).toBe(4); // 5x1
    expect(t.results.worst.rating?.value).toBe(3.2);
    expect(t.results.worst.rout?.value).toBe(-4); // 1x5 is worse than 2x3
    expect(t.results.hatTricks).toBe(1);
    expect(t.results.winStreakBest).toBe(2);
    expect(t.results.winStreakCurrent).toBe(0); // the period's last one was a loss
    expect(t.results.lossStreakWorst).toBe(2);
  });

  it('the current streak is the one ending on the period\'s LAST match, not today', () => {
    const { db, me } = seed();
    match(db, me, { ...cinco('2026-06-01'), myScore: 1, theirScore: 3 });
    match(db, me, { ...cinco('2026-06-02'), myScore: 3, theirScore: 1 });
    match(db, me, { ...cinco('2026-06-03'), myScore: 2, theirScore: 1 });
    match(db, me, { ...cinco('2026-07-01'), myScore: 0, theirScore: 2 }); // outside the window
    const t = statTotals(db, { from: '2026-06-01', to: '2026-07-01' });
    expect(t.results.winStreakCurrent).toBe(2);
    expect(t.results.winStreakBest).toBe(2);
  });

  it('comeback, forfeit, W.O., time, and overtime', () => {
    const { db, me } = seed();
    const virada = match(db, me, { ...cinco('2026-06-01'), myScore: 3, theirScore: 2, overtime: 1, otSeconds: 60 });
    const rival = outro(db, virada, 1);
    evento(db, virada, rival, 'Goal', 280, '{"t0":0,"t1":1}');
    evento(db, virada, rival, 'Goal', 240, '{"t0":0,"t1":2}'); // was 0-2 down → comeback
    match(db, me, { started: '2026-06-02T20:00:00Z', ended: '2026-06-02T20:07:00Z', myScore: 1, theirScore: 4, endedReason: 'forfeit' });
    match(db, me, { ...cinco('2026-06-03'), myScore: 0, theirScore: 3, walkover: 1 });
    const t = statTotals(db);
    expect(t.results.comebacks).toBe(1);
    expect(t.results.forfeits).toBe(1);
    expect(t.results.walkovers).toBe(1);
    expect(t.time.minutes).toBe(17);
    expect(t.time.avgMinutes).toBeCloseTo(5.7, 1);
    expect(t.time.longest).toMatchObject({ value: 7 });
    expect(t.time.overtimeMatches).toBe(1);
    expect(t.time.overtimeSeconds).toBe(60);
    expect(t.time.longestOvertime).toMatchObject({ value: 60, matchId: virada });
  });
});

describe('statTotals — possession, boost, and touches', () => {
  it('my team\'s possession, boost by the OLD name, and touches per match', () => {
    const { db, me } = seed();
    db.prepare("UPDATE players SET name = 'Eu Agora', previous_names = '[\"EuAntigo\"]' WHERE id = ?").run(me);
    const a = match(db, me, {
      ...cinco('2026-06-01'), myScore: 3, theirScore: 1, myTeam: 1,
      aggregates: '{"possession":[0.4,0.6],"boostSpent":{"EuAntigo":1200,"Rival":900}}',
    });
    match(db, me, {
      ...cinco('2026-06-02'), myScore: 2, theirScore: 1,
      aggregates: '{"possession":[0.5,0.5],"boostSpent":{"Eu Agora":800}}',
    });
    match(db, me, { ...cinco('2026-06-03'), myScore: 1, theirScore: 2 }); // no aggregates
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (?, ?, 1, 1, 2)').run(a, me);
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (?, ?, 1, 3, 4)').run(a, me);
    const t = statTotals(db);
    expect(t.possession).toEqual({ avg: 0.55, matches: 2 }); // 0.6 (I was team 1) and 0.5
    expect(t.boost).toEqual({ total: 2000, avgPerMatch: 1000, matches: 2 });
    expect(t.touches).toEqual({ total: 2, perMatch: 0.7 });
  });
});

// ── Amendment 1 (Rocket League domain review) ──────────────────────────────────────────────
describe('statTotals — the other side of the scoreline (amendment 1)', () => {
  it('team goals, conceded, differential, clean sheets, and a 1-goal game', () => {
    const { db, me } = seed();
    match(db, me, { ...cinco('2026-06-01'), myScore: 3, theirScore: 0, goals: 2 }); // clean sheet
    match(db, me, { ...cinco('2026-06-02'), myScore: 2, theirScore: 1, goals: 1 }); // 1 goal, win
    match(db, me, { ...cinco('2026-06-03'), myScore: 3, theirScore: 4, goals: 3 }); // 1 goal, loss
    const t = statTotals(db);
    expect(t.results.goalsFor).toBe(8);
    expect(t.results.goalsAgainst).toBe(5);
    expect(t.results.goalDiff).toBe(3);
    expect(t.base.goals).toBe(6); // MY goals still live in base, on a different scale
    expect(t.results.cleanSheets).toBe(1);
    expect(t.results.oneGoalRecord).toEqual({ wins: 1, losses: 1 });
  });

  it('amendment 2: both sides of the differential are TEAM-wide (3-1 and 0-2 → 3, 3, 0)', () => {
    const { db, me } = seed();
    match(db, me, { ...cinco('2026-06-01'), myScore: 3, theirScore: 1, goals: 1 });
    match(db, me, { ...cinco('2026-06-02'), myScore: 0, theirScore: 2, goals: 0 });
    const t = statTotals(db);
    expect(t.results).toMatchObject({ goalsFor: 3, goalsAgainst: 3, goalDiff: 0 });
    // the differential is NOT "my goals − conceded": here that would give −2 and describe nothing
    expect(t.base.goals).toBe(1);
  });

  it('W/L in overtime and a goal conceded in the last minute (0:45 of regulation time)', () => {
    const { db, me } = seed();
    const perdida = match(db, me, { ...cinco('2026-06-01'), myScore: 2, theirScore: 3, overtime: 1, otSeconds: 30 });
    const rival = outro(db, perdida, 1);
    evento(db, perdida, rival, 'Goal', 45, '{}'); // 0:45 on the clock = last minute
    evento(db, perdida, rival, 'Goal', 10, '{"ot":true}'); // in OT the clock counts up: not the "last minute"
    evento(db, perdida, me, 'Goal', 40, '{}'); // my own goal at the end is NOT a conceded goal
    const ganha = match(db, me, { ...cinco('2026-06-02'), myScore: 3, theirScore: 2, otSeconds: 20 });
    outro(db, ganha, 1);
    const t = statTotals(db);
    expect(t.results.goalsAgainstLastMinute).toBe(1);
    expect(t.results.overtimeRecord).toEqual({ wins: 1, losses: 1 });
    expect(t.time.overtimeMatches).toBe(2); // the `overtime` flag OR the recorded seconds
  });

  it('splits by mode (my team\'s size) and by arena (raw map)', () => {
    const { db, me } = seed();
    match(db, me, { ...cinco('2026-06-01'), myScore: 3, theirScore: 1, mates: 2, foes: 3, map: 'Champions Field', nota: 8 });
    match(db, me, { ...cinco('2026-06-02'), myScore: 1, theirScore: 2, mates: 2, foes: 3, map: 'Champions Field', nota: 6 });
    match(db, me, { ...cinco('2026-06-03'), myScore: 2, theirScore: 1, mates: 1, foes: 2, map: 'Mannfield', nota: 7 });
    match(db, me, { ...cinco('2026-06-04'), myScore: 2, theirScore: 1, mates: 1, foes: 2, map: null, nota: 7 });
    const t = statTotals(db);
    expect(t.splits.byMode['3v3']).toEqual({ matches: 2, wins: 1, losses: 1, winRate: 50, avgRating: 7 });
    expect(t.splits.byMode['2v2']).toEqual({ matches: 2, wins: 2, losses: 0, winRate: 100, avgRating: 7 });
    // an unknown arena (map null) doesn't become a line: a split doesn't need to add up to the total
    expect(Object.keys(t.splits.byArena)).toEqual(['Champions Field', 'Mannfield']);
    expect(t.splits.byArena['Mannfield']).toMatchObject({ matches: 1, wins: 1, winRate: 100 });
  });
});

describe('GET /api/stats/totals', () => {
  it('serves the requested period\'s payload', async () => {
    const { db, me } = seed();
    match(db, me, { ...cinco('2026-06-01'), myScore: 3, theirScore: 1, goals: 2 });
    match(db, me, { ...cinco('2026-07-01'), myScore: 1, theirScore: 2, goals: 1 });
    const app = Fastify();
    registerApi(app, db);
    try {
      const todas = await app.inject({ method: 'GET', url: '/api/stats/totals?period=all' });
      expect(todas.statusCode).toBe(200);
      expect(todas.json()).toMatchObject({ range: { from: null, to: null }, base: { matches: 2 } });
      const junho = await app.inject({ method: 'GET', url: '/api/stats/totals?period=month:2026-06' });
      expect(junho.json()).toMatchObject({
        range: { from: '2026-06-01', to: '2026-07-01' },
        base: { matches: 1, wins: 1 },
      });
    } finally {
      await app.close();
    }
  });
});
