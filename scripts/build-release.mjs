#!/usr/bin/env node
// scripts/build-release.mjs — builds the Windows release: the PORTABLE FOLDER and its ZIP.
//
// The folder: the OFFICIAL node.exe (downloaded from nodejs.org, checked against SHASUMS256.txt and against its
// Authenticode signature by the OpenJS Foundation — never the node.exe of whoever builds) + the server bundle +
// better_sqlite3.node + web/dist + LICENSE, THIRD-PARTY-NOTICES.txt and README.txt (the source offer of this version).
// It runs from anywhere, with no Node installed, no npm, no tsx.
//
// Rule that defines the layout: `index.ts` derives `data/` and `web/dist` from `import.meta.url` as `<here>/../..`.
// That is why the bundle goes to `<root>/server/dist/index.js` — same path semantics as in dev, ZERO changes to the
// product code because of packaging.
//
// Windows only (tar.exe, Authenticode, node.exe). Use `npm run release` (it builds the web first).
// Environment:
//   STATFEED_NODE_VERSION + STATFEED_NODE_ZIP_SHA256   the Node.js to ship and the SHA-256 of its official Windows ZIP
//                            (the CI passes both from .github/workflows/ci.yml). Without them, the same two lines are read
//                            from ci.yml itself: the PIN lives there, next to NODE_VERSION, reviewed in a pull request. It
//                            must BE the running version: the addon is compiled against it, and the smoke test below runs
//                            the shipped node.exe with that addon.
//   STATFEED_NODE_DIST_DIR   optional: a folder that already has SHASUMS256.txt and node-v<x.y.z>-win-x64.zip (an
//                            offline build). Checked exactly like a download: it has to match the pin.
//   STATFEED_RELEASE_REQUIRE_SOURCE_BUILD=1   refuse an addon that was not compiled on this machine. The CI release job
//                            sets it: there better-sqlite3 is built from source, never taken as a downloaded binary.
//   STATFEED_SOURCE_URL      the repository address of README.txt's source offer. Default: the GitHub repository of the
//                            CI run, or https://github.com/luma-kama/statfeed.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import {
  EXACT_VERSION, LAUNCHER_CMD, checkNodeSignature, checkPinnedNode, nodeDist, nodePinFromCi, noticesText, readPackage, readmeText, releasePackages,
  serverBundleOptions, sha256, windowsPowerShellEnv, zipEntriesProblems, zipName as releaseZipName,
} from './release-tools.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const outRoot = path.join(root, 'release');
const app = path.join(outRoot, 'Statfeed');
const step = (m) => console.log(`\n\x1b[36m> ${m}\x1b[0m`);
const mb = (b) => `${(b / 1024 / 1024).toFixed(1)} MB`;
const die = (msg) => { console.error(`\nx ${msg}`); process.exit(1); };
// SystemRoot comes from the environment; the fallback exists for when the variable is unset, it does not protect
// against it being poisoned — whoever can do that already runs code here. Absolute paths on purpose: with a bare
// `tar.exe` the PATH may hand over Git-Bash's GNU tar (measured: a 90 MB STORE zip, no error at all).
const system32 = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');

if (process.platform !== 'win32') die('the release is built on Windows (tar.exe, Authenticode, node.exe)');
if (!EXACT_VERSION.test(version)) die(`package.json version must be exact (x.y.z), got "${version}"`);
// the pin: both from the environment (the CI), or both from ci.yml — never one of each
let pin;
try {
  const { STATFEED_NODE_VERSION: v, STATFEED_NODE_ZIP_SHA256: h } = process.env;
  if (Boolean(v) !== Boolean(h)) throw new Error('STATFEED_NODE_VERSION and STATFEED_NODE_ZIP_SHA256 go together (or neither: the pin is read from ci.yml)');
  pin = v ? nodePinFromCi(`  NODE_VERSION: "${v}"\n  NODE_WIN_X64_ZIP_SHA256: "${h}"\n`) : nodePinFromCi(fs.readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8'));
} catch (e) { die(e.message); }
const nodeVersion = pin.version;
if (nodeVersion !== process.versions.node) {
  die(`this build runs on Node.js ${process.versions.node} but ships ${nodeVersion}: the addon is compiled against the running version — use the same one`);
}

function dirSize(p) {
  let total = 0;
  for (const e of fs.readdirSync(p, { withFileTypes: true, recursive: true })) {
    if (e.isFile()) total += fs.statSync(path.join(e.parentPath, e.name)).size;
  }
  return total;
}

/**
 * A port the OS has just said is free.
 *
 * A hardcoded port is an assumption; asking the OS is a fact. The smoke once hardcoded 49199 for the collector, "because
 * it was unlikely" — it is INSIDE the Windows ephemeral range (49152–65535), and it was the port of another simulator
 * running on the same machine: the collector connected to its stream. A theoretical race remains (someone grabbing the
 * port between close and use), incomparably smaller than betting on a number.
 */
function portaLivre() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

function run(cmd, args, label, cwd) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', cwd });
  if (r.status !== 0) die(`${label} failed: ${r.error?.message ?? `exit code ${r.status}`}`);
}

