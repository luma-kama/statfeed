// server/test/env.test.ts — the ZERO STATE (today's defaults) and the old-name ALARM.
//
// These two are what ticket 41B is about: if the default slips, a QA instance starts
// writing to production `data/`; if the alarm fails, the old name goes back to being
// silently ignored and it's the same outcome. Nothing here starts a server — 8123 is production's.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { ENV_RENOMEADAS, alarmeEnvLegada, configDir, dataDir, dataDirIsolado, port, skinsDir, skipIni } from '../src/env.js';

// `server/test/../..` is the same root as `server/src/../..`: it's literally the expression
// that was copy-pasted across the 12 files, recalculated here by hand to check today's default.
const here = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(here, '..', '..');

const NOSSAS = ['STATFEED_DATA_DIR', 'STATFEED_CONFIG_DIR', 'STATFEED_SKINS_DIR', 'STATFEED_PORT', 'STATFEED_SKIP_INI'];
const salvo = new Map(NOSSAS.map((k) => [k, process.env[k]]));

afterEach(() => {
  for (const [k, v] of salvo) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  for (const velha of Object.keys(ENV_RENOMEADAS)) delete process.env[velha];
  delete process.env.RLSTATS_INVENTADA;
});

function semNenhuma(): void {
  for (const k of NOSSAS) delete process.env[k];
}

/** The XDG rule: the variable when it is an absolute path, otherwise the default. */
const xdgOr = (value: string | undefined, fallback: string): string => (value && path.isAbsolute(value) ? value : fallback);

describe('env — zero state (no variable set)', () => {
  it('dataDir() is <root>/data, the same path as before the helper', () => {
    semNenhuma();
    expect(dataDir()).toBe(path.join(RAIZ, 'data'));
  });

  it('dataDirIsolado() is false with no override — this is what turns on the fixture-guid guard', () => {
    semNenhuma();
    expect(dataDirIsolado()).toBe(false);
    process.env.STATFEED_DATA_DIR = path.join(os.tmpdir(), 'qa');
    expect(dataDirIsolado()).toBe(true);
  });

  // Outside Windows the defaults are the XDG ones: a config in the OS temp folder vanished at every boot and
  // let another account pre-create the folder. `env-xdg.test.ts` pins every case (variables set, empty,
  // relative, no home, Windows branch); this is the zero-state line for whatever machine runs the suite.
  it('configDir() is <LOCALAPPDATA ?? tmp>/statfeed on Windows, <XDG_CONFIG_HOME ?? ~/.config>/statfeed elsewhere', () => {
    semNenhuma();
    const base =
      process.platform === 'win32'
        ? (process.env.LOCALAPPDATA ?? os.tmpdir())
        : xdgOr(process.env.XDG_CONFIG_HOME, path.join(os.homedir(), '.config'));
    expect(configDir()).toBe(path.join(base, 'statfeed'));
  });

  it('skinsDir() is <LOCALAPPDATA ?? <root>/data>/statfeed/skins on Windows, <XDG_DATA_HOME ?? ~/.local/share>/statfeed/skins elsewhere', () => {
    semNenhuma();
    const base =
      process.platform === 'win32'
        ? (process.env.LOCALAPPDATA ?? path.join(RAIZ, 'data'))
        : xdgOr(process.env.XDG_DATA_HOME, path.join(os.homedir(), '.local', 'share'));
    expect(skinsDir()).toBe(path.join(base, 'statfeed', 'skins'));
  });

  it('port() is 8123 and skipIni() is false — the server comes up the same as today', () => {
    semNenhuma();
    expect(port()).toBe(8123);
    expect(skipIni()).toBe(false);
  });

  it('no getter creates a folder when called (index.ts writes, not the helper)', () => {
    semNenhuma();
    const antes = fs.existsSync(path.join(RAIZ, 'data'));
    dataDir();
    configDir();
    skinsDir();
    expect(fs.existsSync(path.join(RAIZ, 'data'))).toBe(antes);
  });
});

