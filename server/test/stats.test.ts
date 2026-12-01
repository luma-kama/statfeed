// server/test/stats.test.ts
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { myMatches, periodStats } from '../src/stats.js';

/** Creates a DB with the "me" player and inserts ready-made matches. */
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

/** Inserts a match "of mine" with a scoreline and stats; returns the match id. */
function match(
  db: Db,
  me: number,
  o: {
    guid?: string | null; started: string; ended: string | null;
    myTeam: number; myScore: number; theirScore: number;
    goals?: number; assists?: number; saves?: number; shots?: number; demos?: number; score?: number;
  },
): number {
  const t0 = o.myTeam === 0 ? o.myScore : o.theirScore;
  const t1 = o.myTeam === 0 ? o.theirScore : o.myScore;
  const id = Number(
    db.prepare(
      'INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (?, 1, ?, ?, ?, ?)',
    ).run(o.guid === undefined ? 'g-' + o.started : o.guid, o.started, o.ended, t0, t1).lastInsertRowid,
  );
  db.prepare(
    'INSERT INTO match_players (match_id, player_id, team, score, goals, assists, saves, shots, demos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(id, me, o.myTeam, o.score ?? 0, o.goals ?? 0, o.assists ?? 0, o.saves ?? 0, o.shots ?? 0, o.demos ?? 0);
  return id;
}

describe('myMatches', () => {
  it('normalizes the outcome from the scoreline and minutes from the wall clock', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-06-01T20:00:00Z', ended: '2026-06-01T20:05:00Z', myTeam: 0, myScore: 3, theirScore: 1, goals: 2, shots: 4 });
    match(db, me, { started: '2026-06-02T20:00:00Z', ended: '2026-06-02T20:06:00Z', myTeam: 1, myScore: 0, theirScore: 2 });
    const ms = myMatches(db);
    expect(ms).toHaveLength(2);
    expect(ms[0].outcome).toBe('win');
    expect(ms[0].minutes).toBe(5);
    expect(ms[0].rating).toBeGreaterThan(0);
    expect(ms[1].outcome).toBe('loss');
  });

  it('excludes fragments: no guid, tied/0-0, no ended_at, too short', () => {
    const { db, me } = seed();
    match(db, me, { guid: null, started: '2026-06-01T20:00:00Z', ended: '2026-06-01T20:05:00Z', myTeam: 0, myScore: 3, theirScore: 1 }); // no guid
    match(db, me, { started: '2026-06-02T20:00:00Z', ended: '2026-06-02T20:00:06Z', myTeam: 0, myScore: 0, theirScore: 0 }); // short 0-0
    match(db, me, { started: '2026-06-03T20:00:00Z', ended: null, myTeam: 0, myScore: 2, theirScore: 1 }); // still in progress
    expect(myMatches(db)).toHaveLength(0);
  });

  it('filters by an [from, to] interval', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-05-15T20:00:00Z', ended: '2026-05-15T20:05:00Z', myTeam: 0, myScore: 2, theirScore: 1 });
    match(db, me, { started: '2026-06-15T20:00:00Z', ended: '2026-06-15T20:05:00Z', myTeam: 0, myScore: 2, theirScore: 1 });
    expect(myMatches(db, { from: '2026-06-01', to: '2026-07-01' })).toHaveLength(1);
  });
});

describe('periodStats', () => {
  it('aggregates W/L, win rate, per-game, and accuracy', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-06-01T20:00:00Z', ended: '2026-06-01T20:05:00Z', myTeam: 0, myScore: 3, theirScore: 1, goals: 2, shots: 4, saves: 1 });
    match(db, me, { started: '2026-06-02T20:00:00Z', ended: '2026-06-02T20:05:00Z', myTeam: 0, myScore: 1, theirScore: 4, goals: 1, shots: 4, saves: 3 });
    const s = periodStats(db);
    expect(s.matches).toBe(2);
    expect(s.wins).toBe(1);
    expect(s.losses).toBe(1);
    expect(s.winRate).toBe(50);
    expect(s.goals).toBe(3);
    expect(s.perGame.goals).toBe(1.5);
    expect(s.shotAccuracy).toBe(37.5); // 3 goals / 8 shots
  });

  it('an empty period returns zeros without breaking', () => {
    const { db } = seed();
    expect(periodStats(db)).toMatchObject({ matches: 0, wins: 0, losses: 0, winRate: 0, avgRating: 0, kickoffsWon: 0 });
  });

  it('sums kickoffsWon from stat_events', () => {
    const { db, me } = seed();
    const m1 = match(db, me, { started: '2026-06-01T20:00:00Z', ended: '2026-06-01T20:05:00Z', myTeam: 0, myScore: 3, theirScore: 1 });
    const m2 = match(db, me, { started: '2026-06-02T20:00:00Z', ended: '2026-06-02T20:05:00Z', myTeam: 0, myScore: 1, theirScore: 0 });
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'KickoffWon')").run(m1, me);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'KickoffWon')").run(m1, me);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'KickoffWon')").run(m2, me);
    expect(periodStats(db).kickoffsWon).toBe(3);
  });
});
