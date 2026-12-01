// server/src/rl-config.ts
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { readConfig, writeConfig } from './config.js';
import { skipIni } from './env.js';

const DEFAULT_VDF = 'C:\\Program Files (x86)\\Steam\\steamapps\\libraryfolders.vdf';
const DEFAULT_EPIC_MANIFESTS = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests';

export function findSteamLibraries(vdfPath: string = DEFAULT_VDF): string[] {
  if (!fs.existsSync(vdfPath)) return [];
  const text = fs.readFileSync(vdfPath, 'utf8');
  const libs: string[] = [];
  for (const m of text.matchAll(/"path"\s+"([^"]+)"/g)) {
    libs.push(m[1].replace(/\\\\/g, '\\'));
  }
  return libs;
}

/**
 * SteamPath from the user's registry — the only source that finds Steam installed
 * outside the default location (measured here: returns `c:/program files (x86)/steam`,
 * lowercase and with swapped slashes, hence the normalize).
 *
 * reg.exe via System32's absolute path and with fixed arguments: never through a shell,
 * never with an assembled string. Only queried when the default paths fail, and the
 * result is memoized — `ensureIni` runs every 5 min, and a persistent process firing
 * reg.exe in a loop is exactly the kind of behavior to avoid.
 */
export function steamPathFromRegistry(): string | null {
  try {
    const reg = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
    const r = spawnSync(reg, ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8' });
    const m = /SteamPath\s+REG_SZ\s+(.+)/i.exec(r.stdout ?? '');
    return m ? path.normalize(m[1].trim()) : null;
  } catch {
    return null;
  }
}

let registryCache: string | null | undefined;

/** The `libraryfolders.vdf` files that exist on this machine, in order of trust. */
export function steamLibraryVdfs(): string[] {
  const roots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]
    .filter((p): p is string => Boolean(p))
    .map((p) => path.join(p, 'Steam'));
  if (!roots.some((r) => fs.existsSync(r))) {
    if (registryCache === undefined) registryCache = steamPathFromRegistry();
    if (registryCache) roots.push(registryCache);
  }
  // newer client versions keep the vdf in config/; older ones, in steamapps/
  return roots
    .flatMap((r) => [path.join(r, 'steamapps', 'libraryfolders.vdf'), path.join(r, 'config', 'libraryfolders.vdf')])
    .filter((f) => fs.existsSync(f));
}

/** The RL folder inside the Steam libraries. */
export function findRocketLeagueSteam(vdfPath?: string): string | null {
  const vdfs = vdfPath ? [vdfPath] : steamLibraryVdfs();
  for (const vdf of vdfs) {
    for (const lib of findSteamLibraries(vdf)) {
      const dir = path.join(lib, 'steamapps', 'common', 'rocketleague');
      if (fs.existsSync(dir)) return dir;
    }
  }
  return null;
}

/**
 * The RL folder installed by the Epic Games Store.
 *
 * NOT VERIFIED: there's no Epic Games Launcher on this machine, so the manifest's
 * format hasn't been measured — the first Epic user is what proves it.
 * Deliberate mitigation: instead of matching DisplayName/AppName (which would have to
 * be guessed), accepts the manifest whose InstallLocation ACTUALLY contains the
 * DefaultStatsAPI.ini. That way the only thing that has to be right is one field's
 * name, and a false positive becomes impossible.
 */
export function findRocketLeagueEpic(manifestDir: string = DEFAULT_EPIC_MANIFESTS): string | null {
  if (!fs.existsSync(manifestDir)) return null;
  for (const file of fs.readdirSync(manifestDir)) {
    if (!file.endsWith('.item')) continue;
    try {
      const manifest: unknown = JSON.parse(fs.readFileSync(path.join(manifestDir, file), 'utf8'));
      const dir = (manifest as { InstallLocation?: unknown }).InstallLocation;
      if (typeof dir === 'string' && fs.existsSync(statsApiIniPath(dir))) return dir;
    } catch {
      // an unreadable manifest doesn't derail the scan of the others
    }
  }
  return null;
}

