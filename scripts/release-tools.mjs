// scripts/release-tools.mjs — the checkable parts of the Windows release, shared by scripts/build-release.mjs and the
// publish job in .github/workflows/ci.yml.
//
// The rule of this file: the functions take bytes, text and paths and return values. They never download anything
// and never start a process, so every rule below runs in the tests on any OS (scripts/release-tools.test.mjs). The
// network and the Windows-only steps (Authenticode, tar.exe) stay in build-release.mjs, thin, around these.
//
// CLI:
//   node scripts/release-tools.mjs installer --template scripts/install.ps1 --version 0.2.0 \
//     --zip-url https://github.com/<owner>/<repo>/releases/download/v0.2.0/Statfeed-0.2.0-win-x64.zip --sha256 <hex> --out <file>
//       writes the release copy of install.ps1, with the version, the ZIP address and its SHA-256 fixed inside.
//   node scripts/release-tools.mjs sha256 <file>
//       prints the SHA-256 of ONE file: 64 lowercase hex digits and a newline, nothing else. The publish job feeds it to
//       `installer --sha256`, so no system `sha256sum` (whose output format varies between coreutils builds) is parsed.
//   node scripts/release-tools.mjs sha256sums <file>...
//       prints SHA256SUMS lines (`<hex>  <name>`, sorted by name) — the format `sha256sum -c` reads.
//   node scripts/release-tools.mjs notices --out <file> [--node-license <file> --node-version <x.y.z>]
//       bundles the server (esbuild, in memory, the release options) and the web (vite, in memory, the project config),
//       lists the packages that end up in those bundles plus the native addon, and writes THIRD-PARTY-NOTICES.txt.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXACT_VERSION = /^\d+\.\d+\.\d+$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;

// --------------------------------------------------------------------------------------- the official node.exe
/** The names of the official Windows x64 build of Node.js `version` on nodejs.org. */
export function nodeDist(version) {
  if (!EXACT_VERSION.test(String(version))) throw new Error(`Node.js version must be exact (x.y.z), got "${version}"`);
  const folder = `node-v${version}-win-x64`;
  return { folder, zip: `${folder}.zip`, base: `https://nodejs.org/dist/v${version}/`, shasums: 'SHASUMS256.txt' };
}

/**
 * SHASUMS256.txt → Map(file name → sha256). Strict on purpose: a line that is not `<64 hex>  <name>` or a name listed
 * twice makes the whole file untrusted, instead of being skipped.
 */
export function parseShasums(text) {
  const map = new Map();
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^([0-9a-fA-F]{64}) [ *](\S.*)$/);
    if (!m) throw new Error(`SHASUMS256.txt: unexpected line "${line.slice(0, 80)}"`);
    const name = m[2].trim();
    if (map.has(name)) throw new Error(`SHASUMS256.txt: ${name} is listed twice`);
    map.set(name, m[1].toLowerCase());
  }
  return map;
}

/** Throws unless `zipSha256` is the hash SHASUMS256.txt lists for the official ZIP of `version`. */
export function checkOfficialNode({ shasumsText, version, zipSha256 }) {
  const { zip } = nodeDist(version);
  const expected = parseShasums(shasumsText).get(zip);
  if (!expected) throw new Error(`SHASUMS256.txt does not list ${zip}`);
  if (String(zipSha256).toLowerCase() !== expected) {
    throw new Error(`${zip}: SHA-256 ${zipSha256} does not match SHASUMS256.txt (${expected}) — the download is not the official build`);
  }
  return expected;
}

/**
 * The Node.js the release ships, PINNED in the repository next to NODE_VERSION (.github/workflows/ci.yml env): the exact
 * version and the SHA-256 of its official Windows ZIP. The pin is the independent anchor — reviewed in a pull request,
 * not fetched from the server the build downloads from; SHASUMS256.txt becomes the second opinion. Throws on a missing or
 * malformed line.
 */
export function nodePinFromCi(ciText) {
  const version = String(ciText).match(/^ {2}NODE_VERSION: "([^"]*)"\s*$/m)?.[1];
  const zipSha256 = String(ciText).match(/^ {2}NODE_WIN_X64_ZIP_SHA256: "([^"]*)"\s*$/m)?.[1];
  if (!EXACT_VERSION.test(String(version))) throw new Error(`ci.yml: NODE_VERSION must be exact (x.y.z), got "${version}"`);
  if (!SHA256_HEX.test(String(zipSha256))) throw new Error(`ci.yml: NODE_WIN_X64_ZIP_SHA256 must be 64 lowercase hex characters, got "${zipSha256}"`);
  return { version, zipSha256 };
}

