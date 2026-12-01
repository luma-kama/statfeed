// server/test/setup-json.test.ts - `setup --json`: the report a program or an agent reads (what was found, the
// state of the ini, what changed, what starts at logon), and the promise that the plain output people read
// did not change.
//
// Every case runs against a sandbox: a fake game folder (config route or Steam route), its own config folder,
// no launcher of the machine running the test. `--enable` rewrites the fake ini, never a real one.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Identity } from '../src/redact.js';
import { readStatsApiIni, startupDir } from '../src/rl-config.js';
import { runSetup, type SetupOptions, type SetupReport } from '../src/setup.js';
import { cleanup } from '../src/uninstall.js';
import { canChmod, cleanups, registerSandboxCleanup, sandbox } from './sandbox.js';

registerSandboxCleanup();

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(here, '..');

/** The ini the game ships with, with the rate that decides whether the Stats API is on. */
const ini = (rate: number, port = 49123): string => `[TAGame.MatchStatsExporter_TA]\nPort=${port}\nWebPort=49124\nPacketSendRate=${rate}\n`;

/** Plain mode: the lines `setup` prints, as `console.log` would join them. */
function plain(argv: string[] = [], options: SetupOptions = {}): { exitCode: number; lines: string[] } {
  const lines: string[] = [];
  const { exitCode } = runSetup(argv, (...args: unknown[]) => lines.push(args.join(' ')), options);
  return { exitCode, lines };
}

/** `--json` mode through the function: the plain lines are dropped, as in the program. */
function json(argv: string[] = [], options: SetupOptions = {}): { exitCode: number; report: SetupReport } {
  return runSetup(['--json', ...argv], () => {}, options);
}

const read = (file: string): string => fs.readFileSync(file, 'utf8');

// -- the report ------------------------------------------------------------------------------------------

