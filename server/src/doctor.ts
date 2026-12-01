// server/src/doctor.ts - `statfeed doctor [--json] [--share]`: a read-only health check of everything
// Statfeed depends on, written to be read by a person AND by an AI agent that installs or
// supports Statfeed for someone (every failure says what to do next).
//
// THE CONTRACT - the release launcher, the install guide and agents rely on every name below:
//   command    npm run doctor -- [--json] [--share]   (from source; the release ships it as `statfeed doctor`)
//   exit code  0 = every check ok, 1 = at least one check failed, 2 = bad usage
//   stdout     --json: exactly ONE line, the JSON object below, nothing else.
//              default: a title line, one line per check (a failed check carries its fix), a summary line.
//   --share    safe to paste into a public issue, in every detail and fix: the user's home folder becomes `~`,
//              the OS user name becomes `<user>` inside any path (a whole folder name or a part of one, like
//              `/mnt/<user>-games`; never a piece of a word) and this machine's name becomes `<host>` in network
//              paths (`\\<host>\share`). Nothing else changes (ids, ok, order, exit code). Without it the paths
//              are the real ones: a local agent needs them to act.
//   JSON       { ok: boolean, version: string, checks: Check[] }
//   Check      { id: string, ok: boolean, detail: string, fix?: string }
//              `fix` is present exactly when `ok` is false.
//   ids        CHECK_IDS below, in that order. An id is never renamed; a new check may be added at the end.
//
// What it never does: write, delete, create a folder, start anything, or talk to an address other than
// 127.0.0.1. The one probe that opens a file for writing (`isIniWritable`) opens it `r+` and closes it
// without writing a byte. It prints no file contents beyond the paths and settings it needs to explain a
// failure, and never reads the raws - it only counts them and looks at when the newest was modified. Output
// is plain ASCII on purpose (legacy Windows consoles).
import fs from 'node:fs';
import path from 'node:path';
import { configPath, readConfig } from './config.js';
import { entryKind, refusal } from './entry-point.js';
import { localIdentity, redactForSharing, type Identity } from './redact.js';
import { configDir, dataDir, port as preferredPort, rlPort } from './env.js';
import {
  DESIRED_PACKET_RATE,
  exampleGameDir,
  isGameRunning,
  isIniWritable,
  locateRocketLeague,
  readStatsApiIni,
  statsApiIniPath,
  type GameSource,
} from './rl-config.js';
import { appVersion } from './update-check.js';

/** The Node major this build is tested on (CI). A test keeps it equal to `engines` and `.node-version`. */
export const SUPPORTED_NODE_MAJOR = 24;

/** The check ids, in report order. Stable: consumers match on them. */
export const CHECK_IDS = [
  'node-version',
  'game-install',
  'ini-exists',
  'ini-readable',
  'ini-writable',
  'ini-port',
  'ini-packet-rate',
  'game-stats-api',
  'statfeed-running',
  'data-dir',
  'config-path',
  'last-raw',
  'update-check',
] as const;

export type CheckId = (typeof CHECK_IDS)[number];

export interface DoctorCheck {
  id: CheckId;
  ok: boolean;
  detail: string;
  /** Present exactly when `ok` is false: the next step, in one sentence a person or an agent can act on. */
  fix?: string;
}

export interface DoctorReport {
  ok: boolean;
  version: string;
  checks: DoctorCheck[];
}

export interface DoctorOptions {
  /** For tests: pretend to run on this Node version (default: the real one). */
  nodeVersion?: string;
  /** `--share`: replace the home folder by `~` and the OS user name by `<user>` in every detail and fix. */
  share?: boolean;
  /** For tests: who "the user" is for `share` (default: this machine's). */
  identity?: Identity;
}

/** What a check decides. A failure cannot be written without its fix: the type forbids it. */
type Verdict = { ok: true; detail: string } | { ok: false; detail: string; fix: string };
const pass = (detail: string): Verdict => ({ ok: true, detail });
const fail = (detail: string, fix: string): Verdict => ({ ok: false, detail, fix });

