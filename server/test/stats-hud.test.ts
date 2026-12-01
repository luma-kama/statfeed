// server/test/stats-hud.test.ts
// The HUD's waiting-screen widgets: the five windows (session/today/7d/30d/all-time).
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { hudSummary, personalBests, winStreaks } from '../src/stats.js';
import { pinTimeZone } from './pin-time-zone.js';

// every instant below is written as a UTC-3 wall-clock time (America/Sao_Paulo): the zone is a precondition, not luck
pinTimeZone('America/Sao_Paulo', 180);

const AGORA = new Date('2026-07-18T21:00:00.000Z'); // 6pm in UTC-3 (America/Sao_Paulo)

function seed(): { db: Db; me: number } {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  const me = Number(
    db
      .prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('me','Eu',1,'t','t')")
      .run().lastInsertRowid,
  );
  return { db, me };
}

/** A 6-minute match of mine, with a scoreline and stats. */
function match(
  db: Db,
  me: number,
  o: { started: string; myTeam: number; myScore: number; theirScore: number; goals?: number; assists?: number; saves?: number; mvp?: boolean },
): number {
  const fim = new Date(Date.parse(o.started) + 6 * 60_000).toISOString();
  const t0 = o.myTeam === 0 ? o.myScore : o.theirScore;
  const t1 = o.myTeam === 0 ? o.theirScore : o.myScore;
  const id = Number(
    db
      .prepare(
        `INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
         VALUES (?, 1, ?, ?, ?, ?, 'ended')`,
      )
      .run('g-' + o.started, o.started, fim, t0, t1).lastInsertRowid,
  );
  db.prepare(
    'INSERT INTO match_players (match_id, player_id, team, goals, assists, saves) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(id, me, o.myTeam, o.goals ?? 0, o.assists ?? 0, o.saves ?? 0);
  if (o.mvp) {
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'MVP')").run(id, me);
  }
  return id;
}

const janela = (db: Db, id: string) => hudSummary(db, AGORA).find((w) => w.id === id)!;

describe('hudSummary', () => {
  it('separates the five windows by date', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-07-18T20:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1, goals: 2, assists: 1, saves: 3, mvp: true }); // today/session
    match(db, me, { started: '2026-07-18T19:00:00.000Z', myTeam: 0, myScore: 1, theirScore: 4, goals: 1 }); // today/session
    match(db, me, { started: '2026-07-16T14:00:00.000Z', myTeam: 1, myScore: 5, theirScore: 2, goals: 3 }); // 7 days
    match(db, me, { started: '2026-06-30T14:00:00.000Z', myTeam: 0, myScore: 2, theirScore: 0, goals: 1 }); // 30 days
    match(db, me, { started: '2025-01-05T14:00:00.000Z', myTeam: 0, myScore: 0, theirScore: 3 }); // only in "all-time"

    expect(janela(db, 'today')).toMatchObject({ matches: 2, wins: 1, losses: 1, goals: 3, assists: 1, saves: 3, mvps: 1 });
    expect(janela(db, 'week')).toMatchObject({ matches: 3, wins: 2, losses: 1, goals: 6 });
    expect(janela(db, 'month')).toMatchObject({ matches: 4, wins: 3, losses: 1 });
    expect(janela(db, 'all')).toMatchObject({ matches: 5, wins: 3, losses: 2, mvps: 1 });
  });

  it('"today" cuts off at LOCAL midnight, not UTC', () => {
    const { db, me } = seed();
    // 07/18 10pm in UTC-3 = 07/19 01:00Z. It's "today" for whoever's playing, even though UTC is already tomorrow.
    const local22h = new Date('2026-07-18T22:00:00');
    const agora = new Date(local22h.getTime() + 30 * 60_000);
    match(db, me, { started: local22h.toISOString(), myTeam: 0, myScore: 4, theirScore: 2 });
    const hoje = hudSummary(db, agora).find((w) => w.id === 'today')!;
    expect(hoje.matches).toBe(1);
  });

  it('does not repeat the session (it\'s the central block, coming from the recorder)', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-07-18T20:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1 });
    expect(hudSummary(db, AGORA).map((w) => w.id)).toEqual(['today', 'week', 'month', 'all']);
  });

  it('with no matches at all, returns zeros instead of dropping the windows', () => {
    const vazio = seed();
    expect(janela(vazio.db, 'today')).toMatchObject({ matches: 0, wins: 0, losses: 0, goals: 0, mvps: 0 });
    expect(janela(vazio.db, 'all').matches).toBe(0);
  });

  it('sparkline series: TODAY per match; 7 DAYS per day with null on days with no game', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-07-18T19:00:00.000Z', myTeam: 0, myScore: 1, theirScore: 4 }); // today, 1st
    match(db, me, { started: '2026-07-18T20:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1 }); // today, 2nd
    match(db, me, { started: '2026-07-16T14:00:00.000Z', myTeam: 1, myScore: 5, theirScore: 2 }); // two days ago

    const hoje = janela(db, 'today');
    expect(hoje.series).toHaveLength(2); // one rating per MATCH, chronological
    expect(hoje.series.every((v) => typeof v === 'number')).toBe(true);

    const semana = janela(db, 'week');
    expect(semana.series).toHaveLength(7); // one point per DAY, oldest → newest
    expect(semana.series[6]).not.toBeNull(); // today (07/18) has an average
    expect(semana.series[4]).not.toBeNull(); // 07/16 has an average
    expect(semana.series[5]).toBeNull(); // 07/17 had no game = a gap, not a made-up value

    expect(janela(db, 'all').series).toEqual([]); // ALL-TIME has no series
  });
});

