// server/test/owner-reads.test.ts
// Every "mine" read of the server goes through the match's TITULAR (server/src/owner.ts): with
// two confirmed profiles the product must add up BOTH — and a match where both played counts once.
// The bug these tests guard: a scalar subquery `(SELECT id FROM players WHERE is_me = 1)` doesn't
// fail with two rows, it silently answers for the FIRST one — half of the numbers right, half wrong,
// in the same payload.
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { autoMonths } from '../src/periods.js';
import { addProfile, removeProfile } from '../src/owner.js';
import {
  careerGoalMoments, hudSummary, lastMatchTouches, matchBrokenRecords, matchDetail, matchList, matchTouches, myMatches,
  periodStats, personalBests, playerCatalog, recentMatches, topReencontros, touchProfile, winStreaks,
} from '../src/stats.js';
import { statTotals } from '../src/stat-totals.js';
import { loadTournamentMatches } from '../src/tournament.js';
import { planReclassify } from '../src/backfill.js';

let seq = 0;

class World {
  db: Db = openDb(':memory:');
  ids = new Map<string, number>();
  constructor() {
    this.db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  }
  player(key: string, o: { isMe?: boolean; name?: string; previous?: string[] } = {}): number {
    const r = this.db
      .prepare('INSERT INTO players (primary_id, name, previous_names, is_me, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?)')
      .run(`P|${key}|0`, o.name ?? key, JSON.stringify(o.previous ?? []), o.isMe ? 1 : 0, 't', `2026-10-01T00:00:${String(this.ids.size).padStart(2, '0')}Z`);
    this.ids.set(key, Number(r.lastInsertRowid));
    return Number(r.lastInsertRowid);
  }
  pid = (k: string): string => `P|${k}|0`;
  /** A decided 5-min match on `day` (2026-MM-DD); roster = player key → team. */
  match(day: string, roster: Record<string, 0 | 1>, o: { t0?: number; t1?: number; result?: string | null; reason?: string | null; goals?: Record<string, number>; nota?: number } = {}): number {
    seq += 1;
    const start = new Date(Date.parse(`${day}T12:00:00Z`) + seq * 600_000);
    const end = new Date(start.getTime() + 5 * 60_000);
    const id = Number(
      this.db
        .prepare('INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score, result, ended_reason) VALUES (?, 1, ?, ?, ?, ?, ?, ?)')
        .run(`g${seq}`, start.toISOString(), end.toISOString(), o.t0 ?? 3, o.t1 ?? 1, o.result ?? null, o.reason === undefined ? 'ended' : o.reason).lastInsertRowid,
    );
    for (const [k, team] of Object.entries(roster)) {
      this.db
        .prepare('INSERT INTO match_players (match_id, player_id, team, goals, sfs_nota) VALUES (?, ?, ?, ?, ?)')
        .run(id, this.ids.get(k), team, o.goals?.[k] ?? 0, o.nota ?? 6);
    }
    return id;
  }
  event(matchId: number, key: string, type: string, meta: Record<string, unknown> = {}, gameTime = 100): void {
    this.db
      .prepare('INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (?, ?, ?, ?, ?)')
      .run(matchId, this.ids.get(key), type, gameTime, JSON.stringify(meta));
  }
  touches(matchId: number, key: string, n: number): void {
    for (let i = 0; i < n; i++) {
      const team = (this.db.prepare('SELECT team FROM match_players WHERE match_id = ? AND player_id = ?').get(matchId, this.ids.get(key)) as { team: number }).team;
      this.db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (?, ?, ?, ?, ?)').run(matchId, this.ids.get(key), team, i, i);
    }
  }
  /** Two profiles (a = Steam, e = the second account), a stranger and an opponent. */
  static two(): World {
    const w = new World();
    w.player('a', { isMe: true, name: 'Nick' }); // id 1: the titular when both are in a match
    w.player('e', { isMe: true, name: 'Nick' }); // id 2
    w.player('x');
    w.player('y');
    return w;
  }
}

