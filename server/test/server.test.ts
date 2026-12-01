// server/test/server.test.ts
import { describe, expect, it, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, getSetting } from '../src/db.js';
import { buildServer, CSP } from '../src/server.js';
import type { FastifyInstance } from 'fastify';

let app: FastifyInstance;
afterEach(async () => app?.close());

// skinsDir for tests that have nothing to do with skins (S4 introduced the required
// field in ServerDeps): the OS's own temp directory works — none of these tests hit
// /skins/* or /api/skins, so its content doesn't matter.
const NO_SKINS_DIR = tmpdir();
const FIXTURE_SKINS_DIR = join(fileURLToPath(import.meta.url), '..', '..', 'fixtures', 'skins');

describe('buildServer', () => {
  it('GET /api/live returns the last snapshot', async () => {
    const db = openDb(':memory:');
    const recorder = new EventEmitter();
    app = await buildServer({ db, recorder, webDist: null, skinsDir: NO_SKINS_DIR });
    recorder.emit('live', { type: 'live', score: [1, 0], players: [] });
    const res = await app.inject({ method: 'GET', url: '/api/live' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ type: 'live', score: [1, 0] });
  });

  it('GET /api/live with no match returns the waiting phase', async () => {
    const db = openDb(':memory:');
    app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
    const res = await app.inject({ method: 'GET', url: '/api/live' });
    expect(res.json()).toEqual({ type: 'status', phase: 'waiting' });
  });

  it('match-ended clears lastLive (a HUD open during the podium does not see a frozen match)', async () => {
    const db = openDb(':memory:');
    const recorder = new EventEmitter();
    app = await buildServer({ db, recorder, webDist: null, skinsDir: NO_SKINS_DIR });
    recorder.emit('live', { type: 'live', score: [1, 0], players: [] });
    recorder.emit('match-ended', { type: 'match-ended', result: 'win', team0: 1, team1: 0 });
    const res = await app.inject({ method: 'GET', url: '/api/live' });
    expect(res.json()).toEqual({ type: 'status', phase: 'waiting' });
  });

  it('a WS reconnect resends the last sfs-ledger, same pattern as lastLive (spec §3)', async () => {
    const db = openDb(':memory:');
    const recorder = new EventEmitter();
    app = await buildServer({ db, recorder, webDist: null, skinsDir: NO_SKINS_DIR });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const port = (app.server.address() as { port: number }).port;
    const ledger = { type: 'sfs-ledger', matchId: 1, players: [{ name: 'A', linhas: [] }] };
    recorder.emit('sfs-ledger', ledger);

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const received = new Promise<unknown>((resolve) => {
      ws.onmessage = (ev) => resolve(JSON.parse(String(ev.data)));
    });
    await new Promise((r) => (ws.onopen = r));
    expect(await received).toEqual(ledger);
    ws.close();
  });

  it('A-A3 — the end of a match clears lastLedger: whoever connects during the podium does not get the previous statement', async () => {
    // Same rule as lastLive: `match-ended`/`session-ended`/`status` and the out-of-game
    // phases. Without this, `?view=score` opened during the podium used to show the
    // previous match's frozen statement under the "current match" label (found in an
    // adversarial review).
    // ONE server for the five cases: each lap restores the statement and sends the end
    // event. (Five `listen`s on ephemeral ports would pressure the range
    // `single-instance.test.ts` scans in parallel — not the cause of its flakiness, but
    // no reason to feed it either.)
    const db = openDb(':memory:');
    const recorder = new EventEmitter();
    app = await buildServer({ db, recorder, webDist: null, skinsDir: NO_SKINS_DIR });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const port = (app.server.address() as { port: number }).port;

    for (const fim of [
      { evento: 'match-ended', payload: { type: 'match-ended', result: 'win', team0: 1, team1: 0 } },
      { evento: 'session-ended', payload: { type: 'session-ended' } },
      { evento: 'status', payload: { type: 'status', phase: 'waiting' } },
      { evento: 'phase', payload: { type: 'phase', phase: 'postgame' } },
      { evento: 'phase', payload: { type: 'phase', phase: 'idle' } },
    ]) {
      recorder.emit('sfs-ledger', { type: 'sfs-ledger', matchId: 1, players: [{ name: 'A', linhas: [] }] });
      recorder.emit(fim.evento, fim.payload);

      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const mensagens: unknown[] = [];
      ws.onmessage = (ev) => mensagens.push(JSON.parse(String(ev.data)));
      await new Promise((r) => (ws.onopen = r));
      await new Promise((r) => setTimeout(r, 30)); // janela pro reenvio, se houvesse
      ws.close();

      expect(mensagens, `${fim.evento} ${JSON.stringify(fim.payload)} should have cleared the statement`).toEqual([]);
    }
  });

  it('POST /api/me marca o jogador e GET /api/me devolve', async () => {
    const db = openDb(':memory:');
    db.prepare(
      "INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:me', 'Diego', 't', 't')",
    ).run();
    app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
    const post = await app.inject({
      method: 'POST',
      url: '/api/me',
      payload: { primaryId: 'steam:me' },
    });
    expect(post.statusCode).toBe(200);
    const get = await app.inject({ method: 'GET', url: '/api/me' });
    // the contract only ADDS fields: the two original ones are still there, now next to the full shape
    expect(get.json()).toEqual({
      primaryId: 'steam:me',
      name: 'Diego',
      profiles: [{ primaryId: 'steam:me', name: 'Diego', isMe: true, lastSeen: 't', matches: 0 }],
      candidates: [],
      suggestions: 'on',
      orphanMatches: 0,
    });
  });

  it('POST /api/me with an unknown primaryId returns 404 with a code (I18N-003)', async () => {
    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
    const res = await app.inject({ method: 'POST', url: '/api/me', payload: { primaryId: 'steam:fantasma' } });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'player not found', code: 'player_not_found' });
  });

  it('an unknown route returns a 404 JSON with code route_not_found (I18N-003)', async () => {
    const dist = mkdtempSync(join(tmpdir(), 'statfeed-dist-404-'));
    writeFileSync(join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: dist, skinsDir: NO_SKINS_DIR });
    const res = await app.inject({ method: 'GET', url: '/api/rota-inexistente' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'route not found', code: 'route_not_found' });
    rmSync(dist, { recursive: true, force: true });
  });

  it('WS /ws relays events from the recorder', async () => {
    const db = openDb(':memory:');
    const recorder = new EventEmitter();
    app = await buildServer({ db, recorder, webDist: null, skinsDir: NO_SKINS_DIR });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const port = (app.server.address() as { port: number }).port;

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const received = new Promise<unknown>((resolve) => {
      ws.onmessage = (ev) => resolve(JSON.parse(String(ev.data)));
    });
    await new Promise((r) => (ws.onopen = r));
    recorder.emit('feed', { type: 'feed', eventType: 'Goal' });
    expect(await received).toEqual({ type: 'feed', eventType: 'Goal' });
    ws.close();
  });

  it('SEC-002: a malicious Origin gets 403 on the WS handshake (relaying still works)', async () => {
    const db = openDb(':memory:');
    app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
    await app.ready();
    await expect(
      app.injectWS('/ws', { headers: { host: 'localhost:5185', origin: 'https://evil.example' } }),
    ).rejects.toThrow('403');
  });

  it('SEC-002: a malicious Origin returns code origin_not_allowed (I18N-003, via a plain inject on onRequest)', async () => {
    const db = openDb(':memory:');
    app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
    const res = await app.inject({ method: 'GET', url: '/ws', headers: { host: 'localhost:5185', origin: 'https://evil.example' } });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'origin not allowed', code: 'origin_not_allowed' });
  });

  // Same class as the mutation guard's F1: `Origin:` present with no value is somebody writing the header on purpose, not a local
  // client that sends none — and `''` is falsy, so `if (origin && ...)` used to wave it through the upgrade.
  it('SEC-002: an EMPTY Origin on the WS handshake is a foreign one, not an absent one -> 403, like on a mutation', async () => {
    const db = openDb(':memory:');
    app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
    await app.ready();
    await expect(app.injectWS('/ws', { headers: { host: 'localhost:5185', origin: '' } })).rejects.toThrow('403');
    const res = await app.inject({ method: 'GET', url: '/ws', headers: { host: 'localhost:5185', origin: '' } });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('origin_not_allowed');
  });

  it('SEC-002: a handshake with NO Origin header at all (a local native client, no page context) still connects', async () => {
    const db = openDb(':memory:');
    app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
    await app.ready();
    const ws = await app.injectWS('/ws', { headers: { host: 'localhost:5185' } });
    ws.terminate();
  });

  it('SEC-002: an Origin of http://localhost:<port> or http://127.0.0.1:<port> matching Host connects', async () => {
    const db = openDb(':memory:');
    app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
    await app.ready();

    const viaLocalhost = await app.injectWS('/ws', {
      headers: { host: 'localhost:5185', origin: 'http://localhost:5185' },
    });
    viaLocalhost.terminate();

    const viaIp = await app.injectWS('/ws', {
      headers: { host: '127.0.0.1:5185', origin: 'http://127.0.0.1:5185' },
    });
    viaIp.terminate();
  });

  it('SEC-003: the global WS connection cap — rejects the excess one and frees the slot on close', async () => {
    const db = openDb(':memory:');
    app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
    await app.ready();

    const MAX_SOCKETS = 32;
    const opened = [];
    for (let i = 0; i < MAX_SOCKETS; i++) {
      opened.push(await app.injectWS('/ws', { headers: { host: 'localhost:5185' } }));
    }

    await expect(app.injectWS('/ws', { headers: { host: 'localhost:5185' } })).rejects.toThrow('503');

    opened[0].terminate();
    await new Promise((r) => opened[0].once('close', r));

    const reconnected = await app.injectWS('/ws', { headers: { host: 'localhost:5185' } });
    reconnected.terminate();

    for (let i = 1; i < opened.length; i++) opened[i].terminate();
  });

  it("GET /api/hud/last-touches returns the last closed match's touches", async () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('steam:me','Diego',1,'t','t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, ended_at, match_guid) VALUES (1,'t','2026-01-01T00:00:00Z','G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (1, 1, 0, 10, 20)').run();
    app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
    const res = await app.inject({ method: 'GET', url: '/api/hud/last-touches' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ matchId: 1, myTeam: 0, points: [{ team: 0, x: 10, y: 20 }] });
  });
});