const PROBE_TIMEOUT_MS = 500;
const GAME_PROBE_TIMEOUT_MS = 300;
// The output of a bug report goes into a public issue: the fix names the flag that makes it safe to paste.
const UNKNOWN_FAILURE_FIX =
  'Fix the problem described above and run the doctor again; if it looks like a bug, run `statfeed doctor --json --share` ' +
  '(from source: `npm run doctor -- --json --share`) and report that output: ' +
  '--share hides your user name, home folder and computer name.';

/** One line, no control characters: the text is printed to a terminal and read by agents, and part of it
 *  (a path, a folder name) comes from places other than this program. */
function clean(text: string): string {
  return text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function errorCode(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : err instanceof Error ? err.message : String(err);
}

/** Memoizes a computation shared by several checks - including the error, so each of them reports it. */
function once<T>(fn: () => T): () => T {
  let state: { value: T } | { error: unknown } | undefined;
  return () => {
    if (!state) {
      try {
        state = { value: fn() };
      } catch (error) {
        state = { error };
      }
    }
    if ('error' in state) throw state.error;
    return state.value;
  };
}

const isWindows = (): boolean => process.platform === 'win32';
const validPort = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= 65535;

const startHint = (): string =>
  isWindows() ? 'Start Statfeed from the Start Menu' : 'Start Statfeed with `npm start` from the project folder';

// -- folders ----------------------------------------------------------------------------------------
// Read-only: a folder that does not exist yet is fine when the nearest folder above it accepts writes
// (Statfeed creates it at first start). On Windows `accessSync` only sees the read-only attribute, not an
// ACL that denies the account, so a "writable" verdict there can be optimistic: the doctor never writes a
// probe file to find out.
type FolderState = { state: 'ok' | 'will-be-created' | 'not-a-folder' | 'not-writable'; at: string };

function folderState(dir: string): FolderState {
  let at = dir;
  for (;;) {
    let stat: fs.Stats | undefined;
    try {
      stat = fs.statSync(at);
    } catch {
      stat = undefined;
    }
    if (stat) {
      if (!stat.isDirectory()) return { state: 'not-a-folder', at };
      try {
        fs.accessSync(at, fs.constants.R_OK | fs.constants.W_OK | fs.constants.X_OK);
      } catch {
        return { state: 'not-writable', at };
      }
      return { state: at === dir ? 'ok' : 'will-be-created', at };
    }
    const parent = path.dirname(at);
    if (parent === at) return { state: 'not-writable', at }; // reached the root without finding anything
    at = parent;
  }
}

// -- the checks -------------------------------------------------------------------------------------

function nodeVersionCheck(version: string): Verdict {
  const shown = version.replace(/^v/, '');
  if (Number.parseInt(shown, 10) === SUPPORTED_NODE_MAJOR) return pass(`Node ${shown} (supported: ${SUPPORTED_NODE_MAJOR}.x)`);
  return fail(
    `Node ${shown} is not the version Statfeed is tested on (${SUPPORTED_NODE_MAJOR}.x)`,
    `Install Node.js ${SUPPORTED_NODE_MAJOR} and run Statfeed with it (the Windows release bundles its own Node).`,
  );
}

const VIA: Record<GameSource, string> = {
  config: 'the rocketLeagueDir setting',
  steam: 'Steam',
  epic: 'the Epic Games launcher',
};

type Game = { dir: string; via: GameSource; iniPath: string };
type IniState =
  | { kind: 'ok'; port: number; packetSendRate: number }
  | { kind: 'missing' }
  | { kind: 'unreadable'; reason: string }
  | { kind: 'unparsable' };

/**
 * The sample path in the "point Statfeed at the game" hint: the one `setup` prints (rl-config), written with slashes - Windows
 * takes them as they are, and the person pasting it into config.json has no backslash to double. `platform` is a seam for tests.
 */
export function gameDirHintExample(platform: NodeJS.Platform = process.platform): string {
  return exampleGameDir(platform).replaceAll('\\', '/');
}

function gameInstallCheck(game: Game | null): Verdict {
  if (game) return pass(`Rocket League found via ${VIA[game.via]}: ${game.dir}`);
  const manual = readConfig().rocketLeagueDir;
  const stale = manual
    ? `; rocketLeagueDir in config.json points to ${manual}, but TAGame/Config/DefaultStatsAPI.ini is not there`
    : '';
  const example = gameDirHintExample();
  const places = isWindows()
    ? ''
    : ' Usual places: ~/.local/share/Steam/steamapps/common/rocketleague (Steam/Proton), ~/Games/Heroic/rocketleague (Heroic).';
  return fail(
    `Rocket League not found (looked at the rocketLeagueDir setting, Steam and Epic)${stale}`,
    `Set "rocketLeagueDir" in ${configPath()} to the game folder, the one that contains TAGame/Config/DefaultStatsAPI.ini, ` +
      `for example {"rocketLeagueDir": "${example}"}.${places}`,
  );
}

/** What a check that depends on an earlier one says while that one is failing: where to look first. */
const blocked = (by: CheckId): Verdict => fail(`not checked: \`${by}\` failed`, `Fix \`${by}\` first.`);

function iniExistsCheck(game: Game | null, ini: IniState | null): Verdict {
  if (!game || !ini) return blocked('game-install');
  if (ini.kind === 'missing') {
    return fail(
      `DefaultStatsAPI.ini not found at ${game.iniPath}`,
      'Make sure Rocket League is fully installed (verify the game files in your launcher) and that rocketLeagueDir points at the game folder.',
    );
  }
  return pass(`found at ${game.iniPath}`);
}

function iniReadableCheck(game: Game | null, ini: IniState | null): Verdict {
  if (!game || !ini) return blocked('game-install');
  if (ini.kind === 'missing') return blocked('ini-exists');
  if (ini.kind === 'unreadable') {
    return fail(
      `cannot read ${game.iniPath} (${ini.reason})`,
      'Give your user read access to that file (its permissions or owner were changed), or restore it by verifying the game files.',
    );
  }
  if (ini.kind === 'unparsable') {
    return fail(
      `${game.iniPath} has no Port and PacketSendRate lines`,
      'Restore the file by verifying the game files in your launcher; Statfeed cannot read the Stats API settings from it.',
    );
  }
  return pass(`readable (Port=${ini.port}, PacketSendRate=${ini.packetSendRate})`);
}

function iniWritableCheck(game: Game | null, ini: IniState | null): Verdict {
  if (!game || !ini) return blocked('game-install');
  if (ini.kind === 'missing') return blocked('ini-exists');
  if (isIniWritable(game.iniPath)) return pass(`${game.iniPath} accepts writes (Statfeed can enable the Stats API itself)`);
  return fail(
    `${game.iniPath} cannot be opened for writing`,
    'Remove the read-only attribute or give your user write access to that file, or set PacketSendRate=30 in it by hand with the game closed.',
  );
}

function iniPortCheck(game: Game | null, ini: IniState | null): Verdict {
  if (!game || !ini) return blocked('game-install');
  if (ini.kind === 'missing') return blocked('ini-exists');
  if (ini.kind !== 'ok') return blocked('ini-readable');
  const wanted = rlPort();
  if (!validPort(wanted)) {
    return fail(`RL_PORT is not a valid port (${process.env.RL_PORT ?? ''})`, 'Unset RL_PORT, or set it to the ini Port (1-65535).');
  }
  if (ini.port === wanted) return pass(`Port=${ini.port}, the port Statfeed connects to`);
  const setIt = `With the game closed, set Port=${wanted} in ${game.iniPath}`;
  // Port=0 means the game does not listen at all: there is no port for Statfeed to be pointed at instead
  if (ini.port === 0) return fail(`Port=0 turns the Stats API listener off (in ${game.iniPath})`, `${setIt}.`);
  return fail(
    `Port=${ini.port}, but Statfeed connects to ${wanted} (in ${game.iniPath})`,
    `${setIt}, or start Statfeed with RL_PORT=${ini.port}.`,
  );
}

function iniPacketRateCheck(game: Game | null, ini: IniState | null): Verdict {
  if (!game || !ini) return blocked('game-install');
  if (ini.kind === 'missing') return blocked('ini-exists');
  if (ini.kind !== 'ok') return blocked('ini-readable');
  if (ini.packetSendRate >= DESIRED_PACKET_RATE) {
    return pass(`PacketSendRate=${ini.packetSendRate} (the HUD needs at least ${DESIRED_PACKET_RATE})`);
  }
  return fail(
    `PacketSendRate=${ini.packetSendRate}: the Stats API is off or too slow for the HUD (needs at least ${DESIRED_PACKET_RATE})`,
    'Close Rocket League and keep Statfeed running (it sets PacketSendRate itself within 5 minutes) or, from source, run ' +
      '`npm run setup -- --enable`. Then start the game: it only reads the setting when it starts.',
  );
}

async function gameStatsApiCheck(): Promise<Verdict> {
  const target = rlPort();
  if (!validPort(target)) {
    return fail(`RL_PORT is not a valid port (${process.env.RL_PORT ?? ''})`, 'Unset RL_PORT, or set it to the ini Port (1-65535).');
  }
  if (await isGameRunning(target, GAME_PROBE_TIMEOUT_MS)) {
    return pass(`something is listening on 127.0.0.1:${target} (the game's Stats API)`);
  }
  return fail(
    `nothing is listening on 127.0.0.1:${target}: Rocket League is closed, or its Stats API is off`,
    'Start Rocket League (restart it if you just changed DefaultStatsAPI.ini). If it is already open, fix `ini-port` and `ini-packet-rate` first.',
  );
}

type Probe =
  | { port: number; kind: 'statfeed'; pid: number | null }
  | { port: number; kind: 'busy' } // something listens there but is not (answering like) Statfeed
  | { port: number; kind: 'closed' };

/** The ports where a running Statfeed can be: the window the server itself searches before it starts
 *  (`candidatePorts` in server.ts - a test keeps the two equal) plus the port it saved in config.json. */
export function candidatePortsForDoctor(preferred: number, configured?: number): number[] {
  const ports = new Set<number>();
  for (let p = preferred; p < preferred + 10 && p <= 65535; p++) ports.add(p);
  if (configured) ports.add(configured);
  return [...ports];
}

async function probeStatfeed(port: number): Promise<Probe> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/ping`, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    if (!res.ok) return { port, kind: 'busy' };
    const body = (await res.json()) as { statfeed?: unknown; pid?: unknown } | null;
    if (body?.statfeed !== true) return { port, kind: 'busy' };
    return { port, kind: 'statfeed', pid: typeof body.pid === 'number' ? body.pid : null };
  } catch (err) {
    // a refused connection means nobody listens there; anything else (silence, a non-HTTP reply) means someone does
    const cause = (err as { cause?: { code?: unknown } } | null)?.cause?.code;
    return cause === 'ECONNREFUSED' ? { port, kind: 'closed' } : { port, kind: 'busy' };
  }
}

async function statfeedRunningCheck(): Promise<Verdict> {
  const preferred = preferredPort();
  if (!validPort(preferred)) {
    return fail(`STATFEED_PORT is not a valid port (${process.env.STATFEED_PORT ?? ''})`, 'Unset STATFEED_PORT, or set it to a port from 1 to 65535.');
  }
  const configured = readConfig().port;
  const probes = await Promise.all(candidatePortsForDoctor(preferred, configured).map(probeStatfeed));
  const alive = probes.find((p): p is Extract<Probe, { kind: 'statfeed' }> => p.kind === 'statfeed');
  if (alive) {
    const pid = alive.pid === null ? '' : ` (pid ${alive.pid})`;
    return pass(`Statfeed answers at http://127.0.0.1:${alive.port}${pid}`);
  }
  const busy = probes.filter((p) => p.kind === 'busy').map((p) => p.port);
  const range = `127.0.0.1:${preferred}-${Math.min(preferred + 9, 65535)}`;
  const busyNote = busy.length > 0 ? `; port ${busy.join(', ')} is in use by another program` : '';
  const configNote = configured ? `; config.json says the last port was ${configured}` : '';
  return fail(`no Statfeed answered on ${range}${busyNote}${configNote}`, `${startHint()}, then run the doctor again.`);
}

