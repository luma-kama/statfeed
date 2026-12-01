# uninstall.ps1 - removes Statfeed from the current Windows user, keeping the data unless asked otherwise.
#
# From a normal (NOT administrator) PowerShell window:
#   irm https://github.com/luma-kama/statfeed/releases/download/v<version>/uninstall.ps1 | iex
# Also deleting the data (the matches database, the raw recordings, the logs):
#   & ([scriptblock]::Create((irm https://github.com/luma-kama/statfeed/releases/download/v<version>/uninstall.ps1))) -RemoveData
# Only showing what that would do - nothing is stopped, run or removed:
#   & ([scriptblock]::Create((irm https://github.com/luma-kama/statfeed/releases/download/v<version>/uninstall.ps1))) -RemoveData -WhatIf
# Offline, with the copy the install keeps in the app folder (what the "Uninstall Statfeed" Start menu shortcut runs):
#   & ([scriptblock]::Create((Get-Content -Raw -LiteralPath (Join-Path $env:LOCALAPPDATA 'Programs\Statfeed\uninstall.ps1'))))
#
# What it does, in this order:
#   1. stops the Statfeed of the install folder - by the process id its /api/ping reports, and only if that process's
#      executable is the install folder's node.exe (never by process name);
#   2. runs the app's own cleanup (server\dist\uninstall.js): puts the game's original PacketSendRate back and removes
#      the legacy autostart;
#   3. removes the Start menu and Startup shortcuts that start the install folder's node.exe, and the "Uninstall
#      Statfeed" shortcut install.ps1 made (only those);
#   4. removes the app files that install.json lists, then install.json - nothing it did not install, and never data\
#      (not even listed as "data." or "data ", which Windows reads as "data");
#   5. deletes data\ ONLY with -RemoveData. Settings and skins in %LOCALAPPDATA%\statfeed are never touched.
# With -WhatIf, each removal only says what it would remove, and steps 1 and 2 only say what they would do.
# The LAST line of its output is one JSON object:
#   {"ok":true,"installDir":"C:\\...\\Programs\\Statfeed","removed":true,"dataKept":true}
#   (with -WhatIf: "removed":false and "whatIf":true)
# No execution-policy bypass, no encoded command, no hidden window.
[CmdletBinding(SupportsShouldProcess)]
param(
  [switch]$RemoveData
)