describe('setup --json: the report', () => {
  it('has exactly the documented keys, in every situation', async () => {
    const sb = await sandbox();
    const keys = ['autostarts', 'changed', 'configPath', 'error', 'found', 'ini', 'ok'];
    expect(Object.keys(json().report).sort()).toEqual(keys); // game not found
    sb.installGame(ini(10));
    expect(Object.keys(json().report).sort()).toEqual(keys); // found
    fs.writeFileSync(sb.iniPath, 'garbage');
    expect(Object.keys(json().report).sort()).toEqual(keys); // unreadable ini
  });

  it('found, rate too low, nothing asked: reports the state and touches nothing', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    const { exitCode, report } = json();
    expect(exitCode).toBe(0);
    expect(report).toEqual({
      ok: true,
      found: { installDir: sb.game, via: 'config' },
      ini: { path: sb.iniPath, exists: true, readable: true, port: 49123, packetSendRate: 10, desiredPacketSendRate: 30, statsApiEnabled: false },
      changed: { enabled: false, from: null, to: null, restartGame: false },
      autostarts: expect.objectContaining({ items: [] }),
      configPath: path.join(sb.config, 'config.json'),
      error: null,
    });
    expect(read(sb.iniPath)).toBe(ini(10));
  });

  it('--enable writes PacketSendRate=30 (and only that line), and says so', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    const { exitCode, report } = json(['--enable']);
    expect(exitCode).toBe(0);
    expect(read(sb.iniPath)).toBe(ini(30));
    expect(report.changed).toEqual({ enabled: true, from: 10, to: 30, restartGame: true });
    expect(report.ini).toMatchObject({ readable: true, packetSendRate: 30, statsApiEnabled: true });
    expect(report.ok).toBe(true);
  });

  it('--enable on an ini that is already fast enough changes nothing and says so', async () => {
    const sb = await sandbox();
    sb.installGame(ini(60));
    const { exitCode, report } = json(['--enable']);
    expect(exitCode).toBe(0);
    expect(read(sb.iniPath)).toBe(ini(60));
    expect(report.changed).toEqual({ enabled: false, from: null, to: null, restartGame: false });
    expect(report.ini).toMatchObject({ packetSendRate: 60, statsApiEnabled: true });
  });

  it('the game found through Steam says so', async () => {
    const sb = await sandbox();
    const game = sb.steamGame({ ini: ini(0) });
    const { report } = json();
    expect(report.found).toEqual({ installDir: game, via: 'steam' });
    expect(report.ini).toMatchObject({ exists: true, readable: true, packetSendRate: 0, statsApiEnabled: false });
  });

  it('game not found: ok false, exit 1, and where to put rocketLeagueDir', async () => {
    const sb = await sandbox();
    const { exitCode, report } = json();
    expect(exitCode).toBe(1);
    expect(report.ok).toBe(false);
    expect(report.found).toBeNull();
    expect(report.ini).toBeNull();
    expect(report.configPath).toBe(path.join(sb.config, 'config.json'));
    expect(report.error).toContain('Rocket League not found');
    expect(report.error).toContain(report.configPath);
  });

  it('a game folder without the ini: exists false, exit 1', async () => {
    const sb = await sandbox();
    const game = sb.steamGame({ ini: null });
    const { exitCode, report } = json();
    expect(exitCode).toBe(1);
    expect(report.found).toEqual({ installDir: game, via: 'steam' });
    expect(report.ini).toEqual({
      path: path.join(game, 'TAGame', 'Config', 'DefaultStatsAPI.ini'),
      exists: false,
      readable: false,
      port: null,
      packetSendRate: null,
      desiredPacketSendRate: 30,
      statsApiEnabled: false,
    });
    expect(report.error).toContain('DefaultStatsAPI.ini not found at');
  });

  it('an ini with no Port/PacketSendRate lines: exists, not readable, exit 1', async () => {
    const sb = await sandbox();
    sb.installGame('this is not an ini\n');
    const { exitCode, report } = json(['--enable']);
    expect(exitCode).toBe(1);
    expect(report.ini).toMatchObject({ exists: true, readable: false, port: null, packetSendRate: null, statsApiEnabled: false });
    expect(report.error).toContain('has no Port and PacketSendRate lines');
    expect(report.changed.enabled).toBe(false);
    expect(read(sb.iniPath)).toBe('this is not an ini\n');
  });

  it.runIf(canChmod)('an ini nobody can read: not a crash, a report with the reason', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    fs.chmodSync(sb.iniPath, 0o000);
    const { exitCode, report } = json();
    expect(exitCode).toBe(1);
    expect(report.ini).toMatchObject({ exists: true, readable: false, port: null, packetSendRate: null });
    expect(report.error).toContain('cannot read');
    expect(report.error).toContain('EACCES');
  });

  it.runIf(canChmod)('--enable on a read-only ini: ok false, nothing changed, the reason is reported', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    fs.chmodSync(sb.iniPath, 0o444);
    const { exitCode, report } = json(['--enable']);
    expect(exitCode).toBe(1);
    expect(report.ok).toBe(false);
    expect(report.changed).toEqual({ enabled: false, from: null, to: null, restartGame: false });
    expect(report.ini).toMatchObject({ packetSendRate: 10, statsApiEnabled: false });
    expect(report.error).toContain('could not write');
    expect(report.error).toContain('EACCES');
    fs.chmodSync(sb.iniPath, 0o644);
    expect(read(sb.iniPath)).toBe(ini(10));
  });
});

describe('setup --json: what starts Statfeed at logon', () => {
  it.runIf(process.platform !== 'win32')('outside Windows nothing is checked: the Startup folder and scheduled tasks do not exist there', async () => {
    await sandbox();
    const { report } = json(['--startup']);
    expect(report.autostarts).toEqual({ checked: false, folder: null, items: [] });
    // the mechanisms are Windows' own: even a file with a Startup-folder name is not a Statfeed autostart here
    expect(json([], { platform: 'linux' }).report.autostarts.checked).toBe(false);
  });

  it('on Windows (simulated) the list is the real one, with the line that removes each', async () => {
    const sb = await sandbox();
    sb.installGame(ini(30));
    const startup = startupDir();
    fs.mkdirSync(startup, { recursive: true });
    fs.writeFileSync(path.join(startup, 'Statfeed.lnk'), '');
    fs.writeFileSync(path.join(startup, 'rlstats.cmd'), '');
    const { report } = json([], { platform: 'win32' });
    expect(report.autostarts.checked).toBe(true);
    expect(report.autostarts.folder).toBe(startup);
    expect(report.autostarts.items).toEqual([
      { name: "Statfeed's shortcut (installer)", path: path.join(startup, 'Statfeed.lnk'), remove: `del "${path.join(startup, 'Statfeed.lnk')}"` },
      { name: 'the legacy autostart (npm start at logon)', path: path.join(startup, 'rlstats.cmd'), remove: `del "${path.join(startup, 'rlstats.cmd')}"` },
    ]);
    // and the same machine, asked as Linux, lists nothing
    expect(json([], { platform: 'linux' }).report.autostarts).toEqual({ checked: false, folder: null, items: [] });
  });
});

