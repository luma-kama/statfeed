// server/test/stats-career-goal-moments.test.ts
// Career goal-moment count: the GOAL screen's
// ordinal ("12th COMEBACK GOAL OF THE CAREER") needs, for `is_me`, how many of my goals
// EVER classify under each shared/goal-moment.ts key. `diffAntes`/`esteveAtras`/
// `leverage` are never persisted (only computed live, on the 'feed' event) — this
// reconstructs them from what IS persisted on every Goal (t0/t1/ot in metadata),
// the same fields recorder.ts#recomputeEverBehind already trusts to rebuild
// `everBehind` on resume.
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { careerGoalMoments } from '../src/stats.js';

function seed(): { db: Db; me: number; opp: number } {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  const me = Number(
    db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('me','Eu',1,'t','t')").run()
      .lastInsertRowid,
  );
  const opp = Number(
    db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('opp','Rival',0,'t','t')").run()
      .lastInsertRowid,
  );
  return { db, me, opp };
}

/** An ended, decided match — always team0 = me, team1 = the opponent, unless said otherwise. */
function match(db: Db, me: number, opp: number, o: { guid: string; t0: number; t1: number; endedAt?: string | null }): number {
  const endedAt = o.endedAt === undefined ? '2026-09-01T20:06:00Z' : o.endedAt;
  const id = Number(
    db
      .prepare(
        `INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
         VALUES (?, 1, '2026-09-01T20:00:00Z', ?, ?, ?, 'ended')`,
      )
      .run(o.guid, endedAt, o.t0, o.t1).lastInsertRowid,
  );
  db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, 0)').run(id, me);
  db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, 1)').run(id, opp);
  return id;
}

/** Records a Goal stat_event with the pre-goal score persisted (t0/t1/ot) — same shape recorder.ts writes. */
function goal(
  db: Db,
  matchId: number,
  playerId: number,
  o: { gameTime: number | null; t0: number; t1: number; overtime?: boolean; noScoreBefore?: boolean },
): void {
  const metadata = o.noScoreBefore ? {} : { t0: o.t0, t1: o.t1, ot: o.overtime ?? false };
  db.prepare('INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (?, ?, \'Goal\', ?, ?)').run(
    matchId, playerId, o.gameTime, JSON.stringify(metadata),
  );
}