describe('external skins folder (S4)', () => {
  let dir: string;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('GET /api/skins returns the real (example-external) fixture, valid', async () => {
    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: null, skinsDir: FIXTURE_SKINS_DIR });
    const res = await app.inject({ method: 'GET', url: '/api/skins' });
    expect(res.statusCode).toBe(200);
    const entry = res.json().skins.find((s: { id: string }) => s.id === 'example-external');
    expect(entry).toMatchObject({ name: 'External Example', valid: true, css: ['tokens.css', 'skin.css'] });
  });

  it("serves tokens.css and skin.css from the fixture (allowed extensions), with S1's CSP alongside", async () => {
    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: null, skinsDir: FIXTURE_SKINS_DIR });
    const tokens = await app.inject({ method: 'GET', url: '/skins/example-external/tokens.css' });
    expect(tokens.statusCode).toBe(200);
    expect(tokens.body).toContain("data-theme='example-external'");
    expect(tokens.headers['content-security-policy']).toBe(CSP);
    const skin = await app.inject({ method: 'GET', url: '/skins/example-external/skin.css' });
    expect(skin.statusCode).toBe(200);
  });

  it('refuses .html and .js even if someone drops them in the folder (end-to-end allowlist)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-skins-'));
    const d = join(dir, 'malicioso');
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'manifest.json'), JSON.stringify({ id: 'malicioso', name: 'X' }), 'utf8');
    writeFileSync(join(d, 'tokens.css'), ":root[data-theme='malicioso']{}", 'utf8');
    writeFileSync(join(d, 'evil.html'), '<script>alert(1)</script>', 'utf8');
    writeFileSync(join(d, 'evil.js'), 'alert(1)', 'utf8');

    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: null, skinsDir: dir });
    const html = await app.inject({ method: 'GET', url: '/skins/malicioso/evil.html' });
    const js = await app.inject({ method: 'GET', url: '/skins/malicioso/evil.js' });
    // without an SPA (webDist: null in this test) the block becomes a plain Fastify 404 —
    // in production (webDist present) the same route falls into the SPA fallback, just
    // like any other unknown route in the app (see the fallback's comment in server.ts)
    expect(html.statusCode).toBe(404);
    expect(js.statusCode).toBe(404);
    expect(html.body).not.toContain('alert(1)');
  });

  it('does not do directory listing or serve a dotfile', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-skins-'));
    const d = join(dir, 'skin');
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'manifest.json'), JSON.stringify({ id: 'skin', name: 'X' }), 'utf8');
    writeFileSync(join(d, 'tokens.css'), ":root[data-theme='skin']{}", 'utf8');
    writeFileSync(join(d, '.secret'), 'nada de interessante', 'utf8');

    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: null, skinsDir: dir });
    const listing = await app.inject({ method: 'GET', url: '/skins/skin/' });
    const dotfile = await app.inject({ method: 'GET', url: '/skins/skin/.secret' });
    expect(listing.statusCode).toBe(404);
    expect(dotfile.statusCode).toBe(404);
  });

  it('the skins folder does not exist on disk yet: the server comes up, /api/skins returns an empty list', async () => {
    app = await buildServer({
      db: openDb(':memory:'),
      recorder: new EventEmitter(),
      webDist: null,
      skinsDir: join(tmpdir(), 'statfeed-skins-inexistente-' + Date.now()),
    });
    const res = await app.inject({ method: 'GET', url: '/api/skins' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ skins: [] });
  });
});

