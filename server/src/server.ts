// server/src/server.ts
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import websocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { EventEmitter } from 'node:events';
import type { Db } from './db.js';
import { registerApi } from './api.js';
import { addProfile, dismissCandidate, ownerMe, removeProfile, setSuggestions } from './owner.js';
import { appendAudit, isAuditable, pruneAuditLog } from './audit.js';
import { PRIVATE_FILE_MODE } from './private-fs.js';
import { isAllowedSkinExtension, listInstalledSkins } from './skins.js';

export interface ServerDeps {
  db: Db;
  recorder: EventEmitter;
  webDist: string | null; // path to the frontend build (null in tests/dev)
  skinsDir: string; // external folder for community skins (S4) — outside the install dir
  auditFile?: string | null; // SEC-006 audit trail (null/absent = no auditing, e.g. tests)
  /** Size cap of one audit file before it rotates (default `AUDIT_MAX_BYTES`); injectable so a test can use a tiny one. */
  auditMaxBytes?: number;
  /** Mirrors relayed events to the public publisher (live-publish.ts).
   *  Optional on purpose — without it the server behaves exactly as it did before. */
  onRelay?: (event: string, payload: unknown) => void;
}

const RELAYED = ['live', 'feed', 'reencontro', 'match-ended', 'status', 'session-ended', 'phase', 'goal', 'tournament-advance', 'sfs-ledger'];

/**
 * The local server's CSP (backlog S1). Locks the app down to `'self'`: a community
 * skin is CSS-as-data, so a remote `url()`, an external `@import`, a CDN font and any
 * third-party script die in the browser — not in our parser. `data:` is only allowed
 * for img/font because Vite embeds small assets that way. The app has exactly one
 * egress: the server's own update check, gated by the project's privacy rule.
 */
export const CSP = [
  "default-src 'self'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  // The HUD, the portal and the OBS overlay all open as pages (a browser source loads a URL; it is not a frame),
  // so nothing legitimate is framed from elsewhere. Same-origin framing stays allowed. Without this a page on
  // another origin could frame the portal and steer the player's clicks.
  "frame-ancestors 'self'",
  // no <base> that rewrites relative URLs to another host, no <form> that posts off this origin, no plugins
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

// SEC-001: strict Host allowlist against DNS rebinding — an attacker's domain that
// resolves to 127.0.0.1 still arrives with the original Host in the header, so this
// cuts off same-origin access before any route.
const ALLOWED_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * `Origin` is this server's own host:port, EXACTLY — never by suffix. An `Origin` that does not parse (`null` from a
 * sandboxed or opaque page, garbage) is foreign. One rule, used by the WebSocket and by every mutation.
 */
function isOwnOrigin(origin: string, host: string): boolean {
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * `Origin` PRESENT and not this server's own host:port. An absent header is a local client (curl, a native tool: no page
 * context); a present one — an EMPTY one included — is somebody writing it on purpose, and `''` is falsy in JavaScript, so a
 * test written as `if (origin && ...)` waves it through. One rule for the mutation guard and for the WebSocket upgrade, so the
 * two cannot drift apart again.
 */
