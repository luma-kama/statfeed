// server/test/rl-locate.test.ts - `locateRocketLeague`: where the game is AND how it was found.
// `findRocketLeague` is the same rule without the "how"; these tests keep the two from drifting apart.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { writeConfig } from '../src/config.js';
import { findRocketLeague, findRocketLeagueSteam, locateRocketLeague, statsApiIniPath } from '../src/rl-config.js';

const KEYS = ['STATFEED_CONFIG_DIR', 'ProgramFiles(x86)', 'ProgramFiles', 'SystemRoot'] as const;
const saved = new Map<string, string | undefined>(KEYS.map((k) => [k, process.env[k]]));
const created: string[] = [];

afterEach(() => {
  for (const [k, v] of saved) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  // the folders this file made (each by its own mkdtemp)
  for (const dir of created.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function tmp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-locate-'));
  created.push(dir);
  return dir;
}

/** A game folder with the ini where detection looks for it. */
function gameFolder(parent: string, name = 'rocketleague'): string {
  const dir = path.join(parent, name);
  fs.mkdirSync(path.dirname(statsApiIniPath(dir)), { recursive: true });
  fs.writeFileSync(statsApiIniPath(dir), 'Port=49123\nPacketSendRate=0\n');
  return dir;
}

/** No launcher of the machine running the test is visible; the config folder is empty and ours. */
function isolated(): { root: string } {
  const root = tmp();
  process.env.STATFEED_CONFIG_DIR = path.join(root, 'config');
  delete process.env['ProgramFiles(x86)'];
  delete process.env.ProgramFiles;
  process.env.SystemRoot = path.join(root, 'no-windows-here');
  return { root };
}

/** A Steam library holding a rocketleague folder, announced through the launcher's own `libraryfolders.vdf`. */
function steamWithGame(root: string): string {
  const programFiles = path.join(root, 'pf');
  const library = path.join(root, 'library');
  fs.mkdirSync(path.join(programFiles, 'Steam', 'steamapps'), { recursive: true });
  fs.writeFileSync(
    path.join(programFiles, 'Steam', 'steamapps', 'libraryfolders.vdf'),
    `"libraryfolders"\n{\n  "0" { "path" "${library}" }\n}\n`,
  );
  const dir = gameFolder(path.join(library, 'steamapps', 'common'));
  process.env['ProgramFiles(x86)'] = programFiles;
  return dir;
}

/** An Epic manifest directory whose manifest points at `installLocation`. */
function epicManifests(root: string, installLocation: string): string {
  const dir = path.join(root, 'manifests');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'abc.item'), JSON.stringify({ InstallLocation: installLocation }));
  return dir;
}

describe('locateRocketLeague', () => {
  it('finds nothing on a machine with no game', () => {
    isolated();
    expect(locateRocketLeague()).toBeNull();
    expect(findRocketLeague()).toBeNull();
  });

  it('config: the folder the user chose, when it holds the ini', () => {
    const { root } = isolated();
    const dir = gameFolder(root, 'chosen');
    writeConfig({ rocketLeagueDir: dir });
    expect(locateRocketLeague()).toEqual({ dir, via: 'config' });
    expect(findRocketLeague()).toBe(dir);
  });

  it('config: a chosen folder WITHOUT the ini is ignored, as before', () => {
    const { root } = isolated();
    writeConfig({ rocketLeagueDir: path.join(root, 'nowhere') });
    expect(locateRocketLeague()).toBeNull();
  });

  it('steam: found through the launcher records', () => {
    const { root } = isolated();
    const dir = steamWithGame(root);
    expect(locateRocketLeague()).toEqual({ dir, via: 'steam' });
    expect(findRocketLeague()).toBe(dir);
  });

  it('epic: found through a manifest whose InstallLocation holds the ini', () => {
    const { root } = isolated();
    const dir = gameFolder(root, 'epic-game');
    expect(locateRocketLeague(epicManifests(root, dir))).toEqual({ dir, via: 'epic' });
  });

  it('epic: a manifest pointing at a folder without the ini does not count', () => {
    const { root } = isolated();
    expect(locateRocketLeague(epicManifests(root, path.join(root, 'empty')))).toBeNull();
  });

  it('order: config beats Steam, and Steam beats Epic', () => {
    const { root } = isolated();
    const steam = steamWithGame(root);
    const epic = gameFolder(root, 'epic-game');
    const manifests = epicManifests(root, epic);
    expect(locateRocketLeague(manifests)).toEqual({ dir: steam, via: 'steam' });
    const chosen = gameFolder(root, 'chosen');
    writeConfig({ rocketLeagueDir: chosen });
    expect(locateRocketLeague(manifests)).toEqual({ dir: chosen, via: 'config' });
  });

  it('findRocketLeague with an explicit vdf keeps its old contract: Steam only, config ignored', () => {
    const { root } = isolated();
    writeConfig({ rocketLeagueDir: gameFolder(root, 'chosen') });
    const library = path.join(root, 'lib');
    const dir = gameFolder(path.join(library, 'steamapps', 'common'));
    const vdf = path.join(root, 'libraryfolders.vdf');
    fs.writeFileSync(vdf, `"libraryfolders"\n{\n  "0" { "path" "${library}" }\n}\n`);
    expect(findRocketLeague(vdf)).toBe(dir);
    expect(findRocketLeague(vdf)).toBe(findRocketLeagueSteam(vdf));
    expect(findRocketLeague(path.join(root, 'missing.vdf'))).toBeNull();
  });
});
