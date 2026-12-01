// server/test/global-tmp.test.ts — the temp folder of a test run is one folder of its own (global-tmp.ts, wired by ../vitest.config.ts).
// Two kinds of test: the first block looks at THIS run (is the wiring real: do the workers and the children they start see the run
// folder?); the second drives `startRun` directly with a fake environment, so nothing here touches the environment of the run.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MAX_RUN_PATH, RUN_FOLDER_PREFIX, fitsUnder, startRun } from './global-tmp.js';
import { removeTree } from './remove-tree.js';

const posix = process.platform !== 'win32';
const mode = (p: string): string => (fs.statSync(p).mode & 0o777).toString(8);
const RUN_NAME = new RegExp(`^${RUN_FOLDER_PREFIX}(\\d+)-[A-Za-z0-9]{6}$`);

describe('this run: the wiring', () => {
  it('the temp folder of the run is a folder of its own named for the run and owned by the runner process (or, if the machine\'s temp folder was too long to hold one, the setup said so)', () => {
    const tmp = os.tmpdir();
    const match = RUN_NAME.exec(path.basename(tmp));
    if (!match) {
      // the only legitimate reason for no run folder: the path would have been too long for tsx's socket
      expect(fitsUnder(tmp, process.ppid)).toBe(false);
      return;
    }
    // test workers are forked from the runner (its pid is the parent's); with threads they share its pid
    expect([process.pid, process.ppid]).toContain(Number(match[1]));
    expect(fs.statSync(tmp).isDirectory()).toBe(true);
  });

  it.skipIf(!posix)('the run folder is private to the owner (0700)', () => {
    if (!RUN_NAME.test(path.basename(os.tmpdir()))) return; // see the test above
    expect(mode(os.tmpdir())).toBe('700');
  });

  it('TMPDIR, TMP and TEMP all name it, so a child process that reads any of them lands in the same place', () => {
    if (!RUN_NAME.test(path.basename(os.tmpdir()))) return;
    expect(process.env.TMPDIR).toBe(os.tmpdir());
    expect(process.env.TMP).toBe(os.tmpdir());
    expect(process.env.TEMP).toBe(os.tmpdir());
  });

  it('a child process the tests start inherits it', () => {
    // a synchronous wait: with no limit of its own a stuck child freezes the worker (sync-spawn-timeouts.test.ts)
    const child = execFileSync(process.execPath, ['-e', 'process.stdout.write(require("node:os").tmpdir())'], { env: process.env, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' });
    expect(child).toBe(os.tmpdir());
  });
});

describe('fitsUnder', () => {
  it('a run folder fits where its whole path stays within the bound — and the edge is exact (the name is 32 characters for a 7-digit pid)', () => {
    const name = `${RUN_FOLDER_PREFIX}1234567-xxxxxx`;
    expect(name).toHaveLength(32);
    const edge = MAX_RUN_PATH - name.length - 1; // the longest outer folder that still fits: outer + "/" + name = MAX_RUN_PATH
    expect(fitsUnder('/' + 'a'.repeat(edge - 1), 1234567, 'linux')).toBe(true);
    expect(fitsUnder('/' + 'a'.repeat(edge), 1234567, 'linux')).toBe(false);
  });
  it('the usual temp folders fit: /tmp and a short-named folder under it (/tmp/sfg-XXXXXX)', () => {
    expect(fitsUnder('/tmp', 1234567, 'linux')).toBe(true);
    expect(fitsUnder('/tmp/sfg-GOR1Ks', 1234567, 'linux')).toBe(true);
  });
  it('a deep one does not, and a shorter pid makes more room', () => {
    expect(fitsUnder('/tmp/claude-1000/some-project/some-session/scratchpad', 1234567, 'linux')).toBe(false);
    const outer = '/' + 'a'.repeat(27); // 28 characters
    expect(fitsUnder(outer, 1234567, 'linux')).toBe(false);
    expect(fitsUnder(outer, 12345, 'linux')).toBe(true);
  });
  it('on Windows it always fits: tsx talks over a named pipe there, with no path limit', () => {
    expect(fitsUnder('C:\\' + 'a'.repeat(200), 1234567, 'win32')).toBe(true);
  });
});

describe('startRun', () => {
  let outer: string;
  beforeEach(() => {
    outer = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-gt-'));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    removeTree(outer);
  });

  // the temp folder of the test run itself is deeper than the bound, so these tests lift it
  const lifted = { maxPath: 10_000 };

  it.skipIf(!posix)('makes the run folder directly under the outer one, named statfeed-test-run-<pid>-<random>, 0700 even under umask 0', () => {
    let before: number | undefined;
    try {
      before = process.umask(0);
    } catch {
      before = undefined; // a worker thread cannot change it
    }
    try {
      const run = startRun({ outer, pid: 4321, env: {}, ...lifted });
      expect(run.dir).not.toBeNull();
      expect(path.dirname(run.dir!)).toBe(outer);
      expect(path.basename(run.dir!)).toMatch(/^statfeed-test-run-4321-[A-Za-z0-9]{6}$/);
      expect(mode(run.dir!)).toBe('700');
      run.teardown();
    } finally {
      if (before !== undefined) process.umask(before);
    }
  });

  it('points TMPDIR, TMP and TEMP of the environment it is given at the folder, and the teardown puts every one back — an absent one is removed again', () => {
    const env: NodeJS.ProcessEnv = { TMPDIR: '/before/a', TEMP: '/before/b' }; // TMP absent
    const run = startRun({ outer, env, ...lifted });
    expect(env).toEqual({ TMPDIR: run.dir, TMP: run.dir, TEMP: run.dir });
    run.teardown();
    expect(env).toEqual({ TMPDIR: '/before/a', TEMP: '/before/b' });
    expect('TMP' in env).toBe(false);
  });

  it('the teardown removes the folder with everything in it — including folders a test closed on purpose (000, 500, 600) — and may be called twice', () => {
    const run = startRun({ outer, env: {}, ...lifted });
    for (const [name, m] of [['m000', 0o000], ['m500', 0o500], ['m600', 0o600]] as const) {
      fs.mkdirSync(path.join(run.dir!, name, 'inner'), { recursive: true });
      fs.writeFileSync(path.join(run.dir!, name, 'inner', 'file.txt'), 'x');
      if (posix) fs.chmodSync(path.join(run.dir!, name), m);
    }
    fs.writeFileSync(path.join(run.dir!, 'loose.txt'), 'y');
    run.teardown();
    expect(fs.existsSync(run.dir!)).toBe(false);
    expect(fs.existsSync(outer)).toBe(true); // the folder above is never touched
    expect(() => run.teardown()).not.toThrow();
  });

  it('two runs get two folders, and each teardown removes only its own', () => {
    const a = startRun({ outer, env: {}, ...lifted });
    const b = startRun({ outer, env: {}, ...lifted });
    expect(a.dir).not.toBe(b.dir);
    a.teardown();
    expect(fs.existsSync(a.dir!)).toBe(false);
    expect(fs.existsSync(b.dir!)).toBe(true);
    b.teardown();
    expect(fs.existsSync(b.dir!)).toBe(false);
  });

  it('the teardown takes its exit and signal handlers off again: running many runs in one process leaks no listener', () => {
    const count = (): number[] => ['exit', 'SIGINT', 'SIGTERM'].map((event) => process.listenerCount(event));
    const before = count();
    const run = startRun({ outer, env: {}, ...lifted });
    expect(count()).toEqual(before.map((n) => n + 1)); // one of each while the run folder exists
    run.teardown();
    expect(count()).toEqual(before);
  });

  it('a removal that fails is a warning that names the folder, never a throw (a teardown must not turn a green run red)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const run = startRun({ outer, env: {}, ...lifted });
    const rm = vi.spyOn(fs, 'rmSync').mockImplementation(() => {
      throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    });
    expect(() => run.teardown()).not.toThrow();
    rm.mockRestore();
    expect(warn).toHaveBeenCalledTimes(1);
    const text = String(warn.mock.calls[0][0]);
    expect(text).toContain(run.dir!);
    expect(text).toContain('EBUSY');
    expect(fs.existsSync(run.dir!)).toBe(true); // it stayed, and its name says what it is
    removeTree(run.dir!);
  });

  it('a temp folder too long to hold one is used as it is: nothing is made, the environment is untouched, and ONE warning says why', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env: NodeJS.ProcessEnv = { TMPDIR: '/long' };
    const tooLong = '/' + 'x'.repeat(80); // does not even exist: nothing may try to make a folder in it
    const run = startRun({ outer: tooLong, pid: 1234567, platform: 'linux', env });
    expect(run.dir).toBeNull();
    expect(env).toEqual({ TMPDIR: '/long' });
    expect(() => run.teardown()).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain(tooLong);
    expect(String(warn.mock.calls[0][0])).toContain(String(MAX_RUN_PATH));
  });
});

