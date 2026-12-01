// server/test/owner-routes.test.ts
// The /api/me contract: POST ADDS (idempotent), DELETE removes, dismiss is per player,
// "no other account" switches the question off, and the four mutations check Origin and the body type.
import { afterEach, describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { getSetting, isAllowedSettingKey, openDb, type Db } from '../src/db.js';
import { buildServer } from '../src/server.js';
import { hudSummary } from '../src/stats.js';

let app: FastifyInstance;
let dir: string | undefined;
afterEach(async () => {
  await app?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

const A = 'Steam|a|0';
const E = 'Epic|e|0';
const C = 'Epic|c|0';
const X = 'Epic|x|0';

let seq = 0;
function world(): Db {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  const ins = db.prepare('INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES (?, ?, 0, ?, ?)');
  for (const [i, id] of [A, E, C, X].entries()) ins.run(id, id.split('|')[1], 't', `2026-10-01T00:00:0${i}Z`);
  return db;
}
const idOf = (db: Db, pid: string): number => (db.prepare('SELECT id FROM players WHERE primary_id = ?').get(pid) as { id: number }).id;
function match(db: Db, roster: Record<string, number>, o: { t0?: number; t1?: number; result?: string | null; reason?: string | null } = {}): number {
  seq += 1;
  const id = Number(
    db
      .prepare('INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score, result, ended_reason) VALUES (?, 1, ?, ?, ?, ?, ?, ?)')
      .run(`rg${seq}`, `2026-10-01T10:${String(seq % 60).padStart(2, '0')}:00Z`, `2026-10-01T10:${String(seq % 60).padStart(2, '0')}:00Z`.replace('T10', 'T11'), o.t0 ?? 3, o.t1 ?? 1, o.result ?? null, o.reason === undefined ? 'ended' : o.reason).lastInsertRowid,
  );
  for (const [pid, team] of Object.entries(roster)) db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, ?)').run(id, idOf(db, pid), team);
  return id;
}
const NO_SKINS = tmpdir();
const build = async (db: Db, auditFile?: string): Promise<FastifyInstance> =>
  (app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS, auditFile }));
const isMeRows = (db: Db): string[] => (db.prepare('SELECT primary_id AS p FROM players WHERE is_me = 1 ORDER BY id').all() as { p: string }[]).map((r) => r.p);
const post = (url: string, payload: unknown, headers: Record<string, string> = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers });
const get = async (url: string) => (await app.inject({ method: 'GET', url })).json();

describe('Z — no Owner', () => {
  it('GET /api/me gives the empty payload and every "mine" route answers empty, with matches in the database', async () => {
    const db = world();
    match(db, { [A]: 0, [X]: 1 }, { result: 'win' });
    await build(db);
    expect(await get('/api/me')).toEqual({ primaryId: null, name: null, profiles: [], candidates: [], suggestions: 'on', orphanMatches: 0 });
    expect((await get('/api/stats/overview')).stats).toMatchObject({ matches: 0, wins: 0, goals: 0 });
    expect((await get('/api/stats/totals?period=all')).base.matches).toBe(0);
    expect(await get('/api/matches?period=all')).toEqual([]);
    expect((await get('/api/hud/summary')).windows).toEqual(JSON.parse(JSON.stringify(hudSummary(openDb(':memory:')))));
    expect(await get('/api/players')).toEqual([]);
    expect((await app.inject({ method: 'GET', url: '/api/periods' })).statusCode).toBe(200);
    expect((await get('/api/tournament')).status).toBe('nenhuma');
  });
});

