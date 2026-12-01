// server/test/stats-matches.test.ts
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { matchList, matchDetail, matchStyleBadges, myMatches, periodStats, abandonedMatches } from '../src/stats.js';
import { abandonMatch } from '../src/recorder.js';

function seedFull(): { db: Db } {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('me', 'Eu', 1, 't', 't')").run();
  db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('rival', 'Rival', 't', 't')").run();
  db.prepare(
    "INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, map) VALUES (1, 'g1', 1, '2026-06-01T20:00:00Z', '2026-06-01T20:05:00Z', 3, 1, 'DFH')",
  ).run();
  db.prepare('INSERT INTO match_players (match_id, player_id, team, score, goals, assists, saves, shots) VALUES (1, 1, 0, 400, 2, 1, 1, 4)').run();
  db.prepare('INSERT INTO match_players (match_id, player_id, team, score, goals, assists, saves, shots) VALUES (1, 2, 1, 200, 1, 0, 2, 3)').run();
  db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Goal', 250, '{\"goalSpeed\":100}')").run();
  db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 2, 'EpicSave', 200, '{}')").run();
  return { db };
}

describe('matchList', () => {
  it('lists my matches with the outcome and stats', () => {
    const { db } = seedFull();
    const list = matchList(db);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 1, outcome: 'win', myScore: 3, theirScore: 1, goals: 2 });
  });

  it('B2: exposes walkover (NULL by default, a recorded value when it exists)', () => {
    const { db } = seedFull();
    expect(matchList(db)[0].walkover).toBeNull();
    db.prepare('UPDATE matches SET walkover = 1 WHERE id = 1').run();
    expect(matchList(db)[0].walkover).toBe(1);
  });
});

// ── post-crash recovery: the abandoned match shows up, but doesn't count ──────
//
// The fixtures open the match and call `abandonMatch` — the SAME function used by the live
// path and by `boot-recover` — instead of writing `ended_reason` by hand. If the house rule ever
// changes its mind about what a fragment is, these tests follow along instead of fossilizing the assumption.
function abandonada(db: Db, id: number, startedAt: string, segundos: number, placar: [number, number] = [0, 0]): void {
  db.prepare(
    'INSERT INTO matches (id, match_guid, session_id, started_at, team0_score, team1_score, map) VALUES (?, ?, 1, ?, ?, ?, ?)',
  ).run(id, `g${id}`, startedAt, placar[0], placar[1], 'DFH');
  db.prepare('INSERT INTO match_players (match_id, player_id, team, score, goals, assists, saves, shots) VALUES (?, 1, 0, 20, 0, 0, 0, 1)').run(id);
  const fim = new Date(Date.parse(startedAt) + segundos * 1000).toISOString();
  return void abandonMatch(db, id, fim, null);
}

describe('matchList — abandoned match (power outage)', () => {
  it('the 0–0 fragment SHOWS UP in the list — it\'s the case that used to vanish', () => {
    const { db } = seedFull();
    // 40s and a tied scoreline: fails BOTH countsAsMatch criteria, and myMatches's
    // `team0_score != team1_score` wouldn't even let the row out of the SQL.
    abandonada(db, 9, '2026-06-02T20:00:00Z', 40);

    const abandonadaNaLista = matchList(db).find((m) => m.id === 9);
    expect(abandonadaNaLista).toBeDefined();
    expect(abandonadaNaLista).toMatchObject({ outcome: 'abandoned', endedReason: 'abandoned', myScore: 0, theirScore: 0 });
  });

  it('enters no aggregate at all: myMatches and periodStats stay as before', () => {
    const { db } = seedFull();
    const antes = periodStats(db);
    abandonada(db, 9, '2026-06-02T20:00:00Z', 40);

    expect(myMatches(db).map((m) => m.id)).toEqual([1]);
    // the number that matters: 1W–0L stays 1W–0L. The outage didn't become a loss.
    expect(periodStats(db)).toEqual(antes);
  });

  it('enters in chronological order, not stacked at the end of the list', () => {
    const { db } = seedFull(); // match 1 = 06/01
    abandonada(db, 9, '2026-06-02T20:00:00Z', 40); // newer
    abandonada(db, 8, '2026-05-30T20:00:00Z', 40); // older

    expect(matchList(db).map((m) => m.id)).toEqual([9, 1, 8]);
  });

  it('no rating: rating 0 (abandonMatch doesn\'t freeze a rating, and none is derived from a fragment)', () => {
    const { db } = seedFull();
    abandonada(db, 9, '2026-06-02T20:00:00Z', 40);
    expect(matchList(db).find((m) => m.id === 9)!.rating).toBe(0);
  });

  it('disjoint sets: what the rule calls forfeit enters ONCE, through the normal path', () => {
    const { db } = seedFull();
    // 6 min and a decided scoreline: countsAsMatch approves → the rule stamps 'forfeit', not
    // 'abandoned'. If abandonedMatches's SELECT ever starts fishing for "leftovers from
    // countsAsMatch" instead of ended_reason, this match would duplicate in the list.
    abandonada(db, 7, '2026-06-04T20:00:00Z', 360, [3, 1]);

    const ids = matchList(db).map((m) => m.id);
    expect(ids.filter((id) => id === 7)).toHaveLength(1);
    expect(matchList(db).find((m) => m.id === 7)!.endedReason).toBe('forfeit');
    expect(abandonedMatches(db)).toHaveLength(0);
  });

  it('respects the period window like any other row', () => {
    const { db } = seedFull();
    abandonada(db, 9, '2026-06-02T20:00:00Z', 40);
    expect(matchList(db, { from: '2026-06-03T00:00:00Z' }).map((m) => m.id)).toEqual([]);
    expect(matchList(db, { from: '2026-06-02T00:00:00Z' }).map((m) => m.id)).toEqual([9]);
  });
});

