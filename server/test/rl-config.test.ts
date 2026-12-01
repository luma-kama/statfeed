// server/test/rl-config.test.ts
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { writeConfig } from '../src/config.js';
import {
  ensureStatsApiRate,
  enableStatsApi,
  exampleGameDir,
  findAutostarts,
  findRocketLeague,
  findRocketLeagueEpic,
  findSteamLibraries,
  iniStatusMessage,
  isGameRunning,
  isIniWritable,
  readStatsApiIni,
  removeLegacyStartupShortcut,
  type EnsureRateResult,
} from '../src/rl-config.js';

// `Games\` in the middle is on purpose: a bare `[a-z]:\SteamLibrary` fails the export (`scripts/publicar.mjs`)
const VDF = `"libraryfolders"
{
  "0" { "path" "C:\\\\Program Files (x86)\\\\Steam" }
  "1" { "path" "D:\\\\Games\\\\SteamLibrary" }
}`;

const INI_OFF = `[TAGame.MatchStatsExporter_TA]

; Port the client will listen for connections on
Port=49123

; How many times per second...
PacketSendRate=0`;

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rlcfg-'));
}

/** A fake RL install: only what detection looks at (the ini in the right place). */
function fakeInstall(rate: number, port = 49123): string {
  const dir = path.join(tmpDir(), 'rocketleague');
  const cfg = path.join(dir, 'TAGame', 'Config');
  fs.mkdirSync(cfg, { recursive: true });
  fs.writeFileSync(
    path.join(cfg, 'DefaultStatsAPI.ini'),
    `[TAGame.MatchStatsExporter_TA]\nPort=${port}\nWebPort=49124\nPacketSendRate=${rate}\n`,
  );
  return dir;
}

/** Points the product's config at a disposable folder and picks the RL install by hand. */
function useConfig(rocketLeagueDir?: string): void {
  process.env.STATFEED_CONFIG_DIR = tmpDir();
  if (rocketLeagueDir) writeConfig({ rocketLeagueDir });
}

/** A TCP listener that pretends to be the open game's Stats API. */
async function listenOn(): Promise<{ port: number; close: () => void }> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  return { port, close: () => server.close() };
}

const originalConfigDir = process.env.STATFEED_CONFIG_DIR;
afterEach(() => {
  if (originalConfigDir === undefined) delete process.env.STATFEED_CONFIG_DIR;
  else process.env.STATFEED_CONFIG_DIR = originalConfigDir;
});

describe('rl-config', () => {
  it('extracts the Steam library paths from the vdf', () => {
    const dir = tmpDir();
    const vdf = path.join(dir, 'libraryfolders.vdf');
    fs.writeFileSync(vdf, VDF);
    expect(findSteamLibraries(vdf)).toEqual([
      'C:\\Program Files (x86)\\Steam',
      'D:\\Games\\SteamLibrary',
    ]);
  });

  it('reads port and rate from the ini', () => {
    const dir = tmpDir();
    const ini = path.join(dir, 'DefaultStatsAPI.ini');
    fs.writeFileSync(ini, INI_OFF);
    expect(readStatsApiIni(ini)).toEqual({ port: 49123, packetSendRate: 0 });
  });

  it('enableStatsApi turns on the rate while preserving the rest of the file', () => {
    const dir = tmpDir();
    const ini = path.join(dir, 'DefaultStatsAPI.ini');
    fs.writeFileSync(ini, INI_OFF);
    enableStatsApi(ini, 10);
    const text = fs.readFileSync(ini, 'utf8');
    expect(text).toContain('PacketSendRate=10');
    expect(text).toContain('Port=49123');
    expect(text).toContain('; Port the client will listen'); // comments preserved
    expect(readStatsApiIni(ini)).toEqual({ port: 49123, packetSendRate: 10 });
  });

  it('enableStatsApi refuses an invalid rate and does NOT touch the file', () => {
    // second line of defense (the first is the validated config): arriving here with a bad
    // rate is a bug in the caller, and a programming bug has to hurt in the test — not turn
    // into a broken ini on a player's machine
    const ini = path.join(tmpDir(), 'DefaultStatsAPI.ini');
    fs.writeFileSync(ini, INI_OFF);
    const antes = fs.readFileSync(ini, 'utf8');

    for (const ruim of [{}, 'trinta', Number.NaN, -1, 30.5, null]) {
      expect(() => enableStatsApi(ini, ruim as unknown as number)).toThrow(TypeError);
    }
    expect(fs.readFileSync(ini, 'utf8')).toBe(antes);
  });

  it('enableStatsApi with no rate uses the default 30 (the broadcast HUD needs 30 Hz)', () => {
    const dir = tmpDir();
    const ini = path.join(dir, 'DefaultStatsAPI.ini');
    fs.writeFileSync(ini, INI_OFF);
    enableStatsApi(ini);
    expect(readStatsApiIni(ini)).toEqual({ port: 49123, packetSendRate: 30 });
  });
});

