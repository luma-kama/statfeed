// server/src/raw-compress.ts
// Compresses raws of CLOSED sessions (sessions.disconnected_at set) from
// .raw.json to .raw.json.gz. Never touches a session that's capturing right now
// (disconnected_at NULL — if the process died without closing cleanly, the raw stays
// untouched until the next session closes for real; safer to err on the side of caution here).
// Only removes the original AFTER decompressing the .gz written to disk and comparing it
// byte by byte with the original — a file whose full content still exists in the
// .gz isn't "deleting data" (that's what the house policy's level 3 is about).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import type { Db } from './db.js';
import { PRIVATE_FILE_MODE } from './private-fs.js';

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

export interface CompressResult {
  file: string;
  before: number;
  after: number;
}

/** Raws of already-closed sessions, still in plain text — candidates for compression. */
export function eligibleFiles(db: Db, rawDir: string): string[] {
  if (!fs.existsSync(rawDir)) return [];
  const rows = db
    .prepare('SELECT raw_log_path AS p FROM sessions WHERE disconnected_at IS NOT NULL AND raw_log_path IS NOT NULL')
    .all() as { p: string }[];
  const present = new Set(fs.readdirSync(rawDir));
  const out: string[] = [];
  for (const { p } of rows) {
    const base = path.basename(p);
    if (base.endsWith('.raw.json') && present.has(base)) out.push(base);
  }
  return out;
}

/**
 * Compresses one raw. In dry-run (apply=false) it only measures — gzip runs in memory,
 * nothing is written. In apply mode it writes the .gz, verifies it byte by byte from what's
 * on disk, and only then removes the original; if the verification fails, the original
 * stays untouched and the malformed .gz is removed.
 *
 * Async (fs/promises + promisified zlib) on purpose: this is called both by the
 * CLI (`raw:compress`) and by the collector when a session closes, and running it
 * sync there would block the event loop of a process that might also be reconnecting.
 */
export async function compressOne(rawDir: string, file: string, apply: boolean): Promise<CompressResult> {
  const src = path.join(rawDir, file);
  const st = await fsp.stat(src);
  const original = await fsp.readFile(src);
  const gz = await gzip(original);
  if (!(await gunzip(gz)).equals(original)) {
    throw new Error(`verification failed (in memory) for ${file}`);
  }
  if (apply) {
    const dest = src + '.gz';
    // owner-only like the raw it replaces: the .gz holds exactly the same nicks and ids
    await fsp.writeFile(dest, gz, { mode: PRIVATE_FILE_MODE });
    const onDisk = await gunzip(await fsp.readFile(dest));
    if (!onDisk.equals(original)) {
      await fsp.unlink(dest);
      throw new Error(`post-write verification failed for ${file} — original preserved`);
    }
    // The .gz is born with the COMPRESSION time, and the
    // original mtime dies with the unlink right below. That mtime is the end of the capture
    // window for any session that didn't close cleanly (28 files today) — without it the
    // capture guard in raw-files.ts loses its reference for orphans, and the
    // stale-file check (file with no write in X hours) loses exactly the data it depends on.
    await fsp.utimes(dest, st.atime, st.mtime);
    await fsp.unlink(src);
  }
  return { file, before: original.length, after: gz.length };
}