describe('matchList — maxDeficit', () => {
  it('sees the loss decided on the final goal (t0/t1 is the scoreline BEFORE the goal)', () => {
    const { db } = seedFull();
    db.prepare(
      "INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, map) VALUES (3, 'g3', 1, '2026-06-03T20:00:00Z', '2026-06-03T20:06:00Z', 1, 2, 'DFH')",
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team, score, goals, assists, saves, shots) VALUES (3, 1, 0, 300, 1, 0, 0, 2)').run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team, score, goals, assists, saves, shots) VALUES (3, 2, 1, 350, 2, 0, 1, 3)').run();
    db.prepare(`INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (3, 1, 'Goal', 250, '{"t0":0,"t1":0}')`).run();
    db.prepare(`INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (3, 2, 'Goal', 150, '{"t0":1,"t1":0}')`).run();
    db.prepare(`INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (3, 2, 'Goal', 20, '{"t0":1,"t1":1}')`).run();

    const row = matchList(db).find((m) => m.id === 3)!;
    expect(row.outcome).toBe('loss');
    expect(row.maxDeficit).toBe(1); // never behind BEFORE any goal — the last one decides
  });

  it('a win with never being behind stays at deficit 0', () => {
    const { db } = seedFull();
    expect(matchList(db).find((m) => m.id === 1)!.maxDeficit).toBe(0);
  });
});

describe('matchDetail', () => {
  it('brings every player and the event timeline', () => {
    const { db } = seedFull();
    const d = matchDetail(db, 1);
    expect(d).not.toBeNull();
    expect(d!.players).toHaveLength(2);
    expect(d!.players.find((p) => p.isMe)?.name).toBe('Eu');
    expect(d!.timeline).toHaveLength(2);
    // truly chronological: RL's clock counts 300→0, so a HIGHER game_time = earlier.
    // (the old assertion expected EpicSave first — it encoded the reversed timeline, D2's bug)
    expect(d!.timeline[0]).toMatchObject({ type: 'Goal' });
  });

  it('orders the timeline: descending clock in regulation time, OT after and ascending', () => {
    const { db } = seedFull();
    // overtime: the clock resets and counts UP; the recorder stamps ot on every event
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Goal', 45, '{\"ot\":true}')").run();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 2, 'EpicSave', 12, '{\"ot\":true}')").run();
    const d = matchDetail(db, 1)!;
    expect(d.timeline.map((e) => [e.type, e.gameTime])).toEqual([
      ['Goal', 250],
      ['EpicSave', 200],
      ['EpicSave', 12],
      ['Goal', 45],
    ]);
  });

  it('returns null for a nonexistent id', () => {
    const { db } = seedFull();
    expect(matchDetail(db, 999)).toBeNull();
  });

  it('exposes match context, per-player rating, and a goal\'s leverage', () => {
    const { db } = seedFull();
    db.prepare(
      `UPDATE matches SET overtime = 1, overtime_seconds = 61, result = 'win', ended_reason = 'ended',
       aggregates = '{"possession":[0.4,0.6],"boostSpent":{"Eu":3135}}' WHERE id = 1`,
    ).run();
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (1, 1, 0, 10, 20)').run();

    const d = matchDetail(db, 1)!;

    expect(d).toMatchObject({
      myTeam: 0, overtime: true, otSeconds: 61, result: 'win', endedReason: 'ended',
      possession: [0.4, 0.6], boostSpent: { Eu: 3135 }, minutes: 5,
    });
    // the rating comes from the same engine as the dashboard/podium — matchDetail used to compute none
    const eu = d.players.find((p) => p.isMe)!;
    expect(eu.rating).toBeGreaterThan(0);
    expect(eu.touches).toBe(1);
    // a goal with 250s remaining at a 0-0 scoreline: tiebreaker (1.4) × clock > 120s (1.0)
    expect(d.timeline.find((e) => e.type === 'Goal')!.leverage).toBeCloseTo(1.4, 2);
    expect(d.timeline.find((e) => e.type === 'EpicSave')!.leverage).toBeUndefined();
  });

  it('B2: walkover travels from matches to matchDetail (NULL by default, unreclassified history)', () => {
    const { db } = seedFull();
    expect(matchDetail(db, 1)!.walkover).toBeNull();
    db.prepare('UPDATE matches SET walkover = 1 WHERE id = 1').run();
    expect(matchDetail(db, 1)!.walkover).toBe(1);
  });

  it('survives a match with no aggregates (a database from before the column existed)', () => {
    const { db } = seedFull();
    const d = matchDetail(db, 1)!;
    expect(d.possession).toBeNull();
    expect(d.boostSpent).toEqual({});
  });

  it('kickoffsWon per player (zero by default, counted from stat_events)', () => {
    const { db } = seedFull();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'KickoffWon', 290, '{}')").run();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'KickoffWon', 100, '{}')").run();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 2, 'KickoffWon', 50, '{}')").run();
    const d = matchDetail(db, 1)!;
    expect(d.players.find((p) => p.isMe)!.kickoffsWon).toBe(2);
    expect(d.players.find((p) => !p.isMe)!.kickoffsWon).toBe(1);
  });
});

