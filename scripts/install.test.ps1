# install.test.ps1 - install.ps1 and uninstall.ps1 for real, on a Windows CI machine: the refusals (a wrong SHA-256, a
# node.exe not signed by the OpenJS Foundation, a ZIP without a file the install promises or with a folder in its place,
# an elevated session, an uninstall where install.json is missing), the update over a RUNNING Statfeed, a match in
# progress, another Statfeed running, install.ps1 in a Windows PowerShell started under PowerShell 7 (pwsh), uninstall
# -WhatIf, a tampered install.json, and the "Uninstall Statfeed" Start menu shortcut run under the Restricted execution
# policy.
# Run by the release job of .github/workflows/ci.yml, after the first install test, on the ZIP it has just built:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install.test.ps1 -ZipPath release\Statfeed-<v>-win-x64.zip
# It installs into the REAL per-user folder (%LOCALAPPDATA%\Programs\Statfeed), stops the processes it finds there and
# deletes that folder's data\ at the end: it refuses to run outside GitHub Actions, or where Statfeed is installed.
# The scripts run the way a person runs them: each in a new Windows PowerShell, as a file (exit code 1 on failure) or as
# the text of a script block (what `irm ... | iex` does). The stand-ins below listen on 8123-8132 on purpose: that is
# the range install.ps1 looks at, and this machine is a throwaway CI runner.
# Every check prints PASS or FAIL; one FAIL, or an error, fails the job.
param(
  [Parameter(Mandatory = $true)][string]$ZipPath
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 3.0
$ProgressPreference = 'SilentlyContinue'
$script:fails = 0
$script:started = New-Object System.Collections.Generic.List[int]   # the stand-in processes this test starts

function Assert($Cond, [string]$Name) {
  if ($Cond) { Write-Host "PASS  $Name" } else { Write-Host "FAIL  $Name"; $script:fails++ }
}

# a property of a parsed JSON object, or $null (strict mode would throw on a missing one)
function P($obj, [string]$name) {
  if ($null -eq $obj) { return $null }
  $p = $obj.PSObject.Properties[$name]
  if ($p) { return $p.Value }
  return $null
}

# Runs install.ps1 or uninstall.ps1 in a NEW Windows PowerShell - as a file, or (-AsText) as the text of a script block -
# and returns its exit code, its output, its last non-empty line and the JSON object of its last JSON line. -Restricted
# (with -AsText): under the default execution policy of a Windows client, the way `irm ... | iex` runs on most machines.
# -UnderPwsh <pwsh.exe> (with -AsText): that Windows PowerShell is started by cmd.exe, started by PowerShell 7 - the shape of
# the release build (pwsh, npm, node, powershell.exe) and of a tool or an agent run from a pwsh window. pwsh corrects
# PSModulePath only for a powershell.exe it starts itself; this one inherits pwsh's, with PowerShell 7's module folders first.
function Invoke-Script([string]$File, [string[]]$Arguments, [switch]$AsText, [switch]$Restricted, [string]$UnderPwsh) {
  $exe = Join-Path $PSHOME 'powershell.exe'
  if ($AsText) {
    $quoted = @($Arguments | ForEach-Object { if ($_ -like '-*') { $_ } else { "'" + ($_ -replace "'", "''") + "'" } }) -join ' '
    $cmd = "`$ProgressPreference = 'SilentlyContinue'; & ([scriptblock]::Create((Get-Content -Raw -LiteralPath '" + ($File -replace "'", "''") + "'))) " + $quoted
    $policy = @()
    if ($Restricted) { $policy = @('-ExecutionPolicy', 'Restricted') }
    $argv = @('-NoProfile', '-NonInteractive') + $policy + @('-EncodedCommand', [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($cmd)))
    if ($UnderPwsh) {
      # no argument above has a space or a quote in it: nothing for pwsh or cmd.exe to quote again
      $chain = "& '" + (Join-Path $env:SystemRoot 'System32\cmd.exe') + "' /d /c '" + $exe + "' " + ($argv -join ' ') + '; exit $LASTEXITCODE'
      $argv = @('-NoProfile', '-NonInteractive', '-EncodedCommand', [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($chain)))
      $exe = $UnderPwsh
    }
  } else {
    if ($UnderPwsh) { throw 'Invoke-Script: -UnderPwsh goes with -AsText' }
    $argv = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', $File) + $Arguments
  }
  $eap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $out = @(& $exe @argv 2>&1 | ForEach-Object { '{0}' -f $_ }) } finally { $ErrorActionPreference = $eap }
  $code = $LASTEXITCODE
  foreach ($l in $out) { Write-Host ('    | {0}' -f $l) }
  $lines = @($out | Where-Object { $_ -match '\S' })
  $last = ''
  if ($lines.Count -gt 0) { $last = $lines[-1] }
  $json = $null
  $jsonLines = @($lines | Where-Object { $_.TrimStart().StartsWith('{') })
  if ($jsonLines.Count -gt 0) { try { $json = $jsonLines[-1] | ConvertFrom-Json } catch { $json = $null } }
  return New-Object PSObject -Property @{ Code = $code; Json = $json; Last = $last; Output = ($out -join "`n") }
}

# a native command with its output and exit code (stderr lines included, never an error of their own)
function Invoke-Native([string]$Exe, [string[]]$Arguments) {
  $eap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $out = @(& $Exe @Arguments 2>&1 | ForEach-Object { '{0}' -f $_ }) } finally { $ErrorActionPreference = $eap }
  return New-Object PSObject -Property @{ Code = $LASTEXITCODE; Output = ($out -join "`n").Trim() }
}

function Get-Ping([int]$Port) {
  try { return (Invoke-RestMethod -Uri ('http://127.0.0.1:{0}/api/ping' -f $Port) -TimeoutSec 5 -UseBasicParsing) } catch { return $null }
}

