import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type Db = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY,
  connected_at TEXT NOT NULL,
  disconnected_at TEXT,
  raw_log_path TEXT
);
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY,
  primary_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  previous_names TEXT NOT NULL DEFAULT '[]',
  is_me INTEGER NOT NULL DEFAULT 0,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY,
  match_guid TEXT UNIQUE,
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  started_at TEXT NOT NULL,
  ended_at TEXT,
  -- MISLEADING NAME (a converging finding): this is NOT the match's real duration —
  -- it's the raw FINAL CLOCK (this.st.clock in endMatch), which in regulation time
  -- counts 300 to 0 (so 0 = full game; greater than 0 = ended early). It's
  -- exactly the raw input for the W.O. detector in recorder.ts::endMatch (see
  -- the walkover column below). Kept as-is FOR NOW (zero consumers today,
  -- confirmed by grep — renaming would break compatibility for nothing); the real
  -- GAME duration has an honest name in the new game_seconds column (300 minus this, plus
  -- overtime_seconds in OT).
  duration_seconds REAL,
  overtime INTEGER NOT NULL DEFAULT 0,
  overtime_seconds INTEGER, -- overtime duration: the clock COUNTS UP in OT, so this is the max seen
  team0_score INTEGER NOT NULL DEFAULT 0,
  team1_score INTEGER NOT NULL DEFAULT 0,
  result TEXT,
  ended_reason TEXT, -- 'ended' (saw MatchEnded) | 'forfeit' (decided by leaving) | 'abandoned' (fragment)
  playlist TEXT,
  map TEXT,
  is_competitive_relevant INTEGER NOT NULL DEFAULT 1,
  aggregates TEXT
);
CREATE TABLE IF NOT EXISTS match_players (
  match_id INTEGER NOT NULL REFERENCES matches(id),
  player_id INTEGER NOT NULL REFERENCES players(id),
  team INTEGER NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  goals INTEGER NOT NULL DEFAULT 0,
  assists INTEGER NOT NULL DEFAULT 0,
  saves INTEGER NOT NULL DEFAULT 0,
  shots INTEGER NOT NULL DEFAULT 0,
  demos INTEGER NOT NULL DEFAULT 0,
  mvp INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, player_id)
);
CREATE TABLE IF NOT EXISTS stat_events (
  id INTEGER PRIMARY KEY,
  match_id INTEGER NOT NULL REFERENCES matches(id),
  player_id INTEGER,
  type TEXT NOT NULL,
  game_time REAL,
  metadata TEXT
);
CREATE TABLE IF NOT EXISTS ball_touches (
  id INTEGER PRIMARY KEY,
  match_id INTEGER NOT NULL REFERENCES matches(id),
  player_id INTEGER REFERENCES players(id),
  team INTEGER NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS seasons (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  ends_on TEXT
);
CREATE TABLE IF NOT EXISTS custom_periods (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  ends_on TEXT
);
CREATE TABLE IF NOT EXISTS rank_entries (
  id INTEGER PRIMARY KEY,
  playlist TEXT NOT NULL,
  rank TEXT NOT NULL,
  division INTEGER,
  recorded_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS layouts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  doc TEXT NOT NULL, -- opaque JSON to the server (the document's schema belongs to the frontend); capped in layouts.ts
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tournament_runs (
  id INTEGER PRIMARY KEY,
  started_at TEXT NOT NULL, -- explicit opt-in (POST /api/tournament/start); never retroactive
  ruleset TEXT NOT NULL, -- JSON array of RoundRule for this run (freezes the version used)
  status TEXT NOT NULL DEFAULT 'em_andamento', -- em_andamento | campeao | eliminado | abandonada
  closed_at TEXT, -- only set at closing (append-only, once); NULL = still open. 'expirada'
                  -- (an absence gap, tournament.ts) is NEVER written here — it dies silently
  games_played INTEGER, -- number of real games consumed by the time it closed
  final_opponent TEXT -- JSON string[] with the opposing team's names from the game that closed the run
  -- last_signaled_match_id INTEGER is added via migrate() — same
  -- pattern as the other evolved columns on matches (sfs_version etc.): CREATE TABLE stays as
  -- it was born, an idempotent ALTER covers both new and old databases alike.
);
CREATE INDEX IF NOT EXISTS idx_match_players_player ON match_players(player_id);
CREATE INDEX IF NOT EXISTS idx_stat_events_match ON stat_events(match_id);
CREATE INDEX IF NOT EXISTS idx_matches_started ON matches(started_at);
CREATE INDEX IF NOT EXISTS idx_ball_touches_match ON ball_touches(match_id);
CREATE INDEX IF NOT EXISTS idx_ball_touches_player ON ball_touches(player_id);
`;

/**
 * Where the native addon is when this code runs from the PORTABLE layout (the Windows release ZIP): the bundle is
 * `<app>/server/dist/index.js` and the addon `<app>/node_modules/better-sqlite3/build/Release/better_sqlite3.node`.
 * It is handed to better-sqlite3 explicitly so the package never asks `bindings` to search for it: that search tries
 * `build\Debug` BEFORE `build\Release`, and an app folder other accounts can write to would let a planted Debug
 * library load first (a pre-launch review finding). The path is derived from this module's own location, never from
 * the working directory.
 * The portable layout is recognized by its MARKER — the `node.exe` the release ships at the app root, next to
 * `server/dist`; a `server/dist` alone (tsc's output in a checkout) is not it. Marker present but no addon file: one log
 * line and the package's own lookup (which, in the release, has no `bindings` package to look with — so the artifact
 * fails loudly instead of loading something else). From the source tree (tsx on server/src, the tests): the package's
 * own lookup.
 */
export function portableNativeBinding(
  moduleUrl: string = import.meta.url,
  exists: (p: string) => boolean = fs.existsSync,
  log: (line: string) => void = console.warn,
): string | undefined {
  const here = path.dirname(fileURLToPath(moduleUrl));
  if (path.basename(here) !== 'dist' || path.basename(path.dirname(here)) !== 'server') return undefined;
  const app = path.join(here, '..', '..');
  if (!exists(path.join(app, 'node.exe'))) return undefined;
  const addon = path.join(app, 'node_modules', 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node');
  if (!exists(addon)) {
    log(`[statfeed] portable layout without its SQLite addon (${addon}): falling back to the package's own lookup`);
    return undefined;
  }
  return addon;
}

/** Which file a name is, exactly: device and inode (`bigint`, so no inode is rounded). */
export interface FileIdentity {
  dev: bigint;
  ino: bigint;
}

export const sameFile = (a: FileIdentity, b: FileIdentity): boolean => a.dev === b.dev && a.ino === b.ino;

/**
 * What `createPrivateFile` did: `created` (this call made the file, `identity` is the file it made, read from its own
 * descriptor), `exists` (something was at the name already: a file, or a link, which `O_EXCL` never opens through) or `skipped`
 * (Windows, or a failure SQLite will report in its own words).
 */
export interface PrivateFileResult {
  outcome: 'created' | 'exists' | 'skipped';
  identity?: FileIdentity;
}

/**
 * Creates `file` empty and owner-only (0600) when it does not exist yet: SQLite gives `-wal`, `-shm` and `-journal` the
 * mode of the database, so this decides the mode of all four. An existing file, or a link at that name, is left exactly
 * as it is (`O_EXCL`: never opened through a link — `openDb` refuses the link before it gets here, see `checkBeforeOpen`,
 * because SQLite, unlike this function, would follow it). POSIX only (Windows has no modes: access there is the profile's
 * ACLs, see private-fs.ts). Any other failure (no such folder, no permission) is left to SQLite, which reports it in its
 * own words. It lives here, not in private-fs.ts, because this module is also loaded by plain `node` (no TypeScript
 * resolver: the release tests, the export tools) and so imports nothing local.
 */
export function createPrivateFile(file: string): PrivateFileResult {
  if (process.platform === 'win32') return { outcome: 'skipped' };
  let fd: number;
  try {
    fd = fs.openSync(file, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600);
  } catch (err) {
    // EEXIST: an existing database keeps its mode (private-fs.ts, header); anything else: SQLite says what is wrong
    return { outcome: (err as NodeJS.ErrnoException).code === 'EEXIST' ? 'exists' : 'skipped' };
  }
  try {
    const st = fs.fstatSync(fd, { bigint: true });
    return { outcome: 'created', identity: { dev: st.dev, ino: st.ino } };
  } catch {
    return { outcome: 'created' }; // made, but the identity could not be read: the link check after the open still runs
  } finally {
    fs.closeSync(fd);
  }
}

/** The four names SQLite uses for one database: the file and the three companions it may create next to it. */
const SIDECARS = ['-wal', '-shm', '-journal'] as const;

/** `lstat` that never throws: `undefined` when there is nothing at the name or it cannot be looked at (SQLite says what is wrong). */
function lookAt(name: string): fs.BigIntStats | undefined {
  try {
    return fs.lstatSync(name, { bigint: true });
  } catch {
    return undefined;
  }
}

/** `afterOpen`: the link was found by the second look, SQLite had already opened the name (see `checkBeforeOpen`, "the race"). */
function linkError(name: string, afterOpen = false): Error {
  let farEnd = '';
  try {
    farEnd = ` (-> ${fs.readlinkSync(name)})`;
  } catch {
    // the message is just a little less specific
  }
  const outcome = afterOpen
    ? 'It became a link while SQLite was opening it, so the file at the far end may exist, empty; the connection was closed before ' +
      'anything was written. '
    : 'Nothing was created or opened. ';
  return new Error(
    `[statfeed] ABORTED: the database file ${name}${farEnd} is a link. SQLite would follow it and create the file at the far end ` +
      `with the process umask — readable by other accounts — and its -wal and -shm along with it. ${outcome}` +
      'Put the real database file at that name, or point the data folder (STATFEED_DATA_DIR) at the folder that holds it.',
  );
}

function changedError(file: string, what: string): Error {
  return new Error(
    `[statfeed] ABORTED: the database file ${file} ${what}, so it was not trusted: nothing was written through the name. ` +
      'Start again; if this repeats, something else is writing in the data folder.',
  );
}

/**
 * What `openDb` does to the NAME of the database before SQLite sees it (POSIX): it refuses a link at the name or at any of
 * its three companions, creates the file 0600 if there is none (`createPrivateFile`), and returns what `openDb` needs
 * afterwards: the identity the name must still have after SQLite has opened it (`expected`; `undefined`: nothing to compare)
 * and, when THIS call made the file, which file that was (`created`, so that an open that fails can take it back).
 *
 * Why. `createPrivateFile` never creates through a link (`O_EXCL`), but SQLite, opening the same name right after, FOLLOWS it:
 * with a dangling link at the name, the file at the far end is created by SQLite alone — with the process umask (0644 under
 * the usual 022) — and its `-wal` and `-shm` copy that mode, so the match history would be readable by every account in
 * exactly the place where the 0700 data folder could not be closed (private-fs.ts, header). A link to a file that already
 * exists is refused too: the far end is a database nobody here has looked at, behind a name that was supposed to be the file
 * itself, and one rule for both is the one a message can explain. Only the LAST component is looked at (`lstat`): a data
 * FOLDER that is a link (a disk moved elsewhere) is fine. For `-wal`, `-shm` and `-journal` the refusal is ours, not
 * SQLite's: measured (SQLite 3.53.2), SQLite itself will not open a link at those names either, dangling or not
 * (`SQLITE_CANTOPEN`, nothing created, the far end untouched), so this turns its generic "unable to open database file"
 * into the same rule and the same message, before anything exists.
 *
 * What it defends, said plainly. Planting any of these links takes write access to the data folder, which the app makes 0700
 * and the user's own: whoever has that already has the owner's power, and this is no defence against an attacker with the
 * same account. It is a defence for a folder that is configured badly — the legacy 0755 one, or one mounted by hand — where
 * SQLite's own default would give the far end the umask.
 *
 * The race, as far as it can be closed from here. Between the look at the name and SQLite's open the name can still be
 * swapped, and better-sqlite3 does not expose `SQLITE_OPEN_NOFOLLOW`; so `openDb` looks again after the open (`checkAfterOpen`)
 * and compares the identity. A file that APPEARS between the look and the creation (`createPrivateFile` finds it there) is
 * refused too. What remains is declared: SQLite creates the far end, EMPTY, at the instant it opens, before that second look,
 * so a swap inside that window leaves an empty file with the umask at the far end (no schema, no data: the connection is
 * closed and nothing was written); and nothing is checked after the second look, where a swap is the same power as above.
 */
function checkBeforeOpen(file: string): { expected?: FileIdentity; created?: FileIdentity } {
  if (process.platform === 'win32') return {}; // no modes to protect there (ACLs inherited from the profile)
  let seen: FileIdentity | undefined;
  for (const name of [file, ...SIDECARS.map((suffix) => file + suffix)]) {
    const st = lookAt(name);
    if (st?.isSymbolicLink()) throw linkError(name);
    if (name === file && st) seen = { dev: st.dev, ino: st.ino };
  }
  const made = createPrivateFile(file);
  if (made.outcome === 'created') return { expected: made.identity, created: made.identity };
  if (made.outcome === 'exists' && !seen) {
    // empty a moment ago, and something is there now: it appeared between the look and the creation
    if (lookAt(file)?.isSymbolicLink()) throw linkError(file);
    throw changedError(file, 'appeared between the look at its name and its creation (another process, or a swap)');
  }
  return { expected: seen };
}

/**
 * Takes back the empty file this call made, when SQLite never opened it (the native addon did not load, say), so that a failed
 * start leaves the disk as it found it — not a database of 0 bytes. Only the file THIS call made: same device and inode as the
 * one `createPrivateFile` created, a plain file, still empty; a name that was swapped meanwhile, or a file that already has
 * bytes, is not ours to delete. Best effort: an empty file that stays is harmless (SQLite initializes it on the next start).
 */
function removeIfStillOurs(file: string, ours: FileIdentity): void {
  try {
    const st = lookAt(file);
    if (st?.isFile() && sameFile(ours, st) && st.size === 0n) fs.unlinkSync(file);
  } catch {
    // see above
  }
}

/** The second look, after SQLite opened the name: still not a link, and still the file that was looked at (or created) before. */
export function checkAfterOpen(file: string, expected: FileIdentity | undefined): void {
  if (process.platform === 'win32') return;
  const st = lookAt(file);
  if (st?.isSymbolicLink()) throw linkError(file, true);
  // an inode of 0 is what some filesystems (FUSE, SMB) report for "I do not keep inode numbers": nothing to compare there
  if (expected && expected.ino !== 0n && !(st && sameFile(expected, st))) {
    throw changedError(file, 'is not the file that was there before SQLite opened it (it was replaced meanwhile)');
  }
}

/** SQLite's names for a database that is not a file of its own (in memory, a temporary one, a URI). */
const notAFile = (file: string): boolean => file === '' || file === ':memory:' || file.startsWith('file:');

/**
 * Opens (and, the first time, creates) the database at `file`. `resolveBinding` is where the native addon comes from — the
 * portable layout's, or `undefined` for the package's own lookup — and is a parameter only so that a test can make the addon
 * fail to load the way it does in a broken release; production never passes it.
 */
export function openDb(file: string, resolveBinding: () => string | undefined = portableNativeBinding): Db {
  // the addon is resolved FIRST, before anything is created on disk
  const nativeBinding = resolveBinding();
  // the name is looked at, and the file born 0600, BEFORE SQLite opens it: SQLite creates -wal, -shm and -journal with the mode
  // of the .db, so a database it created itself (umask 022 -> 0644) would leave all four readable by every account where the
  // data folder is open
  const { expected, created } = notAFile(file) ? {} : checkBeforeOpen(file);
  let db: Db;
  try {
    db = nativeBinding ? new Database(file, { nativeBinding }) : new Database(file);
  } catch (err) {
    // SQLite never opened it, so nothing was written to it: what this call made goes back (the addon not loading is the case)
    if (created) removeIfStillOurs(file, created);
    throw err;
  }
  if (!notAFile(file)) {
    try {
      checkAfterOpen(file, expected);
    } catch (err) {
      db.close(); // before any pragma or schema: nothing has been written through the name
      throw err;
    }
  }
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

// Generic key-value (settings table). Used by the HUD's skin selection and
// open for future preferences (optional flags, etc.).
export function getSetting(db: Db, key: string): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setSetting(db: Db, key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

export function deleteSetting(db: Db, key: string): void {
  db.prepare('DELETE FROM settings WHERE key = ?').run(key);
}

// ponytail: cap on ROWS in the table — the allowlist is by PREFIX (overlay.*, dash.*...),
// so nothing stops someone from creating overlay.a, overlay.b, ... forever, 4 KiB each.
// Real inventory today: 8 keys. 64 gives 8x headroom without letting the table grow
// unbounded; raise it if it becomes legitimate (more real namespaces), don't plan for that now.
export const MAX_SETTINGS_ROWS = 64;

export function settingsRowCount(db: Db): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM settings').get() as { n: number }).n;
}

// PREFIX allowlist for the generic KV's key (PUT /api/settings/:key) — the route
// used to accept ANY key/size, with no auth (a stamped debt that became unacceptable once
// user documents started traveling through here). Prefix, not exact key, because each
// namespace already grows on its own without needing changes here (e.g. `layout.active`,
// new in this ticket, joins `overlay.layout` for free). Real inventory (grep web+server,
// 2026-08-13): standalone HUD keys (`skin`, `dashboardView`) + `overlay.*`, `ui.*`,
// `dash.*`, `match.*` (portal) namespaces + `layout.*` (this ticket's addition).
const ALLOWED_SETTING_PREFIXES = ['skin', 'dashboardView', 'overlay', 'ui', 'dash', 'match', 'layout'];

export function isAllowedSettingKey(key: string): boolean {
  return ALLOWED_SETTING_PREFIXES.some((p) => key === p || key.startsWith(p + '.'));
}

// Real values are short id/enums (skin, variant) or compact grammar
// (overlay.layout, tens of chars) — 4 KiB gives plenty of headroom without letting the KV
// turn into disguised blob storage (that's what the `layouts` table exists for).
export const MAX_SETTING_VALUE_BYTES = 4 * 1024;

// Idempotent migrations for old databases (the SCHEMA uses IF NOT EXISTS and doesn't
// alter existing tables). Checks the existing columns and only runs the missing
// ALTER, instead of trying all of them and swallowing the "column already exists"
// error — that would let corruption, I/O, lock, or a read-only database slip through unnoticed.
// Exported so tests can re-run it against an already-open database.
export function migrate(db: Db): void {
  const existing = new Set(
    (db.pragma('table_info(matches)') as Array<{ name: string }>).map((c) => c.name),
  );
  const wantedColumns: Array<[name: string, type: string]> = [
    ['aggregates', 'TEXT'],
    ['ended_reason', 'TEXT'],
    ['overtime_seconds', 'INTEGER'],
    // Statfeed Score version in effect when the match closed (escalated to blocking:
    // without this, recalibrating is a silent retcon — stamped
    // in recorder.ts::endMatch; historical backfill in backfill-sfs-version.ts).
    ['sfs_version', 'TEXT'],
    // GAME CLOCK seconds consumed (300 − final regulation clock + overtime_seconds) —
    // do NOT confuse with `duration_seconds` (holds the raw FINAL CLOCK, the input
    // for the W.O. detector; see the comment on the column below). Prerequisite for
    // the rating's denominator (not approved yet) and for cheap replay-QA; zero effect on
    // the rating/surfaces in this wave. NULL for a match open before this ticket (not
    // recomputed — no backfill in production) and for forfeit/abandoned (only
    // recorded on a normal end, same path as `duration_seconds`).
    ['game_seconds', 'INTEGER'],
    // 0/1/NULL — NULL = unknown (historical, never reclassified in this wave; gate: a
    // 2nd recorded session). Detector in recorder.ts::endMatch; does NOT overwrite
    // `ended_reason` (rule 3.1, immutability gate) — decided: the W/L count does NOT
    // change, this is just an informational badge (like "Forfeit").
    ['walkover', 'INTEGER'],
  ];
  for (const [name, type] of wantedColumns) {
    if (!existing.has(name)) {
      db.exec(`ALTER TABLE matches ADD COLUMN ${name} ${type}`);
    }
  }
  // wall_clock (Date.now() in ms) for every stat_event recorded LIVE —
  // the recorder already computed this value for the WS feed and threw it away before persisting.
  // NULL on rebuild/backfill (honest: the raw doesn't store when the server received the
  // message, only when it happened in the game).
  const statEventCols = new Set(
    (db.pragma('table_info(stat_events)') as Array<{ name: string }>).map((c) => c.name),
  );
  if (statEventCols.size > 0 && !statEventCols.has('wall_clock')) {
    db.exec('ALTER TABLE stat_events ADD COLUMN wall_clock INTEGER');
  }
  // Statfeed Score rating FROZEN at match close (the one displayed). NULL = not
  // frozen yet (open match, or historical from before backfill-sfs-nota) — readers fall
  // back to the current derivation. Freezing here is what makes `matches.sfs_version`
  // a stamp with actual effect: recalibration only takes hold from that point on,
  // recomputing history becomes an explicit action, never the default.
  const matchPlayerCols = new Set(
    (db.pragma('table_info(match_players)') as Array<{ name: string }>).map((c) => c.name),
  );
  if (matchPlayerCols.size > 0 && !matchPlayerCols.has('sfs_nota')) {
    db.exec('ALTER TABLE match_players ADD COLUMN sfs_nota REAL');
  }
  // tournament_runs: cursor for the last match already signaled via WS — without this,
  // reopening the same match via reconnect/--loop re-emits 'tournament-advance' for the
  // same advance; see tournament.ts::advanceSignal. table_info
  // returns [] both for a table with no columns and for a table that does NOT EXIST
  // (a database from before this feature, or a test fixture that never ran the SCHEMA) —
  // only try the ALTER if the table genuinely exists, otherwise the ALTER throws "no such table" instead of being a no-op.
  const tournamentCols = new Set(
    (db.pragma('table_info(tournament_runs)') as Array<{ name: string }>).map((c) => c.name),
  );
  if (tournamentCols.size > 0 && !tournamentCols.has('last_signaled_match_id')) {
    db.exec('ALTER TABLE tournament_runs ADD COLUMN last_signaled_match_id INTEGER');
  }
  // free-play training goals recorded before the guid guard (recorder.recordStatEvent)
  // used to pollute personal records ("GOL MAIS FORTE", speed/distance PBs).
  // Idempotent: after the first cleanup the guard prevents new garbage.
  db.exec('DELETE FROM stat_events WHERE match_id IN (SELECT id FROM matches WHERE match_guid IS NULL)');
}

/**
 * Idempotent backfill (blocking item): matches closed before this
 * ticket have no `sfs_version` recorded. They get the current version — their rating IS
 * recomputed under it on every read (matchRatings always derives from stat_events, with no
 * freezing), so this isn't a migration of invented data, it's the honest value. The
 * `WHERE sfs_version IS NULL` makes re-running not touch matches already stamped (by the
 * backfill or by the live stamp in recorder.ts::endMatch).
 *
 * SFS-2.2: `recompute` re-stamps ALL closed matches with the current version, not just the
 * unstamped ones — symmetric to `backfill-sfs-nota.ts`'s `--recompute`. Without this, running
 * `backfill:sfs-nota --recompute` after a new weighting leaves history recomputed under
 * SFS-2.2 while `matches.sfs_version` is still SFS-2.1, lying to
 * `parametrosCorrespondemANota` (stats.ts). ORDER matters:
 * re-stamp the version BEFORE re-freezing the rating (the rating read today is already the
 * current one — sfs_version is just the audit stamp, but the checklist asks for this order
 * and it's harmless either way).
 */
export function backfillSfsVersion(db: Db, version: string, recompute = false): number {
  return db
    .prepare(
      `UPDATE matches SET sfs_version = ? WHERE ended_at IS NOT NULL` +
        (recompute ? '' : ' AND sfs_version IS NULL'),
    )
    .run(version).changes;
}