// -- the plain output did not change -----------------------------------------------------------------------------
// The expected lines are the ones the program printed before `--json` existed (and still prints).

describe('setup in plain mode: the output people read is unchanged', () => {
  it('rate too low, nothing asked: the warning with the command that fixes it', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    expect(plain()).toEqual({
      exitCode: 0,
      lines: [
        `✅ Rocket League found at: ${sb.game}`,
        'ℹ️  Stats API: Port=49123 PacketSendRate=10',
        '⚠️  PacketSendRate=10 (the broadcast HUD needs 30). Run `npm run setup -- --enable` to fix it.',
      ],
    });
    expect(read(sb.iniPath)).toBe(ini(10));
  });

  it('--enable: the ini is fixed and the game has to be restarted', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    expect(plain(['--enable'])).toEqual({
      exitCode: 0,
      lines: [
        `✅ Rocket League found at: ${sb.game}`,
        'ℹ️  Stats API: Port=49123 PacketSendRate=10',
        '✅ Enabled (PacketSendRate=30). RESTART Rocket League for it to take effect.',
      ],
    });
    expect(read(sb.iniPath)).toBe(ini(30));
  });

  it('already enabled', async () => {
    const sb = await sandbox();
    sb.installGame(ini(60));
    expect(plain(['--enable']).lines.at(-1)).toBe('✅ API already enabled (rate ≥ 30).');
    expect(read(sb.iniPath)).toBe(ini(60));
  });

  it('game not found: the three lines and exit 1, with an example path written the way the platform writes its paths', async () => {
    const sb = await sandbox();
    const lines = (example: string): string[] => [
      '❌ Rocket League not found — not in Steam, not in Epic.',
      `   If it's installed, point to the folder in ${path.join(sb.config, 'config.json')}:`,
      `   { "rocketLeagueDir": ${example} }`,
    ];
    // Windows: the line setup has always printed, byte for byte (the backslashes are doubled because it is a JSON string)
    expect(plain([], { platform: 'win32' })).toEqual({ exitCode: 1, lines: lines('"D:\\\\Games\\\\rocketleague"') });
    // anywhere else the example is a POSIX path, not a drive letter
    const posix = lines('"/home/you/.local/share/Steam/steamapps/common/rocketleague"');
    expect(plain([], { platform: 'linux' })).toEqual({ exitCode: 1, lines: posix });
    expect(plain([], { platform: 'darwin' })).toEqual({ exitCode: 1, lines: posix });
  });

  it('game not found, no platform given: the example is the one for the platform the test runs on', async () => {
    await sandbox();
    const shown = plain().lines[2];
    if (process.platform === 'win32') expect(shown).toContain('D:\\\\Games');
    else expect(shown).not.toMatch(/[A-Za-z]:\\\\/);
  });

  it('no ini (or one with no settings): the same two lines and exit 1', async () => {
    const sb = await sandbox();
    const game = sb.steamGame({ ini: null });
    const iniFile = path.join(game, 'TAGame', 'Config', 'DefaultStatsAPI.ini');
    const expected = { exitCode: 1, lines: [`✅ Rocket League found at: ${game}`, `❌ DefaultStatsAPI.ini not found/unreadable at: ${iniFile}`] };
    expect(plain()).toEqual(expected);
    fs.mkdirSync(path.dirname(iniFile), { recursive: true });
    fs.writeFileSync(iniFile, 'garbage\n');
    expect(plain()).toEqual(expected);
  });

  it('--startup with nothing starting Statfeed', async () => {
    const sb = await sandbox();
    sb.installGame(ini(30));
    // the first three lines are the found/Stats API/already-enabled ones; what --startup adds comes after
    expect(plain(['--startup']).lines.slice(3)).toEqual([
      'ℹ️  Autostart now comes with the installer: a .lnk shortcut in',
      `   ${startupDir()}`,
      '   Until the installer ships, drag Statfeed.cmd from the portable folder there.',
      'ℹ️  Today nothing starts Statfeed on its own at logon on this machine.',
    ]);
  });

  it('--startup with two mechanisms: both listed, and the warning to keep only one', async () => {
    const sb = await sandbox();
    sb.installGame(ini(30));
    const startup = startupDir();
    fs.mkdirSync(startup, { recursive: true });
    fs.writeFileSync(path.join(startup, 'Statfeed.lnk'), '');
    fs.writeFileSync(path.join(startup, 'rlstats.cmd'), '');
    const shortcut = path.join(startup, 'Statfeed.lnk');
    const legacy = path.join(startup, 'rlstats.cmd');
    expect(plain(['--startup']).lines.slice(6)).toEqual([
      '\nℹ️  Today 2 thing(s) start Statfeed at logon on this machine:',
      `   · Statfeed's shortcut (installer)\n     ${shortcut}\n     to remove: del "${shortcut}"`,
      `   · the legacy autostart (npm start at logon)\n     ${legacy}\n     to remove: del "${legacy}"`,
      '\n⚠️  Keep only ONE. Two running at the same time are two collectors on the same game,',
      '   and the match gets duplicated in the database.',
      '   Which one stays is your call — this command removes nothing.',
    ]);
  });

  it('an unreadable ini or a read-only one still throws in plain mode, as it always did', async () => {
    if (!canChmod) return;
    const sb = await sandbox();
    sb.installGame(ini(10));
    fs.chmodSync(sb.iniPath, 0o444);
    expect(() => plain(['--enable'])).toThrow(/EACCES/);
    fs.chmodSync(sb.iniPath, 0o000);
    expect(() => plain()).toThrow(/EACCES/);
  });
});