/** The same three matches, played ALL with profile `a`: the reference for "two profiles add up like one". */
function playedBy(profile: 'a' | 'e', w: World, day: string, t0: number, t1: number): number {
  const m = w.match(day, { [profile]: 0, x: 1 }, { t0, t1, goals: { [profile]: 2 } });
  w.event(m, profile, 'Goal', { goalSpeed: 90, t0: 0, t1: 0 });
  w.event(m, profile, 'Goal', { goalSpeed: 80, t0: 1, t1: 0 });
  w.event(m, profile, 'MVP');
  w.event(m, profile, 'KickoffWon');
  w.event(m, profile, 'KickoffWon');
  w.touches(m, profile, 4);
  return m;
}

describe('D — two profiles in DIFFERENT matches: everything adds up, in the same payload', () => {
  const build = (): { w: World; m1: number; m2: number; m3: number } => {
    const w = World.two();
    const m1 = playedBy('a', w, '2026-09-10', 3, 1); // win
    const m2 = playedBy('a', w, '2026-09-11', 1, 3); // loss
    const m3 = playedBy('e', w, '2026-10-05', 4, 2); // win, only in the second account, in another month
    return { w, m1, m2, m3 };
  };

  it('matches, W/L, goals, MVPs and kickoffs of the period; Goal events and base.goals GROW TOGETHER', () => {
    const { w } = build();
    const s = periodStats(w.db, {});
    expect([s.matches, s.wins, s.losses, s.goals, s.mvps, s.kickoffsWon]).toEqual([3, 2, 1, 6, 3, 6]);
    const t = statTotals(w.db, {});
    expect(t.events.Goal).toBe(6);
    expect(t.events.Goal).toBe(t.base.goals); // the pair that diverged before (833 × 839 on the real database)
    expect(t.events.MVP).toBe(3);
    expect(t.touches.total).toBe(12);
    expect(t.base.matches).toBe(3);
  });

  it('the sum of profiles[].matches equals the period "all" total', async () => {
    const { w } = build();
    const { ownerMe } = await import('../src/owner.js');
    expect(ownerMe(w.db).profiles.map((p) => p.matches)).toEqual([2, 1]);
    expect(ownerMe(w.db).profiles.reduce((s, p) => s + p.matches, 0)).toBe(periodStats(w.db, {}).matches);
  });

  it('months, streak, career goal moments, recents, touches profile and the heatmap orientation include the second account', () => {
    const { w, m3 } = build();
    expect(autoMonths(w.db)).toEqual(['2026-10', '2026-09']);
    expect(winStreaks(w.db).current).toBe(1);
    expect(careerGoalMoments(w.db).total).toBe(6);
    const rec = recentMatches(w.db, 14);
    expect(rec[0].id).toBe(m3);
    expect(rec[0].mvp).toBe(true); // the second account's MVP used to be missed
    expect(rec[0].bestGoal.speed).toBe(90);
    expect(touchProfile(w.db, {}).points).toHaveLength(12);
    expect(lastMatchTouches(w.db)).toMatchObject({ matchId: m3, myTeam: 0 });
    expect(matchTouches(w.db, m3)?.myTeam).toBe(0);
    expect(matchList(w.db, {}).map((r) => r.id)).toHaveLength(3);
  });

  it('records: a match played with the SECOND profile that breaks the kickoff and goal-speed records signals them (the podium)', () => {
    const w = World.two();
    playedBy('a', w, '2026-09-10', 3, 1);
    const m2 = w.match('2026-10-02', { e: 0, x: 1 }, { t0: 3, t1: 1 });
    for (let i = 0; i < 5; i++) w.event(m2, 'e', 'KickoffWon');
    w.event(m2, 'e', 'Goal', { goalSpeed: 120, t0: 0, t1: 0 });
    const ids = matchBrokenRecords(w.db, m2).map((r) => r.id);
    expect(ids).toContain('kickoffsWon');
    expect(ids).toContain('goalSpeed');
  });

  it('personal bests read the titular of each match (the best kickoff match belongs to the second account)', () => {
    const w = World.two();
    playedBy('a', w, '2026-09-10', 3, 1);
    const m2 = w.match('2026-10-02', { e: 0, x: 1 }, { t0: 3, t1: 1 });
    for (let i = 0; i < 5; i++) w.event(m2, 'e', 'KickoffWon');
    const k = personalBests(w.db).find((b) => b.id === 'kickoffsWon');
    expect(k).toMatchObject({ value: 5, matchId: m2 });
  });

  it('top reencounters count the matches of BOTH profiles; the Owner\'s own profiles never show', () => {
    const w = World.two();
    playedBy('a', w, '2026-09-10', 3, 1);
    playedBy('e', w, '2026-10-02', 3, 1);
    const top = topReencontros(w.db, 5);
    expect(top).toEqual([{ name: 'x', n: 2 }]);
    expect(playerCatalog(w.db).map((c) => c.primaryId)).toEqual([w.pid('x')]);
  });

  it('boost is read under the titular\'s name of EACH match (previous_names included)', () => {
    const w = new World();
    w.player('a', { isMe: true, name: 'Old' });
    w.player('e', { isMe: true, name: 'NewNick', previous: ['Ancient'] });
    w.player('x');
    const m1 = w.match('2026-09-10', { a: 0, x: 1 });
    const m2 = w.match('2026-10-02', { e: 0, x: 1 });
    w.db.prepare('UPDATE matches SET aggregates = ? WHERE id = ?').run(JSON.stringify({ possession: [0.5, 0.5], boostSpent: { Old: 100 } }), m1);
    w.db.prepare('UPDATE matches SET aggregates = ? WHERE id = ?').run(JSON.stringify({ possession: [0.5, 0.5], boostSpent: { Ancient: 300 } }), m2);
    expect(statTotals(w.db, {}).boost).toMatchObject({ total: 400, matches: 2 });
  });
});

