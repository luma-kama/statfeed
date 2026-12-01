// site/deploy-out.mjs — the folder `node site/build.mjs --deploy` hands to the host.
//
// WHY: the site folder holds sources next to what it serves (build.mjs, build.test.mjs, tape-locks.mjs, src/i18n/*.mjs…), and
// uploading the folder whole served all of them as JavaScript. The deploy now uploads a SEPARATE folder
// assembled from an allowlist: only what a visitor's browser may ask for. Anything not named here is not copied, and a second,
// independent walk (`deployDirProblems`) refuses the folder if a source slipped in anyway.
//
// The edge program (`_worker.js`) is written as ONE self-contained file: the host bundles imports of a `_worker.js` only on some
// versions, and shipping `tape-gate.mjs` / `tape-locks.mjs` next to it would put those two on the public site as static files.
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, posix, relative, resolve, sep } from 'node:path';

/** Plain files of the site root that are served as they are (written by the build or kept in git). */
export const SERVED_ROOT_FILES = Object.freeze([
  'statfeed.css', 'latest.json', 'robots.txt', 'sitemap.xml', 'llms.txt',
  '_headers', '_redirects', '_routes.json',
]);

/** Media the pages may reference; copied only when some page or the stylesheet actually names the file (an orphan stays behind). */
export const MEDIA_EXT = /\.(?:jpe?g|webp|png|avif|gif|svg|ico|mp4|webm)$/i;

/** What may never reach the public folder, anywhere outside `app/` and `live/` (each has its own rule below). */
const FORBIDDEN_NAME = /(?:\.m?[jt]s|\.test\.[a-z]+|\.map|\.md|\.json5?|\.ts|\.tsx|\.ps1|\.sh|\.lock|\.toml|\.env)$/i;
// `.json` is allowed only for the two pointers named below; `.js` only for `_worker.js`.
const ALLOWED_JSON = new Set(['latest.json', '_routes.json']);

/**
 * What `app/` may hold: exactly what the web build produces (`index.html` and the hashed `assets/*.js|css|woff|woff2`). `app/` is a copy of
 * the web build's output folder, and anything else that lands there (a file from the web's public folder, a source map, a recording, a
 * note) would be served as it is. A new kind of asset is a change to this list, on purpose.
 */
export const APP_ALLOWED = Object.freeze([/^index\.html$/, /^assets\/[\w.-]+\.(?:js|css|woff2?)$/]);

/**
 * THE deploy command: the one place that names what gets uploaded and with which tool. `build.mjs --deploy` prints it, the factory's
 * babysit hands it over, the deploy notes quote it, and a test refuses any deploy command in the repo that differs (uploading `site/`
 * whole served the build sources as JavaScript). It uploads the allowlist folder, never the site folder.
 * wrangler comes from a pinned tools folder (`deploy-tools/package.json`, not part of the public export: the export is an allowlist
 * and does not list it) and `--no-install` forbids npx from fetching anything else.
 */
export const DEPLOY_OUT_REL = 'dist/site';
export const WRANGLER_VERSION = '4.153.0';
export const DEPLOY_TOOLS_REL = 'deploy-tools';
export const DEPLOY_COMMAND = `npx --no-install --prefix ${DEPLOY_TOOLS_REL} wrangler pages deploy ${DEPLOY_OUT_REL} --project-name statfeed --branch master`;
/**
 * How the tools folder gets installed: the commands the refusals below hand over. Never with the packages' install scripts — the deploy
 * needs none of them (the platform binaries come as optional packages, installed all the same; never add `--omit=optional`), and they
 * are code that would run at install time. With the folder's lockfile, `npm ci` installs exactly what it lists.
 */
export const DEPLOY_TOOLS_INSTALL = `npm install --prefix ${DEPLOY_TOOLS_REL} --ignore-scripts`;
export const DEPLOY_TOOLS_CI = `npm ci --prefix ${DEPLOY_TOOLS_REL} --ignore-scripts`;

/**
 * Why a real deploy must not go on: the wrangler that `npx --no-install --prefix deploy-tools` would run is not the pinned one. With the
 * tools folder missing or not installed, npx can fall back to a wrangler of another version found elsewhere on the machine (it runs with
 * the hosting account's token). Empty = nothing wrong. The command text does not change: only the build refuses.
 */
