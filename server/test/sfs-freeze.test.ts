// server/test/sfs-freeze.test.ts
// The displayed score is the one FROZEN at the whistle
// (match_players.sfs_nota) — the current derivation becomes the fallback for an open
// match / un-backfilled history. This is what keeps sfs_version from being a decorative
// stamp: recalibration changes the config, not the score already shown.
import { describe, expect, it } from 'vitest';
import { freezeMatchNotas, matchNotas, myMatches } from '../src/stats.js';
import { makeRecorder } from './helpers.js';

const PLAYERS = [
  { Name: 'Diego', PrimaryId: 'Steam|1|0', TeamNum: 0, Score: 0 },
  { Name: 'rival', PrimaryId: 'PS4|2|0', TeamNum: 1, Score: 0 },
];

function playFullMatch(guid = 'G-frz') {
  const { db, rec } = makeRecorder();
  rec.handle({ event: 'MatchCreated', data: { MatchGuid: guid } });
  rec.handle({
    event: 'UpdateState',
    data: { MatchGuid: guid, Teams: [{ Score: 0 }, { Score: 0 }], Game: { TimeSeconds: 300 }, Players: PLAYERS },
  });
  rec.handle({
    event: 'StatfeedEvent',
    data: { MatchGuid: guid, EventName: 'Shot', MainTarget: { Name: 'Diego', TeamNum: 0 } },
  });
  rec.handle({
    event: 'GoalScored',
    data: { MatchGuid: guid, GoalSpeed: 90, Scorer: { Name: 'Diego', TeamNum: 0 } },
  });
  rec.handle({
    event: 'UpdateState',
    data: { MatchGuid: guid, Teams: [{ Score: 1 }, { Score: 0 }], Game: { TimeSeconds: 100 }, Players: PLAYERS },
  });
  rec.handle({ event: 'MatchEnded', data: {} });
  db.prepare("UPDATE players SET is_me = 1 WHERE name = 'Diego'").run();
  // the synthetic match lasts ~0ms of wall time; pushes the start back to pass the
  // "real match" gauge (countsAsMatch requires a minimum duration)
  db.prepare('UPDATE matches SET started_at = ? WHERE match_guid = ?')
    .run(new Date(Date.now() - 6 * 60000).toISOString(), guid);
  return { db, rec };
}

describe('Score freezing', () => {
  it('MatchEnded freezes sfs_nota for ALL players, matching the podium score', () => {
    const { db } = playFullMatch();
    const rows = db
      .prepare('SELECT player_id, sfs_nota FROM match_players ORDER BY player_id')
      .all() as { player_id: number; sfs_nota: number | null }[];
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r.sfs_nota).not.toBeNull();
    // the frozen score IS the score derived at closing (same math, same divisor)
    const m = db.prepare('SELECT id, started_at, ended_at FROM matches').get() as
      { id: number; started_at: string; ended_at: string };
    const minutes = (Date.parse(m.ended_at) - Date.parse(m.started_at)) / 60000;
    const derivadas = matchNotas(db, m.id, minutes);
    for (const r of rows) expect(derivadas.get(r.player_id)).toBe(r.sfs_nota);
  });

  it('reads prefer the frozen score: editing sfs_nota changes what myMatches/matchNotas return', () => {
    const { db } = playFullMatch();
    const me = db.prepare('SELECT id FROM players WHERE is_me = 1').get() as { id: number };
    const m = db.prepare('SELECT id FROM matches').get() as { id: number };
    // sentinel: if the read derived from stat_events, 9.9 would never show up
    db.prepare('UPDATE match_players SET sfs_nota = 9.9 WHERE match_id = ? AND player_id = ?')
      .run(m.id, me.id);
    expect(matchNotas(db, m.id, 5).get(me.id)).toBe(9.9);
    expect(myMatches(db).at(-1)!.rating).toBe(9.9);
  });

  it('calling freezeMatchNotas again is the explicit recompute: overwrites the frozen score', () => {
    const { db } = playFullMatch();
    const me = db.prepare('SELECT id FROM players WHERE is_me = 1').get() as { id: number };
    const m = db.prepare('SELECT id, started_at, ended_at FROM matches').get() as
      { id: number; started_at: string; ended_at: string };
    db.prepare('UPDATE match_players SET sfs_nota = 9.9 WHERE match_id = ?').run(m.id);
    const minutes = (Date.parse(m.ended_at) - Date.parse(m.started_at)) / 60000;
    freezeMatchNotas(db, m.id, minutes);
    expect(matchNotas(db, m.id, minutes).get(me.id)).not.toBe(9.9);
  });

  it('forfeit freezes too (counts toward W/L); abandoned does not', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-ff' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-ff', Teams: [{ Score: 3 }, { Score: 0 }], Game: { TimeSeconds: 120 }, Players: PLAYERS },
    });
    // closing without MatchEnded: a new MatchCreated triggers the forfeit/abandoned close
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-2' } });
    const closed = db
      .prepare("SELECT id, ended_reason FROM matches WHERE match_guid = 'G-ff'")
      .get() as { id: number; ended_reason: string | null };
    const notas = db
      .prepare('SELECT sfs_nota FROM match_players WHERE match_id = ?')
      .all(closed.id) as { sfs_nota: number | null }[];
    if (closed.ended_reason === 'forfeit') {
      for (const r of notas) expect(r.sfs_nota).not.toBeNull();
    } else {
      for (const r of notas) expect(r.sfs_nota).toBeNull();
    }
  });
});