describe('Case 1 — two profiles in the SAME match: it counts once, through the titular', () => {
  const build = () => {
    const w = World.two();
    // a (team 0) and e (team 1) in the same match: a is the titular (smaller id). a wins 3-1.
    const m = w.match('2026-09-10', { a: 0, e: 1, x: 0, y: 1 }, { t0: 3, t1: 1, goals: { a: 1, e: 1 } });
    w.event(m, 'a', 'Goal', { goalSpeed: 90, t0: 0, t1: 0 });
    w.event(m, 'e', 'Goal', { goalSpeed: 100, t0: 0, t1: 1 });
    w.event(m, 'a', 'KickoffWon');
    w.event(m, 'e', 'KickoffWon');
    w.touches(m, 'a', 3);
    w.touches(m, 'e', 5);
    return { w, m };
  };

  it('one row everywhere, with the titular\'s team, result, events and touches (nobody is counted twice)', () => {
    const { w, m } = build();
    expect(myMatches(w.db).map((r) => [r.id, r.team, r.outcome, r.goals])).toEqual([[m, 0, 'win', 1]]);
    expect(matchList(w.db, {})).toHaveLength(1);
    const t = statTotals(w.db, {});
    expect(t.base.matches).toBe(1);
    expect(t.events.Goal).toBe(1); // only the titular's goal
    expect(t.base.goals).toBe(1);
    expect(t.touches.total).toBe(3);
    expect(careerGoalMoments(w.db).total).toBe(1);
    expect(periodStats(w.db, {}).kickoffsWon).toBe(1);
    expect(autoMonths(w.db)).toEqual(['2026-09']);
    expect(lastMatchTouches(w.db).myTeam).toBe(0);
  });

  it('matchDetail: myPrimaryId is the titular (smaller id); isMe stays on BOTH rows; result is read through the titular', () => {
    const { w, m } = build();
    w.db.prepare("UPDATE matches SET result = 'loss' WHERE id = ?").run(m); // stale stored orientation: the read must not use it
    const d = matchDetail(w.db, m)!;
    expect(d.result).toBe('win'); // a (team 0) won 3-1
    expect(d.myPrimaryId).toBe(w.pid('a'));
    expect(d.myTeam).toBe(0);
    expect(d.players.filter((p) => p.isMe).map((p) => p.primaryId).sort()).toEqual([w.pid('a'), w.pid('e')].sort());
  });

  it('opposite teams (a repro from an adversarial review): the titular wins the argument, and removing it flips the reading while the stored value stays', () => {
    const w = World.two();
    const m = w.match('2026-09-10', { a: 0, e: 1 }, { t0: 3, t1: 1, result: 'win' }); // a (titular) won and the row says win
    expect(matchDetail(w.db, m)).toMatchObject({ result: 'win', myTeam: 0, myPrimaryId: w.pid('a') });
    removeProfile(w.db, w.pid('a'));
    expect(matchDetail(w.db, m)).toMatchObject({ result: 'loss', myTeam: 1, myPrimaryId: w.pid('e') });
    expect((w.db.prepare('SELECT result FROM matches WHERE id = ?').get(m) as { result: string }).result).toBe('win'); // never rewritten
  });

  it('the tournament: ONE row per match, the W.O. enters once (it used to enter twice)', () => {
    const w = World.two();
    w.match('2026-09-10', { a: 0, e: 1 }, { t0: 0, t1: 1, reason: 'forfeit' });
    w.match('2026-09-11', { a: 0, e: 1 }, { t0: 3, t1: 1 });
    const rows = loadTournamentMatches(w.db, '2026-09-01T00:00:00Z');
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.endedReason)).toEqual(['forfeit', 'ended']);
  });
});