// -- the program itself ---------------------------------------------------------------------------------------

/** Runs `tsx src/setup.ts` with the sandbox environment. */
function runCli(args: string[]): { code: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, ['--import', 'tsx', path.join(SERVER, 'src', 'setup.ts'), ...args], {
    cwd: SERVER,
    env: process.env,
    encoding: 'utf8',
    timeout: 120_000, // a synchronous wait: without its own limit a stuck child freezes the worker (sync-spawn-timeouts.test.ts)
    killSignal: 'SIGKILL',
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe('setup as a program', () => {
  it('--json: exactly one line on stdout, nothing on stderr, the exit code of the plain mode', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    const ok = runCli(['--json']);
    expect(ok.code).toBe(0);
    expect(ok.stderr).toBe('');
    expect(ok.stdout.endsWith('\n') && !ok.stdout.trimEnd().includes('\n')).toBe(true);
    expect((JSON.parse(ok.stdout) as SetupReport).found?.installDir).toBe(sb.game);

    fs.rmSync(path.join(sb.config, 'config.json'));
    const notFound = runCli(['--json']);
    expect(notFound.code).toBe(1);
    expect(notFound.stderr).toBe('');
    expect((JSON.parse(notFound.stdout) as SetupReport).ok).toBe(false);
  }, 30_000);

  it('--json with an environment the program refuses (a relative STATFEED_CONFIG_DIR): still one JSON line, ok false, exit 1', async () => {
    await sandbox();
    process.env.STATFEED_CONFIG_DIR = 'relative/config';
    const run = runCli(['--json']);
    expect(run.code).toBe(1);
    expect(run.stdout.endsWith('\n') && !run.stdout.trimEnd().includes('\n')).toBe(true);
    const report = JSON.parse(run.stdout) as SetupReport;
    expect(report).toMatchObject({ ok: false, found: null, ini: null, configPath: null });
    expect(report.error).toContain('has to be an absolute path');
    expect(Object.keys(report).sort()).toEqual(['autostarts', 'changed', 'configPath', 'error', 'found', 'ini', 'ok']);
    // the plain mode keeps failing loudly, with nothing on stdout, as it always did
    const loud = runCli([]);
    expect(loud.code).toBe(1);
    expect(loud.stdout).toBe('');
    expect(loud.stderr).toContain('has to be an absolute path');
  }, 30_000);

  it('--json --enable rewrites the ini and reports it (flags in either order, extra flags ignored)', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    const run = runCli(['--enable', '--whatever', '--json']);
    expect(run.code).toBe(0);
    expect((JSON.parse(run.stdout) as SetupReport).changed).toEqual({ enabled: true, from: 10, to: 30, restartGame: true });
    expect(read(sb.iniPath)).toBe(ini(30));
  }, 30_000);

  it('without --json: the plain lines, and the exit code follows the result', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    const run = runCli([]);
    expect(run.code).toBe(0);
    expect(run.stdout).toBe(
      `✅ Rocket League found at: ${sb.game}\nℹ️  Stats API: Port=49123 PacketSendRate=10\n` +
        '⚠️  PacketSendRate=10 (the broadcast HUD needs 30). Run `npm run setup -- --enable` to fix it.\n',
    );
    fs.rmSync(path.join(sb.config, 'config.json'));
    expect(runCli([]).code).toBe(1);
  }, 30_000);
});

