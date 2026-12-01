// server/test/open-db-link.test.ts — `openDb` refuses a link at the database's own name (POSIX).
//
// `createPrivateFile` (db.ts) makes the database 0600 before SQLite opens it, and it never creates through a link (`O_EXCL`).
// But `openDb` hands the SAME name to SQLite right after, and SQLite follows the link: with a dangling link at the name, the
// file at the far end is created by SQLite alone, with the process umask (644 under 022), and its -wal and -shm copy that mode.
// Measured: `ln -s D/elsewhere.db D/linked.db`, `openDb('D/linked.db')` and one write under umask 022 left `644` on the far end
// and on its -wal. So `openDb` looks at the name first (`lstat`) and refuses.
// These tests go through `openDb`, not through `createPrivateFile` alone (private-modes.test.ts pins that one): the hole was in
// what happens BETWEEN the two.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkAfterOpen, createPrivateFile, openDb, sameFile } from '../src/db.js';
import { removeTree } from './remove-tree.js';

const posix = process.platform !== 'win32';
const mode = (p: string): string => (fs.statSync(p).mode & 0o777).toString(8);

describe.skipIf(!posix)('openDb refuses a link at the database name (POSIX)', () => {
  let root: string;
  let dir: string;
  let previousUmask: number | undefined;
  const opened: Array<{ close(): void }> = [];

  beforeEach(() => {
    try {
      previousUmask = process.umask(0o022); // the usual one: the umask under which the far end of the link used to come out 644
    } catch {
      previousUmask = undefined; // a worker thread cannot change it
    }
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-dblink-'));
    dir = path.join(root, 'data');
    fs.mkdirSync(dir, { mode: 0o700 });
  });
  afterEach(() => {
    for (const db of opened.splice(0)) db.close();
    if (previousUmask !== undefined) process.umask(previousUmask);
    removeTree(root);
  });

  // [how the link is written, so that an absolute and a relative target both count]
  const targets: Array<[string, (far: string) => string]> = [
    ['an absolute target', (far) => far],
    ['a relative target', (far) => path.basename(far)],
  ];

  it.each(targets)('a DANGLING link (%s): openDb throws before anything is created — not the far end, not a -wal or a -shm', (_name, write) => {
    const far = path.join(dir, 'elsewhere.db');
    const link = path.join(dir, 'linked.db');
    fs.symlinkSync(write(far), link);
    expect(() => openDb(link)).toThrow(/is a link/);
    expect(fs.existsSync(far)).toBe(false);
    expect(fs.readdirSync(dir)).toEqual(['linked.db']); // the link and nothing else: no far end, no -wal, no -shm, no -journal
    expect(fs.readlinkSync(link)).toBe(write(far)); // the link itself was not touched
  });

  it.each(targets)('a link to a database that ALREADY exists (%s): refused too, and the far end is left exactly as it was', (_name, write) => {
    const far = path.join(dir, 'real.db');
    const link = path.join(dir, 'linked.db');
    fs.writeFileSync(far, '');
    fs.chmodSync(far, 0o640);
    fs.symlinkSync(write(far), link);
    expect(() => openDb(link)).toThrow(/is a link/);
    expect(fs.statSync(far).size).toBe(0); // SQLite following the link would have written its header and its schema
    expect(mode(far)).toBe('640'); // and not one mode was touched
    expect(fs.readdirSync(dir).sort()).toEqual(['linked.db', 'real.db']);
  });

  it('a link to a link is refused by the first one: the name itself is what is looked at', () => {
    const far = path.join(dir, 'real.db');
    const middle = path.join(dir, 'middle.db');
    const link = path.join(dir, 'linked.db');
    fs.writeFileSync(far, '');
    fs.symlinkSync(far, middle);
    fs.symlinkSync(middle, link);
    expect(() => openDb(link)).toThrow(/is a link/);
    expect(fs.statSync(far).size).toBe(0);
  });

  it('the error says what it refused and why, names both ends of the link, and says what to do', () => {
    const far = path.join(dir, 'elsewhere.db');
    const link = path.join(dir, 'linked.db');
    fs.symlinkSync(far, link);
    let error: Error | undefined;
    try {
      openDb(link);
    } catch (e) {
      error = e as Error;
    }
    expect(error).toBeInstanceOf(Error);
    const text = error!.message;
    expect(text).toContain('[statfeed] ABORTED');
    expect(text).toContain(link);
    expect(text).toContain(far);
    expect(text).toContain('umask');
    expect(text).toContain('Nothing was created or opened');
    expect(text).toContain('STATFEED_DATA_DIR');
  });

  it('only the database NAME is looked at: a data FOLDER that is a link (a disk moved elsewhere) opens, and the database in it is born 0600', () => {
    const real = path.join(root, 'real-data');
    const viaLink = path.join(root, 'link-to-data');
    fs.mkdirSync(real, { mode: 0o700 });
    fs.symlinkSync(real, viaLink);
    const db = openDb(path.join(viaLink, 'statfeed.db'));
    opened.push(db);
    db.prepare("INSERT INTO settings (key, value) VALUES ('probe', 'x')").run();
    expect(fs.lstatSync(path.join(real, 'statfeed.db')).isSymbolicLink()).toBe(false);
    for (const name of ['statfeed.db', 'statfeed.db-wal', 'statfeed.db-shm']) expect(mode(path.join(real, name)), name).toBe('600');
  });

  it('it is the link that is refused, not the name: once the link is gone the same name opens, and the database is a plain file born 0600', () => {
    const far = path.join(dir, 'elsewhere.db');
    const name = path.join(dir, 'statfeed.db');
    fs.symlinkSync(far, name);
    expect(() => openDb(name)).toThrow(/is a link/);
    fs.unlinkSync(name);
    const db = openDb(name);
    opened.push(db);
    expect(fs.lstatSync(name).isSymbolicLink()).toBe(false);
    expect(mode(name)).toBe('600');
    expect(fs.existsSync(far)).toBe(false);
  });

  it('a database that is a plain file, and the in-memory one, open as before', () => {
    const name = path.join(dir, 'statfeed.db');
    const file = openDb(name);
    opened.push(file);
    file.prepare("INSERT INTO settings (key, value) VALUES ('probe', 'x')").run();
    expect(mode(name)).toBe('600');
    const memory = openDb(':memory:');
    opened.push(memory);
    expect(memory.prepare('SELECT count(*) AS n FROM settings').get()).toEqual({ n: 0 });
  });
});

