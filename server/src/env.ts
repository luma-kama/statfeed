// server/src/env.ts — the ONE place that reads Statfeed's environment variables.
//
// Why this exists (backlog infra 41B): `STATFEED_DATA_DIR` is the fence that separates a
// test instance from production `data/` (a hard house rule about production data). The
// expression `process.env.X ?? path.join(here, '..', '..', 'data')` was copy-pasted across
// 12 files — and the day one copy drifts is the day a test run writes to the real database.
//
// The ALARM (below) is the other reason: the variables were named `RLSTATS_*` until this
// project's rename. An agent, a stale doc, or a shortcut that sets the OLD name can't be
// silently ignored — silence here means an "isolated" server writing to production. So the
// old name is never honored (no fallback, a deliberate choice) and its presence ABORTS the
// process, before opening the database, port, or ini file.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// same path semantics in dev and in the release bundle: this file lives in
// `server/src/` (tsx) or becomes `server/dist/index.js` (esbuild) — `../..` is the root in both.
const here = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.join(here, '..', '..');

/** Old name → new name. This is the SOURCE of the list: the alarm test derives from it, doesn't copy it. */
export const ENV_RENOMEADAS: Readonly<Record<string, string>> = {
  RLSTATS_DATA_DIR: 'STATFEED_DATA_DIR',
  RLSTATS_CONFIG_DIR: 'STATFEED_CONFIG_DIR',
  RLSTATS_SKINS_DIR: 'STATFEED_SKINS_DIR',
  RLSTATS_PORT: 'STATFEED_PORT',
  RLSTATS_SKIP_INI: 'STATFEED_SKIP_INI',
  RLSTATS_WEB_DIST: 'STATFEED_WEB_DIST',
  RLSTATS_WEB_DIST_TESTE: 'STATFEED_WEB_DIST_TESTE',
};

const PREFIXO_LEGADO = 'RLSTATS_';

/**
 * The alarm message, or `null` if the environment is clean. The scan is by PREFIX (not
 * against the table): an uncataloged `RLSTATS_*` is still a dead name, and guessing the
 * replacement mechanically beats letting it slip through.
 *
 * The comparison is UPPERCASED, and that isn't a style choice — it closes a real blocker
 * found by an adversarial review. On Windows, env reads are case-insensitive
 * (`process.env.X` finds an `x`), but `Object.keys()` returns the ORIGINAL casing. With
 * `startsWith` hardcoded to uppercase, `rlstats_data_dir` — which the OLD reader honored —
 * used to slip through silently, and the helper fell back to the DEFAULT `data/`: an
 * "isolated" server writing to production, exactly what this file exists to prevent. The
 * casing that was FOUND is named (that's how it appears in the shell of whoever made the
 * mistake), and the canonical replacement is pointed out, in uppercase.
 */
export function alarmeEnvLegada(env: NodeJS.ProcessEnv = process.env): string | null {
  const achadas = Object.keys(env)
    .filter((k) => k.toUpperCase().startsWith(PREFIXO_LEGADO))
    .sort();
  if (achadas.length === 0) return null;
  const pares = achadas
    .map((velha) => {
      const canonica = velha.toUpperCase();
      return `${velha} → ${ENV_RENOMEADAS[canonica] ?? `STATFEED_${canonica.slice(PREFIXO_LEGADO.length)}`}`;
    })
    .join(', ');
  return (
    `[statfeed] ABORTED: environment variable with the OLD name in the process: ${pares}. ` +
    'The old name is NOT honored (no fallback, on purpose): if it were silently ignored, ' +
    'an instance that thinks it is isolated would write to production data/. Rename it and start up again.'
  );
}

// Alarm at module load: every env reader in the server imports this file, and an ES
// import is evaluated BEFORE the importer's own body — i.e., before opening the database, port, or ini file.
const alarme = alarmeEnvLegada();
if (alarme) {
  console.error(alarme);
  process.exit(1);
}

/**
 * A path coming from env has to be ABSOLUTE, and this is a fence, not a style choice (backlog infra 48).
 *
 * A relative value isn't "the same folder written a different way": it's a DIFFERENT folder
 * for each process, because each one has its own cwd. With `STATFEED_DATA_DIR=qa`, the server —
 * which runs with cwd in `server/` (`tsx src/index.ts`) — writes to `<repo>/server/qa`, while
 * `statfeed-start.cmd` and the watchdog script, which `cd` to the root, mean `<repo>/qa`. The
 * symptom found by adversarial review: the watch fails on "missing log" and can revert a
 * healthy merge; the worse symptom, and the reason to abort, is an "isolated" instance that
 * thinks it's isolated and isn't. Since everyone reads the folder through here, refusing at
 * one point covers every consumer.
 *
 * On Windows `path.isAbsolute` isn't enough (backlog infra 49c): `\qa` and `/qa` pass it, but
 * resolve against the CURRENT DRIVE of each process's cwd — the same flaw as a relative path,
 * one layer up. There, complete means a drive letter + slash (`C:\x`, `C:/x`) or a UNC path (`\\srv\x`).
 */
