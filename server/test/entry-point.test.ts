// server/test/entry-point.test.ts - `doctor.ts` and `setup.ts` are programs AND modules: they run only when they are
// the file being started. Importing them (as the tests, and a release bundle that includes them, do) must not run
// them; starting them any of the real ways must; and a launch the code cannot place is NEVER a silent no-op that
// exits 0 (an agent would read it as "all ok"): when the file looks like the one started by name but is not the one
// this code came from, the program says so on stderr and exits 2.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { entryKind, isEntryPoint, refusal, type EntryIo } from '../src/entry-point.js';
import { cleanups, registerSandboxCleanup, sandbox } from './sandbox.js';

registerSandboxCleanup();

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(here, '..');
const REPO = path.join(SERVER, '..');

/**
 * A child a test waits for with a SYNCHRONOUS call (spawnSync) freezes the whole test worker while it runs: Vitest's own time limit cannot
 * fire in the middle of it, so a child that never ends is a run that never ends (a CI step that sits there with no log). Every such call
 * in this suite carries a limit of its own (sync-spawn-timeouts.test.ts keeps it that way); a normal child here takes 1-5 seconds.
 */
const CHILD_LIMIT_MS = 120_000;

/** Imports `file` from a fresh process and reports what the import alone did. */
function importOnly(file: string): { code: number | null; stdout: string; stderr: string } {
  const code = `const m = await import(${JSON.stringify(pathToFileURL(file).href)}); console.log('imported', typeof m.main, process.exitCode);`;
  const r = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
    cwd: SERVER,
    env: process.env,
    encoding: 'utf8',
    timeout: CHILD_LIMIT_MS,
    killSignal: 'SIGKILL',
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe('isEntryPoint', () => {
  it('is false for a module that is imported (this test file, under the test runner)', () => {
    expect(isEntryPoint(import.meta.url)).toBe(false);
  });

  it.each(['doctor.ts', 'setup.ts'])('%s does nothing when it is only imported', async (name) => {
    await sandbox();
    const run = importOnly(path.join(SERVER, 'src', name));
    // nothing printed by the program, no exit code set: only our own line
    expect(run.stdout).toBe('imported function undefined\n');
    expect(run.stderr).toBe('');
    expect(run.code).toBe(0);
  }, 30_000);

  it.runIf(process.platform !== 'win32')('a program started through a symbolic link still runs', async () => {
    await sandbox();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-link-'));
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const name of ['doctor.ts', 'setup.ts']) {
      const link = path.join(dir, `${name}.link.ts`);
      fs.symlinkSync(path.join(SERVER, 'src', name), link);
      const r = spawnSync(process.execPath, ['--import', 'tsx', link, '--json'], {
        cwd: SERVER,
        env: process.env,
        encoding: 'utf8',
        timeout: CHILD_LIMIT_MS,
        killSignal: 'SIGKILL',
      });
      const report = JSON.parse(r.stdout) as { ok: boolean };
      expect(typeof report.ok, `${name} printed no report through the link: ${r.stdout}${r.stderr}`).toBe('boolean');
    }
  }, 30_000);
});

// -- the decision itself, with the file system out of the way ---------------------------------------------------------

/** A fake file system: `files` maps every path that exists to what it resolves to (a link points elsewhere). */
function fakeIo(files: Record<string, string>, caseInsensitive = false): EntryIo {
  return {
    realpath: (file) => {
      const real = files[file];
      if (real === undefined) throw Object.assign(new Error(`ENOENT: ${file}`), { code: 'ENOENT' });
      return real;
    },
    caseInsensitive,
    toPath: (moduleUrl) => moduleUrl, // the tests hand over the module's path itself
  };
}