// The companions. Measured (SQLite 3.53.2, the one better-sqlite3 bundles): SQLite itself will not open a link at `-wal`, `-shm` or
// `-journal`, dangling or pointing at a file that exists (SQLITE_CANTOPEN, nothing created, the far end untouched). So the refusal
// of `openDb` is not what stands between the data and the far end there; it is the same rule with the same message, before
// anything exists, instead of "unable to open database file". The tests below pin that the message and the order are ours.
describe.skipIf(!posix)('openDb refuses a link at -wal, -shm and -journal too (POSIX)', () => {
  let root: string;
  let dir: string;
  let previousUmask: number | undefined;

  beforeEach(() => {
    try {
      previousUmask = process.umask(0o022);
    } catch {
      previousUmask = undefined;
    }
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-dblink-side-'));
    dir = path.join(root, 'data');
    fs.mkdirSync(dir, { mode: 0o700 });
  });
  afterEach(() => {
    if (previousUmask !== undefined) process.umask(previousUmask);
    removeTree(root);
  });

  const cases = ['-wal', '-shm', '-journal'].flatMap((suffix) => ['dangling', 'existing'].map((kind) => [suffix, kind] as const));

  it.each(cases)('a link planted at %s (%s target): refused with the same rule and message, before the database or anything else is created', (suffix, kind) => {
    const name = path.join(dir, 'statfeed.db');
    const far = path.join(dir, `victim${suffix}`);
    if (kind === 'existing') {
      fs.writeFileSync(far, 'SENTINEL');
      fs.chmodSync(far, 0o640);
    }
    fs.symlinkSync(far, name + suffix);
    let error: Error | undefined;
    try {
      openDb(name);
    } catch (e) {
      error = e as Error;
    }
    expect(error?.message).toContain('[statfeed] ABORTED');
    expect(error?.message).toContain(`${name}${suffix}`); // it names the companion that is the link
    expect(error?.message).toContain('is a link');
    expect(error?.message).toContain('Nothing was created or opened');
    expect(fs.existsSync(name), 'the database itself was not created').toBe(false);
    if (kind === 'existing') {
      expect(fs.readFileSync(far, 'utf8')).toBe('SENTINEL');
      expect(mode(far)).toBe('640');
      expect(fs.readdirSync(dir).sort()).toEqual([`statfeed.db${suffix}`, `victim${suffix}`]);
    } else {
      expect(fs.readdirSync(dir)).toEqual([`statfeed.db${suffix}`]); // the link and nothing else: the far end was not made
    }
  });

  it.each(['-wal', '-shm', '-journal'])('with a database that is already there, a link planted at %s is refused and the database is not touched', (suffix) => {
    const name = path.join(dir, 'statfeed.db');
    const db = openDb(name);
    db.prepare("INSERT INTO settings (key, value) VALUES ('probe', 'x')").run();
    db.close();
    for (const s of ['-wal', '-shm', '-journal']) fs.rmSync(name + s, { force: true }); // closed cleanly: only the plain file is left
    const before = fs.statSync(name);
    fs.symlinkSync(path.join(dir, `victim${suffix}`), name + suffix);
    expect(() => openDb(name)).toThrow(/is a link/);
    const after = fs.statSync(name);
    expect([after.ino, after.size, after.mtimeMs]).toEqual([before.ino, before.size, before.mtimeMs]);
    expect(fs.existsSync(path.join(dir, `victim${suffix}`))).toBe(false);
  });
});