function foreignOrigin(origin: string | undefined, host: string): boolean {
  return origin !== undefined && !isOwnOrigin(origin, host);
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** `Sec-Fetch-Site` as the browser sets it (a page cannot forge it): another site, or another origin of the same site. */
const FOREIGN_SITE = /(?:^|,)\s*(?:cross|same)-site\s*(?:,|$)/i;
const JSON_CONTENT_TYPE = /^\s*application\/json\s*(?:;|$)/i;

/**
 * THE guard on every mutation (any method that is not GET/HEAD/OPTIONS), in one place. A mutation is refused when
 *  1. it comes from another origin: `Origin` present and not our own host:port, or `Sec-Fetch-Site` saying
 *     cross-site/same-site → 403 `origin_not_allowed`;
 *  2. its body is not JSON — `Content-Type` other than application/json, or none at all → 415
 *     `unsupported_media_type`. A `text/plain` (or form) POST is a "simple" cross-site request that skips the CORS
 *     preflight, and a POST with no body and no content type is just as simple: the type is part of the guard.
 * A client with no `Origin` (curl, a local tool) that sends JSON goes through. Reads are not guarded here (the
 * WebSocket has its own Origin check) — and ONE read does write: `GET /api/tournament` → `tournament.state` records the
 * closure (champion or eliminated) that the player's matches have ALREADY decided. The status, the games played and the
 * final opponent are derived from the matches, never chosen by whoever asks (only WHEN `closed_at` is stamped depends on
 * the asker), and a read never starts, abandons or reopens a run — those are mutations, behind this guard. So letting
 * any origin ask is harmless (tournament-read-write.test.ts).
 *
 * It used to cover only `/api/me*`; a foreign page could start and abandon the player's tournament.
 */
function mutationRefusal(req: FastifyRequest): { status: number; error: string; code: string } | null {
  if (foreignOrigin(req.headers.origin, req.host)) {
    return { status: 403, error: 'origin not allowed', code: 'origin_not_allowed' };
  }
  const site = req.headers['sec-fetch-site'];
  if (typeof site === 'string' && FOREIGN_SITE.test(site)) {
    return { status: 403, error: 'origin not allowed', code: 'origin_not_allowed' };
  }
  if (!JSON_CONTENT_TYPE.test(req.headers['content-type'] ?? '')) {
    return { status: 415, error: 'JSON body required', code: 'unsupported_media_type' };
  }
  return null;
}

export async function buildServer({ db, recorder, webDist, skinsDir, auditFile, auditMaxBytes, onRelay }: ServerDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  if (auditFile) {
    pruneAuditLog(auditFile, Date.now(), auditMaxBytes);
    // SEC-006: audits mutations and Host/Origin/body-type rejections — metadata only. The
    // route is logged as a pattern (/api/settings/:key), never the concrete URL: the
    // acceptance criteria forbid any key/value/name in the log. Plain GETs are left out
    // (noise), and so is a 404 for a route that does not exist (see `isAuditable`). The
    // file is capped and rotated (see audit.ts).
    app.addHook('onResponse', (req, reply, done) => {
      if (isAuditable(req.method, reply.statusCode, req.routeOptions?.url != null)) {
        appendAudit(
          auditFile,
          {
            ts: new Date().toISOString(),
            method: req.method,
            route: req.routeOptions?.url ?? null,
            status: reply.statusCode,
            ip: req.ip,
          },
          auditMaxBytes,
        );
      }
      done();
    });
  }
  // ponytail: a 3-line hook instead of @fastify/helmet — a new dependency requires a
  // security review (policy C), and the rest of helmet doesn't serve a server that
  // only listens on 127.0.0.1. onRequest catches EVERYTHING: API, SPA fallback and
  // static files.
  app.addHook('onRequest', (req, reply, done) => {
    if (!ALLOWED_HOSTS.has(req.hostname)) {
      reply.code(403).send({ error: 'host not allowed', code: 'host_not_allowed' });
      return;
    }
    reply.header('Content-Security-Policy', CSP);
    reply.header('X-Content-Type-Options', 'nosniff');
    if (!SAFE_METHODS.has(req.method.toUpperCase())) {
      const refusal = mutationRefusal(req);
      if (refusal) {
        reply.code(refusal.status).send({ error: refusal.error, code: refusal.code });
        return;
      }
    }
    done();
  });
  await app.register(websocket);

  // External folder for community skins (backlog S4) — outside the install
  // directory.
  // Second layer of defense (the first is S1's CSP): `allowedPath` only lets the
  // extension allowlist through (skins.ts) — .html/.js/.svg never reach
  // `send()`. `decorateReply: false` because the webDist tree (below) already
  // decorates `reply.sendFile`, and this route doesn't need it.
  await app.register(fastifyStatic, {
    root: skinsDir,
    prefix: '/skins/',
    decorateReply: false,
    index: false,
    list: false,
    dotfiles: 'deny',
    allowedPath: (pathName) => isAllowedSkinExtension(pathName),
  });

  // Catalog of installed skins (id + basic manifest) — read from disk on every
  // call, so dropping in a new folder or editing a manifest.json shows up right
  // away without restarting the server (the skinner's "reload", useSkin.ts on the
  // client).
  app.get('/api/skins', () => ({ skins: listInstalledSkins(skinsDir) }));

  let lastLive: unknown = null;
  // sfs-ledger (dashboard ?view=score): resent on connect, same pattern as lastLive
  // above — and the SAME clearing. The zeroed-out statement the recorder emits in
  // beginMatch covers the NEW match, but doesn't cover whoever opens the dashboard
  // during the podium: without nulling it here, a reconnecting client would get the
  // previous match's frozen statement under the "current match" label. There's no
  // "zero" event to load at the end of a match.
  let lastLedger: unknown = null;
  const sockets = new Set<{ send(data: string): void }>();
  // SEC-003: fixed global cap — without it a client opens thousands of connections
  // and every event ends up iterating a giant Set, exhausting memory/CPU. The
  // service is single-user local (portal + HUD + a few overlays), so a small fixed
  // number covers real usage; rate limiting per IP/origin would be over-engineering
  // here.
  const MAX_SOCKETS = 32;

  for (const event of RELAYED) {
    recorder.on(event, (payload: unknown) => {
      if (event === 'live') lastLive = payload;
      if (event === 'sfs-ledger') lastLedger = payload;
      if (event === 'status' || event === 'session-ended' || event === 'match-ended') {
        lastLive = null; // a HUD open during the podium shouldn't see a frozen "live"
        lastLedger = null; // same for the statement (beginMatch's `status` already comes followed by the zeroed-out one)
      }
      // an out-of-game phase (idle/podium) also clears the last live payload for reconnecting clients
      if (event === 'phase') {
        const p = (payload as { phase?: string })?.phase;
        if (p === 'idle' || p === 'postgame') {
          lastLive = null;
          lastLedger = null;
        }
      }
      // The gate/publisher listens on the SAME pipe — never a second one. The local HUD
      // gets the REAL payload right below; what LEAVES the machine is the publisher's
      // masked output. Fire-and-forget in there: its error never touches this broadcast.
      onRelay?.(event, payload ?? { type: event });
      const msg = JSON.stringify(payload ?? { type: event });
      for (const s of sockets) {
        try {
          s.send(msg);
        } catch {
          sockets.delete(s); // a socket in a transient state doesn't take down the broadcast
        }
      }
    });
  }

  app.get(
    '/ws',
    {
      websocket: true,
      // SEC-002: CORS doesn't protect WebSocket — without this, any page open in the
      // player's browser could open ws://127.0.0.1:<port>/ws and read the live
      // score/players. A missing Origin is allowed (local native client, no page
      // context); a present Origin — an empty one too — has to match host:port EXACTLY
      // against the Host already validated by the SEC-001 hook above — never by suffix.
      onRequest: (req, reply, done) => {
        if (foreignOrigin(req.headers.origin, req.host)) {
          reply.code(403).send({ error: 'origin not allowed', code: 'origin_not_allowed' });
          return;
        }
        // SEC-003: global cap on simultaneous connections (see MAX_SOCKETS above).
        if (sockets.size >= MAX_SOCKETS) {
          reply.code(503).send({ error: 'connection limit reached', code: 'connection_limit_reached' });
          return;
        }
        done();
      },
    },
    (conn) => {
      sockets.add(conn);
      if (lastLive) conn.send(JSON.stringify(lastLive));
      if (lastLedger) conn.send(JSON.stringify(lastLedger));
      conn.on('close', () => sockets.delete(conn));
      conn.on('error', () => sockets.delete(conn));
    },
  );

  app.get('/api/live', () => lastLive ?? { type: 'status', phase: 'waiting' });

  // ── /api/me — the Owner and their profiles (one Owner, several Profiles) ─────────────
  // GET reads, POST ADDS a profile (idempotent: it never removes another one — replacing is "add +
  // remove", two acts), DELETE removes. The destructive verb used to sit behind the harmless "that's me"
  // button; now a stale client (an OBS Browser Source with an old bundle) that calls the old POST only adds.
  //
  // The four mutations are guarded like every other one: the global onRequest hook above refuses another
  // origin (403) and a body that is not JSON (415) before any route runs — see `mutationRefusal`.
  const bodyPrimaryId = (req: FastifyRequest, reply: FastifyReply): string | null => {
    const id = (req.body as { primaryId?: unknown } | null | undefined)?.primaryId;
    if (typeof id === 'string' && id.length > 0 && id.length <= 200) return id;
    reply.code(400).send({ error: 'primaryId is required', code: 'primary_id_required' });
    return null;
  };

  app.get('/api/me', () => ownerMe(db));

  app.post<{ Body: { primaryId: string; confirm?: boolean } }>('/api/me', (req, reply) => {
    const primaryId = bodyPrimaryId(req, reply);
    if (primaryId === null) return;
    const r = addProfile(db, primaryId, req.body.confirm === true);
    if (r.status === 'not_found') return reply.code(404).send({ error: 'player not found', code: 'player_not_found' });
    if (r.status === 'shares_matches') {
      return reply
        .code(409)
        .send({ error: 'this profile already played matches with a confirmed profile of yours', code: 'profile_shares_matches', matches: r.matches });
    }
    return { ...ownerMe(db), ok: true, resultsFilled: r.resultsFilled };
  });

  app.delete<{ Params: { primaryId: string } }>('/api/me/:primaryId', (req, reply) => {
    if (!removeProfile(db, req.params.primaryId)) return reply.code(404).send({ error: 'profile not found', code: 'profile_not_found' });
    return { ...ownerMe(db), ok: true };
  });

  // "not me" for ONE player (never "all of them": the server doesn't record a "not me" the client didn't send)
  app.post<{ Body: { primaryId: string } }>('/api/me/dismiss', (req, reply) => {
    const primaryId = bodyPrimaryId(req, reply);
    if (primaryId === null) return;
    const d = dismissCandidate(db, primaryId);
    if (d === 'not_found') return reply.code(404).send({ error: 'player not found', code: 'player_not_found' });
    if (d === 'is_profile') return reply.code(409).send({ error: 'a confirmed profile cannot be dismissed; remove it instead', code: 'profile_is_confirmed' });
    return { ...ownerMe(db), ok: true };
  });

  // "I have no other account" (enabled: false) stops the question; `enabled: true` turns it back on
  app.post<{ Body: { enabled: boolean } }>('/api/me/suggestions', (req, reply) => {
    const enabled = (req.body as { enabled?: unknown } | null | undefined)?.enabled;
    if (typeof enabled !== 'boolean') return reply.code(400).send({ error: 'enabled must be a boolean', code: 'enabled_required' });
    setSuggestions(db, enabled);
    return { ...ownerMe(db), ok: true };
  });

  registerApi(app, db);

  if (webDist) {
    await app.register(fastifyStatic, { root: webDist });
    // SPA fallback: /hud and other routes serve the index — but a nonexistent /api/*
    // returns a 404 JSON (otherwise a wrong endpoint would silently return index.html)
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'route not found', code: 'route_not_found' });
      return reply.sendFile('index.html');
    });
  }

  return app;
}