// Vitest's own handler for Ctrl+C and `kill` (SIGINT, SIGTERM) lets the process exit a millisecond later without closing anything,
// so the teardown it calls at the end of a run never runs on that path. The same cleanup is hooked on the process `exit` event.
// Each case runs in a real child process, so what is measured is what the OS and Node do, not what this test imagines.
describe('a process that ends without calling the teardown', () => {
  const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const MODULE = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'global-tmp.ts')).href;
  let outer: string;
  beforeEach(() => {
    outer = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-gt-'));
  });
  afterEach(() => {
    removeTree(outer);
  });

  /** Runs a child that starts a run folder under `outer`, leaves a closed folder in it, prints the folder, then ends the way `how` says. */
  function child(how: string): { dir: string; error: (Error & { signal?: string }) | null; stdout: string } {
    const code = `
      import fs from 'node:fs';
      import path from 'node:path';
      const { startRun } = await import(${JSON.stringify(MODULE)});
      const run = startRun({ outer: ${JSON.stringify(outer)}, env: {}, maxPath: 100000 });
      fs.mkdirSync(path.join(run.dir, 'closed', 'inner'), { recursive: true });
      fs.writeFileSync(path.join(run.dir, 'closed', 'inner', 'file.txt'), 'x');
      fs.chmodSync(path.join(run.dir, 'closed'), 0o000);
      process.stdout.write(run.dir + '\\n');
      ${how}
    `;
    let stdout = '';
    let error: (Error & { signal?: string }) | null = null;
    try {
      stdout = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
        cwd: SERVER,
        env: { PATH: process.env.PATH ?? '', HOME: os.homedir() },
        encoding: 'utf8',
        timeout: 60_000, // a synchronous wait: without its own limit a stuck child freezes the worker (sync-spawn-timeouts.test.ts)
        killSignal: 'SIGKILL',
      });
    } catch (e) {
      // a child that hit the limit is killed with SIGKILL, which is exactly what the SIGKILL case below looks for: tell them apart
      if ((e as { code?: string }).code === 'ETIMEDOUT') throw new Error(`the child did not end within 60 s: ${(e as Error).message}`);
      error = e as Error & { signal?: string };
      stdout = String((e as { stdout?: string }).stdout ?? '');
    }
    return { dir: stdout.trim().split('\n')[0], error, stdout };
  }

  it.skipIf(!posix)('process.exit() — the path Vitest takes on Ctrl+C and kill — removes the run folder, closed folders included', () => {
    const { dir, error } = child('process.exit(0);');
    expect(error).toBeNull();
    expect(path.dirname(dir)).toBe(outer);
    expect(path.basename(dir)).toMatch(RUN_NAME);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it.skipIf(!posix)('SIGTERM with nobody else listening removes the folder and ends the process the way the default would (143)', () => {
    const { dir, error } = child("process.kill(process.pid, 'SIGTERM'); await new Promise((r) => setTimeout(r, 5000));");
    expect((error as { status?: number } | null)?.status).toBe(143);
    expect(fs.existsSync(dir)).toBe(false);
  });

  // what a real run does: Vitest's handler is spent by the first signal and the process leaves a millisecond later, and the npm that
  // started it sends the signal AGAIN — with only the `exit` hook, that second signal killed the process before 'exit'. The cleanup
  // runs at the FIRST signal, and the other handler is left to run (it is the one that puts the terminal back as it was).
  it.skipIf(!posix)('two signals in a row, with a Vitest-like handler that is spent by the first: the folder is gone, the other handler got to run, the second signal ends the process', () => {
    const { dir, error, stdout } = child(`
      // like vitest's addCleanupListeners: it runs on the first signal and leaves the process a moment later
      process.once('SIGINT', () => { process.stdout.write('the other handler ran\\n'); setTimeout(() => process.exit(), 300); });
      process.kill(process.pid, 'SIGINT');
      await new Promise((r) => setTimeout(r, 50));
      process.kill(process.pid, 'SIGINT');
      await new Promise((r) => setTimeout(r, 5000));
    `);
    expect(error?.signal).toBe('SIGINT'); // nobody was left to catch the second one: the default ended the process
    expect(fs.existsSync(dir)).toBe(false);
    // the first signal found another listener, so ours removed the folder and did NOT end the process before that one ran
    expect(stdout).toContain('the other handler ran');
  });

  it.skipIf(!posix)('SIGKILL leaves exactly ONE folder, and its name says what it is and which process owned it (nothing can run after SIGKILL)', () => {
    const { dir, error } = child("process.kill(process.pid, 'SIGKILL');");
    expect(error?.signal).toBe('SIGKILL');
    expect(path.basename(dir)).toMatch(RUN_NAME);
    expect(fs.readdirSync(outer)).toEqual([path.basename(dir)]);
    expect(Number(RUN_NAME.exec(path.basename(dir))![1])).toBeGreaterThan(0); // the pid that owned it
  });
});

