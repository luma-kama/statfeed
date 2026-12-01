// server/src/audit.ts — mutation audit trail (SEC-006).
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { PRIVATE_FILE_MODE } from './private-fs.js';

/** One line of audit.log: metadata only — never the body, names, keys, or values. */
export interface AuditEntry {
  ts: string;
  method: string;
  /** the route pattern (e.g. /api/settings/:key) — never the concrete URL, which would leak the key */
  route: string | null;
  status: number;
  ip: string;
}

// 30 days. The real volume is a few KB/month
// (5 mutation routes, single-user), so the choice is forensic, not about space.
export const AUDIT_RETENTION_DAYS = 30;

/**
 * Size cap of ONE audit file. The real volume is a few KB a month, so 1 MiB is years of normal use. The cap
 * exists for the abnormal case: something hammering the server (every request a guard refuses is a line too), or
 * a file an older version let grow without limit. A line that would push the file past the cap rotates it to
 * `audit.log.1` (replacing the previous one) and the log starts over, so there are never more than two files,
 * each at most this big.
 */
export const AUDIT_MAX_BYTES = 1024 * 1024;

/** The previous file that rotation leaves next to the log. */
export const rotatedPath = (file: string): string => `${file}.1`;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * What goes in the log: a mutation that reached a route, whatever its outcome, plus anything a guard refused —
 * 403 (Host or Origin) on any method, 415 (body type) on a mutation — even when no route matched.
 * What stays out is a 404 for a route that does not exist: with the guard answering 403/415 first, a client that
 * gets that far is only probing, and any POST to any path would otherwise write a line.
 */
export function isAuditable(method: string, status: number, routeMatched: boolean): boolean {
  if (status === 403) return true;
  const mutation = !SAFE_METHODS.has(method.toUpperCase());
  if (!mutation) return false;
  return status === 415 || routeMatched;
}

/**
 * Pruned on server startup: rewrites the log (and the rotated one) with only entries within the retention window,
 * and never takes the boot down.
 *
 * It reads at most `maxBytes` of each file — the TAIL of a bigger one, since the newest lines are the ones worth
 * keeping — so a log that grew to hundreds of MiB costs one bounded read instead of a string the runtime cannot
 * allocate: a ~512 MiB file used to make `readFileSync` throw inside `buildServer` and the server never came up.
 * Any failure is logged and the file is left as it was.
 */
export function pruneAuditLog(file: string, now = Date.now(), maxBytes = AUDIT_MAX_BYTES): void {
  for (const [target, dropWhenEmpty] of [[file, false], [rotatedPath(file), true]] as const) {
    try {
      pruneOne(target, now, maxBytes, dropWhenEmpty);
    } catch (err) {
      console.error('[statfeed] audit.log pruning skipped (staying alive):', target, err);
    }
  }
}

function pruneOne(file: string, now: number, maxBytes: number, dropWhenEmpty: boolean): void {
  const st = fs.statSync(file, { throwIfNoEntry: false });
  if (!st?.isFile()) return;
  const length = Math.min(st.size, maxBytes);
  const buf = Buffer.alloc(length);
  const fd = fs.openSync(file, 'r');
  let read = 0;
  try {
    while (read < length) {
      const n = fs.readSync(fd, buf, read, length - read, st.size - length + read);
      if (n === 0) break;
      read += n;
    }
  } finally {
    fs.closeSync(fd);
  }
  let text = buf.toString('utf8', 0, read);
  if (st.size > length) {
    // only the tail was read: its first line starts somewhere in the middle and has no trustworthy timestamp
    const firstBreak = text.indexOf('\n');
    text = firstBreak === -1 ? '' : text.slice(firstBreak + 1);
  }
  const cutoff = now - AUDIT_RETENTION_DAYS * 864e5;
  const kept = text.split('\n').filter((line) => {
    if (!line) return false;
    try {
      return Date.parse((JSON.parse(line) as AuditEntry).ts) >= cutoff;
    } catch {
      return false; // an unreadable line has no trustworthy timestamp — retention discards it
    }
  });
  if (dropWhenEmpty && kept.length === 0) {
    fs.rmSync(file, { force: true });
    return;
  }
  // atomic replace, from a name nobody can guess and an exclusive create (same posture as the lock file)
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, kept.length ? kept.join('\n') + '\n' : '', { flag: 'wx', mode: PRIVATE_FILE_MODE });
  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/**
 * Appends one entry (JSONL). A write failure must not take down the request. Keeps the file under `maxBytes`:
 * when the line would not fit, the file is rotated to `audit.log.1` first.
 */
export function appendAudit(file: string, entry: AuditEntry, maxBytes = AUDIT_MAX_BYTES): void {
  try {
    const line = JSON.stringify(entry) + '\n';
    const size = fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;
    // an empty file is never rotated: a single line bigger than the cap is still written, never dropped
    if (size > 0 && size + Buffer.byteLength(line) > maxBytes) fs.renameSync(file, rotatedPath(file));
    // ponytail: synchronous append — mutations are extremely rare (single-user) and ~150 bytes
    fs.appendFileSync(file, line, { mode: PRIVATE_FILE_MODE });
  } catch (err) {
    console.error('[statfeed] failed to write audit.log (staying alive):', err);
  }
}
