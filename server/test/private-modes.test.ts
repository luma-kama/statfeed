// server/test/private-modes.test.ts
// Owner-only permissions: every folder the app creates under the player's data and
// config folders is 0700 and every file it writes there is 0600. The raws carry other players' nicks and
// platform ids; the tapes and the audit log describe what the player did. None of it is for another account
// on the same machine.
//
// Measured with `fs.statSync(...).mode & 0o777` on a CLEAN folder, under umask 0 (the most permissive one) and
// under a parent folder that is itself 0755 — so what shows up is the mode the code asks for, never the umask
// of whoever runs the suite or a mode inherited from the parent. On Windows there are no POSIX modes (access is
// ACLs inherited from the profile) and the app keeps the platform defaults, so the whole block is skipped there.
import Database from 'better-sqlite3';
import Fastify, { type FastifyInstance } from 'fastify';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendAudit, pruneAuditLog, rotatedPath } from '../src/audit.js';
import { Collector } from '../src/collector.js';
import { writeConfig } from '../src/config.js';
import { abrirFita } from '../src/live-tape.js';
import { compressOne } from '../src/raw-compress.js';
import { openDb, setSetting } from '../src/db.js';
import { PRIVATE_DIR_MODE, PRIVATE_FILE_MODE, backupPrivately, mkdirPrivate, tightenDataDir, tooBroadToTighten } from '../src/private-fs.js';
import { escreverExclusivoERenomear, listenWithFallback } from '../src/server.js';
import { removeTree } from './remove-tree.js';

const posix = process.platform !== 'win32';
const mode = (p: string): string => (fs.statSync(p).mode & 0o777).toString(8);

async function waitFor(cond: () => boolean, ms = 10000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!cond() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
}

describe('private modes on Windows', () => {
  it.skipIf(posix)('the app asks for no mode at all (the platform default stays)', () => {
    expect(PRIVATE_DIR_MODE).toBeUndefined();
    expect(PRIVATE_FILE_MODE).toBeUndefined();
  });
});

