// server/test/sync-spawn-timeouts.test.ts - a test that waits for a child with a SYNCHRONOUS call carries a time limit of its own.
//
// spawnSync / execFileSync / execSync block the event loop of the worker that runs the test. Vitest's per-test time limit is a timer
// in that same loop, so it cannot fire until the call returns: a child that never ends is a run that never ends, and on CI that is a
// step that sits for hours without a line of log (a CI run of `npm test` once sat for 50 minutes, and the runner never sent its
// log). A `timeout` on the call turns "never" into a failure that names the child.
//
// WHAT THIS RULE COVERS. A call to `spawnSync`, `execFileSync` or `execSync` - written bare, as a member (`cp.spawnSync`), or under
// the name an `import { spawnSync as run } from 'node:child_process'` gave it - in the files of ROOTS below: everything in
// server/test, the `*.test.*` files of web/src, of web/ (top level) and of shared, and `site/*.test.mjs` (top level only: the
// recording of the owner lives in site/live, and no folder of site/ is ever entered). The call must have, among its arguments, an
// object literal with a `timeout` key whose value is a real limit (not 0, undefined, null, false, void 0 or a negative number) and
// no spread AFTER the key (a later spread can put it back to nothing). The files are read with the TypeScript parser, so a comment
// or a string that mentions a call is not a call. In the maintainer's repository the rule also reads scripts/factory/*.mjs, but
// there it only COUNTS: those tools have unbounded calls today (their suites run under the per-suite limit of testes-fabrica.mjs),
// the number is written down below and may only go down, and testes-fabrica.mjs itself - the runner that bounds every suite -
// must have none.
//
// WHAT IT DOES NOT COVER (so that nobody reads more into a green run than is there): a call made through a wrapper is judged where
// the wrapper makes it (`spawnChecked` in site/build.test.mjs), not where the wrapper is used; `cp['spawnSync'](...)`; `.call` and
// `.apply`; an alias made by destructuring (`const { spawnSync: run } = require(...)`) or by assignment (`const run = spawnSync`);
// other libraries (cross-spawn, execa); options that are not an object literal in the call itself (a variable, or only a spread);
// a `timeout` whose value is an expression that comes out empty at run time (`process.env.X`); a child awaited asynchronously
// (`spawn` and a promise: Vitest's timer CAN fire there); and every file outside ROOTS (for example scripts/ outside scripts/factory,
// installer/ and worker/).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { removeTree } from './remove-tree.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(here, '..');
const REPO = path.join(SERVER, '..');

const SYNC_CALLS = new Set(['spawnSync', 'execFileSync', 'execSync']);
const CHILD_PROCESS_MODULES = new Set(['node:child_process', 'child_process']);

export interface UnboundedCall {
  line: number;
  call: string;
}

/** The names `import { spawnSync as run } from 'node:child_process'` gave to the three calls in `source` (`run`, here). */
function importedAs(source: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    if (!CHILD_PROCESS_MODULES.has(statement.moduleSpecifier.text)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      if (element.propertyName && SYNC_CALLS.has(element.propertyName.text)) names.add(element.name.text);
    }
  }
  return names;
}

/**
 * Is the value of a `timeout` key a limit? A number above zero, or anything a parser cannot evaluate (a name, a property, a
 * product): those are taken at their word. Not 0 (which Node reads as "wait for ever"), undefined, null, false, void 0 or a negative.
 */
function isRealLimit(value: ts.Expression): boolean {
  let v = value;
  while (ts.isParenthesizedExpression(v) || ts.isAsExpression(v) || ts.isNonNullExpression(v) || ts.isSatisfiesExpression(v) || ts.isTypeAssertionExpression(v)) v = v.expression;
  if (ts.isNumericLiteral(v)) return Number(v.text.replace(/_/g, '')) > 0;
  if (v.kind === ts.SyntaxKind.NullKeyword || v.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isIdentifier(v) && v.text === 'undefined') return false;
  if (ts.isVoidExpression(v)) return false;
  if (ts.isPrefixUnaryExpression(v) && v.operator === ts.SyntaxKind.MinusToken) return false;
  return true;
}