export type ListenResult = { port: number } | { jaAbertoEm: number };

interface LockInfo {
  pid: number;
  port: number;
  startedAt: string;
}

/**
 * Writes `conteudo` to `tmp` with EXCLUSIVE creation (`flag: 'wx'`) and only then swaps
 * it into `destino` via `rename`. Exported (not just internal) so the test can isolate
 * the guarantee without depending on guessing the real random name `writeLockFile` uses
 * in production — here the caller picks `tmp`, so the test can plant a link at exactly
 * that path.
 *
 * Found in an adversarial review: the original version opened the temp file
 * with the default `'w'` flag (create OR truncate) — a symlink/hardlink planted at that
 * path would redirect the write to another file, and the following `rename` wouldn't
 * undo the damage (it only protects the DESTINATION, never protected the temp file).
 * `'wx'` fails with EEXIST if ANYTHING already exists there — link or regular file —
 * without following the link to decide: the existence check falls on the entry itself,
 * not on its target.
 */
export function escreverExclusivoERenomear(tmp: string, conteudo: string, destino: string): boolean {
  try {
    fs.writeFileSync(tmp, conteudo, { flag: 'wx', mode: PRIVATE_FILE_MODE });
  } catch {
    return false; // something already existed there (link or not), disk full, permissions — never writes through
  }
  try {
    // rename replaces the destination's ENTRY without following a link — a third-party
    // symlink in place of the final lock file never becomes the swap's target.
    fs.renameSync(tmp, destino);
    return true;
  } catch {
    try {
      fs.rmSync(tmp, { force: true }); // don't leave the temp file orphaned on a rename failure
    } catch {
      // best-effort — an orphaned temp file blocks nothing (the name has pid+random, no collisions)
    }
    return false;
  }
}

