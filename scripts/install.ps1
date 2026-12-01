# install.ps1 - installs Statfeed for the current Windows user, from the Statfeed release ZIP.
#
# From a normal (NOT administrator) PowerShell window - one line:
#   irm https://github.com/luma-kama/statfeed/releases/download/v<version>/install.ps1 | iex
# With options (-Autostart: start with Windows; -Force: update even while a match is being played):
#   & ([scriptblock]::Create((irm https://github.com/luma-kama/statfeed/releases/download/v<version>/install.ps1))) -Autostart
#
# The copy attached to each release has the version, the HTTPS address of its ZIP and the ZIP's SHA-256 written in
# (the three values below). This file in the repository is the template: it only runs with -ZipPath and -Sha256 (a ZIP
# you already have, checked against the SHA-256 you pass) - the mode the CI install tests use.
#
# What it does, and nothing else:
#   1. refuses to run elevated (Statfeed is per user), on a system that is not x64, or on PowerShell older than 5.1;
#   2. downloads the ZIP over HTTPS (TLS 1.2+) into %TEMP%\statfeed-<guid> and checks its SHA-256 BEFORE extracting;
#   3. checks that node.exe in it carries a valid Authenticode signature by the OpenJS Foundation and - before anything
#      installed is touched - that this node.exe loads the SQLite addon that came with it;
#   4. on an update, with Statfeed running from the install folder: refuses while a match is being played (its
#      /api/live says so), unless -Force; then stops that Statfeed - found by the process id its own /api/ping reports,
#      and only if that process's executable is the install folder's node.exe (never by process name) - and, with it
#      stopped, copies the database (data\statfeed.db, -wal, -shm) to data\backup-before-<new version>\ (only the
#      latest backup is kept);
#   5. installs into %LOCALAPPDATA%\Programs\Statfeed, replacing only the app's own files: data\ is NEVER replaced nor
#      moved (that backup is all it adds there), and if anything fails half-way the previous files are put back;
#   6. creates a Start menu shortcut that runs node.exe directly (no .cmd), and an "Uninstall Statfeed" one that runs the
#      install folder's uninstall.ps1 in Windows PowerShell as a script block (allowed by the default execution policy,
#      unlike running the .ps1 file); the autostart shortcut in the Startup folder only with -Autostart (without it, an
#      autostart created before is left as it is);
#   7. writes install.json (version, SHA-256, files): running it again with the same release changes no file;
#   8. checks that the installed node.exe loads its addon, starts Statfeed and prints, as the LAST line of its output,
#      one JSON object:
#        {"ok":true,"version":"0.2.0","url":"http://localhost:8123/","installDir":"C:\\...\\Programs\\Statfeed","autostart":false}
#      On failure: "ok":false, an "error" text, and the script fails (exit code 1 when run as a file).
# No execution-policy bypass, no encoded command, no hidden window, no registry key, no scheduled task.
param(
  [switch]$Autostart,
  [string]$ZipPath,
  [string]$Sha256,
  [switch]$Force
)