& {
  Set-StrictMode -Version 3.0
  $ErrorActionPreference = 'Stop'
  # the progress bar of Invoke-RestMethod only gets in the way here
  $ProgressPreference = 'SilentlyContinue'

  $InstallDir = Join-Path $env:LOCALAPPDATA 'Programs\Statfeed'
  $NodeExe = Join-Path $InstallDir 'node.exe'
  $ProgramsDir = [Environment]::GetFolderPath('Programs')
  $StartupDir = [Environment]::GetFolderPath('Startup')
  $UninstallLnk = Join-Path $ProgramsDir 'Uninstall Statfeed.lnk'
  # The "Uninstall Statfeed" shortcut runs the uninstall.ps1 kept in the install folder the way Windows' DEFAULT execution
  # policy allows (Restricted on a client Windows blocks running a .ps1 FILE, not a command): Windows PowerShell reads the
  # file as text and runs it as a script block - no bypass, no encoded command. The path is resolved by PowerShell from
  # %LOCALAPPDATA% when it runs (no user name written into a quoted string). -NoExit keeps the window, and the result line,
  # on screen.
  $PowerShellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $UninstallCommand = '& ([scriptblock]::Create((Get-Content -Raw -LiteralPath (Join-Path $env:LOCALAPPDATA ''Programs\Statfeed\uninstall.ps1''))))'
  $UninstallLnkArgs = '-NoProfile -NoExit -Command "' + $UninstallCommand + '"'
  # -WhatIf (CmdletBinding sets $WhatIfPreference): Remove-Item only says what it would remove; the stop and the
  # native cleanup, which -WhatIf cannot hold back, are skipped and described
  $dry = [bool]$WhatIfPreference

  $result = [ordered]@{ ok = $false; installDir = $InstallDir; removed = $false; dataKept = $false }
  if ($dry) { $result['whatIf'] = $true }

  function Say([string]$text) { Write-Host "[statfeed] $text" }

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

  try {
    $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
      # the CI install test runs on a machine where every session is elevated; only there
      if ($env:STATFEED_INSTALL_ALLOW_ELEVATED -eq '1') {
        Say 'elevated session allowed for this test uninstall'
      } else {
        throw 'run this from a normal PowerShell window, not as administrator: Statfeed is installed per user'
      }
    }
    $metaPath = Join-Path $InstallDir 'install.json'
    if (-not (Test-Path -LiteralPath $InstallDir)) {
      Say ('Statfeed is not installed in {0}: nothing to remove' -f $InstallDir)
      $result.ok = $true
    } elseif (-not (Test-Path -LiteralPath $metaPath)) {
      throw ('{0} has no install.json, so it was not installed by install.ps1: nothing was removed' -f $InstallDir)
    } else {
      $meta = Get-Content -LiteralPath $metaPath -Raw | ConvertFrom-Json
      # the names install.json lists, only the app's own (Test-AppEntry): never data\ - not even spelled "data." or
      # "data " -, never a path, never a dot-folder; whatever else it lists is left alone, and said so
      $entries = @()
      foreach ($e in @(Get-JsonProp $meta 'entries' | Where-Object { $null -ne $_ })) {
        if ($e -is [string] -and $e -ne 'install.json' -and (Test-AppEntry $e)) { $entries += $e }
        else { Say ('install.json lists "{0}", which is not one of the app''s files: left alone' -f $e) }
      }

      # --- 1. stop ours (another Statfeed, from another folder, is left running)
      if ($dry) {
        foreach ($s in (Find-Statfeed)) { if (Test-SamePath $s.Exe $NodeExe) { Say ('what if: the running Statfeed (process {0}, port {1}) would be stopped' -f $s.ProcessId, $s.Port) } }
      } else {
        $null = Stop-OurStatfeed
      }

      # --- 2. the app's own cleanup: the original PacketSendRate back, the legacy autostart out (it never fails loudly)
      $cleanup = Join-Path $InstallDir 'server\dist\uninstall.js'
      if ($dry) {
        Say 'what if: the app''s own cleanup (server\dist\uninstall.js) would run: the original PacketSendRate back, the legacy autostart out'
      } elseif ((Test-Path -LiteralPath $NodeExe) -and (Test-Path -LiteralPath $cleanup)) {
        # 'Continue' around the native call: in Windows PowerShell 5.1 a line on its stderr would otherwise stop everything
        $eap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try { & $NodeExe $cleanup 2>&1 | ForEach-Object { Write-Host ('{0}' -f $_) } } finally { $ErrorActionPreference = $eap }
      }

      # --- 3. the shortcuts that start THIS node.exe, and the "Uninstall Statfeed" one install.ps1 made
      foreach ($lnk in @((Join-Path $ProgramsDir 'Statfeed.lnk'), (Join-Path $StartupDir 'Statfeed.lnk'))) {
        if (Test-OurShortcut $lnk) { Remove-Item -LiteralPath $lnk -Force; if (-not $dry) { Say ('removed {0}' -f $lnk) } }
      }
      if (Test-OurUninstallShortcut $UninstallLnk) { Remove-Item -LiteralPath $UninstallLnk -Force; if (-not $dry) { Say ('removed {0}' -f $UninstallLnk) } }

      # --- 4. the app files, then install.json; also what an interrupted install may have left (.staging-*, .previous-*)
      foreach ($e in $entries) {
        $p = Join-Path $InstallDir $e
        if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force }
      }
      Get-ChildItem -LiteralPath $InstallDir -Force -Directory | Where-Object { $_.Name -like '.staging-*' -or $_.Name -like '.previous-*' } |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }
      Remove-Item -LiteralPath $metaPath -Force
      if ($dry) {
        Say 'what if: nothing above was removed'
      } else {
        $result.removed = $true
        Say ('removed Statfeed from {0}' -f $InstallDir)
      }

      # --- 5. data\ only when asked
      $data = Join-Path $InstallDir 'data'
      if ($RemoveData -and (Test-Path -LiteralPath $data)) {
        Remove-Item -LiteralPath $data -Recurse -Force
        if ($dry) {
          Say ('what if: data\ would be deleted - {0} files in {1}' -f @(Get-ChildItem -LiteralPath $data -Recurse -Force -File).Count, $data)
        } else {
          Say 'removed data\ (matches, recordings, logs)'
        }
      } elseif (Test-Path -LiteralPath $data) {
        Say ('your data stays in {0}' -f $data)
      }
      if (-not (Get-ChildItem -LiteralPath $InstallDir -Force)) { Remove-Item -LiteralPath $InstallDir -Force }
      $result.ok = $true
    }
    $result.dataKept = Test-Path -LiteralPath (Join-Path $InstallDir 'data')
  } catch {
    $result['error'] = $_.Exception.Message
    $result.dataKept = Test-Path -LiteralPath (Join-Path $InstallDir 'data')
    Write-Host ('[statfeed] FAILED: {0}' -f $_.Exception.Message) -ForegroundColor Red
  }

  # the LAST line of the output, for whoever runs this (a person or an agent): one JSON object
  Write-Output ($result | ConvertTo-Json -Compress)
  if (-not $result.ok) {
    if ($PSCommandPath) { exit 1 }
    throw ('Statfeed was not uninstalled: {0}' -f $result['error'])
  }
}