// -- --share: nothing personal in what gets pasted into a public issue ----------------------------------------

describe('setup --share', () => {
  const canKnowTheUser = ((): boolean => {
    try {
      return os.userInfo().username.length > 0;
    } catch {
      return false;
    }
  })();
  /** "The user" of a test machine: the sandbox root is the home folder. */
  const homeIs = (root: string): Identity => ({ homes: [root], users: [], caseInsensitive: false });
  /** The plain-mode lines of a run with options, as console.log would join them. */
  function lines(argv: string[], options: SetupOptions): string[] {
    const out: string[] = [];
    runSetup(argv, (...args: unknown[]) => out.push(args.join(' ')), options);
    return out;
  }

  it('the report: the home folder becomes ~ in every path, and nothing else changes', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    const identity = homeIs(sb.root);
    const real = json().report;
    const shared = json(['--share'], { identity }).report;
    expect(shared.found).toEqual({ installDir: '~/game', via: 'config' });
    expect(shared.ini?.path).toBe('~/game/TAGame/Config/DefaultStatsAPI.ini');
    expect(shared.configPath).toBe('~/config/config.json');
    // the same report, character for character, with only the home folder swapped
    expect(shared).toEqual(JSON.parse(JSON.stringify(real).split(sb.root).join('~')));
    expect(JSON.stringify(shared)).not.toContain(sb.root);
    // and without the flag the paths are the real ones: a local agent needs them
    expect(JSON.stringify(real)).toContain(sb.root);
  });

  it('every string of the report is covered: the error, the Startup folder and the command that removes an autostart', async () => {
    const sb = await sandbox();
    const identity = homeIs(sb.root);
    // game not found: the error names the config path
    const notFound = json(['--share'], { identity }).report;
    expect(notFound.error).toContain('~/config/config.json');
    expect(JSON.stringify(notFound)).not.toContain(sb.root);
    // an ini that cannot be parsed: the error names the ini
    sb.installGame('garbage\n');
    const broken = json(['--share'], { identity }).report;
    expect(broken.error).toContain('~/game/TAGame/Config/DefaultStatsAPI.ini');
    expect(JSON.stringify(broken)).not.toContain(sb.root);
    // Windows (simulated): the Startup folder and the `del "..."` line
    sb.installGame(ini(30));
    const startup = startupDir();
    fs.mkdirSync(startup, { recursive: true });
    fs.writeFileSync(path.join(startup, 'Statfeed.lnk'), '');
    const windows = json(['--share'], { identity, platform: 'win32' }).report;
    expect(windows.autostarts.folder).toBe('~/appdata/Microsoft/Windows/Start Menu/Programs/Startup');
    expect(windows.autostarts.items[0].path).toBe('~/appdata/Microsoft/Windows/Start Menu/Programs/Startup/Statfeed.lnk');
    expect(windows.autostarts.items[0].remove).toBe('del "~/appdata/Microsoft/Windows/Start Menu/Programs/Startup/Statfeed.lnk"');
    expect(JSON.stringify(windows)).not.toContain(sb.root);
  });

  it('plain mode: the printed lines hide the home folder with the flag, and show it without', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    const identity = homeIs(sb.root);
    expect(lines(['--share'], { identity })).toEqual([
      '✅ Rocket League found at: ~/game',
      'ℹ️  Stats API: Port=49123 PacketSendRate=10',
      '⚠️  PacketSendRate=10 (the broadcast HUD needs 30). Run `npm run setup -- --enable` to fix it.',
    ]);
    expect(lines([], { identity })[0]).toBe(`✅ Rocket League found at: ${sb.game}`);
    // the not-found message too, which prints the config path
    fs.rmSync(path.join(sb.config, 'config.json'));
    expect(lines(['--share'], { identity })[1]).toBe("   If it's installed, point to the folder in ~/config/config.json:");
  });

  it('the OS user name outside the home becomes <user> (a game folder on a mount named after the user)', async () => {
    if (!canKnowTheUser) return;
    const sb = await sandbox();
    const user = os.userInfo().username;
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-setup-mount-'));
    cleanups.push(() => fs.rmSync(elsewhere, { recursive: true, force: true }));
    const game = path.join(elsewhere, user, 'game');
    const iniFile = path.join(game, 'TAGame', 'Config', 'DefaultStatsAPI.ini');
    fs.mkdirSync(path.dirname(iniFile), { recursive: true });
    fs.writeFileSync(iniFile, ini(30));
    sb.writeConfig({ rocketLeagueDir: game });
    process.env.HOME = sb.root; // the home is somewhere else entirely
    const real = json().report;
    const shared = json(['--share']).report; // the real identity of this machine
    expect(real.found?.installDir).toContain(`${path.sep}${user}${path.sep}game`);
    expect(shared.found?.installDir).toContain(`${path.sep}<user>${path.sep}game`);
    expect(shared.found?.installDir).not.toContain(`${path.sep}${user}${path.sep}`);
  });

  it('a game folder named after the user (`<user>-games`) is hidden too', async () => {
    const sb = await sandbox();
    const game = path.join(sb.root, 'jdoe-games', 'game');
    const iniFile = path.join(game, 'TAGame', 'Config', 'DefaultStatsAPI.ini');
    fs.mkdirSync(path.dirname(iniFile), { recursive: true });
    fs.writeFileSync(iniFile, ini(30));
    sb.writeConfig({ rocketLeagueDir: game });
    const identity: Identity = { homes: [sb.root], users: ['jdoe'], caseInsensitive: false };
    const shared = json(['--share'], { identity }).report;
    expect(shared.found?.installDir).toBe('~/<user>-games/game');
    expect(shared.ini?.path).toBe('~/<user>-games/game/TAGame/Config/DefaultStatsAPI.ini');
    expect(JSON.stringify(shared)).not.toContain('jdoe');
  });

  it('the flag changes what is SHOWN, never what is DONE: --enable still writes the ini, same verdict, same exit code', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    const identity = homeIs(sb.root);
    const shared = json(['--share', '--enable'], { identity });
    expect(shared.exitCode).toBe(0);
    expect(read(sb.iniPath)).toBe(ini(30));
    expect(shared.report.ok).toBe(true);
    expect(shared.report.changed).toEqual({ enabled: true, from: 10, to: 30, restartGame: true });
    expect(Object.keys(shared.report).sort()).toEqual(['autostarts', 'changed', 'configPath', 'error', 'found', 'ini', 'ok']);
  });

  it('the program: --share --json in either order is one line without the home folder; --share alone prints the plain lines hidden', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    process.env.HOME = sb.root;
    const real = runCli(['--json']);
    for (const args of [['--share', '--json'], ['--json', '--share']]) {
      const run = runCli(args);
      expect(run.code).toBe(real.code);
      expect(run.stderr).toBe('');
      expect(run.stdout.endsWith('\n') && !run.stdout.trimEnd().includes('\n')).toBe(true);
      expect(run.stdout).not.toContain(sb.root);
      expect((JSON.parse(run.stdout) as SetupReport).found?.installDir).toBe('~/game');
    }
    expect(real.stdout).toContain(sb.root);
    const humanReal = runCli([]);
    const human = runCli(['--share']);
    expect(human.code).toBe(humanReal.code);
    expect(human.stdout).not.toContain(sb.root);
    expect(human.stdout.split('\n')[0]).toBe('✅ Rocket League found at: ~/game');
    expect(humanReal.stdout.split('\n')[0]).toBe(`✅ Rocket League found at: ${sb.game}`);
  }, 30_000);

  it('a refused environment with --share: still one JSON line, and the refusal text hides the user name', async () => {
    if (!canKnowTheUser) return;
    await sandbox();
    const user = os.userInfo().username;
    process.env.STATFEED_CONFIG_DIR = `relative/${user}/config`; // relative: the program refuses it, and says what it got
    const run = runCli(['--json', '--share']);
    expect(run.code).toBe(1);
    expect(run.stdout.endsWith('\n') && !run.stdout.trimEnd().includes('\n')).toBe(true);
    const report = JSON.parse(run.stdout) as SetupReport;
    expect(report.ok).toBe(false);
    expect(report.error).toContain('has to be an absolute path');
    expect(report.error).toContain('relative/<user>/config');
    expect(report.error).not.toContain(`relative/${user}/config`);
  }, 30_000);
});