& {
  Set-StrictMode -Version 3.0
  $ErrorActionPreference = 'Stop'
  # the progress bar of Invoke-WebRequest makes Windows PowerShell 5.1 download many times slower
  $ProgressPreference = 'SilentlyContinue'

  # Written by the release job (scripts/release-tools.mjs installer). In the repository they are placeholders.
  $ReleaseVersion = '__STATFEED_VERSION__'
  $ReleaseZipUrl = '__STATFEED_ZIP_URL__'
  $ReleaseSha256 = '__STATFEED_ZIP_SHA256__'

  $InstallDir = Join-Path $env:LOCALAPPDATA 'Programs\Statfeed'
  $NodeExe = Join-Path $InstallDir 'node.exe'
  $ServerJs = Join-Path $InstallDir 'server\dist\index.js'
  $DataDir = Join-Path $InstallDir 'data'
  $ProgramsDir = [Environment]::GetFolderPath('Programs')
  $StartupDir = [Environment]::GetFolderPath('Startup')
  $MenuLnk = Join-Path $ProgramsDir 'Statfeed.lnk'
  $AutostartLnk = Join-Path $StartupDir 'Statfeed.lnk'
  $UninstallLnk = Join-Path $ProgramsDir 'Uninstall Statfeed.lnk'
  # The "Uninstall Statfeed" shortcut runs the uninstall.ps1 kept in the install folder the way Windows' DEFAULT execution
  # policy allows (Restricted on a client Windows blocks running a .ps1 FILE, not a command): Windows PowerShell reads the
  # file as text and runs it as a script block - no bypass, no encoded command. The path is resolved by PowerShell from
  # %LOCALAPPDATA% when it runs (no user name written into a quoted string). -NoExit keeps the window, and the result line,
  # on screen.
  $PowerShellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $UninstallCommand = '& ([scriptblock]::Create((Get-Content -Raw -LiteralPath (Join-Path $env:LOCALAPPDATA ''Programs\Statfeed\uninstall.ps1''))))'
  $UninstallLnkArgs = '-NoProfile -NoExit -Command "' + $UninstallCommand + '"'

  $result = [ordered]@{ ok = $false; version = $null; url = $null; installDir = $InstallDir; autostart = $false }
  $tmp = $null
  $staging = $null
  $createdDir = $false
  $tlsBefore = [Net.ServicePointManager]::SecurityProtocol

  function Say([string]$text) { Write-Host "[statfeed] $text" }

  # SHA-256 of a file, as lowercase hex. With .NET on purpose, not Get-FileHash: in Windows PowerShell 5.1 Get-FileHash
  # (like Expand-Archive) comes from a SCRIPT module, and the default execution policy of a Windows client (Restricted)
  # loads no script module - which is where `irm ... | iex` runs.
  function Get-Sha256([string]$path) {
    $stream = [IO.File]::OpenRead($path)
    try {
      $sha = [Security.Cryptography.SHA256]::Create()
      try { return ([BitConverter]::ToString($sha.ComputeHash($stream)) -replace '-', '').ToLowerInvariant() } finally { $sha.Dispose() }
    } finally { $stream.Dispose() }
  }

  # a property of a parsed JSON object, or $null when it is not there (strict mode would throw on a missing one)
  function Get-JsonProp($obj, [string]$name) {
    if ($null -eq $obj) { return $null }
    $p = $obj.PSObject.Properties[$name]
    if ($p) { return $p.Value }
    return $null
  }

  # Is `name` one of the app's own top-level entries, safe to move or delete inside the install folder? A plain name -
  # no path, no leading dot, no trailing dot or space (Windows drops those: "data." and "data " ARE "data") - and never
  # data\ itself, compared again on the full path Windows resolves it to.
  function Test-AppEntry([string]$name) {
    if ($name -notmatch '^[A-Za-z0-9_](?:[A-Za-z0-9_. -]*[A-Za-z0-9_])?$') { return $false }
    $root = [IO.Path]::GetFullPath($InstallDir).TrimEnd('\')
    $full = [IO.Path]::GetFullPath((Join-Path $root $name)).TrimEnd('\')
    if ([string]::Equals($full.TrimEnd('.', ' '), (Join-Path $root 'data'), [StringComparison]::OrdinalIgnoreCase)) { return $false }
    return [string]::Equals([IO.Path]::GetDirectoryName($full), $root, [StringComparison]::OrdinalIgnoreCase)
  }

  # The ports where a Statfeed of this user may answer: STATFEED_PORT, the port the server wrote to its config.json,
  # and the default 8123 - each with the 9 after it, the range the server walks when its port is taken.
  function Get-CandidatePorts {
    $base = New-Object System.Collections.Generic.List[int]
    if ($env:STATFEED_PORT -match '^\d+$') { $base.Add([int]$env:STATFEED_PORT) }
    $configDir = if ($env:STATFEED_CONFIG_DIR) { $env:STATFEED_CONFIG_DIR } else { Join-Path $env:LOCALAPPDATA 'statfeed' }
    $config = Join-Path $configDir 'config.json'
    if (Test-Path -LiteralPath $config) {
      try {
        $p = Get-JsonProp (Get-Content -LiteralPath $config -Raw | ConvertFrom-Json) 'port'
        if ($p -is [int] -or $p -is [long]) { $base.Add([int]$p) }
      } catch { }
    }
    $base.Add(8123)
    $all = New-Object System.Collections.Generic.List[int]
    foreach ($b in $base) { for ($i = 0; $i -le 9; $i++) { $p = $b + $i; if ($p -le 65535 -and -not $all.Contains($p)) { $all.Add($p) } } }
    return , $all
  }

  # Every Statfeed answering on those ports: its port, the process id it reports, and that process's executable.
  # The ports are probed all at once first, with a short wait: on Windows a connection to a closed local port is only
  # refused after about a second (the SYN is retried), so asking each candidate over HTTP in turn would cost that per port.
  function Find-Statfeed {
    $probes = @()
    foreach ($port in (Get-CandidatePorts)) {
      $client = New-Object Net.Sockets.TcpClient
      try { $probes += New-Object PSObject -Property @{ Port = $port; Client = $client; Pending = $client.BeginConnect('127.0.0.1', $port, $null, $null) } } catch { $client.Close() }
    }
    $deadline = (Get-Date).AddMilliseconds(1500)
    $open = @()
    foreach ($probe in $probes) {
      $wait = [int][Math]::Max(0, ($deadline - (Get-Date)).TotalMilliseconds)
      if ($probe.Pending.AsyncWaitHandle.WaitOne($wait)) { try { $probe.Client.EndConnect($probe.Pending); $open += $probe.Port } catch { } }
      $probe.Client.Close()
    }
    $found = @()
    foreach ($port in $open) {
      try { $r = Invoke-RestMethod -Uri ('http://127.0.0.1:{0}/api/ping' -f $port) -TimeoutSec 5 -UseBasicParsing } catch { continue }
      if ($r -is [string] -or (Get-JsonProp $r 'statfeed') -ne $true -or -not ((Get-JsonProp $r 'pid') -is [int] -or (Get-JsonProp $r 'pid') -is [long])) { continue }
      $id = [int](Get-JsonProp $r 'pid')
      $exe = $null
      $proc = Get-Process -Id $id -ErrorAction SilentlyContinue
      if ($proc) { try { $exe = $proc.Path } catch { $exe = $null } }
      # a 32-bit PowerShell cannot read the path of a 64-bit process that way; CIM can
      if ($proc -and -not $exe) { try { $exe = (Get-CimInstance -ClassName Win32_Process -Filter ('ProcessId = {0}' -f $id)).ExecutablePath } catch { $exe = $null } }
      $found += New-Object PSObject -Property @{ Port = $port; ProcessId = $id; Exe = $exe }
    }
    return , $found
  }

  function Test-SamePath([string]$a, [string]$b) {
    if (-not $a -or -not $b) { return $false }
    return [string]::Equals([IO.Path]::GetFullPath($a), [IO.Path]::GetFullPath($b), [StringComparison]::OrdinalIgnoreCase)
  }

  # Stops the Statfeed of THIS install folder (by the process id it reports, after checking its executable).
  # Returns the instances that are NOT ours: those are never stopped.
  function Stop-OurStatfeed {
    $others = @()
    foreach ($s in (Find-Statfeed)) {
      if (Test-SamePath $s.Exe $NodeExe) {
        Say ('stopping the running Statfeed (process {0}, port {1})' -f $s.ProcessId, $s.Port)
        Stop-Process -Id $s.ProcessId -Force
        for ($i = 0; $i -lt 100 -and (Get-Process -Id $s.ProcessId -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 100 }
        if (Get-Process -Id $s.ProcessId -ErrorAction SilentlyContinue) { throw ('the running Statfeed (process {0}) did not stop' -f $s.ProcessId) }
      } else {
        $others += $s
      }
    }
    return , $others
  }

  # a shortcut at `path` that starts THIS install's node.exe?
  function Test-OurShortcut([string]$path) {
    if (-not (Test-Path -LiteralPath $path)) { return $false }
    try { return (Test-SamePath ((New-Object -ComObject WScript.Shell).CreateShortcut($path).TargetPath) $NodeExe) } catch { return $false }
  }

  # the "Uninstall Statfeed" Start menu shortcut at `path`, made by install.ps1 for THIS install folder? (its target is
  # Windows PowerShell and its arguments are exactly the ones install.ps1 writes)
  function Test-OurUninstallShortcut([string]$path) {
    if (-not (Test-Path -LiteralPath $path)) { return $false }
    try {
      $sc = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
      return ((Test-SamePath $sc.TargetPath $PowerShellExe) -and ([string]$sc.Arguments -ceq $UninstallLnkArgs))
    } catch { return $false }
  }

  # What the Statfeed answering on `port` says about the game: 'live' (a match is being played: its /api/live carries a
  # live frame), 'idle' (anything else it answers) or 'unknown' (no answer).
  function Get-LiveState([int]$port) {
    try { $live = Invoke-RestMethod -Uri ('http://127.0.0.1:{0}/api/live' -f $port) -TimeoutSec 5 -UseBasicParsing } catch { return 'unknown' }
    if ($live -is [string]) { return 'unknown' }
    if ((Get-JsonProp $live 'type') -eq 'live') { return 'live' }
    return 'idle'
  }

  # The pre-flight: does the node.exe of `appDir` load the SQLite addon that came with it? Throws with the reason. An
  # addon an antivirus quarantined, or one built for another Node, would otherwise crash Statfeed as it starts, in a
  # console window that closes before anyone can read it.
  function Test-AddonLoads([string]$appDir) {
    $exe = Join-Path $appDir 'node.exe'
    $pkg = Join-Path $appDir 'node_modules\better-sqlite3'
    $addon = Join-Path $pkg 'build\Release\better_sqlite3.node'
    if (-not (Test-Path -LiteralPath $addon)) { throw ('the SQLite addon is missing: {0} (an antivirus may have quarantined it)' -f $addon) }
    $code = 'try{const D=require(process.argv[1]);new D('':memory:'',{nativeBinding:process.argv[2]}).close()}catch(e){console.error(String(e.message).split(''\n'')[0]);process.exit(3)}'
    $eap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { $out = @(& $exe -e $code $pkg $addon 2>&1 | ForEach-Object { '{0}' -f $_ }) } finally { $ErrorActionPreference = $eap }
    if ($LASTEXITCODE -ne 0) {
      $why = (@($out | Where-Object { $_ -match '\S' }) -join ' ').Trim()
      if ($why.Length -gt 400) { $why = $why.Substring(0, 400) + '...' }
      throw ('node.exe could not load the SQLite addon (exit code {0}): {1}' -f $LASTEXITCODE, $why)
    }
  }

  # With Statfeed stopped: a cold copy of the database - statfeed.db and its -wal and -shm (a process that was stopped
  # leaves its last transactions in the -wal) - into data\backup-before-<version>\. Only the latest backup is kept: the
  # older backup-before-* folders go, and only those (never a link: Windows PowerShell would delete what it points to).
  function Backup-Database([string]$version) {
    if (-not (Test-Path -LiteralPath (Join-Path $DataDir 'statfeed.db'))) { return }
    $files = @(@('statfeed.db', 'statfeed.db-wal', 'statfeed.db-shm') | Where-Object { Test-Path -LiteralPath (Join-Path $DataDir $_) })
    $partial = Join-Path $DataDir ('.backup-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $partial | Out-Null
    try {
      foreach ($f in $files) { Copy-Item -LiteralPath (Join-Path $DataDir $f) -Destination (Join-Path $partial $f) }
    } catch {
      $failure = $_.Exception.Message
      Remove-Item -LiteralPath $partial -Recurse -Force -ErrorAction SilentlyContinue
      throw ('the copy of the database before the update failed, so nothing was changed (start Statfeed from the Start menu): {0}' -f $failure)
    }
    $name = 'backup-before-' + $version
    $old = @(Get-ChildItem -LiteralPath $DataDir -Force -Directory | Where-Object { $_.Name -like 'backup-before-*' -and (($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) })
    try {
      foreach ($o in $old) { if ($o.Name -eq $name) { Remove-Item -LiteralPath $o.FullName -Recurse -Force } }
      Rename-Item -LiteralPath $partial -NewName $name
    } catch {
      # the copy is complete: the update goes on, the copy keeps its temporary name, and the older ones stay
      Say ('database copied to {0} (could not rename it: {1})' -f $partial, $_.Exception.Message)
      return
    }
    # an older backup that cannot be deleted now (a file held open) is no reason to stop an update
    foreach ($o in $old) { if ($o.Name -ne $name) { Remove-Item -LiteralPath $o.FullName -Recurse -Force -ErrorAction SilentlyContinue } }
    Say ('database copied to {0} (a cold copy, Statfeed stopped)' -f (Join-Path $DataDir $name))
  }

  function New-Shortcut([string]$path) {
    $shell = New-Object -ComObject WScript.Shell
    $sc = $shell.CreateShortcut($path)
    $sc.TargetPath = $NodeExe
    $sc.Arguments = '"' + $ServerJs + '"'
    $sc.WorkingDirectory = $InstallDir
    $sc.WindowStyle = 7      # minimized: a console window you can see in the taskbar, never a hidden one
    $sc.Description = 'Statfeed'
    $sc.Save()
  }

  function New-UninstallShortcut([string]$path) {
    $shell = New-Object -ComObject WScript.Shell
    $sc = $shell.CreateShortcut($path)
    $sc.TargetPath = $PowerShellExe
    $sc.Arguments = $UninstallLnkArgs
    # never the install folder: a folder that is a process's current folder cannot be removed
    $sc.WorkingDirectory = $env:USERPROFILE
    $sc.Description = 'Uninstall Statfeed (your data is kept)'
    $sc.Save()
  }

  try {
    # --- 1. where this can run
    if ($PSVersionTable.PSVersion -lt [version]'5.1') { throw ('Windows PowerShell 5.1 or later is required (this is {0})' -f $PSVersionTable.PSVersion) }
    $arch = $env:PROCESSOR_ARCHITEW6432
    if (-not $arch) { $arch = $env:PROCESSOR_ARCHITECTURE }
    if ($arch -ne 'AMD64') { throw ('Statfeed for Windows needs an x64 system (this one is {0})' -f $arch) }
    $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
      # the CI install test runs on a machine where every session is elevated; only there, only in test mode
      if ($ZipPath -and $env:STATFEED_INSTALL_ALLOW_ELEVATED -eq '1') {
        Say 'elevated session allowed for this test install'
      } else {
        throw 'run this from a normal PowerShell window, not as administrator: Statfeed installs for the current user only'
      }
    }

    # --- 2. the ZIP: the release's, or the one passed in test mode
    $tmp = Join-Path $env:TEMP ('statfeed-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tmp | Out-Null
    if ($ZipPath -or $Sha256) {
      if (-not ($ZipPath -and $Sha256)) { throw 'test mode needs both -ZipPath and -Sha256' }
      $zip = (Resolve-Path -LiteralPath $ZipPath).ProviderPath
      $expected = $Sha256.ToLowerInvariant()
    } else {
      if ($ReleaseVersion.StartsWith('__')) { throw 'this is the template in the repository: run the install.ps1 attached to a release, or pass -ZipPath and -Sha256' }
      if (-not $ReleaseZipUrl.StartsWith('https://')) { throw 'the ZIP address of this installer is not HTTPS' }
      # TLS 1.2 or later only, for this download (the setting is per process: it is put back at the end)
      $tls = [Net.SecurityProtocolType]::Tls12
      if ([Enum]::GetNames([Net.SecurityProtocolType]) -contains 'Tls13') { $tls = $tls -bor [Net.SecurityProtocolType]::Tls13 }
      [Net.ServicePointManager]::SecurityProtocol = $tls
      $zip = Join-Path $tmp 'Statfeed.zip'
      Say ('downloading Statfeed {0}' -f $ReleaseVersion)
      Invoke-WebRequest -Uri $ReleaseZipUrl -OutFile $zip -UseBasicParsing
      $expected = $ReleaseSha256
    }
    if ($expected -notmatch '^[0-9a-f]{64}$') { throw 'the expected SHA-256 is not 64 hexadecimal characters' }
    $actual = Get-Sha256 $zip
    if ($actual -ne $expected) { throw ('the ZIP does not match the published SHA-256 (expected {0}, got {1}) - nothing was installed' -f $expected, $actual) }
    Say 'SHA-256 checked'

    # --- 3. extract next to the install folder (same disk: the swap below is a rename), then check what came out
    if (-not (Test-Path -LiteralPath $InstallDir)) { New-Item -ItemType Directory -Path $InstallDir | Out-Null; $createdDir = $true }
    $staging = Join-Path $InstallDir ('.staging-' + [guid]::NewGuid().ToString('N'))
    # .NET's ZipFile, not Expand-Archive (a script module in Windows PowerShell 5.1, see Get-Sha256). It refuses an entry
    # that would land outside $staging.
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $staging)
    $src = Join-Path $staging 'Statfeed'
    # every file the install promises has to be in the ZIP, as a FILE (a folder of that name is not one), or nothing is
    # installed: what the Start menu shortcuts run (node.exe with server\dist\index.js; uninstall.ps1), what uninstall.ps1
    # runs (server\dist\uninstall.js), the page the address printed at the end opens (web\dist\index.html), the health
    # check INSTALL.md runs (Statfeed.cmd doctor, which runs server\dist\doctor.js) and what README.txt says is in this
    # folder (LICENSE, THIRD-PARTY-NOTICES.txt). Without one of them the install would say "ok" and leave behind
    # something that fails.
    foreach ($need in @('node.exe', 'Statfeed.cmd', 'server\dist\index.js', 'server\dist\doctor.js', 'server\dist\uninstall.js', 'uninstall.ps1', 'web\dist\index.html', 'README.txt', 'LICENSE', 'THIRD-PARTY-NOTICES.txt')) {
      if (-not (Test-Path -LiteralPath (Join-Path $src $need) -PathType Leaf)) { throw ('the ZIP is not a Statfeed release (no {0} in it)' -f $need) }
    }
    $first = Get-Content -LiteralPath (Join-Path $src 'README.txt') -TotalCount 1
    if ($first -notmatch '^Statfeed (\d+\.\d+\.\d+) for Windows') { throw 'the ZIP is not a Statfeed release (README.txt has no version)' }
    $version = $Matches[1]
    if (-not $ReleaseVersion.StartsWith('__') -and -not $ZipPath -and $version -ne $ReleaseVersion) { throw ('the ZIP is version {0}, this installer is for {1}' -f $version, $ReleaseVersion) }
    $result.version = $version
    # Get-AuthenticodeSignature comes from Microsoft.PowerShell.Security: imported here from the folder of the PowerShell running
    # this script ($PSHOME), by its path - never looked up in PSModulePath - and called by its module-qualified name (a function
    # or alias of that name in the session is not the cmdlet). A Windows PowerShell started by a program that PowerShell 7
    # started (a tool or an agent run from a pwsh window) inherits pwsh's PSModulePath, where pwsh's copy of that module comes
    # first and does not load: the check would refuse a good node.exe. Run normally, this is the file autoloading would load.
    Import-Module -Name (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1')
    $sig = Microsoft.PowerShell.Security\Get-AuthenticodeSignature -LiteralPath (Join-Path $src 'node.exe')
    $subject = ''
    if ($sig.SignerCertificate) { $subject = $sig.SignerCertificate.Subject }
    if ($sig.Status -ne 'Valid' -or $subject -notmatch '(^|,\s*)O=OpenJS Foundation(,|$)') {
      throw ('node.exe in the ZIP is not signed by the OpenJS Foundation (signature: {0}) - nothing was installed' -f $sig.Status)
    }
    Say 'node.exe signature checked (OpenJS Foundation)'
    $entries = @(Get-ChildItem -LiteralPath $src -Force | ForEach-Object { $_.Name } | Sort-Object)
    foreach ($e in $entries) {
      if ($e -eq 'data' -or $e -eq 'install.json' -or -not (Test-AppEntry $e)) { throw ('the ZIP carries "{0}" at its top level - refusing to install it' -f $e) }
    }

    # --- 4. what is installed now (install.json)
    $metaPath = Join-Path $InstallDir 'install.json'
    $meta = $null
    if (Test-Path -LiteralPath $metaPath) { try { $meta = Get-Content -LiteralPath $metaPath -Raw | ConvertFrom-Json } catch { $meta = $null } }
    # only the app's own names (Test-AppEntry): never data\ - not even spelled "data." or "data " -, never a path
    $previous = @(Get-JsonProp $meta 'entries' | Where-Object { $_ -is [string] -and $_ -ne 'install.json' -and (Test-AppEntry $_) })
    $same = ((Get-JsonProp $meta 'version') -eq $version) -and ((Get-JsonProp $meta 'sha256') -eq $actual)
    if ($same) { foreach ($e in $entries) { if (-not (Test-Path -LiteralPath (Join-Path $InstallDir $e))) { $same = $false } } }

    $others = @()
    if ($same) {
      Say ('Statfeed {0} is already installed here: files left as they are' -f $version)
    } else {
      # the new node.exe has to load its addon BEFORE the working install is touched
      Test-AddonLoads $src
      Say 'pre-flight: the new node.exe loads its SQLite addon'
      # a match being played is not cut short, unless asked (-Force)
      if (-not $Force) {
        foreach ($s in (Find-Statfeed)) {
          if (-not (Test-SamePath $s.Exe $NodeExe)) { continue }
          $state = Get-LiveState $s.Port
          if ($state -eq 'live') { throw 'a match is in progress: run this again when it ends (or pass -Force to update now)' }
          if ($state -eq 'unknown') { throw ('the running Statfeed (process {0}) did not say whether a match is in progress: run this again in a minute (or pass -Force)' -f $s.ProcessId) }
        }
      }
      $others = Stop-OurStatfeed
      # with it stopped: the cold copy of the database
      Backup-Database $version
      # --- 5. the swap: the old app files go to a backup folder, the new ones come in; data\ is never in either list
      $backup = Join-Path $InstallDir ('.previous-' + [guid]::NewGuid().ToString('N'))
      $moved = New-Object System.Collections.Generic.List[string]
      $placed = New-Object System.Collections.Generic.List[string]
      try {
        foreach ($e in @($previous + $entries | Sort-Object -Unique)) {
          if (-not (Test-AppEntry $e)) { continue }
          $p = Join-Path $InstallDir $e
          if (Test-Path -LiteralPath $p) {
            if (-not (Test-Path -LiteralPath $backup)) { New-Item -ItemType Directory -Path $backup | Out-Null }
            Move-Item -LiteralPath $p -Destination (Join-Path $backup $e)
            $moved.Add($e)
          }
        }
        foreach ($e in $entries) {
          Move-Item -LiteralPath (Join-Path $src $e) -Destination (Join-Path $InstallDir $e)
          $placed.Add($e)
        }
      } catch {
        $failure = $_.Exception.Message
        foreach ($e in $placed) { Remove-Item -LiteralPath (Join-Path $InstallDir $e) -Recurse -Force -ErrorAction SilentlyContinue }
        foreach ($e in $moved) { Move-Item -LiteralPath (Join-Path $backup $e) -Destination (Join-Path $InstallDir $e) -ErrorAction SilentlyContinue }
        if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Recurse -Force -ErrorAction SilentlyContinue }
        throw ('installing the files failed, the previous ones were put back: {0}' -f $failure)
      }
      # an old file still held by a process (a copy of Statfeed that did not answer the ping) cannot be deleted yet:
      # the install is done all the same, and the folder says what it is
      if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Recurse -Force -ErrorAction SilentlyContinue }
      if (Test-Path -LiteralPath $backup) { Say ('an old file is still in use; delete {0} later' -f $backup) }
      Say ('installed Statfeed {0} in {1}' -f $version, $InstallDir)
    }

    # --- 6. the shortcuts (Start menu always; autostart only when asked), right after the files: whatever stops the
    #        script below, they and install.json already describe what is installed
    New-Shortcut $MenuLnk
    New-UninstallShortcut $UninstallLnk
    if ($Autostart) { New-Shortcut $AutostartLnk; Say 'autostart at logon: on (Startup folder shortcut)' }
    $result.autostart = Test-OurShortcut $AutostartLnk

    # --- 7. install.json, written after the files and shortcuts: it describes what is really there
    $doc = [ordered]@{ product = 'statfeed'; version = $version; sha256 = $actual; installedAt = (Get-Date).ToUniversalTime().ToString('o'); entries = $entries; autostart = $result.autostart }
    Set-Content -LiteralPath $metaPath -Value ($doc | ConvertTo-Json) -Encoding UTF8

    # another Statfeed, from another folder, is never stopped: the install is done and described, and this one waits
    if ($others.Count -gt 0) {
      throw ('another Statfeed is running from {0} - close it, then start Statfeed from the Start menu' -f $others[0].Exe)
    }

    # --- 8. running: the one already up from this folder, or a new one (once the installed node.exe loads its addon)
    # (Find-Statfeed returns its list as ONE object: never wrap it in @(), that would make a list of one list)
    $running = $null
    $now = Find-Statfeed
    foreach ($s in $now) { if (Test-SamePath $s.Exe $NodeExe) { $running = $s } }
    if (-not $running) {
      if ($now.Count -gt 0) { throw ('another Statfeed is running from {0} - close it, then start Statfeed from the Start menu' -f $now[0].Exe) }
      Test-AddonLoads $InstallDir
      Say 'starting Statfeed'
      $proc = Start-Process -FilePath $NodeExe -ArgumentList ('"' + $ServerJs + '"') -WorkingDirectory $InstallDir -WindowStyle Minimized -PassThru
      $null = $proc.Handle   # keeps the handle: without it Windows PowerShell 5.1 may report no exit code
      $deadline = (Get-Date).AddSeconds(30)
      while (-not $running) {
        Start-Sleep -Milliseconds 300
        if ($proc.HasExited) { throw ('Statfeed stopped right after starting (exit code {0})' -f $proc.ExitCode) }
        foreach ($s in (Find-Statfeed)) { if ($s.ProcessId -eq $proc.Id) { $running = $s } }
        if (-not $running -and (Get-Date) -gt $deadline) { throw 'Statfeed did not answer within 30 seconds' }
      }
    }
    $result.url = 'http://localhost:{0}/' -f $running.Port
    $result.ok = $true
    Say ('Statfeed {0} is running: {1}' -f $version, $result.url)
  } catch {
    $result['error'] = $_.Exception.Message
    Write-Host ('[statfeed] FAILED: {0}' -f $_.Exception.Message) -ForegroundColor Red
    # a first install that failed leaves no empty folder behind
    if ($createdDir -and (Test-Path -LiteralPath $InstallDir)) {
      if ($staging -and (Test-Path -LiteralPath $staging)) { Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue }
      if (-not (Get-ChildItem -LiteralPath $InstallDir -Force)) { Remove-Item -LiteralPath $InstallDir -Force -ErrorAction SilentlyContinue }
    }
  } finally {
    [Net.ServicePointManager]::SecurityProtocol = $tlsBefore
    if ($staging -and (Test-Path -LiteralPath $staging)) { Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue }
    if ($tmp -and (Test-Path -LiteralPath $tmp)) { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
  }

  # the LAST line of the output, for whoever runs this (a person or an agent): one JSON object
  Write-Output ($result | ConvertTo-Json -Compress)
  if (-not $result.ok) {
    if ($PSCommandPath) { exit 1 }
    throw ('Statfeed was not installed: {0}' -f $result['error'])
  }
}