describe.skipIf(!posix)('owner-only modes (POSIX; skipped on Windows, where access is ACLs and the defaults stay)', () => {
  let root: string;
  let previousUmask: number | undefined;
  let app: FastifyInstance | undefined;
  let server: net.Server | undefined;
  let collector: Collector | undefined;

  beforeEach(() => {
    try {
      previousUmask = process.umask(0);
    } catch {
      previousUmask = undefined; // a worker thread cannot change it; the expectations hold under any sane umask
    }
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-modes-'));
    fs.chmodSync(root, 0o755);
  });
  afterEach(async () => {
    collector?.stop();
    collector = undefined;
    server?.close();
    server = undefined;
    await app?.close();
    app = undefined;
    if (previousUmask !== undefined) process.umask(previousUmask);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('mkdirPrivate: every level it creates is 0700; a folder that already existed keeps the mode it had', () => {
    const deep = path.join(root, 'a', 'b', 'c');
    mkdirPrivate(deep);
    for (const dir of [path.join(root, 'a'), path.join(root, 'a', 'b'), deep]) expect(mode(dir), dir).toBe('700');
    expect(mode(root)).toBe('755');
    mkdirPrivate(deep); // idempotent
    expect(mode(deep)).toBe('700');
  });

  it('config.json: the config folder is 0700, the file is 0600, and no temporary is left behind', () => {
    const dir = path.join(root, 'cfg', 'statfeed');
    const file = path.join(dir, 'config.json');
    writeConfig({ port: 8123 }, file);
    expect(mode(path.join(root, 'cfg'))).toBe('700');
    expect(mode(dir)).toBe('700');
    expect(mode(file)).toBe('600');
    expect(fs.readdirSync(dir)).toEqual(['config.json']);
    // the next write replaces the file through the temporary: the result is still private
    writeConfig({ port: 8124 }, file);
    expect(mode(file)).toBe('600');
  });

  it('audit.log: the first line creates the file as 0600', () => {
    const file = path.join(root, 'audit.log');
    appendAudit(file, { ts: new Date().toISOString(), method: 'POST', route: '/api/ranks', status: 200, ip: '127.0.0.1' });
    expect(mode(file)).toBe('600');
  });

  it('audit.log: the fresh file after a rotation, and the file a boot prune rewrites, are 0600 too', () => {
    const file = path.join(root, 'audit.log');
    const entry = { ts: new Date().toISOString(), method: 'POST', route: '/api/ranks', status: 200, ip: '127.0.0.1' };
    for (let i = 0; i < 20; i++) appendAudit(file, entry, 500); // rotates several times
    expect(fs.existsSync(rotatedPath(file))).toBe(true);
    expect(mode(file)).toBe('600');
    expect(mode(rotatedPath(file))).toBe('600');

    // a file an older version left looser: the prune replaces it through a private temporary
    fs.chmodSync(file, 0o644);
    pruneAuditLog(file);
    expect(mode(file)).toBe('600');
    expect(fs.readdirSync(root).sort()).toEqual(['audit.log', 'audit.log.1']);
  });

  it('raws: the raw folder is 0700, the raw is 0600 while it is written, and so is the .gz that replaces it', async () => {
    const rawDir = path.join(root, 'data', 'raw');
    server = net.createServer((sock) => {
      sock.on('error', () => {});
      sock.write('{"event":"MatchCreated","data":{}}');
      setTimeout(() => sock.destroy(), 30);
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;

    collector = new Collector({ port, retryMs: 5000, rawDir });
    const rawPath = await new Promise<string>((resolve) => {
      collector!.once('connected', resolve as never);
      collector!.start();
    });
    // `connected` fires in the synchronous sequence that calls createWriteStream; the open() under it is async
    await waitFor(() => fs.existsSync(rawPath));
    expect(mode(path.join(root, 'data'))).toBe('700');
    expect(mode(rawDir)).toBe('700');
    expect(mode(rawPath)).toBe('600');

    // the session closes (the server destroys the socket) and the collector compresses it
    await waitFor(() => !fs.existsSync(rawPath));
    expect(fs.existsSync(rawPath + '.gz')).toBe(true);
    expect(mode(rawPath + '.gz')).toBe('600');
    expect(zlib.gunzipSync(fs.readFileSync(rawPath + '.gz')).toString('utf8')).toContain('MatchCreated');
  });

  it('compressOne (the manual raw:compress too): the .gz is 0600 even when the raw it replaces was looser', async () => {
    const rawDir = path.join(root, 'raw');
    fs.mkdirSync(rawDir);
    const raw = path.join(rawDir, 'session-1.raw.json');
    fs.writeFileSync(raw, '{"event":"A"}', { mode: 0o644 });
    await compressOne(rawDir, 'session-1.raw.json', true);
    expect(mode(raw + '.gz')).toBe('600');
  });

  it('the live tape: the live folder is 0700 and the tape is 0600', async () => {
    const liveDir = path.join(root, 'data', 'live');
    const fita = abrirFita(liveDir, { now: () => 1_760_000_000_000 });
    fita.linha('{"dt":0,"msg":{}}');
    await waitFor(() => fs.existsSync(fita.arquivo));
    fita.fechar();
    expect(mode(liveDir)).toBe('700');
    expect(mode(fita.arquivo)).toBe('600');
  });

  it('the single-instance lock: the exclusive write and the lock that listenWithFallback publishes are 0600', async () => {
    const lockDir = path.join(root, 'locks');
    mkdirPrivate(lockDir);
    const destino = path.join(lockDir, 'statfeed-1.lock');
    expect(escreverExclusivoERenomear(path.join(lockDir, 'x.tmp'), '{}', destino)).toBe(true);
    expect(mode(destino)).toBe('600');

    app = Fastify();
    app.get('/api/ping', () => ({ statfeed: true, pid: process.pid }));
    const probe = net.createServer();
    await new Promise<void>((r) => probe.listen(0, '127.0.0.1', r));
    const preferred = (probe.address() as net.AddressInfo).port;
    await new Promise<void>((r) => probe.close(() => r()));
    const listen = await listenWithFallback(app, preferred, lockDir);
    expect('port' in listen).toBe(true);
    expect(mode(path.join(lockDir, `statfeed-${process.pid}.lock`))).toBe('600');
  });
});

// ── What ALREADY exists keeps its mode — exactly, and with two kinds of exception ────────────────────────────────────────
// The modes are for what the app CREATES. A folder or file that already exists keeps the mode it has, except: (1) the two
// files the app REPLACES through a private temporary (`config.json` on every write, `audit.log` on every boot prune), which
// come out 0600 — tested where they are (config.test.ts, and the audit block above); (2) the DATA folder itself, tightened to
// 0700 at boot when it is the user's (below). The test pins the first half of that sentence: everything else is left alone.
describe.skipIf(!posix)('what already exists keeps its mode (POSIX)', () => {
  let root: string;
  let previousUmask: number | undefined;
  let server: net.Server | undefined;
  let collector: Collector | undefined;

  beforeEach(() => {
    try {
      previousUmask = process.umask(0);
    } catch {
      previousUmask = undefined;
    }
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-keeps-'));
    fs.chmodSync(root, 0o755);
  });
  afterEach(() => {
    collector?.stop();
    collector = undefined;
    server?.close();
    server = undefined;
    if (previousUmask !== undefined) process.umask(previousUmask);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('an existing raw folder (0755) and an old raw in it (0644) are not touched by a new session — only the new raw is 0600', async () => {
    const rawDir = path.join(root, 'raw');
    fs.mkdirSync(rawDir);
    fs.chmodSync(rawDir, 0o755);
    const old = path.join(rawDir, 'session-1.raw.json');
    fs.writeFileSync(old, '{"event":"A"}');
    fs.chmodSync(old, 0o644);

    server = net.createServer((sock) => {
      sock.on('error', () => {});
      sock.write('{"event":"MatchCreated","data":{}}');
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    collector = new Collector({ port: (server.address() as net.AddressInfo).port, retryMs: 5000, rawDir });
    const rawPath = await new Promise<string>((resolve) => {
      collector!.once('connected', resolve as never);
      collector!.start();
    });
    await waitFor(() => fs.existsSync(rawPath));

    expect(mode(rawDir)).toBe('755');
    expect(mode(old)).toBe('644');
    expect(mode(rawPath)).toBe('600');
  });

  it('an existing live folder (0755) keeps its mode; the new tape in it is 0600', async () => {
    const liveDir = path.join(root, 'live');
    fs.mkdirSync(liveDir);
    fs.chmodSync(liveDir, 0o755);
    const fita = abrirFita(liveDir, { now: () => 1_760_000_000_000 });
    fita.linha('{"dt":0,"msg":{}}');
    await waitFor(() => fs.existsSync(fita.arquivo));
    fita.fechar();
    expect(mode(liveDir)).toBe('755');
    expect(mode(fita.arquivo)).toBe('600');
  });

  it('an existing config folder (0755) keeps its mode when config.json is rewritten — the FILE is replaced (0600), the folder is not touched', () => {
    const dir = path.join(root, 'cfg');
    fs.mkdirSync(dir);
    fs.chmodSync(dir, 0o755);
    const file = path.join(dir, 'config.json');
    fs.writeFileSync(file, '{"port":8000}\n');
    fs.chmodSync(file, 0o644);
    writeConfig({ port: 8123 }, file);
    expect(mode(dir)).toBe('755');
    expect(mode(file)).toBe('600');
  });

  it('mkdirPrivate on a folder that exists leaves its mode alone (it only decides the folders it has to create)', () => {
    const dir = path.join(root, 'existing');
    fs.mkdirSync(dir);
    fs.chmodSync(dir, 0o755);
    mkdirPrivate(dir);
    expect(mode(dir)).toBe('755');
  });
});

// ── The data folder that already exists is closed at boot when it is the user's ─────────────────────────────────────────
// An install from before the owner-only modes has a data folder at 0755 with raws, tapes and the database inside. At boot,
// on POSIX, when that folder is the current user's and group/others can get in, it becomes 0700 and ONE line says so. Only
// the folder: with it closed, what is inside is out of reach of every other account, and no file inside is touched.
describe.skipIf(!posix)('an existing data folder is tightened to 0700 when it is the user\'s and open to other accounts (POSIX)', () => {
  let root: string;
  let previousUmask: number | undefined;

  beforeEach(() => {
    try {
      previousUmask = process.umask(0);
    } catch {
      previousUmask = undefined;
    }
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-tighten-'));
    fs.chmodSync(root, 0o755);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (previousUmask !== undefined) process.umask(previousUmask);
    // these tests close folders on purpose (500, 600): an assertion that fails halfway must not leave one behind, closed, for the
    // `rm -rf` of the temp folder above it to die on (the permission goes back first — remove-tree.ts)
    removeTree(root);
  });

  /** A data folder as an older version left it: 0755, with a database (0644), a raw folder (0755) and a raw in it (0644). */
  function oldDataFolder(folderMode = 0o755): string {
    const dir = path.join(root, 'data');
    fs.mkdirSync(path.join(dir, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'statfeed.db'), 'db');
    fs.writeFileSync(path.join(dir, 'raw', 'session-1.raw.json'), '{"event":"A"}');
    fs.chmodSync(path.join(dir, 'statfeed.db'), 0o644);
    fs.chmodSync(path.join(dir, 'raw'), 0o755);
    fs.chmodSync(path.join(dir, 'raw', 'session-1.raw.json'), 0o644);
    fs.chmodSync(dir, folderMode);
    return dir;
  }
  const lines = (): { log: (l: string) => void; said: string[] } => {
    const said: string[] = [];
    return { log: (l) => said.push(l), said };
  };

  it('a folder of the user\'s, open to others: becomes 0700, ONE line is logged, and nothing inside is touched', () => {
    const dir = oldDataFolder();
    const { log, said } = lines();
    expect(tightenDataDir(dir, { log })).toBe('tightened');
    expect(mode(dir)).toBe('700');
    expect(mode(path.join(dir, 'statfeed.db'))).toBe('644');
    expect(mode(path.join(dir, 'raw'))).toBe('755');
    expect(mode(path.join(dir, 'raw', 'session-1.raw.json'))).toBe('644');
    expect(said).toHaveLength(1);
    expect(said[0]).toContain(dir);
    expect(said[0]).toContain('755'); // the mode it had
    expect(said[0]).toContain('700');
    expect(said[0]).toContain('[statfeed]');
  });

  it('the next boot finds it private: nothing changes and nothing is said', () => {
    const dir = oldDataFolder();
    tightenDataDir(dir, { log: () => {} });
    const { log, said } = lines();
    expect(tightenDataDir(dir, { log })).toBe('private');
    expect(mode(dir)).toBe('700');
    expect(said).toEqual([]);
  });

  it.each(['750', '705', '770', '701', '775', '777', '2755'])('any group/other bit is enough: %s → 0700', (octal) => {
    const dir = oldDataFolder(parseInt(octal, 8));
    expect(tightenDataDir(dir, { log: () => {} })).toBe('tightened');
    expect(mode(dir)).toBe('700');
  });

  it.each(['700', '500', '600'])('a folder that is already owner-only (%s) is left exactly as it is', (octal) => {
    const dir = oldDataFolder(0o700);
    fs.chmodSync(dir, parseInt(octal, 8));
    const { log, said } = lines();
    expect(tightenDataDir(dir, { log })).toBe('private');
    expect(mode(dir)).toBe(octal);
    expect(said).toEqual([]);
  });

  it('a folder that is NOT the user\'s (another uid) is never touched, and says nothing', () => {
    const dir = oldDataFolder();
    const { log, said } = lines();
    expect(tightenDataDir(dir, { log, uid: process.getuid!() + 1 })).toBe('skipped');
    expect(mode(dir)).toBe('755');
    expect(said).toEqual([]);
  });

  it('on Windows nothing happens: the folder is left alone and nothing is said', () => {
    const dir = oldDataFolder();
    const { log, said } = lines();
    expect(tightenDataDir(dir, { log, platform: 'win32' })).toBe('skipped');
    expect(mode(dir)).toBe('755');
    expect(said).toEqual([]);
  });

  it('the home folder, or a folder that CONTAINS it, is never tightened — a data folder set to ~ must not close the whole home', () => {
    const dir = oldDataFolder();
    const itself = lines();
    expect(tightenDataDir(dir, { log: itself.log, home: dir })).toBe('skipped');
    expect(mode(dir)).toBe('755');
    expect(itself.said).toHaveLength(1);
    expect(itself.said[0]).toMatch(/home/i);

    const parent = lines();
    expect(tightenDataDir(dir, { log: parent.log, home: path.join(dir, 'raw', 'someone') })).toBe('skipped');
    expect(mode(dir)).toBe('755');
    expect(parent.said).toHaveLength(1);
  });

  // pure, on strings: the real root is never handed to `chmod` by a test, whoever runs it
  it('too broad to be a data folder: a root, the home folder, or a folder that contains it — and nothing else', () => {
    expect(tooBroadToTighten('/', '/home/ana')).toBe(true); // a root contains the home folder: the same rule covers it
    expect(tooBroadToTighten('/', '/')).toBe(true); // a home that IS the root (HOME=/ in a container)
    expect(tooBroadToTighten('/home/ana', '/home/ana')).toBe(true);
    expect(tooBroadToTighten('/home', '/home/ana')).toBe(true);
    expect(tooBroadToTighten('/home/ana/.local/share/statfeed', '/home/ana')).toBe(false);
    expect(tooBroadToTighten('/srv/statfeed', '/home/ana')).toBe(false);
    expect(tooBroadToTighten('/home/ana2', '/home/ana')).toBe(false); // a sibling with the same prefix is not an ancestor
    expect(tooBroadToTighten('/home/ana/Work', '/home/ana')).toBe(false); // below home is the user's own business
  });

  it('a folder whose name starts with two dots is still a folder: it does not hide the home folder that lives under it', () => {
    expect(tooBroadToTighten('/data', '/data/..cache/ana')).toBe(true); // `..cache` is a name, not "the parent"
    expect(tooBroadToTighten('/data/..cache', '/data/..cache/ana')).toBe(true);
    expect(tooBroadToTighten('/data/..cache/ana', '/data')).toBe(false); // the other way round: a folder INSIDE home is the user's own business
  });

  it('when the home folder cannot be located, the folder is left alone — and the boot does not fall: one line says why', () => {
    const dir = oldDataFolder();
    vi.spyOn(os, 'homedir').mockImplementation(() => {
      throw Object.assign(new Error('ENOENT: no home folder for this user'), { code: 'ENOENT' });
    });
    const { log, said } = lines();
    let result: unknown;
    expect(() => {
      result = tightenDataDir(dir, { log });
    }).not.toThrow();
    expect(result).toBe('skipped');
    expect(mode(dir)).toBe('755');
    expect(said).toHaveLength(1);
    expect(said[0]).toContain(dir);
    expect(said[0]).toMatch(/home folder could not be located/);
  });

  it('a home folder that was given is not looked up (the seam is the only thing a test hands it)', () => {
    const dir = oldDataFolder();
    const lookup = vi.spyOn(os, 'homedir');
    expect(tightenDataDir(dir, { log: () => {}, home: path.join(root, 'elsewhere') })).toBe('tightened');
    expect(lookup).not.toHaveBeenCalled();
  });

  it('a chmod the filesystem refuses does not stop the boot: skipped, with one line saying why', () => {
    const dir = oldDataFolder();
    vi.spyOn(fs, 'chmodSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM: operation not permitted, chmod'), { code: 'EPERM' });
    });
    const { log, said } = lines();
    expect(() => tightenDataDir(dir, { log })).not.toThrow();
    expect(tightenDataDir(dir, { log })).toBe('skipped');
    expect(said.length).toBeGreaterThan(0);
    expect(said.join(' ')).toContain('EPERM');
  });

  it('a path that is a file, or does not exist, is skipped without throwing or saying anything', () => {
    const file = path.join(root, 'just-a-file');
    fs.writeFileSync(file, 'x');
    const { log, said } = lines();
    expect(tightenDataDir(file, { log })).toBe('skipped');
    expect(tightenDataDir(path.join(root, 'nothing-here'), { log })).toBe('skipped');
    expect(said).toEqual([]);
  });

  it('a link to a folder of the user\'s: the folder it points to IS the data folder, and it is the one tightened', () => {
    const dir = oldDataFolder();
    const link = path.join(root, 'link-to-data');
    fs.symlinkSync(dir, link);
    expect(tightenDataDir(link, { log: () => {} })).toBe('tightened');
    expect(mode(dir)).toBe('700');
  });
});

// ── What SQLite creates, and the backup a backfill takes ────────────────────────────────────────────────────────────────────
// SQLite ON ITS OWN creates the database files with the process umask (644 under 022) and gives -wal and -shm the mode of the
// .db they belong to: the first test pins the first on SQLite itself (`new Database`, not `openDb`), the second pins the other.
// `openDb` does not leave the .db to SQLite: it creates the file 0600 before SQLite opens it, so the .db and its companions are
// all 0600 — that is what the describe 'the database and its -wal, -shm and -journal are born 0600 (POSIX)' pins, in its test
// 'statfeed.db, statfeed.db-wal, statfeed.db-shm and statfeed.db-journal are 0600 under umask 022'. The rest of this block is
// the backup of a backfill, which IS a file the app creates and has to be private from its first byte.
describe.skipIf(!posix)('what SQLite creates, and the backup a backfill takes (POSIX)', () => {
  let root: string;
  let dir: string;
  let previousUmask: number | undefined;

  /** Runs `fn` under `mask` (the folder and the files are created inside it) and puts the umask back. */
  async function underUmask<T>(mask: number, fn: () => Promise<T> | T): Promise<T> {
    try {
      previousUmask = process.umask(mask);
    } catch {
      previousUmask = undefined; // a worker thread cannot change it
    }
    try {
      return await fn();
    } finally {
      if (previousUmask !== undefined) process.umask(previousUmask);
    }
  }

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-sqlite-modes-'));
    dir = path.join(root, 'data');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    removeTree(root);
  });

  it('SQLite alone creates statfeed.db, its -wal and its -shm with the umask (644 under 022), not 600: that is why openDb creates the .db 0600 first', async () => {
    await underUmask(0o022, () => {
      mkdirPrivate(dir);
      const db = new Database(path.join(dir, 'statfeed.db')); // SQLite on its own, without openDb's createPrivateFile
      try {
        db.pragma('journal_mode = WAL');
        db.exec('CREATE TABLE t (k TEXT)');
        db.prepare('INSERT INTO t (k) VALUES (?)').run('v'); // a write: the -wal and the -shm exist while the connection is open
        expect(mode(dir)).toBe('700');
        expect(mode(path.join(dir, 'statfeed.db'))).toBe('644');
        expect(mode(path.join(dir, 'statfeed.db-wal'))).toBe('644');
        expect(mode(path.join(dir, 'statfeed.db-shm'))).toBe('644');
      } finally {
        db.close();
      }
    });
  });

  it('the sidecars copy the mode of the .db they belong to: a database created 0600 first has a 0600 -wal and a 0600 -shm', async () => {
    await underUmask(0o022, () => {
      mkdirPrivate(dir);
      fs.closeSync(fs.openSync(path.join(dir, 'statfeed.db'), 'wx', 0o600));
      const db = openDb(path.join(dir, 'statfeed.db'));
      try {
        setSetting(db, 'k', 'v');
        for (const name of ['statfeed.db', 'statfeed.db-wal', 'statfeed.db-shm']) expect(mode(path.join(dir, name)), name).toBe('600');
      } finally {
        db.close();
      }
    });
  });

  it('the backup of a real database is 0600 under the most permissive umask, holds the data, and leaves no sidecar behind', async () => {
    await underUmask(0, async () => {
      mkdirPrivate(dir);
      const db = openDb(path.join(dir, 'statfeed.db'));
      try {
        setSetting(db, 'k', 'v');
        const dest = path.join(dir, 'statfeed.backup-1.db');
        await backupPrivately(db, dest);
        expect(mode(dest)).toBe('600'); // SQLite alone would have made it 644
        const copy = openDb(dest);
        try {
          expect(copy.prepare("SELECT value FROM settings WHERE key = 'k'").get()).toEqual({ value: 'v' });
        } finally {
          copy.close();
        }
        expect(fs.readdirSync(dir).filter((n) => n.startsWith('statfeed.backup-1'))).toEqual(['statfeed.backup-1.db']);
      } finally {
        db.close();
      }
    });
  });

  it('it is private before SQLite writes a byte: the file already exists, empty and 0600, when db.backup is called', async () => {
    await underUmask(0, async () => {
      mkdirPrivate(dir);
      const dest = path.join(dir, 'statfeed.backup-2.db');
      let seen: { mode: string; size: number } | undefined;
      const fake = {
        backup: async (d: string): Promise<void> => {
          seen = { mode: mode(d), size: fs.statSync(d).size };
        },
      };
      await backupPrivately(fake, dest);
      expect(seen).toEqual({ mode: '600', size: 0 });
    });
  });

  it('a name that is taken is an error, never an overwrite: the existing file keeps its content and nothing is backed up', async () => {
    mkdirPrivate(dir);
    const dest = path.join(dir, 'statfeed.backup-3.db');
    fs.writeFileSync(dest, 'an earlier backup');
    const backup = vi.fn(async () => undefined);
    await expect(backupPrivately({ backup }, dest)).rejects.toMatchObject({ code: 'EEXIST' });
    expect(fs.readFileSync(dest, 'utf8')).toBe('an earlier backup');
    expect(backup).not.toHaveBeenCalled();
  });

  it('whatever the backup does to the file, it ends 0600: makePrivate runs once more at the end', async () => {
    await underUmask(0, async () => {
      mkdirPrivate(dir);
      const dest = path.join(dir, 'statfeed.backup-4.db');
      const fake = {
        backup: async (d: string): Promise<void> => {
          fs.writeFileSync(d, 'x');
          fs.chmodSync(d, 0o644); // a backup that replaced the file's mode
        },
      };
      await backupPrivately(fake, dest);
      expect(mode(dest)).toBe('600');
    });
  });

  it('a backup that fails removes the file this call created and rethrows the real error — a truncated backup is worse than none', async () => {
    mkdirPrivate(dir);
    const dest = path.join(dir, 'statfeed.backup-5.db');
    const fake = {
      backup: async (d: string): Promise<void> => {
        fs.writeFileSync(d, 'half a database');
        throw Object.assign(new Error('SQLITE_FULL: database or disk is full'), { code: 'SQLITE_FULL' });
      },
    };
    await expect(backupPrivately(fake, dest)).rejects.toMatchObject({ code: 'SQLITE_FULL' });
    expect(fs.existsSync(dest)).toBe(false);
  });

  it('a chmod the filesystem refuses does not make the backup fail: it says so and the backup stands', async () => {
    mkdirPrivate(dir);
    const dest = path.join(dir, 'statfeed.backup-6.db');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(fs, 'chmodSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM: operation not permitted, chmod'), { code: 'EPERM' });
    });
    const fake = {
      backup: async (d: string): Promise<void> => {
        fs.writeFileSync(d, 'a whole database');
      },
    };
    await expect(backupPrivately(fake, dest)).resolves.toBeUndefined();
    expect(fs.readFileSync(dest, 'utf8')).toBe('a whole database');
    expect(warn.mock.calls.flat().join(' ')).toContain('owner-only');
  });
});