/**
 * The downloaded (or offline) ZIP against the pin FIRST, then against SHASUMS256.txt: both must agree, and both must be
 * the bytes in hand. A nodejs.org that served another ZIP with a matching SHASUMS line still fails here.
 */
export function checkPinnedNode({ zipSha256, pin, shasumsText }) {
  if (String(zipSha256).toLowerCase() !== pin.zipSha256) {
    throw new Error(`${nodeDist(pin.version).zip}: SHA-256 ${zipSha256} is not the one pinned in ci.yml (${pin.zipSha256}) — not the reviewed build`);
  }
  return checkOfficialNode({ shasumsText, version: pin.version, zipSha256 });
}

/**
 * The Authenticode verdict on node.exe, from what `Get-AuthenticodeSignature` reports: the signature must be valid AND
 * made by the OpenJS Foundation (the publisher of the official Windows builds). A valid signature by anyone else is
 * not ours to ship.
 */
export function checkNodeSignature({ status, subject }) {
  if (status !== 'Valid') throw new Error(`node.exe: Authenticode status is "${status}", expected "Valid"`);
  if (!/(?:^|,\s*)O=OpenJS Foundation(?:,|$)/.test(String(subject))) {
    throw new Error(`node.exe: signed by "${subject}", expected the OpenJS Foundation`);
  }
}

/**
 * The environment for the Windows PowerShell (powershell.exe, 5.1) the build starts to read that signature: `env` as it is,
 * except PSModulePath, which becomes that PowerShell's own module folder - `$PSHOME\Modules`, next to the executable.
 *
 * PowerShell 7 (pwsh) puts ITS module folders first in PSModulePath, and every process it starts inherits that value. pwsh
 * corrects it only for a powershell.exe it starts itself; a Windows PowerShell started further down - pwsh, then npm, node and
 * powershell.exe, which is how the release job runs the build - finds pwsh's copy of Microsoft.PowerShell.Security first,
 * cannot load it, and reports Get-AuthenticodeSignature as not found (about_PSModulePath, "Starting Windows PowerShell from
 * PowerShell 7"). Windows PowerShell completes it at startup with its AllUsers folder (and its CurrentUser one, unless the
 * user has a PSModulePath of their own); nothing the build inherited is passed on. Every spelling of the name goes: Windows
 * reads names without case, and node's spawn keeps only the first of two spellings in sorted order.
 */
