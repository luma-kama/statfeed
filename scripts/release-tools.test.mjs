// scripts/release-tools.test.mjs — the checks of the Windows release that run on any OS.
// Nothing here downloads or starts a program; the real bundles are built in memory (esbuild for the server, vite for the
// web) to prove the third-party notices list exactly what ships.
// Run: node scripts/release-tools.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  COPIED_PACKAGES, INSTALLER_PLACEHOLDERS, LAUNCHER_CMD, NOT_AFFILIATED, SERVER_ENTRY_POINTS, PUBLIC_REPO, ROOT, ZIP_REQUIRED, checkNodeSignature, checkOfficialNode, checkPinnedNode,
  injectInstaller, nodeDist, nodePinFromCi, noticesText, packageDirOf, packagesOf, parseShasums, readPackage, readmeText, releasePackages,
  releaseZipUrl, replaceOnce, serverBundleOptions, sha256, sha256sumsText, windowsPowerShellEnv, zipEntriesProblems, zipName,
} from './release-tools.mjs';

// ------------------------------------------------------------------ the official node.exe
assert.deepEqual(nodeDist('24.22.1'), { folder: 'node-v24.22.1-win-x64', zip: 'node-v24.22.1-win-x64.zip', base: 'https://nodejs.org/dist/v24.22.1/', shasums: 'SHASUMS256.txt' });
for (const v of ['24', '24.22', 'v24.22.1', '24.22.1-rc.1', '', undefined]) assert.throws(() => nodeDist(v), /exact/, `"${v}" is not an exact version`);

const H = (c) => c.repeat(64);
const SHASUMS = `${H('a')}  node-v24.22.1-headers.tar.gz\n${H('b')}  node-v24.22.1-win-x64.zip\n${H('c')} *node-v24.22.1-x64.msi\n\n`;
assert.equal(parseShasums(SHASUMS).get('node-v24.22.1-win-x64.zip'), H('b'));
assert.equal(parseShasums(SHASUMS).get('node-v24.22.1-x64.msi'), H('c'), 'the binary-mode marker is accepted');
assert.throws(() => parseShasums(`${SHASUMS}not a sum line\n`), /unexpected line/, 'one odd line makes the whole file untrusted');
assert.throws(() => parseShasums(`${SHASUMS}${H('d')}  node-v24.22.1-win-x64.zip\n`), /listed twice/);
assert.equal(checkOfficialNode({ shasumsText: SHASUMS, version: '24.22.1', zipSha256: H('B') }), H('b'), 'case does not matter');
assert.throws(() => checkOfficialNode({ shasumsText: SHASUMS, version: '24.22.1', zipSha256: H('e') }), /does not match SHASUMS256\.txt/);
assert.throws(() => checkOfficialNode({ shasumsText: SHASUMS, version: '24.22.0', zipSha256: H('b') }), /does not list node-v24\.22\.0-win-x64\.zip/);

const OPENJS = 'CN=OpenJS Foundation, O=OpenJS Foundation, L=San Francisco, S=California, C=US';
checkNodeSignature({ status: 'Valid', subject: OPENJS });
assert.throws(() => checkNodeSignature({ status: 'NotSigned', subject: '' }), /"NotSigned"/);
assert.throws(() => checkNodeSignature({ status: 'HashMismatch', subject: OPENJS }), /"HashMismatch"/, 'a modified binary keeps the subject and loses the status');
assert.throws(() => checkNodeSignature({ status: 'Valid', subject: 'CN=Someone Else, O=Someone Else' }), /expected the OpenJS Foundation/);
assert.throws(() => checkNodeSignature({ status: 'Valid', subject: 'CN=x, O=OpenJS Foundation Fake' }), /OpenJS/, 'the organization must be exactly it');
// what the build reads when Windows PowerShell printed nothing (the cmdlet did not load, the process did not start): no verdict
// is a failed check, never a pass - build-release.mjs parses `sig.stdout || '{}'`
assert.throws(() => checkNodeSignature(JSON.parse('' || '{}')), /Authenticode status is "undefined", expected "Valid"/, 'no output from PowerShell fails the check');

// ------------------------------------------------------------------ the environment of the Windows PowerShell the build starts
// PowerShell 7 (pwsh) puts its own module folders first in PSModulePath, and every process it starts inherits that value. pwsh
// corrects it only for a powershell.exe it starts itself: one started further down - pwsh, npm, node, then powershell.exe, the
// build step of the Windows release job - finds pwsh's copy of Microsoft.PowerShell.Security first, cannot load it, and reports
// Get-AuthenticodeSignature as not found (the build then stopped, fail-closed, on a good node.exe). The build hands the
// powershell.exe it starts that PowerShell's own module folder.
{
  const PS = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const OWN = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules';
  // what a process started by pwsh inherits: pwsh's user, system and $PSHOME folders first, then Windows PowerShell's
  const FROM_PWSH = 'E:\\Profiles\\someone\\Documents\\PowerShell\\Modules;C:\\Program Files\\PowerShell\\Modules;c:\\program files\\powershell\\7\\Modules;'
    + 'C:\\Program Files\\WindowsPowerShell\\Modules;C:\\Windows\\system32\\WindowsPowerShell\\v1.0\\Modules';
  const given = { Path: 'C:\\Windows\\System32', SystemRoot: 'C:\\Windows', PSModulePath: FROM_PWSH, STATFEED_NODE_VERSION: '24.22.1' };
  const spellings = (env) => Object.keys(env).filter((k) => k.toUpperCase() === 'PSMODULEPATH');
  const out = windowsPowerShellEnv(given, PS);
  assert.deepEqual(spellings(out), ['PSModulePath']);
  assert.equal(out.PSModulePath, OWN, 'the module folder of that very powershell.exe ($PSHOME\\Modules), and nothing else');
  for (const k of ['Path', 'SystemRoot', 'STATFEED_NODE_VERSION']) assert.equal(out[k], given[k], `${k} passes through as it was`);
  assert.equal(given.PSModulePath, FROM_PWSH, 'the environment it is given is not changed');
  // Windows reads variable names without case, and node's spawn keeps only the FIRST of two spellings in sorted order
  // ("PSMODULEPATH" sorts before "PSModulePath"): a new value set next to an inherited other spelling would lose to it
  for (const name of ['PSMODULEPATH', 'psmodulepath', 'PsModulePath', 'PSModulePath']) {
    const o = windowsPowerShellEnv({ [name]: FROM_PWSH, Path: 'C:\\x' }, PS);
    assert.deepEqual(spellings(o), ['PSModulePath'], `inherited as ${name}: replaced, never kept next to the new value`);
    assert.equal(o.PSModulePath, OWN);
  }
  assert.deepEqual(['PSModulePath', 'PSMODULEPATH'].sort(), ['PSMODULEPATH', 'PSModulePath'], 'the sorted order the comment above relies on');
  assert.equal(windowsPowerShellEnv({ Path: 'C:\\x' }, PS).PSModulePath, OWN, 'nothing inherited (a parent that has no PSModulePath): the same value');
  // the folder follows the executable it is given (another Windows folder, the 32-bit one)
  assert.equal(windowsPowerShellEnv({}, 'D:\\WINNT\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe').PSModulePath, 'D:\\WINNT\\SysWOW64\\WindowsPowerShell\\v1.0\\Modules');
  // Windows PowerShell by its full path only: anything else has no module folder to derive (and pwsh needs its own)
  // (a relative path with the right name: its module folder would be relative to wherever the build runs)
  for (const bad of ['powershell.exe', 'C:\\Program Files\\PowerShell\\7\\pwsh.exe', 'C:\\Windows\\System32\\cmd.exe', 'WindowsPowerShell\\v1.0\\powershell.exe',
    'System32\\WindowsPowerShell\\v1.0\\powershell.exe', '']) {
    assert.throws(() => windowsPowerShellEnv({}, bad), /not Windows PowerShell by its full path/, `${JSON.stringify(bad)} is not Windows PowerShell by its full path`);
  }
}

