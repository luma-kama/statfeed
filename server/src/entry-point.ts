// server/src/entry-point.ts - "was this file started as a program, or imported?"
//
// `doctor.ts` and `setup.ts` are command-line programs AND modules the tests import: they run only when they are the
// file being started (`tsx src/doctor.ts`, `npm run doctor`, `node dist/doctor.js`). Getting that wrong in the quiet
// direction is the dangerous one: a program that decides "I was only imported", prints nothing and exits 0 reads, to
// a person or an agent, as "everything is fine". So there are THREE answers, not two:
//
//   yes      this file is the one that was started: run.
//   no       something else was started (a test runner, another program that imports us): do nothing, quietly.
//   unclear  the file started has OUR name but is not provably this file (a launcher that resolves the path another
//            way, a path that is not on disk, a bundle whose `import.meta.url` is not a file URL): the program says
//            so on stderr and exits 2. It never exits 0 having done nothing.
//
// Both sides are compared by canonical path (`realpath`, which also settles links and, on Windows, the case of the
// drive letter and of folder names); the entry may be written without its extension (`node dist/doctor`), as node
// itself accepts. What cannot be detected: a launcher that starts a DIFFERENT name and only imports us is, by
// definition, an import.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export type EntryKind = 'yes' | 'no' | 'unclear';

/** The file-system facts the decision needs; the tests swap them for a fake. */
export interface EntryIo {
  /** The canonical path of a file that exists; throws when it does not. */
  realpath(file: string): string;
  /** Windows and macOS ignore case in file names. */
  caseInsensitive: boolean;
  /** The path a module URL stands for; throws for anything that is not a file URL. */
  toPath(moduleUrl: string): string;
}

const defaultIo: EntryIo = {
  realpath: (file) => {
    try {
      return fs.realpathSync.native(file); // canonical case on Windows and macOS
    } catch {
      return fs.realpathSync(file); // throws too when the file is not there
    }
  },
  caseInsensitive: process.platform === 'win32' || process.platform === 'darwin',
  toPath: fileURLToPath,
};

// the order node (and tsx) try when a script is started without its extension
const EXTENSIONS = ['', '.js', '.mjs', '.cjs', '.ts', '.mts', '.cts'];

const fileName = (file: string): string => file.split(/[\\/]/).pop() ?? file;
const stem = (file: string, caseInsensitive: boolean): string => {
  const name = fileName(file).replace(/\.[cm]?[jt]s$/i, '');
  return caseInsensitive ? name.toLowerCase() : name;
};

/** The file node would run for `entry`: as written, or with the first extension that exists. */
function resolveEntry(entry: string, io: EntryIo): string | undefined {
  for (const extension of EXTENSIONS) {
    try {
      return io.realpath(entry + extension);
    } catch {
      // not there with this extension: try the next
    }
  }
  return undefined;
}

/** `moduleUrl` is the caller's `import.meta.url`; `entry` is the file the process was started with. */
export function entryKind(moduleUrl: string, entry: string | undefined = process.argv[1], io: EntryIo = defaultIo): EntryKind {
  if (!entry) return 'no';
  let moduleFile: string;
  try {
    moduleFile = io.toPath(moduleUrl);
  } catch {
    return 'unclear'; // no file to compare with: cannot tell started from imported
  }
  const same = (a: string, b: string): boolean => (io.caseInsensitive ? a.toLowerCase() === b.toLowerCase() : a === b);
  let moduleReal: string | undefined;
  try {
    moduleReal = io.realpath(moduleFile);
  } catch {
    moduleReal = undefined;
  }
  const entryReal = resolveEntry(entry, io);
  if (moduleReal !== undefined && entryReal !== undefined && same(moduleReal, entryReal)) return 'yes';
  // not provably the same file: if it still carries OUR name, say so instead of staying quiet
  return stem(entry, io.caseInsensitive) === stem(moduleFile, io.caseInsensitive) ? 'unclear' : 'no';
}

/** True when this file was started on purpose (kept for callers that only need the yes/no). */
export function isEntryPoint(moduleUrl: string): boolean {
  return entryKind(moduleUrl) === 'yes';
}

/** The one line a program writes to stderr (and exits 2) when `entryKind` says `unclear`. */
export function refusal(program: string, moduleUrl: string, entry: string | undefined = process.argv[1]): string {
  let moduleFile = moduleUrl;
  try {
    moduleFile = fileURLToPath(moduleUrl);
  } catch {
    // a bundle without a file URL: the URL text is all there is to show
  }
  return (
    `${program}: nothing was run. ${entry ?? '(no file)'} looks like this program, but it is not the file this code was ` +
    `loaded from (${moduleFile || 'unknown'}), so the program cannot tell it was started on purpose. ` +
    `Start it with \`node ${moduleFile || '<file>'}\` or \`npm run ${program}\`.`
  );
}