describe('install detection', () => {
  it('the hand-picked folder takes priority over the automatic scan', () => {
    const install = fakeInstall(30);
    useConfig(install);
    expect(findRocketLeague()).toBe(install);
  });

  it('ignores a manual choice that points to a folder with no ini', () => {
    const errada = path.join(tmpDir(), 'pasta-errada');
    useConfig(errada);
    // falls back to the automatic scan instead of trusting a path that doesn't work
    expect(findRocketLeague()).not.toBe(errada);
  });

  it('a hand-picked folder with a NON-STRING value does not derail detection', () => {
    // measured before the config validation: `rocketLeagueDir: 123` used to throw
    // `TypeError: The "path" argument must be of type string` inside findRocketLeague —
    // and since the ini check runs every 5 min, detection would die again every 5 min
    const cfgDir = tmpDir();
    process.env.STATFEED_CONFIG_DIR = cfgDir;
    fs.writeFileSync(path.join(cfgDir, 'config.json'), JSON.stringify({ rocketLeagueDir: 123 }));

    expect(() => findRocketLeague()).not.toThrow();
  });

  it('Epic: finds it via the manifest whose InstallLocation really contains the ini', () => {
    const install = fakeInstall(30);
    const manifests = tmpDir();
    fs.writeFileSync(path.join(manifests, 'a.item'), JSON.stringify({ InstallLocation: install }));
    expect(findRocketLeagueEpic(manifests)).toBe(install);
  });

  it('Epic: an unreadable manifest does not derail the scan of the others', () => {
    const install = fakeInstall(30);
    const manifests = tmpDir();
    fs.writeFileSync(path.join(manifests, 'a.item'), 'nao é json');
    fs.writeFileSync(path.join(manifests, 'b.item'), JSON.stringify({ InstallLocation: install }));
    expect(findRocketLeagueEpic(manifests)).toBe(install);
  });

  it('Epic: an InstallLocation with no ini is not accepted (avoids a false positive from another game)', () => {
    const manifests = tmpDir();
    fs.writeFileSync(path.join(manifests, 'a.item'), JSON.stringify({ InstallLocation: tmpDir() }));
    expect(findRocketLeagueEpic(manifests)).toBeNull();
  });

  it('Epic: a nonexistent manifest folder returns null', () => {
    expect(findRocketLeagueEpic(path.join(os.tmpdir(), 'epic-que-nao-existe'))).toBeNull();
  });
});

describe('exampleGameDir (the sample path in the "game not found" hints)', () => {
  it('is a Windows path on Windows and a POSIX path anywhere else, each absolute in its own style', () => {
    const windows = exampleGameDir('win32');
    expect(path.win32.isAbsolute(windows)).toBe(true);
    expect(windows).toMatch(/^[A-Za-z]:\\/);
    for (const platform of ['linux', 'darwin'] as const) {
      const posix = exampleGameDir(platform);
      expect(path.posix.isAbsolute(posix), platform).toBe(true);
      expect(posix, platform).not.toContain('\\');
      expect(posix, platform).not.toMatch(/^[A-Za-z]:/);
    }
  });

  it('names the folder the game really installs into, on every platform', () => {
    for (const platform of ['win32', 'linux', 'darwin'] as const) {
      expect(exampleGameDir(platform).split(/[\\/]/).at(-1), platform).toBe('rocketleague');
    }
  });

  it('keeps the two Windows forms the commands have always printed: JSON-quoted by setup, with slashes by the doctor', () => {
    expect(JSON.stringify(exampleGameDir('win32'))).toBe('"D:\\\\Games\\\\rocketleague"');
    expect(exampleGameDir('win32').replaceAll('\\', '/')).toBe('D:/Games/rocketleague');
  });

  it('defaults to the platform the process runs on', () => {
    expect(exampleGameDir()).toBe(exampleGameDir(process.platform));
  });
});

