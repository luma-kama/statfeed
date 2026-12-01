// server/test/audit.test.ts — SEC-006: mutation audit trail.
// Retention policy: 30 days (the Owner's decision), pruned on boot.
import { describe, expect, it, afterEach, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db.js';
import { buildServer } from '../src/server.js';
import { AUDIT_MAX_BYTES, AUDIT_RETENTION_DAYS, appendAudit, isAuditable, pruneAuditLog, rotatedPath, type AuditEntry } from '../src/audit.js';
import type { FastifyInstance } from 'fastify';

let app: FastifyInstance;
let dir: string;
afterEach(async () => {
  await app?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

// same rationale as server.test.ts: no test here hits /skins/*
const NO_SKINS_DIR = tmpdir();

async function build(auditFile: string, auditMaxBytes?: number): Promise<FastifyInstance> {
  return buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: null, skinsDir: NO_SKINS_DIR, auditFile, auditMaxBytes });
}

function auditLines(file: string): { ts: string; method: string; route: string | null; status: number; ip: string }[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

describe('audit trail (SEC-006)', () => {
  it('a 2xx mutation generates an entry with the route as a pattern — never the key or the value', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    app = await build(file);

    // the key needs to be in the KV allowlist to get past the route; 'ui.lang' is a real
    // key from the inventory, it's just not this test's target (masking).
    const res = await app.inject({
      method: 'PUT',
      url: '/api/settings/ui.lang',
      headers: { host: 'localhost:5185' },
      payload: { value: 'valor-sigiloso' },
    });
    expect(res.statusCode).toBe(200);

    const entries = auditLines(file);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ method: 'PUT', route: '/api/settings/:key', status: 200, ip: '127.0.0.1' });
    expect(Date.parse(entries[0].ts)).toBeGreaterThan(Date.now() - 60_000);
    // the acceptance criteria forbid body/value/key in the log — check the raw text
    const raw = readFileSync(file, 'utf8');
    expect(raw).not.toContain('ui.lang');
    expect(raw).not.toContain('valor-sigiloso');
  });

  it('a Host rejection (403) is logged minimally — without the malicious Host', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    app = await build(file);

    const res = await app.inject({ method: 'GET', url: '/api/periods', headers: { host: 'attacker.example:8123' } });
    expect(res.statusCode).toBe(403);

    const entries = auditLines(file);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ method: 'GET', status: 403 });
    expect(readFileSync(file, 'utf8')).not.toContain('attacker.example');
  });

  it('a mutation a guard refuses on a nonexistent /api route is logged without the concrete URL (route stays null)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    app = await build(file);

    // no JSON body → the guard answers 415 before the route lookup becomes a 404; a foreign Origin → 403
    const notJson = await app.inject({ method: 'POST', url: '/api/nao-existe', headers: { host: 'localhost:5185' } });
    expect(notJson.statusCode).toBe(415);
    const foreign = await app.inject({ method: 'POST', url: '/api/nao-existe', headers: { host: 'localhost:5185', origin: 'https://evil.example' }, payload: {} });
    expect(foreign.statusCode).toBe(403);

    const entries = auditLines(file);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ method: 'POST', route: null, status: 415 });
    expect(entries[1]).toMatchObject({ method: 'POST', route: null, status: 403 });
    expect(readFileSync(file, 'utf8')).not.toContain('nao-existe');
  });

  it('a 404 for a route that does not exist is NOT logged — no line, and the file is not even created', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    app = await build(file);

    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const res = await app.inject({ method, url: '/api/nao-existe', headers: { host: 'localhost:5185' }, payload: {} });
      expect(res.statusCode, method).toBe(404);
    }
    expect(existsSync(file)).toBe(false);
  });

  it('a mutation on a route that EXISTS is logged even when it answers 404 (a real attempt on a real route), as the pattern', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    app = await build(file);

    const res = await app.inject({ method: 'DELETE', url: '/api/me/Steam%7Cnobody%7C0', headers: { host: 'localhost:5185' }, payload: {} });
    expect(res.statusCode).toBe(404);
    const entries = auditLines(file);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ method: 'DELETE', route: '/api/me/:primaryId', status: 404 });
    expect(readFileSync(file, 'utf8')).not.toContain('nobody');
  });

  it('a plain GET does not generate audit noise', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    app = await build(file);

    const res = await app.inject({ method: 'GET', url: '/api/periods', headers: { host: 'localhost:5185' } });
    expect(res.statusCode).toBe(200);
    expect(existsSync(file)).toBe(false);
  });

  it('pruning on boot: an entry beyond the retention window disappears, the recent one stays', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    const velha = { ts: new Date(Date.now() - (AUDIT_RETENTION_DAYS + 10) * 864e5).toISOString(), method: 'PUT', route: '/api/settings/:key', status: 200, ip: '127.0.0.1' };
    const recente = { ts: new Date(Date.now() - 864e5).toISOString(), method: 'POST', route: '/api/ranks', status: 200, ip: '127.0.0.1' };
    writeFileSync(file, JSON.stringify(velha) + '\n' + JSON.stringify(recente) + '\n', 'utf8');

    app = await build(file);

    const entries = auditLines(file);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ method: 'POST', route: '/api/ranks' });
  });
});