// SEC-007: @fastify/static 9.1.3 had allowedPath evaluated BEFORE path
// canonicalization (GHSA-83w8-p2f5-377r / GHSA-8pvw-jcv7-9cmj) — ".."/"%2E%2E" escaped
// the served root and "//"/"./" dodged allowedPath itself (extension check) for a file
// that was already inside the root, but denied. 10.1.2+ normalizes before checking.
// Both of server.ts's static registrations (prefixed skins and webDist at the root) are
// tested.
describe('SEC-007 (@fastify/static 10.x — non-canonical path bypass)', () => {
  let base: string;
  afterEach(() => {
    if (base) rmSync(base, { recursive: true, force: true });
  });

  it('".." and "%2E%2E" do not escape skinsDir\'s root', async () => {
    base = mkdtempSync(join(tmpdir(), 'statfeed-trav-'));
    // an ALLOWED extension on purpose: if the root escape worked, the extension allowlist
    // wouldn't be what blocks it — only canonicalization blocks it.
    writeFileSync(join(base, 'secret.css'), 'SEGREDO_FORA_DA_RAIZ', 'utf8');
    const root = join(base, 'public');
    mkdirSync(root, { recursive: true });

    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: null, skinsDir: root });

    for (const url of ['/skins/../secret.css', '/skins/%2E%2E/secret.css']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).not.toBe(200);
      expect(res.body).not.toContain('SEGREDO_FORA_DA_RAIZ');
    }
  });

  it('"//" and "./" do not dodge allowedPath for a denied-extension file inside the root', async () => {
    base = mkdtempSync(join(tmpdir(), 'statfeed-trav-slash-'));
    writeFileSync(join(base, 'secret.txt'), 'SEGREDO_EXT_NEGADA', 'utf8');
    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: null, skinsDir: base });

    for (const url of ['/skins//secret.txt', '/skins/./secret.txt']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).not.toBe(200);
      expect(res.body).not.toContain('SEGREDO_EXT_NEGADA');
    }
  });

  it('CSS, JSON and image files from the skins folder keep serving after the upgrade', async () => {
    base = mkdtempSync(join(tmpdir(), 'statfeed-trav-assets-'));
    writeFileSync(join(base, 'ok.css'), ':root{}', 'utf8');
    writeFileSync(join(base, 'ok.json'), JSON.stringify({ ok: true }), 'utf8');
    writeFileSync(join(base, 'ok.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: null, skinsDir: base });
    const css = await app.inject({ method: 'GET', url: '/skins/ok.css' });
    expect(css.statusCode).toBe(200);
    const json = await app.inject({ method: 'GET', url: '/skins/ok.json' });
    expect(json.statusCode).toBe(200);
    expect(json.json()).toEqual({ ok: true });
    const png = await app.inject({ method: 'GET', url: '/skins/ok.png' });
    expect(png.statusCode).toBe(200);
    expect(png.rawPayload.slice(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  });

  it("a non-canonical path also does not escape the SPA build's root (second static registration)", async () => {
    base = mkdtempSync(join(tmpdir(), 'statfeed-trav-dist-'));
    writeFileSync(join(base, 'secret.js'), 'SEGREDO_DIST', 'utf8');
    const dist = join(base, 'dist');
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<!doctype html><div id="root">SPA</div>');
    mkdirSync(join(dist, 'assets'));
    writeFileSync(join(dist, 'assets', 'app.js'), 'console.log(1)');

    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: dist, skinsDir: NO_SKINS_DIR });

    for (const url of ['/../secret.js', '/%2E%2E/secret.js', '//../secret.js', '/./../secret.js']) {
      const res = await app.inject({ method: 'GET', url });
      // no prefix here: worst case it falls into the SPA fallback (200 with index.html) —
      // never into the content of a file outside the build's root.
      expect(res.body, url).not.toContain('SEGREDO_DIST');
    }

    const asset = await app.inject({ method: 'GET', url: '/assets/app.js' });
    expect(asset.statusCode).toBe(200);
    expect(asset.body).toBe('console.log(1)');
  });
});

