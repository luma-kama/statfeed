// server/src/setup.ts
//
// `npm run setup [-- --enable] [-- --startup] [-- --json] [-- --share]`: finds the game, shows (and with --enable fixes)
// the Stats API setting, and with --startup lists what already starts Statfeed at logon.
//
// The plain output is for people and has not changed since `--json` was added, except for the example path in the "game not
// found" hint, which now follows the platform (a POSIX path on Linux). `--json` is for programs and agents: it prints ONE line,
// the report below, and nothing else; the exit codes are the same as the plain mode's. `--share` (with or without
// `--json`) is for pasting the output into a public issue: the home folder becomes `~`, the OS user name `<user>`
// inside any printed path and this machine's name `<host>` in network paths (the rule is `redact.ts`, the same as
// the doctor's); it changes what is SHOWN, never what is done.
//
//   { ok, found, ini, changed, autostarts, configPath, error }          (every key is always present)
//   found        { installDir, via: 'config' | 'steam' | 'epic' } | null          null: the game was not found
//   ini          { path, exists, readable, port, packetSendRate, desiredPacketSendRate, statsApiEnabled } | null
//                (null when the game was not found; port/packetSendRate are null while the file cannot be read;
//                 they show the value AFTER --enable, if it wrote one)
//   changed      { enabled, from, to, restartGame }   what --enable wrote in THIS run (from/to are PacketSendRate)
//   autostarts   { checked, folder, items: [{ name, path, remove }] }   checked: false outside Windows, where the
//                 only mechanisms this knows about (Startup folder, scheduled tasks) do not exist; --startup is
//                 not needed for it
//   configPath   where `rocketLeagueDir` goes when the game is not found automatically (null when even that
//                 could not be worked out, e.g. a relative STATFEED_CONFIG_DIR)
//   error        why ok is false, in one sentence; null when ok. `--json` always prints a report, even when the
//                 environment itself is refused (the plain mode keeps failing loudly, as it always did)
//
// --enable also saves the rate the game shipped with in config.json (`originalPacketSendRate`, once, before the
// first write): it is what `uninstall` restores. A config that cannot be written stops --enable before the ini is touched.
//
// exit code: 0 ok · 1 game or ini not found/unreadable (or, with --enable, the ini or the config could not be written)
import fs from 'node:fs';
import { configPath, readConfig, writeConfig } from './config.js';
import { entryKind, refusal } from './entry-point.js';
import { localIdentity, redactForSharing, type Identity } from './redact.js';
import {
  DESIRED_PACKET_RATE,
  enableStatsApi,
  exampleGameDir,
  findAutostarts,
  locateRocketLeague,
  readStatsApiIni,
  startupDir,
  statsApiIniPath,
  type Autostart,
  type GameSource,
} from './rl-config.js';

export interface SetupReport {
  ok: boolean;
  found: { installDir: string; via: GameSource } | null;
  ini: {
    path: string;
    exists: boolean;
    readable: boolean;
    port: number | null;
    packetSendRate: number | null;
    desiredPacketSendRate: number;
    statsApiEnabled: boolean;
  } | null;
  changed: { enabled: boolean; from: number | null; to: number | null; restartGame: boolean };
  autostarts: { checked: boolean; folder: string | null; items: Array<{ name: string; path: string; remove: string }> };
  configPath: string | null;
  error: string | null;
}

type Log = (...args: unknown[]) => void;

export interface SetupOptions {
  /** For tests: which platform's autostart mechanisms to look for (default: the real one). */
  platform?: NodeJS.Platform;
  /** For tests: who "the user" is for `--share` (default: this machine's). */
  identity?: Identity;
}

/** A copy of a JSON-shaped value with every string passed through `redact`. */
function redactStrings<T>(value: T, redact: (text: string) => string): T {
  if (typeof value === 'string') return redact(value) as T;
  if (Array.isArray(value)) return value.map((v) => redactStrings(v, redact)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactStrings(v, redact)])) as T;
  }
  return value;
}