describe('entryKind', () => {
  const MODULE = '/srv/app/dist/doctor.js';

  it('yes: the entry file is this module', () => {
    expect(entryKind(MODULE, MODULE, fakeIo({ [MODULE]: MODULE }))).toBe('yes');
  });

  it('yes: it is a link that resolves to this module', () => {
    const io = fakeIo({ [MODULE]: MODULE, '/usr/local/bin/doctor.js': MODULE });
    expect(entryKind(MODULE, '/usr/local/bin/doctor.js', io)).toBe('yes');
  });

  it('yes: started without the extension (`node dist/doctor`), the way node itself resolves it', () => {
    expect(entryKind(MODULE, '/srv/app/dist/doctor', fakeIo({ [MODULE]: MODULE }))).toBe('yes');
  });

  it('yes: Windows spelled it in another case ("c:" vs "C:", folder names), once file names are compared without case', () => {
    const module = win('C:', 'Statfeed', 'server', 'dist', 'doctor.js');
    const entry = win('c:', 'statfeed', 'SERVER', 'dist', 'Doctor.js');
    const files = { [module]: module, [entry]: entry }; // both exist, as Windows sees it
    expect(entryKind(module, entry, fakeIo(files, true))).toBe('yes');
    // where the cases are told apart, `Doctor.js` and `doctor.js` are two different names: another program, not ours
    expect(entryKind(module, entry, fakeIo(files, false))).toBe('no');
  });

  it('no: there is no entry file at all (`node -e`, an import from a REPL)', () => {
    expect(entryKind(MODULE, undefined, fakeIo({ [MODULE]: MODULE }))).toBe('no');
  });

  it('no: another program is the one started, with another name', () => {
    const io = fakeIo({ [MODULE]: MODULE, '/srv/app/launcher.js': '/srv/app/launcher.js' });
    expect(entryKind(MODULE, '/srv/app/launcher.js', io)).toBe('no');
  });

  it('unclear: the file started has OUR name but is another file', () => {
    const io = fakeIo({ [MODULE]: MODULE, '/tmp/elsewhere/doctor.js': '/tmp/elsewhere/doctor.js' });
    expect(entryKind(MODULE, '/tmp/elsewhere/doctor.js', io)).toBe('unclear');
  });

  it('unclear: it has our name but cannot be resolved at all (a launcher passes a path that is not on disk)', () => {
    expect(entryKind(MODULE, '/gone/doctor.js', fakeIo({ [MODULE]: MODULE }))).toBe('unclear');
  });

  it('unclear: this module cannot be resolved (it was moved or deleted after the start)', () => {
    expect(entryKind(MODULE, MODULE, fakeIo({}))).toBe('unclear');
  });

  it('unclear: the module has no file URL to compare (a bundler that blanks import.meta.url)', () => {
    const io: EntryIo = { ...fakeIo({ [MODULE]: MODULE }), toPath: () => { throw new TypeError('not a file URL'); } };
    expect(entryKind('', MODULE, io)).toBe('unclear');
  });

  it('the name is compared without the extension and, on Windows, without case (doctor.js vs doctor.mts vs DOCTOR.TS)', () => {
    const io = (ci: boolean) => fakeIo({ [MODULE]: MODULE, '/tmp/x/DOCTOR.TS': '/tmp/x/DOCTOR.TS' }, ci);
    expect(entryKind(MODULE, '/tmp/x/DOCTOR.TS', io(true))).toBe('unclear');
    expect(entryKind(MODULE, '/tmp/x/DOCTOR.TS', io(false))).toBe('no');
  });

  it('yes: the module is the one reached through a link, and the entry is the real file', () => {
    const link = '/srv/app/current/doctor.js';
    expect(entryKind(link, MODULE, fakeIo({ [link]: MODULE, [MODULE]: MODULE }))).toBe('yes');
  });

  it('unclear: a link that points at a module that is not there anymore is never "yes"', () => {
    const io = fakeIo({ '/usr/local/bin/doctor.js': MODULE });
    expect(entryKind(MODULE, '/usr/local/bin/doctor.js', io)).toBe('unclear');
  });

  // E15: the default is the file system this runs on, not "ignore case" everywhere
  it.runIf(process.platform === 'linux')('on a case-sensitive file system `Doctor.ts` is another file than `doctor.ts` (the default does not ignore case)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-case-'));
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const lower = path.join(dir, 'doctor.ts');
    const upper = path.join(dir, 'Doctor.ts');
    fs.writeFileSync(lower, '');
    fs.writeFileSync(upper, '');
    if (fs.readdirSync(dir).length < 2) return; // a case-insensitive temp folder: nothing to tell apart here
    expect(entryKind(pathToFileURL(lower).href, lower)).toBe('yes');
    expect(entryKind(pathToFileURL(lower).href, upper)).toBe('no');
  });

  // E14: callers that only ask "was I started?" must read an unclear launch as a no, never as a yes
  it('isEntryPoint is false whenever the answer is not a clear yes (an unclear launch is a refusal, never a run)', () => {
    const entry = process.argv[1];
    if (!entry) return;
    const lookalike = pathToFileURL(path.join(path.sep, 'not', 'here', path.basename(entry))).href; // our file's name, another place
    expect(entryKind(lookalike)).toBe('unclear');
    expect(isEntryPoint(lookalike)).toBe(false);
  });

  it('isEntryPoint is the "yes" of it, and the refusal message says which program, which file and how to start it', () => {
    expect(isEntryPoint(import.meta.url)).toBe(false);
    const moduleUrl = pathToFileURL('/srv/app/dist/doctor.js').href;
    const moduleFile = fileURLToPath(moduleUrl);
    const text = refusal('doctor', moduleUrl, '/srv/launcher/doctor.mjs');
    expect(text).toContain('doctor');
    expect(text).toContain('nothing was run');
    expect(text).toContain('/srv/launcher/doctor.mjs'); // the file that was started
    expect(text).toContain(`(${moduleFile})`); // the file this code was loaded from
    expect(text).toContain(`\`node ${moduleFile}\``); // how to start it...
    expect(text).toContain('`npm run doctor`'); // ...in the two ways there are
    expect(text.split('\n')).toHaveLength(1);
  });
});