// The race. The name is looked at, the file made, and only then does SQLite open it; a name that is swapped in between is
// followed by SQLite (better-sqlite3 does not expose SQLITE_OPEN_NOFOLLOW). So the name is looked at AGAIN after the open, and
// compared with what was seen before. Each test swaps the name at an exact instant through a spy on `fs` — the instant is the
// moment `createPrivateFile` has just closed the file it made (between the creation and the open), or the moment it is about to
// make it (between the look and the creation) — and every one asserts that the hook fired, so a refactor that moves the call
// cannot turn a test into a vacuous pass. What is NOT closed, and is declared in db.ts: SQLite creates the far end, empty, at
// the instant it opens, before the second look; the tests below assert it stays empty and that no companion is ever created.
describe.skipIf(!posix)('the name is swapped between the look and SQLite\'s open (POSIX)', () => {
  let root: string;
  let dir: string;
  let previousUmask: number | undefined;

  beforeEach(() => {
    try {
      previousUmask = process.umask(0o022);
    } catch {
      previousUmask = undefined;
    }
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-dblink-race-'));
    dir = path.join(root, 'data');
    fs.mkdirSync(dir, { mode: 0o700 });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (previousUmask !== undefined) process.umask(previousUmask);
    removeTree(root);
  });

  const companions = (): string[] => fs.readdirSync(dir).filter((n) => /-(wal|shm|journal)$/.test(n));

  /** Runs `swap` once, right after `createPrivateFile` closed the file it made. Returns whether it ran. */
  function swapAfterCreation(name: string, swap: () => void): { fired: () => boolean } {
    const realClose = fs.closeSync;
    let fired = false;
    vi.spyOn(fs, 'closeSync').mockImplementation(((fd: number) => {
      realClose(fd);
      if (!fired && fs.lstatSync(name, { throwIfNoEntry: false })?.isFile()) {
        fired = true;
        swap();
      }
    }) as never);
    return { fired: () => fired };
  }

  it('swapped for a link after the creation: SQLite follows it, the second look finds it, the connection is closed and nothing is written', () => {
    const name = path.join(dir, 'statfeed.db');
    const far = path.join(dir, 'elsewhere.db');
    const hook = swapAfterCreation(name, () => {
      fs.unlinkSync(name);
      fs.symlinkSync(far, name);
    });
    const close = vi.spyOn(Database.prototype, 'close');
    let error: Error | undefined;
    try {
      openDb(name);
    } catch (e) {
      error = e as Error;
    }
    expect(hook.fired(), 'the swap happened').toBe(true);
    expect(error?.message).toContain('is a link');
    expect(error?.message).toContain('while SQLite was opening it');
    expect(close).toHaveBeenCalledTimes(1); // the connection SQLite opened through the link is closed
    expect(companions()).toEqual([]); // no -wal, no -shm, no -journal: nothing was written through the name
    expect(fs.existsSync(far) ? fs.statSync(far).size : 0).toBe(0); // the declared leftover: the far end, if SQLite made it, is empty
  });

  it('swapped for a different file after the creation: the identity changed, so it is refused and what replaced it is untouched', () => {
    const name = path.join(dir, 'statfeed.db');
    const other = path.join(dir, 'other.db');
    const hook = swapAfterCreation(name, () => {
      fs.writeFileSync(other, '');
      fs.renameSync(other, name); // a different file now has the name: a different inode, and no link at all
    });
    const close = vi.spyOn(Database.prototype, 'close');
    expect(() => openDb(name)).toThrow(/replaced meanwhile/);
    expect(hook.fired(), 'the swap happened').toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
    expect(fs.statSync(name).size).toBe(0); // no schema, no byte: SQLite opened it and nothing was written
    expect(companions()).toEqual([]);
  });

  it('a database that was already there and is swapped for another file before the open is refused the same way', () => {
    const name = path.join(dir, 'statfeed.db');
    openDb(name).close();
    const other = path.join(dir, 'other.db');
    let fired = false;
    const realOpen = fs.openSync;
    vi.spyOn(fs, 'openSync').mockImplementation(((file: fs.PathLike, ...rest: unknown[]) => {
      if (!fired && String(file) === name) {
        fired = true; // createPrivateFile is about to try to make it: the name is replaced right before (EEXIST either way)
        fs.writeFileSync(other, '');
        fs.renameSync(other, name);
      }
      return (realOpen as (...a: unknown[]) => number)(file, ...rest);
    }) as never);
    expect(() => openDb(name)).toThrow(/replaced meanwhile/);
    expect(fired, 'the swap happened').toBe(true);
    expect(fs.statSync(name).size).toBe(0);
  });

  it('the name appears as a link between the look and the creation: refused before SQLite is even asked, and nothing is created through it', () => {
    const name = path.join(dir, 'statfeed.db');
    const far = path.join(dir, 'elsewhere.db');
    let fired = false;
    const realOpen = fs.openSync;
    vi.spyOn(fs, 'openSync').mockImplementation(((file: fs.PathLike, ...rest: unknown[]) => {
      if (!fired && String(file) === name) {
        fired = true; // the name was empty at the look; now a link is there, and `O_EXCL` finds it
        fs.symlinkSync(far, name);
      }
      return (realOpen as (...a: unknown[]) => number)(file, ...rest);
    }) as never);
    const opened = vi.spyOn(Database.prototype, 'close');
    expect(() => openDb(name)).toThrow(/is a link/);
    expect(fired, 'the name appeared').toBe(true);
    expect(fs.existsSync(far)).toBe(false);
    expect(opened).not.toHaveBeenCalled(); // SQLite was never asked to open anything
    expect(companions()).toEqual([]);
  });

  it('the name appears as a plain file between the look and the creation: refused too (it is not the file that was looked at)', () => {
    const name = path.join(dir, 'statfeed.db');
    let fired = false;
    const realOpen = fs.openSync;
    vi.spyOn(fs, 'openSync').mockImplementation(((file: fs.PathLike, ...rest: unknown[]) => {
      if (!fired && String(file) === name) {
        fired = true;
        fs.writeFileSync(name, '');
      }
      return (realOpen as (...a: unknown[]) => number)(file, ...rest);
    }) as never);
    expect(() => openDb(name)).toThrow(/appeared between/);
    expect(fired, 'the name appeared').toBe(true);
    expect(fs.statSync(name).size).toBe(0);
    expect(companions()).toEqual([]);
  });

  it('no swap, no complaint: the second look agrees with the first for a database made now and for one that was already there', () => {
    const name = path.join(dir, 'statfeed.db');
    openDb(name).close();
    const again = openDb(name);
    again.close();
    expect(mode(name)).toBe('600');
  });
});