/** Does this argument carry a limit: an object literal with a `timeout` key that is a real limit and is not undone by a later spread? */
function carriesLimit(arg: ts.Expression): boolean {
  if (!ts.isObjectLiteralExpression(arg)) return false;
  const properties = arg.properties;
  let at = -1;
  properties.forEach((p, i) => {
    if ((ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === 'timeout') at = i;
  });
  if (at < 0) return false;
  if (properties.slice(at + 1).some((p) => ts.isSpreadAssignment(p))) return false; // a later spread can put the key back to nothing
  const key = properties[at];
  return ts.isPropertyAssignment(key) ? isRealLimit(key.initializer) : true; // `{ timeout }` is taken at its word
}

/** The synchronous child-process calls in `text` whose own options do not carry a limit. Pure. */
export function unboundedSyncSpawns(fileName: string, text: string): UnboundedCall[] {
  const kind = /\.(mjs|js)$/.test(fileName) ? ts.ScriptKind.JS : /\.tsx$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, kind);
  const renamed = importedAs(source);
  const found: UnboundedCall[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      // a renamed import is followed only where it is called by its own name (`run(...)`, not `other.run(...)`)
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
      const isSyncCall = SYNC_CALLS.has(name) || (ts.isIdentifier(callee) && renamed.has(callee.text));
      if (isSyncCall && !node.arguments.some(carriesLimit)) {
        found.push({ line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, call: name });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/**
 * Where this rule looks, relative to the root of the repository. EXPLICIT, so that a folder that is not a place for tests is never
 * entered: `site/` is read at its top level only (`site/*.test.mjs`), because `site/live/` holds the recording of the owner on a
 * machine that has one, and no test of this repository lists it or opens it (`site/build.test.mjs` gives every build a folder of its
 * own for that reason). `deep` = the whole tree under the folder; otherwise the files directly in it.
 */
interface Root {
  dir: string;
  deep: boolean;
  name: RegExp;
  /** Counted, not enforced: see FACTORY_UNBOUNDED_TODAY. */
  counted?: boolean;
}
export const ROOTS: Root[] = [
  { dir: 'server/test', deep: true, name: /\.(ts|tsx|mjs)$/ }, // helpers and fixtures too
  { dir: 'web/src', deep: true, name: /\.test\.(ts|tsx|mjs)$/ },
  { dir: 'web', deep: false, name: /\.test\.(ts|tsx|mjs)$/ },
  { dir: 'shared', deep: true, name: /\.test\.(ts|tsx|mjs)$/ },
  { dir: 'site', deep: false, name: /\.test\.mjs$/ },
  { dir: 'scripts/factory', deep: false, name: /\.mjs$/, counted: true }, // the maintainer's repository only; absent elsewhere
];

/** Folders that hold copies or build output, left out of a deep root. */
const SKIPPED = new Set(['node_modules', 'dist', '.git']);

function listFiles(dir: string, root: Root): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIPPED.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (root.deep) out.push(...listFiles(full, root));
    } else if (root.name.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const relative = (repo: string, file: string): string => path.relative(repo, file).split(path.sep).join('/');

export interface Scan {
  files: string[];
  /** `path:line call()` of each synchronous child call without a limit, in the files that are enforced. */
  missing: string[];
  /** In the files that are only counted: how many calls have no limit, by file. */
  counted: Record<string, number>;
}

/** Reads the files of `repo` and reports each synchronous child call that has no limit. Nothing outside ROOTS is listed. */
export function scanRepo(repo: string): Scan {
  const files: string[] = [];
  const missing: string[] = [];
  const counted: Record<string, number> = {};
  for (const root of ROOTS) {
    for (const file of listFiles(path.join(repo, root.dir), root)) {
      files.push(file);
      const calls = unboundedSyncSpawns(file, fs.readFileSync(file, 'utf8'));
      if (root.counted) {
        if (calls.length) counted[relative(repo, file)] = calls.length;
      } else {
        missing.push(...calls.map((c) => `${relative(repo, file)}:${c.line} ${c.call}()`));
      }
    }
  }
  return { files: files.sort(), missing, counted };
}

/**
 * How many synchronous child calls in scripts/factory/*.mjs have no limit today (the maintainer's tools and the suites of their own
 * test). They are not paid down here: those suites run under the per-suite limit of testes-fabrica.mjs, and editing this many calls
 * in the gate, the hooks and the export tool is not a change to make under a rule about tests. The number may only go down - when a
 * call gets its limit, lower it - and a NEW unbounded call fails the test: bound it.
 */
export const FACTORY_UNBOUNDED_TODAY = 76;

describe('the ruler itself (it reads calls, not words)', () => {
  it('a call with no options, with options that lack the limit, or with options it cannot see is missing the limit', () => {
    const bare = `import { spawnSync } from 'node:child_process';\nspawnSync('a', ['b']);\n`;
    const noLimit = `import { execFileSync } from 'node:child_process';\n\nexecFileSync('a', ['b'], { cwd: '/', encoding: 'utf8' });\n`;
    const opaque = `const opts = { timeout: 5 };\nspawnSync('a', ['b'], opts);\nspawnSync('a', ['b'], { ...opts });\n`;
    expect(unboundedSyncSpawns('bare.ts', bare)).toEqual([{ line: 2, call: 'spawnSync' }]);
    expect(unboundedSyncSpawns('no-limit.ts', noLimit)).toEqual([{ line: 3, call: 'execFileSync' }]);
    expect(unboundedSyncSpawns('opaque.ts', opaque).map((c) => c.line)).toEqual([2, 3]);
  });

  it('a call whose own options carry the limit is fine - written out, shorthand or as a quoted key', () => {
    const fine = [
      `spawnSync('a', [], { timeout: 1000 });`,
      `const timeout = 5; execSync('a', { timeout });`,
      `execFileSync('a', [], { 'timeout': 9, cwd: '/' });`,
      `cp.spawnSync('a', [], { encoding: 'utf8', timeout: 1 });`,
    ].join('\n');
    expect(unboundedSyncSpawns('fine.ts', fine)).toEqual([]);
  });

  it('the member form (child_process.spawnSync) is a call too', () => {
    expect(unboundedSyncSpawns('member.ts', `import cp from 'node:child_process';\ncp.spawnSync('a', []);\n`)).toEqual([{ line: 2, call: 'spawnSync' }]);
    expect(unboundedSyncSpawns('member.ts', `child_process.execSync('a');`)).toEqual([{ line: 1, call: 'execSync' }]);
  });

  it('a mention in a comment or in a string is not a call; neither is the asynchronous spawn, which Vitest can time out', () => {
    const words = [
      `// spawnSync('a') would block`,
      `/* execFileSync('a', [], {}) */`,
      `const text = "spawnSync('a')";`,
      'const t = `execSync(${x})`;',
      `spawn('a', []);`,
      `execFile('a', [], () => {});`,
    ].join('\n');
    expect(unboundedSyncSpawns('words.ts', words)).toEqual([]);
  });

  it('reads .mjs too (the site test is plain node)', () => {
    expect(unboundedSyncSpawns('site.mjs', `import { spawnSync } from 'node:child_process';\nconst r = spawnSync(process.execPath, ['x.mjs'], { encoding: 'utf8' });\n`)).toEqual([
      { line: 2, call: 'spawnSync' },
    ]);
  });
});

describe('the ruler itself: the holes it closes', () => {
  const one = (value: string): number => unboundedSyncSpawns('limit.ts', `spawnSync('a', [], { timeout: ${value} });`).length;

  it('a limit of 0, undefined, null, false, void 0 or a negative number is no limit - Node reads each as "wait for ever"', () => {
    for (const value of ['0', '0.0', '0_0', '0x0', '-1', '-0', 'undefined', 'null', 'false', 'void 0', '(0)', '(undefined)', '0 as number', 'undefined as unknown as number']) {
      expect(one(value), `timeout: ${value}`).toBe(1);
    }
  });

  it('a number above zero, or a name or an expression the parser cannot evaluate, is taken as a limit', () => {
    for (const value of ['1', '120_000', '0x10', '1e3', '60 * 1000', 'LIMIT', 'limits.child', 'Number(process.env.X) || 5000', '(5)', '5 as number', '+5']) {
      expect(one(value), `timeout: ${value}`).toBe(0);
    }
    expect(unboundedSyncSpawns('shorthand.ts', `const timeout = 5; spawnSync('a', [], { timeout });`)).toEqual([]);
  });

  it('a spread AFTER the key can put it back to nothing, so it does not count; before the key it cannot', () => {
    expect(unboundedSyncSpawns('after.ts', `spawnSync('a', [], { timeout: 5, ...options });`)).toHaveLength(1);
    expect(unboundedSyncSpawns('after.ts', `spawnSync('a', [], { timeout: 5, killSignal: 'SIGKILL', ...options, cwd: '/' });`)).toHaveLength(1);
    expect(unboundedSyncSpawns('before.ts', `spawnSync('a', [], { ...options, timeout: 5 });`)).toEqual([]);
    expect(unboundedSyncSpawns('before.ts', `spawnSync('a', [], { ...base, ...more, timeout: 5, cwd: '/' });`)).toEqual([]);
    // two keys: the last one wins in JavaScript, and it is the one that counts
    expect(unboundedSyncSpawns('twice.ts', `spawnSync('a', [], { timeout: 5, timeout: 0 });`)).toHaveLength(1);
  });

  it('a renamed import is followed - by its own name, and only in a file that renamed it', () => {
    const renamed = [
      `import { spawnSync as run, execSync, execFileSync as file } from 'node:child_process';`,
      `run('a');`,
      `run('a', [], { timeout: 5 });`,
      `file('b', []);`,
      `execSync('c');`,
      `other.run('d');`,
    ].join('\n');
    expect(unboundedSyncSpawns('renamed.ts', renamed)).toEqual([
      { line: 2, call: 'run' },
      { line: 4, call: 'file' },
      { line: 5, call: 'execSync' },
    ]);
    expect(unboundedSyncSpawns('plain.ts', `function run() {}\nrun('a');\n`)).toEqual([]);
    expect(unboundedSyncSpawns('other-module.ts', `import { spawnSync as run } from 'some-other-module';\nrun('a');\n`)).toEqual([]);
    expect(unboundedSyncSpawns('bare-module.ts', `import { spawnSync as run } from 'child_process';\nrun('a');\n`)).toHaveLength(1);
  });
});

describe('what the rule reads', () => {
  let fake = '';
  afterEach(() => {
    vi.restoreAllMocks();
    if (fake) removeTree(fake);
    fake = '';
  });
  const put = (name: string, text = ''): void => {
    fs.mkdirSync(path.dirname(path.join(fake, name)), { recursive: true });
    fs.writeFileSync(path.join(fake, name), text);
  };
  const bad = `import { spawnSync } from 'node:child_process';\nspawnSync('x');\n`;

  it('never lists or opens site/live - nor any other folder of site/ - and reads only the tests at the top of site/', () => {
    fake = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-walk-'));
    put('site/build.test.mjs', bad); // read: a test at the top of site/
    put('site/notes.txt');
    put('site/live/SENTINEL.test.mjs', bad); // would be reported if it were ever read
    put('site/live/session-1.ndjson', '{}');
    put('site/app/inner.test.mjs', bad); // a folder of site/ that is not a place for tests
    put('server/test/a.test.ts', bad);
    put('server/test/fixtures/b.ts');
    put('server/test/node_modules/pkg/index.mjs', bad); // copies and build output inside a deep root are skipped
    put('web/src/hud/c.test.tsx');
    put('web/src/dist/z.test.ts', bad);
    put('web/vite.config.test.ts');
    put('web/dist/d.test.ts', bad); // not a root, and a folder: web/ is read at its top level only
    put('shared/.git/x.test.ts', bad);
    put('scripts/factory/f.mjs', bad); // counted, not enforced
    put('scripts/factory/g.test.mjs', bad);
    put('scripts/factory/sub/h.mjs', bad); // scripts/factory is read at its top level only
    put('scripts/factory/notes.md');
    put('scripts/e.test.mjs', bad); // not a root

    // every path the scan hands to the file system, as a real spy on the module the scan calls
    const touched: string[] = [];
    for (const name of ['readdirSync', 'readFileSync', 'existsSync', 'statSync', 'lstatSync', 'opendirSync', 'accessSync', 'openSync'] as const) {
      const real = fs[name] as (...args: unknown[]) => unknown;
      vi.spyOn(fs, name as never).mockImplementation(((...args: unknown[]) => {
        touched.push(String(args[0]));
        return real(...args);
      }) as never);
    }
    const scan = scanRepo(fake);
    vi.restoreAllMocks();

    expect(scan.files.map((f) => relative(fake, f))).toEqual([
      'scripts/factory/f.mjs',
      'scripts/factory/g.test.mjs',
      'server/test/a.test.ts',
      'server/test/fixtures/b.ts',
      'site/build.test.mjs',
      'web/src/hud/c.test.tsx',
      'web/vite.config.test.ts',
    ]);
    expect(scan.missing).toEqual(['server/test/a.test.ts:2 spawnSync()', 'site/build.test.mjs:2 spawnSync()']);
    expect(scan.counted).toEqual({ 'scripts/factory/f.mjs': 1, 'scripts/factory/g.test.mjs': 1 });
    const seen = touched.map((p) => p.split(path.sep).join('/'));
    expect(seen, 'the spy saw nothing: the check below would prove nothing').toContain(`${fake.split(path.sep).join('/')}/site`);
    expect(seen.filter((p) => /\/site\/(live|app)(\/|$)/.test(p)), 'a folder under site/ was listed or opened').toEqual([]);
  });
});

describe('every synchronous child in a test of this repository has a time limit', () => {
  // read when a case needs it, never while the file is collected: a run that filters the cases reads nothing of the repository
  let cached: Scan | undefined;
  const scan = (): Scan => (cached ??= scanRepo(REPO));

  it('looks at the files that matter (a renamed folder must not make the rule pass on nothing)', () => {
    const { files } = scan();
    const names = files.map((f) => relative(REPO, f));
    expect(names).toContain('site/build.test.mjs');
    expect(names).toContain('server/test/entry-point.test.ts');
    expect(names).toContain('server/test/global-tmp.test.ts');
    expect(files.length).toBeGreaterThan(100);
  });

  it('sees the calls it is meant to bound (an empty scan proves nothing)', () => {
    const seen = scan().files.filter((f) => /spawnSync|execFileSync|execSync/.test(fs.readFileSync(f, 'utf8')));
    expect(seen.length).toBeGreaterThanOrEqual(8);
  });

  it('none is missing the limit', () => {
    expect(scan().missing, 'add `timeout` (and `killSignal`) to the options of each call listed').toEqual([]);
  });
});

const MAINTAINER = fs.existsSync(path.join(REPO, 'scripts', 'factory', 'testes-fabrica.mjs'));

describe('scripts/factory (the maintainer repository only)', () => {
  let cached: Scan | undefined;
  const scan = (): Scan => (cached ??= scanRepo(REPO));

  it.runIf(MAINTAINER)('the runner that bounds every suite has no unbounded call of its own', () => {
    expect(scan().counted['scripts/factory/testes-fabrica.mjs'] ?? 0).toBe(0);
  });

  it.runIf(MAINTAINER)('the number of calls without a limit is the one written down - it only goes down', () => {
    const counted = scan().counted;
    const total = Object.values(counted).reduce((sum, n) => sum + n, 0);
    expect(total, `${JSON.stringify(counted)}\nbound the new call, or lower FACTORY_UNBOUNDED_TODAY if one was bounded`).toBe(FACTORY_UNBOUNDED_TODAY);
  });
});

describe('the wrapper of the site test really gives up', () => {
  it('site/build.test.mjs, given 1 ms for each child, exits 1 within seconds and names the child it killed (it used to wait for ever)', () => {
    const started = Date.now();
    const r = spawnSync(process.execPath, [path.join(REPO, 'site', 'build.test.mjs')], {
      cwd: REPO,
      env: { ...process.env, STATFEED_TEST_CHILD_LIMIT_MS: '1' },
      encoding: 'utf8',
      timeout: 120_000,
      killSignal: 'SIGKILL',
    });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(1);
    expect(r.stderr).toMatch(/a child did not end within 0\.001 s and was killed: .*build\.mjs --deploy/);
    expect(Date.now() - started).toBeLessThan(60_000);
  }, 130_000);
});