describe('POST /api/me ADDS, idempotently', () => {
  it('A then E -> both; A again -> the same; the second account\'s null result is filled (resultsFilled)', async () => {
    const db = world();
    const m = match(db, { [E]: 0, [X]: 1 }, { t0: 2, t1: 0 });
    await build(db);
    const r1 = await post('/api/me', { primaryId: A });
    expect(r1.statusCode).toBe(200);
    expect(r1.json()).toMatchObject({ ok: true, resultsFilled: 0 });
    const r2 = await post('/api/me', { primaryId: E });
    expect(r2.json()).toMatchObject({ ok: true, resultsFilled: 1 });
    expect(r2.json().profiles.map((p: { primaryId: string }) => p.primaryId)).toEqual([A, E]);
    expect((db.prepare('SELECT result FROM matches WHERE id = ?').get(m) as { result: string }).result).toBe('win');
    const r3 = await post('/api/me', { primaryId: A });
    expect(r3.statusCode).toBe(200);
    expect((await get('/api/me')).profiles).toHaveLength(2);
    // compatibility nickname = the profile seen last
    expect((await get('/api/me')).primaryId).toBe(E);
  });

  it('unknown profile: 404 player_not_found; no body / bad body: 400 and nothing changes', async () => {
    const db = world();
    await build(db);
    const r = await post('/api/me', { primaryId: 'Epic|ghost|0' });
    expect(r.statusCode).toBe(404);
    expect(r.json()).toEqual({ error: 'player not found', code: 'player_not_found' });
    expect((await post('/api/me', {})).statusCode).toBe(400);
    expect((await post('/api/me', { primaryId: 42 })).statusCode).toBe(400);
    expect(isMeRows(db)).toEqual([]);
  });

  it('a profile that shared a match with a confirmed one: 409 without confirm, 200 with it; idempotency comes BEFORE the guard', async () => {
    const db = world();
    match(db, { [A]: 0, [C]: 1 });
    await build(db);
    await post('/api/me', { primaryId: A });
    const r = await post('/api/me', { primaryId: C });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toMatchObject({ code: 'profile_shares_matches', matches: 1 });
    expect(isMeRows(db)).toEqual([A]);
    expect((await post('/api/me', { primaryId: C, confirm: true })).statusCode).toBe(200);
    // C now shares with a confirmed profile BY DEFINITION: repeating without confirm must be 200, not 409
    expect((await post('/api/me', { primaryId: C })).statusCode).toBe(200);
    expect((await post('/api/me', { primaryId: A })).statusCode).toBe(200);
    expect(isMeRows(db)).toEqual([A, C]);
  });

  it('M — a profile added with one of its matches OPEN: 200, the open match is untouched, and GET already lists it', async () => {
    const db = world();
    const open = match(db, { [E]: 0, [X]: 1 }, { t0: 0, t1: 0, reason: null });
    db.prepare('UPDATE matches SET ended_at = NULL WHERE id = ?').run(open);
    await build(db);
    const r = await post('/api/me', { primaryId: E });
    expect(r.statusCode).toBe(200);
    expect((db.prepare('SELECT result FROM matches WHERE id = ?').get(open) as { result: string | null }).result).toBeNull();
    expect((await get('/api/me')).profiles.map((p: { primaryId: string }) => p.primaryId)).toEqual([E]);
  });
});

describe('DELETE /api/me/:primaryId removes, and rewrites nothing', () => {
  it('the profile leaves, goes to the dismissals, no result changes; the last one gives the zero state', async () => {
    const db = world();
    const m = match(db, { [E]: 0, [X]: 1 }, { t0: 2, t1: 0 });
    await build(db);
    await post('/api/me', { primaryId: A });
    await post('/api/me', { primaryId: E });
    const before = db.prepare('SELECT id, result FROM matches ORDER BY id').all();
    const d = await app.inject({ method: 'DELETE', url: `/api/me/${encodeURIComponent(E)}`, payload: {} });
    expect(d.statusCode).toBe(200);
    expect(d.json().profiles.map((p: { primaryId: string }) => p.primaryId)).toEqual([A]);
    expect(db.prepare('SELECT id, result FROM matches ORDER BY id').all()).toEqual(before);
    expect(JSON.parse(getSetting(db, 'owner.dismissed')!)).toContain(E);
    // its match is an orphan now, so E is listed as a candidate — dismissed, and never suggested again
    expect(d.json().candidates.find((c: { primaryId: string }) => c.primaryId === E)).toMatchObject({ dismissed: true, suggested: false, matches: 1 });
    expect((await app.inject({ method: 'DELETE', url: `/api/me/${encodeURIComponent(E)}`, payload: {} })).statusCode).toBe(404);
    expect(((await app.inject({ method: 'GET', url: `/api/matches/${m}` })).json() as { result: string | null }).result).toBeNull();
    const last = await app.inject({ method: 'DELETE', url: `/api/me/${encodeURIComponent(A)}`, payload: {} });
    expect(last.json()).toMatchObject({ primaryId: null, name: null, profiles: [], candidates: [], ok: true });
  });

  it('opposite teams: removing the titular makes the other profile the titular in the detail while the stored result stays', async () => {
    const db = world();
    const m = match(db, { [A]: 0, [E]: 1 }, { t0: 3, t1: 1, result: 'win' });
    await build(db);
    await post('/api/me', { primaryId: A });
    await post('/api/me', { primaryId: E, confirm: true });
    const d1 = (await app.inject({ method: 'GET', url: `/api/matches/${m}` })).json();
    expect(d1).toMatchObject({ result: 'win', myTeam: 0, myPrimaryId: A });
    await app.inject({ method: 'DELETE', url: `/api/me/${encodeURIComponent(A)}`, payload: {} });
    const d2 = (await app.inject({ method: 'GET', url: `/api/matches/${m}` })).json();
    expect(d2).toMatchObject({ result: 'loss', myTeam: 1, myPrimaryId: E });
    expect((db.prepare('SELECT result FROM matches WHERE id = ?').get(m) as { result: string }).result).toBe('win');
  });
});

