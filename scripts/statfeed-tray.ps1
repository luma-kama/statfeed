<#
.SYNOPSIS
  Statfeed supervisor in the Windows tray (NotifyIcon).

.DESCRIPTION
  Green icon = server responds at http://localhost:<port>; red = not responding;
  yellow = restart in progress (tsx takes 40-60s to compile, so red there would be a lie).
  Menu (RIGHT click on the icon): Open HUD, Open Portal, Restart server, View log, Exit.

  No hardcoded path: the base folder comes from this file's location ($PSScriptRoot\..),
  so the same script serves both the dev repo and the production install.

  Plain Windows PowerShell 5.1: only System.Windows.Forms / System.Drawing from .NET Framework.

.PARAMETER CheckHealth
  No-GUI mode: prints "ok"/"down" and exits with 0/1. It is what statfeed-tray.test.ps1 exercises.

.PARAMETER Restart
  No-GUI mode: restarts the server, prints what happened and exits.

.PARAMETER RestartTimeoutSec
  How long the icon stays yellow waiting for the server to respond before reporting failure.

.PARAMETER Install
  Creates the autostart shortcut in the user's Startup folder and exits. On a machine from
  the old-name era, it REPLACES the old autostart (task "RL Stats" + "RL Stats Tray.lnk",
  which pointed to scripts that no longer exist) with the new one, and stops the old tray.

.PARAMETER LegacyTaskName
  Name of the scheduled task from the old-name era, removed by -Install. Test seam:
  the test passes a nonexistent name so it never touches the real task of whoever runs the suite.

.PARAMETER SkipLegacyKill
  Does not scan for or stop the old supervisor. Test seam: the suite runs -Install FOR REAL
  (on Windows it is part of the test run), and without this it would Stop-Process processes on the
  machine of whoever is running the tests. The legacy tray identity is still covered by
  Test-IsLegacyTray, which is pure and exercised with synthetic command lines.

.PARAMETER UICulture
  Language of the menu, tooltips and balloons. Default = the Windows display language
  (Get-UICulture). Test seam: the suite forces pt-BR/en/ja/xx-XX here instead of touching the
  culture of whoever runs it. Tables live in statfeed-tray.strings.json; unknown language = English.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\statfeed-tray.ps1 -Install
#>
[CmdletBinding()]
param(
  [int]$Port = 8123,
  [string]$TaskName = 'Statfeed',
  # until 09/17 the autostart on this machine was called this. The tray never CREATES a
  # scheduled task (a single autostart, and the autostart is the tray) - it only cleans this one up.
  [string]$LegacyTaskName = 'RL Stats',
  [switch]$CheckHealth,
  [switch]$Restart,
  [switch]$Install,
  # test seam: the real -Install must not go around killing processes on the test machine
  [switch]$SkipLegacyKill,
  # calibration knob: 3 min is generous for tsx to compile from scratch on a cold machine (40-60s
  # measured here). Slow machine = raise the number; there is no gain in reporting failure too early.
  [int]$RestartTimeoutSec = 180,
  # test seam: -Install writes here (default = the user's Startup folder)
  [string]$StartupDir = [Environment]::GetFolderPath('Startup'),
  # test seam: the language is chosen from this, never from changing the machine's culture
  [string]$UICulture = (Get-UICulture).Name
)

$ErrorActionPreference = 'Stop'

# ponytail: measured on 07/27/2026 - 0.03s of CPU in 40s and working set stable at ~101 MB. CPU is
# irrelevant, but the 101 MB is the PowerShell host, not the script. If RAM becomes a problem on the
# player's machine, the path is a C#/WinForms tray exe (~10 MB) calling the same /api/live.
$ScriptDir = $PSScriptRoot
$Root      = Split-Path -Parent $PSScriptRoot   # install root (the repo or the install folder), never hardcoded
# The DATA folder is the same one the server and statfeed-start.cmd use. Without STATFEED_DATA_DIR
# this is <root>\data, byte for byte as always. With the variable, the "open log" menu and the
# "the server did not start, see the log" balloon point to the file actually being WRITTEN - hardcoding
# <root>\data here sent the human to open a stale log at the exact moment of the failure.
$DataDir   = if ($env:STATFEED_DATA_DIR) { $env:STATFEED_DATA_DIR } else { Join-Path $Root 'data' }
$LogPath   = Join-Path $DataDir 'server.log'