export function windowsPowerShellEnv(env, powershellExe) {
  const exe = String(powershellExe);
  if (!path.win32.isAbsolute(exe) || !/\\WindowsPowerShell\\v1\.0\\powershell\.exe$/i.test(exe)) {
    throw new Error(`not Windows PowerShell by its full path: "${exe}" (expected <Windows>\\System32\\WindowsPowerShell\\v1.0\\powershell.exe)`);
  }
  const out = {};
  for (const [name, value] of Object.entries(env)) if (name.toUpperCase() !== 'PSMODULEPATH') out[name] = value;
  out.PSModulePath = path.win32.join(path.win32.dirname(exe), 'Modules');
  return out;
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

// --------------------------------------------------------------------------------------- what is in the bundles
/**
 * A module id (an absolute or relative file path, as esbuild and vite report them) → the package directory it comes
 * from, or null when it is not inside a node_modules folder. The LAST node_modules segment wins: a nested copy is its
 * own package. Virtual ids (`\0…`, `vite/…` helpers without a file) are not packages and return null.
 */
export function packageDirOf(id) {
  const p = String(id).replace(/\\/g, '/').replace(/[?#].*$/, '');
  if (p.startsWith('\0')) return null;
  const i = p.lastIndexOf('/node_modules/');
  let start;
  if (i !== -1) start = i + '/node_modules/'.length;
  else if (p.startsWith('node_modules/')) start = 'node_modules/'.length;
  else return null;
  const rest = p.slice(start).split('/');
  const n = rest[0].startsWith('@') ? 2 : 1;
  // the id has to go INTO the package (a file in it): `node_modules/x` alone, or `@scope/` alone, is not a module
  if (rest.length <= n || !rest[0] || !rest[n - 1]) return null;
  return p.slice(0, start) + rest.slice(0, n).join('/');
}

const LICENSE_FILE = /^(?:licen[cs]e|copying)(?:[-_.](?:md|txt|mit|apache|bsd))?$/i;

// The two short permissive licenses whose text is fixed except for the copyright line. A package that declares one of
// them but ships no license file (abstract-logging 2.0.1 is one: no file in the package, none upstream) gets the
// standard text with the author its package.json names — marked as such in the notice. Any other license without a
// file stays fail-closed (noticesText refuses it).
const STANDARD_TEXT = {
  MIT: (who) => `MIT License\n\nCopyright (c) ${who}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the "Software"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.`,
  ISC: (who) => `ISC License\n\nCopyright (c) ${who}\n\nPermission to use, copy, modify, and/or distribute this software for any\npurpose with or without fee is hereby granted, provided that the above\ncopyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES\nWITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF\nMERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR\nANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES\nWHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN\nACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF\nOR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`,
};
// package.json `author` → the holder's name only ("Name <mail> (url)" and {name, email} forms)
const authorName = (a) => (typeof a === 'string' ? a : a?.name ?? '').replace(/<[^>]*>|\([^)]*\)/g, '').trim();
// Apache-2.0 §4(d): a NOTICE file that ships with a work goes along with every redistribution of it
const NOTICE_FILE = /^notice(?:\.(?:md|txt))?$/i;
// the license link a package's README gives, when it ships no license file (`[MIT License](http://…)`)
function readmeLicenseLink(dir) {
  for (const f of fs.readdirSync(dir).filter((x) => /^readme(?:\.\w+)?$/i.test(x)).sort()) {
    const m = fs.readFileSync(path.join(dir, f), 'utf8').match(/\[[^\]]*licen[cs]e[^\]]*\]\((https?:\/\/[^)\s]+)\)/i);
    if (m) return m[1];
  }
  return null;
}

/** A package directory → what the notices need from it. `licenseText` is null when there is no usable license text. */
export function readPackage(dir) {
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const files = fs.readdirSync(dir).filter((f) => LICENSE_FILE.test(f)).sort();
  const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  const license = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type ?? (Array.isArray(pkg.licenses) ? pkg.licenses.map((l) => l.type).join(' OR ') : null);
  let licenseText = files.length ? files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8').trimEnd()).join('\n\n') : null;
  let note = null;
  if (!licenseText && STANDARD_TEXT[license] && authorName(pkg.author)) {
    licenseText = STANDARD_TEXT[license](authorName(pkg.author));
    const link = readmeLicenseLink(dir);
    note = `the package ships no license file: the standard ${license} text, with the author its package.json names${link ? `; its Readme links the license at ${link}` : ''}`;
  }
  const notices = fs.readdirSync(dir).filter((f) => NOTICE_FILE.test(f)).sort();
  const noticeText = notices.length ? notices.map((f) => fs.readFileSync(path.join(dir, f), 'utf8').trimEnd()).join('\n\n') : null;
  return { name: pkg.name, version: pkg.version, license: license ?? 'UNKNOWN', repository: repo ?? null, licenseText, note, noticeText };
}

/** Module ids → the distinct package directories, resolved against `root`, in a stable order. */
export function packagesOf(ids, root = ROOT) {
  const dirs = new Set();
  for (const id of ids) {
    const d = packageDirOf(id);
    if (d) dirs.add(path.resolve(root, d));
  }
  return [...dirs].sort();
}

// The native addon is NOT in the server bundle (esbuild leaves it external) but ships next to it: build-release.mjs
// copies this package into the ZIP's node_modules. It is part of the distribution all the same. `bindings` and
// `file-uri-to-path` do NOT ship (round 2): with the explicit `nativeBinding` of server/src/db.ts better-sqlite3 never loads
// them (lib/database.js), so a layout the server does not recognize fails loudly in the release smoke instead of falling
// back, silently, to the search that tries build\Debug before build\Release.
export const COPIED_PACKAGES = ['better-sqlite3'];