/**
 * Lock file for the single-instance guard (option D of the single-instance-lock
 * design). Written after a successful `listen()`; see `cleanupOrphanedLocks` for the
 * read side and the `onClose` hook right below (in `listenWithFallback`) for cleanup.
 * Best-effort on purpose: a lock file is a shortcut, not a requirement — the
 * ever-present HTTP fallback covers whoever couldn't write it (disk full,
 * permissions, 5 random-name collisions in a row) exactly as it did before this
 * feature existed. Returns `true`/`false`; the caller no longer needs
 * to check the return value to decide whether it can delete it in `onClose` — the
 * filename is already exclusive to this instance (`ownLockPath`), so
 * `rmSync({force:true})` is safe even when this write failed silently.
 */
function writeLockFile(lockFile: string, info: LockInfo): boolean {
  const conteudo = JSON.stringify(info);
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    // unpredictable name (pid + 6 random bytes): whoever doesn't know the name can't
    // plant a link there BEFORE the write — this is the defense that makes the `wx`
    // above worth it in practice.
    const tmp = `${lockFile}.${info.pid}.${randomBytes(6).toString('hex')}.tmp`;
    if (escreverExclusivoERenomear(tmp, conteudo, lockFile)) return true;
    // EEXIST (name collided — practically impossible) or another error: try another name
  }
  return false;
}

/**
 * One lock file PER INSTANCE, `statfeed-<pid>.lock` inside
 * `lockDir` (= `env.ts#dataDir()` in production). This is the fix for a finding from an
 * adversarial review of the earlier single-path design: with a single shared lock path,
 * `onClose` had to read the file and THEN delete it, and
 * another instance could publish its own lock to that same path in the gap between the
 * two steps — A's cleanup would delete B's lock. Narrowing that gap doesn't remove it, so
 * the shared path is gone instead: since each instance's filename is derived
 * from its own `process.pid`, an instance's `onClose` (see `listenWithFallback` below)
 * only ever unlinks a filename that could not possibly belong to anyone else. No read
 * before delete, no race, by construction.
 */
function ownLockPath(lockDir: string, pid: number): string {
  return path.join(lockDir, `statfeed-${pid}.lock`);
}

const LOCK_FILE_NAME = /^statfeed-(\d+)\.lock$/;
// `writeLockFile`'s temp name: `<lockFile>.<pid>.<6 random bytes as hex>.tmp` — only ever
// left behind when a process dies between the exclusive write and the rename (no `await`
// in between in the normal path, so that window is a crash, not a timing race).
const TMP_FILE_NAME = /^statfeed-\d+\.lock\.\d+\.[0-9a-f]+\.tmp$/;

interface ParsedLock {
  lockFile: string;
  pid: number;
  port: number;
  // the exact bytes read for this entry, kept so a caller that
  // decides (after an `await`) to delete this file can first confirm nobody rewrote it
  // in the meantime — see `removeIfUnchanged`.
  raw: string;
}

/**
 * Parses and validates ONE `statfeed-<pid>.lock` entry, or returns `null` for anything
 * that isn't trustworthy enough to act on: not our naming pattern, a symlink (`lstat`,
 * never `stat` — never follow a link planted where a lock file should be), unreadable or
 * syntactically invalid JSON, JSON that parses cleanly but isn't an object at all
 * (`JSON.parse('null')`, a bare number, a string or an array all parse
 * WITHOUT throwing — destructuring `pid`/`port` off any of those throws a `TypeError`
 * OUTSIDE this function's `try`, and since the boot-time sweep now runs unconditionally,
 * a single such lock file used to be able to crash the whole boot), a non-integer/
 * non-positive pid, a filename/content pid mismatch (a lock simply
 * renamed onto another pid can't forge a match this way), or a non-integer port.
 * Read-only — never deletes, never signals a process. Shared by the boot-time sweep below.
 */
function readValidLock(lockDir: string, name: string): ParsedLock | null {
  const match = LOCK_FILE_NAME.exec(name);
  if (!match) return null; // not one of ours — ignore silently, might be anything
  const pidFromName = Number(match[1]);
  const lockFile = path.join(lockDir, name);
  let raw: string;
  let parsed: unknown;
  try {
    if (!fs.lstatSync(lockFile).isFile()) return null;
    raw = fs.readFileSync(lockFile, 'utf8');
    parsed = JSON.parse(raw);
  } catch {
    return null; // unreadable/corrupt — never trust what we can't parse cleanly
  }
  // reject anything that isn't a plain object BEFORE destructuring —
  // `null`, `3`, `"x"` and `[1,2]` are all valid JSON that parses without throwing.
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const { pid, port } = parsed as Partial<LockInfo>;
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return null;
  // pid 0 fails `pid <= 0` before it ever reaches
  // process.kill, where Windows would otherwise answer it as "alive" (the prober itself).
  if (pid !== pidFromName) return null; // filename disagrees with content — trust neither
  if (typeof port !== 'number' || !Number.isInteger(port)) return null;
  return { lockFile, pid, port, raw };
}