describe('what is auditable (isAuditable)', () => {
  // [method, status, a route matched?] → logged?
  const cases: [string, number, boolean, boolean][] = [
    ['POST', 200, true, true], // a mutation that reached its route
    ['PUT', 400, true, true], // ...whatever the route answered
    ['DELETE', 404, true, true], // ...including a 404 from a route that exists (an unknown id)
    ['POST', 404, false, false], // a 404 for a route that does not exist: only probing
    ['POST', 200, false, false], // the SPA fallback answering a POST on a page path: nothing was mutated
    ['POST', 415, false, true], // a guard refusal is logged even with no route
    ['PATCH', 415, true, true],
    ['POST', 403, false, true], // Host/Origin refusals too
    ['GET', 403, false, true], // ...on any method (a rebinding GET)
    ['GET', 200, true, false], // plain reads are noise
    ['HEAD', 200, true, false],
    ['OPTIONS', 404, false, false],
    ['GET', 415, true, false], // a read never gets a 415 from the guard; if it ever did it is not a mutation
  ];
  it.each(cases)('%s %d (route matched: %s) → logged: %s', (method, status, matched, expected) => {
    expect(isAuditable(method, status, matched)).toBe(expected);
  });
});

describe('the cap and the rotation', () => {
  const entry = (n: number): AuditEntry => ({ ts: new Date().toISOString(), method: 'POST', route: '/api/ranks', status: 200 + (n % 2), ip: '127.0.0.1' });
  const size = (f: string): number => statSync(f).size;

  it('the file never passes the cap: the line that would not fit rotates the log to audit.log.1 and starts over', () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    const cap = 1000;
    let rotated = 0;
    for (let i = 0; i < 60; i++) {
      appendAudit(file, entry(i), cap);
      expect(size(file), `after line ${i}`).toBeLessThanOrEqual(cap);
      if (existsSync(rotatedPath(file))) {
        rotated += 1;
        expect(size(rotatedPath(file)), `rotated after line ${i}`).toBeLessThanOrEqual(cap);
      }
    }
    expect(rotated).toBeGreaterThan(0); // the cap was actually reached, or this test proved nothing
    // the newest line is in the live file; there are exactly two files, no third
    expect(auditLines(file).at(-1)).toMatchObject({ status: 201 });
    expect(readdirNames(dir)).toEqual(['audit.log', 'audit.log.1']);
  });

  it('a line is never lost across a rotation while it still fits in the two files', () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    const cap = 1000;
    const total = 12; // ~120 bytes each: 12 lines are > cap (rotates once) and < 2 × cap (nothing is dropped yet)
    for (let i = 0; i < total; i++) appendAudit(file, { ...entry(i), ip: `10.0.0.${i}` }, cap);
    expect(existsSync(rotatedPath(file))).toBe(true);
    const seen = [...auditLines(rotatedPath(file)), ...auditLines(file)].map((l) => l.ip);
    expect(seen).toEqual(Array.from({ length: total }, (_, i) => `10.0.0.${i}`));
  });

  it('a single line bigger than the cap is still written, never dropped', () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    appendAudit(file, entry(0), 10);
    expect(auditLines(file)).toHaveLength(1);
    appendAudit(file, entry(1), 10); // now it rotates: the first one moves to .1, the second is alone in the live file
    expect(auditLines(rotatedPath(file))).toHaveLength(1);
    expect(auditLines(file)).toHaveLength(1);
  });

  it('through the server: guard refusals are logged, and a flood of them stays inside the cap (live file + one rotated file)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    const cap = 2000;
    app = await build(file, cap);
    for (let i = 0; i < 80; i++) {
      const res = await app.inject({ method: 'POST', url: '/api/ranks', headers: { host: 'localhost:5185', origin: 'https://evil.example' }, payload: {} });
      expect(res.statusCode).toBe(403);
      expect(size(file)).toBeLessThanOrEqual(cap);
    }
    expect(existsSync(rotatedPath(file))).toBe(true);
    expect(size(rotatedPath(file))).toBeLessThanOrEqual(cap);
    expect(auditLines(file).every((l) => l.status === 403 && l.route === '/api/ranks')).toBe(true);
  });

  it('the default cap is 1 MiB', () => {
    expect(AUDIT_MAX_BYTES).toBe(1024 * 1024);
  });
});