describe('security headers (S1)', () => {
  let dist: string;
  afterEach(() => dist && rmSync(dist, { recursive: true, force: true }));

  it('CSP and nosniff go out on API, SPA HTML, static, and 404', async () => {
    dist = mkdtempSync(join(tmpdir(), 'statfeed-dist-'));
    writeFileSync(join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
    mkdirSync(join(dist, 'assets'));
    writeFileSync(join(dist, 'assets', 'app.js'), 'console.log(1)');

    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: dist, skinsDir: NO_SKINS_DIR });

    // '/' and '/hud' go through the SPA fallback; '/assets/app.js' is plain
    // @fastify/static; '/api/nope' is the JSON 404. If a hook skips any of these paths,
    // it fails here.
    for (const url of ['/', '/hud', '/overlay', '/api/live', '/assets/app.js', '/api/nope']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.headers['content-security-policy'], url).toBe(CSP);
      expect(res.headers['x-content-type-options'], url).toBe('nosniff');
    }
  });

  it('the CSP does not open a script/style hole or a network egress', () => {
    expect(CSP).toContain("default-src 'self'");
    expect(CSP).toContain("connect-src 'self'");
    // 'unsafe-inline'/'unsafe-eval' in script would give a third-party skin back the power
    // the CSS-as-data model takes away from it; http(s): in connect/img would open a
    // beacon.
    expect(CSP).not.toMatch(/unsafe-inline|unsafe-eval|https?:|\*/);
  });

  it("the CSP also refuses to be framed from another origin, a <base>, a form post to another origin and plugins — and the header says so", async () => {
    // The HUD, the portal and the OBS overlay open as pages, never as a frame of someone else's page; same-origin
    // framing stays allowed ('self').
    for (const directive of ["frame-ancestors 'self'", "base-uri 'none'", "form-action 'self'", "object-src 'none'"]) {
      expect(CSP, directive).toContain(directive);
    }
    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });
    const res = await app.inject({ method: 'GET', url: '/api/live' });
    const header = String(res.headers['content-security-policy']);
    for (const directive of ["frame-ancestors 'self'", "base-uri 'none'", "form-action 'self'", "object-src 'none'"]) {
      expect(header, directive).toContain(directive);
    }
  });
});