/**
 * `cleanupOrphanedLocks` reads a lock, `await`s the (network) probe
 * on its port, and only THEN decides to delete it — a window where the same filename
 * could have been rewritten (e.g. a fresh, legitimate write landing on the very path a
 * stale one used to occupy). Re-reads the file and only removes it if the bytes are
 * EXACTLY what was classified; any change at all — including "file is gone already" not
 * matching what we read — means someone else touched it since, so this leaves it alone.
 */
function removeIfUnchanged(lock: ParsedLock): void {
  try {
    if (fs.readFileSync(lock.lockFile, 'utf8') !== lock.raw) return; // rewritten since — not ours to touch
    fs.rmSync(lock.lockFile, { force: true });
  } catch {
    // already gone, or unreadable — nothing more to do either way
  }
}

/**
 * Found in an adversarial review: `process.kill` throwing does
 * NOT always mean the pid is dead. On Windows a LIVE process we lack the rights to signal
 * answers `EPERM`, not `ESRCH` (measured: pid 4/csrss/lsass — protected system processes —
 * all `EPERM`; a made-up pid like 999999 is `ESRCH`). Treating every throw as "dead" let
 * an elevated Statfeed's lock (Run as administrator, or the all-users installer) get read
 * as an orphan by an unelevated prober and lose the race for real: `EPERM` counts as
 * alive, only `ESRCH` counts as dead. Anything else (`EACCES`, a signal the platform
 * doesn't support, …) can't be told apart from either case — `'unknown'`, never deleted,
 * never trusted.
 */
function pidLiveness(pid: number): 'alive' | 'dead' | 'unknown' {
  try {
    process.kill(pid, 0); // no throw: definitely alive and signalable
    return 'alive';
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ESRCH') return 'dead';
    if (code === 'EPERM') return 'alive'; // exists but unsignalable (elevated/protected)
    return 'unknown';
  }
}

/**
 * Boot-time sweep. Before it existed, a lock file was only ever
 * looked at from inside `listenWithFallback`'s EADDRINUSE branch — for the ONE port
 * being tried that instant. A lock for any OTHER port (preferred port free this run, or
 * the previous instance crashed on a neighbor it drifted to) was never revisited by
 * anything: it sat in `lockDir` forever. This runs once, unconditionally, before the
 * port loop, over every entry in `lockDir` — not just the preferred port.
 *
 * Returns the CONFIRMED-alive locks instead of a boolean/void: a
 * `'foreign'` lock is always excluded from this map regardless of whether `rmSync`
 * actually managed to delete its file (EPERM/EBUSY — antivirus, a lingering handle — is
 * swallowed as best-effort, same as everywhere else in this file) — the caller's TRUST
 * decision must never depend on a filesystem delete having succeeded. Before this fix, a
 * failed delete left the file sitting there for a LATER, separate directory scan to find
 * and wrongly re-trust by pid alone — the exact bug this design closes.
 *
 * A lock is removed (best-effort) when its pid is confirmed dead (`pidLiveness` →
 * `'dead'`), or when its pid is alive (including `EPERM`) and the port it records comes
 * back `'foreign'` (answers HTTP but not as Statfeed, or refuses/resets
 * the connection outright — see `probeStatfeed`) — a live pid alone, even a reused one
 * that now happens to belong to some unrelated process, protected or not, is not proof of
 * anything. A lock is returned (trusted) when its port comes back `'statfeed'` (confirmed)
 * OR `'silent'` (times out — treated as OUR OWN stuck copy, the exact case a lock file
 * exists to cover: our own copy, event loop wedged, port still held. A timeout is an
 * absence of evidence, not evidence the occupant isn't us). A lock is left untouched AND untrusted when liveness can't be determined at all
 * (`'unknown'` — never delete on uncertainty, same posture as an unparseable/invalid lock,
 * which `readValidLock` already skips).
 *
 * Also clears `statfeed-*.tmp` leftovers from an interrupted `writeLockFile` — harmless
 * clutter, never a live instance's active file.
 */
async function cleanupOrphanedLocks(lockDir: string): Promise<Map<string, ParsedLock>> {
  const trusted = new Map<string, ParsedLock>();
  let entries: string[];
  try {
    entries = fs.readdirSync(lockDir);
  } catch {
    return trusted; // dataDir missing/unreadable — nothing to sweep, same as "no lock"
  }
  for (const name of entries) {
    if (!TMP_FILE_NAME.test(name)) continue;
    const tmpPath = path.join(lockDir, name);
    try {
      // lstat, not stat — same guard as `readValidLock`,
      // never remove through a symlink planted at this exact temp-file name.
      if (!fs.lstatSync(tmpPath).isFile()) continue;
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // best-effort — an orphaned temp file blocks nothing (unpredictable name, no collisions)
    }
  }
  for (const name of entries) {
    const lock = readValidLock(lockDir, name);
    if (!lock) continue; // not one of ours, or unreadable/invalid — never touched
    const liveness = pidLiveness(lock.pid);
    if (liveness === 'dead') {
      try {
        fs.rmSync(lock.lockFile, { force: true }); // nobody is coming back to clean it up
      } catch {
        // read-only disk, already gone — not this call's problem
      }
      continue;
    }
    if (liveness === 'unknown') continue; // can't confirm dead OR alive — never delete, never trust
    // liveness === 'alive': second confirmation before trusting it —
    // but only a confident 'foreign' gets it deleted; 'silent' is kept.
    // ponytail: 'silent' is trusted, not just 'statfeed' — a reused pid THAT ALSO happens
    // to sit next to a genuinely mute foreign occupant would be kept too (rare²: needs
    // both a pid collision AND a silent neighbor at the same time). Accepted as a design
    // decision — the upgrade path is a response header or a dedicated route that identifies
    // the instance, if this ever proves not rare enough.
    if ((await probeStatfeed(lock.port, LOCK_PING)) === 'foreign') {
      // the file may have been rewritten while we awaited the probe
      // above — `removeIfUnchanged` only deletes it if it's still exactly what we read.
      removeIfUnchanged(lock);
      continue; // NOT trusted regardless of whether the removal above actually happened
    }
    trusted.set(lock.lockFile, lock); // 'statfeed' or 'silent' — confirmed, kept
  }
  return trusted;
}