// -- 1. clean
step('Cleaning release/');
fs.rmSync(outRoot, { recursive: true, force: true });
fs.mkdirSync(path.join(app, 'server', 'dist'), { recursive: true });

// -- 2. server bundle (the options live in release-tools.mjs: the notices test bundles with the very same ones)
step('Bundling the server (esbuild)');
const bundle = await esbuild.build({ ...serverBundleOptions({ root, outdir: path.join(app, 'server', 'dist'), version }), logLevel: 'warning' });
for (const [file, out] of Object.entries(bundle.metafile.outputs)) {
  console.log(`  ${path.basename(file)}: ${mb(out.bytes)}`);
}

// -- 3. runtime: the OFFICIAL node.exe of exactly the pinned version, never the one of whoever builds. It arrives signed by
// the OpenJS Foundation and is shipped without changing a single byte (any patch throws that signature away, which is why
// SEA and pkg are rejected). The checks, in this order and all before the file enters the folder: the ZIP's SHA-256
// against the PIN in ci.yml (the independent anchor), then against SHASUMS256.txt (the second opinion, from the same
// server as the ZIP); the Authenticode signature (valid, by the OpenJS Foundation) BEFORE node.exe is run for anything;
// and only then the version node.exe itself reports.
step(`Fetching and checking the official node.exe (Node.js ${nodeVersion})`);
const dist = nodeDist(nodeVersion);
const work = path.join(outRoot, '.node-dist');
fs.mkdirSync(work, { recursive: true });
async function obtain(name) {
  const local = process.env.STATFEED_NODE_DIST_DIR;
  if (local) return fs.readFileSync(path.join(local, name));
  const res = await fetch(`${dist.base}${name}`, { redirect: 'follow', signal: AbortSignal.timeout(300_000) });
  if (!res.ok) die(`${dist.base}${name} responded ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
const shasumsText = (await obtain(dist.shasums)).toString('utf8');
const nodeZip = await obtain(dist.zip);
try {
  checkPinnedNode({ zipSha256: sha256(nodeZip), pin, shasumsText });
} catch (e) { die(e.message); }
fs.writeFileSync(path.join(work, dist.zip), nodeZip);
// extract only node.exe and the Node.js LICENSE (the notices reproduce it) — Windows' own bsdtar reads ZIP
run(path.join(system32, 'tar.exe'), ['-x', '-f', dist.zip, `${dist.folder}/node.exe`, `${dist.folder}/LICENSE`], 'tar (node.exe)', work);
const nodeExe = path.join(work, dist.folder, 'node.exe');
// the signature is read from the file, without running it; node.exe runs only after it passed. Windows PowerShell gets its
// own module folder as PSModulePath (windowsPowerShellEnv): the release job runs this build from PowerShell 7, through npm and
// node, and with pwsh's PSModulePath the module of Get-AuthenticodeSignature does not load in Windows PowerShell - the check
// then fails on a good node.exe (closed, but no release). Any output that is not a verdict still fails it below.
const powershellExe = path.join(system32, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const sig = spawnSync(powershellExe, ['-NoProfile', '-NonInteractive', '-Command',
  `$s = Get-AuthenticodeSignature -LiteralPath '${nodeExe.replace(/'/g, "''")}'; ` +
  "$subject = ''; if ($s.SignerCertificate) { $subject = $s.SignerCertificate.Subject }; " +
  '[Console]::Out.Write((@{ status = $s.Status.ToString(); subject = $subject } | ConvertTo-Json -Compress))'], { encoding: 'utf8', env: windowsPowerShellEnv(process.env, powershellExe) });