// PENDING HUMAN VALIDATION (SEC-001): without a real browser, there's no way to
// reproduce DNS rebinding end-to-end here — the tests cover the observable effect (403
// for an arbitrary Host, the allowlist lets localhost/127.0.0.1 through).
describe('Host allowlist (SEC-001 — anti DNS rebinding)', () => {
  it('an arbitrary Host gets 403 on GET and PUT, before any route (and nothing persists)', async () => {
    const db = openDb(':memory:');
    app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });

    const get = await app.inject({
      method: 'GET',
      url: '/api/periods',
      headers: { host: 'attacker.example:8123' },
    });
    expect(get.statusCode).toBe(403);
    expect(get.json()).toEqual({ error: 'host not allowed', code: 'host_not_allowed' });

    const put = await app.inject({
      method: 'PUT',
      url: '/api/settings/probe',
      headers: { host: 'attacker.example:8123' },
      payload: { value: 'rebind' },
    });
    expect(put.statusCode).toBe(403);
    expect(getSetting(db, 'probe')).toBeNull();
  });

  it('localhost:<port> and 127.0.0.1:<port> keep working', async () => {
    const db = openDb(':memory:');
    app = await buildServer({ db, recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR });

    const viaLocalhost = await app.inject({ method: 'GET', url: '/api/periods', headers: { host: 'localhost:5185' } });
    expect(viaLocalhost.statusCode).toBe(200);

    const viaIp = await app.inject({ method: 'GET', url: '/api/periods', headers: { host: '127.0.0.1:5185' } });
    expect(viaIp.statusCode).toBe(200);

    // the key needs to be in the allowlist (SEC-XXX) to get past the route; 'skin' is a
    // real key from the inventory, it's just not this test's target (Host).
    const put = await app.inject({
      method: 'PUT',
      url: '/api/settings/skin',
      headers: { host: '127.0.0.1:5185' },
      payload: { value: 'ok' },
    });
    expect(put.statusCode).toBe(200);
    expect(getSetting(db, 'skin')).toBe('ok');
  });
});
