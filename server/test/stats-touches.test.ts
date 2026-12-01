// server/test/stats-touches.test.ts — heatmap Phase 2 (per-player + profile)
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { matchTouches, touchProfile } from '../src/stats.js';

function seed(): { db: Db; me: number } {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  const me = Number(
    db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('me','Eu',1,'t','t')").run()
      .lastInsertRowid,
  );
  db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('rival','Rival','t','t')").run();
  return { db, me };
}

describe('matchTouches', () => {
  it('groups touches by player, keeping whoever never touched at an empty list', () => {
    const { db, me } = seed();
    db.prepare(
      "INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (1,'g1',1,'t','t',3,1)",
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, ?, 0)').run(me);
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 2, 1)').run();
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (1, ?, 0, 10, 20)').run(me);
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (1, ?, 0, -5, 40)').run(me);
    // an unresolved-name touch (player_id null) — doesn't show up under any player
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (1, NULL, 1, 0, 0)').run();

    const r = matchTouches(db, 1);
    expect(r).not.toBeNull();
    expect(r!.myTeam).toBe(0);
    const eu = r!.players.find((p) => p.isMe)!;
    const rival = r!.players.find((p) => !p.isMe)!;
    expect(eu.points).toEqual([{ x: 10, y: 20 }, { x: -5, y: 40 }]);
    expect(rival.points).toEqual([]); // the rival never touched — the grid doesn't break
  });

  it('returns null for a nonexistent match', () => {
    const { db } = seed();
    expect(matchTouches(db, 999)).toBeNull();
  });
});

describe('touchProfile', () => {
  it('mirrors Y for matches where I was team 1, so they line up with team 0\'s', () => {
    const { db, me } = seed();
    // match 1: I was team 0 — no mirror
    db.prepare(
      "INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (1,'g1',1,'2026-01-01T00:00:00Z','2026-01-01T00:05:00Z',3,1)",
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, ?, 0)').run(me);
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (1, ?, 0, 100, 1000)').run(me);

    // match 2: I was team 1 — Y mirrors
    db.prepare(
      "INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (2,'g2',1,'2026-01-02T00:00:00Z','2026-01-02T00:05:00Z',1,3)",
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (2, ?, 1)').run(me);
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (2, ?, 1, 200, 2000)').run(me);

    // another player's touch — doesn't enter my profile
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 2, 1)').run();
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (1, 2, 1, -900, -900)').run();

    const r = touchProfile(db);
    expect(r.points).toHaveLength(2);
    expect(r.points).toContainEqual({ team: 0, x: 100, y: 1000 }); // team 0: no change
    expect(r.points).toContainEqual({ team: 0, x: 200, y: -2000 }); // team 1: Y negated
  });

  it('respects the period (Range) via myMatches', () => {
    const { db, me } = seed();
    db.prepare(
      "INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (1,'g1',1,'2026-01-01T00:00:00Z','2026-01-01T00:05:00Z',3,1)",
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, ?, 0)').run(me);
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (1, ?, 0, 1, 1)').run(me);

    expect(touchProfile(db, { from: '2026-06-01' }).points).toEqual([]);
    expect(touchProfile(db, { from: '2025-01-01' }).points).toHaveLength(1);
  });

  it('with no matches, returns empty points', () => {
    const { db } = seed();
    expect(touchProfile(db)).toEqual({ points: [] });
  });
});