describe('legacy autostart', () => {
  it('removes the rlstats.cmd that ran npm start at logon', () => {
    const dir = tmpDir();
    const legacy = path.join(dir, 'rlstats.cmd');
    fs.writeFileSync(legacy, '@echo off\r\nstart /min cmd /c "npm start"\r\n');
    expect(removeLegacyStartupShortcut(dir)).toBe(legacy);
    expect(fs.existsSync(legacy)).toBe(false);
  });

  it('with no legacy file, returns null without throwing', () => {
    expect(removeLegacyStartupShortcut(tmpDir())).toBeNull();
  });

  it('does not touch anything else in the Startup folder', () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'rlstats.cmd'), 'legado');
    fs.writeFileSync(path.join(dir, 'OutroApp.lnk'), 'de outra pessoa');
    removeLegacyStartupShortcut(dir);
    expect(fs.readdirSync(dir)).toEqual(['OutroApp.lnk']);
  });
});

describe('findAutostarts (only one starts at logon)', () => {
  it('a clean machine has none', () => {
    expect(findAutostarts(tmpDir(), tmpDir())).toEqual([]);
  });

  it('finds all three in the Startup folder and the scheduled task, and ignores what belongs to another app', () => {
    const dir = tmpDir();
    const tasks = tmpDir();
    for (const f of ['Statfeed.lnk', 'RL Stats Tray.lnk', 'rlstats.cmd', 'OutroApp.lnk']) {
      fs.writeFileSync(path.join(dir, f), 'x');
    }
    fs.writeFileSync(path.join(tasks, 'RL Stats'), '<?xml version="1.0" encoding="UTF-16"?>');

    const achados = findAutostarts(dir, tasks);
    expect(achados).toHaveLength(4);
    expect(achados.map((a) => a.caminho)).not.toContain(path.join(dir, 'OutroApp.lnk'));
    // 4 mechanisms = 4 collectors on the same game when restarting after a power outage
    expect(achados.some((a) => a.nome.includes('scheduled task'))).toBe(true);
  });

  it('the scheduled task is detected by its definition FILE, without opening any process', () => {
    const tasks = tmpDir();
    fs.writeFileSync(path.join(tasks, 'RL Stats'), '<Task/>');
    const [tarefa] = findAutostarts(tmpDir(), tasks);
    // the command is for the machine's owner to run, not for us: schtasks is a LOLBin and
    // the product doesn't open a process
    expect(tarefa.remover).toBe('schtasks /Delete /TN "RL Stats" /F');
  });

  // the rename makes the list GROW. The Owner's machine has the OLD names; a machine
  // installed afterward has the new ones; a machine mid-transition has both. None of the
  // three cases can return "nothing starts on its own".
  it('finds the tray shortcut under the NEW name', () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'Statfeed Tray.lnk'), 'x');
    const achados = findAutostarts(dir, tmpDir());
    expect(achados).toHaveLength(1);
    expect(achados[0].nome).toBe('the tray supervisor');
  });

  it('the tray shortcut under BOTH names in the same folder = two mechanisms, both listed', () => {
    const dir = tmpDir();
    for (const f of ['Statfeed Tray.lnk', 'RL Stats Tray.lnk']) fs.writeFileSync(path.join(dir, f), 'x');
    const achados = findAutostarts(dir, tmpDir());
    expect(achados.map((a) => path.basename(a.caminho)).sort()).toEqual(['RL Stats Tray.lnk', 'Statfeed Tray.lnk']);
    // the old name identifies itself as old: whoever reads the list knows which to delete
    expect(achados.find((a) => a.caminho.endsWith('RL Stats Tray.lnk'))!.nome).toContain('old name');
  });

  it('a scheduled task under the new name is also found (the product does not create one, but someone can)', () => {
    const tasks = tmpDir();
    fs.writeFileSync(path.join(tasks, 'Statfeed'), '<Task/>');
    const achados = findAutostarts(tmpDir(), tasks);
    expect(achados).toHaveLength(1);
    expect(achados[0].remover).toBe('schtasks /Delete /TN "Statfeed" /F');
  });

  it('both scheduled tasks together both show up', () => {
    const tasks = tmpDir();
    for (const t of ['Statfeed', 'RL Stats']) fs.writeFileSync(path.join(tasks, t), '<Task/>');
    const achados = findAutostarts(tmpDir(), tasks);
    expect(achados.map((a) => a.nome).sort()).toEqual(['the scheduled task "RL Stats"', 'the scheduled task "Statfeed"']);
  });

  it('an unreadable/nonexistent tasks folder does not throw at boot', () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'Statfeed.lnk'), 'x');
    const achados = findAutostarts(dir, path.join(os.tmpdir(), 'tasks-que-nao-existem'));
    expect(achados).toHaveLength(1);
    expect(achados[0].remover).toContain('del ');
  });
});