function dataDirCheck(): Verdict {
  const dir = dataDir();
  const s = folderState(dir);
  if (s.state === 'ok') return pass(`${dir} is writable`);
  if (s.state === 'will-be-created') return pass(`${dir} does not exist yet and can be created (${s.at} is writable)`);
  if (s.state === 'not-a-folder') {
    return fail(`${s.at} exists but is not a folder (Statfeed stores its data in ${dir})`, `Move or remove ${s.at}, or set STATFEED_DATA_DIR to a folder you own.`);
  }
  return fail(
    `${s.at} is not writable (Statfeed stores its data in ${dir})`,
    `Give your user write access to ${s.at}, or set STATFEED_DATA_DIR to a folder you own.`,
  );
}

function configPathCheck(): Verdict {
  const dir = configDir();
  const file = configPath(dir);
  const s = folderState(dir);
  if (s.state === 'not-a-folder') {
    return fail(`${s.at} exists but is not a folder (the config lives in ${file})`, `Move or remove ${s.at}, or set STATFEED_CONFIG_DIR to a folder you own.`);
  }
  if (s.state === 'not-writable') {
    return fail(
      `${s.at} is not writable, and Statfeed saves its port to ${file} at every start`,
      `Give your user write access to ${s.at}, or set STATFEED_CONFIG_DIR to a folder you own.`,
    );
  }
  let text: string | undefined;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (errorCode(err) !== 'ENOENT') {
      return fail(`cannot read ${file} (${errorCode(err)})`, `Give your user read access to ${file}, or delete it so Statfeed writes a fresh one.`);
    }
  }
  if (text === undefined) return pass(`${file} (not created yet: Statfeed writes it at the first start)`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return fail(`${file} is not a JSON object, so Statfeed ignores it`, `Fix the JSON in ${file} (or delete the file) so settings such as rocketLeagueDir are applied.`);
  }
  return pass(`${file} (present)`);
}