try {
  checkNodeSignature(JSON.parse(sig.stdout || '{}'));
} catch (e) { die(`${e.message}${sig.stderr ? `\n${sig.stderr}` : ''}`); }
const reported = spawnSync(nodeExe, ['--version'], { encoding: 'utf8' }).stdout?.trim();
if (reported !== `v${nodeVersion}`) die(`the downloaded node.exe reports "${reported}", expected v${nodeVersion}`);
fs.copyFileSync(nodeExe, path.join(app, 'node.exe'));
console.log(`  node-v${nodeVersion}-win-x64: SHA-256 = the pin in ci.yml = SHASUMS256.txt, Authenticode valid (OpenJS Foundation)`);

// -- 4. pruned native addon: 12 MB -> 1.9 MB. `deps/` (SQLite source) and `src/` are only needed to compile. NOT
// `bindings` nor `file-uri-to-path`: in this layout the server hands better-sqlite3 the addon's path (`nativeBinding`,
// server/src/db.ts, recognized by the node.exe at the app root), and better-sqlite3 only requires `bindings` when it is
// not given one. Without them, a layout the server does not recognize fails the smoke below instead of quietly searching
// build\Debug before build\Release.
step('Copying pruned better-sqlite3');
const nm = (p) => path.join(root, 'node_modules', p);
const dst = (p) => path.join(app, 'node_modules', p);
// compiled HERE, not a prebuilt binary someone uploaded: node-gyp leaves its configuration next to the build output,
// a prebuilt tarball does not have it. A HEURISTIC (a planted config.gypi passes it): the guarantee is the CI job, which
// installs with npm_config_build_from_source on a fresh machine — the release that is published comes only from there.
if (process.env.STATFEED_RELEASE_REQUIRE_SOURCE_BUILD === '1' && !fs.existsSync(nm('better-sqlite3/build/config.gypi'))) {
  die('better_sqlite3.node was not compiled on this machine (no build/config.gypi) — install with npm_config_build_from_source=better-sqlite3');
}
// try/catch to fail in the same format as the other steps: without it, a missing .node (incomplete npm install,
// antivirus quarantine) comes out as a raw ENOENT stack, which doesn't tell the reader what to do.
try {
  for (const rel of ['better-sqlite3/package.json', 'better-sqlite3/LICENSE', 'better-sqlite3/build/Release/better_sqlite3.node']) {
    fs.mkdirSync(path.dirname(dst(rel)), { recursive: true });
    fs.copyFileSync(nm(rel), dst(rel));
  }
  fs.cpSync(nm('better-sqlite3/lib'), dst('better-sqlite3/lib'), { recursive: true });
} catch (err) {
  die(`copying better-sqlite3 failed: ${err.message}\n  the native addon is not in node_modules — run \`npm install\` (or check whether the antivirus quarantined it)`);
}

// -- 5. frontend
step('Copying web/dist');
const webDist = path.join(root, 'web', 'dist');
if (!fs.existsSync(webDist)) die('web/dist does not exist — run `npm run build` first');
fs.cpSync(webDist, path.join(app, 'web', 'dist'), { recursive: true });

// -- 6. launcher: `Statfeed.cmd` starts Statfeed, `Statfeed.cmd doctor [--json] [--share]` runs the health check (the
// contract is LAUNCHER_CMD in release-tools.mjs). It shows a console window; the installer's Start menu shortcut runs
// node.exe directly, so the .cmd is for the doctor and for whoever unzips by hand.
fs.writeFileSync(path.join(app, 'Statfeed.cmd'), LAUNCHER_CMD);
// the uninstaller travels with the app: install.ps1 installs it with the rest, so removing Statfeed works offline too
fs.copyFileSync(path.join(root, 'scripts', 'uninstall.ps1'), path.join(app, 'uninstall.ps1'));