export function wranglerProblems(toolsDir) {
  const where = toolsDir;
  const pkgPath = join(toolsDir, 'package.json');
  if (!existsSync(pkgPath)) return [`${pkgPath} is missing: the pinned wrangler is declared there (a checkout without the deploy tools folder cannot deploy)`];
  let pin;
  try { pin = JSON.parse(readFileSync(pkgPath, 'utf8'))?.devDependencies?.wrangler; } catch { return [`${pkgPath} is not valid JSON`]; }
  const problems = [];
  if (typeof pin !== 'string' || !/^\d+\.\d+\.\d+$/.test(pin)) problems.push(`${pkgPath} must pin wrangler to an exact version (found ${JSON.stringify(pin ?? null)})`);
  else if (pin !== WRANGLER_VERSION) problems.push(`${pkgPath} pins wrangler ${pin}, but this build is written for ${WRANGLER_VERSION}: change both together`);
  const install = existsSync(join(toolsDir, 'package-lock.json')) ? DEPLOY_TOOLS_CI : DEPLOY_TOOLS_INSTALL;
  const installedPkg = join(toolsDir, 'node_modules', 'wrangler', 'package.json');
  if (!existsSync(installedPkg)) {
    problems.push(`wrangler is not installed in ${join(where, 'node_modules')}: run \`${install}\` first (without it, \`npx --no-install\` can run a wrangler of another version)`);
  } else {
    let installed;
    try { installed = JSON.parse(readFileSync(installedPkg, 'utf8'))?.version; } catch { installed = null; }
    if (installed !== pin) problems.push(`the wrangler installed in ${join(where, 'node_modules')} is ${JSON.stringify(installed ?? null)}, the pin is ${JSON.stringify(pin ?? null)}: run \`${install}\` again`);
  }
  if (!lstatSync(join(toolsDir, 'node_modules', '.bin', 'wrangler'), { throwIfNoEntry: false })) problems.push(`${join(where, 'node_modules', '.bin', 'wrangler')} is missing: npx would not find the pinned wrangler`);
  return problems;
}

/** Thrown for a bad invocation; the build turns it into exit 1. */
export class DeployOutError extends Error {}

/**
 * The bundle of `_worker.js`: tape-locks' age rule (the only part the gate needs) + tape-gate + the worker, in one module with no
 * imports. Built by slicing the three SOURCE files, so the edge and the build cannot disagree about when a recording is too old.
 */
export function bundleWorker({ worker, gate, locks }) {
  const from = locks.indexOf('export const RETENTION_DAYS');
  const to = locks.indexOf('/** Lock 6 message');
  if (from < 0 || to < from) throw new DeployOutError('site/tape-locks.mjs changed shape: cannot cut the age rule (RETENTION_DAYS … tapeAge) out of it');
  const age = locks.slice(from, to).replace(/^export /gm, '');
  const importLine = /^import [^\n]*\n/gm;
  if (!/^import \{ tapeAge \} from '\.\/tape-locks\.mjs';$/m.test(gate)) throw new DeployOutError('site/tape-gate.mjs must import exactly `tapeAge` from ./tape-locks.mjs');
  if (!/^import \{ liveGate \} from '\.\/tape-gate\.mjs';$/m.test(worker)) throw new DeployOutError('site/_worker.js must import exactly `liveGate` from ./tape-gate.mjs');
  const gateBody = gate.replace(importLine, '').replace(/^export /gm, '');
  const workerBody = worker.replace(importLine, '');
  return [
    '// _worker.js — GENERATED by site/build.mjs --deploy from site/_worker.js + site/tape-gate.mjs + the age rule of site/tape-locks.mjs.',
    '// One file, no imports: the three sources stay out of the upload. Do not edit.',
    age.trimEnd(), '', gateBody.trimEnd(), '', workerBody.trimEnd(), '',
  ].join('\n');
}

const walk = (dir, base = dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = join(dir, e.name);
  return e.isDirectory() ? walk(p, base) : [relative(base, p).split(sep).join('/')];
});

const inside = (a, b) => a === b || a.startsWith(b.endsWith(sep) ? b : b + sep);

/** `p` with every symlink of its existing part resolved; the part that does not exist yet is appended as written. */
function realish(p) {
  let cur = resolve(p);
  const rest = [];
  for (;;) {
    if (lstatSync(cur, { throwIfNoEntry: false })) break;
    const up = dirname(cur);
    if (up === cur) break;
    rest.unshift(basename(cur));
    cur = up;
  }
  let real = cur;
  try { real = realpathSync(cur); } catch { /* a dangling link or an unreadable folder: keep the path as written */ }
  return rest.length ? join(real, ...rest) : real;
}

/**
 * Refuses an `outDir` that is, contains, sits above or (through a symlink) leads into something it must never wipe. Wiping is how the
 * folder is rebuilt from zero (no orphan survives), so it is allowed in exactly two places:
 *   - the real one, `<repo>/dist/site`, byte for byte (the repository is the parent of the site folder);
 *   - a throwaway folder the caller says is a test folder (`testFolder`): strictly inside the system temp folder, and overlapping neither
 *     the site folder, the repository nor anything in `protect` (the recordings' folder: irreplaceable, unlike everything the build derives).
 * EVERY path that removes the folder goes through here, the success path and the error path alike: the error path once skipped the
 * guard, and a failed `--deploy` wiped `site/` and the recordings in `site/live/` with it.
 */