describe('dismiss and "no other account"', () => {
  it('dismiss is ONE player: only that one comes dismissed, the others keep being suggested', async () => {
    const db = world();
    for (let i = 0; i < 3; i++) match(db, { [E]: 0, [C]: 0, [X]: 1 });
    match(db, { [A]: 0 });
    await build(db);
    await post('/api/me', { primaryId: A });
    let me = await get('/api/me');
    expect(me.candidates.filter((c: { suggested: boolean }) => c.suggested)).toHaveLength(3); // E, C and X tied at 3
    const r = await post('/api/me/dismiss', { primaryId: E });
    expect(r.statusCode).toBe(200);
    me = r.json();
    expect(me.candidates.filter((c: { dismissed: boolean }) => c.dismissed).map((c: { primaryId: string }) => c.primaryId)).toEqual([E]);
    expect(me.candidates.filter((c: { suggested: boolean }) => c.suggested)).toHaveLength(2);
    const nf = await post('/api/me/dismiss', { primaryId: 'Epic|ghost|0' });
    expect(nf.statusCode).toBe(404);
    expect(nf.json()).toEqual({ error: 'player not found', code: 'player_not_found' });
    // a CONFIRMED profile is removed (DELETE), not dismissed: own error code, nothing written
    const dismissedBefore = getSetting(db, 'owner.dismissed');
    const conf = await post('/api/me/dismiss', { primaryId: A });
    expect(conf.statusCode).toBe(409);
    expect(conf.json().code).toBe('profile_is_confirmed');
    expect(getSetting(db, 'owner.dismissed')).toBe(dismissedBefore);
    expect((await post('/api/me/dismiss', {})).statusCode).toBe(400);
    // adding a dismissed profile takes it out of the dismissals
    await post('/api/me', { primaryId: E, confirm: true });
    expect(JSON.parse(getSetting(db, 'owner.dismissed')!)).not.toContain(E);
  });

  it('POST /api/me/suggestions { enabled:false } -> suggestions off, nobody suggested, orphanMatches still counts; enabled:true turns it back on', async () => {
    const db = world();
    for (let i = 0; i < 3; i++) match(db, { [E]: 0 });
    match(db, { [A]: 0 });
    await build(db);
    await post('/api/me', { primaryId: A });
    expect((await get('/api/me')).candidates[0].suggested).toBe(true);
    const off = (await post('/api/me/suggestions', { enabled: false })).json();
    expect(off.suggestions).toBe('off');
    expect(off.candidates.some((c: { suggested: boolean }) => c.suggested)).toBe(false);
    expect(off.orphanMatches).toBe(3);
    expect((await post('/api/me/suggestions', { enabled: 'no' })).statusCode).toBe(400);
    expect((await post('/api/me/suggestions', { enabled: true })).json().suggestions).toBe('on');
  });

  it('the owner.* settings keys are NOT in the PUT allowlist (only the server writes them)', async () => {
    expect(isAllowedSettingKey('owner.dismissed')).toBe(false);
    expect(isAllowedSettingKey('owner.suggest')).toBe(false);
    await build(world());
    const r = await app.inject({ method: 'PUT', url: '/api/settings/owner.dismissed', payload: { value: '[]' } });
    expect(r.statusCode).toBe(400);
  });
});