// What the ZIP may hold, entry by entry (tar's listing: `Statfeed/…`, folders end in `/`). Fail-closed: an entry outside
// these is a problem, and the deny list names the ones that must never ship whatever their folder (a database, a raw
// recording, a config, a debug symbol file, the build's own work folders).
const ZIP_ALLOW = [
  /^Statfeed\/$/,
  /^Statfeed\/(?:node\.exe|Statfeed\.cmd|LICENSE|README\.txt|THIRD-PARTY-NOTICES\.txt|uninstall\.ps1)$/,
  /^Statfeed\/server\/(?:dist\/(?:[\w.-]+\.js)?)?$/,
  /^Statfeed\/node_modules\/(?:better-sqlite3\/(?:package\.json|LICENSE|lib\/(?:[\w-]+\/)*(?:[\w-]+\.js)?|build\/(?:Release\/(?:better_sqlite3\.node)?)?)?)?$/,
  /^Statfeed\/web\/(?:dist\/(?:[\w/.-]+\.(?:html|js|css|woff2?|svg|png|ico|webp|jpe?g|json|txt|webmanifest))?)?$/,
  /^Statfeed\/web\/dist\/(?:[\w.-]+\/)*$/,
];
const ZIP_DENY = [/\.(?:db|sqlite\d?)(?:-\w+)?$/i, /\.raw\.json/i, /(?:^|\/)config\.json$/i, /\.pdb$/i, /(?:^|\/)\.smoke(?:\/|$)/, /(?:^|\/)\.node-dist(?:\/|$)/,
  /(?:^|\/)data\//, /\.(?:log|lock|ndjson)$/i];
export const ZIP_REQUIRED = ['Statfeed/node.exe', 'Statfeed/Statfeed.cmd', 'Statfeed/server/dist/index.js', 'Statfeed/server/dist/doctor.js', 'Statfeed/server/dist/uninstall.js',
  'Statfeed/node_modules/better-sqlite3/build/Release/better_sqlite3.node', 'Statfeed/LICENSE', 'Statfeed/THIRD-PARTY-NOTICES.txt',
  'Statfeed/README.txt', 'Statfeed/uninstall.ps1', 'Statfeed/web/dist/index.html'];

/** tar's list of the ZIP → the problems (forbidden entry, entry outside the allowlist, required entry missing); [] = ok. */
export function zipEntriesProblems(entries) {
  const list = entries.map((e) => String(e).replace(/\\/g, '/').trim()).filter(Boolean);
  const problems = [];
  for (const e of list) {
    if (ZIP_DENY.some((re) => re.test(e))) problems.push(`forbidden in the ZIP: ${e}`);
    else if (!ZIP_ALLOW.some((re) => re.test(e))) problems.push(`not on the ZIP allowlist: ${e}`);
  }
  for (const r of ZIP_REQUIRED) if (!list.includes(r)) problems.push(`missing from the ZIP: ${r}`);
  return problems;
}

/** The programs of the release's server bundle: each becomes server/dist/<name>.js. */
export const SERVER_ENTRY_POINTS = ['index', 'doctor', 'uninstall'];

/**
 * Statfeed.cmd, the launcher at the root of the ZIP. THE CONTRACT the install guide and agents rely on:
 *   Statfeed.cmd                            starts Statfeed (server\dist\index.js), exactly as before;
 *   Statfeed.cmd doctor [--json] [--share]  runs the read-only health check (server\dist\doctor.js) with those
 *                                           arguments and exits with ITS exit code (0 ok, 1 a check failed, 2 bad usage).
 * The first argument is compared without case (`DOCTOR` works too). Any other first argument starts Statfeed, as an
 * unzipped-by-hand folder always did (the server takes no arguments). `%~dp0` is the folder of the .cmd itself, so it
 * works from any current folder; `exit /b %errorlevel%` hands node's exit code to whoever called (PowerShell's
 * $LASTEXITCODE, an agent). CRLF and ASCII: cmd.exe reads it as the console code page.
 */
export const LAUNCHER_CMD = [
  '@echo off',
  'if /i "%~1"=="doctor" goto doctor',
  '"%~dp0node.exe" "%~dp0server\\dist\\index.js"',
  'exit /b %errorlevel%',
  ':doctor',
  '"%~dp0node.exe" "%~dp0server\\dist\\doctor.js" %2 %3 %4 %5 %6 %7 %8 %9',
  'exit /b %errorlevel%',
  '',
].join('\r\n');

/** The esbuild options of the release's server bundle — one definition, used by build-release.mjs and by the tests. */
export function serverBundleOptions({ root = ROOT, outdir, version, write = true }) {
  return {
    // uninstall.js is the uninstaller's cleanup (restores PacketSendRate, removes the legacy autostart); doctor.js is
    // `Statfeed.cmd doctor [--json] [--share]` (LAUNCHER_CMD below). No splitting on purpose: an uninstaller or a doctor
    // that depends on a shared chunk breaks when a file is missing.
    entryPoints: SERVER_ENTRY_POINTS.map((e) => path.join(root, 'server', 'src', `${e}.ts`)),
    outdir,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    // the native addon NEVER goes into the bundle; it stays on disk and is loaded by a normal require (the alternative
    // — dlopen from %TEMP% — is the dropper heuristic that antivirus engines flag)
    external: ['better-sqlite3'],
    // avvio/fastify do lazy require() at runtime; without this the esbuild shim throws "Dynamic require of node:events
    // is not supported" (measured)
    banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" },
    // the version is the ONLY content of the update-check ping, and the artifact has no root package.json to read it
    // at runtime — so it is frozen into the bundle. In development the expression stays undefined and appVersion()
    // falls back to reading the file.
    define: { 'process.env.STATFEED_VERSION': JSON.stringify(version) },
    metafile: true,
    // the metafile's paths are relative to this folder — the root, whatever the cwd of whoever calls
    absWorkingDir: root,
    write,
    logLevel: 'silent',
  };
}

/** The module ids of the real web bundle: `vite build` with the project's config, in memory, plus a collector. */
export async function webBundleModuleIds(root = ROOT) {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href);
  const ids = new Set();
  await build({
    root: path.join(root, 'web'),
    configFile: path.join(root, 'web', 'vite.config.ts'),
    logLevel: 'silent',
    build: { write: false, emptyOutDir: false },
    plugins: [{
      name: 'statfeed-third-party-collector',
      generateBundle(_options, bundle) {
        for (const out of Object.values(bundle)) {
          if (out.type === 'chunk') for (const id of out.moduleIds ?? Object.keys(out.modules ?? {})) ids.add(id);
        }
        if (typeof this.getModuleIds === 'function') for (const id of this.getModuleIds()) ids.add(id);
      },
    }],
  });
  return [...ids];
}

