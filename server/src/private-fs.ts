// server/src/private-fs.ts
// Owner-only permissions for everything the app writes under the player's data and config folders.
//
// The raws carry other players' nicks and platform ids, the tapes and the audit log describe what the
// player did: none of it is for another account on the same machine. Folders the app creates are 0700 and
// files are 0600.
//
// Windows has no POSIX modes (access there is ACLs inherited from the user profile), so nothing changes
// there: the constants are `undefined`, which every `fs` call that receives them reads as "use the platform
// default", and the helpers below do nothing.
//
// EXACTLY what sets a mode on POSIX, and what does not:
//  - what the app CREATES is born owner-only: a folder (0700) or a file (0600) that did not exist before. The database
//    too, although the app does not write it itself: `openDb` creates `statfeed.db` empty and 0600 BEFORE SQLite opens it
//    (`createPrivateFile` in db.ts), because SQLite gives `-wal`, `-shm` and `-journal` the mode of the `.db` — left to
//    SQLite, all four would follow the umask (0644 under the usual 022). A LINK at that name, or at any of the three companions,
//    is refused (`checkBeforeOpen`, also in db.ts, which looks at the name again after SQLite opens it): SQLite follows a link
//    at the database name and would create the far end with the umask. A database that ALREADY exists keeps the mode
//    it has (below): one an older version created is 0644 under the usual umask, and so are its sidecars, and what keeps other
//    accounts away from them is the 0700 DATA FOLDER (see `tightenDataDir`), not the mode of each file — where that folder
//    cannot be closed (the home folder or one that contains it, a folder that is not the user's, a filesystem with no
//    modes) they are exactly as reachable as the folder lets anyone make them;
//  - a copy the app makes OUT of the database is a file of its own and is owner-only, private from its FIRST byte: the safety
//    copies of the legacy database are written by `copyFilePrivate` (`copyFile` would hand the copy the mode of its source — a
//    0644 database, a 0644 copy — until a chmod caught up with it), and the backup a backfill takes before it writes is created
//    empty and 0600 first and SQLite writes into it (`backupPrivately`);
//  - what a tool writes where the player points it is born 0600 too when it holds real frames (`slice-raw-cli`'s output);
//    an output file that already exists is rewritten and keeps the mode it has;
//  - a folder or file that ALREADY exists keeps the mode it has — an `open` or a `mkdir` does not re-mode an
//    existing entry — with exactly these exceptions:
//      * `config.json` and `audit.log` are REPLACED, not rewritten in place: `writeConfig` (every write) and the audit
//        pruning (every boot) write a private temporary and rename it over the old file, so an older, looser one
//        comes out 0600;
//      * the DATA folder itself, when it already exists, is tightened to 0700 at boot if it is the current user's
//        and group or others can get in (`tightenDataDir`) — the folder only: nothing inside it is touched;
//  - so an existing raw, tape or database file, and an existing raw, live, config or skins folder, keep the mode they
//    have (the data folder being closed is what keeps other accounts away from what is inside it).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const posix = process.platform !== 'win32';

/** Mode for a folder the app creates (`undefined` on Windows = the platform default). */
export const PRIVATE_DIR_MODE: number | undefined = posix ? 0o700 : undefined;

/** Mode for a file the app creates (`undefined` on Windows = the platform default). */
export const PRIVATE_FILE_MODE: number | undefined = posix ? 0o600 : undefined;

/** `mkdir -p` where every level that has to be created is owner-only. */
export function mkdirPrivate(dir: string): void {
  fs.mkdirSync(dir, { recursive: true, mode: PRIVATE_DIR_MODE });
}

/**
 * Makes a file the app has just written owner-only — for what a COPY brings along: `copyFile` copies the mode of its source,
 * so a database that was 0644 yields a 0644 copy. POSIX only (`PRIVATE_FILE_MODE` is `undefined` on Windows). Best effort
 * and loud: a filesystem with no modes (FAT, exFAT) refuses with EPERM, and that must not abort what the caller is in the
 * middle of — it says so in the log instead.
 */
export function makePrivate(file: string): void {
  if (PRIVATE_FILE_MODE === undefined) return;
  try {
    fs.chmodSync(file, PRIVATE_FILE_MODE);
  } catch (err) {
    console.warn(`[statfeed] could not make ${file} owner-only (${(err as Error).message}) — the filesystem may not support modes`);
  }
}

/** How much `copyFilePrivate` moves at a time. */
const COPY_CHUNK = 1024 * 1024;

/**
 * Copies `from` into `to` — a name that must NOT exist yet — and `to` is born owner-only (0600) BEFORE its first byte. That is
 * what `fs.copyFile` cannot do: libuv creates the destination and then gives it the mode of the SOURCE (measured: even a
 * destination created 0600 beforehand ends with the source's mode), so a 0644 database is copied into a 0644 file that only a
 * later chmod closes. Here the destination is opened exclusively with the private mode and filled by reading and writing, 1 MiB
 * at a time.
 *
 * Exclusive like `COPYFILE_EXCL` was: a name that is taken is EEXIST (a dangling link there included — `O_EXCL` never follows
 * one) and what is there is left untouched; a source that is missing is ENOENT and nothing is created, because the source is
 * opened first. A copy that dies halfway leaves the partial file under `to`: this call created it, so the caller owns it and
 * decides, exactly as it did with `copyFile`.
 */
