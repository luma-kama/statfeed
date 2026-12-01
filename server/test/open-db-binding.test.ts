// server/test/open-db-binding.test.ts — a start that fails before SQLite opens the database leaves no database of 0 bytes behind.
//
// `openDb` makes the database file (empty, 0600) BEFORE SQLite opens it, so that the -wal, -shm and -journal are born with the
// right mode. If the native addon then fails to load — a release with a missing or broken better_sqlite3.node — that file used
// to stay: a database of 0 bytes that nobody asked for. Now the addon is resolved before anything is created, and an open that
// fails takes back the file THIS call made, and only that one: same device and inode, a plain file, still empty.
//
// The failure is a real one, not a mock: `openDb` takes the place the addon comes from as an optional second parameter (only
// tests pass it), and a path with no addon in it makes better-sqlite3's own `require` throw, exactly as in a broken release.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/db.js';
import { removeTree } from './remove-tree.js';

const posix = process.platform !== 'win32';
const mode = (p: string): string => (fs.statSync(p).mode & 0o777).toString(8);

describe.skipIf(!posix)('a start that fails before SQLite opens the database leaves nothing behind (POSIX)', () => {
  let root: string;
  let dir: string;
  let name: string;
  let previousUmask: number | undefined;
  /** Where the addon "is": a file that is not there, so loading it fails the way a broken release does. */
  let missingAddon: () => string;

  beforeEach(() => {
    try {
      previousUmask = process.umask(0o022);
    } catch {
      previousUmask = undefined; // a worker thread cannot change it
    }
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-dbbinding-'));
    dir = path.join(root, 'data');
    fs.mkdirSync(dir, { mode: 0o700 });
    name = path.join(dir, 'statfeed.db');
    missingAddon = () => path.join(root, 'no-such-addon.node');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (previousUmask !== undefined) process.umask(previousUmask);
    removeTree(root);
  });

  /** Runs `swap` once, right after `createPrivateFile` closed the file it made (between its creation and SQLite's open). */
  function afterCreation(swap: () => void): { fired: () => boolean } {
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

  it('the addon does not load: openDb throws the real error, and the folder is left empty — no database of 0 bytes', () => {
    expect(() => openDb(name, missingAddon)).toThrow(/no-such-addon/);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('the addon is resolved BEFORE anything is created: a resolver that throws leaves the folder empty too', () => {
    const resolver = vi.fn(() => {
      throw new Error('no addon here');
    });
    expect(() => openDb(name, resolver)).toThrow('no addon here');
    expect(resolver).toHaveBeenCalledTimes(1);
    expect(fs.readdirSync(dir)).toEqual([]); // the resolver ran first: the file was never made, so there was nothing to take back
  });

  it('a file that was already there is never taken back — not even an empty one', () => {
    fs.writeFileSync(name, '');
    fs.chmodSync(name, 0o640);
    const before = fs.statSync(name);
    expect(() => openDb(name, missingAddon)).toThrow(/no-such-addon/);
    const after = fs.statSync(name);
    expect([after.ino, after.size, mode(name)]).toEqual([before.ino, 0, '640']);
  });

  it('the name was swapped for another file after the creation: the one that replaced it is not ours, and stays', () => {
    const other = path.join(dir, 'other.db');
    const hook = afterCreation(() => {
      fs.writeFileSync(other, '');
      fs.renameSync(other, name); // a different file now has the name: a different inode, empty, a plain file
    });
    expect(() => openDb(name, missingAddon)).toThrow(/no-such-addon/);
    expect(hook.fired(), 'the swap happened').toBe(true);
    expect(fs.existsSync(name)).toBe(true);
    expect(fs.statSync(name).size).toBe(0);
  });

  it('the file this call made already has bytes in it by the time the open fails: it is not an empty file any more, so it stays', () => {
    const hook = afterCreation(() => {
      fs.appendFileSync(name, 'x'); // the same file, the same inode, no longer empty
    });
    expect(() => openDb(name, missingAddon)).toThrow(/no-such-addon/);
    expect(hook.fired(), 'the write happened').toBe(true);
    expect(fs.readFileSync(name, 'utf8')).toBe('x');
  });

  it('control: with the addon where it should be, the start works and the database is born 0600', () => {
    const db = openDb(name);
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('probe', 'x')").run();
      expect(mode(name)).toBe('600');
    } finally {
      db.close();
    }
  });
});
