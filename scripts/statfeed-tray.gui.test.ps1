# Test of the tray supervisor's GUI BLOCK: menu click, icon color, balloons.
# Called by statfeed-tray.test.ps1 (no need to run it by hand).
#
# Why this way: the parser does not catch wiring errors (an event handler writing to the wrong
# variable, an icon that never changes) and the script blocks in Application::Run, so dot-sourcing is out.
# Here the REAL statfeed-tray.ps1 is read, gets its anchors swapped (production port, visible tray,
# timer, message loop, final dispose, strings path) and gains asserts at the end - the rest of the file
# is the real thing. It runs once per UI language: pt-BR, en, ja-JP and xx-XX (no table -> en),
# forced through -UICulture - the culture of whoever runs the suite is never touched.
#
# Safety: port 39999 (never the production 8123), invisible NotifyIcon (does not show up in the
# user's tray), its own mutex (does not fight with the real tray) and a fake Restart-StatfeedServer - no
# process is killed, no scheduled task is touched.
$ErrorActionPreference = 'Stop'
$tray = Join-Path $PSScriptRoot 'statfeed-tray.ps1'

if (-not [Environment]::UserInteractive) {
  Write-Host 'SKIP  sessao nao interativa - bloco de GUI nao testado'
  exit 0
}

function Swap {
  param([string]$Text, [string]$From, [string]$To)
  # an anchor that went missing = a test silently lying; better to blow up
  if ($Text.IndexOf($From) -lt 0) { throw "ancora nao encontrada no statfeed-tray.ps1: $From" }
  return $Text.Replace($From, $To)
}

# normalize line endings before matching 2-line anchors (CRLF here, LF for whoever clones
# with autocrlf off); PowerShell runs either way.
$src = (Get-Content -Raw $tray).Replace("`r`n", "`n")
$src = Swap $src '[int]$Port = 8123' '[int]$Port = 39999'
$src = Swap $src "'Local\statfeed-tray'" "'Local\statfeed-tray-guitest'"
# ZERO STATE: the tooltip of the first instant, before any poll, is captured right where it is set
$src = Swap $src '$ni.Visible = $true' '$ni.Visible = $false; $script:zeroText = $ni.Text'
# the generated copy lives in TEMP, far from the JSON next to the real script: point it back there
$realStrings = Join-Path $PSScriptRoot 'statfeed-tray.strings.json'
$src = Swap $src "`$StringsPath = Join-Path `$PSScriptRoot 'statfeed-tray.strings.json'" ("`$StringsPath = '" + ($realStrings -replace "'", "''") + "'")
$src = Swap $src '$timer.Start()' '# [test] timer desligado: Update-Health e chamado na mao'
# the logon startup is taken out of here and called by hand after the mocks: loading the script must
# not trigger a real Start-ScheduledTask (it happened - it started the machine's task)
$src = Swap $src '[void](Invoke-BootAutostart)' '# [test] autostart do logon chamado na mao, com mock'
$src = Swap $src '[System.Windows.Forms.Application]::Run($ctx)' '# [test] sem message loop'
$src = Swap $src "`$ni.Dispose()`n`$mutex.ReleaseMutex()" '# [test] dispose no fim dos asserts'

$src += @'

# ================= asserts =================
$script:balloons = @()
function Show-Balloon { param([string]$Message, [string]$Title = 'Statfeed') $script:balloons += $Message }
$script:mockOk = $true
$script:mockMsg = 'MOCK-OK'
function Restart-StatfeedServer { [pscustomobject]@{ Ok = $script:mockOk; Message = $script:mockMsg } }
$script:mockHealth = $false
function Test-StatfeedHealth { param([int]$Port = 8123, [int]$TimeoutSec = 2) return $script:mockHealth }
$script:subidas = 0
function Start-StatfeedServer { $script:subidas++; [pscustomobject]@{ Ok = $true; Message = 'MOCK-START' } }