// The database is the one file the app does not write itself: SQLite creates it, and gives -wal, -shm and -journal the
// mode of the .db (measured). Under umask 022 a database SQLite created alone is 0644, and so are its three
// companions; where the data folder could not be closed (a home or a root, `tightenDataDir`), that is every match of the
// player readable by every account. So `openDb` creates it 0600 first. Measured here under umask 022 - the usual one,
// the one that shows the difference - with a control file proving that umask is the one in effect.
describe.skipIf(!posix)('the database and its -wal, -shm and -journal are born 0600 (POSIX)', () => {
  let root: string;
  let previousUmask: number;
  const opened: Array<{ close(): void }> = [];

  beforeEach(() => {
    previousUmask = process.umask(0o022);
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-dbmodes-'));
  });
  afterEach(() => {
    for (const db of opened.splice(0)) db.close();
    process.umask(previousUmask);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('statfeed.db, statfeed.db-wal, statfeed.db-shm and statfeed.db-journal are 0600 under umask 022', async () => {
    const { openDb } = await import('../src/db.js');
    const dataDir = path.join(root, 'data');
    mkdirPrivate(dataDir);
    const control = path.join(root, 'control.txt');
    fs.writeFileSync(control, 'x');
    expect(mode(control), 'the umask in effect is 022 (a plain file comes out 0644)').toBe('644');

    const file = path.join(dataDir, 'statfeed.db');
    const db = openDb(file);
    opened.push(db);
    db.prepare("INSERT INTO settings (key, value) VALUES ('ui.probe', 'x')").run();
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
    for (const f of [file, `${file}-wal`, `${file}-shm`]) {
      expect(fs.existsSync(f), f).toBe(true);
      expect(mode(f), f).toBe('600');
    }
    // the rollback journal: PERSIST keeps the -journal file after the transaction, to be measured
    expect(db.pragma('journal_mode = PERSIST', { simple: true })).toBe('persist');
    db.prepare("INSERT INTO settings (key, value) VALUES ('ui.probe2', 'y')").run();
    expect(fs.existsSync(`${file}-journal`)).toBe(true);
    expect(mode(`${file}-journal`)).toBe('600');
  });

  it('an existing database keeps the mode it has (only what the app creates is born owner-only), and a link is not followed', async () => {
    const { openDb } = await import('../src/db.js');
    const file = path.join(root, 'old.db');
    fs.writeFileSync(file, '');
    fs.chmodSync(file, 0o640);
    opened.push(openDb(file));
    expect(mode(file)).toBe('640');
    // a dangling link at the database's name: nothing is created through it
    const target = path.join(root, 'elsewhere.db');
    const link = path.join(root, 'linked.db');
    fs.symlinkSync(target, link);
    const { createPrivateFile } = await import('../src/db.js');
    createPrivateFile(link);
    expect(fs.existsSync(target)).toBe(false);
  });
});

// What every existing install has: a database an OLDER version made — SQLite alone, under the usual umask 022. The .db is 0644, in
// WAL mode, with rows; its -wal and -shm are 0644 too (alive while a connection is open, or left behind by a process that was
// killed). `openDb` takes it as it is: the same files (same inodes), the same modes (nothing is re-moded), the rows — the ones
// still only in the -wal included — and the WAL mode. "A database the app creates is born 0600" is for databases that do not
// exist yet; one that is already there keeps the mode it has, and the 0700 data folder is what protects it.
describe.skipIf(!posix)('a database an older version made (SQLite alone, umask 022) passes through openDb as it was (POSIX)', () => {
  let root: string;
  let previousUmask: number | undefined;
  const opened: Array<{ close(): void }> = [];

  beforeEach(() => {
    try {
      previousUmask = process.umask(0o022);
    } catch {
      previousUmask = undefined; // a worker thread cannot change it
    }
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-olddb-'));
  });
  afterEach(() => {
    for (const db of opened.splice(0).reverse()) db.close();
    if (previousUmask !== undefined) process.umask(previousUmask);
    removeTree(root);
  });

  const companions = (file: string): string[] => [file, `${file}-wal`, `${file}-shm`];
  const modes = (file: string): string[] => companions(file).map(mode);
  /** For each of the three files, its name, its mode and its inode: what "the same files, not re-moded" is measured with. */
  const identity = (file: string): string[] =>
    companions(file).map((f) => `${path.basename(f)} ${mode(f)} ${fs.statSync(f).ino}`);

  /** The database as an older version left it: SQLite alone, WAL, one row that is still only in the -wal. The connection is open. */
  function olderDatabase(file: string): Database.Database {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const old = new Database(file);
    opened.push(old);
    old.pragma('journal_mode = WAL');
    old.pragma('wal_autocheckpoint = 0'); // nothing moves from the -wal into the .db behind the test's back
    old.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    old.prepare("INSERT INTO settings (key, value) VALUES ('k', 'v')").run();
    return old;
  }

  it('0644 .db, -wal and -shm, a row only in the -wal and a connection still open: the files, the modes, the row and the WAL are kept', () => {
    const file = path.join(root, 'statfeed.db');
    olderDatabase(file);
    expect(modes(file)).toEqual(['644', '644', '644']); // the premise: this is what an older version left
    expect(fs.statSync(`${file}-wal`).size).toBeGreaterThan(0); // and the row is in the -wal, not yet in the .db
    const before = identity(file);

    const db = openDb(file);
    opened.push(db);
    expect(identity(file)).toEqual(before); // the same three files, not one of them re-moded
    expect(db.prepare("SELECT value FROM settings WHERE key = 'k'").get()).toEqual({ value: 'v' });
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');

    // and it goes on working in place: a write through the new connection lands in the same -wal, which stays 0644
    db.prepare("INSERT INTO settings (key, value) VALUES ('k2', 'v2')").run();
    expect(identity(file)).toEqual(before);
    expect(db.prepare("SELECT value FROM settings WHERE key = 'k2'").get()).toEqual({ value: 'v2' });
  });

  it('the same state left behind by a process that was killed — a -wal with committed rows and a stale -shm, no connection open', () => {
    const live = path.join(root, 'live', 'statfeed.db');
    const left = path.join(root, 'left', 'statfeed.db');
    olderDatabase(live); // its connection stays open while the files are copied: the disk looks as it does after a kill -9
    fs.mkdirSync(path.dirname(left), { recursive: true });
    companions(live).forEach((from, i) => fs.copyFileSync(from, companions(left)[i]));
    expect(modes(left)).toEqual(['644', '644', '644']);
    const before = identity(left);

    const db = openDb(left);
    opened.push(db);
    expect(identity(left)).toEqual(before);
    expect(db.prepare("SELECT value FROM settings WHERE key = 'k'").get()).toEqual({ value: 'v' }); // recovered from the -wal
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
  });

  it('and a database nobody has made yet is the other case: born 0600 with its companions, not 0644', () => {
    const file = path.join(root, 'fresh', 'statfeed.db');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = openDb(file);
    opened.push(db);
    db.prepare("INSERT INTO settings (key, value) VALUES ('k', 'v')").run();
    expect(modes(file)).toEqual(['600', '600', '600']);
  });
});
