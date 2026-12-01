// server/test/boot-recover.test.ts
// Approved by the Owner. Match state is built through the REAL path (the actual
// Recorder receiving messages) and the outage is simulated the way it really happens:
// stop calling it. No `MatchEnded`, no `sessionEnded` — which is exactly what's left in
// the database when the power goes out, because the app's only two closers live in the
// memory of the process that died.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { recoverOpenState } from '../src/boot-recover.js';
import { openDb, type Db } from '../src/db.js';
import { countsAsMatch } from '../src/derived.js';
import { Recorder } from '../src/recorder.js';

const GUID = 'G-queda';
const INICIO = '2026-08-28T20:00:00.000Z'; // session and match start yesterday evening
const FIM_RAW = '2026-08-28T20:00:30.000Z'; // the raw's last byte: 30s later — a fragment
const HOJE = '2026-08-29T12:00:00.000Z'; // today's boot, ~16h later

const PLAYERS = [
  { Name: 'Diego', PrimaryId: 'Steam|1|0', TeamNum: 0, Score: 0 },
  { Name: 'rival', PrimaryId: 'PS4|2|0', TeamNum: 1, Score: 0 },
];

/**
 * The database in the state a power outage leaves it: a session with no `disconnected_at`,
 * a match with no `ended_at`, a decided 2-1 score (this is what makes the timestamp
 * dangerous) and a raw whose mtime is the last byte written.
 */
function quedaDeEnergia(mtime = FIM_RAW): { db: Db; rawPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-boot-'));
  const rawPath = path.join(dir, 'session-1.raw.json');
  fs.writeFileSync(rawPath, '');
  fs.utimesSync(rawPath, new Date(mtime), new Date(mtime));

  const db = openDb(':memory:');
  const rec = new Recorder(db, () => INICIO);
  rec.sessionStarted(rawPath);
  rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
  rec.handle({
    event: 'UpdateState',
    data: { MatchGuid: GUID, Teams: [{ Score: 2 }, { Score: 1 }], Game: { TimeSeconds: 120 }, Players: PLAYERS },
  });
  db.prepare("UPDATE players SET is_me = 1 WHERE name = 'Diego'").run();
  // ...and the power goes out. No MatchEnded, no sessionEnded.
  return { db, rawPath };
}


const PARTIDA_TARDE = '2026-08-28T20:10:00.000Z'; // the session's 2nd match starts 10 min later

/**
 * A session with a match that started AFTER it. `mtime` null erases the raw (the
 * timestamp would fall on the SESSION's start); an mtime between 20:00 and 20:10 is the
 * other half of the same defect.
 */
function partidaMaisNovaQueASessao(mtime: string | null): Db {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-boot24-'));
  const rawPath = path.join(dir, 'session-1.raw.json');
  fs.writeFileSync(rawPath, '');

  const db = openDb(':memory:');
  let agora = INICIO;
  const rec = new Recorder(db, () => agora);
  rec.sessionStarted(rawPath); // session at 20:00
  agora = PARTIDA_TARDE; // ...and the match only at 20:10
  rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
  rec.handle({
    event: 'UpdateState',
    data: { MatchGuid: GUID, Teams: [{ Score: 2 }, { Score: 1 }], Game: { TimeSeconds: 120 }, Players: PLAYERS },
  });
  db.prepare("UPDATE players SET is_me = 1 WHERE name = 'Diego'").run();
  if (mtime === null) fs.rmSync(rawPath);
  else fs.utimesSync(rawPath, new Date(mtime), new Date(mtime));
  return db;
}

const sessao = (db: Db) => db.prepare('SELECT disconnected_at AS fim FROM sessions').get() as { fim: string | null };
const partida = (db: Db) =>
  db
    .prepare('SELECT ended_at AS fim, ended_reason AS motivo, result AS resultado, walkover AS wo FROM matches')
    .get() as { fim: string | null; motivo: string | null; resultado: string | null; wo: number | null };

