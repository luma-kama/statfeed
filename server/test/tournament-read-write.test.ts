// server/test/tournament-read-write.test.ts
// `GET /api/tournament` is a read that WRITES, and the global guard leaves reads alone, so the claim "letting any origin ask
// is harmless" needs its own proof. `tournament.state` records the closure (champion or eliminated) that the player's own
// matches have ALREADY decided: the status, the games played and the final opponent are derived from the matches, never
// chosen by whoever asks. The only thing the asker influences is WHEN `closed_at` is stamped. A read never starts, abandons
// or reopens a run — those are mutations, behind the guard.
import { afterEach, describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';
import type { FastifyInstance } from 'fastify';
import { openDb, type Db } from '../src/db.js';
import { buildServer } from '../src/server.js';
import { startRun } from '../src/tournament.js';

const NO_SKINS_DIR = tmpdir();
const HOST = 'localhost:8123';
const OWN = { host: HOST, origin: `http://${HOST}`, 'sec-fetch-site': 'same-origin' };
const FOREIGN = { host: HOST, origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' };
const START = '2026-08-13T00:00:00Z';

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

function seedMe(db: Db): void {
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  db.prepare("INSERT INTO players (id, primary_id, name, is_me, first_seen, last_seen) VALUES (1, 'me', 'Eu', 1, 't', 't')").run();
}

/** A full match of the player's (team 0): `id`, hour of the day, the scoreline and a named opponent. */
function seedMatch(db: Db, id: number, hour: number, myScore: number, theirScore: number, opponent: string): void {
  db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (?, ?, ?, 't', 't')").run(id + 100, `opp${id}`, opponent);
  const at = (min: number): string => `2026-08-13T${String(hour).padStart(2, '0')}:0${min}:00Z`;
  db.prepare(
    `INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
     VALUES (?, ?, 1, ?, ?, ?, ?, 'ended')`,
  ).run(id, `g${id}`, at(0), at(5), myScore, theirScore);
  db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, 1, 0)').run(id);
  db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, 1)').run(id, id + 100);
}

/** Seven straight wins from START: the fold says champion, with 7 games and "Final Boss" as the last opponent. */
function seedChampion(db: Db): void {
  seedMe(db);
  startRun(db, START);
  for (let i = 1; i <= 5; i++) seedMatch(db, i, i, 3, 1, `Adv ${i}`);
  seedMatch(db, 6, 6, 3, 1, 'Final Boss');
  seedMatch(db, 7, 7, 3, 1, 'Final Boss');
}

/** Lose twice in R1 (the second chance is used on the first loss): the fold says eliminated. */
function seedEliminated(db: Db): void {
  seedMe(db);
  startRun(db, START);
  seedMatch(db, 1, 1, 0, 3, 'Rival A');
  seedMatch(db, 2, 2, 0, 3, 'Rival B');
}

const runs = (db: Db): Record<string, unknown>[] => db.prepare('SELECT * FROM tournament_runs ORDER BY id').all() as Record<string, unknown>[];
/** The rows without the stamp of WHEN they were closed — the one column the asker influences. */
const sansClock = (rows: Record<string, unknown>[]): Record<string, unknown>[] =>
  rows.map((r) => {
    const { closed_at, ...rest } = r;
    void closed_at;
    return rest;
  });

async function build(db: Db): Promise<FastifyInstance> {
  return (app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR }));
}
const get = (a: FastifyInstance, headers: Record<string, string>) => a.inject({ method: 'GET', url: '/api/tournament', headers });

describe('GET /api/tournament: the write is the closure the matches already decided', () => {
  it('a run still in progress is left alone by reads from any origin, as many times as they ask', async () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, new Date().toISOString());
    const before = runs(db);
    expect(before).toHaveLength(1);
    const a = await build(db);

    for (const headers of [OWN, FOREIGN, FOREIGN, OWN]) {
      const res = await get(a, headers);
      expect(res.statusCode).toBe(200);
      expect(res.json().status).toBe('em_andamento');
    }
    expect(runs(db)).toEqual(before); // not one column changed
  });

  it('a run the matches already ended is closed by the first read — to the same result whoever asks; only the stamp of the time differs', async () => {
    const asked: Record<string, { body: Record<string, unknown>; rows: Record<string, unknown>[]; closedAt: unknown }> = {};
    for (const [who, headers] of [['own page', OWN], ['foreign page', FOREIGN]] as const) {
      const db = openDb(':memory:');
      seedChampion(db);
      expect(runs(db)[0]).toMatchObject({ status: 'em_andamento', closed_at: null }); // not closed until someone reads
      const a = await build(db);
      const antes = Date.now();
      const res = await get(a, headers);
      const depois = Date.now();
      await a.close();
      app = undefined;

      const body = res.json() as Record<string, unknown>;
      expect(body).toMatchObject({ status: 'campeao', gamesPlayed: 7, finalOpponent: ['Final Boss'] });
      const rows = runs(db);
      expect(rows).toHaveLength(1); // closed the run that existed; created none
      expect(rows[0]).toMatchObject({ status: 'campeao', games_played: 7 });
      const closedAt = Date.parse(String(rows[0].closed_at));
      expect(closedAt).toBeGreaterThanOrEqual(antes);
      expect(closedAt).toBeLessThanOrEqual(depois);
      asked[who] = { body: { ...body, closedAt: null }, rows: sansClock(rows), closedAt: rows[0].closed_at };
    }
    // the outcome is the matches', not the asker's: everything but the time is identical
    expect(asked['foreign page'].rows).toEqual(asked['own page'].rows);
    expect(asked['foreign page'].body).toEqual(asked['own page'].body);
  });

  it('the same for an elimination: a foreign read writes the elimination the matches decided and nothing else', async () => {
    const db = openDb(':memory:');
    seedEliminated(db);
    const a = await build(db);
    const res = await get(a, FOREIGN);
    expect(res.json()).toMatchObject({ status: 'eliminado', gamesPlayed: 2 });
    expect(runs(db)).toHaveLength(1);
    expect(runs(db)[0]).toMatchObject({ status: 'eliminado', games_played: 2 });
  });

  it('the closure is append-only: a second read, from anywhere, finds it frozen and writes nothing', async () => {
    const db = openDb(':memory:');
    seedChampion(db);
    const a = await build(db);
    await get(a, OWN);
    const closed = runs(db);
    await get(a, FOREIGN);
    await get(a, OWN);
    expect(runs(db)).toEqual(closed); // closed_at included: it is stamped once
  });

  it('a read never starts, abandons or reopens a run', async () => {
    // no run at all: reads create none
    const empty = openDb(':memory:');
    seedMe(empty);
    const a = await build(empty);
    expect((await get(a, FOREIGN)).json().status).toBe('nenhuma');
    expect(runs(empty)).toEqual([]);
    await a.close();
    app = undefined;

    // a run the player abandoned stays abandoned, and a read does not open a new one next to it
    const abandoned = openDb(':memory:');
    seedMe(abandoned);
    startRun(abandoned, START);
    abandoned.prepare("UPDATE tournament_runs SET status = 'abandonada', closed_at = ?, games_played = 0 WHERE id = 1").run('2026-08-13T01:00:00.000Z');
    const before = runs(abandoned);
    const b = await build(abandoned);
    expect((await get(b, FOREIGN)).json().status).toBe('abandonada');
    expect(runs(abandoned)).toEqual(before);
  });
});