function lastRawCheck(): Verdict {
  const rawDir = path.join(dataDir(), 'raw');
  const none = (why: string): Verdict =>
    fail(
      `no raw recording found: ${why}`,
      'Open Rocket League with Statfeed running; a raw file appears as soon as the game connects. If nothing appears, fix `game-stats-api` and the `ini-*` checks first.',
    );
  let names: string[];
  try {
    names = fs.readdirSync(rawDir).filter((f) => f.endsWith('.raw.json') || f.endsWith('.raw.json.gz'));
  } catch (err) {
    if (errorCode(err) === 'ENOENT') return none('the raw folder does not exist yet');
    return fail(`cannot read the raw folder ${rawDir} (${errorCode(err)})`, `Give your user read access to ${rawDir}.`);
  }
  let newest = 0;
  for (const name of names) {
    try {
      newest = Math.max(newest, fs.statSync(path.join(rawDir, name)).mtimeMs);
    } catch {
      // a file that vanished between the listing and the stat is not a reason to fail the report
    }
  }
  if (newest === 0) return none('the raw folder has no recordings');
  return pass(`last raw written ${new Date(newest).toISOString()} (${names.length} raw file${names.length === 1 ? '' : 's'})`);
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '?';
  }
}

function updateCheckCheck(): Verdict {
  const cfg = readConfig();
  if (!cfg.updateLatestUrl && !cfg.updateCountUrl) {
    return pass('off: no update address is configured, so Statfeed never contacts a server');
  }
  const parts: string[] = [];
  if (cfg.updateLatestUrl) parts.push(`reads the latest version from ${hostOf(cfg.updateLatestUrl)}`);
  if (cfg.updateCountUrl) parts.push(`counts itself once a week at ${hostOf(cfg.updateCountUrl)} (the version number only)`);
  return pass(`on: ${parts.join('; ')}`);
}