const reason = (err: unknown): string => {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : err instanceof Error ? err.message : String(err);
};

/**
 * Does what `setup` does and returns the exit code plus the report. `log` receives the plain-mode lines (the
 * `--json` mode passes a function that drops them). In plain mode an unexpected error (a read-only ini with
 * --enable, an unreadable ini) is thrown exactly as before; in `--json` mode it becomes `ok: false` and `error`.
 */
export function runSetup(
  argv: string[],
  log: Log = console.log,
  options: SetupOptions = {},
): { exitCode: number; report: SetupReport } {
  const json = argv.includes('--json');
  const platform = options.platform ?? process.platform;
  const windows = platform === 'win32';
  const who = argv.includes('--share') ? (options.identity ?? localIdentity()) : null;
  const redact = (text: string): string => (who ? redactForSharing(text, who) : text);
  // the plain lines go through the same rule as the report: what is printed hides what the report hides
  const say: Log = who ? (...args) => log(...args.map((a) => (typeof a === 'string' ? redact(a) : a))) : log;
  const report: SetupReport = {
    ok: false,
    found: null,
    ini: null,
    changed: { enabled: false, from: null, to: null, restartGame: false },
    autostarts: { checked: false, folder: null, items: [] },
    configPath: configPath(),
    error: null,
  };
  // what starts Statfeed at logon: read-only, and only mechanisms that exist on Windows
  const autostarts = (): Autostart[] => (windows || !json ? findAutostarts() : []);
  const done = (exitCode: number): { exitCode: number; report: SetupReport } => {
    if (json) {
      report.autostarts = {
        checked: windows,
        folder: windows ? startupDir() : null,
        items: autostarts().map((a) => ({ name: a.nome, path: a.caminho, remove: a.remover })),
      };
    }
    return { exitCode, report: who ? redactStrings(report, redact) : report };
  };

  const install = locateRocketLeague();
  if (!install) {
    // the manual fallback: "couldn't find it" can't be a dead end for someone who HAS the game
    say('❌ Rocket League not found — not in Steam, not in Epic.');
    say(`   If it's installed, point to the folder in ${configPath()}:`);
    // the example is a path in the style of THIS platform (a POSIX one on Linux): a drive letter there would be copied as it is
    say(`   { "rocketLeagueDir": ${JSON.stringify(exampleGameDir(platform))} }`);
    report.error = `Rocket League not found (not in the rocketLeagueDir setting, Steam or Epic); set "rocketLeagueDir" in ${configPath()}`;
    return done(1);
  }
  say('✅ Rocket League found at:', install.dir);
  report.found = { installDir: install.dir, via: install.via };

  const ini = statsApiIniPath(install.dir);
  const exists = fs.existsSync(ini);
  let cfg: { port: number; packetSendRate: number } | null = null;
  let readError: string | null = null;
  try {
    cfg = readStatsApiIni(ini);
  } catch (err) {
    if (!json) throw err;
    readError = reason(err);
  }
  report.ini = {
    path: ini,
    exists,
    readable: cfg !== null,
    port: cfg?.port ?? null,
    packetSendRate: cfg?.packetSendRate ?? null,
    desiredPacketSendRate: DESIRED_PACKET_RATE,
    statsApiEnabled: cfg !== null && cfg.packetSendRate >= DESIRED_PACKET_RATE,
  };
  if (!cfg) {
    say('❌ DefaultStatsAPI.ini not found/unreadable at:', ini);
    report.error = !exists
      ? `DefaultStatsAPI.ini not found at ${ini}`
      : readError
        ? `cannot read ${ini} (${readError})`
        : `${ini} has no Port and PacketSendRate lines`;
    return done(1);
  }
  say(`ℹ️  Stats API: Port=${cfg.port} PacketSendRate=${cfg.packetSendRate}`);

  if (cfg.packetSendRate < DESIRED_PACKET_RATE) {
    if (argv.includes('--enable')) {
      try {
        // the value the game shipped with is saved ONCE, before the first write: it is what uninstall puts back. Same
        // guard and same order as `ensureStatsApiRate` in the server (save, then write), so a failure leaves the ini as it was.
        if (readConfig().originalPacketSendRate === undefined) writeConfig({ originalPacketSendRate: cfg.packetSendRate });
      } catch (err) {
        if (!json) throw err;
        report.error = `could not save the original PacketSendRate in ${configPath()} (${reason(err)}); the ini was not touched`;
        return done(1);
      }
      try {
        enableStatsApi(ini);
      } catch (err) {
        if (!json) throw err;
        report.error = `could not write ${ini} (${reason(err)})`;
        return done(1);
      }
      say(`✅ Enabled (PacketSendRate=${DESIRED_PACKET_RATE}). RESTART Rocket League for it to take effect.`);
      report.changed = { enabled: true, from: cfg.packetSendRate, to: DESIRED_PACKET_RATE, restartGame: true };
      report.ini.packetSendRate = DESIRED_PACKET_RATE;
      report.ini.statsApiEnabled = true;
    } else {
      say(
        `⚠️  PacketSendRate=${cfg.packetSendRate} (the broadcast HUD needs ${DESIRED_PACKET_RATE}). ` +
          'Run `npm run setup -- --enable` to fix it.',
      );
    }
  } else {
    say(`✅ API already enabled (rate ≥ ${DESIRED_PACKET_RATE}).`);
  }

  if (argv.includes('--startup')) {
    // the product no longer installs the `rlstats.cmd` that ran `npm start`
    // at logon (cmd calling cmd calling npm).
    say('ℹ️  Autostart now comes with the installer: a .lnk shortcut in');
    say(`   ${startupDir()}`);
    say('   Until the installer ships, drag Statfeed.cmd from the portable folder there.');

    // and shows what ALREADY starts on its own on this machine: whoever runs `--startup` is
    // touching exactly this, so it's the right moment to say there's more than one.
    const found = autostarts();
    if (found.length === 0) {
      say('ℹ️  Today nothing starts Statfeed on its own at logon on this machine.');
    } else {
      say(`\nℹ️  Today ${found.length} thing(s) start Statfeed at logon on this machine:`);
      for (const a of found) say(`   · ${a.nome}\n     ${a.caminho}\n     to remove: ${a.remover}`);
      if (found.length > 1) {
        say('\n⚠️  Keep only ONE. Two running at the same time are two collectors on the same game,');
        say("   and the match gets duplicated in the database.");
        say('   Which one stays is your call — this command removes nothing.');
      }
    }
  }

  report.ok = true;
  return done(0);
}

