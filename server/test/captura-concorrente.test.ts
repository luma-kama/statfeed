// server/test/captura-concorrente.test.ts
// The capture guard (round 2 of the dedupe-overlapping-raws decision).
//
// This file's fixture pair is the regression test the write-up requires, and it's a PAIR
// on purpose: two OVERLAPPING raws (same guid, nested windows) have to dedupe, and two
// SEQUENTIAL raws (same guid, contiguous windows) have to keep adding up. It's that
// second side that stops the next person from "fixing" this with a content-based
// GROUP BY — which was rejected with a number: it would erase 360 legitimate
// CrossbarHits across 94 clean matches.
//
// The epochs below are from the real sessions in the write-up (s15/s16): s16 is born 15
// minutes INSIDE s15's window and dies before it — concurrent capture, not a reconnect.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { rebuildEvents } from '../src/events-rebuild.js';
import { eachRawFile } from '../src/raw-files.js';

const S15 = 1783268078626; // 16:14:38
const S16 = 1783268994504; // 16:29:54 — dentro de s15
const MIN = 60_000;

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rs-captura-'));
}

function nome(epoch: number): string {
  return `session-${epoch}.raw.json`;
}

/** Writes a raw and, optionally, registers the session that produced it (with the window's end). */
function raw(dir: string, db: Db | null, epoch: number, fimMs: number | null, msgs: object[]): void {
  const file = nome(epoch);
  fs.writeFileSync(
    path.join(dir, file),
    msgs
      .map((m) => JSON.stringify({ Event: (m as { Event: string }).Event, Data: JSON.stringify((m as { Data: object }).Data) }))
      .join(''),
  );
  if (db && fimMs !== null) {
    db.prepare('INSERT INTO sessions (connected_at, disconnected_at, raw_log_path) VALUES (?, ?, ?)').run(
      new Date(epoch).toISOString(),
      new Date(fimMs).toISOString(),
      path.join(dir, file),
    );
  }
}

/** The whole match: 1 goal + 1 save. Each concurrent copy records exactly this. */
const PARTIDA = [
  { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
  { Event: 'UpdateState', Data: { MatchGuid: 'G1', Game: { TimeSeconds: 100, Teams: [{ Score: 0 }, { Score: 0 }] }, Players: [] } },
  { Event: 'GoalScored', Data: { MatchGuid: 'G1', GoalTime: 42, Scorer: { Name: 'A', TeamNum: 0 } } },
  { Event: 'StatfeedEvent', Data: { MatchGuid: 'G1', EventName: 'Save', MainTarget: { Name: 'B', TeamNum: 1 } } },
];

function catalogaG1(db: Db): void {
  db.prepare("INSERT INTO sessions (id, connected_at) VALUES (999, '2026-07-05')").run();
  db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 999, '2026-07-05', 'G1')").run();
  db.prepare(
    "INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', ''), (2, 'epic:b', 'B', '', '')",
  ).run();
  db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0), (1, 2, 1)').run();
}

describe('concurrent capture — the pair the write-up requires', () => {
  it('OVERLAPPING: two collectors recording the same match at the same time get in ONCE', () => {
    const db = openDb(':memory:');
    const dir = tmpDir();
    catalogaG1(db);
    raw(dir, db, S15, S15 + 67 * MIN, PARTIDA); // owner: wide window
    raw(dir, db, S16, S16 + 9 * MIN, PARTIDA); // 2nd collector: born and dies INSIDE the owner's window

    rebuildEvents(db, dir);

    const rows = db.prepare('SELECT type FROM stat_events ORDER BY id').all() as { type: string }[];
    // without the guard it's 4 — every stat_event type exactly doubled, which is the
    // signature measured in matches 34, 37, 40 and 45
    expect(rows.map((r) => r.type)).toEqual(['Goal', 'Save']);
  });

  it('SEQUENTIAL: a real reconnect (a new file starts AFTER the previous one ends) keeps adding up', () => {
    const db = openDb(':memory:');
    const dir = tmpDir();
    catalogaG1(db);
    const fim1 = S15 + 5 * MIN;
    raw(dir, db, S15, fim1, PARTIDA.slice(0, 3)); // drops right after the goal
    // 2s later — the collector's retryMs. This is how m10 spreads across SEVEN files.
    raw(dir, db, fim1 + 2000, fim1 + 8 * MIN, [PARTIDA[0], PARTIDA[3]]);

    rebuildEvents(db, dir);

    const rows = db.prepare('SELECT type FROM stat_events ORDER BY id').all() as { type: string }[];
    expect(rows.map((r) => r.type)).toEqual(['Goal', 'Save']); // nothing was lost at the boundary
  });
});

describe('eachRawFile — where the capture window comes from', () => {
  it('an orphaned session (no disconnected_at): the end comes from mtime, and the guard still holds', () => {
    const db = openDb(':memory:');
    const dir = tmpDir();
    raw(dir, null, S15, null, PARTIDA);
    raw(dir, null, S16, null, PARTIDA);
    // this is the timestamp compressOne's utimes preserves when compressing an orphan
    fs.utimesSync(path.join(dir, nome(S15)), new Date(S15), new Date(S15 + 67 * MIN));
    fs.utimesSync(path.join(dir, nome(S16)), new Date(S16), new Date(S16 + 9 * MIN));

    const lidos = [...eachRawFile(db, dir)];
    expect(lidos.map((l) => l.msgs.length)).toEqual([4, 0]); // the concurrent one comes in empty
  });

  it('an mtime much later than the name (a copied, restored file): the guard does NOT weigh in', () => {
    const db = openDb(':memory:');
    const dir = tmpDir();
    raw(dir, null, S15, null, PARTIDA);
    raw(dir, null, S16, null, PARTIDA);
    // today's mtime on a July file: days of "capture" is impossible — the end is
    // unknown, and without a trustworthy end the guard doesn't block anyone
    const lidos = [...eachRawFile(db, dir)];
    expect(lidos.map((l) => l.msgs.length)).toEqual([4, 4]);
  });

  it('the blocked guid takes along the frames that do NOT carry a MatchGuid', () => {
    const db = openDb(':memory:');
    const dir = tmpDir();
    catalogaG1(db);
    raw(dir, db, S15, S15 + 67 * MIN, PARTIDA);
    raw(dir, db, S16, S16 + 9 * MIN, [
      ...PARTIDA,
      { Event: 'GoalReplayStart', Data: {} }, // no MatchGuid: belongs to the blocked match
      { Event: 'MatchDestroyed', Data: {} },
    ]);

    const lidos = [...eachRawFile(db, dir)];
    expect(lidos[1].msgs).toHaveLength(0);
  });

  it('a file with a name outside the pattern stays outside the guard and passes through whole', () => {
    const db = openDb(':memory:');
    const dir = tmpDir();
    raw(dir, db, S15, S15 + 67 * MIN, PARTIDA);
    fs.writeFileSync(
      path.join(dir, 'exportado.raw.json'),
      JSON.stringify({ Event: 'MatchCreated', Data: '{"MatchGuid":"G1"}' }),
    );

    const total = [...eachRawFile(db, dir)].reduce((n, l) => n + l.msgs.length, 0);
    expect(total).toBe(5);
  });
});
