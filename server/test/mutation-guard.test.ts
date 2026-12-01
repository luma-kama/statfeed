// server/test/mutation-guard.test.ts
// ONE guard for every mutation: any request whose method is not GET/HEAD/OPTIONS is refused
// when it comes from another site (`Origin` that is not this server's own host:port, or `Sec-Fetch-Site` saying
// cross-site/same-site → 403 `origin_not_allowed`) or when its body is not JSON (`Content-Type` other than
// application/json, or none → 415 `unsupported_media_type`). A client with no `Origin` (curl, a local tool) that
// sends JSON goes through.
//
// Until this guard only `/api/me*` was covered: a page the player visited could start and abandon their
// tournament (`POST /api/tournament/start` and `/abandon` with a foreign Origin and no body answered 200 and 200).
//
// The routes under test are NOT a list copied by hand: they are the ones Fastify itself reports through `onRoute`,
// captured on the very instance `buildServer` creates — a mutation route added tomorrow is covered by this file the
// day it exists.
import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';
import type { FastifyInstance } from 'fastify';
import { openDb, type Db } from '../src/db.js';
import { buildServer, CSP } from '../src/server.js';

const { registered } = vi.hoisted(() => ({ registered: [] as { method: string; url: string }[] }));

vi.mock('fastify', async (importOriginal) => {
  const real = await importOriginal<typeof import('fastify')>();
  const wrapped = ((...args: Parameters<typeof real.default>) => {
    const instance = real.default(...args);
    // added right after creation, before `buildServer` (or any plugin) registers a route
    instance.addHook('onRoute', (route) => {
      for (const method of [route.method].flat()) registered.push({ method: String(method).toUpperCase(), url: route.url });
    });
    return instance;
  }) as typeof real.default;
  Object.assign(wrapped, real.default);
  return { ...real, default: wrapped };
});

const NO_SKINS_DIR = tmpdir();
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const HOST = 'localhost:8123';

async function inApp<T>(fn: (app: FastifyInstance, db: Db) => Promise<T>): Promise<T> {
  const db = openDb(':memory:');
  const app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
  try {
    return await fn(app, db);
  } finally {
    await app.close();
  }
}

/** Every table's every row: whatever a mutation touched shows up as a difference. */
function fingerprint(db: Db): string {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[];
  return JSON.stringify(tables.map(({ name }) => [name, db.prepare(`SELECT * FROM "${name}"`).all()]));
}

// The mutation routes, as Fastify reported them while the app was being built.
registered.length = 0;
await inApp(async () => undefined);
const ROUTES = [...new Map(registered.filter((r) => !SAFE_METHODS.has(r.method)).map((r) => [`${r.method} ${r.url}`, r])).values()];
const concrete = (url: string): string => url.replace(/:[A-Za-z]+/g, '1');

describe('the routes under test come from Fastify', () => {
  it('include the two the review proved open (tournament start and abandon) and the owner routes', () => {
    const keys = ROUTES.map((r) => `${r.method} ${r.url}`);
    expect(keys).toContain('POST /api/tournament/start');
    expect(keys).toContain('POST /api/tournament/abandon');
    expect(keys).toContain('POST /api/me');
    expect(keys).toContain('DELETE /api/me/:primaryId');
    expect(ROUTES.length).toBeGreaterThan(0);
  });
});