describe('matchDetail.result: win/loss is derived on read; the column only says "decided"', () => {
  it('a win/loss row with no titular reads null; abandoned and null pass as they are; a draw-free read follows the titular', () => {
    const w = World.two();
    const mine = w.match('2026-09-10', { a: 0 }, { t0: 3, t1: 1, result: 'loss' }); // stored orientation is stale on purpose
    expect(matchDetail(w.db, mine)?.result).toBe('win'); // derived by the titular and the score, not read from the column
    const orphan = w.match('2026-09-11', { x: 0 }, { t0: 3, t1: 1, result: 'win' });
    expect(matchDetail(w.db, orphan)).toMatchObject({ result: null, myTeam: null, myPrimaryId: null });
    const ab = w.match('2026-09-12', { a: 0 }, { t0: 0, t1: 0, result: 'abandoned', reason: 'abandoned' });
    expect(matchDetail(w.db, ab)?.result).toBe('abandoned');
    const nul = w.match('2026-09-13', { a: 0 }, { t0: 2, t1: 2 });
    expect(matchDetail(w.db, nul)?.result).toBeNull();
  });

  it('a stored win/loss on a TIED score reads null (decided and counts only if the score says so)', () => {
    const w = World.two();
    const m = w.match('2026-09-10', { a: 0, x: 1 }, { t0: 2, t1: 2, result: 'win' });
    expect(matchDetail(w.db, m)?.result).toBeNull();
  });

  it('removing the only profile of a match: detail result/myTeam/myPrimaryId go null with the row still stored (case 3)', () => {
    const w = World.two();
    const m = w.match('2026-09-10', { e: 0, x: 1 }, { t0: 3, t1: 1, result: 'win' });
    expect(matchDetail(w.db, m)).toMatchObject({ result: 'win', myTeam: 0 });
    removeProfile(w.db, w.pid('e'));
    expect(matchDetail(w.db, m)).toMatchObject({ result: null, myTeam: null, myPrimaryId: null });
    expect((w.db.prepare('SELECT result FROM matches WHERE id = ?').get(m) as { result: string }).result).toBe('win');
    // and everything "mine" lets go of it, then gets it back when the profile is added again
    expect(periodStats(w.db, {}).matches).toBe(0);
    addProfile(w.db, w.pid('e'));
    expect(periodStats(w.db, {}).matches).toBe(1);
  });
});

