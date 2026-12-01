// server/test/stats-trends.test.ts
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { monthlyBreakdown, ratingSeries, comparePeriods } from '../src/stats.js';

function seed(): Db {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('me', 'Eu', 1, 't', 't')").run();
  let id = 0;
  const mk = (started: string, win: boolean, goals: number) => {
    id++;
    const t0 = win ? 3 : 1, t1 = win ? 1 : 3;
    db.prepare("INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (?, ?, 1, ?, ?, ?, ?)")
      .run(id, 'g' + id, started, started.replace('T20:00', 'T20:05'), t0, t1);
    db.prepare('INSERT INTO match_players (match_id, player_id, team, goals, shots) VALUES (?, 1, 0, ?, 4)').run(id, goals);
  };
  mk('2026-05-10T20:00:00Z', true, 1);
  mk('2026-05-20T20:00:00Z', false, 0);
  mk('2026-06-05T20:00:00Z', true, 2);
  mk('2026-06-15T20:00:00Z', true, 3);
  return db;
}

describe('monthlyBreakdown', () => {
  it('groups by month with W/L and goals/match', () => {
    const mb = monthlyBreakdown(seed());
    expect(mb).toHaveLength(2);
    expect(mb[0]).toMatchObject({ month: '2026-05', wins: 1, losses: 1 });
    expect(mb[1]).toMatchObject({ month: '2026-06', wins: 2, losses: 0 });
    expect(mb[1].perGame.goals).toBe(2.5);
  });
});

describe('ratingSeries', () => {
  it('returns one point per match in chronological order', () => {
    const s = ratingSeries(seed());
    expect(s).toHaveLength(4);
    expect(s[0].startedAt < s[3].startedAt).toBe(true);
    expect(typeof s[0].rating).toBe('number');
  });
});

describe('comparePeriods', () => {
  it('returns A, B, and the deltas', () => {
    const c = comparePeriods(seed(), { from: '2026-05-01', to: '2026-06-01' }, { from: '2026-06-01', to: '2026-07-01' });
    expect(c.a.matches).toBe(2);
    expect(c.b.matches).toBe(2);
    expect(c.delta.winRate).toBe(c.b.winRate - c.a.winRate);
  });
});