describe.each(ROUTES)('$method $url', ({ method, url }) => {
  const target = concrete(url);

  it('a foreign Origin with no body and no content type (the shape of the proof of concept) → 403 origin_not_allowed, nothing changes', async () => {
    await inApp(async (app, db) => {
      const before = fingerprint(db);
      const res = await app.inject({ method: method as 'POST', url: target, headers: { host: HOST, origin: 'https://evil.example' } });
      expect(res.statusCode).toBe(403);
      expect(res.json().code).toBe('origin_not_allowed');
      expect(fingerprint(db)).toBe(before);
    });
  });

  it('a foreign Origin with a JSON body → 403 too (the body is not what is wrong)', async () => {
    await inApp(async (app, db) => {
      const before = fingerprint(db);
      const res = await app.inject({ method: method as 'POST', url: target, headers: { host: HOST, origin: 'https://evil.example' }, payload: {} });
      expect(res.statusCode).toBe(403);
      expect(res.json().code).toBe('origin_not_allowed');
      expect(fingerprint(db)).toBe(before);
    });
  });

  it('Origin "null", an unparseable Origin and the SAME host on ANOTHER port → 403', async () => {
    await inApp(async (app, db) => {
      const before = fingerprint(db);
      for (const origin of ['null', 'not a url', 'http://localhost:9999', 'http://localhost.evil.example:8123']) {
        const res = await app.inject({ method: method as 'POST', url: target, headers: { host: HOST, origin }, payload: {} });
        expect(res.statusCode, `Origin ${origin}`).toBe(403);
      }
      expect(fingerprint(db)).toBe(before);
    });
  });

  // `Origin:` present with NO value is not "no Origin": an absent header is curl or a local tool, an empty one is somebody
  // writing the header on purpose — and `''` is falsy in JavaScript, so a guard written as `if (origin && ...)` lets it through.
  it('an EMPTY Origin header (present, value "") is a foreign origin, not an absent one → 403, with or without a JSON body', async () => {
    await inApp(async (app, db) => {
      const before = fingerprint(db);
      const withJson = await app.inject({ method: method as 'POST', url: target, headers: { host: HOST, origin: '' }, payload: {} });
      expect(withJson.statusCode, 'empty Origin + JSON').toBe(403);
      expect(withJson.json().code).toBe('origin_not_allowed');
      const bare = await app.inject({ method: method as 'POST', url: target, headers: { host: HOST, origin: '' } });
      expect(bare.statusCode, 'empty Origin, no body').toBe(403); // 415 here would mean the Origin was not even looked at
      expect(bare.json().code).toBe('origin_not_allowed');
      expect(fingerprint(db)).toBe(before);
    });
  });

  it('a body that is not JSON (text/plain, urlencoded, multipart) or no content type at all, with no Origin → 415 unsupported_media_type, nothing changes', async () => {
    await inApp(async (app, db) => {
      const before = fingerprint(db);
      const attempts: { contentType?: string; payload?: string }[] = [
        { contentType: 'text/plain', payload: '{"primaryId":"x"}' },
        { contentType: 'application/x-www-form-urlencoded', payload: 'a=1' },
        { contentType: 'multipart/form-data; boundary=x', payload: '--x--' },
        { contentType: 'application/jsonx', payload: '{}' },
        {}, // no content type, no body
      ];
      for (const { contentType, payload } of attempts) {
        const res = await app.inject({ method: method as 'POST', url: target, headers: { host: HOST, ...(contentType ? { 'content-type': contentType } : {}) }, payload });
        expect(res.statusCode, `Content-Type ${contentType ?? '(none)'}`).toBe(415);
        expect(res.json().code).toBe('unsupported_media_type');
      }
      expect(fingerprint(db)).toBe(before);
    });
  });

  it('Sec-Fetch-Site cross-site or same-site, with no Origin → 403, with or without a JSON body', async () => {
    await inApp(async (app, db) => {
      const before = fingerprint(db);
      for (const site of ['cross-site', 'same-site', 'Cross-Site']) {
        const withBody = await app.inject({ method: method as 'POST', url: target, headers: { host: HOST, 'sec-fetch-site': site }, payload: {} });
        expect(withBody.statusCode, `Sec-Fetch-Site ${site} + JSON`).toBe(403);
        expect(withBody.json().code).toBe('origin_not_allowed');
        const bare = await app.inject({ method: method as 'POST', url: target, headers: { host: HOST, 'sec-fetch-site': site } });
        expect(bare.statusCode, `Sec-Fetch-Site ${site}, bare`).toBe(403);
      }
      expect(fingerprint(db)).toBe(before);
    });
  });

  it('the same origin + JSON passes the guard; so does no Origin + JSON (curl) and a browser that says same-origin or none', async () => {
    await inApp(async (app) => {
      const attempts: Record<string, string>[] = [
        { host: HOST, origin: `http://${HOST}` },
        { host: '127.0.0.1:8123', origin: 'http://127.0.0.1:8123' },
        { host: HOST },
        { host: HOST, 'sec-fetch-site': 'same-origin' },
        { host: HOST, 'sec-fetch-site': 'none' },
        { host: HOST, origin: `http://${HOST}`, 'content-type': 'application/json; charset=utf-8' },
      ];
      for (const headers of attempts) {
        const res = await app.inject({ method: method as 'POST', url: target, headers, payload: headers['content-type'] ? '{}' : {} });
        // the guard did not stop it: whatever the route answers (200, 400 for a missing field, 404 for an id that does not exist) is the route's own
        expect([403, 415], JSON.stringify(headers)).not.toContain(res.statusCode);
      }
    });
  });
});

