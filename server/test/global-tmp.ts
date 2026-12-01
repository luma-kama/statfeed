// server/test/global-tmp.ts — Vitest `globalSetup` (see ../vitest.config.ts): the temp folder of the WHOLE run is one folder of its
// own, removed when the run ends.
//
// Every test that makes a temp folder makes it under `os.tmpdir()`, and a test that fails (or just forgets) leaves it there: a
// full run of this suite used to leave 270 entries in the temp folder, and the shared /tmp of a development machine held eleven
// thousand. The fix is at the root. The run gets ONE folder — `statfeed-test-run-<pid>-<random>`, born 0700 — and TMPDIR, TMP
// and TEMP point at it for the test workers (they are forked after this runs and inherit the environment) and for every child
// process the tests start. When the run ends, passed or failed, the folder is removed with `removeTree`: the owner permission
// goes back first, folder by folder, so a test that died with a folder it had closed on purpose cannot block the removal.
//
// The teardown Vitest calls only runs when the run ENDS (passed, failed or cancelled from inside). Ctrl+C and a plain `kill`
// (SIGINT, SIGTERM) are different, and measured on a real run: Vitest's own handler lets the process exit a millisecond later
// without closing anything — and the `npm` that starts it forwards the signal a second time, which, with that handler already
// spent, kills the process with no `exit` event at all. So the cleanup also runs at the FIRST signal (and on the process `exit`
// event, for every other way out): it removes the folder and leaves the process to the handler Vitest installed — which also
// puts the terminal back as it was — or ends it itself when nobody else is listening. A second signal then finds nothing left
// to clean — and one that arrives WHILE the (synchronous) removal runs is held by the handlers, which stay on until it is over
// (see `teardown`): taking them off first would give the second signal the OS default, and the process would die with the
// folder half removed.
// A run killed so hard that nothing runs (SIGKILL, SIGHUP, a crash of the runner itself) leaves exactly one folder, and its name
// says what it is and which process owned it.
//
// One exception, measured: the `tsx` command talks to its child over a Unix socket inside the temp folder, and a socket path
// longer than ~100 characters is refused (a deep TMPDIR makes `tsx` die before it runs anything), and several tests start `tsx`
// children that inherit TMPDIR. So a run folder is only made where its path stays within MAX_RUN_PATH characters; a longer temp
// folder is used as it is — what every run did before — with one warning line.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { removeTree } from './remove-tree.js';

export const RUN_FOLDER_PREFIX = 'statfeed-test-run-';

/**
 * The longest path (in characters) a run folder may have on POSIX. `tsx` adds `/tsx-<uid>/<pid>.pipe` (about 22 characters) to
 * the temp folder it inherits, and the OS refuses a socket path of ~100 or more: the same bound `entry-point.test.ts` uses when
 * it starts `tsx` itself.
 */
export const MAX_RUN_PATH = 60;

const TEMP_VARS = ['TMPDIR', 'TMP', 'TEMP'] as const;

/**
 * Does a run folder for `pid` fit under `outer` (`<outer>/statfeed-test-run-<pid>-xxxxxx`, six random characters)? Always, on
 * Windows: `tsx` talks over a named pipe there and no path-length limit applies. Pure.
 */
export function fitsUnder(outer: string, pid: number, platform: NodeJS.Platform = process.platform, maxPath: number = MAX_RUN_PATH): boolean {
  if (platform === 'win32') return true;
  return path.join(outer, `${RUN_FOLDER_PREFIX}${pid}-xxxxxx`).length <= maxPath;
}

export interface RunFolderOptions {
  /** Test seams. The folder the run folder goes under (default `os.tmpdir()`). */
  outer?: string;
  pid?: number;
  platform?: NodeJS.Platform;
  maxPath?: number;
  /** The environment whose TMPDIR/TMP/TEMP are pointed at the run folder (default `process.env`). */
  env?: NodeJS.ProcessEnv;
}

export interface RunFolder {
  /** The run folder, or `null` when the temp folder was too long to hold one (nothing was changed). */
  dir: string | null;
  /** Puts the environment back and removes the run folder. Safe to call twice; a removal that fails is a warning, never a throw. */
  teardown: () => void;
}

export function startRun(opts: RunFolderOptions = {}): RunFolder {
  const outer = opts.outer ?? os.tmpdir();
  const pid = opts.pid ?? process.pid;
  const env = opts.env ?? process.env;
  if (!fitsUnder(outer, pid, opts.platform, opts.maxPath)) {
    console.warn(
      `[statfeed tests] the temp folder (${outer}) is too long to hold a run folder: the path of tsx's socket would pass ` +
        `${opts.maxPath ?? MAX_RUN_PATH} characters. This run uses it as it is, and what its tests leave there stays.`,
    );
    return { dir: null, teardown: () => {} };
  }
  const dir = fs.mkdtempSync(path.join(outer, `${RUN_FOLDER_PREFIX}${pid}-`)); // 0700 on POSIX, whatever the umask
  const before = TEMP_VARS.map((name) => [name, env[name]] as const);
  for (const name of TEMP_VARS) env[name] = dir;
  let done = false;
  const onSignal = (signal: NodeJS.Signals): void => {
    const others = process.listenerCount(signal) - 1; // everybody but this handler (the teardown takes it off)
    run.teardown();
    // Vitest's own handler, if there is one, ends the process a moment later (and restores the terminal); if nobody else is
    // listening, do what the default would have done
    if (others === 0) process.exit(128 + (os.constants.signals[signal] ?? 0));
  };
  const run: RunFolder = {
    dir,
    teardown: () => {
      if (done) return;
      done = true;
      for (const [name, value] of before) {
        if (value === undefined) delete env[name];
        else env[name] = value;
      }
      try {
        removeTree(dir);
      } catch (err) {
        console.warn(`[statfeed tests] could not remove the run folder ${dir}: ${(err as Error).message}`);
      } finally {
        // The handlers come off only AFTER the removal, never before. `removeTree` is synchronous and, on a big folder, takes
        // hundreds of milliseconds; with the handlers already off — and nobody else listening, which is the usual state after
        // Vitest's own handler has been spent by the first signal — the OS default for SIGINT and SIGTERM (die now) is back in
        // force for that whole time, and the second signal the `npm` that started the run forwards lands in the middle of the
        // removal and kills the process with the folder half removed. While a handler is on, the signal is held by Node and
        // delivered after this synchronous code, never in the middle of it.
        process.off('exit', run.teardown);
        process.off('SIGINT', onSignal);
        process.off('SIGTERM', onSignal);
      }
    },
  };
  process.once('exit', run.teardown); // Ctrl+C / kill: see the header
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  return run;
}

/** What Vitest calls once, before the workers exist; the function it returns is called once, after the last test. */
export default function setup(): () => void {
  return startRun().teardown;
}