describe('Origin and body type on the four mutations', () => {
  const mutations = (): { name: string; method: 'POST' | 'DELETE'; url: string; payload?: unknown }[] => [
    { name: 'POST /api/me', method: 'POST', url: '/api/me', payload: { primaryId: E } },
    { name: 'DELETE /api/me/:primaryId', method: 'DELETE', url: `/api/me/${encodeURIComponent(A)}` },
    { name: 'POST /api/me/dismiss', method: 'POST', url: '/api/me/dismiss', payload: { primaryId: E } },
    { name: 'POST /api/me/suggestions', method: 'POST', url: '/api/me/suggestions', payload: { enabled: false } },
  ];
  const snapshot = (db: Db): unknown => [isMeRows(db), getSetting(db, 'owner.dismissed'), getSetting(db, 'owner.suggest')];

  it('an Origin of another host -> 403 and NOTHING changes', async () => {
    const db = world();
    await build(db);
    await post('/api/me', { primaryId: A });
    const before = snapshot(db);
    for (const m of mutations()) {
      const r = await app.inject({ method: m.method, url: m.url, payload: m.payload as object, headers: { host: 'localhost:8123', origin: 'http://evil.example' } });
      expect(r.statusCode, m.name).toBe(403);
      expect(r.json().code).toBe('origin_not_allowed');
    }
    expect(snapshot(db)).toEqual(before);
    // `Origin: null` (sandboxed/opaque pages), an unparseable one, and the SAME host with ANOTHER port: all rejected, on all four
    for (const origin of ['null', 'not a url', 'http://localhost:9999']) {
      for (const m of mutations()) {
        const r = await app.inject({ method: m.method, url: m.url, payload: m.payload as object, headers: { host: 'localhost:8123', origin } });
        expect(r.statusCode, `${m.name} with Origin ${origin}`).toBe(403);
      }
    }
    expect(snapshot(db)).toEqual(before);
  });

  it('no Origin, or an Origin equal to the Host -> as before', async () => {
    const db = world();
    await build(db);
    expect((await post('/api/me', { primaryId: A }, { host: 'localhost:8123', origin: 'http://localhost:8123' })).statusCode).toBe(200);
    expect((await post('/api/me', { primaryId: E })).statusCode).toBe(200);
    const d = await app.inject({ method: 'DELETE', url: `/api/me/${encodeURIComponent(E)}`, payload: {}, headers: { host: 'localhost:8123', origin: 'http://localhost:8123' } });
    expect(d.statusCode).toBe(200);
  });

  it('a body that is not JSON never mutates (text/plain with JSON inside, urlencoded)', async () => {
    const db = world();
    await build(db);
    const before = snapshot(db);
    for (const url of ['/api/me', '/api/me/dismiss', '/api/me/suggestions']) {
      const plain = await app.inject({ method: 'POST', url, payload: JSON.stringify({ primaryId: A, enabled: false }), headers: { 'content-type': 'text/plain' } });
      expect(plain.statusCode, url).toBe(415);
      const form = await app.inject({ method: 'POST', url, payload: `primaryId=${encodeURIComponent(A)}`, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
      expect(form.statusCode, url).toBe(415);
    }
    expect(snapshot(db)).toEqual(before);
  });
});

describe('audit.log: the route is a pattern, never an id or a name', () => {
  it('DELETE /api/me/:primaryId is logged as the pattern', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-owner-audit-'));
    const file = join(dir, 'audit.log');
    const db = world();
    await build(db, file);
    await post('/api/me', { primaryId: A });
    await app.inject({ method: 'DELETE', url: `/api/me/${encodeURIComponent(A)}`, payload: {} });
    const text = readFileSync(file, 'utf8');
    expect(text).toContain('/api/me/:primaryId');
    expect(text).not.toContain('Steam');
    expect(text).not.toContain(encodeURIComponent(A));
  });
});

describe('a corrupted owner.dismissed does not break GET /api/me', () => {
  it('reads as no dismissals', async () => {
    const db = world();
    match(db, { [E]: 0 });
    await build(db);
    await post('/api/me', { primaryId: A });
    db.prepare("INSERT INTO settings (key, value) VALUES ('owner.dismissed', '{not json') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
    const r = await app.inject({ method: 'GET', url: '/api/me' });
    expect(r.statusCode).toBe(200);
    expect(r.json().candidates[0]).toMatchObject({ primaryId: E, dismissed: false });
  });
});

describe('B — nothing the ticket creates lives in memory', () => {
  it('reopening the same file gives the same profiles, candidates and dismissals', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-owner-b-'));
    const file = join(dir, 'b.db');
    const db1 = openDb(file);
    db1.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    for (const [i, id] of [A, E].entries()) db1.prepare('INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES (?, ?, 0, ?, ?)').run(id, id, 't', `2026-10-01T00:00:0${i}Z`);
    match(db1, { [E]: 0 });
    await build(db1);
    await post('/api/me', { primaryId: A });
    await post('/api/me/dismiss', { primaryId: E });
    const before = await get('/api/me');
    await app.close();
    db1.close();
    const db2 = openDb(file);
    await build(db2);
    expect(await get('/api/me')).toEqual(before);
    db2.close();
  });
});