describe('what the guard leaves alone, and the order it runs in', () => {
  it('reads are not guarded: GET and HEAD with a foreign Origin go through, and OPTIONS is not answered by the guard', async () => {
    await inApp(async (app) => {
      const headers = { host: HOST, origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' };
      expect((await app.inject({ method: 'GET', url: '/api/periods', headers })).statusCode).toBe(200);
      expect((await app.inject({ method: 'HEAD', url: '/api/periods', headers })).statusCode).toBe(200);
      expect([403, 415]).not.toContain((await app.inject({ method: 'OPTIONS', url: '/api/periods', headers })).statusCode);
    });
  });

  it('a mutation on a route that does not exist is judged by the guard BEFORE it is a 404', async () => {
    await inApp(async (app) => {
      const foreign = await app.inject({ method: 'POST', url: '/api/nope', headers: { host: HOST, origin: 'https://evil.example' }, payload: {} });
      expect(foreign.statusCode).toBe(403);
      const plain = await app.inject({ method: 'POST', url: '/api/nope', headers: { host: HOST, 'content-type': 'text/plain' }, payload: 'x' });
      expect(plain.statusCode).toBe(415);
      const fine = await app.inject({ method: 'POST', url: '/api/nope', headers: { host: HOST }, payload: {} });
      expect(fine.statusCode).toBe(404);
    });
  });

  it('the Host allowlist still comes first, and a guard rejection carries the security headers', async () => {
    await inApp(async (app) => {
      const rebinding = await app.inject({ method: 'POST', url: '/api/periods', headers: { host: 'attacker.example:8123', origin: 'https://evil.example' }, payload: {} });
      expect(rebinding.statusCode).toBe(403);
      expect(rebinding.json().code).toBe('host_not_allowed');

      const refused = await app.inject({ method: 'POST', url: '/api/periods', headers: { host: HOST, origin: 'https://evil.example' }, payload: {} });
      expect(refused.statusCode).toBe(403);
      expect(refused.headers['content-security-policy']).toBe(CSP);
      expect(refused.headers['x-content-type-options']).toBe('nosniff');
    });
  });

  it('the tournament the player started is still there after a foreign page tried to abandon it (the incident, end to end)', async () => {
    await inApp(async (app, db) => {
      const own = { host: HOST, origin: `http://${HOST}` };
      expect((await app.inject({ method: 'POST', url: '/api/tournament/start', headers: own, payload: {} })).statusCode).toBe(200);
      const before = fingerprint(db);
      const status = async () => (await app.inject({ method: 'GET', url: '/api/tournament', headers: { host: HOST } })).json().status;
      const running = await status();
      expect(running).not.toBe('nenhuma');

      const foreign = { host: HOST, origin: 'https://evil.example' };
      expect((await app.inject({ method: 'POST', url: '/api/tournament/abandon', headers: foreign })).statusCode).toBe(403);
      expect((await app.inject({ method: 'POST', url: '/api/tournament/start', headers: foreign })).statusCode).toBe(403);
      expect(fingerprint(db)).toBe(before);
      expect(await status()).toBe(running);
    });
  });
});
