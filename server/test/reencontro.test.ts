// server/test/reencontro.test.ts
import { describe, expect, it } from 'vitest';
import { makeRecorder } from './helpers.js';

const ME = { PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0, Score: 100 };
const R3 = { PrimaryId: 'epic:r3', Name: 'R3tro', TeamNum: 1, Score: 200, Goals: 2 };

describe('Reunion detector', () => {
  it('does not emit the first time, emits the second time with history', () => {
    const { db, rec } = makeRecorder();
    const reencontros: any[] = [];
    rec.on('reencontro', (r) => reencontros.push(r));

    // match 1: first time with R3tro — no reunion
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({
      event: 'UpdateState',
      data: { Teams: [{ Score: 2 }, { Score: 4 }], Players: [ME, R3] },
    });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    rec.handle({ event: 'MatchEnded', data: {} });
    expect(reencontros).toHaveLength(0);

    // match 2: R3tro again — reunion!
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-2' } });
    rec.handle({ event: 'UpdateState', data: { Players: [ME, R3] } });
    expect(reencontros).toHaveLength(1);
    const r = reencontros[0];
    expect(r.primaryId).toBe('epic:r3');
    expect(r.name).toBe('R3tro');
    expect(r.encounters).toBe(1);
    expect(r.history[0]).toMatchObject({
      matchGuid: 'G-1',
      team0: 2,
      team1: 4,
      result: 'loss',
      wasAlly: false,
      goals: 2,
    });
  });

  it('a reunion during the intro matches by NAME when the lobby object has no PrimaryId', () => {
    const { db, rec } = makeRecorder();
    const reencontros: any[] = [];
    rec.on('reencontro', (r) => reencontros.push(r));
    // match 1: gets to know 'rival' with a PrimaryId
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'P1' } });
    rec.handle({ event: 'UpdateState', data: { Players: [ME, { PrimaryId: 'epic:rival', Name: 'rival', TeamNum: 1, Score: 100 }] } });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    rec.handle({ event: 'MatchEnded', data: {} });
    reencontros.length = 0;
    // match 2 INTRO: lobby objects with ONLY a Name (no PrimaryId, like real RL)
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'P2' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'P2', Players: [{ Name: 'Diego', TeamNum: 0, Score: 0 }, { Name: 'rival', TeamNum: 1, Score: 0 }] } });
    expect(reencontros).toHaveLength(1);
    expect(reencontros[0].name).toBe('rival');
    expect(reencontros[0].primaryId).toBe('epic:rival'); // PrimaryId recovered from the database
  });

  it('a reunion by name does not duplicate when the PrimaryId arrives in live', () => {
    const { db, rec } = makeRecorder();
    const reencontros: unknown[] = [];
    rec.on('reencontro', (r) => reencontros.push(r));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'P1' } });
    rec.handle({ event: 'UpdateState', data: { Players: [ME, { PrimaryId: 'epic:rival', Name: 'rival', TeamNum: 1 }] } });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    rec.handle({ event: 'MatchEnded', data: {} });
    reencontros.length = 0;
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'P2' } });
    rec.handle({ event: 'UpdateState', data: { Players: [{ Name: 'rival', TeamNum: 1 }] } }); // intro by name
    rec.handle({ event: 'UpdateState', data: { Players: [{ PrimaryId: 'epic:rival', Name: 'rival', TeamNum: 1 }] } }); // live by id
    expect(reencontros).toHaveLength(1);
  });

  it('does not emit twice in the same match', () => {
    const { db, rec } = makeRecorder();
    const reencontros: unknown[] = [];
    rec.on('reencontro', (r) => reencontros.push(r));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({ event: 'UpdateState', data: { Players: [ME, R3] } });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    rec.handle({ event: 'MatchEnded', data: {} });
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-2' } });
    rec.handle({ event: 'UpdateState', data: { Players: [ME, R3] } });
    rec.handle({ event: 'UpdateState', data: { Players: [ME, R3] } });
    expect(reencontros).toHaveLength(1);
  });

  it('I myself do not generate a reunion', () => {
    const { db, rec } = makeRecorder();
    db.prepare(
      "INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('steam:me', 'Diego', 1, 't', 't')",
    ).run();
    const reencontros: unknown[] = [];
    rec.on('reencontro', (r) => reencontros.push(r));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-1' } });
    rec.handle({ event: 'UpdateState', data: { Players: [ME] } });
    rec.handle({ event: 'MatchEnded', data: {} });
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-2' } });
    rec.handle({ event: 'UpdateState', data: { Players: [ME] } });
    expect(reencontros).toHaveLength(0);
  });

  it('a phantom match (null guid, e.g. menu) does not count as a reunion', () => {
    const { db, rec } = makeRecorder();
    const reencontros: unknown[] = [];
    rec.on('reencontro', (r) => reencontros.push(r));
    // a match with no guid — simulates the menu UpdateState that used to create phantoms
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({ event: 'UpdateState', data: { Players: [ME, R3] } });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    rec.handle({ event: 'MatchEnded', data: {} });
    // the next real match with the same players — must NOT reunite
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-REAL' } });
    rec.handle({ event: 'UpdateState', data: { Players: [ME, R3] } });
    expect(reencontros).toHaveLength(0);
  });

  it('UpdateState with no guid and no open match does not create a phantom match', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'UpdateState', data: { Players: [ME, R3] } }); // menu
    expect(db.prepare('SELECT COUNT(*) AS n FROM matches').get()).toEqual({ n: 0 });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-9', Players: [ME, R3] } });
    expect(db.prepare('SELECT COUNT(*) AS n FROM matches').get()).toEqual({ n: 1 });
  });
});
