// server/test/backfill-backup.test.ts
// `backfill --apply` takes a backup of the database before it rewrites a single match. That backup holds the player's whole
// history — the nicks of everybody they played against included — so it has to be owner-only (0600), and private from its first
// byte: SQLite would create it with the umask (0644). The real CLI is run, against a disposable data folder, under the most
// permissive umask — what is measured is the explicit restriction, never a lucky umask.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, setSetting } from '../src/db.js';
import { removeTree } from './remove-tree.js';

const SERVER = path.join(import.meta.dirname, '..');
const mode = (p: string): string => (fs.statSync(p).mode & 0o777).toString(8);

describe.skipIf(process.platform === 'win32')('backfill: the backup it takes before writing is owner-only', () => {
  let root: string;
  let data: string;
  let previousUmask: number | undefined;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-backfill-backup-'));
    data = path.join(root, 'data');
    fs.mkdirSync(data, { mode: 0o700 });
    const db = openDb(path.join(data, 'statfeed.db'));
    setSetting(db, 'overlay.k', 'v');
    db.close();
    try {
      previousUmask = process.umask(0); // the children inherit it
    } catch {
      previousUmask = undefined;
    }
  });
  afterEach(() => {
    if (previousUmask !== undefined) process.umask(previousUmask);
    removeTree(root);
  });

  /** Runs `backfill.ts` for real, with ONLY the disposable data folder in its environment. */
  function backfill(...args: string[]): string {
    return execFileSync(process.execPath, ['--import', 'tsx', path.join(SERVER, 'src', 'backfill.ts'), ...args], {
      cwd: SERVER,
      encoding: 'utf8',
      timeout: 90_000,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { HOME: os.homedir(), PATH: process.env.PATH ?? '', STATFEED_DATA_DIR: data },
    });
  }
  const backups = (): string[] => fs.readdirSync(data).filter((n) => /^statfeed\.backup-\d+\.db$/.test(n));

  it('--apply: the backup is 0600 although SQLite writes it, it holds the database, and no sidecar is left beside it', () => {
    const out = backfill('--apply');
    const found = backups();
    expect(found).toHaveLength(1);
    expect(out).toContain(`backup at ${path.join(data, found[0])}`);
    expect(mode(path.join(data, found[0]))).toBe('600');
    const copy = openDb(path.join(data, found[0]));
    try {
      expect(copy.prepare("SELECT value FROM settings WHERE key = 'overlay.k'").get()).toEqual({ value: 'v' });
    } finally {
      copy.close();
    }
    expect(fs.readdirSync(data).filter((n) => n.startsWith(found[0]) && n !== found[0])).toEqual([]);
  });

  it('a dry run (no --apply) takes no backup at all: nothing is written, so nothing needs a safety copy', () => {
    const out = backfill();
    expect(out).toContain('DRY RUN');
    expect(backups()).toEqual([]);
  });
});