/**
 * Is there a lock in `lockDir` for exactly `port`, with a pid alive
 * (incl. `EPERM`), whose port confirms `'statfeed'` or `'silent'`? Deliberately reads the
 * directory FRESH instead of consulting `cleanupOrphanedLocks`'s map from earlier in this
 * same call — a lock published by a brand-new instance B AFTER that sweep already ran
 * (took `port`, then went silent) is invisible to that map, and the EADDRINUSE branch is
 * the only place left to catch it: it's the one moment this process KNOWS something holds
 * `port` right now. Never deletes anything — that stays `cleanupOrphanedLocks`'s job,
 * already done once per boot; a lock that comes back `'foreign'` here is simply not
 * trusted, left for a future boot's sweep.
 */
async function freshLockTrustsPort(lockDir: string, port: number): Promise<boolean> {
  let entries: string[];
  try {
    entries = fs.readdirSync(lockDir);
  } catch {
    return false;
  }
  for (const name of entries) {
    const lock = readValidLock(lockDir, name);
    if (!lock || lock.port !== port) continue;
    if (pidLiveness(lock.pid) !== 'alive') continue;
    return (await probeStatfeed(port, LOCK_PING)) !== 'foreign';
  }
  return false;
}

/**
 * Tries sequential ports starting at `preferred` (max. 10 attempts) — but never
 * steps over another copy of OUR OWN process.
 *
 * Moving to the next port is correct when the occupant is another program, and is
 * data corruption when the occupant is us: two live copies are two collectors on the
 * same game, which is the root cause of the 4 matches with doubled stat_events. The
 * index's `findRunningStatfeed` covers the common case, but it asks BEFORE listen,
 * and a second copy fits in the gap between the question and the answer (two
 * shortcuts clicked together both pass the check and come up on neighboring ports).
 * EADDRINUSE is the only point without that race: here the OS has already decided
 * who got the port, and all that's left is to ask who that is.
 *
 * `lockDir` is optional: without it, behavior is EXACTLY what it was before
 * lock files existed (HTTP only). With it, a boot-time sweep of every lock file in `lockDir`
 * (`cleanupOrphanedLocks` — see its doc comment) runs FIRST and returns
 * the map of CONFIRMED-alive locks, consulted once below for the "another pid already
 * claims a port" pre-check. The EADDRINUSE branch, though, does NOT reuse that same map
 * — it was captured before any `listen()` attempt, so a lock
 * published by a brand-new process AFTER the sweep ran is invisible to it — reproduction:
 * B writes its lock, grabs `port`, and goes silent, ALL after this function's sweep
 * already finished; A's own `app.listen({port})` then hits EADDRINUSE, and consulting the
 * stale map would find nothing for `port`, falling through to the ~2.7s generic ping
 * (which also gets no answer from silent B) and wrongly walking to the neighbor port — two
 * collectors again. `freshLockTrustsPort` re-reads the directory AT THAT EXACT MOMENT
 * instead, closing the gap.
 *
 * A real scenario found in review: the map is checked for
 * ANOTHER pid's trusted lock BEFORE any listen attempt at all, not just inside the
 * EADDRINUSE branch. Reproduction: instance A boots when `preferred` (P) is busy with a
 * third-party program, drifts to P+1, and later gets its event loop wedged there (port
 * still held, HTTP silent). The third-party program on P closes. `findRunningStatfeed`
 * (index.ts, pre-listen) can't reach A either (it's silent) so it doesn't refuse to start;
 * this function's own sweep confirms A's lock as `'silent'`-trusted, but P itself is now
 * genuinely FREE — `app.listen({port: P})` just SUCCEEDS, no EADDRINUSE ever fires, and
 * the per-port check below never runs. Without this early return, B boots on P right next
 * to A's live copy on P+1: two collectors, one `dataDir`, the exact bug the lock exists
 * to prevent.
 *
 * A lock file never decides `jaAbertoEm` on the
 * strength of a live pid ALONE anymore — a lock whose pid got reused by an unrelated live
 * process (protected or not) while something else answered on the recorded port used to
 * short-circuit straight to `jaAbertoEm`, making the boot wrongly refuse to start
 * ("Statfeed is already open" with no Statfeed anywhere). But a pid being alive AND the
 * port going silent (no answer either way — our own stuck copy, event loop wedged, port
 * still held) is NOT the same as a confirmed foreign occupant: `cleanupOrphanedLocks`
 * only excludes a lock whose port comes back `'foreign'` from the trusted map — one that
 * comes back `'silent'` (timeout) is trusted, same as one confirmed `'statfeed'`. This is
 * the whole reason the lock file exists — and it does NOT pay the ~2.7 s ceiling below: `probeStatfeed` only needs
 * `LOCK_PING`'s short timeout to tell a foreign occupant (answers fast, per the design's
 * own measurements) apart from silence.
 *
 * The cleanup hook is registered BEFORE `listen()` on purpose: Fastify refuses `addHook`
 * once the instance is already listening (`FST_ERR_INSTANCE_ALREADY_LISTENING`), and the
 * effective port is only known AFTER a successful `listen()` — so the hook closes over
 * `lockDir`/`process.pid` and resolves the exact path at close time. This is the fix for
 * the adversarial-review finding against the single-path design: this instance's `onClose` only ever unlinks
 * `statfeed-<OUR pid>.lock` — never reads another file first, never needs to. Another
 * instance's lock lives under ITS pid, a different filename by construction, so there is
 * nothing here for A's cleanup to race with B publishing its own lock (see
 * `ownLockPath`'s and `cleanupOrphanedLocks`'s doc comments for the reproduction this
 * replaces).
 */