describe('Z — a database with matches and NO Owner: everything "mine" is empty, as today', () => {
  it('every read answers empty and nothing throws', () => {
    const w = new World();
    w.player('x');
    w.player('y');
    const m = w.match('2026-09-10', { x: 0, y: 1 }, { result: 'win' });
    w.event(m, 'x', 'Goal');
    w.touches(m, 'x', 2);
    expect(myMatches(w.db)).toEqual([]);
    expect(periodStats(w.db, {})).toMatchObject({ matches: 0, goals: 0, mvps: 0, kickoffsWon: 0 });
    const t = statTotals(w.db, {});
    expect(t.base.matches).toBe(0);
    expect(t.events).toEqual({});
    expect(t.touches.total).toBe(0);
    expect(matchList(w.db, {})).toEqual([]);
    expect(hudSummary(w.db)).toEqual(hudSummary(new World().db)); // same as a database with no matches at all
    expect(autoMonths(w.db)).toEqual([]);
    expect(careerGoalMoments(w.db).total).toBe(0);
    expect(recentMatches(w.db)).toEqual([]);
    expect(topReencontros(w.db)).toEqual([]);
    expect(touchProfile(w.db, {}).points).toEqual([]);
    expect(winStreaks(w.db).current).toBe(0);
    expect(playerCatalog(w.db)).toEqual([]);
    expect(matchBrokenRecords(w.db, m)).toEqual([]);
    expect(loadTournamentMatches(w.db, '2026-01-01T00:00:00Z')).toEqual([]);
    expect(matchDetail(w.db, m)).toMatchObject({ myTeam: null, myPrimaryId: null, result: null });
    expect(lastMatchTouches(w.db).myTeam).toBeNull();
    expect(matchTouches(w.db, m)?.myTeam).toBeNull();
  });
});

describe('U — ONE profile: the numbers are what they always were', () => {
  it('a single-profile database gives the same figures as the sum above computed by hand', () => {
    const w = new World();
    w.player('a', { isMe: true });
    w.player('x');
    const m = playedBy('a', w, '2026-09-10', 3, 1);
    w.db.prepare("UPDATE matches SET result = 'win' WHERE id = ?").run(m); // what the recorder writes at the whistle
    const s = periodStats(w.db, {});
    expect([s.matches, s.wins, s.goals, s.mvps, s.kickoffsWon]).toEqual([1, 1, 2, 1, 2]);
    expect(statTotals(w.db, {}).touches.total).toBe(4);
    expect(matchDetail(w.db, m)).toMatchObject({ myTeam: 0, myPrimaryId: w.pid('a'), result: 'win' });
  });
});

describe('the tournament keeps its door: without a confirmed profile, zero rows (even for a W.O.)', () => {
  it('zero rows with no Owner; with one, an orphan W.O. still counts for an open run (declared exception)', () => {
    const w = new World();
    w.player('x');
    w.match('2026-09-10', { x: 0 }, { t0: 0, t1: 1, reason: 'forfeit' });
    expect(loadTournamentMatches(w.db, '2026-09-01T00:00:00Z')).toEqual([]);
    w.player('a', { isMe: true });
    // no row of a's in the forfeit match, and still it enters (my own W.O. always eliminates; so does an orphan one — as today)
    expect(loadTournamentMatches(w.db, '2026-09-01T00:00:00Z')).toHaveLength(1);
  });
});

describe('backfill: a legacy line (ended_reason NULL) of the second profile is classified through the titular', () => {
  it('planReclassify derives the W/L of a legacy match of the added profile; fillMissingResults leaves it alone', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'statfeed-bf-'));
    try {
      const w = World.two();
      const m = w.match('2026-09-10', { e: 1, x: 0 }, { t0: 3, t1: 1, reason: null });
      const { fillMissingResults } = await import('../src/owner.js');
      expect(fillMissingResults(w.db, w.ids.get('e')!)).toBe(0); // no ended_reason: left to the backfill
      const plan = planReclassify(w.db, dir); // empty raw folder: the match has no MatchEnded evidence, but "counts as a match" -> forfeit
      const ch = plan.mudancas.find((c) => c.id === m);
      expect(ch).toBeTruthy();
      expect(ch!.result).toBe('loss'); // e was on team 1 and lost 3-1: derived through the titular, not left null
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
