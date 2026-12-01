// server/test/recorder.test.ts
import { describe, expect, it } from 'vitest';
import { makeRecorder } from './helpers.js';
import { openDb } from '../src/db.js';
import { Recorder } from '../src/recorder.js';
import { SFS_VERSION } from '../src/statfeed-score-config.js';

const PLAYERS = [
  { PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0, Score: 412, Goals: 1, Assists: 2, Saves: 3, Shots: 4 },
  { PrimaryId: 'epic:r3', Name: 'R3tro', TeamNum: 1, Score: 530, Goals: 2, Assists: 1, Saves: 1, Shots: 5 },
];

describe('Recorder — lifecycle', () => {
  it('MatchCreated opens the match; MatchEnded closes it with the score', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-1', Teams: [{ Score: 2 }, { Score: 3 }], Game: { TimeSeconds: 280 }, Players: PLAYERS },
    });
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT * FROM matches').get() as Record<string, unknown>;
    expect(m.match_guid).toBe('G-1');
    expect(m.team0_score).toBe(2);
    expect(m.team1_score).toBe(3);
    expect(m.ended_at).toBeTruthy();
    expect(m.duration_seconds).toBe(280);
    // blocking-governance timestamp: the version in effect at CLOSING, not the one from
    // whenever someone reads it later — a future recompute can't retcon this.
    expect(m.sfs_version).toBe(SFS_VERSION);
    // with no OT, game seconds = 300 − final clock (280 → 20s consumed)
    expect(m.game_seconds).toBe(20);
  });

  it('with overtime, game_seconds = 300 (full regulation) + the OT peak', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-ot' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-ot', Teams: [{ Score: 2 }, { Score: 2 }], Game: { TimeSeconds: 0 }, Players: PLAYERS },
    });
    rec.handle({
      event: 'UpdateState',
      data: {
        MatchGuid: 'G-ot',
        Teams: [{ Score: 3 }, { Score: 2 }],
        Game: { TimeSeconds: 17, bOvertime: true },
        Players: PLAYERS,
      },
    });
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT game_seconds, overtime_seconds FROM matches').get() as
      { game_seconds: number; overtime_seconds: number };
    expect(m.overtime_seconds).toBe(17);
    expect(m.game_seconds).toBe(317); // 300 (full regulation) + 17 (the OT peak)
  });

  it('live stat_events gain a wall_clock; rebuild leaves it NULL (see events-rebuild.test.ts)', () => {
    const { db, rec } = makeRecorder();
    const before = Date.now();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-wc' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-wc', Teams: [{ Score: 0 }, { Score: 0 }], Game: { TimeSeconds: 300 }, Players: PLAYERS },
    });
    rec.handle({
      event: 'StatfeedEvent',
      data: { MatchGuid: 'G-wc', EventName: 'Shot', MainTarget: { Name: 'Diego', TeamNum: 0 } },
    });
    const row = db.prepare("SELECT wall_clock FROM stat_events WHERE type = 'Shot'").get() as { wall_clock: number };
    expect(row.wall_clock).toBeGreaterThanOrEqual(before);
    expect(row.wall_clock).toBeLessThanOrEqual(Date.now());
  });

  it('a match with no MatchEnded ends up abandoned when another one starts', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-2' } });
    const rows = db.prepare('SELECT match_guid, result FROM matches ORDER BY id').all() as {
      match_guid: string;
      result: string | null;
    }[];
    expect(rows[0]).toEqual({ match_guid: 'G-1', result: 'abandoned' });
    expect(rows[1].result).toBeNull();
  });

  it('a session disconnect abandons the open match', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.sessionEnded();
    const m = db.prepare('SELECT result FROM matches').get() as { result: string };
    expect(m.result).toBe('abandoned');
    const s = db.prepare('SELECT disconnected_at FROM sessions').get() as {
      disconnected_at: string | null;
    };
    expect(s.disconnected_at).toBeTruthy();
  });

  it('UpdateState with no MatchCreated opens an implicit match (connected mid-game)', () => {
    const { db, rec } = makeRecorder();
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-9', Players: PLAYERS, Game: { Teams: [{ Score: 2 }, { Score: 1 }] } },
    });
    const m = db.prepare('SELECT match_guid, team0_score AS t0, team1_score AS t1 FROM matches').get() as {
      match_guid: string;
      t0: number;
      t1: number;
    };
    expect(m.match_guid).toBe('G-9');
    // the tick that OPENED the match is also a tick: opening zeroes out the
    // accumulators, but the score it brought can't be lost (it would show 0x0 in the HUD)
    expect([m.t0, m.t1]).toEqual([2, 1]);
  });

  it('a reconnect with the same MatchGuid resumes the same record', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.sessionEnded();
    rec.sessionStarted('raw2.json');
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    const rows = db.prepare('SELECT id, result FROM matches').all();
    expect(rows).toHaveLength(1);
    const m = db.prepare('SELECT result FROM matches').get() as { result: string | null };
    expect(m.result).toBeNull(); // reopened, no longer abandoned
  });

  it('reopening by guid zeroes out ended_at and allows a new close', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({ event: 'MatchEnded', data: {} });
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    let m = db.prepare('SELECT ended_at, result FROM matches').get() as {
      ended_at: string | null;
      result: string | null;
    };
    expect(m.ended_at).toBeNull();
    rec.sessionEnded(); // a second abandonment can't be a silent no-op
    m = db.prepare('SELECT ended_at, result FROM matches').get() as typeof m;
    expect(m.result).toBe('abandoned');
    expect(m.ended_at).toBeTruthy();
  });

  it('a new match\'s status carries newMatch; a reopen does not (preserves the feed on reconnect)', () => {
    const { rec } = makeRecorder();
    const statuses: { phase?: string; newMatch?: boolean }[] = [];
    rec.on('status', (e) => statuses.push(e));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    expect(statuses.at(-1)).toMatchObject({ phase: 'match', newMatch: true });
    rec.sessionEnded();
    rec.sessionStarted('raw2.json');
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    expect(statuses.at(-1)!.phase).toBe('match');
    expect(statuses.at(-1)!.newMatch).toBeUndefined();
  });

  it('MatchInitialized with no guid does not abandon the open match', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({ event: 'MatchInitialized', data: {} });
    expect(db.prepare('SELECT COUNT(*) AS n FROM matches').get()).toEqual({ n: 1 });
  });

  it("status and match-ended emits embed type (the HUD reducer's contract)", () => {
    const { rec } = makeRecorder();
    const events: { type?: string }[] = [];
    rec.on('status', (e) => events.push(e));
    rec.on('match-ended', (e) => events.push(e));
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({ event: 'MatchEnded', data: {} });
    // the podium persists: match-ended stays on screen until the game leaves the podium
    expect(events.at(-1)).toMatchObject({ type: 'match-ended' });
    rec.handle({ event: 'MatchDestroyed', data: {} });
    expect(events.length).toBeGreaterThanOrEqual(3);
    expect(events.every((e) => typeof e.type === 'string')).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'status', phase: 'menu' });
  });

  it('reopening by guid resets the rating\'s clock (myRating does not collapse)', () => {
    const db = openDb(':memory:');
    const rec1 = new Recorder(db);
    rec1.sessionStarted('raw1.json');
    rec1.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec1.handle({ event: 'UpdateState', data: { Players: PLAYERS } });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    rec1.sessionEnded();

    const rec2 = new Recorder(db); // a new process: internal clock zeroed
    rec2.sessionStarted('raw2.json');
    const lives: { myRating: number | null }[] = [];
    rec2.on('live', (l) => lives.push(l));
    rec2.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec2.handle({ event: 'UpdateState', data: { Players: PLAYERS } });
    // the live Statfeed Score starts from the damped anchor (6.5) on reopen; WITHOUT
    // resetting matchStartedAtMs, minutes would explode and the rating would collapse to ~3
    expect(lives[0].myRating).toBe(6.5);
  });

  it('leaving a decided match is a FORFEIT (counts in W/L); a fragment ends up abandoned', () => {
    const db = openDb(':memory:');
    // controlled clock: the real-match rule requires >= 1min of wall time
    let t = Date.parse('2026-07-18T20:00:00.000Z');
    const rec = new Recorder(db, () => new Date(t).toISOString());
    rec.sessionStarted('raw.json');

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-FF' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-FF', Teams: [{ Score: 1 }, { Score: 5 }], Players: PLAYERS },
    });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    t += 6 * 60_000; // six minutes of play and left it at 1x5
    rec.sessionEnded();

    const ff = db.prepare("SELECT result, ended_reason, sfs_version FROM matches WHERE match_guid = 'G-FF'").get();
    expect(ff).toEqual({ result: 'loss', ended_reason: 'forfeit', sfs_version: SFS_VERSION });

    // fragment: joined and left right away, zeroed score — doesn't become a loss
    rec.sessionStarted('raw2.json');
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-NADA' } });
    t += 20_000;
    rec.sessionEnded();
    const frag = db.prepare("SELECT result, ended_reason, sfs_version FROM matches WHERE match_guid = 'G-NADA'").get();
    // unconditional timestamp: abandoned also gets the version stamped — live and backfill
    // can't disagree, even though abandoned never becomes a rating.
    expect(frag).toEqual({ result: 'abandoned', ended_reason: 'abandoned', sfs_version: SFS_VERSION });
  });

  it('a forfeit via Leave Match (no MatchEnded) already emits the session with the loss', () => {
    // Diego's scenario: forfeit and Leave Match BEFORE the Lose animation plays. The game
    // sends MatchDestroyed (not MatchEnded); the match becomes forfeit=loss in the
    // database, but the central scoreboard (state.session via the phase emit) can NOT stay
    // stale until the next match — the idle emit already has to carry the loss.
    const db = openDb(':memory:');
    let t = Date.parse('2026-07-18T20:00:00.000Z');
    const rec = new Recorder(db, () => new Date(t).toISOString());
    rec.sessionStarted('raw.json');

    const phaseEmits: { phase: string; session: { wins: number; losses: number } }[] = [];
    rec.on('phase', (e) => phaseEmits.push(e));

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-FF' } });
    rec.handle({ event: 'RoundStarted', data: {} }); // → live
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-FF', Teams: [{ Score: 1 }, { Score: 5 }], Players: PLAYERS },
    });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    t += 6 * 60_000; // 6 min of play, a decided 1x5 score
    rec.handle({ event: 'MatchDestroyed', data: {} }); // Leave Match

    expect(db.prepare("SELECT result, ended_reason FROM matches WHERE match_guid = 'G-FF'").get()).toEqual({
      result: 'loss',
      ended_reason: 'forfeit',
    });
    const idle = phaseEmits.at(-1)!;
    expect(idle.phase).toBe('idle');
    expect(idle.session).toMatchObject({ wins: 0, losses: 1 }); // used to come back 0D (a stale session)
  });

  it('the podium does not resurrect the closed match (W/L is counted)', () => {
    const { db, rec } = makeRecorder();
    const ended: { session: { wins: number; losses: number } }[] = [];
    rec.on('match-ended', (e) => ended.push(e));
    const state = {
      MatchGuid: 'G-1',
      Teams: [{ Score: 4 }, { Score: 2 }],
      Game: { TimeSeconds: 300 },
      Players: PLAYERS,
    };
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({ event: 'UpdateState', data: state });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    rec.handle({ event: 'MatchEnded', data: {} });
    const fim = db.prepare("SELECT ended_at FROM matches WHERE match_guid = 'G-1'").get() as { ended_at: string };

    // the game sends ~180 PODIUM UpdateStates with the already-finished match's guid,
    // and only then does the next one start — this is where the result used to turn into 'abandoned'
    for (let i = 0; i < 3; i++) rec.handle({ event: 'UpdateState', data: state });
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-2' } });

    const m = db.prepare("SELECT ended_at, result FROM matches WHERE match_guid = 'G-1'").get() as {
      ended_at: string;
      result: string;
    };
    expect(m.result).toBe('win');
    expect(m.ended_at).toBe(fim.ended_at); // closes on MatchEnded, not on the next match
    expect(ended[0].session.wins).toBe(1);
    const orfaos = db.prepare('SELECT COUNT(*) AS n FROM match_players WHERE match_id IS NULL').get() as { n: number };
    expect(orfaos.n).toBe(0);
  });
});