function Get-Marker([int]$Port) {
  try { return (P (Invoke-RestMethod -Uri ('http://127.0.0.1:{0}/api/settings/ui.ciUpgradeMarker' -f $Port) -TimeoutSec 10 -UseBasicParsing) 'value') } catch { return $null }
}

function Get-UrlPort($json) {
  $u = P $json 'url'
  if (-not $u) { return 0 }
  return ([uri]$u).Port
}

function Get-RunningId($json) { return [int](P (Get-Ping (Get-UrlPort $json)) 'pid') }

function Get-ExePath([int]$Id) {
  if ($Id -le 0) { return $null }
  $proc = Get-Process -Id $Id -ErrorAction SilentlyContinue
  if (-not $proc) { return $null }
  try { return $proc.Path } catch { return $null }
}

function Test-Alive([int]$Id) { return ($Id -gt 0 -and [bool](Get-Process -Id $Id -ErrorAction SilentlyContinue)) }

function Test-SamePath([string]$a, [string]$b) {
  if (-not $a -or -not $b) { return $false }
  return [string]::Equals([IO.Path]::GetFullPath($a), [IO.Path]::GetFullPath($b), [StringComparison]::OrdinalIgnoreCase)
}

# stops a process this test knows (by its id) and waits for it to be gone
function Stop-Known([int]$Id) {
  if (-not (Test-Alive $Id)) { return }
  Stop-Process -Id $Id -Force
  for ($i = 0; $i -lt 100 -and (Test-Alive $Id); $i++) { Start-Sleep -Milliseconds 100 }
  if (Test-Alive $Id) { throw ('process {0} did not stop' -f $Id) }
}

# SHA-256 of a file another process may hold open (SQLite opens its files for reading and writing, shared)
function Get-SharedHash([string]$Path) {
  $fs = [IO.File]::Open($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  try { return ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($fs)) -replace '-', '').ToLowerInvariant() } finally { $fs.Dispose() }
}

function Get-FirstLine([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  return [string](Get-Content -LiteralPath $Path -TotalCount 1)
}

function Get-LnkTarget([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  return (New-Object -ComObject WScript.Shell).CreateShortcut($Path).TargetPath
}

# a port of the range install.ps1 looks at (8123-8132) that nothing listens on
function Get-FreeCandidatePort([int[]]$Exclude) {
  foreach ($p in 8123..8132) {
    if ($Exclude -contains $p) { continue }
    $l = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $p)
    try { $l.Start(); $l.Stop(); return $p } catch { continue }
  }
  throw 'no free port in 8123-8132'
}

# a stand-in Statfeed: `exe` (a node.exe) running fake-statfeed.js on `port`, answering /api/ping with its own process
# id and /api/live with a live frame ('live') or the waiting status ('idle')
function Start-StandIn([string]$Exe, [int]$Port, [string]$Mode) {
  $proc = Start-Process -FilePath $Exe -ArgumentList ('"{0}" {1} {2}' -f $FakeJs, $Port, $Mode) -WorkingDirectory $Work -WindowStyle Minimized -PassThru
  $script:started.Add($proc.Id)
  for ($i = 0; $i -lt 50; $i++) {
    if ((P (Get-Ping $Port) 'pid') -eq $proc.Id) { return $proc }
    Start-Sleep -Milliseconds 200
  }
  throw ('the stand-in on port {0} did not answer' -f $Port)
}

# settings[key] read from a COPY of the database files in `dir`, by the installed node.exe and its SQLite addon (the
# copy is opened read-write, so it recovers its -wal as Statfeed would)
function Read-SettingFromCopy([string]$Dir, [string]$Key) {
  $copy = Join-Path $Work ('db-copy-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $copy | Out-Null
  Get-ChildItem -LiteralPath $Dir -Force -File | Where-Object { $_.Name -like 'statfeed.db*' } | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $copy $_.Name) }
  $pkg = Join-Path $InstallDir 'node_modules\better-sqlite3'
  $js = 'const D=require(process.argv[1]);const db=new D(process.argv[3],{nativeBinding:process.argv[2]});const r=db.prepare(''SELECT value FROM settings WHERE key = ?'').get(process.argv[4]);console.log(r?r.value:''<none>'');db.close()'
  return (Invoke-Native $NodeExe @('-e', $js, $pkg, (Join-Path $pkg 'build\Release\better_sqlite3.node'), (Join-Path $copy 'statfeed.db'), $Key)).Output
}

$InstallDir = Join-Path $env:LOCALAPPDATA 'Programs\Statfeed'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'install.test.ps1 installs into, and deletes, the real per-user Statfeed folder: it only runs on a GitHub Actions machine' }
if (Test-Path -LiteralPath $InstallDir) { throw ('{0} exists: this test only runs where Statfeed is not installed' -f $InstallDir) }

$InstallPs1 = Join-Path $PSScriptRoot 'install.ps1'
$UninstallPs1 = Join-Path $PSScriptRoot 'uninstall.ps1'
$NodeExe = Join-Path $InstallDir 'node.exe'
$DataDir = Join-Path $InstallDir 'data'
$Db = Join-Path $DataDir 'statfeed.db'
$MenuLnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'Statfeed.lnk'
$UninstallLnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'Uninstall Statfeed.lnk'
$PowerShellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$ZipPath = (Resolve-Path -LiteralPath $ZipPath).ProviderPath
$tempRoot = $env:RUNNER_TEMP
if (-not $tempRoot) { $tempRoot = $env:TEMP }
$Work = Join-Path $tempRoot ('statfeed-install-test-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $Work | Out-Null
$FakeJs = Join-Path $Work 'fake-statfeed.js'
Set-Content -LiteralPath $FakeJs -Encoding ASCII -Value @'
// a stand-in for install.test.ps1: answers like Statfeed on /api/ping and /api/live, and nothing else
const http = require('http');
const port = Number(process.argv[2]);
const mode = process.argv[3];
http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/api/ping') return res.end(JSON.stringify({ statfeed: true, pid: process.pid }));
  if (req.url === '/api/live') return res.end(JSON.stringify(mode === 'live' ? { type: 'live', score: [0, 0], players: [] } : { type: 'status', phase: 'waiting' }));
  res.statusCode = 404;
  res.end('{}');
}).listen(port, '127.0.0.1');
'@