export async function listenWithFallback(
  app: FastifyInstance,
  preferred: number,
  lockDir?: string,
): Promise<ListenResult> {
  let trustedLocks = new Map<string, ParsedLock>();
  if (lockDir) {
    trustedLocks = await cleanupOrphanedLocks(lockDir);
    // some OTHER instance already claims a port somewhere in this
    // dataDir — answer before even trying to bind (see the doc comment above).
    for (const lock of trustedLocks.values()) {
      if (lock.pid !== process.pid) return { jaAbertoEm: lock.port };
    }
    const ownLockFile = ownLockPath(lockDir, process.pid);
    app.addHook('onClose', (_instance, done) => {
      // Always our own filename, so this is safe even if the write below never happened
      // (writeLockFile is best-effort) — rmSync with force just no-ops on a missing file.
      // `force` only swallows "doesn't exist" — EBUSY (antivirus holding the
      // file open), EPERM, or any other transient error still throws, and shutdown can't
      // be allowed to hang on a lock file cleanup that failed. Best effort, always closes.
      try {
        fs.rmSync(ownLockFile, { force: true });
      } catch {
        // orphaned lock, harmless: next boot's cleanupOrphanedLocks sees a dead pid and clears it
      }
      done();
    });
  }
  for (let port = preferred; port < preferred + 10; port++) {
    try {
      await app.listen({ port, host: '127.0.0.1' });
      if (lockDir) {
        const info = { pid: process.pid, port, startedAt: new Date().toISOString() };
        writeLockFile(ownLockPath(lockDir, process.pid), info);
      }
      return { port };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw err;
      // a FRESH, targeted re-check — not the map from the boot
      // sweep above, which can be stale by now (see the doc comment). Tri-state confirmed
      // right now: 'statfeed' or 'silent' trusts it, 'foreign' (or no matching lock at
      // all) falls through to the generic ping below.
      if (lockDir && (await freshLockTrustsPort(lockDir, port))) return { jaAbertoEm: port };
      // No trusted lock for this port: here, and only here, the OS has already said
      // SOMEONE holds the port — it's worth waiting and retrying before concluding "not a
      // Statfeed" (see PingOptions below).
      if (await statfeedAlreadyRunning(port, EADDRINUSE_PING)) return { jaAbertoEm: port };
      // foreign occupant: moving to the neighbor port is correct and approved by the
      // installer QA (§3, scenario 2)
    }
  }
  throw new Error(`no free port between ${preferred} and ${preferred + 9}`);
}

interface PingOptions {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
}

/**
 * Retry logic — ONLY for callers coming from EADDRINUSE (`listenWithFallback`). There
 * the OS has already decided who has the port; it's worth waiting a bit longer before
 * moving to the next port by mistake. Outside of that path (`findRunningStatfeed`,
 * pre-`listen`, runs in parallel across up to 10 ports on EVERY boot) the original
 * 500 ms zero-state timeout stays untouched — the 2-3 s cap here is ~2×1200 ms plus
 * one 300 ms gap between attempts.
 *
 * Cap per port: ~2.7 s (1200 + 300 + 1200). This is a WINDOW, not a guarantee — a
 * Statfeed stuck for MORE than ~2.7 s (a pathological case measured at 600 ms; this
 * covers more than double that, but it isn't infinite) still produces two collectors,
 * just more rarely than with the old fixed 500 ms timeout. And a foreign occupant that
 * goes SILENT (neither answers nor drops the connection — not a case measured so far,
 * but not ruled out either) pays the full cap per port: up to ~27 s in the worst case
 * (10 ports × 2.7 s) before `listenWithFallback` gives up. Both are noted here, not
 * solved: the first would require detecting partial response progress (out of scope,
 * would require swapping `fetch`/`AbortSignal` for streaming), the second goes to the
 * backlog (out of scope for this round).
 */
const EADDRINUSE_PING: PingOptions = { timeoutMs: 1200, retries: 1, retryDelayMs: 300 };

/**
 * A SHORT, single-shot probe used ONLY where a
 * lock file already claims this port is ours — distinguishing `'foreign'` (something
 * else, and per the design's own measurements a foreign occupant answers in ~1-20 ms,
 * refusal or otherwise) from `'silent'` doesn't need `EADDRINUSE_PING`'s full ~2.7 s
 * retry ceiling; that ceiling exists to protect the NO-LOCK case, where there's no other
 * evidence to fall back on. Paying it again here for a question the lock already narrows
 * down would defeat the whole point of having a lock (see `listenWithFallback`'s doc
 * comment).
 */
// exported so tests derive their timing ceiling from this value
// instead of a second, hand-copied magic number that would silently drift from it.
export const LOCK_PING: PingOptions = { timeoutMs: 150 };

type ProbeResult = 'statfeed' | 'foreign' | 'silent';