describe('careerGoalMoments', () => {
  it('comeback (virada): behind, ties it, then takes the lead — only the 3rd goal is momentoVirada', () => {
    const { db, me, opp } = seed();
    const m = match(db, me, opp, { guid: 'g-virada', t0: 2, t1: 1 });
    goal(db, m, opp, { gameTime: 250, t0: 0, t1: 0 }); // 0-1, I'm behind
    goal(db, m, me, { gameTime: 200, t0: 0, t1: 1 }); // ties it, 1-1 (diffAntes -1 → momentoEmpatou)
    goal(db, m, me, { gameTime: 150, t0: 1, t1: 1 }); // takes the lead, 2-1 (diffAntes 0, esteveAtras → momentoVirada)

    const r = careerGoalMoments(db);
    expect(r.total).toBe(2); // only MY goals
    expect(r.byMoment).toMatchObject({ momentoEmpatou: 1, momentoVirada: 1 });
    expect(r.unclassifiable).toBe(0);
  });

  it('tie (empate): diffAntes -1 clears the gate', () => {
    const { db, me, opp } = seed();
    const m = match(db, me, opp, { guid: 'g-empate', t0: 2, t1: 1 }); // decided later in the match; irrelevant to this one goal
    goal(db, m, opp, { gameTime: 280, t0: 0, t1: 0 }); // 0-1
    goal(db, m, me, { gameTime: 200, t0: 0, t1: 1 }); // 1-1, diffAntes -1 → empata (1.3) × 1.0 = 1.3

    const r = careerGoalMoments(db);
    expect(r.total).toBe(1);
    expect(r.byMoment).toEqual({ momentoEmpatou: 1 });
  });

  it('clutch: diffAntes -2 (reduz1, 1.0) at 25s (relogio 1.25) — leverage exactly 1.25, the gate', () => {
    const { db, me, opp } = seed();
    const m = match(db, me, opp, { guid: 'g-clutch', t0: 1, t1: 2 });
    goal(db, m, me, { gameTime: 25, t0: 0, t1: 2 }); // 0-2 → 1-2, diffAntes -2

    const r = careerGoalMoments(db);
    expect(r.byMoment).toEqual({ momentoClutch: 1 });
  });

  it('overtime: names itself regardless of the clock, capped at 3.0', () => {
    const { db, me, opp } = seed();
    const m = match(db, me, opp, { guid: 'g-ot', t0: 3, t1: 2 });
    goal(db, m, me, { gameTime: 87, t0: 2, t1: 2, overtime: true }); // sudden death, diffAntes 0 → 1.4 × 2.2 capped 3.0

    const r = careerGoalMoments(db);
    expect(r.byMoment).toEqual({ evOvertimeGoal: 1 });
  });

  it("the opponent's goal never counts towards MY total, but still shapes MY esteveAtras", () => {
    const { db, me, opp } = seed();
    const m = match(db, me, opp, { guid: 'g-opp', t0: 2, t1: 1 }); // decided later in the match; irrelevant to this one goal
    goal(db, m, opp, { gameTime: 250, t0: 0, t1: 0 }); // opponent scores, 0-1 — I'm behind, but it's not MY goal
    goal(db, m, me, { gameTime: 200, t0: 0, t1: 1 }); // I tie it, 1-1 (diffAntes -1 → momentoEmpatou)

    const r = careerGoalMoments(db);
    expect(r.total).toBe(1); // only the tying goal is mine
    expect(r.byMoment).toEqual({ momentoEmpatou: 1 });
  });

  it('an open match (no ended_at) does not count, even with goals recorded', () => {
    const { db, me, opp } = seed();
    const m = match(db, me, opp, { guid: 'g-aberta', t0: 1, t1: 0, endedAt: null });
    goal(db, m, me, { gameTime: 200, t0: 0, t1: 0 });

    expect(careerGoalMoments(db).total).toBe(0);
  });

  it('a tied final score (undecided / still-live fragment) does not count', () => {
    const { db, me, opp } = seed();
    const m = match(db, me, opp, { guid: 'g-empate-final', t0: 2, t1: 2 });
    goal(db, m, me, { gameTime: 200, t0: 0, t1: 0 });

    expect(careerGoalMoments(db).total).toBe(0);
  });

  it('a goal with no persisted pre-goal score is counted but marked unclassifiable, never guessed', () => {
    const { db, me, opp } = seed();
    const m = match(db, me, opp, { guid: 'g-antigo', t0: 1, t1: 0 });
    goal(db, m, me, { gameTime: 200, t0: 0, t1: 0, noScoreBefore: true });

    const r = careerGoalMoments(db);
    expect(r.total).toBe(1);
    expect(r.unclassifiable).toBe(1);
    expect(r.byMoment).toEqual({});
    expect(r.unclassifiableReasons).toHaveLength(1);
  });

  it('a goal below the leverage gate or matching no branch is NOT unclassifiable — same "no moment" the live chip shows', () => {
    const { db, me, opp } = seed();
    // diffAntes -5 (deep in "reduzFundo" 0.8) at 200s (relogio 1.0) = 0.8, below the 1.25 gate
    const m = match(db, me, opp, { guid: 'g-sem-momento', t0: 1, t1: 5 });
    goal(db, m, me, { gameTime: 200, t0: 0, t1: 5 });

    const r = careerGoalMoments(db);
    expect(r.total).toBe(1);
    expect(r.unclassifiable).toBe(0);
    expect(r.byMoment).toEqual({});
  });

  it('an empty database returns zeros, not an error', () => {
    const { db } = seed();
    expect(careerGoalMoments(db)).toEqual({ total: 0, byMoment: {}, unclassifiable: 0, unclassifiableReasons: [] });
  });
});