describe('matchStyleBadges', () => {
  it('counts style plays per player, excluding base stats', () => {
    const { db } = seedFull();
    // seedFull already records 1 Goal (Eu) and 1 EpicSave (Rival); Goal isn't a style badge
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'FlipReset', 180, '{}')").run();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'FlipReset', 90, '{}')").run();

    const badges = matchStyleBadges(db, 1);

    expect(badges).toContainEqual(expect.objectContaining({ type: 'FlipReset', playerId: 1, playerName: 'Eu', count: 2 }));
    expect(badges).toContainEqual(expect.objectContaining({ type: 'EpicSave', playerId: 2, playerName: 'Rival', count: 1 }));
    expect(badges.some((b) => b.type === 'Goal')).toBe(false);
  });

  it('a match with no style plays returns an empty list', () => {
    const { db } = seedFull();
    // seedFull only has Goal (non-style); no extra inserts, no EpicSave? Check:
    // seedFull records EpicSave too — so we use a fresh match, with no events.
    db.prepare(
      "INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, map) VALUES (2, 'g2', 1, '2026-06-02T20:00:00Z', '2026-06-02T20:05:00Z', 2, 0, 'DFH')",
    ).run();
    expect(matchStyleBadges(db, 2)).toEqual([]);
  });

  it('comes embedded in matchDetail', () => {
    const { db } = seedFull();
    const d = matchDetail(db, 1);
    expect(d!.styleBadges).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'EpicSave', playerName: 'Rival', count: 1 })]));
  });

  it('CrossbarHit splits into two buckets by `side` — offensive/defensive crossbar per player', () => {
    const { db } = seedFull();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'CrossbarHit', 200, '{\"side\":\"offensive\"}')").run();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'CrossbarHit', 150, '{\"side\":\"offensive\"}')").run();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 2, 'CrossbarHit', 100, '{\"side\":\"defensive\"}')").run();
    // history still with no metadata (raw not reprocessed): falls into the generic bucket, doesn't vanish
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 2, 'CrossbarHit', 50, '{}')").run();

    const badges = matchStyleBadges(db, 1);

    expect(badges).toContainEqual(expect.objectContaining({ type: 'CrossbarHitOffensive', playerId: 1, playerName: 'Eu', count: 2 }));
    expect(badges).toContainEqual(expect.objectContaining({ type: 'CrossbarHitDefensive', playerId: 2, playerName: 'Rival', count: 1 }));
    expect(badges).toContainEqual(expect.objectContaining({ type: 'CrossbarHit', playerId: 2, playerName: 'Rival', count: 1 }));
    expect(badges.some((b) => b.type === 'CrossbarHitOffensive' && b.playerId === 2)).toBe(false);
  });
});