// The second look is a net under the first, and a net hides a hole in what is above it: a link that only the second look catches
// gives the same answer ("is a link"), only later — after SQLite already opened the name and, for a dangling link, made the far
// end. So the first look is pinned on its own: for every link it must refuse, SQLite is never asked to open anything.
describe.skipIf(!posix)('a link is refused BEFORE SQLite is asked to open anything (POSIX)', () => {
  let root: string;
  let dir: string;
  let previousUmask: number | undefined;

  beforeEach(() => {
    try {
      previousUmask = process.umask(0o022);
    } catch {
      previousUmask = undefined;
    }
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-dblink-first-'));
    dir = path.join(root, 'data');
    fs.mkdirSync(dir, { mode: 0o700 });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (previousUmask !== undefined) process.umask(previousUmask);
    removeTree(root);
  });

  it.each([
    ['a dangling link', 'an absolute target', 'dangling'],
    ['a dangling link', 'a relative target', 'dangling'],
    ['a link to an existing file', 'an absolute target', 'existing'],
    ['a link to an existing file', 'a relative target', 'existing'],
  ] as const)('%s (%s): no connection is opened, so none has to be closed, and the message says nothing was created or opened', (_label, how, kind) => {
    const far = path.join(dir, kind === 'existing' ? 'real.db' : 'elsewhere.db');
    const link = path.join(dir, 'linked.db');
    if (kind === 'existing') fs.writeFileSync(far, '');
    fs.symlinkSync(how === 'a relative target' ? path.basename(far) : far, link);
    const close = vi.spyOn(Database.prototype, 'close');
    let error: Error | undefined;
    try {
      openDb(link);
    } catch (e) {
      error = e as Error;
    }
    expect(error?.message).toContain('Nothing was created or opened');
    expect(close).not.toHaveBeenCalled(); // the second look never had anything to close: SQLite was not asked
    expect(fs.existsSync(far)).toBe(kind === 'existing');
  });
});