describe('isIniWritable', () => {
  it('writes NOTHING to the ini: mtime and ctime with an exact delta of 0 ns', () => {
    const install = fakeInstall(30);
    const ini = path.join(install, 'TAGame', 'Config', 'DefaultStatsAPI.ini');
    // ages the file to the REAL template mtime on this machine (2026-08-05T02:38:26Z
    // = epoch 1785897506, the same number in the user's ini's [IniVersion]):
    // this is the real scenario, an ini untouched for weeks.
    const moldeReal = new Date('2026-08-05T02:38:26.867Z');
    fs.utimesSync(ini, moldeReal, moldeReal);
    const antes = fs.statSync(ini, { bigint: true });
    const conteudoAntes = fs.readFileSync(ini, 'utf8');

    expect(isIniWritable(ini)).toBe(true);

    const depois = fs.statSync(ini, { bigint: true });
    // ns, not ms: the version that proved it by writing and restoring the mtime with
    // `utimesSync` was off by a fraction of a ms (measured: −256 µs), so this test could
    // only require "less than 1 ms". With no write, the right number is ZERO.
    expect(depois.mtimeNs - antes.mtimeNs).toBe(0n);
    // the ctime is what tells the two implementations apart: writing and restoring the
    // mtime leaves the content and mtime equal, but moves the ctime (measured: +1.5 ms). A
    // delta of 0 here is the proof the ini was not truncated even for an instant — the
    // state a power outage would catch it in.
    expect(depois.ctimeNs - antes.ctimeNs).toBe(0n);
    expect(fs.readFileSync(ini, 'utf8')).toBe(conteudoAntes);
  });

  it('a read-only ini is not writable (the folder accepting writes is not enough)', () => {
    const install = fakeInstall(30);
    const ini = path.join(install, 'TAGame', 'Config', 'DefaultStatsAPI.ini');
    fs.chmodSync(ini, 0o444); // on Windows this turns on the file's READONLY attribute
    try {
      // marking the ini read-only is a known UE3 trick to stop the game from
      // rewriting the config. A write test done on a `.tmp` in the same folder would say
      // "writable" here (measured), and the product would save `originalPacketSendRate`
      // for a value that never got applied — uninstall would restore garbage.
      expect(isIniWritable(ini)).toBe(false);
    } finally {
      fs.chmodSync(ini, 0o666);
    }
  });

  it('a nonexistent file is not writable, without throwing', () => {
    expect(isIniWritable(path.join(tmpDir(), 'nao-existe.ini'))).toBe(false);
  });
});

