// server/test/env-xdg.test.ts - where the config and the skins live when nobody says otherwise.
//
// Outside Windows the answer is the XDG base directories: `$XDG_CONFIG_HOME/statfeed` (default
// `~/.config/statfeed`) for `config.json` and `$XDG_DATA_HOME/statfeed/skins` (default
// `~/.local/share/statfeed/skins`) for skins. The old default for the config was a folder in the OS temp
// directory: gone at every reboot, and a folder another account could create before Statfeed did. On
// Windows nothing changed. `STATFEED_CONFIG_DIR` / `STATFEED_SKINS_DIR` still win over everything.
//
// Every case points HOME and the XDG variables at folders this file owns; nothing here touches the real home.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { configDir, skinsDir } from '../src/env.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(here, '..', '..');

const KEYS = ['HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'LOCALAPPDATA', 'STATFEED_CONFIG_DIR', 'STATFEED_SKINS_DIR'] as const;
const saved = new Map<string, string | undefined>(KEYS.map((k) => [k, process.env[k]]));
const realPlatform = Object.getOwnPropertyDescriptor(process, 'platform') as PropertyDescriptor;

const created: string[] = [];

afterEach(() => {
  for (const [k, v] of saved) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  Object.defineProperty(process, 'platform', realPlatform);
  // the folders this file made (each by its own mkdtemp), removed after the environment is back to normal
  for (const dir of created.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function folder(label: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `statfeed-xdg-${label}-`));
  created.push(dir);
  return dir;
}

/** An environment with none of the variables that decide the answer. */
function bare(): void {
  for (const k of KEYS) delete process.env[k];
}

function pretendPlatform(platform: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { ...realPlatform, value: platform });
}

describe('configDir() and skinsDir() outside Windows (XDG)', () => {
  it('with no XDG variable: under the home folder', () => {
    bare();
    const home = folder('home');
    process.env.HOME = home;
    expect(configDir()).toBe(path.join(home, '.config', 'statfeed'));
    expect(skinsDir()).toBe(path.join(home, '.local', 'share', 'statfeed', 'skins'));
  });

  it('with the XDG variables: under them, and the home folder is not consulted', () => {
    bare();
    process.env.HOME = folder('home-unused');
    const config = folder('cfg');
    const data = folder('data');
    process.env.XDG_CONFIG_HOME = config;
    process.env.XDG_DATA_HOME = data;
    expect(configDir()).toBe(path.join(config, 'statfeed'));
    expect(skinsDir()).toBe(path.join(data, 'statfeed', 'skins'));
  });

  it('each variable counts on its own', () => {
    bare();
    const home = folder('home');
    const config = folder('cfg');
    process.env.HOME = home;
    process.env.XDG_CONFIG_HOME = config;
    expect(configDir()).toBe(path.join(config, 'statfeed'));
    expect(skinsDir()).toBe(path.join(home, '.local', 'share', 'statfeed', 'skins'));
  });

  it('an EMPTY variable counts as unset (the spec says so)', () => {
    bare();
    const home = folder('home');
    process.env.HOME = home;
    process.env.XDG_CONFIG_HOME = '';
    process.env.XDG_DATA_HOME = '';
    expect(configDir()).toBe(path.join(home, '.config', 'statfeed'));
    expect(skinsDir()).toBe(path.join(home, '.local', 'share', 'statfeed', 'skins'));
  });

  it('a RELATIVE variable is invalid and ignored (it would be a different folder for every process)', () => {
    bare();
    const home = folder('home');
    process.env.HOME = home;
    process.env.XDG_CONFIG_HOME = 'cfg';
    process.env.XDG_DATA_HOME = './data';
    expect(configDir()).toBe(path.join(home, '.config', 'statfeed'));
    expect(skinsDir()).toBe(path.join(home, '.local', 'share', 'statfeed', 'skins'));
  });

  it('the old default is gone: <os temp dir>/statfeed is not where the config goes anymore', () => {
    bare();
    process.env.HOME = folder('home');
    expect(configDir()).not.toBe(path.join(os.tmpdir(), 'statfeed'));
  });

  it('LOCALAPPDATA means nothing outside Windows (it can leak in through WSL or a shared environment)', () => {
    bare();
    const home = folder('home');
    process.env.HOME = home;
    process.env.LOCALAPPDATA = folder('localappdata');
    expect(configDir()).toBe(path.join(home, '.config', 'statfeed'));
    expect(skinsDir()).toBe(path.join(home, '.local', 'share', 'statfeed', 'skins'));
  });

  it('STATFEED_CONFIG_DIR and STATFEED_SKINS_DIR win over the XDG variables and the home folder', () => {
    bare();
    process.env.HOME = folder('home');
    process.env.XDG_CONFIG_HOME = folder('cfg');
    process.env.XDG_DATA_HOME = folder('data');
    const config = folder('mine-cfg');
    const skins = folder('mine-skins');
    process.env.STATFEED_CONFIG_DIR = config;
    process.env.STATFEED_SKINS_DIR = skins;
    expect(configDir()).toBe(config);
    expect(skinsDir()).toBe(skins);
  });

  it('and they still must be absolute: the abort is unchanged', () => {
    bare();
    process.env.HOME = folder('home');
    process.env.STATFEED_CONFIG_DIR = 'relative';
    process.env.STATFEED_SKINS_DIR = 'relative';
    expect(() => configDir()).toThrow(/ABORTED: STATFEED_CONFIG_DIR has to be an absolute path/);
    expect(() => skinsDir()).toThrow(/ABORTED: STATFEED_SKINS_DIR has to be an absolute path/);
  });

  it('no home folder at all: refuses loudly instead of falling back to a temp folder', () => {
    bare();
    process.env.HOME = '';
    expect(() => configDir()).toThrow(/ABORTED: cannot find a home folder/);
    expect(() => skinsDir()).toThrow(/ABORTED: cannot find a home folder/);
    // the message names the ways out
    expect(() => configDir()).toThrow(/XDG_CONFIG_HOME/);
    expect(() => configDir()).toThrow(/STATFEED_CONFIG_DIR/);
  });

  it('no home folder but a usable XDG variable: that one still works, the other one refuses', () => {
    bare();
    process.env.HOME = '';
    const config = folder('cfg');
    process.env.XDG_CONFIG_HOME = config;
    expect(configDir()).toBe(path.join(config, 'statfeed'));
    expect(() => skinsDir()).toThrow(/ABORTED: cannot find a home folder.*XDG_DATA_HOME/);
  });

  it('asking for the folders creates nothing (index.ts creates them, the helper never does)', () => {
    bare();
    const home = folder('home');
    process.env.HOME = home;
    configDir();
    skinsDir();
    expect(fs.readdirSync(home)).toEqual([]);
  });
});

describe('the documentation says what moved', () => {
  it('HANDOFF.md tells where the skins go on Linux now, where they used to be, that nothing is migrated, and how to keep the old place', () => {
    const text = fs.readFileSync(path.join(RAIZ, 'HANDOFF.md'), 'utf8').replace(/\s+/g, ' ');
    // booleans with a message: a failing assertion must not print the whole handoff
    expect(text.includes('~/.local/share/statfeed/skins'), 'the new default for the skins on Linux').toBe(true);
    expect(text.includes('<root>/data/statfeed/skins'), 'the old default, which the Linux one replaced').toBe(true);
    expect(/nothing is migrated/i.test(text), 'no migration').toBe(true);
    expect(/sets? `STATFEED_SKINS_DIR`/.test(text), 'how to keep the old folder').toBe(true);
  });
});

describe('configDir() and skinsDir() on Windows (unchanged)', () => {
  it('with LOCALAPPDATA: under it, and the XDG variables are not consulted', () => {
    bare();
    pretendPlatform('win32');
    const local = folder('localappdata');
    process.env.LOCALAPPDATA = local;
    process.env.XDG_CONFIG_HOME = folder('cfg');
    process.env.XDG_DATA_HOME = folder('data');
    process.env.HOME = folder('home');
    expect(configDir()).toBe(path.join(local, 'statfeed'));
    expect(skinsDir()).toBe(path.join(local, 'statfeed', 'skins'));
  });

  it('without LOCALAPPDATA: the same fallbacks as before (temp folder for the config, <root>/data for skins)', () => {
    bare();
    pretendPlatform('win32');
    process.env.HOME = folder('home');
    expect(configDir()).toBe(path.join(os.tmpdir(), 'statfeed'));
    expect(skinsDir()).toBe(path.join(RAIZ, 'data', 'statfeed', 'skins'));
  });

  it('STATFEED_* still win there too (and must be complete Windows paths: a drive letter or UNC)', () => {
    bare();
    pretendPlatform('win32');
    process.env.LOCALAPPDATA = folder('localappdata');
    process.env.STATFEED_CONFIG_DIR = 'D:/statfeed-test/config';
    process.env.STATFEED_SKINS_DIR = '\\\\server\\share\\skins';
    expect(configDir()).toBe('D:/statfeed-test/config');
    expect(skinsDir()).toBe('\\\\server\\share\\skins');
  });
});