# the PSModulePath this Windows PowerShell started with (6b starts one with PowerShell 7's module folders first, on purpose)
Write-Host ('INFO  PSModulePath of this Windows PowerShell: {0}' -f $env:PSModulePath)

try {
  # ------------------------------------------------------------------ 1. the scripts parse in Windows PowerShell 5.1
  Assert ($PSVersionTable.PSVersion.Major -eq 5) ('this runs in Windows PowerShell 5 (the oldest install.ps1 accepts): {0}' -f $PSVersionTable.PSVersion)
  foreach ($f in @($InstallPs1, $UninstallPs1, $PSCommandPath)) {
    $tokens = $null
    $errors = $null
    $null = [System.Management.Automation.Language.Parser]::ParseFile($f, [ref]$tokens, [ref]$errors)
    Assert ($errors.Count -eq 0) ('{0} parses' -f (Split-Path -Leaf $f))
    foreach ($pe in $errors) { Write-Host ('    {0}:{1}: {2}' -f (Split-Path -Leaf $f), $pe.Extent.StartLineNumber, $pe.Message) }
  }

  # ------------------------------------------------------------------ 2. Test-AppEntry, on this machine's .NET, in both scripts
  # "data." and "data " are "data" to Windows: never an app file to move or delete
  $appNames = @('node.exe', 'server', 'node_modules', 'web', 'README.txt', 'LICENSE', 'THIRD-PARTY-NOTICES.txt', 'uninstall.ps1', 'Statfeed.cmd', 'CI-UPGRADE.txt')
  $notApp = @('data', 'DATA', 'Data', 'data.', 'data ', 'data. ', 'data..', ' data', '.staging-1', '.previous-1', '..', '.', 'a\b', '..\data', 'data\x', 'x/../data', 'C:\Windows', 'x:y', '')
  foreach ($f in @($InstallPs1, $UninstallPs1)) {
    $tokens = $null
    $errors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($f, [ref]$tokens, [ref]$errors)
    $fn = $ast.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Test-AppEntry' }, $true)
    Assert ($null -ne $fn) ('{0} has Test-AppEntry' -f (Split-Path -Leaf $f))
    if ($null -eq $fn) { continue }
    $probe = [scriptblock]::Create('param($InstallDir, $Names)' + "`r`n" + $fn.Extent.Text + "`r`n" + 'foreach ($n in $Names) { New-Object PSObject -Property @{ Name = $n; Ok = [bool](Test-AppEntry $n) } }')
    foreach ($row in @(& $probe $InstallDir ($appNames + $notApp))) {
      $want = $appNames -contains $row.Name
      Assert ($row.Ok -eq $want) ('{0}: Test-AppEntry "{1}" = {2}' -f (Split-Path -Leaf $f), $row.Name, $want)
    }
  }

  # ------------------------------------------------------------------ 3. v1 = the ZIP just built; v2 = the same with another version and SHA-256
  $sha1 = (Get-FileHash -Algorithm SHA256 -LiteralPath $ZipPath).Hash.ToLowerInvariant()
  $tree = Join-Path $Work 'v2'
  Expand-Archive -LiteralPath $ZipPath -DestinationPath $tree
  $readme = Join-Path $tree 'Statfeed\README.txt'
  $text = [IO.File]::ReadAllText($readme)
  if (-not ($text -match '^Statfeed (\d+)\.(\d+)\.(\d+) for Windows')) { throw 'README.txt of the ZIP has no version line' }
  $v1 = '{0}.{1}.{2}' -f $Matches[1], $Matches[2], $Matches[3]
  $v2 = '{0}.{1}.{2}' -f $Matches[1], $Matches[2], ([int]$Matches[3] + 1)
  [IO.File]::WriteAllText($readme, ($text -replace '^Statfeed \d+\.\d+\.\d+ for Windows', ('Statfeed {0} for Windows' -f $v2)))
  Set-Content -LiteralPath (Join-Path $tree 'Statfeed\CI-UPGRADE.txt') -Value ('only in {0}' -f $v2) -Encoding ASCII
  # a file v1 has and v2 drops (the update has to remove it): one of the web build's hashed assets, a name install.ps1
  # never requires - every top-level file of the ZIP is promised, and a ZIP without one is refused (3b). It is also what a
  # real update does: each version of the web brings assets with other names, and the old ones must not stay behind
  $assetFiles = @(Get-ChildItem -LiteralPath (Join-Path $tree 'Statfeed\web\dist\assets') -File | Sort-Object Name)
  if ($assetFiles.Count -eq 0) { throw 'the ZIP has no file in web\dist\assets for v2 to drop' }
  $droppedRel = 'web\dist\assets\' + $assetFiles[0].Name
  Remove-Item -LiteralPath $assetFiles[0].FullName -Force
  $zip2 = Join-Path $Work ('Statfeed-{0}-win-x64.zip' -f $v2)
  $tar = Invoke-Native (Join-Path $env:SystemRoot 'System32\tar.exe') @('-a', '-c', '-f', $zip2, '--options', 'zip:compression=deflate', '-C', $tree, 'Statfeed')
  if ($tar.Code -ne 0) { throw ('tar could not make the v2 ZIP (exit code {0}): {1}' -f $tar.Code, $tar.Output) }
  $sha2 = (Get-FileHash -Algorithm SHA256 -LiteralPath $zip2).Hash.ToLowerInvariant()
  Assert ($sha2 -ne $sha1) ('v2 ({0}) is another ZIP than v1 ({1})' -f $v2, $v1)
  $v1Line = 'Statfeed {0} for Windows (x64)' -f $v1
  $v2Line = 'Statfeed {0} for Windows (x64)' -f $v2

  # ------------------------------------------------------------------ 3b. the refusals, on a machine where nothing is installed
  # Each one must FAIL (exit code 1, "ok":false) and leave nothing behind. A check that only prints and goes on would
  # pass every happy path above and below: these hold what each check DOES when it fails.
  $bad = Invoke-Script $InstallPs1 @('-ZipPath', $ZipPath, '-Sha256', ('0' * 64))
  Assert ($bad.Code -eq 1 -and (P $bad.Json 'ok') -eq $false -and ([string](P $bad.Json 'error')).Contains('does not match the published SHA-256')) ('a wrong SHA-256 is refused: {0}' -f $bad.Last)
  Assert (-not (Test-Path -LiteralPath $InstallDir)) '... and nothing was installed (no install folder)'

  # a ZIP whose node.exe is a Windows program (signed by Microsoft, or not at all once copied) - never the OpenJS Foundation
  $sigTree = Join-Path $Work 'badsig'
  Expand-Archive -LiteralPath $ZipPath -DestinationPath $sigTree
  Copy-Item -LiteralPath (Join-Path $env:SystemRoot 'System32\where.exe') -Destination (Join-Path $sigTree 'Statfeed\node.exe') -Force
  $zipSig = Join-Path $Work 'badsig.zip'
  $tarSig = Invoke-Native (Join-Path $env:SystemRoot 'System32\tar.exe') @('-a', '-c', '-f', $zipSig, '--options', 'zip:compression=deflate', '-C', $sigTree, 'Statfeed')
  if ($tarSig.Code -ne 0) { throw ('tar could not make the bad-signature ZIP (exit code {0}): {1}' -f $tarSig.Code, $tarSig.Output) }
  $shaSig = (Get-FileHash -Algorithm SHA256 -LiteralPath $zipSig).Hash.ToLowerInvariant()
  $badSig = Invoke-Script $InstallPs1 @('-ZipPath', $zipSig, '-Sha256', $shaSig)
  Assert ($badSig.Code -eq 1 -and (P $badSig.Json 'ok') -eq $false -and ([string](P $badSig.Json 'error')).Contains('is not signed by the OpenJS Foundation')) ('a node.exe not signed by the OpenJS Foundation is refused: {0}' -f $badSig.Last)
  Assert (-not (Test-Path -LiteralPath $InstallDir)) '... and nothing was installed (no install folder)'

  # a ZIP without a file the install promises (the list of install.ps1, step 3: what the shortcuts, uninstall.ps1, the
  # address it prints, the health check of INSTALL.md and README.txt rely on). Each one missing: refused before anything
  # is installed - never "ok" with something that fails
  $missTree = Join-Path $Work 'missing'
  Expand-Archive -LiteralPath $ZipPath -DestinationPath $missTree
  $held = Join-Path $Work 'held'
  New-Item -ItemType Directory -Path $held | Out-Null
  foreach ($req in @('node.exe', 'Statfeed.cmd', 'server\dist\index.js', 'server\dist\doctor.js', 'server\dist\uninstall.js', 'uninstall.ps1', 'web\dist\index.html', 'README.txt', 'LICENSE', 'THIRD-PARTY-NOTICES.txt')) {
    $file = Join-Path (Join-Path $missTree 'Statfeed') $req
    $kept = Join-Path $held (Split-Path -Leaf $req)
    Move-Item -LiteralPath $file -Destination $kept
    $zipMiss = Join-Path $Work ('missing-' + (Split-Path -Leaf $req) + '.zip')
    $tarMiss = Invoke-Native (Join-Path $env:SystemRoot 'System32\tar.exe') @('-a', '-c', '-f', $zipMiss, '--options', 'zip:compression=deflate', '-C', $missTree, 'Statfeed')
    Move-Item -LiteralPath $kept -Destination $file
    if ($tarMiss.Code -ne 0) { throw ('tar could not make the ZIP without {0} (exit code {1}): {2}' -f $req, $tarMiss.Code, $tarMiss.Output) }
    $shaMiss = (Get-FileHash -Algorithm SHA256 -LiteralPath $zipMiss).Hash.ToLowerInvariant()
    $miss = Invoke-Script $InstallPs1 @('-ZipPath', $zipMiss, '-Sha256', $shaMiss)
    Assert ($miss.Code -eq 1 -and (P $miss.Json 'ok') -eq $false -and ([string](P $miss.Json 'error')).Contains(('no {0} in it' -f $req))) ('a ZIP without {0} is refused: {1}' -f $req, $miss.Last)
    Assert (-not (Test-Path -LiteralPath $InstallDir)) '... and nothing was installed (no install folder)'
  }
  # ...and a FOLDER with the name of a promised file is not that file: refused the same way
  $asDir = Join-Path (Join-Path $missTree 'Statfeed') 'uninstall.ps1'
  Remove-Item -LiteralPath $asDir -Force
  New-Item -ItemType Directory -Path $asDir | Out-Null
  $zipDir = Join-Path $Work 'folder-in-place.zip'
  $tarDir = Invoke-Native (Join-Path $env:SystemRoot 'System32\tar.exe') @('-a', '-c', '-f', $zipDir, '--options', 'zip:compression=deflate', '-C', $missTree, 'Statfeed')
  if ($tarDir.Code -ne 0) { throw ('tar could not make the ZIP with a folder in place of a file (exit code {0}): {1}' -f $tarDir.Code, $tarDir.Output) }
  $shaDir = (Get-FileHash -Algorithm SHA256 -LiteralPath $zipDir).Hash.ToLowerInvariant()
  $dirCase = Invoke-Script $InstallPs1 @('-ZipPath', $zipDir, '-Sha256', $shaDir)
  Assert ($dirCase.Code -eq 1 -and (P $dirCase.Json 'ok') -eq $false -and ([string](P $dirCase.Json 'error')).Contains(('no {0} in it' -f (Split-Path -Leaf $asDir)))) ('a folder named {0} instead of the file is refused: {1}' -f (Split-Path -Leaf $asDir), $dirCase.Last)
  Assert (-not (Test-Path -LiteralPath $InstallDir)) '... and nothing was installed (no install folder)'

  # an elevated session, without the CI's test-mode allowance: refused (these CI sessions are always elevated)
  $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  Assert ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) 'this CI session is elevated (so the refusal below is a real one)'
  $allow = $env:STATFEED_INSTALL_ALLOW_ELEVATED
  try {
    Remove-Item -LiteralPath 'Env:STATFEED_INSTALL_ALLOW_ELEVATED' -ErrorAction SilentlyContinue
    $elev = Invoke-Script $InstallPs1 @('-ZipPath', $ZipPath, '-Sha256', $sha1)
  } finally { $env:STATFEED_INSTALL_ALLOW_ELEVATED = $allow }
  Assert ($elev.Code -eq 1 -and (P $elev.Json 'ok') -eq $false -and ([string](P $elev.Json 'error')).Contains('not as administrator')) ('an elevated session is refused: {0}' -f $elev.Last)
  Assert (-not (Test-Path -LiteralPath $InstallDir)) '... and nothing was installed (no install folder)'

  # an uninstall where the folder has no install.json (not installed by install.ps1): refused, nothing removed
  New-Item -ItemType Directory -Path $InstallDir | Out-Null
  $planted = Join-Path $InstallDir 'node.exe'
  Set-Content -LiteralPath $planted -Value 'not installed by install.ps1' -Encoding ASCII
  $noMeta = Invoke-Script $UninstallPs1 @()
  Assert ($noMeta.Code -eq 1 -and (P $noMeta.Json 'ok') -eq $false -and ([string](P $noMeta.Json 'error')).Contains('has no install.json')) ('an uninstall without install.json is refused: {0}' -f $noMeta.Last)
  Assert (Test-Path -LiteralPath $planted) '... and nothing was removed'
  Remove-Item -LiteralPath $planted -Force
  Remove-Item -LiteralPath $InstallDir -Force

  # ------------------------------------------------------------------ 4. v1 runs and writes; v2 installs OVER it, running
  $r1 = Invoke-Script $InstallPs1 @('-ZipPath', $ZipPath, '-Sha256', $sha1)
  Assert ($r1.Code -eq 0 -and (P $r1.Json 'ok') -eq $true -and (P $r1.Json 'version') -eq $v1) ('v1 installs (as a file, exit code 0): {0}' -f $r1.Last)
  Assert ($r1.Last.TrimStart().StartsWith('{')) 'the last line of its output is the JSON object'
  Assert (Test-Path -LiteralPath $UninstallLnk) 'the install made the "Uninstall Statfeed" Start menu shortcut'
  Assert (Test-SamePath (Get-LnkTarget $UninstallLnk) $PowerShellExe) '... which runs Windows PowerShell'
  if ((P $r1.Json 'ok') -ne $true) { throw 'v1 did not install: nothing else can be checked' }
  Assert (Test-Path -LiteralPath (Join-Path $InstallDir $droppedRel)) ('v1 has {0}, the file v2 drops' -f $droppedRel)
  $port1 = Get-UrlPort $r1.Json
  $id1 = Get-RunningId $r1.Json
  Assert (Test-SamePath (Get-ExePath $id1) $NodeExe) ('v1 answers at the address it printed, from the install folder (process {0})' -f $id1)
  for ($i = 0; $i -lt 50 -and -not (Test-Path -LiteralPath $Db); $i++) { Start-Sleep -Milliseconds 200 }
  Assert (Test-Path -LiteralPath $Db) 'the installed Statfeed created data\statfeed.db'
  $marker = [guid]::NewGuid().ToString('N')
  $put = Invoke-RestMethod -Method Put -Uri ('http://127.0.0.1:{0}/api/settings/ui.ciUpgradeMarker' -f $port1) -ContentType 'application/json' -Body ('{"value":"' + $marker + '"}') -TimeoutSec 10 -UseBasicParsing
  Assert ((P $put 'value') -eq $marker) 'v1 keeps a marker in its database (PUT /api/settings)'
  Assert (Test-Path -LiteralPath ($Db + '-wal')) 'the database runs in WAL mode (statfeed.db-wal exists)'
  $h1 = Get-SharedHash $Db

  $r2 = Invoke-Script $InstallPs1 @('-ZipPath', $zip2, '-Sha256', $sha2)
  Assert ($r2.Code -eq 0 -and (P $r2.Json 'ok') -eq $true -and (P $r2.Json 'version') -eq $v2) ('v2 installs over the RUNNING v1: {0}' -f $r2.Last)
  $port2 = Get-UrlPort $r2.Json
  $id2 = Get-RunningId $r2.Json
  Assert ($id2 -gt 0 -and $id2 -ne $id1) ('a new process answers ({0}; v1 was {1})' -f $id2, $id1)
  Assert (-not (Test-Alive $id1)) 'the v1 process is gone'
  Assert (Test-SamePath (Get-ExePath $id2) $NodeExe) 'the new process is the install folder''s node.exe'
  Assert ((Get-FirstLine (Join-Path $InstallDir 'README.txt')) -eq $v2Line) 'the files are v2''s (README.txt)'
  Assert (Test-Path -LiteralPath (Join-Path $InstallDir 'CI-UPGRADE.txt')) 'a file only v2 has is there'
  Assert (-not (Test-Path -LiteralPath (Join-Path $InstallDir $droppedRel))) ('a file v2 dropped is gone ({0})' -f $droppedRel)
  $meta = Get-Content -LiteralPath (Join-Path $InstallDir 'install.json') -Raw | ConvertFrom-Json
  Assert ((P $meta 'version') -eq $v2 -and (P $meta 'sha256') -eq $sha2) 'install.json says v2 and its SHA-256'
  Assert (@(Get-ChildItem -LiteralPath $InstallDir -Force -Directory | Where-Object { $_.Name -like '.previous-*' -or $_.Name -like '.staging-*' }).Count -eq 0) 'no .previous-* or .staging-* left (v1 was really stopped)'
  $backup2 = Join-Path $DataDir ('backup-before-' + $v2)
  foreach ($f in @('statfeed.db', 'statfeed.db-wal', 'statfeed.db-shm')) { Assert (Test-Path -LiteralPath (Join-Path $backup2 $f)) ('the cold copy has {0}' -f $f) }
  Assert ((Get-SharedHash (Join-Path $backup2 'statfeed.db')) -eq $h1) 'the cold copy of statfeed.db has the bytes it had before the update'
  # (the installer never writes data\statfeed.db; a new server that checkpointed its WAL at boot would change it too)
  Assert ((Get-SharedHash $Db) -eq $h1) 'data\statfeed.db has the same bytes after the update'
  Assert ((Get-Marker $port2) -eq $marker) 'v2 reads the marker v1 wrote (its -wal came through the update)'
  Assert ((Read-SettingFromCopy $backup2 'ui.ciUpgradeMarker') -eq $marker) 'the cold copy opens, with the marker in it'

  # ------------------------------------------------------------------ 5. a match in progress stops the update; -Force goes ahead
  # the install folder's node.exe running a stand-in that says "live": to install.ps1, ours, in a match
  Stop-Known $id2
  $live = Start-StandIn $NodeExe (Get-FreeCandidatePort @()) 'live'
  $r3 = Invoke-Script $InstallPs1 @('-ZipPath', $ZipPath, '-Sha256', $sha1)
  Assert ($r3.Code -eq 1 -and (P $r3.Json 'ok') -eq $false -and ([string](P $r3.Json 'error')).Contains('a match is in progress')) ('a match in progress stops the update (exit code 1): {0}' -f $r3.Last)
  Assert (Test-Alive $live.Id) 'the match was not cut short (the stand-in still runs)'
  Assert ((Get-FirstLine (Join-Path $InstallDir 'README.txt')) -eq $v2Line) 'nothing was installed (still v2)'
  Assert (-not (Test-Path -LiteralPath (Join-Path $DataDir ('backup-before-' + $v1)))) 'no backup was taken: nothing was stopped'
  $r4 = Invoke-Script $InstallPs1 @('-ZipPath', $ZipPath, '-Sha256', $sha1, '-Force')
  Assert ($r4.Code -eq 0 -and (P $r4.Json 'ok') -eq $true -and (P $r4.Json 'version') -eq $v1) ('-Force updates during the match: {0}' -f $r4.Last)
  Assert (-not (Test-Alive $live.Id)) '-Force stopped the one running'
  Assert (Test-Path -LiteralPath (Join-Path (Join-Path $DataDir ('backup-before-' + $v1)) 'statfeed.db')) 'the update made its cold copy (backup-before-v1)'
  Assert (@(Get-ChildItem -LiteralPath $DataDir -Force -Directory | Where-Object { $_.Name -like 'backup-before-*' }).Count -eq 1) 'only the latest backup-before-* stays'

  # ------------------------------------------------------------------ 6. another Statfeed running: the update is done and described; the other one is never stopped
  $id4 = Get-RunningId $r4.Json
  $otherDir = Join-Path $Work 'other'
  New-Item -ItemType Directory -Path $otherDir | Out-Null
  $otherNode = Join-Path $otherDir 'node.exe'
  Copy-Item -LiteralPath $NodeExe -Destination $otherNode
  $other = Start-StandIn $otherNode (Get-FreeCandidatePort @((Get-UrlPort $r4.Json))) 'idle'
  $r5 = Invoke-Script $InstallPs1 @('-ZipPath', $zip2, '-Sha256', $sha2)
  Assert ($r5.Code -eq 1 -and ([string](P $r5.Json 'error')).Contains('another Statfeed is running from')) ('another Statfeed running: the install says so and fails: {0}' -f $r5.Last)
  Assert (([string](P $r5.Json 'error')).Contains($otherNode)) '... naming the other one'
  $meta = Get-Content -LiteralPath (Join-Path $InstallDir 'install.json') -Raw | ConvertFrom-Json
  Assert ((P $meta 'version') -eq $v2 -and (P $meta 'sha256') -eq $sha2) 'install.json describes what is installed (v2), not what was'
  Assert ((Get-FirstLine (Join-Path $InstallDir 'README.txt')) -eq $v2Line) 'the files are v2''s'
  Assert (Test-SamePath (Get-LnkTarget $MenuLnk) $NodeExe) 'the Start menu shortcut starts the installed node.exe'
  Assert (-not (Test-Alive $id4)) 'ours (v1) was stopped for the update'
  Assert (Test-Alive $other.Id) 'the other Statfeed was never stopped'
  Stop-Known $other.Id
  $r6 = Invoke-Script $InstallPs1 @('-ZipPath', $zip2, '-Sha256', $sha2)
  Assert ($r6.Code -eq 0 -and (P $r6.Json 'ok') -eq $true -and (P $r6.Json 'version') -eq $v2) ('with the other one closed, the next run starts the installed one: {0}' -f $r6.Last)
  Assert ($r6.Output.Contains('is already installed here')) '... without touching the files (install.json was right)'
  $id6 = Get-RunningId $r6.Json
  Assert (Test-SamePath (Get-ExePath $id6) $NodeExe) '... from the install folder'

  # ------------------------------------------------------------------ 6b. install.ps1 in a Windows PowerShell started under pwsh
  # The release build read node.exe's signature in a Windows PowerShell started by node, started by npm, started by pwsh: there
  # PSModulePath lists PowerShell 7's module folders first, the module of Get-AuthenticodeSignature found first is pwsh's copy,
  # and it does not load in Windows PowerShell. A tool or an agent run from a pwsh window starts one the same way. install.ps1
  # imports that module from $PSHOME by its path. First the reproduction - a bare Get-AuthenticodeSignature fails there with the
  # build's error id, and works in a Windows PowerShell started directly (otherwise the install below proves nothing) - then the
  # install, as text, over the v2 that is running: it changes nothing, but it reads the signature.
  $pwshFound = @(Get-Command -Name 'pwsh.exe' -CommandType Application -ErrorAction SilentlyContinue)
  Assert ($pwshFound.Count -gt 0) 'PowerShell 7 (pwsh.exe) is on this machine (6b needs it)'
  if ($pwshFound.Count -gt 0) {
    $pwshExe = $pwshFound[0].Path
    $bare = Join-Path $Work 'bare-signature.ps1'
    $probeNode = (Join-Path $tree 'Statfeed\node.exe') -replace "'", "''"
    # the probe answers in short lines on stdout: an error record could come out wrapped, or as CLIXML on a redirected stderr
    Set-Content -LiteralPath $bare -Encoding ASCII -Value @(
      "`$env:PSModulePath -split ';' | Where-Object { `$_ } | ForEach-Object { 'module folder: ' + `$_ }",
      ("try { `$s = Get-AuthenticodeSignature -LiteralPath '" + $probeNode + "' -ErrorAction Stop; 'signature: ' + `$s.Status } catch { 'signature error: ' + `$_.FullyQualifiedErrorId }")
    )
    $direct = Invoke-Script $bare @() -AsText
    Assert ($direct.Output.Contains('signature: Valid')) ('a bare Get-AuthenticodeSignature reads node.exe as Valid in a Windows PowerShell started directly: {0}' -f $direct.Last)
    $chained = Invoke-Script $bare @() -AsText -UnderPwsh $pwshExe
    Assert ($chained.Output.Contains('signature error: CouldNotAutoloadMatchingModule')) ('started by cmd.exe under pwsh, the bare cmdlet does not load (the release build failure, reproduced): {0}' -f $chained.Last)
    $r6b = Invoke-Script $InstallPs1 @('-ZipPath', $zip2, '-Sha256', $sha2) -AsText -UnderPwsh $pwshExe
    Assert ($r6b.Code -eq 0 -and (P $r6b.Json 'ok') -eq $true -and (P $r6b.Json 'version') -eq $v2) ('install.ps1 as text, in a Windows PowerShell started by cmd.exe under pwsh: {0}' -f $r6b.Last)
    Assert ($r6b.Output.Contains('node.exe signature checked (OpenJS Foundation)')) '... the signature was read there'
    Assert ((Get-RunningId $r6b.Json) -eq $id6) '... and nothing was restarted (the same Statfeed answers)'
  }

  # ------------------------------------------------------------------ 7. uninstall -RemoveData -WhatIf: nothing stopped, nothing run, nothing removed
  foreach ($asText in @($false, $true)) {
    $how = 'as a file'
    if ($asText) { $how = 'as script-block text' }
    $w = Invoke-Script $UninstallPs1 @('-RemoveData', '-WhatIf') -AsText:$asText
    Assert ((P $w.Json 'ok') -eq $true -and (P $w.Json 'whatIf') -eq $true -and (P $w.Json 'removed') -eq $false -and (P $w.Json 'dataKept') -eq $true) ('uninstall -RemoveData -WhatIf ({0}): {1}' -f $how, $w.Last)
    Assert (Test-Alive $id6) ('-WhatIf ({0}) stopped nothing' -f $how)
    foreach ($p in @((Join-Path $InstallDir 'install.json'), $NodeExe, $MenuLnk, $Db)) { Assert (Test-Path -LiteralPath $p) ('-WhatIf ({0}) left {1}' -f $how, $p) }
    Assert ($w.Output.Contains('What if:')) ('-WhatIf ({0}) lists what it would remove' -f $how)
    Assert ($w.Output.Contains('would run')) ('-WhatIf ({0}) does not run the app''s cleanup, it says it would' -f $how)
  }

  # ------------------------------------------------------------------ 8. install.json tampered with data\ under the names Windows reduces to "data"
  $tamper = {
    $metaPath = Join-Path $InstallDir 'install.json'
    $m = Get-Content -LiteralPath $metaPath -Raw | ConvertFrom-Json
    $doc = [ordered]@{ product = 'statfeed'; version = '0.0.1'; sha256 = ('0' * 64); installedAt = (P $m 'installedAt'); entries = @(@(P $m 'entries') + @('data.', 'data ', 'DATA', 'data. ', '..\data', '.\data')); autostart = $false }
    Set-Content -LiteralPath $metaPath -Value ($doc | ConvertTo-Json) -Encoding UTF8
  }
  & $tamper
  $r7 = Invoke-Script $InstallPs1 @('-ZipPath', $zip2, '-Sha256', $sha2)
  Assert ($r7.Code -eq 0 -and (P $r7.Json 'ok') -eq $true) ('an update over a tampered install.json: {0}' -f $r7.Last)
  Assert (Test-Path -LiteralPath $Db) '... leaves data\statfeed.db where it is'
  Assert ((Get-Marker (Get-UrlPort $r7.Json)) -eq $marker) '... with what it had'
  $id7 = Get-RunningId $r7.Json
  & $tamper
  $u1 = Invoke-Script $UninstallPs1 @()
  Assert ($u1.Code -eq 0 -and (P $u1.Json 'ok') -eq $true -and (P $u1.Json 'removed') -eq $true -and (P $u1.Json 'dataKept') -eq $true) ('the uninstall over a tampered install.json removes the app and keeps data\: {0}' -f $u1.Last)
  Assert (Test-Path -LiteralPath $Db) 'data\statfeed.db is still there'
  Assert ($u1.Output.Contains('install.json lists "data."') -and $u1.Output.Contains('left alone')) '... and it says it left "data." alone'
  Assert (-not (Test-Path -LiteralPath $NodeExe)) 'the app files are gone'
  Assert (-not (Test-Alive $id7)) 'Statfeed was stopped'

  # ------------------------------------------------------------------ 9. a reinstall finds the data; uninstall -RemoveData leaves nothing
  $r8 = Invoke-Script $InstallPs1 @('-ZipPath', $zip2, '-Sha256', $sha2)
  Assert ($r8.Code -eq 0 -and (P $r8.Json 'ok') -eq $true) ('the reinstall: {0}' -f $r8.Last)
  Assert ((Get-Marker (Get-UrlPort $r8.Json)) -eq $marker) 'the reinstall finds the data the uninstall kept'
  $id8 = Get-RunningId $r8.Json

  # ------------------------------------------------------------------ 9b. the "Uninstall Statfeed" shortcut, under the Restricted execution policy
  # Windows' default on a client. First proof that the policy is in effect here: running the .ps1 FILE is refused (the
  # command the old install guide had). Then the shortcut's own command, taken from the .lnk, works under it.
  $restricted = Invoke-Native $PowerShellExe @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Restricted', '-Command', ('& ''{0}'' -WhatIf' -f (Join-Path $InstallDir 'uninstall.ps1')))
  Assert ($restricted.Code -ne 0 -and $restricted.Output -match 'disabled on this system|running scripts is disabled|cannot be loaded') ('Restricted is in effect: running uninstall.ps1 as a file is refused ({0})' -f $restricted.Code)
  $lnkArgs = [string](New-Object -ComObject WScript.Shell).CreateShortcut($UninstallLnk).Arguments
  $m = [regex]::Match($lnkArgs, '^-NoProfile -NoExit -Command "([^"]+)"$')
  Assert $m.Success ('the shortcut''s arguments are -NoProfile -NoExit -Command "<command>": {0}' -f $lnkArgs)
  if ($m.Success) {
    # the same command, without -NoExit (that would leave this test waiting at a prompt)
    $viaLnk = Invoke-Native $PowerShellExe @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Restricted', '-Command', $m.Groups[1].Value)
    foreach ($l in ($viaLnk.Output -split "`n")) { Write-Host ('    | {0}' -f $l) }
    $jl = @($viaLnk.Output -split "`n" | Where-Object { $_.TrimStart().StartsWith('{') })
    $uj = $null
    if ($jl.Count -gt 0) { try { $uj = $jl[-1] | ConvertFrom-Json } catch { $uj = $null } }
    Assert ($viaLnk.Code -eq 0 -and (P $uj 'ok') -eq $true -and (P $uj 'removed') -eq $true -and (P $uj 'dataKept') -eq $true) ('the shortcut''s command uninstalls under Restricted and keeps data\: {0}' -f $viaLnk.Code)
  }
  Assert (-not (Test-Path -LiteralPath $NodeExe)) '... the app files are gone'
  Assert (-not (Test-Alive $id8)) '... Statfeed was stopped'
  Assert (-not (Test-Path -LiteralPath $MenuLnk)) '... the Start menu shortcut is gone'
  Assert (-not (Test-Path -LiteralPath $UninstallLnk)) '... and so is "Uninstall Statfeed" itself'
  Assert (Test-Path -LiteralPath $Db) '... and data\statfeed.db stays'
  # ...and installed again the way most players run it: the script's text, under Restricted (the policy was proven in effect
  # above). Nothing it needs may come from a script module (Get-FileHash and Expand-Archive are, in Windows PowerShell 5.1).
  $r9 = Invoke-Script $InstallPs1 @('-ZipPath', $zip2, '-Sha256', $sha2) -AsText -Restricted
  Assert ($r9.Code -eq 0 -and (P $r9.Json 'ok') -eq $true) ('installed again as text under the Restricted policy: {0}' -f $r9.Last)
  Assert ((Get-Marker (Get-UrlPort $r9.Json)) -eq $marker) '... and it finds the data'
  $id8 = Get-RunningId $r9.Json
  $u2 = Invoke-Script $UninstallPs1 @('-RemoveData')
  Assert ($u2.Code -eq 0 -and (P $u2.Json 'ok') -eq $true -and (P $u2.Json 'removed') -eq $true -and (P $u2.Json 'dataKept') -eq $false) ('uninstall -RemoveData: {0}' -f $u2.Last)
  Assert (-not (Test-Path -LiteralPath $InstallDir)) 'it leaves no install folder'
  Assert (-not (Test-Alive $id8)) '... no Statfeed running'
  Assert (-not (Test-Path -LiteralPath $MenuLnk)) '... and no Start menu shortcut'
  Assert (-not (Test-Path -LiteralPath $UninstallLnk)) '... nor "Uninstall Statfeed"'
} finally {
  foreach ($id in $script:started) { if (Test-Alive $id) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue } }
  if (Test-Path -LiteralPath $Work) { Remove-Item -LiteralPath $Work -Recurse -Force -ErrorAction SilentlyContinue }
}

if ($script:fails -gt 0) {
  Write-Host ('{0} check(s) FAILED' -f $script:fails)
  exit 1
}
Write-Host 'install.test.ps1 ok: refusals, update over the running instance, match in progress, another Statfeed, install under pwsh, -WhatIf, tampered install.json, the uninstall shortcut under Restricted'
exit 0