/**
 * The FIXED body Fastify returns from `close()` with `return503OnClosing` (the
 * default option, never turned off in `buildServer`) — measured and read straight
 * from the installed source (`fastify/lib/route.js`). It isn't our own text: any
 * closing Fastify app returns exactly this, so it's a reliable signal of "could
 * still be ours, closing" — unlike some other 503 from a different program, which
 * is a confident `'foreign'`.
 */
async function e503DeFechamentoFastify(res: Response): Promise<boolean> {
  try {
    const body = (await res.json()) as { error?: unknown; message?: unknown; statusCode?: unknown };
    return body.error === 'Service Unavailable' && body.message === 'Service Unavailable' && body.statusCode === 503;
  } catch (err) {
    // the timeout can land HERE too — headers/status (503) already
    // arrived, but the BODY read itself stalls until the same `AbortSignal` fires. That's
    // still "no conclusive answer", not "wrong shape": rethrow so `probeStatfeed`'s own
    // timeout handling (the same one covering every other read in this file) decides,
    // instead of this function silently turning an unanswered probe into a confident
    // 'foreign' — which used to let the boot sweep delete a live, merely-slow lock.
    if ((err as { name?: string }).name === 'TimeoutError') throw err;
    return false; // body isn't JSON, or doesn't match the shape — not Fastify's fixed 503
  }
}

/**
 * Is a Statfeed already listening on this port? Three-way answer,
 * not two: `'statfeed'` (confirmed), `'foreign'` (confirmed NOT us — a real answer of
 * some other shape, or the connection was refused/reset outright), or `'silent'` (no
 * conclusive answer either way — a timeout, or Fastify's fixed 503-while-closing body
 * with no retry left to resolve it). The distinction matters because `'foreign'` and
 * `'silent'` used to be the same "false" — good enough for `listenWithFallback`'s
 * generic fallback (no lock, no evidence either way, walking to the next port is the
 * historical default), but wrong for a lock-backed check: a lock's pid being alive while
 * its port stays `'silent'` is exactly OUR OWN stuck copy, not proof of a foreign
 * occupant.
 *
 * Found in an adversarial review: the guard measured HTTP responsiveness, not port
 * ownership — with the event loop stuck (~600 ms measured), the fixed 500 ms timeout
 * would blow past it and `ping` turned into a false negative, opening a second
 * collector on the neighboring port. Retry only when the error IS ACTUALLY a timeout
 * (`AbortSignal.timeout`, `name === 'TimeoutError'`): a foreign occupant that
 * refuses/drops the connection (TypeError) responds fast and moves straight to
 * `'foreign'` without waiting — it isn't "slow", it's "not a Statfeed".
 */
async function probeStatfeed(port: number, opts?: PingOptions): Promise<ProbeResult> {
  const timeoutMs = opts?.timeoutMs ?? 500;
  const retries = opts?.retries ?? 0;
  const retryDelayMs = opts?.retryDelayMs ?? 0;
  for (let tentativa = 0; ; tentativa++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/ping`, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.status === 503) {
        // the cheap option: the fixed-shape 503 from `close()` gets the SAME retry as a
        // TimeoutError — it's literally "it's closing, try again", not "foreign". Any 503
        // of a different shape is a confident 'foreign', no retry earned.
        if (await e503DeFechamentoFastify(res)) {
          if (tentativa < retries) {
            await new Promise((r) => setTimeout(r, retryDelayMs));
            continue;
          }
          return 'silent'; // could still be ours, mid-close — never conclusively foreign
        }
        return 'foreign';
      }
      if (!res.ok) return 'foreign';
      const body = (await res.json()) as { statfeed?: unknown };
      return body.statfeed === true ? 'statfeed' : 'foreign';
    } catch (err) {
      if (tentativa < retries && (err as { name?: string }).name === 'TimeoutError') {
        await new Promise((r) => setTimeout(r, retryDelayMs));
        continue;
      }
      if ((err as { name?: string }).name === 'TimeoutError') return 'silent'; // no answer at all
      return 'foreign'; // refused/reset/DNS-ish — a real answer that it's not us
    }
  }
}

/** Thin boolean wrapper over `probeStatfeed`, unchanged contract for every existing caller. */
export async function statfeedAlreadyRunning(port: number, opts?: PingOptions): Promise<boolean> {
  return (await probeStatfeed(port, opts)) === 'statfeed';
}

/**
 * Where to look for an already-running copy.
 *
 * Asking only about the preferred port doesn't close the root cause, and QA
 * reproduced why: the user opens with 8123 occupied by another program and Statfeed
 * moves to 8124; the other program closes and 8123 FREES UP; on the next launch the
 * ping on 8123 finds nobody there and a second copy comes up. Two copies, two
 * collectors, the same game.
 *
 * So the right set is the whole range `listenWithFallback` could have placed the
 * live instance in, plus the EFFECTIVE port it wrote to the config — which covers
 * the case of someone changing the preferred port between one run and another,
 * leaving the live copy outside the current range.
 */
export function candidatePorts(preferred: number, configured?: number): number[] {
  const ports = new Set<number>();
  for (let port = preferred; port < preferred + 10; port++) ports.add(port);
  if (configured) ports.add(configured);
  return [...ports];
}

/** The port where a Statfeed is already alive, or null. Asks all of them in parallel:
 *  a closed port answers ECONNREFUSED instantly, so this doesn't cost 10 timeouts. */
export async function findRunningStatfeed(ports: number[]): Promise<number | null> {
  const achadas = await Promise.all(
    ports.map(async (port) => ((await statfeedAlreadyRunning(port)) ? port : null)),
  );
  return achadas.find((port) => port !== null) ?? null;
}