$fails = 0
function Check { param([bool]$Cond, [string]$Name)
  if ($Cond) { Write-Host "PASS  $Name" } else { Write-Host "FAIL  $Name"; $script:fails++ } }
function Click { ($menu.Items | Where-Object { $_.Text -ceq $S.menuRestart }).PerformClick() }
$L = "[$UICulture]"

# --- language: the right table, intact ------------------------------------------------------
# anchors built from code points (this file is ASCII): agreeing with itself is not enough
$anchors = @(switch -Wildcard ($UICulture) {
  'pt-*'  { @(@('menuRestart', 'Reiniciar servidor'), @('balloonFailed', ('O servidor n' + [char]0x00E3 + 'o subiu em {0} min. Veja o log: {1}'))) }
  'ja-*'  { @(,@('tipUp', ('Statfeed - ' + [char]0x7A3C + [char]0x50CD + [char]0x4E2D + ' (:{0})'))) }
  default { @(@('menuRestart', 'Restart server'), @('tipUp', 'Statfeed - online (:{0})')) }   # en and xx-XX
})
foreach ($a in $anchors) { Check ($S[$a[0]] -ceq $a[1]) "$L $($a[0]) is the expected language ('$($S[$a[0]])')" }
$garbled = @($S.Keys | Where-Object { $S[$_] -match '[\u00C2\u00C3][\u0080-\u00BF]|\u00E2\u20AC|\uFFFD' })
Check ($garbled.Count -eq 0) "$L no mojibake in any string ($($garbled -join ','))"
Check ($script:zeroText -ceq $S.tipChecking) "$L first instant, before any poll => '$($script:zeroText)'"
$items = @($menu.Items | Where-Object { $_ -isnot [System.Windows.Forms.ToolStripSeparator] } | ForEach-Object { $_.Text })
Check (($items -join '|') -ceq (@($S.menuHud, $S.menuPortal, $S.menuRestart, $S.menuLog, $S.menuExit) -join '|')) "$L menu in the UI language ($($items -join ' | '))"

# --- single autostart (I3): the tray is what starts the server at logon -------------------
# This block CHANGED behavior on purpose: before, booting without a server painted
# red and stayed that way. Now the tray starts the server, because it became the only
# autostart on the development machine (the scheduled task goes away). Red at boot now
# only when the startup fails.
$script:mockHealth = $true
Check ((Invoke-BootAutostart) -eq $false) "servidor ja no ar no logon => nao sobe nada"
Check ($script:subidas -eq 0) "servidor ja no ar => Start-StatfeedServer nao e chamada"

$script:mockHealth = $false
Check ((Invoke-BootAutostart) -eq $true) "servidor fora do ar no logon => o tray sobe"
Check ($script:subidas -eq 1) "servidor fora do ar => Start-StatfeedServer chamada UMA vez"
Check ($script:state -eq 'busy' -and [object]::ReferenceEquals($ni.Icon, $iconBusy)) "subindo no logon => amarelo, nao vermelho"

Update-Health -Force
Check ($script:state -eq 'busy') "durante a subida do logon o Update-Health mantem amarelo"
$script:restartDeadline = $null
Update-Health -Force
Check ($script:state -eq 'down' -and [object]::ReferenceEquals($ni.Icon, $iconDown)) "subida estourou o prazo => vermelho"

# click: IMMEDIATE yellow, before any wait
Click
Check ($script:state -eq 'busy') "clique => estado busy (o handler escreve mesmo no escopo do script)"
Check ([object]::ReferenceEquals($ni.Icon, $iconBusy)) "clique => icone AMARELO na hora"
Check ($ni.Text -ceq ($S.tipBusy -f 39999) -and $ni.Text.Length -le 63) "$L tooltip 'restarting' within 63 chars ('$($ni.Text)')"
Check ($script:balloons[-1] -ceq $S.balloonRestarting) "$L balloon 'restarting' ('$($script:balloons[-1])')"

# tsx compiling: holds yellow and does not repeat the balloon on every poll
$script:balloons = @()
Update-Health; Update-Health; Update-Health
Check ($script:state -eq 'busy' -and $script:balloons.Count -eq 0) "fora do ar dentro do prazo => amarelo, sem balao repetido"