/** How the game folder was found: the user's own `rocketLeagueDir`, or a launcher's records. */
export type GameSource = 'config' | 'steam' | 'epic';

/**
 * Where Rocket League is AND how it was found, in order: the user's manual choice → Steam → Epic.
 * `findRocketLeague` is this function without the "how" — one rule, so the two can never disagree
 * (the doctor and `setup --json` report the source; the server only needs the folder).
 *
 * `epicManifestDir` exists for tests: the Epic manifests live in a fixed Windows folder.
 */
export function locateRocketLeague(epicManifestDir?: string): { dir: string; via: GameSource } | null {
  const manual = readConfig().rocketLeagueDir;
  if (manual && fs.existsSync(statsApiIniPath(manual))) return { dir: manual, via: 'config' };
  const steam = findRocketLeagueSteam();
  if (steam) return { dir: steam, via: 'steam' };
  const epic = findRocketLeagueEpic(epicManifestDir);
  return epic ? { dir: epic, via: 'epic' } : null;
}

/**
 * Where Rocket League is, in order: the user's manual choice → Steam → Epic.
 *
 * The manual choice is the safety net: today the program simply exits when it can't
 * find it (`process.exit(1)`), and accepting a hand-picked folder covers 100% of the
 * remaining cases for almost nothing. The installer is what writes `rocketLeagueDir`.
 *
 * An explicit `vdfPath` preserves the old contract the tests use.
 */
export function findRocketLeague(vdfPath?: string): string | null {
  if (vdfPath) return findRocketLeagueSteam(vdfPath);
  return locateRocketLeague()?.dir ?? null;
}

/**
 * A sample game folder for the hint printed when the game is not found and the person has to point at it by hand
 * (`rocketLeagueDir` in config.json), written the way THIS platform writes its paths: a drive letter on Windows, a path
 * under the Steam library of the home folder anywhere else. `setup` and the doctor both read it from here, so they never
 * show two different examples for the same machine. `platform` is a seam for tests.
 *
 * The Windows form uses backslashes, which a JSON string has to double: the caller that prints it inside a JSON snippet
 * quotes it with `JSON.stringify` (setup), or swaps them for slashes, which Windows accepts too (the doctor).
 */
export function exampleGameDir(platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? 'D:\\Games\\rocketleague' : '/home/you/.local/share/Steam/steamapps/common/rocketleague';
}

export function statsApiIniPath(installDir: string): string {
  return path.join(installDir, 'TAGame', 'Config', 'DefaultStatsAPI.ini');
}

export function readStatsApiIni(iniPath: string): { port: number; packetSendRate: number } | null {
  if (!fs.existsSync(iniPath)) return null;
  const text = fs.readFileSync(iniPath, 'utf8');
  const port = /^\s*Port\s*=\s*(\d+)/m.exec(text);
  const rate = /^\s*PacketSendRate\s*=\s*(\d+)/m.exec(text);
  if (!port || !rate) return null;
  return { port: Number(port[1]), packetSendRate: Number(rate[1]) };
}

/**
 * Is the ini writable? OPENS the file for writing and closes it, without writing a single byte.
 *
 * Opening with `r+` makes Windows evaluate the real permission — an inherited ACL, a
 * denied DACL, and the read-only attribute all fail at `open`, not afterward. That's why
 * `accessSync(W_OK)` doesn't work: measured on this machine, with an ACL denying write
 * access to the user's own account, `accessSync` reports OK and the following write fails with EPERM.
 *
 * Writing a `.tmp` file in the same folder doesn't work either (a suggestion that came up
 * during QA): that proves the FOLDER accepts writes, not the file. Measured side by side —
 * a read-only ini, an ini under a denied ACL, and a nonexistent ini: the `.tmp` passes all
 * three, the `r+` fails all three, same as a real write.
 *
 * What changes from the previous version (which wrote the file's own content back and
 * restored the mtime): there's no longer a moment where the ini is truncated. The window
 * was microseconds, but its bad state — an empty ini — is the worst possible one for
 * this file. As a bonus it drops the dependency on `utimesSync`, which restores the mtime
 * with a fraction-of-a-ms error (measured: −256 µs); now the mtime and ctime end up with
 * an exact delta of 0 ns, because nobody touched them. The mtime matters because the engine
 * stores it in the user's ini's `[IniVersion]` and REGENERATES the player's config when the
 * template becomes newer — the very reset this product exists to fix.
 */