describe('the boot never falls because of the log', () => {
  const line = (over: Partial<AuditEntry> = {}): string => JSON.stringify({ ts: new Date().toISOString(), method: 'POST', route: '/api/ranks', status: 200, ip: '127.0.0.1', ...over });

  it('with no audit.log → boots, and creates nothing', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    app = await build(file);
    expect(existsSync(file)).toBe(false);
    expect(existsSync(rotatedPath(file))).toBe(false);
  });

  it('with an empty audit.log → boots, and it stays empty', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    writeFileSync(file, '');
    app = await build(file);
    expect(readFileSync(file, 'utf8')).toBe('');
  });

  it('with an invalid line in the middle → boots, the invalid lines go away and the good ones stay', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    writeFileSync(file, [line({ ip: '10.0.0.1' }), '{not json', 'null', '42', '{"ts":"not a date"}', '', line({ ip: '10.0.0.2' })].join('\n') + '\n');
    app = await build(file);
    expect(auditLines(file).map((l) => l.ip)).toEqual(['10.0.0.1', '10.0.0.2']);
  });

  it('with a file ABOVE the cap (injected) → boots, keeps the newest lines inside the cap and drops the oldest', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    const lines = Array.from({ length: 200 }, (_, i) => line({ ip: `10.0.${Math.floor(i / 250)}.${i}` }));
    writeFileSync(file, lines.join('\n') + '\n');
    const cap = 3000;
    expect(statSync(file).size).toBeGreaterThan(cap * 3);

    app = await build(file, cap);

    const kept = auditLines(file);
    expect(statSync(file).size).toBeLessThanOrEqual(cap);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.at(-1)!.ip).toBe('10.0.0.199'); // the newest survived
    expect(kept.some((l) => l.ip === '10.0.0.0')).toBe(false); // the oldest did not
    // what survived is a contiguous tail, in order
    const first = Number(kept[0].ip.split('.')[3]);
    expect(kept.map((l) => Number(l.ip.split('.')[3]))).toEqual(Array.from({ length: kept.length }, (_, i) => first + i));
  });

  it.skipIf(process.platform === 'win32')(
    'the incident itself: a 600 MiB audit.log (a sparse file, no disk used) → boots (skipped on Windows, where truncate fills the file)',
    async () => {
      dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
      const file = join(dir, 'audit.log');
      writeFileSync(file, line({ ip: '10.9.9.9' }) + '\n');
      truncateSync(file, 600 * 1024 * 1024); // ~512 MiB made readFileSync throw ERR_STRING_TOO_LONG inside buildServer
      expect(statSync(file).size).toBe(600 * 1024 * 1024);
      app = await build(file);
      expect(statSync(file).size).toBeLessThanOrEqual(AUDIT_MAX_BYTES);
    },
  );

  it('a failure while pruning is logged and the boot goes on, with the file left as it was', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    const original = line({ ip: '10.0.0.1' }) + '\n';
    writeFileSync(file, original);
    const spy = vi.spyOn(fs, 'readSync').mockImplementation(() => {
      throw new Error('EIO: simulated read failure');
    });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      app = await build(file);
      expect(logged).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      logged.mockRestore();
    }
    expect(readFileSync(file, 'utf8')).toBe(original);
  });

  it('an audit.log that is a directory does not stop the boot either', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    mkdirSync(file);
    app = await build(file);
    expect((await app.inject({ method: 'GET', url: '/api/periods', headers: { host: 'localhost:5185' } })).statusCode).toBe(200);
  });

  it('the rotated file follows the same retention: old lines go, and a file left with nothing is removed', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const file = join(dir, 'audit.log');
    const old = line({ ts: new Date(Date.now() - (AUDIT_RETENTION_DAYS + 5) * 864e5).toISOString(), ip: '10.1.1.1' });
    writeFileSync(file, line({ ip: '10.0.0.1' }) + '\n');
    writeFileSync(rotatedPath(file), old + '\n' + line({ ip: '10.2.2.2' }) + '\n');
    app = await build(file);
    expect(auditLines(rotatedPath(file)).map((l) => l.ip)).toEqual(['10.2.2.2']);
    await app.close();

    writeFileSync(rotatedPath(file), old + '\n');
    app = await build(file);
    expect(existsSync(rotatedPath(file))).toBe(false);
    expect(auditLines(file).map((l) => l.ip)).toEqual(['10.0.0.1']);
  });

  it('pruneAuditLog on its own: no file, no throw', () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    expect(() => pruneAuditLog(join(dir!, 'nothing.log'))).not.toThrow();
  });
});

describe('the SPA fallback does not write lines either', () => {
  it('a POST to a page path that the fallback answers is not a mutation of anything and is not logged', async () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-audit-'));
    const dist = join(dir, 'dist');
    mkdirSync(dist);
    writeFileSync(join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
    const file = join(dir, 'audit.log');
    app = await buildServer({ db: openDb(':memory:'), recorder: new EventEmitter(), webDist: dist, skinsDir: NO_SKINS_DIR, auditFile: file });

    const res = await app.inject({ method: 'POST', url: '/hud', headers: { host: 'localhost:5185' }, payload: {} });
    expect(res.statusCode).toBe(200); // the fallback serves the index for any path
    const api = await app.inject({ method: 'POST', url: '/api/nope', headers: { host: 'localhost:5185' }, payload: {} });
    expect(api.statusCode).toBe(404);
    expect(existsSync(file)).toBe(false);
  });
});

function readdirNames(d: string): string[] {
  return fs.readdirSync(d).sort();
}