export function copyFilePrivate(from: string, to: string): void {
  const source = fs.openSync(from, 'r');
  try {
    const dest = fs.openSync(to, 'wx', PRIVATE_FILE_MODE);
    try {
      const buffer = Buffer.allocUnsafe(COPY_CHUNK);
      for (;;) {
        const read = fs.readSync(source, buffer, 0, buffer.length, null);
        if (read === 0) break;
        for (let written = 0; written < read; ) written += fs.writeSync(dest, buffer, written, read - written);
      }
    } finally {
      fs.closeSync(dest);
    }
  } finally {
    fs.closeSync(source);
  }
}

/**
 * `db.backup(dest)` into a file that is private from its first byte. SQLite creates the file it backs up into with the process
 * umask (0644 under the usual 022) — but it WRITES INTO one that already exists and leaves its mode alone. So the file is
 * created empty and owner-only first (exclusive: a name that is taken is an error, never an overwrite), and `makePrivate` runs
 * once more at the end for whatever the backup did to it. A backup that fails is removed — the file is the one THIS call
 * just created, so it is ours to remove — and the real error goes up: a truncated backup under a backup's name is worse than
 * none.
 */
export async function backupPrivately(db: { backup(destination: string): Promise<unknown> }, dest: string): Promise<void> {
  fs.closeSync(fs.openSync(dest, 'wx', PRIVATE_FILE_MODE));
  try {
    await db.backup(dest);
  } catch (err) {
    fs.rmSync(dest, { force: true });
    throw err;
  }
  makePrivate(dest);
}

export interface TightenOptions {
  /** Test seams: the platform, the current user's uid, the home folder and where the one line goes. */
  platform?: NodeJS.Platform;
  uid?: number;
  home?: string;
  log?: (line: string) => void;
}

/**
 * A folder too broad to be "the data folder": the home folder or a folder that CONTAINS it (both already resolved) — which
 * takes in a filesystem root, since a root contains every folder. Closing one of those would lock the user's whole account
 * area, not just Statfeed's data. Pure.
 */
export function tooBroadToTighten(realDir: string, realHome: string): boolean {
  const fromDirToHome = path.relative(realDir, realHome);
  // "..", or ".." followed by a separator, is the way UP; a name that merely starts with two dots ("..cache") is a folder
  const leavesTheFolder = fromDirToHome === '..' || fromDirToHome.startsWith(`..${path.sep}`);
  return fromDirToHome === '' || (!leavesTheFolder && !path.isAbsolute(fromDirToHome));
}

const realPathOr = (p: string): string => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};

/**
 * A data folder that ALREADY exists, from before the owner-only modes, is 0755 with the database, the raws and the tapes
 * inside. On POSIX, at boot, when that folder is the CURRENT USER's and group or others can get in, it becomes 0700 and ONE
 * line says so. Only the folder: with it closed, what is inside is out of reach of every other account, and no file inside
 * is touched (a file keeps the mode it has).
 *
 * Never: on Windows; on a folder that is not the user's (we do not re-mode what someone else owns); on the home folder or on
 * a folder that CONTAINS the home folder, a filesystem root included (a data folder set to `~` must not close the whole home —
 * one line says why it was left alone, and the same line when the home folder cannot be located to check); on a path that is
 * not a folder. A link is followed: the folder it points to IS the data folder. A chmod the filesystem refuses (no modes
 * there) never stops the boot — it is a line in the log.
 *
 * Returns `'tightened'`, `'private'` (nothing group/others could use: left exactly as it is) or `'skipped'`.
 */
export function tightenDataDir(dir: string, opts: TightenOptions = {}): 'tightened' | 'private' | 'skipped' {
  const platform = opts.platform ?? process.platform;
  const uid = opts.uid ?? (typeof process.getuid === 'function' ? process.getuid() : undefined);
  const log = opts.log ?? ((line: string) => console.log(line));
  if (platform === 'win32' || uid === undefined) return 'skipped';

  let st: fs.Stats;
  try {
    st = fs.statSync(dir);
  } catch {
    return 'skipped';
  }
  if (!st.isDirectory() || st.uid !== uid) return 'skipped';
  if ((st.mode & 0o077) === 0) return 'private';

  // `os.homedir()` throws when the system has no home for this user (no HOME and no passwd entry): that must not stop the boot
  let home: string;
  try {
    home = opts.home ?? os.homedir();
  } catch {
    log(`[statfeed] data folder ${dir} is open to other accounts (mode ${(st.mode & 0o7777).toString(8)}), but your home folder could not be located to check that this is not it: its permissions were left alone`);
    return 'skipped';
  }
  if (tooBroadToTighten(realPathOr(dir), realPathOr(home))) {
    log(`[statfeed] data folder ${dir} is your home folder, contains it, or is a filesystem root: its permissions were left alone`);
    return 'skipped';
  }

  try {
    fs.chmodSync(dir, 0o700);
  } catch (err) {
    log(`[statfeed] data folder ${dir} is open to other accounts (mode ${(st.mode & 0o7777).toString(8)}) and could not be closed: ${(err as Error).message}`);
    return 'skipped';
  }
  log(`[statfeed] data folder ${dir} was open to other accounts (mode ${(st.mode & 0o7777).toString(8)}); now 700 — the files inside were not changed`);
  return 'tightened';
}