# --- health -----------------------------------------------------------------
# /api/live exists even without web/dist built ("/" would depend on the static files).
# 127.0.0.1 and not localhost: the server listens on 127.0.0.1 (server.ts), and localhost
# may still resolve ::1 first. HttpWebRequest with Proxy=$null and not Invoke-WebRequest:
# the cmdlet goes through IE's proxy autodetection (WPAD) and hits the timeout with the
# server up - measured, that was what painted the icon red for no reason.
function Test-StatfeedHealth {
  param([int]$Port = 8123, [int]$TimeoutSec = 2)
  try {
    $req = [System.Net.WebRequest]::Create("http://127.0.0.1:$Port/api/live")
    $req.Proxy = $null
    $req.Method = 'GET'
    $req.Timeout = $TimeoutSec * 1000
    $resp = $req.GetResponse()
    $code = [int]$resp.StatusCode
    $resp.Close()
    return ($code -eq 200)
  } catch {
    return $false
  }
}

if ($CheckHealth) {
  if (Test-StatfeedHealth -Port $Port) { Write-Output 'ok'; exit 0 }
  Write-Output 'down'; exit 1
}

# --- UI strings ---------------------------------------------------------------
# English lives HERE, in ASCII, and is the fallback for everything: unknown language, missing or
# broken JSON, a key a translation forgot. The other languages live in statfeed-tray.strings.json
# because Windows PowerShell 5.1 reads a .ps1 without BOM as ANSI (non-ASCII literals here would
# turn into mojibake), while `Get-Content -Encoding UTF8` decodes the JSON right with or without a
# BOM, in 5.1 and in 7. Pure on purpose (only reads the file), like Get-TrayState: the suite takes
# it from the AST and measures every language.
# Language pick: 'pt-*' -> pt-BR (the only Portuguese table), anything else -> its two-letter code
# ('zh-TW' -> zh, 'ja-JP' -> ja), no table -> English.
function Get-TrayStrings {
  param([string]$Culture, [string]$Path)
  $s = @{
    # NotifyIcon.Text is capped at 63 characters (setter throws past that) - the tip* keys are
    # measured in every language, with the longest port, by statfeed-tray.test.ps1.
    tipChecking         = 'Statfeed - checking...'
    tipUp               = 'Statfeed - online (:{0})'
    tipBusy             = 'Statfeed - restarting (:{0})'
    tipDown             = 'Statfeed - offline (:{0})'
    menuHud             = 'Open HUD'
    menuPortal          = 'Open Portal'
    menuRestart         = 'Restart server'
    menuLog             = 'View log'
    menuExit            = 'Exit'
    balloonRestarting   = 'Restarting the server...'
    balloonUp           = 'Server is online.'
    balloonFailed       = 'The server did not start within {0} min. See the log: {1}'
    balloonNoLog        = 'No log yet at {0}'
    restartFailed       = 'Restart failed: {0}'
    portForeign         = 'Port {0} is in use by {1} (PID {2}) - left it alone'
    portStillBusy       = 'Port {0} is still in use - server NOT restarted (see the log){1}'
    stopTaskFailed      = ' (stopping the task failed: {0})'
    shortcutDescription = 'Statfeed supervisor in the tray'
  }
  $lang = ("$Culture" -split '-')[0].ToLowerInvariant()
  if ($lang -eq 'pt') { $lang = 'pt-BR' }
  if (($lang -eq '') -or ($lang -eq 'en')) { return $s }
  try {
    $table = (Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json).$lang
    if ($null -ne $table) {
      foreach ($p in $table.PSObject.Properties) {
        # blank = not translated: ShowBalloonTip throws on empty text, inside a timer tick
        if ($s.ContainsKey($p.Name) -and ($p.Value -is [string]) -and $p.Value.Trim()) { $s[$p.Name] = $p.Value }
      }
    }
  } catch { }   # unreadable table must not kill the supervisor: English it is
  return $s
}