/** The packages of the release: what the server bundle and the web bundle contain, plus the copied addon packages. */
export async function releasePackages({ root = ROOT, serverMetafile }) {
  const server = packagesOf(Object.keys(serverMetafile.inputs), root);
  const web = packagesOf(await webBundleModuleIds(root), root);
  const copied = COPIED_PACKAGES.map((p) => path.join(root, 'node_modules', p));
  return { server, web, all: [...new Set([...server, ...web, ...copied])].sort() };
}

// --------------------------------------------------------------------------------------- what goes into the ZIP
const RULE = '='.repeat(80);
// text → lines of at most `width` characters, broken at spaces
function wrap(text, width = 100) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > width) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * THIRD-PARTY-NOTICES.txt. Fail-closed: a package with no license file in it, or with no license at all, stops the
 * release — the notice is the license text, and a name alone does not satisfy MIT/ISC/BSD.
 */
export function noticesText({ appVersion, packages, node }) {
  const sinTexto = packages.filter((p) => !p.licenseText).map((p) => `${p.name}@${p.version}`);
  if (sinTexto.length) throw new Error(`no license file in: ${sinTexto.join(', ')} — add it before releasing`);
  if (!node?.licenseText || !EXACT_VERSION.test(String(node.version))) throw new Error('the Node.js license text and exact version are required');
  const block = (title, meta, text) => [RULE, title, ...meta, '-'.repeat(80), text.trimEnd(), ''].join('\n');
  const sorted = [...packages].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  return [
    `Statfeed ${appVersion} — third-party notices`,
    '',
    'Statfeed is free software under the GNU Affero General Public License, version 3 only (AGPL-3.0-only; see LICENSE). This distribution',
    'also contains the third-party software listed below, each under its own license, reproduced in full.',
    ...wrap(`Components: Node.js ${node.version} (node.exe) and ${sorted.length} npm package(s): ${[...new Set(sorted.map((p) => p.name))].join(', ')}.`),
    'The Rajdhani typeface (@fontsource/rajdhani) is licensed under the SIL Open Font License 1.1.',
    '',
    block(`Node.js ${node.version} (node.exe)`, ['Source: https://github.com/nodejs/node'], node.licenseText),
    ...sorted.map((p) => block(`${p.name} ${p.version}`, [`License: ${p.license}`, ...(p.repository ? [`Source: ${p.repository}`] : []), ...(p.note ? [`Note: ${p.note}`] : [])],
      p.noticeText ? `${p.licenseText.trimEnd()}\n\n${'-'.repeat(30)} NOTICE ${'-'.repeat(42)}\n${p.noticeText}` : p.licenseText)),
  ].join('\n');
}

