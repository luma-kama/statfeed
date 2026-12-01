// server/test/recorder-players.test.ts
import { describe, expect, it } from 'vitest';
import { makeRecorder } from './helpers.js';

const PLAYERS = [
  { PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0, Score: 412, Goals: 1, Assists: 2, Saves: 3, Shots: 4 },
  { PrimaryId: 'epic:r3', Name: 'R3tro', TeamNum: 1, Score: 530, Goals: 2, Assists: 1, Saves: 1, Shots: 5 },
];

describe('Recorder — players and stats', () => {
  it('upserts the catalog and per-match stats', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({ event: 'UpdateState', data: { Players: PLAYERS } });
    // stats grow on the next UpdateState
    rec.handle({
      event: 'UpdateState',
      data: { Players: [{ ...PLAYERS[0], Goals: 2 }, PLAYERS[1]] },
    });
    const players = db.prepare('SELECT primary_id, name FROM players ORDER BY id').all();
    expect(players).toEqual([
      { primary_id: 'steam:me', name: 'Diego' },
      { primary_id: 'epic:r3', name: 'R3tro' },
    ]);
    const mp = db
      .prepare(
        `SELECT goals, assists FROM match_players mp
         JOIN players p ON p.id = mp.player_id WHERE p.primary_id = 'steam:me'`,
      )
      .get() as { goals: number; assists: number };
    expect(mp.goals).toBe(2); // the last UpdateState wins
    expect(mp.assists).toBe(2);
  });

  it('a nickname change updates name and stores the previous one', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({ event: 'UpdateState', data: { Players: [PLAYERS[1]] } });
    rec.handle({ event: 'MatchEnded', data: {} });
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({
      event: 'UpdateState',
      data: { Players: [{ ...PLAYERS[1], Name: 'R3tro2K' }] },
    });
    const p = db
      .prepare("SELECT name, previous_names FROM players WHERE primary_id = 'epic:r3'")
      .get() as { name: string; previous_names: string };
    expect(p.name).toBe('R3tro2K');
    expect(JSON.parse(p.previous_names)).toContain('R3tro');
  });

  it('the result derives from the "that\'s me" team', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({
      event: 'UpdateState',
      data: { Teams: [{ Score: 1 }, { Score: 3 }], Players: PLAYERS },
    });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT result FROM matches').get() as { result: string };
    expect(m.result).toBe('loss'); // Diego is team 0, lost 1 to 3
  });

  it('with no "that\'s me" the result stays null', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({
      event: 'UpdateState',
      data: { Teams: [{ Score: 1 }, { Score: 3 }], Players: PLAYERS },
    });
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT result FROM matches').get() as { result: string | null };
    expect(m.result).toBeNull();
  });

  it('live includes myRating when "that\'s me" is defined', () => {
    const { db, rec } = makeRecorder();
    const lives: any[] = [];
    rec.on('live', (l) => lives.push(l));
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({ event: 'UpdateState', data: { Players: PLAYERS } });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    rec.handle({ event: 'UpdateState', data: { Players: PLAYERS } });
    expect(lives[0].myRating).toBeNull(); // before "that's me" is set
    // live Statfeed Score: with no accumulated stat_events (only UpdateState), the rating
    // starts from the damped anchor (liveNota(0, ~0min) = 6.5)
    expect(lives[1].myRating).toBe(6.5);
  });

  it('live includes rating (live Statfeed Score) per match player', () => {
    const { rec } = makeRecorder();
    const lives: { players: { primaryId?: string; rating: number | null }[] }[] = [];
    rec.on('live', (l) => lives.push(l));
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({ event: 'UpdateState', data: { Players: PLAYERS } }); // upsert creates match_players
    rec.handle({ event: 'UpdateState', data: { Players: PLAYERS } });
    const players = lives.at(-1)!.players;
    expect(players).toHaveLength(2);
    for (const p of players) {
      // with no accumulated stat_events → starts from the damped anchor (~6.5), but always present and within [0,10]
      expect(typeof p.rating).toBe('number');
      expect(p.rating!).toBeGreaterThanOrEqual(0);
      expect(p.rating!).toBeLessThanOrEqual(10);
    }
  });

  it('match-ended emits scores with per-player Statfeed Score (podium), sorted desc', () => {
    const { db, rec } = makeRecorder();
    const ended: { scores?: { name: string; team: number; rating: number | null }[] }[] = [];
    rec.on('match-ended', (e) => ended.push(e));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-PG' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-PG', Teams: [{ Score: 3 }, { Score: 1 }], Game: { TimeSeconds: 300 }, Players: PLAYERS },
    });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    rec.handle({ event: 'MatchEnded', data: {} });
    const scores = ended.at(-1)!.scores!;
    expect(scores).toHaveLength(2);
    expect(scores.map((s) => s.name).sort()).toEqual(['Diego', 'R3tro']);
    for (const s of scores) expect(typeof s.rating).toBe('number');
    expect(scores[0].rating!).toBeGreaterThanOrEqual(scores[1].rating!); // sorted desc
  });

  it('match-ended enriches scores with individual stats (score/goals/assists/saves/shots/touches/demos)', () => {
    const { db, rec } = makeRecorder();
    // Diego has Demos in the raw and gets 2 touches; R3tro sends no Demos and never
    // touches — both have to come out as 0 (never null/undefined), not just the first.
    const players = [
      { PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0, Score: 412, Goals: 3, Assists: 2, Saves: 1, Shots: 5, Demos: 2 },
      { PrimaryId: 'epic:r3', Name: 'R3tro', TeamNum: 1, Score: 100, Goals: 0, Assists: 0, Saves: 0, Shots: 1 },
    ];
    const ended: { scores?: Record<string, unknown>[] }[] = [];
    rec.on('match-ended', (e) => ended.push(e));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-STATS' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-STATS', Teams: [{ Score: 5 }, { Score: 1 }], Players: players },
    });
    const matchId = (db.prepare("SELECT id FROM matches WHERE match_guid = 'G-STATS'").get() as { id: number }).id;
    const diegoId = (db.prepare("SELECT id FROM players WHERE primary_id = 'steam:me'").get() as { id: number }).id;
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (?, ?, 0, 10, 20)').run(matchId, diegoId);
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (?, ?, 0, 30, 40)').run(matchId, diegoId);
    rec.handle({ event: 'MatchEnded', data: {} });

    const scores = ended.at(-1)!.scores!;
    const diego = scores.find((s) => s.name === 'Diego')!;
    const r3tro = scores.find((s) => s.name === 'R3tro')!;
    expect(diego).toMatchObject({ score: 412, goals: 3, assists: 2, saves: 1, shots: 5, touches: 2, demos: 2 });
    // R3tro: no touch or demolition recorded — 0, not null/undefined.
    expect(r3tro).toMatchObject({ score: 100, goals: 0, assists: 0, saves: 0, shots: 1, touches: 0, demos: 0 });
    for (const s of scores) {
      for (const key of ['score', 'goals', 'assists', 'saves', 'shots', 'touches', 'demos']) {
        expect(typeof s[key]).toBe('number');
      }
    }
    // order intact: still desc by rating (same rule as the previous test)
    expect(scores).toEqual([...scores].sort((a, b) => ((b.rating as number) ?? 0) - ((a.rating as number) ?? 0)));
  });

  it('match-ended marks mvp: true on the player with an MVP stat_event, false on the rest (the "RL MVP" column)', () => {
    const { db, rec } = makeRecorder();
    const ended: { scores?: { name: string; mvp?: boolean }[] }[] = [];
    rec.on('match-ended', (e) => ended.push(e));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-MVP' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-MVP', Teams: [{ Score: 3 }, { Score: 1 }], Players: PLAYERS },
    });
    const matchId = (db.prepare("SELECT id FROM matches WHERE match_guid = 'G-MVP'").get() as { id: number }).id;
    const r3troId = (db.prepare("SELECT id FROM players WHERE primary_id = 'epic:r3'").get() as { id: number }).id;
    // the REAL source of MVP is the statfeed (stat_events), NOT match_players.mvp (always
    // 0 — Players[].MVP never arrives in any raw, per the internal Stats API inventory)
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'MVP')").run(matchId, r3troId);
    rec.handle({ event: 'MatchEnded', data: {} });

    const scores = ended.at(-1)!.scores!;
    expect(scores.find((s) => s.name === 'R3tro')!.mvp).toBe(true);
    expect(scores.find((s) => s.name === 'Diego')!.mvp).toBe(false);
  });

  it('match-ended with no MVP stat_event (forfeit/abandonment/short match) marks everyone false', () => {
    const { rec } = makeRecorder();
    const ended: { scores?: { name: string; mvp?: boolean }[] }[] = [];
    rec.on('match-ended', (e) => ended.push(e));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-NOMVP' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-NOMVP', Teams: [{ Score: 3 }, { Score: 1 }], Players: PLAYERS },
    });
    rec.handle({ event: 'MatchEnded', data: {} });

    const scores = ended.at(-1)!.scores!;
    expect(scores.every((s) => s.mvp === false)).toBe(true);
  });

  it('match-ended with more than one MVP stat_event uses the LAST one (highest id) — duplicated raw', () => {
    const { db, rec } = makeRecorder();
    const ended: { scores?: { name: string; mvp?: boolean }[] }[] = [];
    rec.on('match-ended', (e) => ended.push(e));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-MVP2' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-MVP2', Teams: [{ Score: 3 }, { Score: 1 }], Players: PLAYERS },
    });
    const matchId = (db.prepare("SELECT id FROM matches WHERE match_guid = 'G-MVP2'").get() as { id: number }).id;
    const diegoId = (db.prepare("SELECT id FROM players WHERE primary_id = 'steam:me'").get() as { id: number }).id;
    const r3troId = (db.prepare("SELECT id FROM players WHERE primary_id = 'epic:r3'").get() as { id: number }).id;
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'MVP')").run(matchId, diegoId);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (?, ?, 'MVP')").run(matchId, r3troId);
    rec.handle({ event: 'MatchEnded', data: {} });

    const scores = ended.at(-1)!.scores!;
    expect(scores.find((s) => s.name === 'R3tro')!.mvp).toBe(true); // inserted last
    expect(scores.find((s) => s.name === 'Diego')!.mvp).toBe(false);
  });
});