describe('winStreaks', () => {
  it('finds the longest streak and the current one', () => {
    const { db, me } = seed();
    const v = (dia: number, ganhou: boolean) =>
      match(db, me, {
        started: `2026-07-${String(dia).padStart(2, '0')}T14:00:00.000Z`,
        myTeam: 0,
        myScore: ganhou ? 3 : 1,
        theirScore: ganhou ? 1 : 3,
      });
    // W W W L W W  -> record 3, current 2
    [true, true, true, false, true, true].forEach((g, i) => v(i + 1, g));
    expect(winStreaks(db)).toMatchObject({ current: 2, best: 3, isRecord: false });
    // the record's date is the win that CLOSED the streak of 3 (day 3), not the last match
    expect(winStreaks(db).bestAt).toBe('2026-07-03T14:00:00.000Z');
  });

  it('a current streak that ties the record ALREADY counts as a record', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-07-01T14:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1 });
    match(db, me, { started: '2026-07-02T14:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1 });
    expect(winStreaks(db)).toMatchObject({ current: 2, best: 2, isRecord: true });
  });

  it('a loss resets the current one but preserves the record; with no matches, everything is zero', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-07-01T14:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1 });
    match(db, me, { started: '2026-07-02T14:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1 });
    match(db, me, { started: '2026-07-03T14:00:00.000Z', myTeam: 0, myScore: 0, theirScore: 4 });
    expect(winStreaks(db)).toMatchObject({ current: 0, best: 2, isRecord: false });
    expect(winStreaks(seed().db)).toMatchObject({ current: 0, best: 0, isRecord: false, bestAt: null });
  });
});

describe('personalBests', () => {
  const pego = (db: Db, id: string) => personalBests(db).find((b) => b.id === id);

  it('picks the highest value of each metric and the match where it happened', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-07-01T14:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1, goals: 1, saves: 5 });
    const bomba = match(db, me, {
      started: '2026-07-02T14:00:00.000Z', myTeam: 0, myScore: 6, theirScore: 0, goals: 4, assists: 2, saves: 1,
    });
    expect(pego(db, 'goals')).toMatchObject({ value: 4, display: '4 gols', matchId: bomba });
    expect(pego(db, 'saves')).toMatchObject({ value: 5, display: '5 defesas' });
    expect(pego(db, 'rout')).toMatchObject({ value: 6, display: '+6 de saldo', matchId: bomba });
    expect(pego(db, 'goals')!.at).toBe('2026-07-02T14:00:00.000Z');
  });

  it('a rout only counts in a win (a 6-goal loss doesn\'t become a record)', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-07-01T14:00:00.000Z', myTeam: 0, myScore: 0, theirScore: 6 });
    match(db, me, { started: '2026-07-02T14:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1 });
    expect(pego(db, 'rout')).toMatchObject({ value: 2 });
  });

  it('a zeroed-out metric doesn\'t become a record', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-07-01T14:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1 });
    expect(pego(db, 'goals')).toBeUndefined();
    expect(pego(db, 'demos')).toBeUndefined();
  });

  it('overtime uses the clock\'s peak and formats as mm:ss', () => {
    const { db, me } = seed();
    const id = match(db, me, { started: '2026-07-01T14:00:00.000Z', myTeam: 0, myScore: 4, theirScore: 3 });
    db.prepare('UPDATE matches SET overtime = 1, overtime_seconds = 174 WHERE id = ?').run(id);
    expect(pego(db, 'overtime')).toMatchObject({ value: 174, display: '2:54', matchId: id });
  });

  it('the hardest goal comes from GoalScored\'s metadata, in km/h', () => {
    const { db, me } = seed();
    const id = match(db, me, { started: '2026-07-01T14:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1, goals: 2 });
    for (const v of [88.4, 142.7]) {
      db.prepare("INSERT INTO stat_events (match_id, player_id, type, metadata) VALUES (?, ?, 'Goal', ?)").run(
        id, me, JSON.stringify({ goalSpeed: v }),
      );
    }
    expect(pego(db, 'goalSpeed')).toMatchObject({ value: 142.7, display: '143 km/h' });
  });

  it('record for kickoffs won in a single match', () => {
    const { db, me } = seed();
    const m1 = match(db, me, { started: '2026-07-01T14:00:00.000Z', myTeam: 0, myScore: 3, theirScore: 1 });
    const m2 = match(db, me, { started: '2026-07-02T14:00:00.000Z', myTeam: 0, myScore: 1, theirScore: 0 });
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'KickoffWon')").run(m1, me);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'KickoffWon')").run(m2, me);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'KickoffWon')").run(m2, me);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'KickoffWon')").run(m2, me);
    expect(pego(db, 'kickoffsWon')).toMatchObject({ value: 3, display: '3 kickoffs', matchId: m2 });
  });

  it('an empty database doesn\'t invent a record', () => {
    expect(personalBests(seed().db)).toEqual([]);
  });
});
