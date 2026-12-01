// server/test/stats-broken-records.test.ts
// Podium revamp ticket (2026-09-26): matchBrokenRecords(db, matchId) — the personal
// records a just-ended match broke or tied, compared against the best value STRICTLY
// BEFORE it (never a snapshot that already folds this match in). Same id/label/rules as
// personalBests (server/test/stats-hud.test.ts already covers personalBests itself) — this
// file only tests the before/after comparison and the two documented edge cases (first
// match of the career, a match the user didn't play).
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { matchBrokenRecords, personalBests } from '../src/stats.js';

function seed(): { db: Db; me: number } {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  const me = Number(
    db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('me','Eu',1,'t','t')").run()
      .lastInsertRowid,
  );
  return { db, me };
}

let seq = 0;

/**
 * A 6-minute, decided match of mine. `rating` is REQUIRED and not defaulted on purpose:
 * `rating`/`ratingLoss` are personal records too (SIMPLE_RECORD_METRICS), so a hidden
 * default that TIES across matches would silently leak a spurious broken/tied entry into
 * every test that isn't about rating — a bug this file's first draft actually hit.
 */
function match(
  db: Db,
  me: number,
  o: {
    started: string; myTeam?: number; myScore: number; theirScore: number; rating: number;
    goals?: number; assists?: number; saves?: number; demos?: number; score?: number;
  },
): number {
  const myTeam = o.myTeam ?? 0;
  const fim = new Date(Date.parse(o.started) + 6 * 60_000).toISOString();
  const t0 = myTeam === 0 ? o.myScore : o.theirScore;
  const t1 = myTeam === 0 ? o.theirScore : o.myScore;
  const id = Number(
    db
      .prepare(
        `INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
         VALUES (?, 1, ?, ?, ?, ?, 'ended')`,
      )
      .run(`g-${seq++}`, o.started, fim, t0, t1).lastInsertRowid,
  );
  db.prepare(
    `INSERT INTO match_players (match_id, player_id, team, goals, assists, saves, demos, score, sfs_nota)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, me, myTeam, o.goals ?? 0, o.assists ?? 0, o.saves ?? 0, o.demos ?? 0, o.score ?? 0, o.rating);
  return id;
}

describe('matchBrokenRecords — the two documented edge cases', () => {
  it('the FIRST match of the career never signals anything (no "before" to compare against)', () => {
    const { db, me } = seed();
    const only = match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 3, theirScore: 1, rating: 9, goals: 2, assists: 1, saves: 3 });
    expect(matchBrokenRecords(db, only)).toEqual([]);
  });

  it('a match the user did not play (no is_me row) signals nothing', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 3, theirScore: 1, rating: 9, goals: 1 }); // baseline, so idx logic isn't trivially "first match"
    // a second match with no match_players row for `me` at all
    const otherId = Number(
      db
        .prepare(
          `INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
           VALUES ('g-nome', 1, '2026-09-02T20:00:00Z', '2026-09-02T20:06:00Z', 2, 1, 'ended')`,
        )
        .run().lastInsertRowid,
    );
    expect(matchBrokenRecords(db, otherId)).toEqual([]);
  });
});

describe('matchBrokenRecords — breaks / ties / nothing', () => {
  // every match below is a LOSS with a strictly lower `rating` than the one before it —
  // neutralizes winStreak (a loss never extends it, see the guard) and rating/ratingLoss
  // (never exceeds an earlier match) so only the metric under test can possibly fire.
  it('breaks 1 record (goals), nothing else moves', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 1, theirScore: 3, rating: 9, goals: 1 });
    const m2 = match(db, me, { started: '2026-09-02T20:00:00Z', myScore: 1, theirScore: 4, rating: 8, goals: 2 });
    expect(matchBrokenRecords(db, m2)).toEqual([
      { id: 'goals', label: 'MAIS GOLS NUMA PARTIDA', previous: 1, value: 2, tied: false },
    ]);
  });

  it('breaks 2 records (goals and assists) in the same match', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 1, theirScore: 3, rating: 9, goals: 1, assists: 1 });
    const m2 = match(db, me, { started: '2026-09-02T20:00:00Z', myScore: 1, theirScore: 4, rating: 8, goals: 2, assists: 3 });
    expect(matchBrokenRecords(db, m2)).toEqual(
      expect.arrayContaining([
        { id: 'goals', label: 'MAIS GOLS NUMA PARTIDA', previous: 1, value: 2, tied: false },
        { id: 'assists', label: 'MAIS ASSISTÊNCIAS', previous: 1, value: 3, tied: false },
      ]),
    );
    expect(matchBrokenRecords(db, m2)).toHaveLength(2);
  });

  it('ties (does not break) an existing record', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 1, theirScore: 3, rating: 9, saves: 2 });
    const m2 = match(db, me, { started: '2026-09-02T20:00:00Z', myScore: 1, theirScore: 4, rating: 8, saves: 2 });
    expect(matchBrokenRecords(db, m2)).toEqual([{ id: 'saves', label: 'MAIS DEFESAS', previous: 2, value: 2, tied: true }]);
  });

  it('breaks nothing (match strictly worse in everything)', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 1, theirScore: 3, rating: 9, goals: 3, assists: 2, saves: 2 });
    const m2 = match(db, me, { started: '2026-09-02T20:00:00Z', myScore: 1, theirScore: 4, rating: 8, goals: 1, assists: 0, saves: 1 });
    expect(matchBrokenRecords(db, m2)).toEqual([]);
  });

  it('no previous record for the id (not the career\'s 1st match, only this metric\'s) does NOT signal — decision 20260927-podio-recorde-de-quem.md #4', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 1, theirScore: 3, rating: 9 }); // no OT ever
    const m2 = match(db, me, { started: '2026-09-02T20:00:00Z', myScore: 1, theirScore: 4, rating: 8 });
    // this match's very first overtime — nothing came before it, so there's nothing to
    // have "beaten": the requirement change is exactly this case (used to signal broken).
    db.prepare('UPDATE matches SET overtime_seconds = 45 WHERE id = ?').run(m2);
    expect(matchBrokenRecords(db, m2)).toEqual([]);
  });
});

describe('matchBrokenRecords — special metrics (not a plain MyMatch field)', () => {
  it('kickoffsWon and goalSpeed (stat_events-derived)', () => {
    const { db, me } = seed();
    const m1 = match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 1, theirScore: 3, rating: 9 });
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'KickoffWon')").run(m1, me);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, metadata) VALUES (?, ?, 'Goal', '{\"goalSpeed\":80}')").run(m1, me);

    const m2 = match(db, me, { started: '2026-09-02T20:00:00Z', myScore: 1, theirScore: 4, rating: 8 });
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'KickoffWon')").run(m2, me);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'KickoffWon')").run(m2, me);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, metadata) VALUES (?, ?, 'Goal', '{\"goalSpeed\":142}')").run(m2, me);

    expect(matchBrokenRecords(db, m2)).toEqual(
      expect.arrayContaining([
        { id: 'kickoffsWon', label: 'MAIS KICKOFFS GANHOS NUMA PARTIDA', previous: 1, value: 2, tied: false },
        { id: 'goalSpeed', label: 'GOL MAIS FORTE', previous: 80, value: 142, tied: false },
      ]),
    );
  });

  it('winStreak: only a WIN extends it, and it is the sequence up to this match, not a per-match stat', () => {
    const { db, me } = seed();
    // ratings strictly decreasing too, so "rating"/"ratingLoss" (wins → ratingLoss stays 0
    // anyway) never sneak an extra entry into the exact-length assertion below.
    match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 3, theirScore: 1, rating: 9 }); // win 1 — first match, no signal
    match(db, me, { started: '2026-09-02T20:00:00Z', myScore: 3, theirScore: 1, rating: 8 }); // win 2 — streak 1 → 2
    const m3 = match(db, me, { started: '2026-09-03T20:00:00Z', myScore: 1, theirScore: 0, rating: 7 }); // win 3 — streak 2 → 3
    expect(matchBrokenRecords(db, m3)).toEqual([
      { id: 'winStreak', label: 'SEQUÊNCIA DE VITÓRIAS', previous: 2, value: 3, tied: false },
    ]);
  });

  it('a loss never signals winStreak, even mid-streak-history', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 3, theirScore: 1, rating: 9 });
    const loss = match(db, me, { started: '2026-09-02T20:00:00Z', myScore: 1, theirScore: 4, rating: 8 });
    expect(matchBrokenRecords(db, loss).find((r) => r.id === 'winStreak')).toBeUndefined();
  });

  it('the FIRST win of a career that only lost does NOT invent "streak record: 1" — the exact case decision 20260927-podio-recorde-de-quem.md #4 names', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 1, theirScore: 3, rating: 9 }); // loss — first match, no signal
    match(db, me, { started: '2026-09-02T20:00:00Z', myScore: 1, theirScore: 4, rating: 8 }); // loss — still 0 wins ever
    const firstWin = match(db, me, { started: '2026-09-03T20:00:00Z', myScore: 1, theirScore: 0, rating: 7 }); // 1st win of the career
    expect(matchBrokenRecords(db, firstWin).find((r) => r.id === 'winStreak')).toBeUndefined();
  });
});

describe('parity — the record the podium signals matches what personalBests shows right after', () => {
  it('the broken id/value/matchId agree with personalBests(db) computed after the match', () => {
    const { db, me } = seed();
    match(db, me, { started: '2026-09-01T20:00:00Z', myScore: 1, theirScore: 3, rating: 9, goals: 1 });
    const m2 = match(db, me, { started: '2026-09-02T20:00:00Z', myScore: 1, theirScore: 4, rating: 8, goals: 2 });

    const broken = matchBrokenRecords(db, m2).find((r) => r.id === 'goals')!;
    const portalBest = personalBests(db).find((b) => b.id === 'goals')!;
    expect(portalBest).toMatchObject({ value: broken.value, matchId: m2 });
  });
});