/** Windows paths are assembled from parts: the export scan refuses a literal personal-profile path in a public file. */
const win = (...parts: string[]): string => parts.join('\\');

// -- the real ways to start the programs: each one has to RUN, none may be a quiet exit 0 -----------------------------

const TSX_CLI = path.join(REPO, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

// The tsx command talks to its child over a Unix socket inside the temp folder, and a socket path longer than ~100
// characters is refused (a deep TMPDIR makes `tsx` die before it runs anything): a long temp folder is swapped for /tmp.
const SHORT_TMP = process.platform === 'win32' || os.tmpdir().length <= 60 ? os.tmpdir() : '/tmp';

// Known and accepted: when the limit is hit, SIGKILL reaches only the DIRECT child. Started as `npm run doctor`, the direct child is
// npm, and the tsx/doctor process under it is left behind, still writing into the sandbox. That is only the failure path of a child
// that never ends - the case the limit exists for - and the sandbox is removed by the cleanups.
function start(command: string, args: string[], cwd = REPO): { code: number | null; stdout: string; stderr: string } {
  const r = spawnSync(command, args, {
    cwd,
    env: { ...process.env, TMPDIR: SHORT_TMP },
    encoding: 'utf8',
    shell: process.platform === 'win32' && command.endsWith('.cmd'),
    timeout: CHILD_LIMIT_MS,
    killSignal: 'SIGKILL',
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe('every real way to start doctor and setup runs them', () => {
  // what the release will do: one ESM bundle per program, started with `node <dist>/<name>.js`. The folder is made when
  // these tests start and removed when they end (made while the file is collected and removed by `cleanups`, it was
  // swept away by the first test's afterEach, built into afterwards and never removed: one folder left per run).
  let dist = '';
  beforeAll(async () => {
    dist = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-bundle-'));
    for (const name of ['doctor', 'setup']) {
      await build({
        entryPoints: [path.join(SERVER, 'src', `${name}.ts`)],
        bundle: true,
        platform: 'node',
        format: 'esm',
        target: 'node24',
        outfile: path.join(dist, `${name}.js`),
        logLevel: 'silent',
        define: { 'process.env.STATFEED_VERSION': '"9.9.9"' }, // what the release build injects
      });
    }
  });
  afterAll(() => {
    if (dist) fs.rmSync(dist, { recursive: true, force: true }); // the folder beforeAll made, by its exact path
  });

  it('`npm run -s doctor -- --json`: one JSON line, exit 1 in the zero state', async () => {
    await sandbox();
    const run = start(NPM, ['run', '-s', 'doctor', '--', '--json']);
    expect(run.code).toBe(1);
    expect(run.stdout.endsWith('\n') && !run.stdout.trimEnd().includes('\n')).toBe(true);
    expect((JSON.parse(run.stdout) as { checks: unknown[] }).checks).toHaveLength(13);
  }, 60_000);

  it('`npm run doctor`: the human report (npm adds its own header lines to stdout)', async () => {
    await sandbox();
    const run = start(NPM, ['run', 'doctor']);
    expect(run.code).toBe(1);
    expect(run.stdout).toContain('Statfeed doctor ');
    expect(run.stdout).toMatch(/\d+ of 13 checks failed\./);
  }, 60_000);

  it('`npm run setup`: finds nothing in the zero state (exit 1) and reports the game once it is there (exit 0)', async () => {
    const sb = await sandbox();
    const nothing = start(NPM, ['run', 'setup']);
    expect(nothing.code).toBe(1);
    expect(nothing.stdout).toContain('Rocket League not found');
    sb.installGame();
    const found = start(NPM, ['run', 'setup']);
    expect(found.code).toBe(0);
    expect(found.stdout).toContain(`Rocket League found at: ${sb.game}`);
  }, 60_000);

  it('`npm run -s setup -- --json`: the flags reach the program through the root script, one JSON line, exit 0 once the game is there', async () => {
    const sb = await sandbox();
    sb.installGame();
    const run = start(NPM, ['run', '-s', 'setup', '--', '--json']);
    expect(run.code).toBe(0);
    expect(run.stdout.endsWith('\n') && !run.stdout.trimEnd().includes('\n')).toBe(true);
    const report = JSON.parse(run.stdout) as { ok: boolean; found: { installDir: string } };
    expect(report.ok).toBe(true);
    expect(report.found.installDir).toBe(sb.game);
  }, 60_000);

  it('`tsx server/src/doctor.ts` (the tsx command itself, not a loader)', async () => {
    await sandbox();
    const run = start(process.execPath, [TSX_CLI, path.join('server', 'src', 'doctor.ts'), '--json']);
    expect(run.code).toBe(1);
    expect((JSON.parse(run.stdout) as { ok: boolean }).ok).toBe(false);
    const setup = start(process.execPath, [TSX_CLI, path.join('server', 'src', 'setup.ts'), '--json']);
    expect(setup.code).toBe(1);
    expect((JSON.parse(setup.stdout) as { ok: boolean }).ok).toBe(false);
  }, 60_000);

  it('`node <dist>/doctor.js` and `node <dist>/setup.js`, bundled the way the release will: they run, and the injected version shows', async () => {
    const sb = await sandbox();
    sb.installGame();
    const doctor = start(process.execPath, [path.join(dist, 'doctor.js'), '--json']);
    expect(doctor.code).toBe(1); // the game is closed and nothing runs: the runtime checks fail on purpose
    const report = JSON.parse(doctor.stdout) as { version: string; checks: { id: string; ok: boolean }[] };
    expect(report.version).toBe('9.9.9');
    expect(report.checks.find((c) => c.id === 'game-install')?.ok).toBe(true);
    const setup = start(process.execPath, [path.join(dist, 'setup.js'), '--json']);
    expect(setup.code).toBe(0);
    expect((JSON.parse(setup.stdout) as { found: { installDir: string } }).found.installDir).toBe(sb.game);
  }, 60_000);

  it('`node <dist>/doctor` without the extension used to exit 0 and print nothing: now it runs', async () => {
    await sandbox();
    const run = start(process.execPath, [path.join(dist, 'doctor'), '--json']);
    expect(run.code).toBe(1);
    expect((JSON.parse(run.stdout) as { checks: unknown[] }).checks).toHaveLength(13);
  }, 60_000);
});

describe('a launch the code cannot place is refused out loud (exit 2), never a silent exit 0', () => {
  /** A launcher in another folder with the program's NAME that only loads the real file: the real file is not the entry. */
  function launcherNamed(name: 'doctor' | 'setup'): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-launcher-'));
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const launcher = path.join(dir, `${name}.mts`);
    fs.writeFileSync(launcher, `import ${JSON.stringify(pathToFileURL(path.join(SERVER, 'src', `${name}.ts`)).href)};\n`);
    return launcher;
  }

  it.each(['doctor', 'setup'] as const)('%s: a file with the program\'s name that is not the program', async (name) => {
    await sandbox();
    const launcher = launcherNamed(name);
    const run = start(process.execPath, ['--import', 'tsx', launcher, '--json'], SERVER);
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('nothing was run');
    expect(run.stderr).toContain(launcher); // what was started
    expect(run.stderr).toContain(path.join(SERVER, 'src', `${name}.ts`)); // what this code was loaded from
  }, 30_000);

  it.each(['doctor', 'setup'] as const)('%s: a launcher with ANOTHER name that imports it is just an import (quiet, as before)', async (name) => {
    await sandbox();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-launcher-'));
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const launcher = path.join(dir, 'something-else.mts');
    fs.writeFileSync(launcher, `import ${JSON.stringify(pathToFileURL(path.join(SERVER, 'src', `${name}.ts`)).href)};\nconsole.log('loaded');\n`);
    const run = start(process.execPath, ['--import', 'tsx', launcher, '--json'], SERVER);
    expect(run.code).toBe(0);
    expect(run.stdout).toBe('loaded\n');
    expect(run.stderr).toBe('');
  }, 30_000);
});