// The house's standard non-affiliation notice, in every public text that names the game (round 2, legal lens): the
// README.txt travels alone in the ZIP — whoever installs with the one-liner never sees README.md nor TRADEMARK.md.
export const NOT_AFFILIATED = 'Statfeed is not affiliated with, endorsed by, or sponsored by Psyonix LLC or Epic Games, Inc. Rocket League is a trademark of Psyonix LLC.';

/** README.txt of the ZIP: what this is, how to start it, and the AGPL source offer for THIS version. */
export function readmeText({ version, repoUrl }) {
  if (!EXACT_VERSION.test(String(version))) throw new Error(`version must be exact (x.y.z), got "${version}"`);
  if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(String(repoUrl))) throw new Error(`repository address must be https://github.com/<owner>/<repo>, got "${repoUrl}"`);
  return [
    `Statfeed ${version} for Windows (x64)`,
    '',
    'Live Rocket League stats on your own computer: a broadcast HUD, an OBS overlay and a local portal.',
    '',
    'Start it: run Statfeed.cmd (or: node.exe server\\dist\\index.js, from this folder), then open the address it prints.',
    'Something wrong? Run `Statfeed.cmd doctor` in a terminal, from this folder; `Statfeed.cmd doctor --json --share` prints a',
    'report that is safe to paste into a public issue (your user name, home folder and computer name are hidden).',
    'Recommended: install.ps1 from the release page (it installs per user and keeps your data on updates);',
    'uninstall.ps1 removes the copy that install.ps1 installed, and keeps its data\\ unless you pass -RemoveData.',
    '',
    'Statfeed is free software under the GNU Affero General Public License, version 3 only (AGPL-3.0-only; LICENSE, in this folder).',
    `The complete source code of this exact version, at no charge: ${repoUrl}/tree/v${version}`,
    'Third-party software in this folder and its licenses: THIRD-PARTY-NOTICES.txt.',
    '',
    NOT_AFFILIATED,
    '',
  ].join('\r\n');
}

// The three placeholders of scripts/install.ps1 (the TEMPLATE in the repository). The publish job replaces them with
// the values of the release, so the copy a user downloads cannot be pointed at another ZIP.
export const INSTALLER_PLACEHOLDERS = { version: '__STATFEED_VERSION__', zipUrl: '__STATFEED_ZIP_URL__', sha256: '__STATFEED_ZIP_SHA256__' };

export function zipName(version) {
  return `Statfeed-${version}-win-x64.zip`;
}

// The one repository whose releases the installer may point at (round 2: owner and repository FIXED, not "any github.com").
export const PUBLIC_REPO = 'luma-kama/statfeed';
export const releaseZipUrl = (version) => `https://github.com/${PUBLIC_REPO}/releases/download/v${version}/${zipName(version)}`;

/** `text` with the ONE occurrence of `mark` replaced by `value`, literally — a function, so `$&`, `$1`, `$$` in the value
 *  are never read as String.replace patterns. */
export function replaceOnce(text, mark, value) {
  return String(text).replace(mark, () => value);
}

