// server/test/sfs-superficies.test.ts
// Percentile in 5pp bands and the verifiable score receipt.
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.js';
import { sfsPercentil, sfsReceipt } from '../src/stats.js';
import { SFS_VERSION } from '../src/statfeed-score-config.js';
import { makeRecorder } from './helpers.js';

const PLAYERS = [
  { Name: 'Diego', PrimaryId: 'Steam|1|0', TeamNum: 0, Score: 0 },
  { Name: 'rival', PrimaryId: 'PS4|2|0', TeamNum: 1, Score: 0 },
];

describe('sfsPercentil', () => {
  it('empty base → undefined (no population, no percentile — never invented)', () => {
    const db = openDb(':memory:');
    expect(sfsPercentil(db, 6.5)).toBeUndefined();
  });

  it('5pp band, never a fake round number; top capped at 95', () => {
    const { db } = makeRecorder(); // a session row already exists (matches FK)
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('x','x','2026-01-01','2026-01-01')").run();
    const insM = db.prepare("INSERT INTO matches (session_id, started_at) VALUES (1,'2026-01-01')");
    const insMp = db.prepare('INSERT INTO match_players (match_id, player_id, team, sfs_nota) VALUES (?, 1, 0, ?)');
    for (let i = 1; i <= 20; i++) {
      const mid = insM.run().lastInsertRowid as number;
      insMp.run(mid, i / 2); // scores 0.5..10
    }
    const meio = sfsPercentil(db, 5.3)!; // 10 of 20 below → 50%
    expect(meio).toEqual({ band: 50, n: 20 });
    const topo = sfsPercentil(db, 11)!; // above all → caps at 95 (never "better than 100%")
    expect(topo.band).toBe(95);
    expect(sfsPercentil(db, 0)!.band).toBe(0);
  });
});

describe('sfsReceipt', () => {
  it('a real match closes with a full receipt: events, denominator, parameters and frozen scores', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-r' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-r', Teams: [{ Score: 0 }, { Score: 0 }], Game: { TimeSeconds: 300 }, Players: PLAYERS },
    });
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G-r', GoalSpeed: 90, Scorer: { Name: 'Diego', TeamNum: 0 } } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-r', Teams: [{ Score: 1 }, { Score: 0 }], Game: { TimeSeconds: 60 }, Players: PLAYERS },
    });
    rec.handle({ event: 'MatchEnded', data: {} });
    const m = db.prepare('SELECT id FROM matches').get() as { id: number };
    const r = sfsReceipt(db, m.id)!;
    expect(r.formato).toBe('sfs-receipt/1');
    expect(r.parametrosVersao).toBe(SFS_VERSION);
    expect(r.parametrosCorrespondemANota).toBe(true); // frozen now, under the current version
    expect((r.denominador as { fonte: string }).fonte).toBe('relogio_de_jogo');
    expect((r.eventos as unknown[]).length).toBeGreaterThan(0);
    const notas = r.notas as { jogador: string; nota: number | null }[];
    expect(notas).toHaveLength(2);
    for (const n of notas) expect(n.nota).not.toBeNull();
  });

  it('nonexistent match → null', () => {
    const db = openDb(':memory:');
    expect(sfsReceipt(db, 999)).toBeNull();
  });
});