describe('boot-time state sweep', () => {
  it('closes orphaned session and match using the raw\'s mtime — abandoned, and NEVER forfeit', () => {
    const { db } = quedaDeEnergia();
    expect(sessao(db).fim).toBe(null); // the state the outage leaves
    expect(partida(db).fim).toBe(null);

    expect(recoverOpenState(db, () => HOJE)).toEqual({ sessoes: 1, partidas: 1 });

    expect(sessao(db).fim).toBe(FIM_RAW);
    const m = partida(db);
    expect(m.fim).toBe(FIM_RAW);
    expect(m.motivo).toBe('abandoned');
    expect(m.resultado).toBe('abandoned');
    expect(m.wo).toBe(null); // a fragment isn't our own exit: walkover stays NULL

    // and this is the size of the trap: the SAME rule, with `now()`'s timestamp instead of
    // the mtime, would call the same match a forfeit — which counts as a loss in W/L.
    expect(countsAsMatch({ guid: GUID, startedAt: INICIO, endedAt: HOJE, t0: 2, t1: 1 })).toBe(true);
    expect(countsAsMatch({ guid: GUID, startedAt: INICIO, endedAt: FIM_RAW, t0: 2, t1: 1 })).toBe(false);
  });

  it('a future mtime (wrong clock on reboot) falls back to the session start, does not become a forfeit', () => {
    const { db } = quedaDeEnergia('2026-09-05T10:00:00.000Z'); // a week ahead
    recoverOpenState(db, () => HOJE);
    expect(sessao(db).fim).toBe(INICIO); // outside the [start, now] window the mtime doesn't count
    expect(partida(db).motivo).toBe('abandoned');
  });

  it('a missing raw (cleanup, swapped disk) also falls back to the start — nothing is invented', () => {
    const { db, rawPath } = quedaDeEnergia();
    fs.rmSync(rawPath);
    recoverOpenState(db, () => HOJE);
    expect(sessao(db).fim).toBe(INICIO);
    expect(partida(db).motivo).toBe('abandoned');
  });

  it('an already-compressed raw counts the same (compressOne preserves the mtime — R3)', () => {
    const { db, rawPath } = quedaDeEnergia();
    fs.renameSync(rawPath, `${rawPath}.gz`);
    recoverOpenState(db, () => HOJE);
    expect(sessao(db).fim).toBe(FIM_RAW);
  });

  it('idempotent: the second pass finds nothing and changes nothing', () => {
    const { db } = quedaDeEnergia();
    recoverOpenState(db, () => HOJE);
    const depoisDaPrimeira = { s: sessao(db), m: partida(db) };
    expect(recoverOpenState(db, () => HOJE)).toEqual({ sessoes: 0, partidas: 0 });
    expect({ s: sessao(db), m: partida(db) }).toEqual(depoisDaPrimeira);
  });

  it('per-session transaction: a failure midway does not leave a half-closed session', () => {
    const { db } = quedaDeEnergia();
    // a "second outage" at the exact point between closing the match and closing the session
    db.exec(
      "CREATE TRIGGER boom BEFORE UPDATE OF disconnected_at ON sessions BEGIN SELECT RAISE(ABORT, 'segunda queda'); END",
    );
    expect(() => recoverOpenState(db, () => HOJE)).toThrow();
    // without the transaction, the match would end up closed and the session open — a
    // state no path in the product knows how to produce or fix
    expect(partida(db).fim).toBe(null);
    expect(sessao(db).fim).toBe(null);
  });

  // Found in an adversarial review, reproduced during review: the validity window's floor
  // was the SESSION's `connected_at` and applied to all of its matches — the newest one
  // would get an `ended_at` EARLIER than its own `started_at` (−600s with the raw absent,
  // −300s with a 20:05 mtime). It doesn't invent a W/L, but it records an impossible
  // timestamp.
  it.each([
    ['missing raw', null],
    ["raw with an mtime before the match started", '2026-08-28T20:05:00.000Z'],
  ])('a match that started after the session does not end before it starts (%s)', (_caso, mtime) => {
    const db = partidaMaisNovaQueASessao(mtime as string | null);
    recoverOpenState(db, () => HOJE);

    const m = db.prepare('SELECT started_at AS ini, ended_at AS fim, ended_reason AS motivo FROM matches').get() as {
      ini: string;
      fim: string;
      motivo: string;
    };
    expect(Date.parse(m.fim)).toBeGreaterThanOrEqual(Date.parse(m.ini)); // without the fix: −600s / −300s
    expect(m.fim).toBe(PARTIDA_TARDE); // zero duration: the floor is ITS OWN start, not the session's
    expect(m.motivo).toBe('abandoned');

    // ...and the SESSION can't end before the match it contains (found in the same
    // adversarial review). It isn't cosmetic: `raw-files.ts` uses `disconnected_at` as the
    // end of the capture window, and a window that closes too early makes a CONCURRENT
    // capture look like a sequential reconnect — the guard lets through exactly what it
    // exists to block.
    expect(Date.parse(sessao(db).fim!)).toBeGreaterThanOrEqual(Date.parse(m.fim));
  });

  // The timestamp's validity window pins the MTIME, but the per-match floor uses
  // `started_at` — which nothing pins. A clock running ahead when the row was written
  // (and later corrected) would give a FUTURE date in `disconnected_at`, and that's the
  // field `raw-files.ts` uses as the end of the capture window: a window that closes in
  // the future swallows captures that came after it.
  it('a FUTURE started_at does not push the session end into the future', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-boot31-'));
    const rawPath = path.join(dir, 'session-1.raw.json');
    fs.writeFileSync(rawPath, '');
    fs.rmSync(rawPath); // missing raw: the timestamp falls back to the session's start

    const db = openDb(':memory:');
    let agora = INICIO;
    const rec = new Recorder(db, () => agora);
    rec.sessionStarted(rawPath);
    agora = '2026-09-05T10:00:00.000Z'; // clock running a week ahead...
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: GUID, Teams: [{ Score: 2 }, { Score: 1 }], Game: { TimeSeconds: 120 }, Players: PLAYERS },
    });
    db.prepare("UPDATE players SET is_me = 1 WHERE name = 'Diego'").run();

    recoverOpenState(db, () => HOJE); // ...and today's boot, with the clock already correct

    expect(Date.parse(sessao(db).fim!)).toBeLessThanOrEqual(Date.parse(HOJE));
  });
});