/** The release copy of install.ps1. Every placeholder exactly once, every value validated, nothing left over. */
export function injectInstaller(template, { version, zipUrl, sha256: hex }) {
  if (!EXACT_VERSION.test(String(version))) throw new Error(`version must be exact (x.y.z), got "${version}"`);
  // the address by EXACT match: this repository, this version, this file name (round 2)
  if (String(zipUrl) !== releaseZipUrl(version)) throw new Error(`ZIP address must be exactly ${releaseZipUrl(version)}, got "${zipUrl}"`);
  if (!SHA256_HEX.test(String(hex))) throw new Error('SHA-256 must be 64 lowercase hex characters');
  const values = { version, zipUrl, sha256: hex };
  // the values land inside PowerShell single quotes: a quote would end the string, a `$` has no business there
  for (const [key, v] of Object.entries(values)) if (/['$`]/.test(String(v))) throw new Error(`install.ps1: the ${key} value carries a quote or a dollar sign`);
  let out = String(template);
  for (const [key, mark] of Object.entries(INSTALLER_PLACEHOLDERS)) {
    const n = out.split(mark).length - 1;
    if (n !== 1) throw new Error(`install.ps1 template: ${mark} appears ${n} time(s), expected exactly 1`);
    out = replaceOnce(out, mark, values[key]);
  }
  if (out.includes('__STATFEED_')) throw new Error('install.ps1: a placeholder was left behind');
  if (/[^\x00-\x7f]/.test(out)) throw new Error('install.ps1 must stay ASCII (Windows PowerShell 5.1 reads text without a BOM as ANSI)');
  return out;
}

/** [{ name, bytes }] → SHA256SUMS text, sorted by name. Names are file names only (no folders, no spaces). */
export function sha256sumsText(files) {
  for (const f of files) if (!/^[\w.+-]+$/.test(f.name)) throw new Error(`release file name not allowed in SHA256SUMS: "${f.name}"`);
  return `${[...files].sort((a, b) => a.name.localeCompare(b.name)).map((f) => `${sha256(f.bytes)}  ${f.name}`).join('\n')}\n`;
}

// --------------------------------------------------------------------------------------- CLI
const calledDirectly = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (calledDirectly) {
  const [cmd, ...rest] = process.argv.slice(2);
  const arg = (n) => { const i = rest.indexOf(n); return i > -1 ? rest[i + 1] : undefined; };
  const need = (n) => { const v = arg(n); if (!v) throw new Error(`missing ${n}`); return v; };
  try {
    if (cmd === 'installer') {
      const out = injectInstaller(fs.readFileSync(need('--template'), 'utf8'), { version: need('--version'), zipUrl: need('--zip-url'), sha256: need('--sha256') });
      fs.writeFileSync(need('--out'), out);
      console.log(`install.ps1 for ${need('--version')} written to ${need('--out')}`);
    } else if (cmd === 'sha256') {
      if (rest.length !== 1) throw new Error('usage: sha256 <file>');
      process.stdout.write(`${sha256(fs.readFileSync(rest[0]))}\n`);
    } else if (cmd === 'sha256sums') {
      if (!rest.length) throw new Error('usage: sha256sums <file>...');
      process.stdout.write(sha256sumsText(rest.map((f) => ({ name: path.basename(f), bytes: fs.readFileSync(f) }))));
    } else if (cmd === 'notices') {
      const esbuild = await import('esbuild');
      const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
      const r = await esbuild.build(serverBundleOptions({ outdir: path.join(ROOT, 'release', '.notices'), version, write: false }));
      const pk = await releasePackages({ serverMetafile: r.metafile });
      const nodeLicense = arg('--node-license');
      const text = noticesText({
        appVersion: version,
        packages: pk.all.map(readPackage),
        node: { version: arg('--node-version') ?? process.versions.node, licenseText: nodeLicense ? fs.readFileSync(nodeLicense, 'utf8') : null },
      });
      fs.writeFileSync(need('--out'), text);
      for (const d of pk.all) { const p = readPackage(d); console.log(`  ${p.name}@${p.version}  ${p.license}`); }
      console.log(`THIRD-PARTY-NOTICES.txt: ${pk.all.length} package(s) (server bundle ${pk.server.length}, web bundle ${pk.web.length}, copied addon ${COPIED_PACKAGES.length}) + Node.js → ${need('--out')}`);
    } else {
      throw new Error('usage: release-tools.mjs installer|sha256|sha256sums|notices …');
    }
  } catch (e) {
    console.error(`release-tools: ${e.message}`);
    process.exit(1);
  }
}