// -- the report -------------------------------------------------------------------------------------

async function runCheck(id: CheckId, fn: () => Verdict | Promise<Verdict>): Promise<DoctorCheck> {
  try {
    const verdict = await fn();
    return verdict.ok
      ? { id, ok: true, detail: clean(verdict.detail) }
      : { id, ok: false, detail: clean(verdict.detail), fix: clean(verdict.fix) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { id, ok: false, detail: clean(`could not run this check: ${message}`), fix: UNKNOWN_FAILURE_FIX };
  }
}

/** Runs every check. Never throws: a check that blows up becomes a failed check with a generic fix. */
export async function runDoctor(options: DoctorOptions = {}): Promise<DoctorReport> {
  const game = once((): Game | null => {
    const found = locateRocketLeague();
    return found ? { ...found, iniPath: statsApiIniPath(found.dir) } : null;
  });
  const ini = once((): IniState | null => {
    const g = game();
    if (!g) return null;
    if (!fs.existsSync(g.iniPath)) return { kind: 'missing' };
    try {
      const cfg = readStatsApiIni(g.iniPath);
      return cfg ? { kind: 'ok', port: cfg.port, packetSendRate: cfg.packetSendRate } : { kind: 'unparsable' };
    } catch (err) {
      return { kind: 'unreadable', reason: errorCode(err) };
    }
  });

  const implementations: Record<CheckId, () => Verdict | Promise<Verdict>> = {
    'node-version': () => nodeVersionCheck(options.nodeVersion ?? process.versions.node),
    'game-install': () => gameInstallCheck(game()),
    'ini-exists': () => iniExistsCheck(game(), ini()),
    'ini-readable': () => iniReadableCheck(game(), ini()),
    'ini-writable': () => iniWritableCheck(game(), ini()),
    'ini-port': () => iniPortCheck(game(), ini()),
    'ini-packet-rate': () => iniPacketRateCheck(game(), ini()),
    'game-stats-api': gameStatsApiCheck,
    'statfeed-running': statfeedRunningCheck,
    'data-dir': dataDirCheck,
    'config-path': configPathCheck,
    'last-raw': lastRawCheck,
    'update-check': updateCheckCheck,
  };

  const checks = await Promise.all(CHECK_IDS.map((id) => runCheck(id, implementations[id])));
  const who = options.share ? (options.identity ?? localIdentity()) : null;
  const shown = who
    ? checks.map((c) => ({ ...c, detail: redactForSharing(c.detail, who), ...(c.fix === undefined ? {} : { fix: redactForSharing(c.fix, who) }) }))
    : checks;
  return { ok: checks.every((c) => c.ok), version: appVersion(), checks: shown };
}

/** The default (human) output: a title, one line per check (a failed one carries its fix) and a summary. */
export function formatHuman(report: DoctorReport): string {
  const width = Math.max(...report.checks.map((c) => c.id.length));
  const lines = [`Statfeed doctor ${report.version}`];
  for (const c of report.checks) {
    const line = `[${c.ok ? ' ok ' : 'FAIL'}] ${c.id.padEnd(width)}  ${c.detail}`;
    lines.push(c.ok ? line : `${line}  -> fix: ${c.fix ?? ''}`);
  }
  const failed = report.checks.filter((c) => !c.ok).length;
  lines.push(failed === 0 ? `All ${report.checks.length} checks passed.` : `${failed} of ${report.checks.length} checks failed.`);
  return lines.join('\n');
}

const USAGE = [
  'usage: doctor [--json] [--share]',
  '  --json    print one line of JSON ({ok, version, checks}) instead of the human report',
  '  --share   safe to paste into a public issue: your home folder becomes ~, your user name <user> and this machine\'s name <host>',
  'exit code: 0 every check ok; 1 at least one check failed; 2 bad usage',
].join('\n');

export async function main(argv: string[]): Promise<number> {
  const unknown = argv.filter((a) => a !== '--json' && a !== '--share');
  if (unknown.length > 0) {
    console.error(`unknown argument: ${clean(unknown.join(' '))}\n${USAGE}`);
    return 2;
  }
  const report = await runDoctor({ share: argv.includes('--share') });
  process.stdout.write(`${argv.includes('--json') ? JSON.stringify(report) : formatHuman(report)}\n`);
  return report.ok ? 0 : 1;
}

const started = entryKind(import.meta.url);
if (started === 'yes') {
  // `exitCode`, not `exit()`: stdout is a pipe for an agent and has to be flushed before the process ends
  process.exitCode = await main(process.argv.slice(2));
} else if (started === 'unclear') {
  // never a quiet exit 0 having checked nothing: an agent would read it as "all ok"
  console.error(refusal('doctor', import.meta.url));
  process.exitCode = 2;
}