export function assertWipable(outDir, siteDir, { testFolder = false, protect = [] } = {}) {
  const out = realish(outDir);
  const site = realish(siteDir);
  const repo = dirname(site);
  const overlap = (a, b) => inside(a, b) || inside(b, a);
  if (overlap(out, site)) throw new DeployOutError(`the deploy folder ${out} overlaps the site folder ${site}`);
  for (const p of protect) {
    const real = realish(p);
    if (overlap(out, real)) throw new DeployOutError(`the deploy folder ${out} overlaps ${real}, which holds something the build must never remove`);
  }
  if (testFolder) {
    const tmp = realish(tmpdir());
    if (out === tmp || !inside(out, tmp)) throw new DeployOutError(`the deploy folder ${out} must be a folder inside the system temp folder (${tmp}) when STATFEED_SITE_OUT is used`);
    if (overlap(out, repo)) throw new DeployOutError(`the deploy folder ${out} overlaps the repository ${repo}`);
  } else if (out !== join(repo, 'dist', 'site')) {
    throw new DeployOutError(`the deploy folder must be ${join(repo, 'dist', 'site')} (got ${out}); to test, set STATFEED_WEB_DIST_TESTE=1`);
  }
}

/** Removes the deploy folder, and only if `assertWipable` allows it (throws DeployOutError, removing nothing, otherwise). */
export function removeDeployDir(outDir, siteDir, opts) {
  assertWipable(outDir, siteDir, opts);
  rmSync(outDir, { recursive: true, force: true, maxRetries: 3 });
}

/**
 * The root-relative paths ("/hud-live.jpg") that the given files of `dir` (pages and stylesheets) cite, each reference resolved from the
 * file that holds it (`../x.jpg` in `pt-br/index.html` is `/x.jpg`). A reference is a quoted attribute value (a `srcset` is split into its
 * candidates), a `url(...)` or an absolute address of the site's own host; text in an HTML comment is not a reference.
 */