describe.skipIf(!posix)('the pieces the race check stands on (POSIX)', () => {
  let root: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-dblink-parts-'));
  });
  afterEach(() => {
    removeTree(root);
  });

  it('sameFile is device AND inode: either one different is another file', () => {
    expect(sameFile({ dev: 1n, ino: 2n }, { dev: 1n, ino: 2n })).toBe(true);
    expect(sameFile({ dev: 1n, ino: 2n }, { dev: 1n, ino: 3n })).toBe(false);
    expect(sameFile({ dev: 1n, ino: 2n }, { dev: 2n, ino: 2n })).toBe(false);
  });

  it('createPrivateFile says what it did: created (with the identity of the file it made), exists (a file or a link), skipped (a failure SQLite will report)', () => {
    const made = path.join(root, 'made.db');
    const result = createPrivateFile(made);
    const st = fs.lstatSync(made, { bigint: true });
    expect(result).toEqual({ outcome: 'created', identity: { dev: st.dev, ino: st.ino } });
    expect(createPrivateFile(made)).toEqual({ outcome: 'exists' });
    const link = path.join(root, 'linked.db');
    fs.symlinkSync(path.join(root, 'elsewhere.db'), link);
    expect(createPrivateFile(link)).toEqual({ outcome: 'exists' }); // O_EXCL: a link at the name is EEXIST, never opened through
    expect(fs.existsSync(path.join(root, 'elsewhere.db'))).toBe(false);
    expect(createPrivateFile(path.join(root, 'no-such-folder', 'x.db'))).toEqual({ outcome: 'skipped' });
  });

  it('the second look compares the identity — but an inode of 0 (FUSE, SMB: "I keep no inode numbers") has nothing to compare, and only the link check runs', () => {
    const file = path.join(root, 'plain.db');
    fs.writeFileSync(file, '');
    const st = fs.lstatSync(file, { bigint: true });
    expect(() => checkAfterOpen(file, { dev: st.dev, ino: st.ino })).not.toThrow();
    expect(() => checkAfterOpen(file, { dev: st.dev, ino: st.ino + 1n })).toThrow(/replaced meanwhile/);
    expect(() => checkAfterOpen(file, { dev: st.dev + 1n, ino: st.ino })).toThrow(/replaced meanwhile/);
    expect(() => checkAfterOpen(file, { dev: st.dev + 1n, ino: 0n })).not.toThrow();
    expect(() => checkAfterOpen(file, undefined)).not.toThrow();
    expect(() => checkAfterOpen(path.join(root, 'gone.db'), { dev: st.dev, ino: st.ino })).toThrow(/replaced meanwhile/); // vanished
    const link = path.join(root, 'linked.db');
    fs.symlinkSync(file, link);
    expect(() => checkAfterOpen(link, undefined)).toThrow(/is a link/);
  });
});