// -- 7. licenses and the source offer. The AGPL obliges the binary to come with the way to its source: README.txt points
// at the source of THIS version. THIRD-PARTY-NOTICES.txt lists what really is in this folder — the packages of the
// server bundle (esbuild metafile), of the web bundle (the same vite build, in memory) and the copied addon — with each
// license text in full, plus Node.js's; it refuses to be written with a license text missing.
step('Writing LICENSE, THIRD-PARTY-NOTICES.txt and README.txt');
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(app, 'LICENSE'));
const packages = await releasePackages({ root, serverMetafile: bundle.metafile });
try {
  fs.writeFileSync(path.join(app, 'THIRD-PARTY-NOTICES.txt'), noticesText({
    appVersion: version,
    packages: packages.all.map(readPackage),
    node: { version: nodeVersion, licenseText: fs.readFileSync(path.join(work, dist.folder, 'LICENSE'), 'utf8') },
  }));
} catch (e) { die(`THIRD-PARTY-NOTICES.txt: ${e.message}`); }
const repoUrl = process.env.STATFEED_SOURCE_URL
  ?? (process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}` : 'https://github.com/luma-kama/statfeed');
fs.writeFileSync(path.join(app, 'README.txt'), readmeText({ version, repoUrl }));
console.log(`  ${packages.all.length} third-party package(s) + Node.js ${nodeVersion}; source offer: ${repoUrl}/tree/v${version}`);
fs.rmSync(work, { recursive: true, force: true });

// -- 8. SMOKE: starts the REAL artifact and requires an HTTP response. An artifact that doesn't start doesn't become a
// ZIP. Isolated port and data; BOTH ports come from the OS (`portaLivre`), never hardcoded: the collector must not become
// a second client of the game nor of anything else listening on the machine.
step('Smoke: starting the artifact');
const smokeDir = path.join(outRoot, '.smoke');
// the two ports need to be FAR from each other, and that doesn't come for free: Windows hands out ephemeral ports in
// sequence (measured: 55075, 55076, 55077...) and `listenWithFallback` walks from `preferred` to `preferred+9`. Asking
// the OS for two in a row gives neighbors, and then, with the preferred one taken, the artifact starts exactly on the
// port reserved for the fake RL — the collector connects to its own HTTP server and the log announces "Rocket League
// connected" with no RL at all. Nothing breaks, but it is an expensive false lead to investigate.
// the loop is capped: each request advances by 1, so 20 attempts cover the range with room to spare.
const PORT = await portaLivre();
let RL_PORT_LIVRE = await portaLivre();
for (let i = 0; i < 20 && Math.abs(RL_PORT_LIVRE - PORT) < 10; i++) RL_PORT_LIVRE = await portaLivre();
const smokeEnv = {
  ...process.env,
  // the smoke instance never writes to the real DefaultStatsAPI.ini
  STATFEED_SKIP_INI: '1',
  STATFEED_DATA_DIR: smokeDir,
  STATFEED_SKINS_DIR: path.join(smokeDir, 'skins'),
  // without this the smoke would write the TEST port into the machine's real config
  STATFEED_CONFIG_DIR: path.join(smokeDir, 'config'),
  STATFEED_PORT: String(PORT),
  RL_PORT: String(RL_PORT_LIVRE),
};
const t0 = Date.now();
const child = spawn(path.join(app, 'node.exe'), [path.join(app, 'server', 'dist', 'index.js')], { env: smokeEnv, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
const fail = (msg) => {
  child.kill();
  die(`SMOKE FAILED: ${msg}\n${log}`);
};
child.stdout.on('data', (d) => { log += d; });
child.stderr.on('data', (d) => { log += d; });
child.on('error', (e) => fail(e.message));

await new Promise((resolve) => {
  const deadline = Date.now() + 30_000;
  const poll = setInterval(() => {
    // the URL with OUR port, not the wording: a translation of the server's log line once broke this smoke silently
    if (log.includes(`localhost:${PORT}`)) { clearInterval(poll); resolve(); }
    else if (child.exitCode !== null) { clearInterval(poll); fail(`the process died (exit code ${child.exitCode})`); }
    else if (Date.now() > deadline) { clearInterval(poll); fail('did not announce the port within 30s'); }
  }, 25);
});
const boot = Date.now() - t0;
for (const url of [`http://127.0.0.1:${PORT}/`, `http://127.0.0.1:${PORT}/api/live`]) {
  const res = await fetch(url).catch((e) => fail(`${url}: ${e.message}`));
  if (!res.ok) fail(`${url} responded ${res.status}`);
  console.log(`  ${url} -> ${res.status}`);
}
// the 200s must come from OUR artifact: the server also prints `localhost:<port>` when it finds another Statfeed
// already open and exits 0 - then the answers above came from someone else
if (child.exitCode !== null) fail(`the artifact exited (code ${child.exitCode}) - the 200s came from another process`);
// the doctor, the way the install guide tells a person or an agent to run it: through Statfeed.cmd, with the shipped
// node.exe, against the instance above. One line of JSON, the version of THIS release (a bundle without the injected
// version says 0.0.0-dev), and it sees the running Statfeed. Exit 1 is expected here: no game on a build machine.
{
  const doc = spawnSync(path.join(system32, 'cmd.exe'), ['/d', '/c', path.join(app, 'Statfeed.cmd'), 'doctor', '--json'], {
    cwd: outRoot,
    encoding: 'utf8',
    timeout: 60_000,
    env: smokeEnv,
  });
  const lines = (doc.stdout ?? '').split(/\r?\n/).filter((l) => l.trim());
  let report = null;
  try { report = lines.length === 1 ? JSON.parse(lines[0]) : null; } catch { report = null; }
  if (doc.status !== 0 && doc.status !== 1) fail(`Statfeed.cmd doctor --json exited ${doc.status ?? doc.error?.message}\n${doc.stdout}${doc.stderr}`);
  if (!report) fail(`Statfeed.cmd doctor --json did not print exactly one JSON line:\n${doc.stdout}${doc.stderr}`);
  if (report.version !== version) fail(`the bundled doctor reports version "${report.version}", expected ${version}`);
  const running = report.checks?.find((c) => c.id === 'statfeed-running');
  if (running?.ok !== true) fail(`the bundled doctor did not see the smoke instance: ${JSON.stringify(running)}`);
  console.log(`  Statfeed.cmd doctor --json -> exit ${doc.status}, version ${report.version}, statfeed-running ok`);
}
child.kill();
// on Windows an open file can't be deleted: without waiting for exit, the .db is still locked and rmSync fails with
// EPERM (measured). maxRetries covers the antivirus holding the handle a moment longer after that.
await new Promise((resolve) => child.on('exit', resolve));
fs.rmSync(smokeDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
// the fake RL port is logged on purpose: without the number in the log there is no way to tell later who the collector
// talked to during a build.
console.log(`  started in ${boot}ms  (portal ${PORT}, fake RL ${RL_PORT_LIVRE})`);

// -- 9. ZIP + SHA-256 (the hash is published alongside the download)
step('Compressing');
// Windows' own bsdtar (no zip dependency from npm). Two more measured traps, both silent:
//  1. RELATIVE destination path — with `C:\...` bsdtar reads the `:` as a remote host ("Cannot connect to C: resolve
//     failed");
//  2. `--options zip:compression=deflate` — without it the zip comes out uncompressed.
// The ZIP is built under a TEMPORARY name and only gets the release name after passing the size guard: a ZIP rejected
// for size used to stay in release/ with the final name and no .sha256, easy to publish by mistake. This way the name
// someone would publish never exists for a bad artifact; what remains on failure is a `.partial`, which the next build
// deletes along with the whole release/.
const zipName = releaseZipName(version);
const zip = path.join(outRoot, zipName);
// the temporary name has to END in .zip: bsdtar picks the format from the extension, and with `.zip.partial` it answers
// "Unknown module name: zip" and exits without compressing (measured)
const zipPartial = path.join(outRoot, zipName.replace(/\.zip$/, '.partial.zip'));
const appBytes = dirSize(app);
run(path.join(system32, 'tar.exe'), ['-a', '-c', '-f', path.basename(zipPartial), '--options', 'zip:compression=deflate', 'Statfeed'], 'tar', outRoot);
const zipBytes = fs.statSync(zipPartial).size;
// the measured zip is ~39% of the folder; above 60% is a sign compression did not run
if (zipBytes > appBytes * 0.6) {
  fs.rmSync(zipPartial, { force: true });
  die(`ZIP came out at ${mb(zipBytes)} for a ${mb(appBytes)} folder — compression did not run (artifact deleted)`);
}
// what went INTO the zip, entry by entry, against an allowlist — fail-closed: a database, a raw recording, a config, a
// debug symbol file or the build's own work folders never ship, and neither does anything nobody listed
const listing = spawnSync(path.join(system32, 'tar.exe'), ['-t', '-f', path.basename(zipPartial)], { cwd: outRoot, encoding: 'utf8' });
if (listing.status !== 0) { fs.rmSync(zipPartial, { force: true }); die(`could not list the ZIP: ${listing.stderr}`); }
const problems = zipEntriesProblems(listing.stdout.split(/\r?\n/));
if (problems.length) {
  fs.rmSync(zipPartial, { force: true });
  die(`the ZIP carries what it must not (artifact deleted):\n  ${problems.join('\n  ')}`);
}
fs.renameSync(zipPartial, zip);
const sha = sha256(fs.readFileSync(zip));
fs.writeFileSync(`${zip}.sha256`, `${sha} *${path.basename(zip)}\n`);

console.log('\n\x1b[32mv done\x1b[0m');
console.log(`  folder: ${app}  (${mb(dirSize(app))})`);
console.log(`  zip   : ${zip}  (${mb(fs.statSync(zip).size)})`);
console.log(`  sha256: ${sha}`);
console.log(`  boot  : ${boot}ms`);