// -- --enable remembers what the game shipped with: that is what uninstall puts back ------------------------------------

describe('setup --enable saves the original PacketSendRate (what uninstall restores)', () => {
  const savedConfig = (sb: { config: string }): Record<string, unknown> =>
    JSON.parse(read(path.join(sb.config, 'config.json'))) as Record<string, unknown>;

  it('the first --enable saves the rate the game shipped with, and keeps the settings already in config.json', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    expect(plain(['--enable']).exitCode).toBe(0);
    expect(read(sb.iniPath)).toBe(ini(30));
    expect(savedConfig(sb)).toEqual({ rocketLeagueDir: sb.game, originalPacketSendRate: 10 });
  });

  it('a value already saved is never overwritten (same guard as the server: the game reset the ini to 0 later)', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    plain(['--enable']);
    fs.writeFileSync(sb.iniPath, ini(0)); // a game update resets the ini
    plain(['--enable']);
    expect(read(sb.iniPath)).toBe(ini(30));
    expect(savedConfig(sb).originalPacketSendRate).toBe(10); // the factory value, not the 0 of the reset
  });

  it('a value the server saved first wins over ours', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    sb.writeConfig({ rocketLeagueDir: sb.game, originalPacketSendRate: 7 });
    plain(['--enable']);
    expect(savedConfig(sb).originalPacketSendRate).toBe(7);
  });

  it('nothing is saved when nothing is written: no --enable, or a rate that is already high enough', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    const before = read(path.join(sb.config, 'config.json'));
    plain([]);
    json([]);
    expect(read(path.join(sb.config, 'config.json'))).toBe(before);
    fs.writeFileSync(sb.iniPath, ini(60));
    plain(['--enable']);
    expect(read(path.join(sb.config, 'config.json'))).toBe(before);
  });

  it('--json saves it too, and `changed.from` is the value that was saved', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    const { report } = json(['--enable']);
    expect(report.changed).toEqual({ enabled: true, from: 10, to: 30, restartGame: true });
    expect(savedConfig(sb).originalPacketSendRate).toBe(report.changed.from);
  });

  it.runIf(canChmod)('it is saved BEFORE the ini is written: a config folder that cannot be written leaves the ini untouched', async () => {
    const sb = await sandbox();
    sb.installGame(ini(10));
    fs.chmodSync(sb.config, 0o555);
    const { exitCode, report } = json(['--enable']);
    expect(exitCode).toBe(1);
    expect(report.ok).toBe(false);
    expect(report.changed).toEqual({ enabled: false, from: null, to: null, restartGame: false });
    expect(report.error).toContain('original');
    expect(report.error).toContain('EACCES');
    expect(report.error).toContain('the ini was not touched'); // what the message claims...
    expect(read(sb.iniPath)).toBe(ini(10)); // ...and what is true
    // plain mode fails loudly, as it does for every other write that cannot happen
    expect(() => plain(['--enable'])).toThrow(/EACCES/);
    expect(read(sb.iniPath)).toBe(ini(10));
  });

  it('the round trip: after `setup --enable`, the uninstall cleanup puts the original rate back', async () => {
    const sb = await sandbox();
    // the game's Stats API port must be one nobody listens on: cleanup looks for an open game before it writes
    sb.installGame(ini(10, sb.rlPort));
    plain(['--enable']);
    expect(readStatsApiIni(sb.iniPath)?.packetSendRate).toBe(30);
    expect(await cleanup()).toContain('PacketSendRate restored to 10');
    expect(readStatsApiIni(sb.iniPath)?.packetSendRate).toBe(10);
  });
});