describe('env — override via the NEW name', () => {
  it.each([
    ['STATFEED_DATA_DIR', () => dataDir()],
    ['STATFEED_CONFIG_DIR', () => configDir()],
    ['STATFEED_SKINS_DIR', () => skinsDir()],
  ] as const)('%s drives the getter', (nome, getter) => {
    semNenhuma();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-env-'));
    process.env[nome] = dir;
    expect(getter()).toBe(dir);
  });

  it('STATFEED_PORT and STATFEED_SKIP_INI', () => {
    semNenhuma();
    process.env.STATFEED_PORT = '51999';
    process.env.STATFEED_SKIP_INI = '1';
    expect(port()).toBe(51999);
    expect(skipIni()).toBe(true);
  });
});

// Blocking finding from a fix round, backlog infra 48.
//
// A RELATIVE path in a folder variable isn't an override: it's a DIFFERENT folder for each
// process, because each one has its own cwd. With `STATFEED_DATA_DIR=qa`, the server (which
// runs with cwd in `server/`, via `tsx src/index.ts`) writes to `<repo>/server/qa`, while
// `statfeed-start.cmd` and the watchdog script — which `cd` to the root — mean `<repo>/qa`.
// Measured result: the watch fails on "missing log" and can revert a healthy merge.
//
// Refusing at the SINGLE read point covers every consumer at once, which is why this file
// exists. Same style as the old-name alarm: aborts loudly, no fallback.
describe('env — RELATIVE path is refused (backlog infra 48)', () => {
  it.each([
    ['STATFEED_DATA_DIR', () => dataDir()],
    ['STATFEED_CONFIG_DIR', () => configDir()],
    ['STATFEED_SKINS_DIR', () => skinsDir()],
  ] as const)('relative %s aborts, naming the variable and the value', (nome, getter) => {
    semNenhuma();
    process.env[nome] = 'qa';
    expect(getter).toThrow(new RegExp(`^\\[statfeed\\] ABORTED: ${nome} has to be an absolute path`));
    expect(getter).toThrow(/got "qa"/); // the exact value, so a human recognizes what they typed
  });

  it.each([
    ['dot-slash', './qa'],
    ['going up a folder', '../qa'],
    ['just the name', 'dados'],
    ['relative backslash', 'qa\\sub'],
  ] as const)('relative forms Windows would silently accept (%s)', (_nome, valor) => {
    semNenhuma();
    process.env.STATFEED_DATA_DIR = valor;
    expect(() => dataDir()).toThrow(/has to be an absolute path/);
  });

  it('absolute still passes, and so does the default (no env)', () => {
    semNenhuma();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-env-abs-'));
    process.env.STATFEED_DATA_DIR = dir;
    expect(dataDir()).toBe(dir);
    semNenhuma();
    expect(dataDir()).toBe(path.join(RAIZ, 'data')); // untouched default path
  });

  // backlog infra 49(c): `\qa` and `/qa` pass Windows's `path.isAbsolute`, but aren't a
  // complete path — they resolve against EACH process's cwd drive (`C:\qa` for one, `D:\qa`
  // for whoever started from another drive). Same flaw as a relative path, one layer up. On
  // Windows, absolute means a drive letter + slash, or UNC.
  it.runIf(process.platform === 'win32').each([
    ['backslash', '\\qa'],
    ['forward slash', '/qa'],
  ] as const)('Windows: CURRENT drive root with no letter (%s) aborts', (_nome, valor) => {
    semNenhuma();
    process.env.STATFEED_DATA_DIR = valor;
    expect(() => dataDir()).toThrow(/^\[statfeed\] ABORTED: STATFEED_DATA_DIR has to be an absolute path/);
  });

  it.runIf(process.platform === 'win32').each([
    ['drive letter', 'C:\\x'],
    ['drive letter, forward slash', 'C:/x'],
    ['UNC', '\\\\srv\\x'],
  ] as const)('Windows: complete path (%s) passes', (_nome, valor) => {
    semNenhuma();
    process.env.STATFEED_DATA_DIR = valor;
    expect(dataDir()).toBe(valor);
  });

  it('the refusal holds for the whole process: dataDirIsolado does not lie about a refused value', () => {
    semNenhuma();
    process.env.STATFEED_DATA_DIR = 'qa';
    // `dataDirIsolado()` still says "has an override" (it's just the variable's presence), but
    // nobody can USE that override without hitting the abort — which is the point.
    expect(() => dataDir()).toThrow(/has to be an absolute path/);
  });
});