export function citedPaths(dir, files) {
  const cited = new Set();
  const add = (ref, fromRel) => {
    let r = String(ref).trim();
    if (!r || /^(?:data|javascript|mailto|tel|blob):/i.test(r) || r.startsWith('#')) return;
    r = r.replace(/[?#].*$/, '');
    let path;
    if (/^(?:https?:)?\/\//i.test(r)) {
      let u;
      try { u = new URL(r, 'https://statfeed.gg'); } catch { return; }
      if (u.hostname !== 'statfeed.gg') return;
      path = u.pathname;
    } else if (r.startsWith('/')) path = r;
    else path = posix.join('/', posix.dirname(fromRel), r);
    try { path = decodeURIComponent(path); } catch { /* keep it as written */ }
    cited.add(posix.normalize(path));
  };
  for (const rel of files) {
    let text = readFileSync(join(dir, rel), 'utf8');
    if (rel.endsWith('.html')) {
      text = text.replace(/<!--[\s\S]*?-->/g, ' ');
      for (const m of text.matchAll(/\s([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        const value = m[2] ?? m[3] ?? '';
        if (/srcset$/i.test(m[1])) for (const cand of value.split(',')) add(cand.trim().split(/\s+/)[0], rel);
        else add(value, rel);
      }
      for (const m of text.matchAll(/\s([\w:.-]+)\s*=\s*([^\s"'=<>`]+)/g)) add(m[2], rel);
      for (const m of text.matchAll(/https?:\/\/statfeed\.gg(\/[^\s"'<>)\\]*)/g)) add(m[1], rel);
    }
    for (const m of text.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/g)) add(m[1] ?? m[2] ?? m[3] ?? '', rel);
  }
  return cited;
}

/**
 * Assembles `outDir` from `siteDir` by allowlist and returns the list of files it wrote (relative, sorted).
 *
 * @param {object} o
 * @param {string} o.siteDir        the site folder (generated pages live in it)
 * @param {string} o.outDir         the folder to (re)build
 * @param {string[]} o.folders      language folders that have pages ('' = the root)
 * @param {string[]} o.pages        the pages every language has
 * @param {string[]} o.enOnlyPages  pages that exist once, at the root
 * @param {string} o.liveDir        where the tapes live (only the names in `tapes` are copied, plus `latest.json`)
 * @param {string[]} o.tapes        tape files the locks accepted
 * @param {string|null} o.appDir    the HUD bundle copy, or null when there is none
 * @param {boolean} [o.testFolder]  allows a throwaway outDir (see `assertWipable`)
 * @param {string[]} [o.protect]    folders holding something irreplaceable (the recordings), which the output folder may never overlap
 */
export function buildDeployDir({ siteDir, outDir, folders, pages, enOnlyPages, liveDir, tapes, appDir, testFolder = false, protect = [] }) {
  removeDeployDir(outDir, siteDir, { testFolder, protect });
  mkdirSync(outDir, { recursive: true });
  const put = (rel, from = join(siteDir, rel)) => {
    mkdirSync(dirname(join(outDir, rel)), { recursive: true });
    cpSync(from, join(outDir, rel));
  };
  for (const folder of folders) for (const page of pages) put(folder ? `${folder}/${page}` : page);
  for (const page of enOnlyPages) put(page);
  for (const rel of SERVED_ROOT_FILES) if (existsSync(join(siteDir, rel))) put(rel);

  // media: a root file of a media type goes only if a copied page or the stylesheet cites EXACTLY that path (resolved from the file that
  // cites it): `live.jpg` is not cited by a page that cites `hud-live.jpg`, nor `x.png` by one that cites `other/x.png`
  const cited = citedPaths(outDir, walk(outDir).filter((f) => /\.(?:html|css)$/.test(f)));
  const skipped = [];
  for (const e of readdirSync(siteDir, { withFileTypes: true })) {
    if (!e.isFile() || !MEDIA_EXT.test(e.name)) continue;
    if (cited.has(`/${e.name}`)) put(e.name); else skipped.push(e.name);
  }

  // recordings: the pointer and the tapes every lock accepted (never anything else of that folder)
  mkdirSync(join(outDir, 'live'), { recursive: true });
  cpSync(join(liveDir, 'latest.json'), join(outDir, 'live', 'latest.json'));
  for (const t of tapes) cpSync(join(liveDir, t), join(outDir, 'live', t));

  if (appDir && existsSync(appDir)) cpSync(appDir, join(outDir, 'app'), { recursive: true });

  const read = (f) => readFileSync(join(siteDir, f), 'utf8');
  writeFileSync(join(outDir, '_worker.js'), bundleWorker({ worker: read('_worker.js'), gate: read('tape-gate.mjs'), locks: read('tape-locks.mjs') }));
  return { files: walk(outDir).sort(), skippedMedia: skipped.sort() };
}

/**
 * An independent look at a deploy folder: what is in it that a visitor must not be able to download. Empty = nothing wrong.
 * It trusts nothing of how the folder was assembled.
 */
export function deployDirProblems(outDir) {
  const problems = [];
  if (!existsSync(outDir) || !statSync(outDir).isDirectory()) return [`${outDir} is not a folder`];
  for (const rel of walk(outDir)) {
    const parts = rel.split('/');
    const name = parts[parts.length - 1];
    if (parts[0] === 'app') {
      const inApp = parts.slice(1).join('/');
      if (!APP_ALLOWED.some((re) => re.test(inApp)) || parts.some((p) => p.startsWith('.'))) problems.push(`app/ holds a file the web build does not produce (index.html, assets/*.js|css|woff|woff2): ${rel}`);
      continue;
    }
    if (parts[0] === 'live') {
      if (parts.length !== 2 || !(name === 'latest.json' || /^session-\d+\.ndjson$/.test(name))) problems.push(`live/ holds an entry that is not a recording or the pointer: ${rel}`);
      continue;
    }
    if (parts.includes('src') || parts.includes('node_modules') || parts.some((p) => p.startsWith('.'))) problems.push(`a source or hidden path is in the deploy folder: ${rel}`);
    if (name === '_worker.js') {
      if (parts.length !== 1) problems.push(`_worker.js outside the root: ${rel}`);
      else if (/^\s*(?:import\s|export\s+\*|export\s+\{[^}]*\}\s+from)/m.test(readFileSync(join(outDir, rel), 'utf8'))) problems.push('_worker.js imports another file (it must be one self-contained module)');
      continue;
    }
    if (/\.(?:json)$/i.test(name) && !ALLOWED_JSON.has(name)) problems.push(`a .json that is not a pointer is in the deploy folder: ${rel}`);
    else if (FORBIDDEN_NAME.test(name) && !(/\.json$/i.test(name) && ALLOWED_JSON.has(name))) problems.push(`a source/tooling file is in the deploy folder: ${rel}`);
    if (/(?:^|[-.])(?:build|canary|gate-fence|tape-gate|tape-locks|deploy-out)(?:[-.]|$)/.test(name)) problems.push(`a build tool is in the deploy folder: ${rel}`);
  }
  return problems;
}