// The window the test above ("two signals in a row...") does not reach. There the run folder is tiny and the second signal comes
// 50 ms AFTER the removal. In a real run the folder holds whatever the suite left behind, `removeTree` is synchronous and takes
// hundreds of milliseconds on a big one, and the second signal (the `npm` that started the run forwards it at once) arrives IN
// THE MIDDLE of it. The handler of the child is registered BEFORE the run folder exists, as Vitest's is (a `process.once` in its
// reporter, cli-api `addCleanupListeners`): by the time ours runs it has been spent and nobody else is listening. With ours
// taken off before the removal, the OS default (die now) is back in force and the process dies with the folder half removed.
// The second signal is sent by this process the moment the child says the removal STARTED (it wraps `fs.rmSync`, the call that
// does the work, to write one line): on the old order the handlers are long off by then, on the right one they are still on, and
// the signal lands inside a real removal of a big folder either way. Nothing here depends on a sleep.
describe.skipIf(!posix)('a second signal in the middle of the removal of a big run folder', () => {
  const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const MODULE = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'global-tmp.ts')).href;
  const DIRS = 200;
  const FILES_PER_DIR = 100; // 20,000 files: the removal takes ~80 ms on a tmpfs, a few times that on a disk
  let outer: string;
  beforeEach(() => {
    outer = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-gt-big-'));
  });
  afterEach(() => {
    removeTree(outer);
  });

  interface Ended {
    dir: string;
    code: number | null;
    killedBy: NodeJS.Signals | null;
    stdout: string;
    stderr: string;
  }

  /** Starts the child, sends `signal` when it is ready and again the moment its removal of the run folder starts, and waits for it to end. */
  function runChild(signal: NodeJS.Signals): Promise<Ended> {
    const source = `
      import fs from 'node:fs';
      import path from 'node:path';
      // like vitest's addCleanupListeners: registered before anything else, spent by the first signal, the process leaves a moment later
      const vitestLike = () => { fs.writeSync(1, 'the other handler ran\\n'); process.exitCode = 1; setTimeout(() => process.exit(), 1); };
      process.once('SIGINT', vitestLike);
      process.once('SIGTERM', vitestLike);
      const { startRun } = await import(${JSON.stringify(MODULE)});
      const run = startRun({ outer: ${JSON.stringify(outer)}, env: {}, maxPath: 100000 });
      const realRm = fs.rmSync;
      fs.rmSync = (...args) => { fs.writeSync(1, 'removing\\n'); return realRm.apply(fs, args); }; // the removal starts: the call that does the work
      for (let d = 0; d < ${DIRS}; d++) {
        const sub = path.join(run.dir, 'd' + d);
        fs.mkdirSync(sub);
        for (let f = 0; f < ${FILES_PER_DIR}; f++) fs.writeFileSync(path.join(sub, 'f' + f), 'x');
      }
      fs.writeSync(1, 'ready ' + run.dir + '\\n');
      setInterval(() => {}, 1000); // wait for the signals
    `;
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', source], {
        cwd: SERVER,
        env: { PATH: process.env.PATH ?? '', HOME: os.homedir() },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      let sentFirst = false;
      let sentSecond = false;
      const guard = setTimeout(() => child.kill('SIGKILL'), 30_000); // only this child, by the handle this test holds
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        stdout += chunk;
        if (!sentFirst && /^ready .+\n/m.test(stdout)) {
          sentFirst = true;
          child.kill(signal);
        }
        if (sentFirst && !sentSecond && stdout.includes('removing\n')) {
          sentSecond = true;
          child.kill(signal);
        }
      });
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk: string) => {
        stderr += chunk;
      });
      child.on('error', (err) => {
        clearTimeout(guard);
        reject(err);
      });
      child.on('close', (code, killedBy) => {
        clearTimeout(guard);
        const ready = /^ready (.+)$/m.exec(stdout);
        if (!ready) reject(new Error(`the child never got ready (code ${code}, signal ${killedBy}): ${stderr || stdout}`));
        else resolve({ dir: ready[1], code, killedBy, stdout, stderr });
      });
    });
  }

  it.each(['SIGINT', 'SIGTERM'] as const)(
    '%s, then the same again in the middle of the removal: the folder is removed whole, and the process ends the way the first one asked',
    async (signal) => {
      const { dir, code, killedBy, stdout } = await runChild(signal);
      expect(stdout).toContain('the other handler ran'); // the Vitest-like handler ran first, and was spent
      expect(killedBy, 'the second signal must not reach the OS default').toBeNull();
      expect(code).toBe(128 + os.constants.signals[signal]); // 130 for SIGINT, 143 for SIGTERM: ended by ours, once the folder was gone
      expect(fs.existsSync(dir)).toBe(false);
      expect(fs.readdirSync(outer)).toEqual([]); // not even a half-removed run folder
    },
    60_000,
  );
});