describe('env — old-name alarm (no fallback, on purpose)', () => {
  // the list comes from the helper ITSELF: a new variable in the table gets its own test for free.
  it.each(Object.entries(ENV_RENOMEADAS))('%s triggers the alarm and points to %s', (velha, nova) => {
    semNenhuma();
    process.env[velha] = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-legado-'));
    const msg = alarmeEnvLegada();
    expect(msg).toContain(velha);
    expect(msg).toContain(nova);
  });

  // Blocking finding from an adversarial review. On Windows, env is case-INSENSITIVE on
  // READ: `process.env.RLSTATS_DATA_DIR` returns the value of a `rlstats_data_dir`, but
  // `Object.keys()` gives back the ORIGINAL casing. Comparing against hardcoded uppercase lets
  // the lowercase spelling slip past the alarm — and then the helper falls back to the
  // DEFAULT `data/`, which is production. Object literal on purpose: the rule is about the
  // COMPARISON, and doesn't depend on the runner's OS.
  it.each(
    Object.entries(ENV_RENOMEADAS).flatMap(([velha, nova]) => [
      [velha.toLowerCase(), nova] as const,
      [velha.charAt(0) + velha.slice(1).toLowerCase(), nova] as const, // mixed: Rlstats_data_dir
    ]),
  )('spelling %s also triggers the alarm and points to %s', (grafia, nova) => {
    const msg = alarmeEnvLegada({ [grafia]: 'C:/tmp/isolado' });
    expect(msg).toContain(grafia);
    expect(msg).toContain(nova);
  });

  it('the 7 variables from the ticket are in the table', () => {
    expect(Object.keys(ENV_RENOMEADAS).sort()).toEqual([
      'RLSTATS_CONFIG_DIR',
      'RLSTATS_DATA_DIR',
      'RLSTATS_PORT',
      'RLSTATS_SKINS_DIR',
      'RLSTATS_SKIP_INI',
      'RLSTATS_WEB_DIST',
      'RLSTATS_WEB_DIST_TESTE',
    ]);
  });

  it('the scan is by PREFIX: an RLSTATS_* outside the table trips it too', () => {
    semNenhuma();
    process.env.RLSTATS_INVENTADA = '1';
    const msg = alarmeEnvLegada();
    expect(msg).toContain('RLSTATS_INVENTADA');
    expect(msg).toContain('STATFEED_INVENTADA');
  });

  it('a clean environment flags nothing', () => {
    semNenhuma();
    expect(alarmeEnvLegada({})).toBeNull();
    expect(alarmeEnvLegada({ STATFEED_DATA_DIR: 'x', PATH: 'y' })).toBeNull();
  });

  // both spellings in a REAL process: the lowercase one is the bypass found during review, and
  // in a real process it's just as valid as the uppercase one — the old reader
  // (`process.env.RLSTATS_DATA_DIR`) saw both on Windows.
  it.each(['RLSTATS_DATA_DIR', 'rlstats_data_dir'])(
    '%s ABORTS the process before any write (exit != 0, folder untouched)',
    (grafia) => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-alarme-'));
      const marcador = path.join(RAIZ, 'data', 'passou-do-alarme.txt');
      const marcadorAntes = fs.existsSync(marcador);
      // BOTH set: the new name points to the tmp folder, so if the alarm disappears the fixture
      // writes HERE and the test goes red — without ever getting close to production data/.
      const env: NodeJS.ProcessEnv = { ...process.env, [grafia]: tmp, STATFEED_DATA_DIR: tmp };
      const r = spawnSync(process.execPath, ['--import', 'tsx', path.join(here, 'fixtures', 'boot-env.ts')], {
        cwd: path.join(RAIZ, 'server'),
        env,
        encoding: 'utf8',
        timeout: 120_000, // a synchronous wait: without its own limit a stuck child freezes the worker (sync-spawn-timeouts.test.ts)
        killSignal: 'SIGKILL',
      });
      const saida = `${r.stdout}${r.stderr}`;
      expect(r.status, `expected exit != 0. output: ${saida}`).not.toBe(0);
      expect(saida).toContain(grafia);
      expect(saida).toContain('STATFEED_DATA_DIR');
      expect(saida).not.toContain('ALARM BYPASSED');
      expect(fs.readdirSync(tmp), 'the alarm let the fixture write').toEqual([]);
      expect(fs.existsSync(marcador), 'the fixture wrote to the repo data/').toBe(marcadorAntes);
    },
  );
});