export function isIniWritable(iniPath: string): boolean {
  try {
    fs.closeSync(fs.openSync(iniPath, 'r+'));
    return true;
  } catch {
    return false;
  }
}

/**
 * Is the game open? Proven by CONNECTING to the Stats API's port — no tasklist, no
 * WMI, no PowerShell, no new process (every LOLBin not used is trust
 * credit left over). Connects and closes right away, without reading a byte, so it
 * doesn't become a second client of the plugin (the root cause of the double-collector
 * problem).
 *
 * Known blind spot: with `Port=0` in the ini the Stats API doesn't listen and an open
 * game reads as closed. In that state the product doesn't work anyway.
 */
export function isGameRunning(port = Number(process.env.RL_PORT ?? 49123), timeoutMs = 300): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    const done = (running: boolean) => {
      socket.destroy();
      resolve(running);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

// 30 Hz: cap for the HUD's perceived smoothness (boost/speed bar). The API's cap
// is 120, but the rate only changes the frequency of SNAPSHOTS (UpdateState) — events all
// arrive regardless of rate. 120 costs 4x disk/CPU on the game machine for nothing visible.
export const DESIRED_PACKET_RATE = 30;

/**
 * Writes the `PacketSendRate` to the game's ini.
 *
 * The rate guard is a second line of defense, not the first: the value that arrives here
 * via uninstall comes from `config.json`, and `readConfig` already discards anything that
 * isn't an integer. It exists because this is the most sensitive file the product touches —
 * measured before `readConfig` validated, an `originalPacketSendRate: {}` made UNINSTALL
 * write `PacketSendRate=[object Object]` to the Rocket League ini. The product exists to fix
 * that file; corrupting it on the way out is the worst outcome it can have.
 *
 * Throws instead of writing something wrong, and throws instead of silently ignoring it:
 * arriving here with an invalid rate is a bug in the caller, and a programming bug has to
 * hurt in the test, not turn into a broken ini on a player's machine. Whoever calls this
 * during uninstall handles the error.
 */
export function enableStatsApi(iniPath: string, rate = DESIRED_PACKET_RATE): void {
  if (!Number.isInteger(rate) || rate < 0) {
    throw new TypeError(`invalid PacketSendRate (${JSON.stringify(rate)}) — the ini was not touched`);
  }
  const text = fs.readFileSync(iniPath, 'utf8');
  fs.writeFileSync(iniPath, text.replace(/^(\s*PacketSendRate\s*=\s*)\d+/m, `$1${rate}`));
}

export type EnsureRateResult =
  | { status: 'ok' | 'fixed' | 'deferred' | 'read-only'; rate: number }
  | { status: 'not-found' }
  | { status: 'skipped' };

/**
 * The log line for an `ensureStatsApiRate` result, or `null` when there's nothing to
 * say: `ok` is the normal case (the check runs every 5 min and almost always has
 * no news) and `not-found` was already warned about at boot, during detection.
 *
 * This lives out here, instead of going straight into `index.ts`, because of dedupe. The
 * log only speaks when the state CHANGES — with the game open for hours, repeating the same
 * warning every 5 min floods the log support will read. QA found the hole: the key was just
 * `status`, and `deferred` with rate 10 and `deferred` with rate 20 are DIFFERENT sentences
 * with the same key, so the second one would vanish — the very one that would warn the rate
 * changed again. The right key is the sentence itself, and that's why it needs to be a
 * return value instead of going straight to the `console`: that way any new field added to
 * the message enters the key along with it, with nobody needing to remember.
 */
export function iniStatusMessage(r: EnsureRateResult): { level: 'log' | 'error'; text: string } | null {
  if (r.status === 'fixed') {
    return {
      level: 'log',
      text: `[statfeed] DefaultStatsAPI.ini was reset (RL update?) — PacketSendRate reapplied to ${r.rate}; takes effect on the game's next launch`,
    };
  }
  if (r.status === 'deferred') {
    return {
      level: 'log',
      text: `[statfeed] PacketSendRate is at ${r.rate} and Rocket League is open — close and reopen the game once so I can adjust it`,
    };
  }
  if (r.status === 'read-only') {
    return {
      level: 'error',
      text: `[statfeed] PacketSendRate is at ${r.rate} and DefaultStatsAPI.ini does not accept writes — the HUD has no data until this is resolved`,
    };
  }
  return null;
}

/**
 * RL updates reset the DefaultStatsAPI.ini (seen 2026-07-27: 30→10).
 * Reapplies the rate when it dropped below the desired one; never lowers a higher manual value.
 *
 * Three deliberate refusals to write:
 *  - game OPEN: the game only reads the ini at launch and rewrites it on exit, so writing
 *    mid-session is useless AND is the write pattern that looks most like tampering.
 *    Left for the game's next boot (`deferred`);
 *  - ini READ-ONLY: returns `read-only` for the caller to explain, instead of
 *    throwing an exception every 5 minutes;
 *  - rate already sufficient: writes nothing — this is the normal case, and why the
 *    periodic check reads a lot and writes almost never.
 */
export async function ensureStatsApiRate(desired = DESIRED_PACKET_RATE): Promise<EnsureRateResult> {
  // STATFEED_SKIP_INI=1: an isolated instance (release smoke test, perf.mjs) must not touch
  // the Owner's real game ini.
  if (skipIni()) return { status: 'skipped' };
  const install = findRocketLeague();
  if (!install) return { status: 'not-found' };
  const ini = statsApiIniPath(install);
  const cfg = readStatsApiIni(ini);
  if (!cfg) return { status: 'not-found' };
  if (cfg.packetSendRate >= desired) return { status: 'ok', rate: cfg.packetSendRate };
  if (await isGameRunning(cfg.port)) return { status: 'deferred', rate: cfg.packetSendRate };
  if (!isIniWritable(ini)) return { status: 'read-only', rate: cfg.packetSendRate };
  // saves the factory value ONCE, on the first write: this is what uninstall
  // restores to. After that, what's in the ini is already ours, and overwriting it would erase the original.
  if (readConfig().originalPacketSendRate === undefined) {
    writeConfig({ originalPacketSendRate: cfg.packetSendRate });
  }
  enableStatsApi(ini, desired);
  return { status: 'fixed', rate: desired };
}

/** The user's Startup folder (never the "All Users" one, which would require admin). */
export function startupDir(): string {
  return path.join(process.env.APPDATA ?? '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
}

/**
 * Legacy autostart the product does NOT install anymore.
 *
 * What used to be here was `installStartupShortcut()`: an `rlstats.cmd` in the Startup
 * folder running `cd /d <repo> && start /min cmd /c "npm start"`. In other words, at
 * logon: cmd calling cmd calling a package manager. That's fine to keep on a developer's
 * machine, but it doesn't go on a third party's machine.
 *
 * The autostart shipped is ONE .lnk shortcut in the Startup folder pointing straight at
 * the product's node.exe, and the installer is what creates it: Inno Setup makes .lnk
 * files natively, with no PowerShell, no VBS, and no code of ours.
 *
 * ponytail: a .lnk generator in Node was written for the beta ZIP to work standalone, and
 * it turned out not to close cheaply — a .lnk with no `LinkTargetIDList` is read by the
 * shell (args and directory come back right) but isn't executable: Windows responds
 * "there are no apps associated". Building the IDList requires shell-namespace ItemIDs
 * with an 8.3 name, with no GUI here to really validate it. Until the installer ships, the
 * ZIP gets a line of instructions ("drag Statfeed to the Startup folder") instead of a
 * mechanism that can't be proven to work.
 *
 * This function only REMOVES the legacy file, and exists for the uninstaller to clean up
 * its own mess. Never called at boot: touching someone's Startup folder unasked is
 * exactly what this product doesn't do.
 */
export function removeLegacyStartupShortcut(dir = startupDir()): string | null {
  const legacy = path.join(dir, 'rlstats.cmd');
  if (!fs.existsSync(legacy)) return null;
  fs.rmSync(legacy);
  return legacy;
}

/** A mechanism that starts Statfeed on its own at logon. */
export type Autostart = {
  /** how the machine's owner recognizes this mechanism */
  nome: string;
  caminho: string;
  /** the line THEY run if they want to remove this one — we don't run it */
  remover: string;
};

/**
 * Name of the dev scheduled task — the one not to ship. It's the name from the
 * `rlstats` ERA and stays here after the rename: a machine that predates it still
 * has the task under this name, and a legacy list that forgets the legacy is useless.
 */
export const LEGACY_TASK_NAME = 'RL Stats';

/**
 * Name of the scheduled task with the NEW name. The product doesn't create any (the
 * autostart is the tray, and only the tray) — but whoever registers one by hand needs to
 * show up in the list, otherwise `--startup` says "only the tray starts" for a machine with two collectors.
 */
export const TASK_NAME = 'Statfeed';

/** The folder where Windows keeps scheduled task definitions, one per file. */
function tasksDir(): string {
  return path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'Tasks');
}

/**
 * Which mechanisms start Statfeed at logon on THIS machine. Read-only — never removes
 * anything, nor suggests removing a particular one: which one stays is the machine owner's call.
 *
 * Why this exists: two autostarts are two collectors on the same game, which is the
 * root cause of the 4 matches with doubled `stat_events`. The worst case is restarting
 * after a power outage — a single logon fires all of them at once, and they hit the
 * single-instance guard within the same millisecond window. `listenWithFallback` closes
 * the race on `EADDRINUSE`, but that's the safety net underneath; the one above is not having two.
 *
 * The scheduled task is detected by its definition FILE, not by `schtasks`: the product
 * doesn't open a process to find out anything (every LOLBin not used is trust
 * credit left over). Measured on this machine, without administrator rights:
 * `%SystemRoot%\System32\Tasks\RL Stats` exists and is READABLE by a regular user. If read
 * access is ever denied, `existsSync` returns `false` and the task simply doesn't show up
 * in the list — never an exception at boot.
 */
export function findAutostarts(dir = startupDir(), tasks = tasksDir()): Autostart[] {
  const achados: Autostart[] = [];
  // The list GROWS on the rename, it doesn't swap: the old names stay in the Startup
  // folder of anyone who installed before the rename, and those are exactly what the
  // Owner's machine has. A list that only knows the new names would report "nothing starts
  // on its own" on a machine with two autostarts — the silence this check exists to avoid.
  const naInicializar = [
    ['Statfeed.lnk', "Statfeed's shortcut (installer)"],
    ['Statfeed Tray.lnk', 'the tray supervisor'],
    ['RL Stats Tray.lnk', 'the tray supervisor (old name, pre-rename)'],
    ['rlstats.cmd', 'the legacy autostart (npm start at logon)'],
  ];
  for (const [arquivo, nome] of naInicializar) {
    const caminho = path.join(dir, arquivo);
    if (fs.existsSync(caminho)) achados.push({ nome, caminho, remover: `del "${caminho}"` });
  }
  for (const nomeTarefa of [TASK_NAME, LEGACY_TASK_NAME]) {
    const tarefa = path.join(tasks, nomeTarefa);
    if (fs.existsSync(tarefa)) {
      achados.push({
        nome: `the scheduled task "${nomeTarefa}"`,
        caminho: tarefa,
        remover: `schtasks /Delete /TN "${nomeTarefa}" /F`,
      });
    }
  }
  return achados;
}
