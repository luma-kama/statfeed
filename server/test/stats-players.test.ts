// server/test/stats-players.test.ts
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { playerCatalog, playerDossier } from '../src/stats.js';

function seed(): Db {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('me', 'Eu', 1, 'a', 'z')").run(); // id 1
  db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('r', 'Rival', 'a', 'z')").run(); // id 2
  // two matches with Rival: one as an opponent (I lost), another as an ally (I won)
  const mk = (id: number, t0: number, t1: number, rivalTeam: number) => {
    db.prepare("INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (?, ?, 1, ?, ?, ?, ?)")
      .run(id, 'g' + id, '2026-06-0' + id + 'T20:00:00Z', '2026-06-0' + id + 'T20:05:00Z', t0, t1);
    db.prepare('INSERT INTO match_players (match_id, player_id, team, goals) VALUES (?, 1, 0, 1)').run(id); // me on team 0
    db.prepare('INSERT INTO match_players (match_id, player_id, team, goals) VALUES (?, 2, ?, 2)').run(id, rivalTeam);
  };
  mk(1, 1, 3, 1); // I'm team0, lose 1-3, rival is an opponent (team1)
  mk(2, 4, 2, 0); // I'm team0, win 4-2, rival is an ally (team0)
  return db;
}

describe('playerCatalog', () => {
  it('ranks players faced (excludes me) with counters', () => {
    const cat = playerCatalog(seed(), { minMatches: 1 });
    expect(cat).toHaveLength(1);
    expect(cat[0]).toMatchObject({ name: 'Rival', matchesTogether: 2, asAlly: 1, asOpponent: 1 });
    expect(cat[0].winsWith).toBe(1); // won when an ally
    expect(cat[0].lossesAgainst).toBe(1); // lost when an opponent
  });

  it('respects minMatches', () => {
    expect(playerCatalog(seed(), { minMatches: 3 })).toHaveLength(0);
  });
});

describe('playerDossier', () => {
  it('brings every match in common and the summary', () => {
    const d = playerDossier(seed(), 'r');
    expect(d).not.toBeNull();
    expect(d!.name).toBe('Rival');
    expect(d!.matches).toHaveLength(2);
    expect(d!.summary.matchesTogether).toBe(2);
  });

  // Aug 17 (Players spec): map/rating need to come in the payload for the portal to draw
  // Chip/RsBadge/arenaLabel in the dossier's table (parity with Matches.tsx) — already
  // computed in myMatches, it just wasn't being projected into the return value yet.
  it('every match brings map and rating (already computed in myMatches, no new query)', () => {
    const d = playerDossier(seed(), 'r');
    for (const m of d!.matches) {
      expect(m).toHaveProperty('map');
      expect(typeof m.rating).toBe('number');
    }
  });
});