export function main(argv: string[]): number {
  if (!argv.includes('--json')) return runSetup(argv, console.log).exitCode;
  const redact = argv.includes('--share') ? (text: string) => redactForSharing(text) : (text: string) => text;
  let outcome: { exitCode: number; report: SetupReport };
  try {
    outcome = runSetup(argv, () => {});
  } catch (err) {
    // `--json` promises a report even when the environment is refused before the game is looked at (a relative
    // STATFEED_CONFIG_DIR, say): whoever reads it must never get a stack trace in its place
    outcome = {
      exitCode: 1,
      report: {
        ok: false,
        found: null,
        ini: null,
        changed: { enabled: false, from: null, to: null, restartGame: false },
        autostarts: { checked: false, folder: null, items: [] },
        configPath: null,
        error: redact(err instanceof Error ? err.message : String(err)),
      },
    };
  }
  process.stdout.write(`${JSON.stringify(outcome.report)}\n`);
  return outcome.exitCode;
}

const started = entryKind(import.meta.url);
if (started === 'yes') {
  // `exitCode`, not `exit()`: the JSON line has to be flushed when stdout is a pipe
  process.exitCode = main(process.argv.slice(2));
} else if (started === 'unclear') {
  // never a quiet exit 0 having done nothing: an agent would read it as "setup went fine"
  console.error(refusal('setup', import.meta.url));
  process.exitCode = 2;
}
