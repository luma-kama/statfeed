// server/test/sfs-modo-variante.test.ts
// SFS-2.2, a BLOCKING condition for this rollout: CenterBall/ClearBall don't count
// toward the score in a variant-mode match (found in match 395:
// BreakoutDamage, 110 clears/37 centers in 5 min — the detector was calibrated in soccar).
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.js';
import { loadSfsEvents, matchRawImpact } from '../src/stats.js';

/** Builds a minimal match with hand-fed stat_events (without going through the recorder —
 *  the test's target is the filter in loadSfsEvents, not the score-delta detector). */
function seedMatch(db: ReturnType<typeof openDb>, events: { type: string; playerId: number | null }[]): number {
  const now = new Date().toISOString();
  db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, ?)").run(now);
  const matchId = db
    .prepare(
      `INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
       VALUES ('g1', 1, ?, ?, 3, 0, 'ended')`,
    )
    .run(now, now).lastInsertRowid as number;
  db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'p1', 'A', ?, ?)").run(now, now);
  db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, 1, 0)').run(matchId);
  const ins = db.prepare('INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (?, ?, ?, 100, ?)');
  for (const e of events) ins.run(matchId, e.playerId, e.type, JSON.stringify({ t0: 0, t1: 0 }));
  return matchId;
}

describe('variant-mode filter (CenterBall/ClearBall out of the raw total)', () => {
  it('NORMAL match: CenterBall/ClearBall count normally', () => {
    const db = openDb(':memory:');
    const matchId = seedMatch(db, [
      { type: 'CenterBall', playerId: 1 },
      { type: 'ClearBall', playerId: 1 },
      { type: 'Goal', playerId: 1 },
    ]);
    const { events } = loadSfsEvents(db, matchId);
    expect(events.map((e) => e.type).sort()).toEqual(['CenterBall', 'ClearBall', 'Goal']);
  });

  it('match with BreakoutDamage: CenterBall/ClearBall vanish from the raw total, the rest stays', () => {
    const db = openDb(':memory:');
    const matchId = seedMatch(db, [
      { type: 'BreakoutDamage', playerId: 1 },
      { type: 'CenterBall', playerId: 1 },
      { type: 'CenterBall', playerId: 1 },
      { type: 'ClearBall', playerId: 1 },
      { type: 'Goal', playerId: 1 },
      { type: 'KickoffWon', playerId: 1 },
    ]);
    const { events } = loadSfsEvents(db, matchId);
    expect(events.map((e) => e.type).sort()).toEqual(['BreakoutDamage', 'Goal', 'KickoffWon']);
    // reflects in the RAW total (accumulateRaw via matchRawImpact) — the ticket's acceptance criterion
    const raw = matchRawImpact(db, matchId);
    const bruto = raw.get(1) ?? 0;
    // only the Goal (tie, clock>120 → leverage 1.4) and KickoffWon (bare base) remain
    expect(bruto).toBeGreaterThan(0);
    expect(bruto).toBeLessThan(1000); // nowhere near what 2 CenterBall + 1 ClearBall would inflate it to
  });

  it('BreakoutDamageLarge also flags variant mode', () => {
    const db = openDb(':memory:');
    const matchId = seedMatch(db, [
      { type: 'BreakoutDamageLarge', playerId: 1 },
      { type: 'ClearBall', playerId: 1 },
    ]);
    expect(loadSfsEvents(db, matchId).events).toHaveLength(1);
  });
});
