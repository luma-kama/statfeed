// server/test/recorder-walkover.test.ts
// W.O. taxonomy (approved by the Owner): `matches.walkover` (0/1/NULL) is ONLY an
// informational badge (like "Forfeit" in the list); it does NOT change `ended_reason`
// (the immutability rule, gate 3.1) or the W/L count (the Owner's explicit decision:
// a walkover win still counts a normal W, a walkover loss still counts a normal L).
// Found: the game ALSO fires MatchEnded on a walkover ("WINNER BY FORFEIT" on screen,
// the database records ended_reason='ended') — our taxonomy used to only call it
// forfeit when someone left WITHOUT a MatchEnded.
// The anchor cases come from a real recorded session (matches 434-439 from the
// production database, read-only): m434 (final clock=5, NORMAL END — the last play was
// an AerialGoal grazing the crossbar 5s before the end) and m439 (clock=0, normal end)
// against m436 (clock=38) and m437 (clock=61), both with a real "WINNER BY FORFEIT" on
// screen.
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.js';
import { Recorder } from '../src/recorder.js';
import { makeRecorder } from './helpers.js';

const PLAYERS = [
  { PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0, Score: 100 },
  { PrimaryId: 'epic:r3', Name: 'R3tro', TeamNum: 1, Score: 100 },
];

describe('Recorder — W.O. taxonomy', () => {
  it('m434-like: MatchEnded with a low final clock (5s) is a NORMAL END — walkover=0', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-434' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-434', Teams: [{ Score: 5 }, { Score: 3 }], Game: { TimeSeconds: 5 }, Players: PLAYERS },
    });
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT walkover, ended_reason FROM matches').get() as { walkover: number | null; ended_reason: string };
    expect(m).toEqual({ walkover: 0, ended_reason: 'ended' });
  });

  it('m439-like: MatchEnded at the exact clock (0s) is a NORMAL END — walkover=0', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-439' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-439', Teams: [{ Score: 2 }, { Score: 3 }], Game: { TimeSeconds: 0 }, Players: PLAYERS },
    });
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT walkover FROM matches').get() as { walkover: number | null };
    expect(m.walkover).toBe(0);
  });

  it('the exact threshold: clock=5 is normal, clock=6 is already a W.O.', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-EDGE' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-EDGE', Teams: [{ Score: 2 }, { Score: 1 }], Game: { TimeSeconds: 6 }, Players: PLAYERS },
    });
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT walkover FROM matches').get() as { walkover: number | null };
    expect(m.walkover).toBe(1);
  });

  it('m436-like: MatchEnded with 38s still on the clock is a REAL W.O. — walkover=1, ended_reason stays "ended"', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-436' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-436', Teams: [{ Score: 3 }, { Score: 1 }], Game: { TimeSeconds: 38 }, Players: PLAYERS },
    });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT walkover, ended_reason, result FROM matches').get() as
      { walkover: number | null; ended_reason: string; result: string };
    // ended_reason does NOT change (the immutability gate) — only the new badge shows up
    expect(m).toEqual({ walkover: 1, ended_reason: 'ended', result: 'win' });
  });

  it('m437-like: 61s on the clock is also a W.O. — walkover=1', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-437' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-437', Teams: [{ Score: 3 }, { Score: 1 }], Game: { TimeSeconds: 61 }, Players: PLAYERS },
    });
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT walkover FROM matches').get() as { walkover: number | null };
    expect(m.walkover).toBe(1);
  });

  it('overtime is never a walkover, even with a high OT clock — the match really played out', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-OT' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-OT', Teams: [{ Score: 2 }, { Score: 2 }], Game: { TimeSeconds: 0 }, Players: PLAYERS },
    });
    rec.handle({
      event: 'UpdateState',
      data: {
        MatchGuid: 'G-OT',
        Teams: [{ Score: 3 }, { Score: 2 }],
        Game: { TimeSeconds: 45, bOvertime: true },
        Players: PLAYERS,
      },
    });
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT walkover, overtime_seconds FROM matches').get() as
      { walkover: number | null; overtime_seconds: number };
    expect(m.walkover).toBe(0);
    expect(m.overtime_seconds).toBe(45);
  });

  it("a tied score at MatchEnded (shouldn't happen without OT, but if it does): walkover=0, never 1", () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-TIE' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-TIE', Teams: [{ Score: 2 }, { Score: 2 }], Game: { TimeSeconds: 120 }, Players: PLAYERS },
    });
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT walkover FROM matches').get() as { walkover: number | null };
    expect(m.walkover).toBe(0);
  });

  it('m435-like: OUR OWN forfeit (we left a decided match) — walkover=0, not NULL (ended_reason already describes the case)', () => {
    const db = openDb(':memory:');
    let t = Date.parse('2026-08-16T23:19:00.000Z');
    const rec = new Recorder(db, () => new Date(t).toISOString());
    rec.sessionStarted('raw.json');
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-435' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-435', Teams: [{ Score: 2 }, { Score: 5 }], Players: PLAYERS },
    });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    t += 5 * 60_000; // decided, > 1min of wall time
    rec.sessionEnded(); // we left — forfeit
    const m = db.prepare("SELECT walkover, ended_reason, result FROM matches WHERE match_guid = 'G-435'").get() as
      { walkover: number | null; ended_reason: string; result: string };
    expect(m).toEqual({ walkover: 0, ended_reason: 'forfeit', result: 'loss' });
  });

  it("an abandoned fragment (no real score): walkover stays NULL — there's nothing to classify", () => {
    const db = openDb(':memory:');
    let t = Date.parse('2026-08-16T23:36:10.000Z');
    const rec = new Recorder(db, () => new Date(t).toISOString());
    rec.sessionStarted('raw.json');
    rec.handle({ event: 'MatchCreated', data: {} }); // no guid: a fragment
    t += 10_000; // joined and left quickly
    rec.sessionEnded();
    const m = db.prepare("SELECT walkover, ended_reason FROM matches").get() as
      { walkover: number | null; ended_reason: string };
    expect(m).toEqual({ walkover: null, ended_reason: 'abandoned' });
  });
});