function ehCompleto(valor: string): boolean {
  if (process.platform !== 'win32') return path.isAbsolute(valor);
  return /^([a-z]:[\\/]|[\\/]{2}[^\\/])/i.test(valor);
}

function exigirAbsoluto(nome: string, valor: string): string {
  if (!ehCompleto(valor)) {
    console.error(
      `[statfeed] ABORTED: ${nome} has to be an absolute path (got "${valor}"). ` +
        'A relative path becomes a different folder for each process — the server runs with its ' +
        'current directory in server/, the scripts run at the root — and then an instance that ' +
        'thinks it is isolated writes to one place and reads from another. Pass the full path (e.g.: C:\\qa\\statfeed).',
    );
    throw new Error(
      `[statfeed] ABORTED: ${nome} has to be an absolute path (got "${valor}").`,
    );
  }
  return valor;
}

/** Data folder (database + raws). Default: `<root>/data`. */
export function dataDir(): string {
  const env = process.env.STATFEED_DATA_DIR;
  return env === undefined ? path.join(raiz, 'data') : exigirAbsoluto('STATFEED_DATA_DIR', env);
}

/**
 * `true` when the data folder was swapped on purpose (a QA/dev instance). This is what
 * decides whether the fixture-guid guard is on — real production (no override) blocks
 * `SIM-`; an isolated instance NEEDS the fixture to become a match.
 */
export function dataDirIsolado(): boolean {
  return Boolean(process.env.STATFEED_DATA_DIR);
}

/**
 * One of the two XDG base directories Statfeed uses outside Windows, per the XDG spec: the variable when it
 * is set to an ABSOLUTE path, otherwise the default under the home folder. An empty variable counts as unset
 * and a relative one is invalid and ignored (the spec says so, and a relative base would be a different
 * folder for every process, the same flaw `exigirAbsoluto` refuses for `STATFEED_*`).
 *
 * Throws, naming the way out, when there is no usable home folder either — a config in a temp folder that
 * anyone can pre-create is exactly what this replaces, so there is no silent fallback.
 */
function xdgBase(variable: 'XDG_CONFIG_HOME' | 'XDG_DATA_HOME', underHome: readonly string[]): string {
  const value = process.env[variable];
  if (value && path.isAbsolute(value)) return value;
  const home = os.homedir();
  if (!home || !path.isAbsolute(home)) {
    throw new Error(
      `[statfeed] ABORTED: cannot find a home folder to put Statfeed's files in (HOME is "${process.env.HOME ?? ''}") ` +
        `and ${variable} is not an absolute path. Set HOME or ${variable}, or point STATFEED_CONFIG_DIR / STATFEED_SKINS_DIR at a folder you own.`,
    );
  }
  return path.join(home, ...underHome);
}

/**
 * Config folder (`config.json`). Isolates QA/dev from the machine's real config.
 * Default: `%LOCALAPPDATA%\statfeed` on Windows; elsewhere `$XDG_CONFIG_HOME/statfeed` (`~/.config/statfeed`).
 */
export function configDir(): string {
  const env = process.env.STATFEED_CONFIG_DIR;
  if (env !== undefined) return exigirAbsoluto('STATFEED_CONFIG_DIR', env);
  // the platform is read at CALL time (like `ehCompleto`), so a test can exercise both branches
  if (process.platform === 'win32') return path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), 'statfeed');
  return path.join(xdgBase('XDG_CONFIG_HOME', ['.config']), 'statfeed');
}

/**
 * External folder for community skins — outside the install folder.
 * Default: `%LOCALAPPDATA%\statfeed\skins` on Windows; elsewhere `$XDG_DATA_HOME/statfeed/skins`
 * (`~/.local/share/statfeed/skins`).
 */
export function skinsDir(): string {
  const env = process.env.STATFEED_SKINS_DIR;
  if (env !== undefined) return exigirAbsoluto('STATFEED_SKINS_DIR', env);
  if (process.platform === 'win32') return path.join(process.env.LOCALAPPDATA ?? path.join(raiz, 'data'), 'statfeed', 'skins');
  return path.join(xdgBase('XDG_DATA_HOME', ['.local', 'share']), 'statfeed', 'skins');
}

/** Preferred portal port. Default: 8123 (the production one). */
export function port(): number {
  return Number(process.env.STATFEED_PORT ?? 8123);
}

/** `true` = don't touch the game's real `DefaultStatsAPI.ini` (release smoke test, perf.mjs). */
export function skipIni(): boolean {
  return process.env.STATFEED_SKIP_INI === '1';
}

/**
 * The port the collector connects to — the game's Stats API. Default 49123 (the game's own default
 * `Port` in `DefaultStatsAPI.ini`); `RL_PORT` overrides it for the simulator and for tests. The same
 * expression lives in `index.ts` and `rl-config.ts`; the doctor reads it from here.
 */
export function rlPort(): number {
  return Number(process.env.RL_PORT ?? 49123);
}