// ------------------------------------------------------------------ round 2: the PIN in ci.yml is the first anchor
{
  const pin = nodePinFromCi(fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8'));
  assert.deepEqual(pin, { version: '24.22.1', zipSha256: 'd2046d28c2c3dcd211ac5145c0bf30e2047ef9dfb306693c8c6e2eccd8b95fa5' }, 'the pinned Node.js of the release');
  assert.throws(() => nodePinFromCi('  NODE_VERSION: "24"\n  NODE_WIN_X64_ZIP_SHA256: "' + H('a') + '"\n'), /exact/);
  assert.throws(() => nodePinFromCi('  NODE_VERSION: "24.22.1"\n'), /NODE_WIN_X64_ZIP_SHA256/, 'no pin, no build');
  const p = { version: '24.22.1', zipSha256: H('b') };
  assert.equal(checkPinnedNode({ zipSha256: H('b'), pin: p, shasumsText: SHASUMS }), H('b'));
  assert.throws(() => checkPinnedNode({ zipSha256: H('e'), pin: p, shasumsText: SHASUMS.replace(H('b'), H('e')) }), /not the one pinned in ci\.yml/,
    'a server that serves another ZIP AND a matching SHASUMS line still fails: the pin is checked first');
  assert.throws(() => checkPinnedNode({ zipSha256: H('b'), pin: p, shasumsText: SHASUMS.replace(H('b'), H('c')) }), /does not match SHASUMS256\.txt/,
    'and SHASUMS stays the second opinion: pin and SHASUMS have to agree');
}

// ------------------------------------------------------------------ module id → package
for (const [id, dir] of [
  ['node_modules/fastify/lib/route.js', 'node_modules/fastify'],
  ['/a/b/node_modules/@fastify/static/index.js', '/a/b/node_modules/@fastify/static'],
  ['C:\\x\\node_modules\\react\\cjs\\react.production.js', 'C:/x/node_modules/react'],
  ['node_modules/a/node_modules/b/x.js', 'node_modules/a/node_modules/b'],
  ['/r/node_modules/@fontsource/rajdhani/400.css?inline', '/r/node_modules/@fontsource/rajdhani'],
]) assert.equal(packageDirOf(id), dir, id);
for (const id of ['server/src/index.ts', '\0vite/modulepreload-polyfill.js', '\0rolldown/runtime.js', 'node_modules/x', 'node_modules/@scope/', '/r/node_modules/']) {
  assert.equal(packageDirOf(id), null, `${JSON.stringify(id)} is not a module of a package`);
}
assert.deepEqual(packagesOf(['node_modules/b/x.js', 'node_modules/a/y.js', 'node_modules/b/z.js', 'shared/dto.ts'], '/r'), ['/r/node_modules/a', '/r/node_modules/b']);

// ------------------------------------------------------------------ package → notice
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-release-tools-'));
try {
  const pkg = (name, json, files = {}) => {
    const d = path.join(TMP, name);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name, version: '1.0.0', ...json }));
    for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(d, f), t);
    return d;
  };
  const comArquivo = readPackage(pkg('with-file', { license: 'MIT', repository: { url: 'git+https://example.com/a.git' } }, { 'LICENSE.md': 'MIT text of a\n', 'README.md': 'no' }));
  // (round 2: `noticeText` joined the record — Apache-2.0 §4(d); null when the package ships no NOTICE)
  assert.deepEqual(comArquivo, { name: 'with-file', version: '1.0.0', license: 'MIT', repository: 'git+https://example.com/a.git', licenseText: 'MIT text of a', note: null, noticeText: null });
  const semArquivo = readPackage(pkg('no-file-mit', { license: 'MIT', author: 'Ann Author <ann@example.com> (https://example.com)' }));
  assert.match(semArquivo.licenseText, /^MIT License\n\nCopyright \(c\) Ann Author\n\nPermission is hereby granted/, 'the standard MIT text with the author named by package.json, no e-mail');
  assert.match(semArquivo.note, /ships no license file/);
  assert.equal(readPackage(pkg('no-file-isc', { license: 'ISC', author: { name: 'Bo' } })).licenseText.split('\n')[2], 'Copyright (c) Bo');
  assert.equal(readPackage(pkg('no-file-apache', { license: 'Apache-2.0', author: 'X' })).licenseText, null, 'only MIT and ISC have a fixed text');
  assert.equal(readPackage(pkg('no-file-no-author', { license: 'MIT' })).licenseText, null, 'without an author there is no copyright line to write');
  assert.equal(readPackage(pkg('copying', { licenses: [{ type: 'BSD-2-Clause' }] }, { COPYING: 'bsd\n' })).license, 'BSD-2-Clause');
  // round 2: a README license link goes into the note; an Apache NOTICE file goes into the notices (Apache-2.0 §4(d))
  assert.match(readPackage(pkg('no-file-link', { license: 'MIT', author: 'Cy' }, { 'Readme.md': '## License\n\n[MIT License](http://cy.example.test/mit)\n' })).note,
    /its Readme links the license at http:\/\/cy\.example\.test\/mit$/);
  const apache = readPackage(pkg('apache-with-notice', { license: 'Apache-2.0' }, { LICENSE: 'Apache License 2.0 text\n', NOTICE: 'Copyright 2026 Example Corp.\nThis product includes X.\n' }));
  assert.equal(apache.noticeText, 'Copyright 2026 Example Corp.\nThis product includes X.');
  const comNotice = noticesText({ appVersion: '0.2.0', packages: [apache], node: { version: '24.22.1', licenseText: 'node license' } });
  assert.match(comNotice, /\napache-with-notice 1\.0\.0\nLicense: Apache-2\.0\n-+\nApache License 2\.0 text\n\n-+ NOTICE -+\nCopyright 2026 Example Corp\.\nThis product includes X\.\n/,
    'the NOTICE text travels with the license, in full');

  const node = { version: '24.22.1', licenseText: 'Node.js is licensed for use as follows:\n...' };
  assert.throws(() => noticesText({ appVersion: '0.2.0', packages: [comArquivo, { ...comArquivo, name: 'x', licenseText: null }], node }), /no license file in: x@1\.0\.0/, 'fail-closed');
  assert.throws(() => noticesText({ appVersion: '0.2.0', packages: [comArquivo], node: { version: '24', licenseText: 'x' } }), /exact version/);
  assert.throws(() => noticesText({ appVersion: '0.2.0', packages: [comArquivo], node: { version: '24.22.1', licenseText: '' } }), /Node\.js license/);
  const n = noticesText({ appVersion: '0.2.0', packages: [semArquivo, comArquivo], node });
  assert.match(n, /^Statfeed 0\.2\.0 — third-party notices\n/);
  assert.match(n, /\nNode\.js 24\.22\.1 \(node\.exe\)\n/);
  assert.ok(n.indexOf('\nno-file-mit 1.0.0\n') > n.indexOf('\nNode.js 24.22.1'), 'Node first, then the packages by name');
  assert.ok(n.indexOf('\nwith-file 1.0.0\n') > n.indexOf('\nno-file-mit 1.0.0\n'));
  assert.match(n, /Note: the package ships no license file/);
  assert.ok(n.split('\n').every((l) => l.length <= 100 || !l.startsWith('Components') ), 'the header is wrapped');

  // README.txt: the AGPL source offer points at THIS version (round 2, legal lens: "AGPL-3.0-only" and "at no charge")
  const r = readmeText({ version: '0.2.0', repoUrl: 'https://github.com/luma-kama/statfeed' });
  assert.match(r, /The complete source code of this exact version, at no charge: https:\/\/github\.com\/luma-kama\/statfeed\/tree\/v0\.2\.0\r\n/);
  assert.match(r, /GNU Affero General Public License, version 3 only \(AGPL-3\.0-only; LICENSE, in this folder\)/);
  assert.match(r, /uninstall\.ps1 removes the copy that install\.ps1 installed, and keeps its data\\ unless you pass -RemoveData\./,
    'an unzipped-by-hand folder is not what uninstall.ps1 removes');
  // round 2 (legal lens, a NEW assert): the house's non-affiliation notice, word for word — README.txt names the game and
  // travels alone in the ZIP; the first line stays the version line install.ps1 reads
  assert.equal(NOT_AFFILIATED, 'Statfeed is not affiliated with, endorsed by, or sponsored by Psyonix LLC or Epic Games, Inc. Rocket League is a trademark of Psyonix LLC.');
  assert.ok(r.includes(`\r\n${NOT_AFFILIATED}\r\n`), 'README.txt carries the non-affiliation notice on a line of its own');
  assert.match(r.split('\r\n')[0], /^Statfeed 0\.2\.0 for Windows \(x64\)$/, 'the first line is still the one install.ps1 reads the version from');
  assert.doesNotMatch(r, /official/i, 'a text that names the game does not say "official"');
  assert.match(r, /THIRD-PARTY-NOTICES\.txt/);
  assert.ok(r.split('\n').every((l) => l === '' || l.endsWith('\r')), 'README.txt has Windows line endings');
  assert.throws(() => readmeText({ version: '0.2', repoUrl: 'https://github.com/a/b' }), /exact/);
  assert.throws(() => readmeText({ version: '0.2.0', repoUrl: 'http://github.com/a/b' }), /https:\/\/github\.com/);

  // ------------------------------------------------------------------ the release copy of install.ps1
  const TPL = `$Version = '${INSTALLER_PLACEHOLDERS.version}'\r\n$ZipUrl = '${INSTALLER_PLACEHOLDERS.zipUrl}'\r\n$Sha = '${INSTALLER_PLACEHOLDERS.sha256}'\r\n`;
  const url = `https://github.com/luma-kama/statfeed/releases/download/v0.2.0/${zipName('0.2.0')}`;
  assert.equal(releaseZipUrl('0.2.0'), url);
  assert.equal(PUBLIC_REPO, 'luma-kama/statfeed');
  // round 2: the replacement is literal — `$&`, `$1`, `$$` in a value are never String.replace patterns
  assert.equal(replaceOnce('a MARK b MARK', 'MARK', '$&x$1$$'), 'a $&x$1$$ b MARK');
  assert.equal(zipName('0.2.0'), 'Statfeed-0.2.0-win-x64.zip');
  assert.equal(injectInstaller(TPL, { version: '0.2.0', zipUrl: url, sha256: H('f') }), `$Version = '0.2.0'\r\n$ZipUrl = '${url}'\r\n$Sha = '${H('f')}'\r\n`);
  for (const [bad, re] of [
    [{ version: 'v0.2.0' }, /exact/],
    [{ zipUrl: url.replace('https', 'http') }, /ZIP address/],
    [{ zipUrl: url.replace('v0.2.0', 'v0.1.0') }, /ZIP address/],
    [{ zipUrl: `https://example.com/releases/download/v0.2.0/${zipName('0.2.0')}` }, /ZIP address/],
    // round 2: owner and repository FIXED, exact match — no other repository, no query string, no trailing anything
    [{ zipUrl: url.replace('luma-kama/statfeed', 'someone/statfeed') }, /ZIP address must be exactly/],
    [{ zipUrl: `${url}?x=1` }, /ZIP address must be exactly/],
    [{ zipUrl: `${url}'; Remove-Item -Recurse $HOME; '` }, /ZIP address must be exactly/],
    [{ version: "0.2.0'" }, /exact/],
    [{ sha256: H('F') }, /lowercase hex/],
    [{ sha256: 'abc' }, /lowercase hex/],
  ]) assert.throws(() => injectInstaller(TPL, { version: '0.2.0', zipUrl: url, sha256: H('f'), ...bad }), re, JSON.stringify(bad));
  assert.throws(() => injectInstaller(TPL + `# ${INSTALLER_PLACEHOLDERS.sha256}\r\n`, { version: '0.2.0', zipUrl: url, sha256: H('f') }), /appears 2 time/);
  assert.throws(() => injectInstaller(TPL.replace(INSTALLER_PLACEHOLDERS.zipUrl, 'x'), { version: '0.2.0', zipUrl: url, sha256: H('f') }), /appears 0 time/);
  assert.throws(() => injectInstaller(`${TPL}# __STATFEED_OTHER__\r\n`, { version: '0.2.0', zipUrl: url, sha256: H('f') }), /left behind/);
  assert.throws(() => injectInstaller(`${TPL}# não\r\n`, { version: '0.2.0', zipUrl: url, sha256: H('f') }), /ASCII/);
  // ...and the REAL template in the repository has each placeholder exactly once, and stays ASCII
  const real = path.join(ROOT, 'scripts', 'install.ps1');
  if (fs.existsSync(real)) {
    const out = injectInstaller(fs.readFileSync(real, 'utf8'), { version: '0.2.0', zipUrl: url, sha256: H('f') });
    assert.ok(out.includes(`'${url}'`) && out.includes(`'${H('f')}'`), 'the real install.ps1 template takes the release values');
  }

  // ------------------------------------------------------------------ install.ps1 / uninstall.ps1, read as text
  // There is no PowerShell on the Linux runner: what runs them for real is the install test of the Windows release job.
  // What CAN be held here is the contract (what INSTALL.md and agents rely on) and the rules of the house.
  const ps = (name) => fs.readFileSync(path.join(ROOT, 'scripts', name), 'utf8');
  // `function Name … { … }` at the scriptblock's indentation → its full text (braces counted; the ones inside the format
  // strings of these files always come in pairs)
  const blocks = (text) => {
    const out = new Map();
    for (const m of text.matchAll(/^ {2}function ([\w-]+)/gm)) {
      let depth = 0;
      let i = text.indexOf('{', m.index);
      for (; i < text.length; i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && --depth === 0) break; }
      out.set(m[1], text.slice(m.index, i + 1));
    }
    return out;
  };
  for (const name of ['install.ps1', 'uninstall.ps1']) {
    const t = ps(name);
    assert.ok(!/[^\x00-\x7f]/.test(t), `${name}: ASCII only (Windows PowerShell 5.1 reads a file without BOM as ANSI)`);
    assert.ok(t.includes('\r\n') && !/[^\r]\n/.test(t), `${name}: CRLF line endings, like every .ps1 here`);
    assert.match(t, /^param\([\s\S]*?\)\r?\n\r?\n& \{\r?\n {2}Set-StrictMode -Version 3\.0\r?\n {2}\$ErrorActionPreference = 'Stop'\r?\n/m, `${name}: the body runs in & { } with strict mode and Stop`);
    assert.match(t, /\r\n {2}Write-Output \(\$result \| ConvertTo-Json -Compress\)\r\n/, `${name}: the last output is the JSON line`);
    for (const [re, why] of [
      [/-ExecutionPolicy/i, 'no execution-policy bypass'], [/-EncodedCommand|-enc\b/i, 'no encoded command'],
      [/WindowStyle\s+Hidden|-WindowStyle\s+'?Hidden/i, 'no hidden window'], [/\bInvoke-Expression\b|\biex\b(?!\r?$)/m, 'it never runs downloaded text itself'],
      [/HKCU:|HKLM:|Registry::|New-ItemProperty|Set-ItemProperty/i, 'no registry key'], [/ScheduledTask|schtasks/i, 'no scheduled task'],
      [/\?\?|\?\.|&&|\|\|/, 'Windows PowerShell 5.1 syntax only (no ??, ?., && or ||)'], [/Get-Process\s+-Name|Stop-Process\s+-Name|taskkill/i, 'never stops a process by name'],
      // in Windows PowerShell 5.1 these come from SCRIPT modules (.psm1), which the default execution policy of a Windows client
      // (Restricted) does not load: `irm ... | iex` would fail on most machines. install.test.ps1 runs both scripts under it
      [/\b(?:Get-FileHash|Expand-Archive|Compress-Archive|New-TemporaryFile|New-Guid|Format-Hex|Import-PowerShellDataFile|ConvertFrom-SddlString)\b/i, 'no command from a Windows PowerShell 5.1 script module'],
    ]) assert.doesNotMatch(t.split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n'), re, `${name}: ${why}`);
  }
  const inst = ps('install.ps1');
  const uninst = ps('uninstall.ps1');
  // (-Force is part of the contract: a match in progress stops the update unless it is passed)
  assert.match(inst, /^param\(\r?\n {2}\[switch\]\$Autostart,\r?\n {2}\[string\]\$ZipPath,\r?\n {2}\[string\]\$Sha256,\r?\n {2}\[switch\]\$Force\r?\n\)/m, 'install.ps1 contract: -Autostart, -ZipPath, -Sha256, -Force');
  assert.match(uninst, /^param\(\r?\n {2}\[switch\]\$RemoveData\r?\n\)/m, 'uninstall.ps1 contract: -RemoveData');
  assert.match(inst, /\$result = \[ordered\]@\{ ok = \$false; version = \$null; url = \$null; installDir = \$InstallDir; autostart = \$false \}/, 'install.ps1 JSON keys');
  assert.match(uninst, /\$result = \[ordered\]@\{ ok = \$false; installDir = \$InstallDir; removed = \$false; dataKept = \$false \}/, 'uninstall.ps1 JSON keys');
  assert.match(inst, /\$InstallDir = Join-Path \$env:LOCALAPPDATA 'Programs\\Statfeed'/);
  assert.equal(uninst.match(/\$InstallDir = Join-Path \$env:LOCALAPPDATA '([^']+)'/)[1], inst.match(/\$InstallDir = Join-Path \$env:LOCALAPPDATA '([^']+)'/)[1], 'the same install folder');
  // the order of install.ps1: hash BEFORE extracting, signature BEFORE stopping/replacing anything
  // (each step has to BE there: an order check over a step that vanished is no check — a finding of the mutation round)
  const at = (re) => { const i = inst.search(re); assert.ok(i >= 0, `install.ps1 lost a step: ${re}`); return i; };
  assert.ok(at(/\$actual = Get-Sha256 \$zip\r?\n/) < at(/\[IO\.Compression\.ZipFile\]::ExtractToDirectory\(\$zip, \$staging\)/), 'the SHA-256 is computed before the ZIP is extracted');
  assert.ok(at(/if \(\$actual -ne \$expected\) \{ throw/) < at(/\[IO\.Compression\.ZipFile\]::ExtractToDirectory\(/), 'a wrong SHA-256 stops everything before extracting');
  // the hash, by .NET: the file read through, SHA-256, lowercase hex without separators (what -Sha256 and the release pin are)
  assert.match(blocks(inst).get('Get-Sha256') ?? 'install.ps1 has no Get-Sha256', /\[IO\.File\]::OpenRead\(\$path\)[\s\S]*\[Security\.Cryptography\.SHA256\]::Create\(\)[\s\S]*\(\[BitConverter\]::ToString\(\$sha\.ComputeHash\(\$stream\)\) -replace '-', ''\)\.ToLowerInvariant\(\)/);
  assert.ok(at(/if \(\$sig\.Status -ne 'Valid' -or \$subject -notmatch/) < at(/\$others = Stop-OurStatfeed/), 'node.exe signature before stopping anything');
  assert.ok(at(/\$others = Stop-OurStatfeed/) < at(/Move-Item -LiteralPath \$p -Destination/), 'the running copy is stopped before its files move');
  assert.match(inst, /O=OpenJS Foundation/);
  assert.match(inst, /\$e -eq 'data'/, 'the ZIP may not bring a data folder');
  assert.match(uninst, /if \(\$RemoveData -and \(Test-Path -LiteralPath \$data\)\) \{\r?\n\s+Remove-Item -LiteralPath \$data -Recurse -Force\r?\n/, 'data\\ goes only with -RemoveData');
  assert.equal((uninst.match(/Remove-Item -LiteralPath \$data/g) ?? []).length, 1, 'one single place deletes data\\');
  // the helpers both scripts carry (each runs alone, downloaded on its own) are the SAME text — a fix in one is a fix in both
  const bi = blocks(inst);
  const bu = blocks(uninst);
  for (const f of ['Say', 'Get-JsonProp', 'Test-AppEntry', 'Get-CandidatePorts', 'Find-Statfeed', 'Test-SamePath', 'Stop-OurStatfeed', 'Test-OurShortcut', 'Test-OurUninstallShortcut']) {
    assert.ok(bi.has(f) && bu.has(f), `${f} is in both scripts`);
    assert.equal(bu.get(f), bi.get(f), `${f} diverged between install.ps1 and uninstall.ps1`);
  }

  // ------------------------------------------------------------------ the "Uninstall Statfeed" Start menu shortcut (the install guide's contract)
  // Windows' default execution policy on a client (Restricted) refuses to run a .ps1 FILE - `& "...\uninstall.ps1"` fails
  // there - but not a command: the shortcut runs Windows PowerShell with the file's text as a script block. What runs
  // the shortcut for real, under -ExecutionPolicy Restricted, is scripts/install.test.ps1 in the Windows release job.
  {
    const lit = (t, name) => { const m = t.match(new RegExp(`^ {2}\\$${name} = (.+)\\r$`, 'm')); assert.ok(m, `lost $${name}`); return m[1]; };
    for (const v of ['UninstallLnk', 'PowerShellExe', 'UninstallCommand', 'UninstallLnkArgs']) {
      assert.equal(lit(uninst, v), lit(inst, v), `$${v} diverged between install.ps1 and uninstall.ps1 (the uninstall would not recognize the shortcut)`);
    }
    assert.equal(lit(inst, 'UninstallLnk'), "Join-Path $ProgramsDir 'Uninstall Statfeed.lnk'", 'the shortcut is "Uninstall Statfeed" in the Start menu');
    assert.equal(lit(inst, 'PowerShellExe'), "Join-Path $env:SystemRoot 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'", 'Windows PowerShell by its full path, never whatever PATH finds');
    // the command, as PowerShell reads the single-quoted literal ('' is one quote)
    const cmd = lit(inst, 'UninstallCommand').match(/^'((?:[^']|'')*)'$/)[1].replace(/''/g, "'");
    assert.equal(cmd, "& ([scriptblock]::Create((Get-Content -Raw -LiteralPath (Join-Path $env:LOCALAPPDATA 'Programs\\Statfeed\\uninstall.ps1'))))");
    assert.equal(lit(inst, 'UninstallLnkArgs'), `'-NoProfile -NoExit -Command "' + $UninstallCommand + '"'`);
    assert.doesNotMatch(cmd, /"|-ExecutionPolicy|-EncodedCommand|\biex\b|Invoke-Expression/i, 'no bypass, no encoded command, no double quote inside the -Command string');
    assert.ok(cmd.includes(`'${inst.match(/\$InstallDir = Join-Path \$env:LOCALAPPDATA '([^']+)'/)[1]}\\uninstall.ps1'`), 'it runs the uninstall.ps1 of the install folder');
    // the documented offline command (uninstall.ps1's header) is that same command
    assert.ok(uninst.includes(`#   ${cmd}\r\n`), 'the header of uninstall.ps1 documents the command the shortcut runs');
    const mk = bi.get('New-UninstallShortcut');
    assert.ok(mk, 'install.ps1 has New-UninstallShortcut');
    assert.match(mk, /\$sc\.TargetPath = \$PowerShellExe\r\n/);
    assert.match(mk, /\$sc\.Arguments = \$UninstallLnkArgs\r\n/);
    assert.match(mk, /\$sc\.WorkingDirectory = \$env:USERPROFILE\r\n/, 'never started inside the folder it removes');
    assert.doesNotMatch(mk, /WindowStyle/, 'a normal window: the person sees what it does');
    assert.match(bi.get('Test-OurUninstallShortcut'), /\(Test-SamePath \$sc\.TargetPath \$PowerShellExe\) -and \(\[string\]\$sc\.Arguments -ceq \$UninstallLnkArgs\)/,
      'only the shortcut install.ps1 made is "ours" (target AND exact arguments)');
    assert.match(uninst, /\r\n {6}if \(Test-OurUninstallShortcut \$UninstallLnk\) \{ Remove-Item -LiteralPath \$UninstallLnk -Force;/, 'the uninstall removes it (and only if it is ours)');
    const step3 = uninst.indexOf('# --- 3.');
    const step4 = uninst.indexOf('# --- 4.');
    const rm = uninst.indexOf('if (Test-OurUninstallShortcut $UninstallLnk)');
    assert.ok(step3 > 0 && rm > step3 && rm < step4, 'in step 3, with the other shortcuts');
  }

  // ------------------------------------------------------------------ fail-CLOSED: what each check DOES when it fails
  // A review turned seven checks into "print and go on", leaving their text in place, and every test passed.
  // Each check below must stop: its throw/die is the body of the `if` (or the `catch`) of that check, right there.
  // install.test.ps1 runs four of them for real on Windows (wrong SHA-256, foreign signature, elevated, no install.json).
  {
    const br = fs.readFileSync(path.join(ROOT, 'scripts', 'build-release.mjs'), 'utf8');
    for (const [text, name, re, what] of [
      [br, 'build-release.mjs', /\ntry \{\n {2}checkPinnedNode\(\{ zipSha256: sha256\(nodeZip\), pin, shasumsText \}\);\n\} catch \(e\) \{ die\(e\.message\); \}\n/, 'the PIN of node.exe dies'],
      [br, 'build-release.mjs', /\ntry \{\n {2}checkNodeSignature\(JSON\.parse\(sig\.stdout \|\| '\{\}'\)\);\n\} catch \(e\) \{ die\(`\$\{e\.message\}/, 'the Authenticode verdict dies'],
      [br, 'build-release.mjs', /\nif \(reported !== `v\$\{nodeVersion\}`\) die\(`the downloaded node\.exe reports/, 'a node.exe of another version dies'],
      [inst, 'install.ps1', /\r\n {4}if \(\$sig\.Status -ne 'Valid' -or \$subject -notmatch '[^']+'\) \{\r\n {6}throw \('node\.exe in the ZIP is not signed by the OpenJS Foundation/, 'a foreign signature throws'],
      [inst, 'install.ps1', /\r\n {6}if \(\$ZipPath -and \$env:STATFEED_INSTALL_ALLOW_ELEVATED -eq '1'\) \{\r\n {8}Say 'elevated session allowed for this test install'\r\n {6}\} else \{\r\n {8}throw 'run this from a normal PowerShell window, not as administrator/, 'an elevated session throws'],
      [inst, 'install.ps1', /\r\n {4}if \(-not \$ReleaseVersion\.StartsWith\('__'\) -and -not \$ZipPath -and \$version -ne \$ReleaseVersion\) \{ throw \('the ZIP is version/, 'a ZIP of another version throws'],
      [inst, 'install.ps1', /\r\n {4}if \(\$actual -ne \$expected\) \{ throw \('the ZIP does not match the published SHA-256/, 'a wrong SHA-256 throws'],
      [uninst, 'uninstall.ps1', /\r\n {4}\} elseif \(-not \(Test-Path -LiteralPath \$metaPath\)\) \{\r\n {6}throw \('\{0\} has no install\.json/, 'no install.json throws'],
    ]) assert.match(text, re, `${name}: ${what} (fail-closed)`);
    // ...and nothing turns a failure into a warning: no console.warn in the build, no Write-Warning in the scripts
    assert.doesNotMatch(br, /console\.warn/, 'build-release.mjs: a check never only warns');
    for (const [t, n] of [[inst, 'install.ps1'], [uninst, 'uninstall.ps1']]) assert.doesNotMatch(t, /Write-Warning/, `${n}: a check never only warns`);
  }

  // ------------------------------------------------------------------ the signature check of install.ps1 does not depend on PSModulePath
  // install.ps1 runs inside whatever PowerShell the person has (`irm ... | iex`): it cannot choose its environment. A Windows
  // PowerShell started by a program that PowerShell 7 started inherits pwsh's PSModulePath, where pwsh's copy of
  // Microsoft.PowerShell.Security comes first and does not load. So the module is imported from the running PowerShell's own
  // folder ($PSHOME), by path, right before the signature is read, and the cmdlet is called by its module-qualified name (a
  // function or alias of that name in the session is not the cmdlet). scripts/install.test.ps1 runs it that way for real (6b).
  {
    const imp = "\r\n    Import-Module -Name (Join-Path $PSHOME 'Modules\\Microsoft.PowerShell.Security\\Microsoft.PowerShell.Security.psd1')\r\n"
      + "    $sig = Microsoft.PowerShell.Security\\Get-AuthenticodeSignature -LiteralPath (Join-Path $src 'node.exe')\r\n";
    assert.equal(inst.split(imp).length - 1, 1, 'install.ps1: the module of the signature check is imported from $PSHOME, by path, right before the call');
    const psCode = (t) => t.split('\r\n').filter((l) => !l.trimStart().startsWith('#')).join('\n');
    assert.deepEqual(psCode(inst).match(/[\w.\\-]*Get-AuthenticodeSignature/g), ['Microsoft.PowerShell.Security\\Get-AuthenticodeSignature'], 'install.ps1: one call, module-qualified');
    assert.deepEqual(psCode(inst).match(/Import-Module[^\n]*/g), ["Import-Module -Name (Join-Path $PSHOME 'Modules\\Microsoft.PowerShell.Security\\Microsoft.PowerShell.Security.psd1')"],
      'install.ps1 has one Import-Module, the one from $PSHOME (nothing by name: a name is looked up in PSModulePath)');
    // inside the try - a module that does not load is a failed install with its JSON line, nothing installed - and before the verdict
    const i = inst.indexOf(imp);
    const tryAt = inst.indexOf('\r\n  try {\r\n');
    const catchAt = inst.indexOf("\r\n  } catch {\r\n    $result['error'] = $_.Exception.Message\r\n");
    assert.ok(tryAt > 0 && tryAt < i && i < catchAt, 'install.ps1: the import is inside the try');
    assert.ok(i < at(/if \(\$sig\.Status -ne 'Valid' -or \$subject -notmatch/), 'install.ps1: the import and the call come before the verdict');
    assert.doesNotMatch(psCode(uninst), /Get-AuthenticodeSignature|Microsoft\.PowerShell\.Security/, 'uninstall.ps1 uses nothing of that module');
  }

  // ------------------------------------------------------------------ round 2: install.ps1 / uninstall.ps1 (items 10, 16, 19, 20, 22)
  // What runs them for real is scripts/install.test.ps1 in the Windows release job; what can be held here, is.
  {
    // Test-AppEntry (the SAME text in both scripts, above). Its name rule, taken from the script and run here -
    // .NET and JS read this pattern alike, and PowerShell's -notmatch ignores case: "data." and "data ", which Windows
    // reduces to "data", and any path are never an app entry; every top-level name of the ZIP is one
    const rule = bi.get('Test-AppEntry').match(/-notmatch '([^']+)'/)[1];
    const nameOk = new RegExp(rule, 'i');
    const zipTop = [...new Set(ZIP_REQUIRED.map((e) => e.split('/')[1]))].concat(['Statfeed.cmd']);
    assert.ok(zipTop.length >= 8, 'the ZIP names are not blind');
    for (const n of zipTop) assert.ok(nameOk.test(n), `${n}: a top-level name of the ZIP must be an app entry`);
    for (const n of ['data.', 'data ', 'data. ', 'data..', ' data', 'data\t', '.staging-x', '.previous-x', '..', '.', 'a\\b', '..\\data', 'data\\x', 'x/../data', 'C:\\x', 'x:y', ''])
      assert.ok(!nameOk.test(n), `${JSON.stringify(n)} passed the name rule of Test-AppEntry`);
    // ...and the rest of it - "data" in any case, compared on the full path Windows resolves (the CI runs it on .NET)
    assert.match(bi.get('Test-AppEntry'), /\$full = \[IO\.Path\]::GetFullPath\(\(Join-Path \$root \$name\)\)/);
    assert.match(bi.get('Test-AppEntry'), /if \(\[string\]::Equals\(\$full\.TrimEnd\('\.', ' '\), \(Join-Path \$root 'data'\), \[StringComparison\]::OrdinalIgnoreCase\)\) \{ return \$false \}/);
    assert.match(bi.get('Test-AppEntry'), /\[IO\.Path\]::GetDirectoryName\(\$full\), \$root,/, 'and only right inside the install folder');
    // every name that gets moved or deleted goes through it: the ZIP's, install.json's at install and at uninstall
    assert.match(inst, /if \(\$e -eq 'data' -or \$e -eq 'install\.json' -or -not \(Test-AppEntry \$e\)\) \{ throw/);
    assert.match(inst, /\$previous = @\(Get-JsonProp \$meta 'entries' \| Where-Object \{ \$_ -is \[string\] -and \$_ -ne 'install\.json' -and \(Test-AppEntry \$_\) \}\)/);
    assert.match(inst, /foreach \(\$e in @\(\$previous \+ \$entries \| Sort-Object -Unique\)\) \{\r?\n\s+if \(-not \(Test-AppEntry \$e\)\) \{ continue \}/);
    assert.match(uninst, /if \(\$e -is \[string\] -and \$e -ne 'install\.json' -and \(Test-AppEntry \$e\)\) \{ \$entries \+= \$e \}/);
    for (const [t, n] of [[inst, 'install.ps1'], [uninst, 'uninstall.ps1']]) assert.doesNotMatch(t, /\[\\w\. -\]/, `${n}: the old name filter (it let "data." through) is back`);

    // a match in progress stops the update unless -Force (and a Statfeed that does not say is not stopped blind)
    assert.match(inst, /if \(-not \$Force\) \{\r?\n\s+foreach \(\$s in \(Find-Statfeed\)\) \{\r?\n\s+if \(-not \(Test-SamePath \$s\.Exe \$NodeExe\)\) \{ continue \}\r?\n\s+\$state = Get-LiveState \$s\.Port\r?\n/);
    assert.match(inst, /if \(\$state -eq 'live'\) \{ throw 'a match is in progress: run this again when it ends/);
    assert.match(inst, /if \(\$state -eq 'unknown'\) \{ throw/);
    assert.match(bi.get('Get-LiveState'), /if \(\(Get-JsonProp \$live 'type'\) -eq 'live'\) \{ return 'live' \}/);
    // ...and "live" is what the server's /api/live says during a match, and only then (pinned by server/test/server.test.ts)
    assert.match(fs.readFileSync(path.join(ROOT, 'server', 'src', 'server.ts'), 'utf8'), /app\.get\('\/api\/live', \(\) => lastLive \?\? \{ type: 'status', phase: 'waiting' \}\);/);
    assert.match(fs.readFileSync(path.join(ROOT, 'server', 'src', 'recorder.ts'), 'utf8'), /this\.emit\('live', \{\s+type: 'live',/);
    // ...the cold copy: the three files of the database, with the process stopped, only the latest kept, never via a link
    const backupFn = bi.get('Backup-Database');
    assert.match(backupFn, /@\('statfeed\.db', 'statfeed\.db-wal', 'statfeed\.db-shm'\)/);
    assert.match(backupFn, /\$name = 'backup-before-' \+ \$version/);
    assert.match(backupFn, /\$_\.Name -like 'backup-before-\*' -and \(\(\$_\.Attributes -band \[IO\.FileAttributes\]::ReparsePoint\) -eq 0\)/);
    assert.ok(backupFn.indexOf('Rename-Item -LiteralPath $partial') > 0 && backupFn.indexOf('Rename-Item -LiteralPath $partial') < backupFn.indexOf('if ($o.Name -ne $name) { Remove-Item'), 'the older backups go only once the new one is complete');
    // ...and before it is complete nothing else goes: only its own leftover (a failed copy) and an older copy of the SAME
    // name, and the old ones are not even listed before the copy is done
    const beforeRename = backupFn.slice(0, backupFn.indexOf('Rename-Item -LiteralPath $partial'));
    assert.deepEqual(beforeRename.match(/Remove-Item -LiteralPath \S+/g), ['Remove-Item -LiteralPath $partial', 'Remove-Item -LiteralPath $o.FullName']);
    assert.match(beforeRename, /if \(\$o\.Name -eq \$name\) \{ Remove-Item -LiteralPath \$o\.FullName/);
    assert.ok(backupFn.indexOf('Get-ChildItem') > backupFn.indexOf('foreach ($f in $files) { Copy-Item'), 'the old backups are listed only after the copy');
    // the pre-flight - the addon by its explicit path (like the portable layout), the reason into the JSON error
    const pre = bi.get('Test-AddonLoads');
    assert.match(pre, /nativeBinding:process\.argv\[2\]/);
    assert.match(pre, /throw \('node\.exe could not load the SQLite addon \(exit code \{0\}\): \{1\}' -f \$LASTEXITCODE, \$why\)/);
    assert.doesNotMatch(pre, /"/, 'no double quote in what goes to node.exe (Windows PowerShell 5.1 mangles them on a native command line)');
    // the order (items 16, 19, 20): the new node.exe proven before anything is touched; the match check, the stop, the
    // cold copy, the swap; the shortcuts and install.json BEFORE the stop for another Statfeed (they never describe an
    // install that is gone); the installed node.exe proven right before it starts
    const steps = [
      [/Test-AddonLoads \$src\r?\n/, 'the pre-flight of the new node.exe'],
      [/\$state = Get-LiveState \$s\.Port/, 'the match check'],
      [/\$others = Stop-OurStatfeed/, 'the stop'],
      [/Backup-Database \$version\r?\n/, 'the cold copy'],
      [/Move-Item -LiteralPath \$p -Destination/, 'the swap'],
      [/New-Shortcut \$MenuLnk/, 'the Start menu shortcut'],
      [/New-UninstallShortcut \$UninstallLnk/, 'the "Uninstall Statfeed" shortcut'],
      [/Set-Content -LiteralPath \$metaPath/, 'install.json'],
      [/if \(\$others\.Count -gt 0\) \{\r?\n\s+throw \('another Statfeed is running/, 'the stop for another Statfeed'],
      [/Test-AddonLoads \$InstallDir\r?\n/, 'the pre-flight of the installed node.exe'],
      [/Start-Process -FilePath \$NodeExe/, 'the start'],
    ];
    for (let k = 1; k < steps.length; k++) assert.ok(at(steps[k - 1][0]) < at(steps[k][0]), `install.ps1: ${steps[k - 1][1]} before ${steps[k][1]}`);

    // uninstall -WhatIf (CmdletBinding) - nothing stopped, nothing run, nothing removed, and the JSON says so
    assert.match(uninst, /^\[CmdletBinding\(SupportsShouldProcess\)\]\r?\nparam\(/m);
    assert.match(uninst, /\$dry = \[bool\]\$WhatIfPreference/);
    assert.match(uninst, /if \(\$dry\) \{ \$result\['whatIf'\] = \$true \}/);
    assert.match(uninst, /if \(\$dry\) \{\r?\n[^\r\n]*what if: the running Statfeed[^\r\n]*\r?\n\s+\} else \{\r?\n\s+\$null = Stop-OurStatfeed/, 'the stop is skipped');
    assert.match(uninst, /if \(\$dry\) \{\r?\n\s+Say 'what if: the app''s own cleanup[^\r\n]*\r?\n\s+\} elseif \(\(Test-Path -LiteralPath \$NodeExe\)/, 'the native cleanup is skipped (-WhatIf cannot hold a native program back)');
    assert.match(uninst, /\} else \{\r?\n\s+\$result\.removed = \$true\r?\n/);
    assert.equal((uninst.match(/\$result\.removed = \$true/g) ?? []).length, 1, '"removed" only when something was');

    // a function that returns its list as ONE object (`return , $list`) is never wrapped in @(): that is a list of one
    // list, Count always 1. Round 1 did it once (step 8: "another Statfeed is running") - every install would stop there
    const tst = ps('install.test.ps1');
    for (const [t, n] of [[inst, 'install.ps1'], [uninst, 'uninstall.ps1']]) {
      const one = [...blocks(t)].filter(([, body]) => /return , \$/.test(body)).map(([name]) => name);
      assert.ok(one.includes('Find-Statfeed') && one.includes('Stop-OurStatfeed') && one.includes('Get-CandidatePorts'), `${n}: the list of such functions is blind`);
      for (const f of one) for (const [u, un] of [[t, n], [tst, 'install.test.ps1']]) assert.doesNotMatch(u, new RegExp(`@\\(\\s*${f}\\b`), `${un}: @(${f}) wraps its list in another list`);
    }

    // the Windows test of all this (scripts/install.test.ps1, run by the release job): ASCII, CRLF, and it refuses to run
    // where it would do harm - it installs into, and deletes, the real per-user folder
    assert.ok(!/[^\x00-\x7f]/.test(tst) && tst.includes('\r\n') && !/[^\r]\n/.test(tst), 'install.test.ps1: ASCII and CRLF');
    const guard = tst.indexOf("if ($env:GITHUB_ACTIONS -ne 'true') { throw");
    const notInstalled = tst.indexOf('if (Test-Path -LiteralPath $InstallDir) { throw');
    const firstInstall = tst.indexOf('$r1 = Invoke-Script $InstallPs1');
    assert.ok(guard > 0 && notInstalled > guard && firstInstall > notInstalled, 'install.test.ps1 checks where it runs before it installs anything');
    for (const check of ["'v2 installs over the RUNNING v1", "'the v1 process is gone'", "'no .previous-* or .staging-* left (v1 was really stopped)'",
      "'data\\statfeed.db has the same bytes after the update'", "'the cold copy opens, with the marker in it'", "'v2 reads the marker v1 wrote",
      "('a match in progress stops the update", "'the match was not cut short", "'only the latest backup-before-* stays'",
      "'install.json describes what is installed (v2), not what was'", "'the other Statfeed was never stopped'",
      "('-WhatIf ({0}) stopped nothing'", "'... and it says it left \"data.\" alone'", "'it leaves no install folder'",
      "Test-AppEntry \"{1}\" = {2}", "'{0} parses'",
      // the refusals and the uninstall shortcut under the Restricted policy
      "('a wrong SHA-256 is refused", "('a node.exe not signed by the OpenJS Foundation is refused", "('a ZIP without {0} is refused", "('a folder named {0} instead of the file is refused", "('an elevated session is refused",
      "('an uninstall without install.json is refused", "('Restricted is in effect: running uninstall.ps1 as a file is refused",
      "('the shortcut''s command uninstalls under Restricted and keeps data\\", "'... and so is \"Uninstall Statfeed\" itself'",
      "('installed again as text under the Restricted policy: {0}'"])
      assert.ok(tst.includes(check), `install.test.ps1 lost a check: ${check}`);
  }

  // ------------------------------------------------------------------ install.test.ps1, 6b: install.ps1 in a Windows PowerShell started under pwsh
  // The release build's Windows PowerShell was started by node, started by npm, started by pwsh. install.test.ps1 reproduces that
  // shape: pwsh starts cmd.exe, which starts Windows PowerShell (pwsh corrects PSModulePath only for a powershell.exe it starts
  // ITSELF: without a program in between, the case would prove nothing). It shows a bare Get-AuthenticodeSignature failing there
  // with the error id the build failed with, the same probe passing in a Windows PowerShell started directly, and then runs
  // install.ps1 there. What runs it is the Windows release job; what can be held here is that the case and its shape are there.
  {
    const tst = ps('install.test.ps1');
    const inv = tst.match(/\r\nfunction Invoke-Script\(([^)]*)\) \{\r\n([\s\S]*?)\r\n\}\r\n/) ?? assert.fail('install.test.ps1 lost Invoke-Script');
    assert.match(inv[1], /, \[string\]\$UnderPwsh$/, 'Invoke-Script takes -UnderPwsh');
    const body = inv[2];
    const asText = body.indexOf('  if ($AsText) {\r\n');
    const orElse = body.indexOf('\r\n  } else {\r\n');
    const chainAt = body.indexOf("      $chain = \"& '\" + (Join-Path $env:SystemRoot 'System32\\cmd.exe') + \"' /d /c '\" + $exe + \"' \" + ($argv -join ' ') + '; exit $LASTEXITCODE'\r\n");
    assert.ok(asText >= 0 && chainAt > asText && chainAt < orElse, 'under pwsh: pwsh starts cmd.exe, which starts the same Windows PowerShell with the same arguments (text mode only)');
    for (const line of [
      "    if ($UnderPwsh) {\r\n",
      "      $argv = @('-NoProfile', '-NonInteractive', '-EncodedCommand', [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($chain)))\r\n",
      "      $exe = $UnderPwsh\r\n",
      "    if ($UnderPwsh) { throw 'Invoke-Script: -UnderPwsh goes with -AsText' }\r\n",
      "  try { $out = @(& $exe @argv 2>&1 | ForEach-Object { '{0}' -f $_ }) } finally { $ErrorActionPreference = $eap }\r\n",
    ]) assert.ok((body + '\r\n').includes(line), `Invoke-Script lost: ${line.trim()}`);
    // the case: after v2 runs from the install folder ($id6), before the uninstall -WhatIf; the reproduction first, then the install
    let last = tst.indexOf('  $id6 = Get-RunningId $r6.Json\r\n');
    assert.ok(last > 0, 'install.test.ps1 lost $id6');
    for (const line of [
      "  $pwshFound = @(Get-Command -Name 'pwsh.exe' -CommandType Application -ErrorAction SilentlyContinue)\r\n",
      "  Assert ($pwshFound.Count -gt 0) 'PowerShell 7 (pwsh.exe) is on this machine (6b needs it)'\r\n",
      "      (\"try { `$s = Get-AuthenticodeSignature -LiteralPath '\" + $probeNode + \"' -ErrorAction Stop; 'signature: ' + `$s.Status } catch { 'signature error: ' + `$_.FullyQualifiedErrorId }\")\r\n",
      "    $direct = Invoke-Script $bare @() -AsText\r\n",
      "    Assert ($direct.Output.Contains('signature: Valid')) ('a bare Get-AuthenticodeSignature reads node.exe as Valid in a Windows PowerShell started directly: {0}' -f $direct.Last)\r\n",
      "    $chained = Invoke-Script $bare @() -AsText -UnderPwsh $pwshExe\r\n",
      "    Assert ($chained.Output.Contains('signature error: CouldNotAutoloadMatchingModule')) ('started by cmd.exe under pwsh, the bare cmdlet does not load (the release build failure, reproduced): {0}' -f $chained.Last)\r\n",
      "    $r6b = Invoke-Script $InstallPs1 @('-ZipPath', $zip2, '-Sha256', $sha2) -AsText -UnderPwsh $pwshExe\r\n",
      "    Assert ($r6b.Code -eq 0 -and (P $r6b.Json 'ok') -eq $true -and (P $r6b.Json 'version') -eq $v2) ('install.ps1 as text, in a Windows PowerShell started by cmd.exe under pwsh: {0}' -f $r6b.Last)\r\n",
      "    Assert ($r6b.Output.Contains('node.exe signature checked (OpenJS Foundation)')) '... the signature was read there'\r\n",
      "    Assert ((Get-RunningId $r6b.Json) -eq $id6) '... and nothing was restarted (the same Statfeed answers)'\r\n",
    ]) {
      const here = tst.indexOf(line);
      assert.ok(here > last, `install.test.ps1, 6b: lost, or out of order: ${line.trim()}`);
      last = here;
    }
    assert.ok(last < tst.indexOf('  # ------------------------------------------------------------------ 7. uninstall -RemoveData -WhatIf'), '6b comes before the uninstall -WhatIf');
  }

  // ------------------------------------------------------------------ every file the install promises is REQUIRED in the ZIP (install.ps1, step 3)
  // A ZIP without a file the install promises used to install with "ok":true and leave behind what fails: the "Uninstall Statfeed"
  // shortcut, the health check of INSTALL.md, the very page the address it prints opens. The list in install.ps1 is held, in BOTH
  // directions, against what runs, serves or promises each file - derived from the sources: the shortcuts, uninstall.ps1,
  // Statfeed.cmd, the address install.ps1 prints (the server's portal), README.txt of the ZIP and INSTALL.md - and against
  // ZIP_REQUIRED: it never asks for a file the build does not guarantee (that release would not install). What runs the refusals
  // for real is scripts/install.test.ps1 in the Windows release job.
  {
    const check = inst.match(/\r\n {4}foreach \(\$need in @\(([^)]*)\)\) \{\r\n {6}if \(-not \(Test-Path -LiteralPath \(Join-Path \$src \$need\) -PathType Leaf\)\) \{ throw \('the ZIP is not a Statfeed release \(no \{0\} in it\)' -f \$need\) \}\r\n {4}\}\r\n/);
    assert.ok(check, 'install.ps1: a ZIP without a required FILE throws, fail-closed (-PathType Leaf: a folder of that name is not the file)');
    const need = check[1].split(',').map((s) => s.trim().match(/^'([^']+)'$/)?.[1] ?? assert.fail(`install.ps1: not a plain literal in the required list: ${s}`));
    // a file of the install folder -> what runs, serves or promises it
    const relies = new Map();
    const rely = (file, who) => relies.set(file, [...(relies.get(file) ?? []), who]);
    const one = (text, re, who) => { const m = text.match(re); assert.ok(m, `${who}: lost ${re}`); rely(m[1], who); };
    one(inst, /\r\n {2}\$NodeExe = Join-Path \$InstallDir '([^']+)'\r\n/, 'the Start menu shortcut');
    one(inst, /\r\n {2}\$ServerJs = Join-Path \$InstallDir '([^']+)'\r\n/, 'the Start menu shortcut');
    one(inst, /\r\n {2}\$UninstallCommand = '[^\r\n]*''Programs\\Statfeed\\([^']+)''/, 'the "Uninstall Statfeed" shortcut');
    one(uninst, /\$cleanup = Join-Path \$InstallDir '([^']+)'\r\n/, 'uninstall.ps1');
    one(inst, /Get-Content -LiteralPath \(Join-Path \$src '([^']+)'\) -TotalCount 1/, 'install.ps1 (the version line)');
    for (const m of LAUNCHER_CMD.matchAll(/"%~dp0([^"]+)"/g)) rely(m[1], 'Statfeed.cmd');
    // the address install.ps1 prints (the root of the local server) is the portal: the server serves it from <app>\web\dist
    // (server/src/index.ts) with sendFile of its index (server/src/server.ts)
    {
      const dist = fs.readFileSync(path.join(ROOT, 'server', 'src', 'index.ts'), 'utf8').match(/\nconst webDist = path\.join\(here, '\.\.', '\.\.', ((?:'[\w.-]+', )*'[\w.-]+')\);\n/);
      const page = fs.readFileSync(path.join(ROOT, 'server', 'src', 'server.ts'), 'utf8').match(/return reply\.sendFile\('([\w.-]+)'\);/);
      assert.ok(/\r\n {4}\$result\.url = 'http:\/\/localhost:\{0\}\/' -f \$running\.Port\r\n/.test(inst) && dist && page, 'lost: where the address install.ps1 prints is served from');
      rely([...dist[1].split(', ').map((s) => s.slice(1, -1)), page[1]].join('\\'), 'the address install.ps1 prints');
    }
    // README.txt of the ZIP: every file it names is a file of the install folder - or install.ps1, which the release publishes NEXT
    // TO the ZIP (ci.yml) and the ZIP may not carry
    const inZip = new Set(ZIP_REQUIRED.map((e) => e.replace(/^Statfeed\//, '').replace(/\//g, '\\')));
    const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
    const named = new Set(readmeText({ version: '0.2.0', repoUrl: 'https://github.com/luma-kama/statfeed' }).match(/(?:[\w-]+\\)*[\w-]+\.(?:cmd|exe|js|ps1|txt|html)\b|\bLICENSE\b/g));
    for (const f of named) {
      if (inZip.has(f)) rely(f, 'README.txt of the ZIP');
      else assert.ok(f === 'install.ps1' && /--out dist\/install\.ps1\b/.test(ci) && zipEntriesProblems([`Statfeed/${f}`]).includes(`not on the ZIP allowlist: Statfeed/${f}`),
        `README.txt of the ZIP names ${f}: neither a file the build guarantees in the ZIP nor the install.ps1 the release publishes next to it`);
    }
    // (data\ is the player's - the server creates it, a ZIP never carries it - not a file the install brings)
    for (const m of fs.readFileSync(path.join(ROOT, 'INSTALL.md'), 'utf8').matchAll(/Programs\\Statfeed\\([\w.\\-]+)/g)) if (!/^data(?:\\|$)/i.test(m[1])) rely(m[1], 'INSTALL.md');
    assert.ok(['uninstall.ps1', 'Statfeed.cmd', 'server\\dist\\doctor.js', 'server\\dist\\uninstall.js', 'web\\dist\\index.html', 'LICENSE', 'THIRD-PARTY-NOTICES.txt']
      .every((f) => relies.has(f)) && relies.size >= 10, `what relies on the install folder is not blind: ${[...relies.keys()].join(', ')}`);
    for (const [file, who] of relies) assert.ok(need.includes(file), `install.ps1 installs a ZIP without ${file}, which ${[...new Set(who)].join(' and ')} relies on`);
    for (const file of need) assert.ok(relies.has(file), `install.ps1 requires ${file}, which nothing derived here relies on: name who does, or drop it`);
    for (const file of need) assert.ok(ZIP_REQUIRED.includes(`Statfeed/${file.replace(/\\/g, '/')}`), `install.ps1 requires ${file}, which the build does not guarantee (ZIP_REQUIRED)`);
    // ...checked before the new node.exe runs, so before anything installed is touched
    assert.ok(at(/\r\n {4}foreach \(\$need in @\(/) < at(/Test-AddonLoads \$src\r?\n/), 'the required files are checked before the pre-flight');
    // the Windows test makes one ZIP without EACH required file, and one with a folder in the place of one of them
    const tst = ps('install.test.ps1');
    const removed = tst.match(/\r\n {2}foreach \(\$req in @\(([^)]*)\)\) \{\r\n/)?.[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')) ?? assert.fail('install.test.ps1 lost the refusals of a ZIP without a promised file');
    assert.deepEqual([...removed].sort(), [...need].sort(), 'install.test.ps1 makes one ZIP without each file install.ps1 requires, and no other');
    const asDir = tst.match(/\r\n {2}\$asDir = Join-Path \(Join-Path \$missTree 'Statfeed'\) '([^']+)'\r\n/)?.[1] ?? assert.fail('install.test.ps1 lost the case of a folder in the place of a promised file');
    assert.ok(need.includes(asDir), `install.test.ps1 puts a folder in the place of ${asDir}, which install.ps1 does not require`);
    // the file its v2 drops (the update has to remove it): one of the web build's hashed assets - a name no list of required files
    // carries, the build's included (every top-level file of the ZIP is promised now: a v2 without one would be refused)
    for (const line of [
      "  $assetFiles = @(Get-ChildItem -LiteralPath (Join-Path $tree 'Statfeed\\web\\dist\\assets') -File | Sort-Object Name)\r\n",
      "  $droppedRel = 'web\\dist\\assets\\' + $assetFiles[0].Name\r\n",
      "  Remove-Item -LiteralPath $assetFiles[0].FullName -Force\r\n",
      "  Assert (Test-Path -LiteralPath (Join-Path $InstallDir $droppedRel)) ('v1 has {0}, the file v2 drops' -f $droppedRel)\r\n",
      "  Assert (-not (Test-Path -LiteralPath (Join-Path $InstallDir $droppedRel))) ('a file v2 dropped is gone ({0})' -f $droppedRel)\r\n",
    ]) assert.ok(tst.includes(line), `install.test.ps1 lost: ${line.trim()}`);
    assert.ok(need.every((f) => !/^web\\dist\\assets\\/i.test(f)) && ZIP_REQUIRED.every((e) => !/^Statfeed\/web\/dist\/assets\//i.test(e)), 'a hashed asset of the web is never a required file');
    assert.doesNotMatch(tst, /Remove-Item -LiteralPath \(Join-Path \$tree /, 'v2 drops a fixed file again');
  }

  // installer/statfeed.iss (Inno Setup, not the official install) carries no version of its own: it has to be given the
  // version at compile time, or it refuses to compile - an EXE never says another version than the files it wraps
  {
    const iss = fs.readFileSync(path.join(ROOT, 'installer', 'statfeed.iss'), 'utf8');
    assert.doesNotMatch(iss, /^#define\s+AppVersion\b/m, 'statfeed.iss writes a version by hand');
    assert.match(iss, /^#ifndef AppVersion\r?\n {2}#error [^\r\n]+\r?\n#endif\r?\n/m, 'statfeed.iss refuses to compile without /DAppVersion');
    assert.match(iss, /^AppVersion=\{#AppVersion\}\r?$/m);
    assert.match(iss, /^OutputBaseFilename=\{#AppName\}-\{#AppVersion\}-Setup\r?$/m);
  }

  // SHA256SUMS: `sha256sum -c` format, sorted, file names only
  const sums = sha256sumsText([{ name: 'b.zip', bytes: Buffer.from('b') }, { name: 'a.ps1', bytes: Buffer.from('a') }]);
  assert.equal(sums, `${sha256(Buffer.from('a'))}  a.ps1\n${sha256(Buffer.from('b'))}  b.zip\n`);
  assert.throws(() => sha256sumsText([{ name: 'dir/a.zip', bytes: Buffer.from('') }]), /not allowed/);
  assert.throws(() => sha256sumsText([{ name: 'a b.zip', bytes: Buffer.from('') }]), /not allowed/);

  // The `sha256 <file>` subcommand: what the publish job feeds to `installer --sha256`, instead of the system `sha256sum`
  // (its output format on Ubuntu 26.04's Rust coreutils was never proven). The CLI is exercised as the job runs it.
  {
    const { spawnSync } = await import('node:child_process');
    const cli = fileURLToPath(new URL('./release-tools.mjs', import.meta.url));
    const zip = path.join(TMP, 'Statfeed-0.0.0-win-x64.zip');
    const body = Buffer.from([0, 1, 2, 250, 251, 252, 10, 13, 32]);
    fs.writeFileSync(zip, body);
    const ok = spawnSync(process.execPath, [cli, 'sha256', zip], { encoding: 'utf8', timeout: 60_000 });
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(ok.stdout, `${sha256(body)}\n`, 'exactly the 64 hex digits and a newline: nothing else for `$(...)` to carry');
    assert.match(ok.stdout, /^[0-9a-f]{64}\n$/);
    // the same digest the SHA256SUMS line carries for that file
    assert.equal(sha256sumsText([{ name: path.basename(zip), bytes: body }]), `${ok.stdout.trim()}  ${path.basename(zip)}\n`);
    for (const args of [[], [zip, zip], [path.join(TMP, 'missing.zip')]]) {
      const bad = spawnSync(process.execPath, [cli, 'sha256', ...args], { encoding: 'utf8', timeout: 60_000 });
      assert.equal(bad.status, 1, `sha256 ${args.length} arg(s) must fail`);
      assert.equal(bad.stdout, '', 'a failure prints no digest');
      assert.match(bad.stderr, /^release-tools: /);
    }
  }

  // ------------------------------------------------------------------ round 2: what the ZIP may hold, entry by entry
  {
    const ok = ['Statfeed/', 'Statfeed/node.exe', 'Statfeed/Statfeed.cmd', 'Statfeed/LICENSE', 'Statfeed/README.txt', 'Statfeed/THIRD-PARTY-NOTICES.txt',
      'Statfeed/uninstall.ps1', 'Statfeed/server/', 'Statfeed/server/dist/', 'Statfeed/server/dist/index.js', 'Statfeed/server/dist/doctor.js', 'Statfeed/server/dist/uninstall.js',
      'Statfeed/node_modules/', 'Statfeed/node_modules/better-sqlite3/', 'Statfeed/node_modules/better-sqlite3/package.json', 'Statfeed/node_modules/better-sqlite3/LICENSE',
      'Statfeed/node_modules/better-sqlite3/lib/', 'Statfeed/node_modules/better-sqlite3/lib/index.js', 'Statfeed/node_modules/better-sqlite3/lib/methods/',
      'Statfeed/node_modules/better-sqlite3/lib/methods/backup.js', 'Statfeed/node_modules/better-sqlite3/build/', 'Statfeed/node_modules/better-sqlite3/build/Release/',
      'Statfeed/node_modules/better-sqlite3/build/Release/better_sqlite3.node', 'Statfeed/web/', 'Statfeed/web/dist/', 'Statfeed/web/dist/index.html',
      'Statfeed/web/dist/assets/', 'Statfeed/web/dist/assets/index-BZeUr37_.js', 'Statfeed/web/dist/assets/rajdhani-latin-500-normal-ByNUCHrt.woff2'];
    assert.deepEqual(zipEntriesProblems(ok), [], 'the layout build-release.mjs makes passes');
    for (const [extra, re] of [
      ['Statfeed/data/statfeed.db', /forbidden in the ZIP: Statfeed\/data\/statfeed\.db/], ['Statfeed/x.db-wal', /forbidden/], ['Statfeed/web/dist/a.raw.json', /forbidden/],
      ['Statfeed/config.json', /forbidden/], ['Statfeed/node.pdb', /forbidden/], ['Statfeed/.smoke/', /forbidden/], ['Statfeed/.node-dist/x.zip', /forbidden/],
      ['Statfeed/server/dist/server.log', /forbidden/], ['Statfeed/node_modules/bindings/bindings.js', /not on the ZIP allowlist/],
      ['Statfeed/node_modules/better-sqlite3/build/Debug/better_sqlite3.node', /not on the ZIP allowlist/], ['Statfeed/web/dist/x.exe', /not on the ZIP allowlist/],
      ['Statfeed/notes.md', /not on the ZIP allowlist/],
    ]) assert.ok(zipEntriesProblems([...ok, extra]).some((p) => re.test(p)), `${extra} has to fail the ZIP check`);
    // round 2: the license files are REQUIRED, not only allowed (a ZIP without them is not distributable)
    for (const r of ['Statfeed/LICENSE', 'Statfeed/THIRD-PARTY-NOTICES.txt', 'Statfeed/README.txt']) {
      assert.ok(ZIP_REQUIRED.includes(r), `${r} is required`);
      assert.deepEqual(zipEntriesProblems(ok.filter((e) => e !== r)), [`missing from the ZIP: ${r}`]);
    }
    assert.deepEqual(zipEntriesProblems(['Statfeed\\node.exe', ...ok.slice(2)]), [], 'a Windows listing with backslashes reads the same');
  }

  // ------------------------------------------------------------------ round 2: the wiring of build-release.mjs (Windows only)
  // The functions it calls are tested above; the ORDER in which the build calls them was not (found by the round 2
  // mutation round). Read as text, like the .ps1 files: it dies on any OS but Windows.
  {
    const br = fs.readFileSync(path.join(ROOT, 'scripts', 'build-release.mjs'), 'utf8');
    const pos = (needle) => { const i = br.indexOf(needle); assert.ok(i >= 0, `build-release.mjs lost a step: ${needle}`); return i; };
    // the pin - both values from the environment, or both from ci.yml - checked before the ZIP is even kept; the
    // signature read from the file BEFORE node.exe runs; node.exe runs once, for its version, after both
    assert.match(br, /if \(Boolean\(v\) !== Boolean\(h\)\) throw/);
    assert.ok(pos('checkPinnedNode({ zipSha256: sha256(nodeZip), pin, shasumsText })') < pos('fs.writeFileSync(path.join(work, dist.zip), nodeZip)'), 'the pin before anything else');
    assert.ok(pos('Get-AuthenticodeSignature -LiteralPath') < pos('checkNodeSignature(JSON.parse(sig.stdout'), 'the signature verdict');
    assert.ok(pos('checkNodeSignature(JSON.parse(sig.stdout') < pos("spawnSync(nodeExe, ['--version']"), 'Authenticode BEFORE node.exe runs');
    assert.equal(br.split('spawnSync(nodeExe').length - 1, 1, 'node.exe runs exactly once in the checks (for its version)');
    // the signature is read by Windows PowerShell started by its full path with ITS module folder as PSModulePath
    // (windowsPowerShellEnv, above) - whoever started the build: pwsh (the release job), cmd.exe or Windows PowerShell
    assert.match(br, /\nconst powershellExe = path\.join\(system32, 'WindowsPowerShell', 'v1\.0', 'powershell\.exe'\);\n/);
    const psCall = br.match(/\nconst sig = spawnSync\(powershellExe, \[([\s\S]*?)\], (\{ encoding: [^\n]*?\})\);\n/) ?? assert.fail('build-release.mjs: the signature is not read by a spawnSync of powershellExe');
    assert.ok(psCall[1].includes('Get-AuthenticodeSignature -LiteralPath'), 'that spawnSync is the signature check');
    assert.equal(psCall[2], "{ encoding: 'utf8', env: windowsPowerShellEnv(process.env, powershellExe) }", 'with windowsPowerShellEnv of that very executable');
    const brCode = br.split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n');
    assert.deepEqual(brCode.match(/'powershell\.exe'|pwsh/gi), ["'powershell.exe'"], 'no other PowerShell is started by the build');
    assert.equal(brCode.split('spawnSync(powershellExe').length - 1, 1, 'one Windows PowerShell, the signature check');
    // only better-sqlite3 goes into node_modules - never bindings / file-uri-to-path
    assert.deepEqual(COPIED_PACKAGES, ['better-sqlite3']);
    const copied = [...br.matchAll(/nm\('([^']+)'\)/g)].map((m) => m[1]).concat(br.match(/for \(const rel of \[([^\]]+)\]\)/)[1].match(/'[^']+'/g).map((q) => q.slice(1, -1)));
    assert.ok(copied.length >= 4, 'the copies are not blind');
    for (const c of copied) assert.ok(c.startsWith('better-sqlite3/'), `build-release.mjs copies ${c} into the ZIP`);
    // after the tar, the listing against the allowlist - a failure deletes the artifact, and the release name
    // only exists once the listing passed
    assert.ok(pos("run(path.join(system32, 'tar.exe'), ['-a', '-c'") < pos("['-t', '-f', path.basename(zipPartial)]"));
    assert.match(br, /const problems = zipEntriesProblems\(listing\.stdout\.split\(\/\\r\?\\n\/\)\);\r?\nif \(problems\.length\) \{\r?\n\s+fs\.rmSync\(zipPartial, \{ force: true \}\);/);
    assert.ok(pos('const problems = zipEntriesProblems(') < pos('fs.renameSync(zipPartial, zip)'));
    // the launcher is LAUNCHER_CMD (tested below), and the smoke runs the doctor THROUGH it, with the shipped node.exe,
    // against the running smoke instance, before the ZIP exists - checking the version this build injects
    assert.match(br, /fs\.writeFileSync\(path\.join\(app, 'Statfeed\.cmd'\), LAUNCHER_CMD\);/);
    assert.match(br, /serverBundleOptions\(\{ root, outdir: path\.join\(app, 'server', 'dist'\), version \}\)/, 'the bundle gets the version of package.json');
    assert.match(br, /\['\/d', '\/c', path\.join\(app, 'Statfeed\.cmd'\), 'doctor', '--json'\]/);
    assert.match(br, /if \(report\.version !== version\) fail\(/);
    assert.match(br, /if \(running\?\.ok !== true\) fail\(/);
    assert.match(br, /if \(doc\.status !== 0 && doc\.status !== 1\) fail\(/);
    assert.ok(pos("if (child.exitCode !== null) fail(`the artifact exited") < pos("'doctor', '--json']") && pos("'doctor', '--json']") < pos("await new Promise((resolve) => child.on('exit', resolve));"),
      'the doctor runs while the smoke instance is up');
    assert.ok(pos("'doctor', '--json']") < pos("step('Compressing')"), 'a bundle whose doctor fails never becomes a ZIP');
  }

  // ------------------------------------------------------------------ Statfeed.cmd: `Statfeed.cmd doctor [--json] [--share]`
  // (the install guide's contract; cmd.exe itself runs it in the release smoke, on Windows)
  {
    const lines = LAUNCHER_CMD.split('\r\n');
    assert.ok(LAUNCHER_CMD.endsWith('\r\n') && !/[^\r]\n/.test(LAUNCHER_CMD) && !/[^\x00-\x7f]/.test(LAUNCHER_CMD), 'Statfeed.cmd: CRLF and ASCII');
    assert.equal(lines[0], '@echo off');
    assert.equal(lines[1], 'if /i "%~1"=="doctor" goto doctor', 'the first argument "doctor", in any case, goes to the doctor');
    assert.equal(lines[2], '"%~dp0node.exe" "%~dp0server\\dist\\index.js"', 'anything else starts Statfeed, as before (with no arguments)');
    assert.equal(lines[3], 'exit /b %errorlevel%');
    assert.equal(lines[4], ':doctor');
    assert.equal(lines[5], '"%~dp0node.exe" "%~dp0server\\dist\\doctor.js" %2 %3 %4 %5 %6 %7 %8 %9', 'the doctor gets every argument after "doctor"');
    assert.equal(lines[6], 'exit /b %errorlevel%', "and the caller gets the doctor's exit code");
    assert.deepEqual(SERVER_ENTRY_POINTS, ['index', 'doctor', 'uninstall']);
    for (const f of ['Statfeed/Statfeed.cmd', 'Statfeed/server/dist/doctor.js']) {
      assert.ok(ZIP_REQUIRED.includes(f), `${f} is required in the ZIP`);
    }
    // README.txt tells a person how to run it
    assert.match(readmeText({ version: '0.2.0', repoUrl: 'https://github.com/luma-kama/statfeed' }), /Statfeed\.cmd doctor --json --share/);
  }

  // ------------------------------------------------------------------ the REAL bundles → the notices list what ships
  const esbuild = await import('esbuild');
  const built = await esbuild.build(serverBundleOptions({ outdir: path.join(TMP, 'out'), version: '0.0.0', write: false }));
  const pk = await releasePackages({ serverMetafile: built.metafile });
  const names = (dirs) => new Set(dirs.map((d) => readPackage(d).name));
  const server = names(pk.server);
  const web = names(pk.web);
  for (const p of ['fastify', '@fastify/static', '@fastify/websocket', 'ws', 'pino', 'find-my-way']) assert.ok(server.has(p), `${p} is in the server bundle`);
  assert.ok(!server.has('better-sqlite3'), 'the native addon stays OUT of the server bundle (external)');
  assert.deepEqual([...web].sort(), ['@fontsource/rajdhani', 'react', 'react-dom', 'scheduler'], `the web bundle is react + the font, got ${[...web]}`);
  const all = names(pk.all);
  for (const p of COPIED_PACKAGES) assert.ok(all.has(p), `${p} ships next to the bundle (copied into the ZIP)`);
  for (const dev of ['vite', 'vitest', 'typescript', 'esbuild', 'tsx', 'jsdom', '@vitejs/plugin-react', 'rolldown', '@types/node', 'prebuild-install'])
    assert.ok(!all.has(dev), `${dev} is a build tool, not part of the distribution`);
  const text = noticesText({ appVersion: '0.0.0', packages: pk.all.map(readPackage), node });
  for (const d of pk.all) {
    const p = readPackage(d);
    assert.ok(text.includes(`\n${p.name} ${p.version}\nLicense: ${p.license}\n`), `${p.name}@${p.version} is missing from the notices`);
  }
  // round 2: `bindings` and `file-uri-to-path` do not ship (the explicit nativeBinding never loads them) — not in the
  // notices, not in the "Components:" line
  assert.deepEqual(COPIED_PACKAGES, ['better-sqlite3']);
  for (const gone of ['bindings', 'file-uri-to-path']) {
    assert.ok(!all.has(gone), `${gone} no longer ships`);
    assert.doesNotMatch(text.split('\n\n')[1] ?? '', new RegExp(`\\b${gone}\\b`), `${gone} left the Components line`);
  }
  // round 2: the Rajdhani OFL text is IN the notices — OFL clause 2 is met there, since OFL.txt does not go in the ZIP
  const rajdhani = text.slice(text.indexOf('\n@fontsource/rajdhani '), text.indexOf('\n' + '='.repeat(80), text.indexOf('\n@fontsource/rajdhani ') + 1));
  assert.match(rajdhani, /Copyright \(c\) 2014 Indian Type Foundry/);
  assert.match(rajdhani, /SIL OPEN FONT LICENSE Version 1\.1 - 26 February 2007/);
  assert.match(rajdhani, /PERMISSION & CONDITIONS/);
  // round 2: abstract-logging ships no license file; its note cites the link its Readme gives
  assert.match(text, /\nabstract-logging 2\.0\.1\nLicense: MIT\n[^\n]*\nNote: the package ships no license file: .*its Readme links the license at http:\/\/jsumners\.mit-license\.org\/\n/);
  assert.ok(pk.all.every((d) => readPackage(d).noticeText === null || text.includes(readPackage(d).noticeText)), 'every NOTICE that ships is in the notices');
  console.log(`  release notices: ${pk.all.length} packages (server ${pk.server.length}, web ${pk.web.length}, copied ${COPIED_PACKAGES.length})`);

  // ------------------------------------------------------------------ the doctor IN the release bundle, run for real
  // The very options build-release.mjs uses, written to <app>/server/dist like the ZIP, then `node doctor.js` - from a
  // folder with no package.json above it, as in the ZIP: the version it reports can only be the one frozen into the bundle.
  {
    const rel = path.join(TMP, 'doctor-app');
    const out = path.join(rel, 'server', 'dist');
    const r = await esbuild.build({ ...serverBundleOptions({ root: ROOT, outdir: out, version: '9.8.7' }) });
    assert.deepEqual(Object.keys(r.metafile.outputs).map((f) => path.basename(f)).sort(), ['doctor.js', 'index.js', 'uninstall.js'], 'one file per program, no shared chunk');
    assert.ok(!Object.keys(r.metafile.inputs).some((i) => i.includes('better-sqlite3')), 'the doctor bundle does not pull the native addon in');
    const { spawnSync } = await import('node:child_process');
    const home = path.join(TMP, 'doctor-home');
    fs.mkdirSync(home, { recursive: true });
    const net = await import('node:net');
    const freePort = () => new Promise((res, rej) => { const sv = net.createServer(); sv.on('error', rej); sv.listen(0, '127.0.0.1', () => { const { port } = sv.address(); sv.close(() => res(port)); }); });
    // hermetic: its own home, data, config and skins; ports from the OS; never the real ini
    const env = {
      PATH: process.env.PATH ?? '', HOME: home, USERPROFILE: home, LOCALAPPDATA: home, APPDATA: home, XDG_CONFIG_HOME: home, XDG_DATA_HOME: home,
      STATFEED_SKIP_INI: '1', STATFEED_DATA_DIR: path.join(rel, 'data'), STATFEED_CONFIG_DIR: path.join(home, 'config'), STATFEED_SKINS_DIR: path.join(home, 'skins'),
      STATFEED_PORT: String(await freePort()), RL_PORT: String(await freePort()),
    };
    const doctor = (...args) => spawnSync(process.execPath, [path.join(out, 'doctor.js'), ...args], { cwd: home, env, encoding: 'utf8', timeout: 60_000 });
    for (const args of [['--json'], ['--json', '--share']]) {
      const d = doctor(...args);
      assert.ok(d.status === 0 || d.status === 1, `doctor ${args.join(' ')} exited ${d.status}:\n${d.stdout}${d.stderr}`);
      const lines = d.stdout.split('\n').filter((l) => l.trim());
      assert.equal(lines.length, 1, `doctor ${args.join(' ')}: exactly one line on stdout`);
      const report = JSON.parse(lines[0]);
      assert.equal(report.version, '9.8.7', `the bundled doctor reports the injected version, not ${report.version}`);
      assert.notEqual(report.version, '0.0.0-dev');
      assert.equal(report.checks[0].id, 'node-version');
      assert.equal(report.checks.length, 13, 'every check ran');
    }
    const human = doctor();
    assert.match(human.stdout, /^Statfeed doctor 9\.8\.7\n/, 'the human report says the version on its first line');
    const bad = doctor('--nope');
    assert.equal(bad.status, 2, 'bad usage is exit 2');
    assert.ok(!fs.existsSync(path.join(rel, 'data')), 'the doctor wrote nothing (no data folder)');
  }

  // ------------------------------------------------------------------ the native addon in the PORTABLE layout
  // server/src/db.ts hands better-sqlite3 the addon's path explicitly when it runs as the release bundle, so `bindings`
  // never searches (it tries build\Debug before build\Release). From the source tree, the package's own lookup.
  const { portableNativeBinding } = await import(pathToFileURL(path.join(ROOT, 'server', 'src', 'db.ts')).href);
  const app = path.join(TMP, 'app');
  const ADDON = path.join(app, 'node_modules', 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node');
  const bundleUrl = pathToFileURL(path.join(app, 'server', 'dist', 'index.js')).href;
  // round 2: only with the MARKER of the portable layout (node.exe at the app root) AND the addon file present
  const logs = [];
  const tem = (...ps) => (p) => ps.includes(p);
  assert.equal(portableNativeBinding(bundleUrl, tem(path.join(app, 'node.exe'), ADDON), (l) => logs.push(l)), ADDON, 'portable layout: the Release addon next to the app, explicitly');
  assert.equal(portableNativeBinding(bundleUrl, tem(ADDON), (l) => logs.push(l)), undefined, 'server/dist without the node.exe marker (tsc output in a checkout) is not the portable layout');
  assert.deepEqual(logs, [], 'no log when the layout simply is not the portable one');
  assert.equal(portableNativeBinding(bundleUrl, tem(path.join(app, 'node.exe')), (l) => logs.push(l)), undefined, 'marker without the addon: the package lookup…');
  assert.equal(logs.length, 1, '…and ONE log line saying so');
  assert.match(logs[0], /portable layout without its SQLite addon/);
  for (const dev of [path.join(ROOT, 'server', 'src', 'db.ts'), path.join(app, 'dist', 'index.js'), path.join(app, 'server', 'src', 'db.js'), path.join(app, 'web', 'dist', 'x.js')]) {
    assert.equal(portableNativeBinding(pathToFileURL(dev).href, () => true), undefined, `${dev}: not the portable layout — the package's own lookup`);
  }
  assert.equal(portableNativeBinding(), undefined, 'the source tree itself (tsx, tests) keeps the default');
  // ...and for real: the db code bundled into <app>/server/dist, next to a better-sqlite3 WITHOUT the `bindings` package
  // and with a planted build/Debug addon. The default lookup cannot even start there; the explicit path opens the db.
  const addonDst = path.join(app, 'node_modules', 'better-sqlite3');
  for (const rel of ['package.json', 'lib', path.join('build', 'Release', 'better_sqlite3.node')]) {
    fs.cpSync(path.join(ROOT, 'node_modules', 'better-sqlite3', rel), path.join(addonDst, rel), { recursive: true });
  }
  fs.mkdirSync(path.join(addonDst, 'build', 'Debug'), { recursive: true });
  fs.writeFileSync(path.join(addonDst, 'build', 'Debug', 'better_sqlite3.node'), 'planted: never load me');
  // the marker of the portable layout (in the release it is the real node.exe; the probes run under this test's node)
  fs.writeFileSync(path.join(app, 'node.exe'), '');
  const probe = (name, body) => {
    const entry = path.join(TMP, `${name}.ts`);
    fs.writeFileSync(entry, body);
    return entry;
  };
  const dbTs = JSON.stringify(path.join(ROOT, 'server', 'src', 'db.ts'));
  const entries = [
    probe('probe-portable', `import { openDb } from ${dbTs};\nconst db = openDb(process.argv[2]);\nconsole.log('opened', db.pragma('journal_mode', { simple: true }));\ndb.close();\n`),
    probe('probe-default', "import Database from 'better-sqlite3';\nnew Database(process.argv[2]).close();\nconsole.log('opened');\n"),
  ];
  await esbuild.build({ ...serverBundleOptions({ root: ROOT, outdir: path.join(app, 'server', 'dist'), version: '0.0.0' }), entryPoints: entries });
  const { spawnSync } = await import('node:child_process');
  const runProbe = (name) => spawnSync(process.execPath, [path.join(app, 'server', 'dist', `${name}.js`), path.join(TMP, `${name}.db`)], { encoding: 'utf8', timeout: 60_000 });
  const ok = runProbe('probe-portable');
  assert.equal(ok.status, 0, `the portable bundle could not open the db with the explicit addon path:\n${ok.stdout}${ok.stderr}`);
  assert.match(ok.stdout, /^opened wal$/m);
  const semExplicito = runProbe('probe-default');
  assert.notEqual(semExplicito.status, 0, 'the default lookup worked without `bindings` — the probe is not proving anything');
  assert.match(semExplicito.stderr, /Cannot find (?:module|package) 'bindings'/, 'the default lookup goes through `bindings`');
  // the pre-flight of install.ps1 - its JS, taken from the script ('' is PowerShell's quote), run here
  // on the addon copied above: exit 0 when the addon loads; exit 3 and ONE line saying why when it does not
  const preJs = inst.match(/\$code = '((?:[^']|'')*)'\r?\n/)[1].replace(/''/g, "'");
  const preflight = (addon) => spawnSync(process.execPath, ['-e', preJs, addonDst, addon], { encoding: 'utf8', timeout: 60_000 });
  const loads = preflight(path.join(addonDst, 'build', 'Release', 'better_sqlite3.node'));
  assert.equal(loads.status, 0, `the pre-flight refused a good addon:\n${loads.stdout}${loads.stderr}`);
  for (const bad of [path.join(addonDst, 'build', 'Debug', 'better_sqlite3.node'), path.join(addonDst, 'build', 'Release', 'missing.node')]) {
    const r = preflight(bad);
    assert.equal(r.status, 3, `the pre-flight let ${bad} through`);
    assert.equal(r.stderr.trim().split('\n').length, 1, `one line of reason, for the JSON error:\n${r.stderr}`);
    assert.ok(r.stderr.trim().length > 10, 'and a reason in it');
  }
  // round 2: without the marker the same db code takes the package lookup — and, with no `bindings` (as in the ZIP), fails
  // loudly instead of loading anything
  fs.rmSync(path.join(app, 'node.exe'));
  const semMarca = runProbe('probe-portable');
  assert.notEqual(semMarca.status, 0, 'without the marker the explicit path was still used');
  assert.match(semMarca.stderr, /Cannot find (?:module|package) 'bindings'/);
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}

console.log('release-tools.test.mjs ok');