# Console modes (-Restart, -Install) print English: their stdout is captured through a pipe (the restart
# tooling runs -Restart) and a redirected Windows PowerShell 5.1 encodes it with the OEM code page, which
# mangles accents and cannot represent CJK at all. The localized table is for the GUI: menu,
# tooltip, balloons - and the shortcut description, which Explorer shows.
$StringsPath = Join-Path $PSScriptRoot 'statfeed-tray.strings.json'
$S = Get-TrayStrings -Culture $(if ($Restart -or $Install) { 'en' } else { $UICulture }) -Path $StringsPath

# --- old-name transition ---------------------------------------------------
# Identity of the OLD tray. Pure on purpose, like Get-TrayState: it is the only logic with
# enough branches to get wrong, and getting it wrong here means killing someone else's process.
#
# The criterion is the FULL PATH of THIS install's legacy script, in the place where the OS puts
# the script TO EXECUTE. A loose substring was rejected (a review finding): with
# $Root='C:\src\rlstats', looking for the root and "rlstats-tray" separately matched the neighbor
# folder 'rlstats-old', 'rlstats2' and the sibling folder 'rlstats-fitas'; and a
# `powershell -Command "git log -- ...\rlstats-tray.ps1"` matched both pieces without being a tray
# at all. A command that only MENTIONS the file (git, editor, grep) is not the tray running - and
# killing it means killing someone else's work.
#
# Case-insensitive because on Windows paths and file names are case-insensitive:
# 'Scripts\RLStats-Tray.vbs' is the same file (a review finding).
function Test-IsLegacyTray {
  param([string]$CommandLine, [string]$Root)
  if ([string]::IsNullOrEmpty($CommandLine) -or [string]::IsNullOrEmpty($Root)) { return $false }
  foreach ($nome in @('rlstats-tray.vbs', 'rlstats-tray.ps1')) {
    # Join-Path normalizes a root with a trailing backslash (no double backslash that would stop matching)
    $alvo = [regex]::Escape((Join-Path (Join-Path $Root 'scripts') $nome))
    # MANDATORY boundary after the target (quote, whitespace or end of line): without it the pattern
    # matches anything that STARTS with the path, and an `rlstats-tray.ps1.bak` or
    # `rlstats-tray.ps12` sitting next to it would become a Stop-Process target. Single quotes in $fim
    # on purpose: nothing there may go through PowerShell interpolation.
    $fim = '("|\s|$)'
    # `-File <target>`: this is how the .vbs starts the tray .ps1
    if ($CommandLine -match ("(?i)-File\s+`"?" + $alvo + $fim)) { return $true }
    # `wscript.exe <target>`: this is how the shortcut/task started the .vbs
    if ($CommandLine -match ("(?i)wscript(\.exe)?`"?\s+`"?" + $alvo + $fim)) { return $true }
  }
  return $false
}

# The old tray holds the mutex 'Local\rlstats-tray', which the new tray ('Local\statfeed-tray')
# does not see: the single-instance guard does not work ACROSS the two names. Without this, the first
# logon after the switch has two supervisors and two dots in the tray.
function Stop-LegacyTray {
  param([string]$Root)
  $mortos = @()
  # pwsh too: the tray asks for Windows PowerShell 5.1, but whoever started the .ps1 by hand may have
  # used PowerShell 7 - and then the process is called pwsh and would go unnoticed.
  foreach ($p in @(Get-Process -Name 'powershell', 'pwsh', 'wscript' -ErrorAction SilentlyContinue)) {
    $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$($p.Id)" -ErrorAction SilentlyContinue).CommandLine
    if (Test-IsLegacyTray -CommandLine $cmd -Root $Root) {
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
      $mortos += "$($p.ProcessName) (PID $($p.Id))"
    }
  }
  return $mortos
}

# --- autostart --------------------------------------------------------------
if ($Install) {
  # REPLACE, not accumulate (the rename). On a machine from the old-name era the autostart points to
  # scripts/rlstats-*.vbs, which this commit renamed: leaving it standing would be a broken shortcut at
  # logon and a scheduled task starting nothing. This is the ONLY thing this script deletes on
  # someone's machine, and it deletes only what WE created, by exact name - never by scanning.
  $trocados = @()

  $lnkLegado = Join-Path $StartupDir 'RL Stats Tray.lnk'
  if (Test-Path $lnkLegado) {
    Remove-Item $lnkLegado -Force
    $trocados += "old shortcut removed: $lnkLegado"
  }

  # Unregister-ScheduledTask and not schtasks.exe: -Restart already uses this same module, and every
  # LOLBin we do NOT call is trust credit left over (sec.5.2 of the installer
  # assessment). Without the task, the one starting the server at logon becomes the tray itself.
  try {
    if ($null -ne (Get-ScheduledTask -TaskName $LegacyTaskName -ErrorAction Stop)) {
      Unregister-ScheduledTask -TaskName $LegacyTaskName -Confirm:$false -ErrorAction Stop
      $trocados += "old scheduled task removed: `"$LegacyTaskName`""
    }
  } catch { }   # absent (player machine) or could not be removed: the rival check below reports it

  if (-not $SkipLegacyKill) {
    foreach ($morto in @(Stop-LegacyTray -Root $Root)) { $trocados += "old supervisor stopped: $morto" }
  }

  $lnk = Join-Path $StartupDir 'Statfeed Tray.lnk'
  $shell = New-Object -ComObject WScript.Shell
  $sc = $shell.CreateShortcut($lnk)
  # via wscript: powershell -WindowStyle Hidden still flashes a console on Windows 11
  # (same reason as statfeed-hidden.vbs)
  $sc.TargetPath       = Join-Path $env:WINDIR 'System32\wscript.exe'
  $sc.Arguments        = '"' + (Join-Path $ScriptDir 'statfeed-tray.vbs') + '"'
  $sc.WorkingDirectory = $ScriptDir
  # the one localized line of -Install: Explorer shows it, the console does not. WScript.Shell stores
  # it through the ANSI code page (measured: Japanese on a cp1252 machine came back as '???'), so a
  # translation that code page cannot hold falls back to English instead of question marks.
  # ponytail: [Text.Encoding]::Default is the ANSI code page only in 5.1 (the tray's host); under pwsh 7
  # it is UTF-8 and the check always passes - use GetACP if -Install ever runs there.
  $desc = (Get-TrayStrings -Culture $UICulture -Path $StringsPath).shortcutDescription
  $ansi = [System.Text.Encoding]::Default
  if ($ansi.GetString($ansi.GetBytes($desc)) -cne $desc) { $desc = $S.shortcutDescription }
  $sc.Description      = $desc
  $sc.Save()
  Write-Output "autostart shortcut created: $lnk"
  if ($trocados.Count -gt 0) {
    Write-Output ''
    Write-Output 'REPLACED the autostart from the old-name era (rlstats -> Statfeed):'
    foreach ($t in $trocados) { Write-Output "  - $t" }
  }

  # I3: ONE autostart, not two. Here we COUNT what else starts the server at logon and
  # hand over the removal command - we do not remove it: someone else's scheduled task and shortcut
  # belong to the machine, not to the script, and such a removal has no undo. (The REPLACE block above
  # is the single exception: those are the OLD names we ourselves created and that this commit
  # broke by renaming the scripts - leaving them standing would mean shipping a broken autostart.)
  $rivais = @()
  try {
    if ($null -ne (Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop)) {
      $rivais += "the scheduled task `"$TaskName`"  ->  schtasks /Delete /TN `"$TaskName`" /F"
    }
  } catch { }   # no task is the good state: stay quiet
  foreach ($outro in @('rlstats.cmd', 'Statfeed.lnk')) {
    $p = Join-Path $StartupDir $outro
    if (Test-Path $p) { $rivais += "$outro in the Startup folder  ->  del `"$p`"" }
  }
  if ($rivais.Count -gt 0) {
    Write-Output ''
    Write-Output 'WARNING: something else also starts the server at logon on this machine:'
    foreach ($r in $rivais) { Write-Output "  - $r" }
    Write-Output 'Two running at once are two collectors on the same game, and the match lands'
    Write-Output 'twice in the database. The tray starts the server by itself when it does not'
    Write-Output 'respond, so it can be the only one. Which one stays is your call.'
  }
  exit 0
}

# --- restart ----------------------------------------------------------------
function Test-PortListening {
  param([int]$Port)
  return (@(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue).Count -gt 0)
}

# HANDOFF gotcha #1: an old server holding :8123 makes the new one fall back to :8124
# and the user opens the old server thinking it restarted. So the restart secures the port.
# Only kills processes that are plausibly ours; a stranger owner is returned for the caller to report.
function Stop-PortOwner {
  param([int]$Port)
  foreach ($c in @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)) {
    $p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue
    if ($null -eq $p) { continue }
    # Real identity, not just the name: a node from ANOTHER project on the same port must not die.
    # Statfeed's node loads tsx from $Root\node_modules (verified on the real machine), so
    # the CommandLine always references the install. No readable CommandLine => not ours.
    $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$($p.Id)" -ErrorAction SilentlyContinue).CommandLine
    $ours = ($p.ProcessName -in @('node', 'cmd', 'npm', 'wscript')) -and
            ($null -ne $cmd) -and ($cmd.IndexOf($Root, [StringComparison]::OrdinalIgnoreCase) -ge 0)
    if ($ours) {
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    } else {
      return $p
    }
  }
  return $null
}

function Wait-PortFree {
  param([int]$Port, [int]$Seconds = 5)
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Test-PortListening -Port $Port) -and ((Get-Date) -lt $deadline)) {
    Start-Sleep -Milliseconds 250
  }
  return (-not (Test-PortListening -Port $Port))
}

# When there is a scheduled task ($TaskName), it runs wscript.exe statfeed-hidden.vbs, which
# fires and exits immediately:
# the task ends (State=Ready) and the node is orphaned. That is, Stop-ScheduledTask only
# helps if the instance is still running - what actually stops the server is killing
# the port owner. Verified on this machine: task Ready, node PID alive holding 8123.
#
# ponytail: synchronous on the UI thread - the menu freezes for up to ~5s during the restart. Acceptable
# for a manual click; if it bothers, move it to a runspace.
#
# Returns { Ok; Message }: Ok=$true means "I told it to start" (the server will still take a while), and
# Ok=$false means "I did not restart". Whoever paints the icon needs that bit - deciding success
# by looking for a substring in the message would break the day someone improves the wording.
function Restart-StatfeedServer {
  $task = $null
  try { $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop } catch { $task = $null }
  $stopCause = $null
  if (($null -ne $task) -and ($task.State -eq 'Running')) {
    try { Stop-ScheduledTask -TaskName $TaskName -ErrorAction Stop } catch { $stopCause = $_.Exception.Message }
    [void](Wait-PortFree -Port $Port -Seconds 5)
  }

  if (Test-PortListening -Port $Port) {
    $stranger = Stop-PortOwner -Port $Port
    if ($null -ne $stranger) {
      return [pscustomobject]@{ Ok = $false
        Message = ($S.portForeign -f $Port, $stranger.ProcessName, $stranger.Id) }
    }
    if (-not (Wait-PortFree -Port $Port -Seconds 5)) {
      # concise cause (just the Message, no stack) to explain why stopping did not free the port
      $causeSuffix = if ($stopCause) { $S.stopTaskFailed -f $stopCause } else { '' }
      return [pscustomobject]@{ Ok = $false
        Message = ($S.portStillBusy -f $Port, $causeSuffix) }
    }
  }

  return Start-StatfeedServer
}

# Starts the server. Pulled out of Restart to be reusable because it now has TWO callers: the
# "Restart server" menu and the tray's own startup at logon.
#
# Part of the post-outage recovery work: the development machine
# had TWO mechanisms starting the server at logon (measured: the scheduled
# task, back then called "RL Stats", and the tray shortcut in the Startup folder), and two up
# at the same
# time are two collectors on the same game. The one that stays is the TRAY, because it already is the
# supervisor - it has the status dot, the restart with an identity guard and this startup
# path. For the scheduled task to be able to go away, the tray must know how to start on its own: that is what
# this function now guarantees. The order (task first, VBS after) stays as it was,
# so whoever still has the task sees no change in behavior.
function Start-StatfeedServer {
  $task = $null
  try { $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop } catch { $task = $null }
  $startCause = $null
  if ($null -ne $task) {
    try {
      Start-ScheduledTask -TaskName $TaskName -ErrorAction Stop
      return [pscustomobject]@{ Ok = $true
        Message = "task '$TaskName' started - the icon turns green when the server is up" }
    } catch { $startCause = $_.Exception.Message }   # task disabled/no permission: fall through to the VBS
  }
  # fallback: same hidden VBS the task uses, so the behavior is identical
  Start-Process -FilePath (Join-Path $env:WINDIR 'System32\wscript.exe') `
                -ArgumentList ('"' + (Join-Path $ScriptDir 'statfeed-hidden.vbs') + '"')
  if ($startCause) {
    return [pscustomobject]@{ Ok = $true
      Message = "started via statfeed-hidden.vbs (scheduled task failed: $startCause)" }
  }
  return [pscustomobject]@{ Ok = $true; Message = "started via statfeed-hidden.vbs (no usable scheduled task)" }
}

if ($Restart) { $r = Restart-StatfeedServer; Write-Output $r.Message; exit ([int](-not $r.Ok)) }

# --- one instance per session ----------------------------------------------
$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\statfeed-tray', [ref]$created)
if (-not $created) { exit 0 }

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

# --- icons ------------------------------------------------------------------
# Colors from the HUD tokens (web/src/hud/skins/tokens.css): --positive / --danger /
# --accent-score (the house amber), ring in the background color --bg so the dot does not vanish
# on a light taskbar.
function New-DotIcon {
  param([string]$Hex)
  $bmp = New-Object System.Drawing.Bitmap 16, 16
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($Hex))
  $pen = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#070c16')), 1.5
  $g.FillEllipse($brush, 2, 2, 12, 12)
  $g.DrawEllipse($pen, 2, 2, 12, 12)
  $brush.Dispose(); $pen.Dispose(); $g.Dispose()
  # ponytail: 3 icons created once and reused - GetHicon without DestroyIcon would only leak in a loop
  $ico = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
  $bmp.Dispose()
  return $ico
}

$iconUp   = New-DotIcon '#4ade80'
$iconDown = New-DotIcon '#ef4444'
$iconBusy = New-DotIcon '#ffd75e'

# --- tray -------------------------------------------------------------------
$ni = New-Object System.Windows.Forms.NotifyIcon
$ni.Icon = $iconDown
$ni.Text = $S.tipChecking
$ni.Visible = $true

function Show-Balloon {
  param([string]$Message, [string]$Title = 'Statfeed')
  $ni.ShowBalloonTip(5000, $Title, $Message, [System.Windows.Forms.ToolTipIcon]::Info)
}

# --- icon state -------------------------------------------------------------
# Three states: up (green), busy (yellow, restart in progress), down (red).
# Get-TrayState is pure on purpose - it is the only logic with enough branches to get wrong, and
# statfeed-tray.test.ps1 exercises it without opening any GUI.
function Get-TrayState {
  param([bool]$Healthy, $Deadline, [datetime]$Now)
  if ($Healthy) { return 'up' }                                     # it answered: restart is over
  if (($null -ne $Deadline) -and ($Now -le $Deadline)) { return 'busy' }
  return 'down'
}

function Set-TrayIcon {
  param([string]$State)
  # NotifyIcon.Text is capped at 63 characters - statfeed-tray.test.ps1 measures every language.
  switch ($State) {
    'up'   { $ni.Icon = $iconUp;   $ni.Text = $S.tipUp -f $Port }
    'busy' { $ni.Icon = $iconBusy; $ni.Text = $S.tipBusy -f $Port }
    'down' { $ni.Icon = $iconDown; $ni.Text = $S.tipDown -f $Port }
  }
}

$menu = New-Object System.Windows.Forms.ContextMenuStrip
[void]$menu.Items.Add($S.menuHud, $null, { Start-Process "http://localhost:$Port/hud" }.GetNewClosure())
[void]$menu.Items.Add($S.menuPortal, $null, { Start-Process "http://localhost:$Port/#/dashboard" }.GetNewClosure())
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($S.menuRestart, $null, {
  # Yellow BEFORE the work: the restart is synchronous on this thread (up to ~10s) and the blocked thread
  # repaints nothing - but Shell_NotifyIcon has already handed the new icon to explorer, which draws on
  # ITS OWN thread. That is why it is SOLID yellow and not blinking: blinking would need a timer that
  # precisely does not tick while the click runs. The balloon may be suppressed by Windows
  # (do not disturb / fullscreen game), so the color and the tooltip are the reliable channel.
  $script:restartDeadline = (Get-Date).AddSeconds($RestartTimeoutSec)
  $script:state = 'busy'
  Set-TrayIcon 'busy'
  Show-Balloon $S.balloonRestarting
  # try/catch: an exception in a WinForms event handler dies silently - it would stay yellow
  # forever without a single line of explanation.
  try { $r = Restart-StatfeedServer }
  catch { $r = [pscustomobject]@{ Ok = $false; Message = ($S.restartFailed -f $_.Exception.Message) } }
  if (-not $r.Ok) {
    # did not restart: leave yellow now and paint whatever health really says (the old
    # server may still be up). The 'down' here avoids the generic end-of-restart balloon.
    $script:restartDeadline = $null
    $script:state = 'down'
    Update-Health -Force
    Show-Balloon $r.Message
  }
})
[void]$menu.Items.Add($S.menuLog, $null, {
  if (Test-Path $LogPath) { Start-Process notepad.exe $LogPath }
  else { Show-Balloon ($S.balloonNoLog -f $LogPath) }
})
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
[void]$menu.Items.Add($S.menuExit, $null, {
  $timer.Stop()
  $ni.Visible = $false
  $ni.Dispose()
  $ctx.ExitThread()
})
$ni.ContextMenuStrip = $menu

$script:state = $null            # 'up' | 'busy' | 'down'
$script:restartDeadline = $null  # non-null = restart in progress
function Update-Health {
  param([switch]$Force)
  $ok = Test-StatfeedHealth -Port $Port
  $next = Get-TrayState -Healthy $ok -Deadline $script:restartDeadline -Now (Get-Date)
  if ((-not $Force) -and ($next -eq $script:state)) { return }
  $was = $script:state
  $script:state = $next
  if ($next -ne 'busy') { $script:restartDeadline = $null }
  Set-TrayIcon $next
  # balloon only when LEAVING yellow: it is a state transition, so it fires once, not on every poll
  if ($was -eq 'busy' -and $next -eq 'up')   { Show-Balloon $S.balloonUp }
  if ($was -eq 'busy' -and $next -eq 'down') {
    Show-Balloon ($S.balloonFailed -f [int]($RestartTimeoutSec / 60), $LogPath)
  }
}

# --- single autostart (I3): at logon, the supervisor is what starts the server -----------
# Only starts if the server does NOT respond. If the scheduled task is still on the machine, it
# has already started it and this does nothing - the change duplicates nothing for whoever did not clean up. And if
# both start together, the second copy exits on its own: `listenWithFallback` settles it on
# EADDRINUSE, where the OS has already decided who got the port.
#
# Yellow goes on BEFORE the startup (same deadline as the "Restart server" menu), otherwise the
# first Update-Health would paint red during a startup that is going fine - the dev server
# startup takes 40-60s on a cold machine.
#
# This is a FUNCTION, and the call is a single line, because the GUI test loads this whole file
# and only then installs the mocks: with the code loose here, loading the script meant
# triggering the real startup. It happened to me - the test started the machine's scheduled
# task, and what held it back was the product's single-instance guard.
function Invoke-BootAutostart {
  if (Test-StatfeedHealth -Port $Port) { return $false }
  $script:restartDeadline = (Get-Date).AddSeconds($RestartTimeoutSec)
  $script:state = 'busy'
  Set-TrayIcon 'busy'
  # an exception here must not kill the tray: without the supervisor nobody sees that the server went down
  try { [void](Start-StatfeedServer) }
  catch { $script:restartDeadline = $null }   # the Update-Health below paints whatever is true
  return $true
}
[void](Invoke-BootAutostart)

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 5000
$timer.add_Tick({ Update-Health })
$timer.Start()
Update-Health -Force

$ctx = New-Object System.Windows.Forms.ApplicationContext
[System.Windows.Forms.Application]::Run($ctx)

$ni.Dispose()
$mutex.ReleaseMutex()
