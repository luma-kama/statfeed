// server/test/sandbox.ts - a disposable machine for the tests of the programs that look at the player's
// computer (`doctor`, `setup`): folders, a fake game, a fake Steam library, and ports, all inside a folder the
// test owns, with the environment pointed at it. Nothing here can see the real game, config or home.
//
// Usage: call `registerSandboxCleanup()` once at the top of the test file, then `await sandbox()` per test.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, vi } from 'vitest';
import { removeTree } from './remove-tree.js';

const ENV_KEYS = [
  'HOME',
  'STATFEED_PORT',
  'RL_PORT',
  'STATFEED_DATA_DIR',
  'STATFEED_CONFIG_DIR',
  'STATFEED_SKINS_DIR',
  'ProgramFiles(x86)',
  'ProgramFiles',
  'SystemRoot',
  'APPDATA',
] as const;

const savedEnv = new Map<string, string | undefined>(ENV_KEYS.map((k) => [k, process.env[k]]));

/** Undo actions registered by the tests, run in reverse after each test (close a server, remove a folder...). */
export const cleanups: Array<() => void | Promise<void>> = [];

/** chmod only means something off Windows and for a user that is not root. */
export const canChmod = process.platform !== 'win32' && process.getuid?.() !== 0;

export function registerSandboxCleanup(): void {
  afterEach(async () => {
    vi.restoreAllMocks();
    for (const undo of cleanups.splice(0).reverse()) await undo();
    for (const [k, v] of savedEnv) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

/** Asks the OS for a free port, closes it and returns the number (ask, close, use). */
export async function freePort(): Promise<number> {
  const s = net.createServer();
  await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve));
  const { port } = s.address() as net.AddressInfo;
  await new Promise<void>((resolve) => s.close(() => resolve()));
  return port;
}

export interface Sandbox {
  root: string;
  data: string;
  config: string;
  game: string;
  statfeedPort: number;
  rlPort: number;
  /** The ini of the game folder `installGame` makes. */
  iniPath: string;
  /** Writes a fake game folder with a DefaultStatsAPI.ini and points config.json at it. Returns the folder. */
  installGame(ini?: string): string;
  writeConfig(config: Record<string, unknown>): void;
  /**
   * A Steam library with a rocketleague folder in it, announced through the launcher's `libraryfolders.vdf`
   * (and `ProgramFiles(x86)` pointed at the fake launcher). `ini: null` leaves the folder without an ini, which
   * is the one way to have a game folder detection accepts but that cannot be configured. Returns the folder.
   */
  steamGame(options?: { ini?: string | null }): string;
}

/** Folders, ports and (absent) launchers all inside a folder this test owns; the environment points at it. */
export async function sandbox(): Promise<Sandbox> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-sandbox-'));
  const statfeedPort = await freePort();
  let rlPort = await freePort();
  while (rlPort === statfeedPort) rlPort = await freePort(); // two different ports, whatever the OS hands out
  const sb: Sandbox = {
    root,
    data: path.join(root, 'data'),
    config: path.join(root, 'config'),
    game: path.join(root, 'game'),
    statfeedPort,
    rlPort,
    iniPath: path.join(root, 'game', 'TAGame', 'Config', 'DefaultStatsAPI.ini'),
    installGame(ini) {
      fs.mkdirSync(path.dirname(sb.iniPath), { recursive: true });
      fs.writeFileSync(sb.iniPath, ini ?? `[TAGame.MatchStatsExporter_TA]\nPort=${sb.rlPort}\nPacketSendRate=30\n`);
      sb.writeConfig({ rocketLeagueDir: sb.game });
      return sb.game;
    },
    writeConfig(config) {
      fs.mkdirSync(sb.config, { recursive: true });
      fs.writeFileSync(path.join(sb.config, 'config.json'), JSON.stringify(config));
    },
    steamGame(options = {}) {
      const programFiles = path.join(root, 'pf');
      const library = path.join(root, 'library');
      fs.mkdirSync(path.join(programFiles, 'Steam', 'steamapps'), { recursive: true });
      fs.writeFileSync(
        path.join(programFiles, 'Steam', 'steamapps', 'libraryfolders.vdf'),
        `"libraryfolders"\n{\n  "0" { "path" "${library}" }\n}\n`,
      );
      const game = path.join(library, 'steamapps', 'common', 'rocketleague');
      fs.mkdirSync(game, { recursive: true });
      if (options.ini !== null) {
        const dir = path.join(game, 'TAGame', 'Config');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'DefaultStatsAPI.ini'), options.ini ?? `Port=${sb.rlPort}\nPacketSendRate=30\n`);
      }
      process.env['ProgramFiles(x86)'] = programFiles;
      return game;
    },
  };
  fs.mkdirSync(sb.data);
  fs.mkdirSync(sb.config);
  process.env.STATFEED_DATA_DIR = sb.data;
  process.env.STATFEED_CONFIG_DIR = sb.config;
  process.env.STATFEED_SKINS_DIR = path.join(root, 'skins');
  process.env.STATFEED_PORT = String(sb.statfeedPort);
  process.env.RL_PORT = String(sb.rlPort);
  process.env.APPDATA = path.join(root, 'appdata');
  // no launcher of the machine running the test may leak in
  delete process.env['ProgramFiles(x86)'];
  delete process.env.ProgramFiles;
  process.env.SystemRoot = path.join(root, 'no-windows-here');
  // `removeTree` gives the owner permission back folder by folder before it removes, after a chmod test, and never follows a link:
  // a link to a folder outside the sandbox is neither chmod-ed nor deleted through (the old `makeWritable` chmod-ed the TARGET of
  // such a link to 0600)
  cleanups.push(() => removeTree(root));
  return sb;
}