# started: green + a single balloon
$script:mockHealth = $true
Update-Health
Check ($script:state -eq 'up' -and [object]::ReferenceEquals($ni.Icon, $iconUp)) "health 200 => verde"
Check ($ni.Text -ceq ($S.tipUp -f 39999)) "$L tooltip 'online' ('$($ni.Text)')"
Check ($null -eq $script:restartDeadline) "prazo do reinicio limpo depois de subir"
Update-Health; Update-Health
Check ($script:balloons.Count -eq 1 -and $script:balloons[0] -ceq $S.balloonUp) "$L balao de sucesso sai UMA vez ($($script:balloons.Count)x, '$($script:balloons[0])')"

# deadline passed with no response: red + balloon pointing to the log
$script:mockHealth = $false
$script:balloons = @()
Click
$script:restartDeadline = (Get-Date).AddSeconds(-1)
Update-Health
Check ($script:state -eq 'down' -and [object]::ReferenceEquals($ni.Icon, $iconDown)) "prazo estourado sem 200 => vermelho"
Check ($ni.Text -ceq ($S.tipDown -f 39999)) "$L tooltip 'offline' ('$($ni.Text)')"
# exact comparison (-ceq, not -like): a $LogPath with brackets (a 'C:\qa[1]\' folder) would become a
# wildcard character class under -like and fail a CORRECT balloon (warning r4).
Check ($script:balloons[-1] -ceq ($S.balloonFailed -f 3, $LogPath)) "$L failure balloon points to the log IN USE, $LogPath ('$($script:balloons[-1])')"

# restart that did not even happen (port busy): leaves yellow right away, with the cause
$script:mockOk = $false
$script:mockMsg = 'porta 39999 ocupada por outro - nao mexi'
Click
Check ($script:state -eq 'down' -and $null -eq $script:restartDeadline) "restart recusado => sai do amarelo imediatamente"
Check ($script:balloons[-1] -eq $script:mockMsg) "restart recusado mostra a causa ('$($script:balloons[-1])')"

# an exception in an event handler dies silently in WinForms: it must not become eternal yellow
function Restart-StatfeedServer { throw 'BOOM' }
Click
Check ($script:state -eq 'down' -and $script:balloons[-1] -ceq ($S.restartFailed -f 'BOOM')) "$L excecao no restart => vermelho + balao legivel ('$($script:balloons[-1])')"

# "View log" before any log exists: balloon, not a notepad on nothing
$LogPath = Join-Path ([System.IO.Path]::GetTempPath()) ('statfeed-no-log-' + [guid]::NewGuid().ToString('N') + '.log')
($menu.Items | Where-Object { $_.Text -ceq $S.menuLog }).PerformClick()
Check ($script:balloons[-1] -ceq ($S.balloonNoLog -f $LogPath)) "$L 'no log yet' balloon ('$($script:balloons[-1])')"

$ni.Dispose()
if ($fails -eq 0) { exit 0 }
Write-Host "$fails FALHA(S) no bloco de GUI"
exit 1
'@

$gen = Join-Path ([System.IO.Path]::GetTempPath()) ("statfeed-tray-gui-" + [guid]::NewGuid().ToString('N') + ".ps1")
# UTF-8 WITH BOM: the injected strings path may carry a non-ASCII profile name, and 5.1 reads a
# BOM-less file as ANSI. The tray itself stays ASCII (statfeed-tray.test.ps1, 1c).
[System.IO.File]::WriteAllText($gen, $src, (New-Object System.Text.UTF8Encoding($true)))
$code = 0
try {
  foreach ($culture in @('pt-BR', 'en-US', 'ja-JP', 'xx-XX')) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $gen -UICulture $culture
    if ($LASTEXITCODE -ne 0) { $code = 1 }
  }
} finally {
  Remove-Item $gen -Force -ErrorAction SilentlyContinue
}
exit $code