describe('iniStatusMessage (the log dedupe key)', () => {
  // this is what `index.ts` keeps between one check and the next
  const chave = (r: EnsureRateResult): string => iniStatusMessage(r)?.text ?? '';

  it('the same status with a different rate is a different sentence — dedupe must not swallow it', () => {
    // the hole QA found: the key was just `status`, so these two counted as "equal" and
    // the second warning would vanish — the very one that would say the rate changed again
    expect(chave({ status: 'deferred', rate: 10 })).not.toBe(chave({ status: 'deferred', rate: 20 }));
    expect(chave({ status: 'deferred', rate: 10 })).toContain('is at 10');
    expect(chave({ status: 'deferred', rate: 20 })).toContain('is at 20');
  });

  it('an identical repeat is the same key (that is what dedupe exists for)', () => {
    expect(chave({ status: 'deferred', rate: 10 })).toBe(chave({ status: 'deferred', rate: 10 }));
  });

  it('ok and not-found are silence, and silence resets the key', () => {
    expect(iniStatusMessage({ status: 'ok', rate: 30 })).toBeNull();
    expect(iniStatusMessage({ status: 'not-found' })).toBeNull();
    // an empty key is what makes a fresh reset happen after an `ok` speaks again
    expect(chave({ status: 'ok', rate: 30 })).toBe('');
  });

  it('read-only goes to stderr; the other two go to stdout', () => {
    expect(iniStatusMessage({ status: 'read-only', rate: 10 })?.level).toBe('error');
    expect(iniStatusMessage({ status: 'deferred', rate: 10 })?.level).toBe('log');
    expect(iniStatusMessage({ status: 'fixed', rate: 30 })?.level).toBe('log');
  });
});

describe('isGameRunning', () => {
  it('a port with someone listening = game open', async () => {
    const { port, close } = await listenOn();
    try {
      expect(await isGameRunning(port)).toBe(true);
    } finally {
      close();
    }
  });

  it('a port with nobody = game closed', async () => {
    const { port, close } = await listenOn();
    close();
    expect(await isGameRunning(port)).toBe(false);
  });
});

describe('ensureStatsApiRate', () => {
  it('STATFEED_SKIP_INI=1: returns skipped and does NOT touch the ini even with a low rate and the game closed', async () => {
    const { port, close } = await listenOn();
    close();
    const install = fakeInstall(10, port);
    useConfig(install);
    const ini = path.join(install, 'TAGame', 'Config', 'DefaultStatsAPI.ini');
    const antes = fs.readFileSync(ini, 'utf8');
    process.env.STATFEED_SKIP_INI = '1';
    try {
      expect(await ensureStatsApiRate()).toEqual({ status: 'skipped' });
      expect(iniStatusMessage({ status: 'skipped' })).toBeNull();
    } finally {
      delete process.env.STATFEED_SKIP_INI;
    }
    expect(fs.readFileSync(ini, 'utf8')).toBe(antes);
  });

  it('sufficient rate: returns ok and writes nothing', async () => {
    const install = fakeInstall(30);
    useConfig(install);
    const ini = path.join(install, 'TAGame', 'Config', 'DefaultStatsAPI.ini');
    const antes = fs.statSync(ini).mtimeMs;
    expect(await ensureStatsApiRate()).toEqual({ status: 'ok', rate: 30 });
    expect(fs.statSync(ini).mtimeMs).toBe(antes);
  });

  it('low rate with the game CLOSED: fixes it', async () => {
    const { port, close } = await listenOn();
    close(); // dead port = game closed
    const install = fakeInstall(10, port);
    useConfig(install);
    expect(await ensureStatsApiRate()).toEqual({ status: 'fixed', rate: 30 });
    expect(readStatsApiIni(path.join(install, 'TAGame', 'Config', 'DefaultStatsAPI.ini'))?.packetSendRate).toBe(30);
  });

  it('low rate with the game OPEN: defers and does NOT touch the file', async () => {
    const { port, close } = await listenOn();
    try {
      const install = fakeInstall(10, port);
      useConfig(install);
      const ini = path.join(install, 'TAGame', 'Config', 'DefaultStatsAPI.ini');
      const antes = fs.statSync(ini).mtimeMs;

      expect(await ensureStatsApiRate()).toEqual({ status: 'deferred', rate: 10 });

      expect(readStatsApiIni(ini)?.packetSendRate).toBe(10);
      expect(fs.statSync(ini).mtimeMs).toBe(antes);
    } finally {
      close();
    }
  });

  it('with no Steam library at all, the scan returns null (the basis for not-found)', () => {
    // an explicit vdf = the old contract: does not consult the manual config or Epic, so
    // the result does not depend on there being a real RL install on this machine
    expect(findRocketLeague(path.join(tmpDir(), 'libraryfolders.vdf'))).toBeNull();
  });
});
