# Tray supervisor test - no framework, no GUI.
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\statfeed-tray.test.ps1
# Covers what can be automated: syntax, icon state (green/yellow/red),
# health check and -Install.
# The rest (icon painting, menu, real restart) is covered by a manual test script that is
# run by hand on a real Windows session.

$ErrorActionPreference = 'Stop'
$tray = Join-Path $PSScriptRoot 'statfeed-tray.ps1'
$script:fails = 0

function Assert {
  param([bool]$Cond, [string]$Name)
  if ($Cond) { Write-Host "PASS  $Name" } else { Write-Host "FAIL  $Name"; $script:fails++ }
}

function Invoke-Tray {
  param([string[]]$TrayArgs)
  $out = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $tray @TrayArgs
  return [pscustomobject]@{ Output = ($out -join "`n").Trim(); Code = $LASTEXITCODE }
}

# Cmdlet shim: a function defined BEFORE "& $tray" takes precedence over the real cmdlet in the same
# session (Function > Cmdlet in PowerShell command resolution), so the child process runs the
# real script with fake Get-ScheduledTask/Stop-ScheduledTask/etc., without touching any real task.
# Only for -Restart (the only mode that calls Get/Stop/Start-ScheduledTask). $Port and $TaskName go as
# literal parameter syntax in the generated text (not an array splat: array splatting does NOT recognize
# "-Something" elements as parameter names in PowerShell 5.1, tested and confirmed); only the VALUE of
# -TaskName is quoted.
function Invoke-TrayWithShims {
  param([string]$ShimCode, [int]$Port, [string]$TaskName)
  $taskNameLiteral = "'" + ($TaskName -replace "'", "''") + "'"
  # Silent ProgressPreference: without a real console, the progress bar (e.g. auto-loading the
  # ScheduledTasks module) comes out serialized as CLIXML and pollutes the captured output.
  $cmd = "`$ProgressPreference = 'SilentlyContinue'`n$ShimCode`n& '$tray' -Restart -Port $Port -TaskName $taskNameLiteral"
  # -EncodedCommand instead of -Command: avoids every quoting/newline problem when serializing
  # the command line for the external EXE.
  $encoded = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($cmd))
  $out = & powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand $encoded
  return [pscustomobject]@{ Output = ($out -join "`n").Trim(); Code = $LASTEXITCODE }
}

# 1. syntax: the parser accepts the whole file (catches PS 5.1 errors without opening the GUI)
$errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($tray, [ref]$null, [ref]$errors)
Assert ($errors.Count -eq 0) "statfeed-tray.ps1 parseia sem erro ($($errors.Count) erro(s))"
foreach ($e in $errors) { Write-Host "      linha $($e.Extent.StartLineNumber): $($e.Message)" }

# 1b. icon state machine (green/yellow/red). The GUI block never runs without
#     NotifyIcon, so dot-sourcing the whole script is out: the PURE function is taken from the
#     file's own AST and exercised here. If it disappears/gets renamed, the test flags it.
$fn = $ast.Find({
  param($n)
  ($n -is [System.Management.Automation.Language.FunctionDefinitionAst]) -and ($n.Name -eq 'Get-TrayState')
}, $true)
Assert ($null -ne $fn) "Get-TrayState existe no statfeed-tray.ps1"
if ($null -ne $fn) {
  . ([scriptblock]::Create($fn.Extent.Text))
  $now = Get-Date
  Assert ((Get-TrayState -Healthy $true  -Deadline $null                -Now $now) -eq 'up')   "health ok => verde"
  Assert ((Get-TrayState -Healthy $false -Deadline $null                -Now $now) -eq 'down') "health ruim fora de reinicio => vermelho"
  Assert ((Get-TrayState -Healthy $false -Deadline $now.AddSeconds(60)  -Now $now) -eq 'busy') "reinicio em andamento => amarelo"
  Assert ((Get-TrayState -Healthy $false -Deadline $now.AddSeconds(-1)  -Now $now) -eq 'down') "reinicio estourou o prazo => vermelho"
  Assert ((Get-TrayState -Healthy $true  -Deadline $now.AddSeconds(60)  -Now $now) -eq 'up')   "servidor subiu durante o reinicio => verde"
}

# 1f. UI languages. Get-TrayStrings is pure: taken from the AST, fed the REAL table.
#     The expected values come from an INDEPENDENT strict UTF-8 read of the JSON, and two anchors
#     are built from code points right here (this file stays ASCII) - so a loader that decodes the
#     JSON as ANSI (what 5.1 does without -Encoding) fails here instead of shipping mojibake.
$stringsJson = Join-Path $PSScriptRoot 'statfeed-tray.strings.json'
$fnStr = $ast.Find({
  param($n)
  ($n -is [System.Management.Automation.Language.FunctionDefinitionAst]) -and ($n.Name -eq 'Get-TrayStrings')
}, $true)
Assert ($null -ne $fnStr) "Get-TrayStrings exists in statfeed-tray.ps1"
if ($null -ne $fnStr) {
  . ([scriptblock]::Create($fnStr.Extent.Text))
  $strict = New-Object System.Text.UTF8Encoding($false, $true)   # throws on invalid UTF-8
  $raw = $null
  try { $raw = [System.IO.File]::ReadAllText($stringsJson, $strict) | ConvertFrom-Json } catch { }
  Assert ($null -ne $raw) "statfeed-tray.strings.json is valid UTF-8 JSON"
  $en = Get-TrayStrings -Culture 'en' -Path $stringsJson
  $enKeys = @($en.Keys | Sort-Object)
  # the product's languages are the folders of the web dictionary - derived, not copied by hand
  $productLangs = @(Get-ChildItem -Directory (Join-Path (Split-Path -Parent $PSScriptRoot) 'web\src\i18n') | ForEach-Object Name | Sort-Object)
  Assert ($productLangs.Count -ge 11 -and $productLangs -contains 'en') "product languages read from web/src/i18n ($($productLangs -join ','))"
  $tableLangs = @(if ($null -ne $raw) { $raw.PSObject.Properties.Name | Sort-Object })
  $wanted = @($productLangs | Where-Object { $_ -ne 'en' })
  Assert ((($tableLangs -join ',') -eq ($wanted -join ','))) "the JSON has one table per product language besides en (has: $($tableLangs -join ','))"

  $holes = { param($v) @([regex]::Matches($v, '\{\d+\}') | ForEach-Object Value | Sort-Object -Unique) -join ',' }
  # UTF-8 bytes read as cp1252: a-tilde (U+00E3) -> U+00C3 U+00A3, ellipsis (U+2026) -> U+00E2 U+20AC ...;
  # U+FFFD = undecodable byte
  $mojibake = '[\u00C2\u00C3][\u0080-\u00BF]|\u00E2\u20AC|\uFFFD'
  foreach ($lang in $productLangs) {
    $t = Get-TrayStrings -Culture $lang -Path $stringsJson
    $rawT = if ($lang -eq 'en') { $null } else { $raw.$lang }
    if ($null -ne $rawT) {
      $rawKeys = @($rawT.PSObject.Properties.Name | Sort-Object)
      Assert (($rawKeys -join ',') -eq ($enKeys -join ',')) "[$lang] translates exactly the English keys (missing/extra: $(@(Compare-Object $enKeys $rawKeys | ForEach-Object InputObject) -join ','))"
    }
    $bad = @()
    foreach ($k in $enKeys) {
      $v = $t[$k]
      if (($null -ne $rawT) -and ($v -cne $rawT.$k)) { $bad += "$k (loader differs from the UTF-8 read)" }
      if ((& $holes $v) -ne (& $holes $en[$k])) { $bad += "$k (placeholders)" }
      if (($v -replace '\{\d+\}', '') -match '[{}]') { $bad += "$k (stray brace breaks -f)" }
      # ShowBalloonTip throws on empty text (.NET Framework), inside a timer tick or menu handler
      if ([string]::IsNullOrWhiteSpace($v)) { $bad += "$k (empty)" }
      if ($v -match $mojibake) { $bad += "$k (mojibake)" }
    }
    Assert ($bad.Count -eq 0) "[$lang] every string loads intact, same placeholders, no mojibake $($bad -join '; ')"
    # the 63-char NotifyIcon cap, with the longest port there is
    foreach ($k in @('tipChecking', 'tipUp', 'tipBusy', 'tipDown')) {
      $tip = $t[$k] -f 65535
      Assert ($tip.Length -le 63) "[$lang] $k fits the 63-char tooltip cap ($($tip.Length): '$tip')"
    }
  }

  # anchors from code points: the loader really decoded UTF-8 (not only agreed with itself)
  $ja = Get-TrayStrings -Culture 'ja-JP' -Path $stringsJson
  Assert ($ja.tipUp -ceq ('Statfeed - ' + [char]0x7A3C + [char]0x50CD + [char]0x4E2D + ' (:{0})')) "ja-JP => Japanese tooltip decoded right ('$($ja.tipUp)')"
  $pt = Get-TrayStrings -Culture 'pt-BR' -Path $stringsJson
  Assert ($pt.balloonFailed.Contains('n' + [char]0x00E3 + 'o subiu')) "pt-BR => accented balloon decoded right ('$($pt.balloonFailed)')"
  Assert ($pt.menuRestart -ceq 'Reiniciar servidor') "pt-BR => Portuguese menu"
  # culture -> table
  Assert ((Get-TrayStrings -Culture 'pt-PT' -Path $stringsJson).menuRestart -ceq 'Reiniciar servidor') "pt-PT => the pt-BR table"
  Assert ((Get-TrayStrings -Culture 'zh-TW' -Path $stringsJson).menuRestart -ceq $raw.zh.menuRestart) "zh-TW => the zh table"
  Assert ((Get-TrayStrings -Culture 'xx-XX' -Path $stringsJson).menuRestart -ceq 'Restart server') "xx-XX (no table) => English"
  Assert ((Get-TrayStrings -Culture '' -Path $stringsJson).menuRestart -ceq 'Restart server') "invariant culture => English"
  $noFile = Join-Path ([System.IO.Path]::GetTempPath()) ("statfeed-no-strings-" + [guid]::NewGuid().ToString('N') + ".json")
  Assert ((Get-TrayStrings -Culture 'ja-JP' -Path $noFile).menuRestart -ceq 'Restart server') "missing JSON => English, no crash"
  # review finding: an empty/blank translation must not reach ShowBalloonTip (it throws on empty text)
  $blankJson = Join-Path ([System.IO.Path]::GetTempPath()) ("statfeed-blank-strings-" + [guid]::NewGuid().ToString('N') + ".json")
  try {
    [System.IO.File]::WriteAllText($blankJson, '{ "ja": { "balloonUp": "", "balloonRestarting": "   ", "menuExit": "X" } }')
    $blank = Get-TrayStrings -Culture 'ja-JP' -Path $blankJson
    Assert ($blank.balloonUp -ceq 'Server is online.') "empty translation => English ('$($blank.balloonUp)')"
    Assert ($blank.balloonRestarting -ceq 'Restarting the server...') "blank translation => English ('$($blank.balloonRestarting)')"
    Assert ($blank.menuExit -ceq 'X') "a non-empty translation next to them still loads"
  } finally { Remove-Item $blankJson -Force -ErrorAction SilentlyContinue }
}

# 1b'. identity of the OLD tray (the rename). Same technique: pure function via the AST, no process at all.
#      Getting it wrong here means killing someone else's process, so the two requirements are tested separately.
$fnLeg = $ast.Find({
  param($n)
  ($n -is [System.Management.Automation.Language.FunctionDefinitionAst]) -and ($n.Name -eq 'Test-IsLegacyTray')
}, $true)
Assert ($null -ne $fnLeg) "Test-IsLegacyTray existe no statfeed-tray.ps1"
if ($null -ne $fnLeg) {
  . ([scriptblock]::Create($fnLeg.Extent.Text))
  # synthetic root: any absolute path works for what these Asserts prove, and on purpose it is
  # NOT under the Windows profile folder - publicar.mjs reads that pattern as personal data
  # (blocker (b)) and comments count the same, for the same reason as section 1c.
  $raiz = 'C:\src\example\rlstats'
  $cmdVelho = 'powershell -NoProfile -ExecutionPolicy Bypass -File "' + $raiz + '\scripts\rlstats-tray.ps1"'
  Assert (Test-IsLegacyTray -CommandLine $cmdVelho -Root $raiz) "tray antigo DESTA instalacao e reconhecido"
  # old name, someone else's install: not ours to kill
  Assert (-not (Test-IsLegacyTray -CommandLine $cmdVelho -Root 'D:\outro\repo')) "tray antigo de OUTRA instalacao nao e tocado"
  # right path, new script: it is today's tray, not the legacy one
  $cmdNovo = 'powershell -NoProfile -ExecutionPolicy Bypass -File "' + $raiz + '\scripts\statfeed-tray.ps1"'
  Assert (-not (Test-IsLegacyTray -CommandLine $cmdNovo -Root $raiz)) "o tray NOVO nao se mata sozinho"
  # Windows does not distinguish case in paths or file names (a review finding)
  Assert (Test-IsLegacyTray -CommandLine $cmdVelho.ToUpper() -Root $raiz) "caixa diferente e o mesmo arquivo"
  Assert (-not (Test-IsLegacyTray -CommandLine $null -Root $raiz)) "sem CommandLine legivel => nao e nosso"

  # Review finding: two loose SUBSTRING IndexOf calls matched anything
  # that contained the root and the sequence "rlstats-tray" anywhere in the line. With
  # $Root='C:\src\rlstats', "rlstats-old", "rlstats2" and the sibling folder "rlstats-fitas"
  # get in through the root; and a `git log -- ...rlstats-tray.ps1` gets in through both. Killing because of that means
  # killing someone else's process. Now the criterion is the FULL PATH of the legacy script.
  # derived from $raiz on purpose: what these three prove is that the root is a PREFIX of them. A loose
  # literal here could lose that prefix in a future tweak of $raiz and the Assert would pass for nothing.
  $vizinhas = @(
    @{ n = 'rlstats-old'; c = 'powershell -File "' + $raiz + '-old\scripts\rlstats-tray.ps1"' },
    @{ n = 'rlstats2';    c = 'powershell -File "' + $raiz + '2\scripts\rlstats-tray.ps1"' },
    @{ n = 'rlstats-fitas (sibling tapes folder)'; c = 'wscript "' + $raiz + '-fitas\rlstats-tray.vbs"' }
  )
  foreach ($v in $vizinhas) {
    Assert (-not (Test-IsLegacyTray -CommandLine $v.c -Root $raiz)) "pasta vizinha '$($v.n)' NAO e o tray desta instalacao"
  }
  # a command that only MENTIONS the legacy file (git, editor, grep) is not the tray running
  $cmdGit = 'powershell -Command "git log --oneline -- ' + $raiz + '\scripts\rlstats-tray.ps1"'
  Assert (-not (Test-IsLegacyTray -CommandLine $cmdGit -Root $raiz)) "um 'git log' sobre o arquivo legado NAO e o tray"
  # the .vbs launcher counts too (it was how the scheduled task started the tray)
  $cmdVbs = 'wscript.exe "' + $raiz + '\scripts\rlstats-tray.vbs"'
  Assert (Test-IsLegacyTray -CommandLine $cmdVbs -Root $raiz) "o lancador rlstats-tray.vbs DESTA instalacao e reconhecido"
  # a root with a trailing backslash must not become a double-backslash path that stops matching
  Assert (Test-IsLegacyTray -CommandLine $cmdVelho -Root ($raiz + '\')) "raiz com barra final casa igual"
  # the target has to END there: without a boundary, a .bak/.old next to it gets in as if it were the tray
  foreach ($sufixo in @('.bak', '.old', '2')) {
    $cmdBak = 'powershell -File "' + $raiz + '\scripts\rlstats-tray.ps1' + $sufixo + '"'
    Assert (-not (Test-IsLegacyTray -CommandLine $cmdBak -Root $raiz)) "rlstats-tray.ps1$sufixo NAO e o tray"
    $vbsBak = 'wscript.exe "' + $raiz + '\scripts\rlstats-tray.vbs' + $sufixo + '"'
    Assert (-not (Test-IsLegacyTray -CommandLine $vbsBak -Root $raiz)) "rlstats-tray.vbs$sufixo NAO e o tray"
  }
  # and the unquoted form, with an argument after it, still matches (the boundary accepts space/end)
  $cmdSemAspas = 'powershell -NoProfile -File ' + $raiz + '\scripts\rlstats-tray.ps1 -Restart'
  Assert (Test-IsLegacyTray -CommandLine $cmdSemAspas -Root $raiz) "caminho sem aspas, com argumento depois, casa"
  $cmdFimDaLinha = 'powershell -File ' + $raiz + '\scripts\rlstats-tray.ps1'
  Assert (Test-IsLegacyTray -CommandLine $cmdFimDaLinha -Root $raiz) "caminho sem aspas no fim da linha casa"
}

# 1c. house rule: these scripts are pure ASCII. Windows PowerShell 5.1 reads a file without BOM as
#     ANSI, so a dash/accent in a literal comes out as garbage for the user - and inside @'...'@ it even
#     breaks parsing. Comments count the same: today's comment is tomorrow's copied string.
foreach ($f in @($tray, $PSCommandPath, (Join-Path $PSScriptRoot 'statfeed-tray.gui.test.ps1'))) {
  $bad = @([System.IO.File]::ReadAllBytes($f) | Where-Object { $_ -gt 127 }).Count
  Assert ($bad -eq 0) "$(Split-Path -Leaf $f) e ASCII puro ($bad byte(s) fora da faixa)"
}

# 1b''. WHERE the tray takes server.log from. A review finding: the producer (statfeed-start.cmd) and
#       the health checks started honoring STATFEED_DATA_DIR and this sibling reader stayed hardcoded to
#       <root>\data - that is, with a custom folder the "open log" menu and the "the server
#       did not start, see the log" balloon sent the human to open a STALE file exactly at the moment
#       the server did not start. Both assignments are extracted from the source via the AST and
#       evaluated with a controlled $Root: no process, no log touched at all.
$asgn = $ast.FindAll({
  param($n)
  ($n -is [System.Management.Automation.Language.AssignmentStatementAst]) -and ($n.Left.Extent.Text -in @('$DataDir', '$LogPath'))
}, $true)
Assert ($asgn.Count -eq 2) "statfeed-tray.ps1 deriva DataDir e LogPath (achei $($asgn.Count))"
if ($asgn.Count -eq 2) {
  $calc = [scriptblock]::Create((($asgn | ForEach-Object { $_.Extent.Text }) -join "`n") + "`n`$LogPath")
  $dataDirVelhoAst = $env:STATFEED_DATA_DIR
  try {
    $Root = 'C:\Instalacao'
    # (i) without the variable: byte for byte as always
    Remove-Item Env:STATFEED_DATA_DIR -ErrorAction SilentlyContinue
    Assert ((& $calc) -eq 'C:\Instalacao\data\server.log') "sem STATFEED_DATA_DIR o tray aponta <raiz>\data\server.log (veio '$(& $calc)')"
    # (ii) with the variable: the tray follows the same folder the producer writes to.
    #      The drive comes from $env:SystemDrive and not from a hardcoded 'D:': Join-Path blows up on a
    #      machine that only has C:, and the drive is not what this test wants to measure (warning r4).
    $qa = Join-Path $env:SystemDrive 'dados-de-qa'
    $env:STATFEED_DATA_DIR = $qa
    Assert ((& $calc) -eq (Join-Path $qa 'server.log')) "com STATFEED_DATA_DIR o tray acompanha a pasta de dados (veio '$(& $calc)')"
  } finally {
    if ($null -eq $dataDirVelhoAst) { Remove-Item Env:STATFEED_DATA_DIR -ErrorAction SilentlyContinue }
    else { $env:STATFEED_DATA_DIR = $dataDirVelhoAst }
  }
}

# 1d. GUI block (menu click, icon color, balloons) in a separate process - see the file
#     itself to understand why it cannot be tested in here.
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'statfeed-tray.gui.test.ps1')
Assert ($LASTEXITCODE -eq 0) "bloco de GUI passa (statfeed-tray.gui.test.ps1)"

# 1e. the PRODUCER of server.log (statfeed-start.cmd) has to write to the SAME folder that the health
#     checks read and that the tray opens from its menu. A review finding: the .cmd hardcoded "data\"
#     while the readers already honored STATFEED_DATA_DIR, so an instance with its own folder
#     watched a file nobody wrote - and a missing file read as empty passes for
#     "server with no errors". It lives here, and not in a new .ps1, because this is the only test in
#     scripts/ that the Windows test run executes.
#     FAKE install in a temp folder: nothing in this block touches the repo or the production data/.
$fake = Join-Path ([System.IO.Path]::GetTempPath()) ("statfeed-start-test-" + [guid]::NewGuid().ToString('N'))
$pathVelho = $env:PATH
$dataDirVelho = $env:STATFEED_DATA_DIR
try {
  [void](New-Item -ItemType Directory -Path (Join-Path $fake 'scripts'))
  [void](New-Item -ItemType Directory -Path (Join-Path $fake 'data'))
  Copy-Item (Join-Path $PSScriptRoot 'statfeed-start.cmd') (Join-Path $fake 'scripts')
  $alvoCmd = Join-Path $fake 'scripts\statfeed-start.cmd'
  # fake npm at the front of PATH: the .cmd calls "npm start" and all that matters here is WHERE the
  # redirect lands, not starting any server.
  $binFalso = Join-Path $fake 'bin'
  [void](New-Item -ItemType Directory -Path $binFalso)
  Set-Content -Path (Join-Path $binFalso 'npm.cmd') -Value "@echo off`r`necho SENTINELA-DO-START" -Encoding ascii
  $env:PATH = $binFalso + ';' + $env:PATH

  # (i) without STATFEED_DATA_DIR: the default case, identical to always - <root>\data\server.log
  Remove-Item Env:STATFEED_DATA_DIR -ErrorAction SilentlyContinue
  & cmd.exe '/c' $alvoCmd | Out-Null
  $padrao = Join-Path $fake 'data\server.log'
  Assert (Test-Path $padrao) "sem STATFEED_DATA_DIR o log continua em <raiz>\data\server.log"
  Assert ((Get-Content $padrao -Raw) -like '*SENTINELA-DO-START*') "o log padrao recebeu a saida do servidor"

  # (ii) with STATFEED_DATA_DIR: producer and readers now look at the SAME file
  $alt = Join-Path $fake 'dados-de-qa'
  [void](New-Item -ItemType Directory -Path $alt)
  $env:STATFEED_DATA_DIR = $alt
  & cmd.exe '/c' $alvoCmd | Out-Null
  Assert (Test-Path (Join-Path $alt 'server.log')) "com STATFEED_DATA_DIR o log acompanha a pasta de dados"
  Assert ((Get-Content (Join-Path $alt 'server.log') -Raw) -like '*SENTINELA-DO-START*') "o log isolado recebeu a saida do servidor"

  # (iii) ZERO STATE: a data folder that does NOT exist yet. The ">" fails if the directory does not exist,
  #       and when it fails npm start does not even run - the server never starts because of the log. Before,
  #       the folder was created by the server, only after it was already up; with the folder coming from env
  #       nobody created it. NOT pre-creating the folder here is the point of the test.
  $zero = Join-Path $fake 'pasta-que-nao-existe'
  Assert (-not (Test-Path $zero)) "cenario montado: a pasta de dados nao existe antes do start"
  $env:STATFEED_DATA_DIR = $zero
  & cmd.exe '/c' $alvoCmd | Out-Null
  Assert (Test-Path (Join-Path $zero 'server.log')) "pasta de dados inexistente e criada, e o log vai pra la"
  Assert ((Get-Content (Join-Path $zero 'server.log') -Raw) -like '*SENTINELA-DO-START*') "o npm start REALMENTE rodou (nao morreu no redirecionamento)"
} finally {
  $env:PATH = $pathVelho
  if ($null -eq $dataDirVelho) { Remove-Item Env:STATFEED_DATA_DIR -ErrorAction SilentlyContinue }
  else { $env:STATFEED_DATA_DIR = $dataDirVelho }
  Remove-Item $fake -Recurse -Force -ErrorAction SilentlyContinue
}

# 1g. installer languages. No ISCC on the test machine, so this is the static half: the
#     structure that decides what language a player sees. Here because this is the only test in
#     scripts/ the Windows test run executes (see 1e).
$iss = Join-Path (Split-Path -Parent $PSScriptRoot) 'installer\statfeed.iss'
$issText = [System.IO.File]::ReadAllText($iss, [System.Text.Encoding]::UTF8)
$langBlock = [regex]::Match($issText, '(?ms)^\[Languages\]\s*$(.*?)^\[').Groups[1].Value
$firstLang = [regex]::Match($langBlock, '(?m)^Name:.*$').Value
Assert ($firstLang -match '^Name:\s*"english";\s*MessagesFile:\s*"compiler:Default\.isl"') "installer: [Languages] starts with English ('$firstLang')"
Assert ($issText -match '(?m)^ShowLanguageDialog=auto\s*$') "installer: ShowLanguageDialog=auto (Windows language picks, dialog only without a match)"
# product language -> the .isl Inno Setup ships for it. A new product language without a line here fails:
# someone has to decide whether Inno ships it.
$issFor = @{ 'pt-BR' = 'BrazilianPortuguese'; es = 'Spanish'; fr = 'French'; de = 'German'; it = 'Italian'
             ru = 'Russian'; ja = 'Japanese'; he = 'Hebrew'; ar = 'Arabic'; zh = 'ChineseSimplified' }
$issLangs = @(Get-ChildItem -Directory (Join-Path (Split-Path -Parent $PSScriptRoot) 'web\src\i18n') | ForEach-Object Name | Where-Object { $_ -ne 'en' } | Sort-Object)
Assert ((@($issFor.Keys | Sort-Object) -join ',') -eq ($issLangs -join ',')) "installer: every product language has an Inno Setup mapping ($($issLangs -join ','))"
$missing = @($issLangs | Where-Object { $issFor.ContainsKey($_) -and -not $langBlock.Contains("MessagesFile: `"compiler:Languages\$($issFor[$_]).isl`"") })
Assert ($missing.Count -eq 0) "installer: [Languages] lists every product language ($($missing -join ','))"
Assert (@([regex]::Matches($langBlock, '(?m)^#if\b')).Count -eq @([regex]::Matches($langBlock, '(?m)^#endif\b')).Count) "installer: #if/#endif balanced in [Languages]"
# player-facing text in the script must come from a message, never a literal in one language
$literal = @([regex]::Matches($issText, '(?m)^[^;].*?\b(Comment|Description):\s*"(?!\{cm:)[^"]*"') | ForEach-Object Value)
Assert ($literal.Count -eq 0) "installer: Comment/Description come from {cm:...} ($($literal -join ' | '))"

# free port for the fake server
$probe = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
$probe.Start(); $port = $probe.LocalEndpoint.Port; $probe.Stop()

# fake server: responds 200 on any route and ignores rude clients (does not die).
# In a separate process, and not Start-Job, so Stop-Process frees the port right away.
$mockPath = Join-Path ([System.IO.Path]::GetTempPath()) ("statfeed-mock-" + [guid]::NewGuid().ToString('N') + ".ps1")
@'
param([int]$Port)
$l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
$l.Start()
while ($true) {
  $client = $l.AcceptTcpClient()
  try {
    $stream = $client.GetStream()
    Start-Sleep -Milliseconds 30
    if ($stream.DataAvailable) { $b = New-Object byte[] 4096; [void]$stream.Read($b, 0, $b.Length) }
    $body = '{"type":"status","phase":"waiting"}'
    $resp = "HTTP/1.1 200 OK`r`nContent-Type: application/json`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n$body"
    $bytes = [Text.Encoding]::ASCII.GetBytes($resp)
    $stream.Write($bytes, 0, $bytes.Length)
    $stream.Flush()
  } catch { }
  $client.Close()
}
'@ | Set-Content -Path $mockPath -Encoding utf8

$mock = $null
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("statfeed-tray-test-" + [guid]::NewGuid().ToString('N'))
# 44e: -ArgumentList joins the array with a SPACE and quotes nothing, so a %TEMP% with a space in
# the path (<profile with a space>, which exists on user machines) splits -File in the middle: the
# mock does not even start, -CheckHealth sees a dead port and two tests fail for a reason that has nothing
# to do with what they measure. Quoting is the same form the node imposter below already used.
$mockArg = '"' + $mockPath + '"'
try {
  $mock = Start-Process powershell.exe -PassThru -WindowStyle Hidden `
    -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $mockArg, '-Port', $port)

  # 2. green health - the attempts are the wait for the mock to start
  $r = $null
  foreach ($i in 1..20) {
    $r = Invoke-Tray @('-CheckHealth', '-Port', $port)
    if ($r.Code -eq 0) { break }
    Start-Sleep -Milliseconds 250
  }
  Assert ($r.Code -eq 0 -and $r.Output -eq 'ok') "-CheckHealth com servidor no ar => 'ok'/0 (veio '$($r.Output)'/$($r.Code))"

  # 3. red health - same port, nobody listening
  Stop-Process -Id $mock.Id -Force -ErrorAction SilentlyContinue
  $mock = $null
  foreach ($i in 1..20) {
    $still = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue).Count
    if ($still -eq 0) { break }
    Start-Sleep -Milliseconds 250
  }
  $r = Invoke-Tray @('-CheckHealth', '-Port', $port)
  Assert ($r.Code -eq 1 -and $r.Output -eq 'down') "-CheckHealth sem servidor => 'down'/1 (veio '$($r.Output)'/$($r.Code))"

  # 4. restart safety lock: a port owner that is not ours must NOT be killed.
  #    The mock runs as powershell.exe (outside the node/cmd/npm/conhost/wscript list) and the
  #    nonexistent -TaskName guarantees the machine's real task is not touched.
  $guard = Start-Process powershell.exe -PassThru -WindowStyle Hidden `
    -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $mockArg, '-Port', $port)
  foreach ($i in 1..20) {
    if (@(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue).Count -gt 0) { break }
    Start-Sleep -Milliseconds 250
  }
  # parentheses required: inside @(...) the comma takes precedence over +, so
  # 'text ' + $guid becomes TWO elements (the guid was left over as a loose positional argument).
  # ja-JP on purpose: console modes print English ASCII whatever the UI language - their
  # stdout goes through a pipe, where 5.1 would mangle anything outside the OEM code page
  $r = Invoke-Tray @('-Restart', '-Port', $port, '-TaskName', ('Statfeed Inexistente ' + [guid]::NewGuid()), '-UICulture', 'ja-JP')
  Assert ($r.Output -like '*left it alone*') "-Restart recusa matar dono estranho da porta ('$($r.Output)')"
  Assert ($r.Output -notmatch '[^\x00-\x7F]') "-Restart with the UI in Japanese still prints ASCII English"
  Assert (-not (Get-Process -Id $guard.Id -ErrorAction SilentlyContinue).HasExited) "processo estranho continua vivo depois do -Restart"
  Stop-Process -Id $guard.Id -Force -ErrorAction SilentlyContinue

  # 4b. name on the list (node) but a foreign identity: a node from ANOTHER project on the port does NOT die.
  #     It was the hole that process name alone left open: the guard requires the install
  #     path ($Root) in the CommandLine, and this node runs a .js from TEMP (no $Root in the cmdline).
  $nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
  if ($null -ne $nodeExe) {
    foreach ($i in 1..20) {
      if (@(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue).Count -eq 0) { break }
      Start-Sleep -Milliseconds 250
    }
    $imposterJs = Join-Path ([System.IO.Path]::GetTempPath()) ("statfeed-imposter-" + [guid]::NewGuid().ToString('N') + ".js")
    "require('http').createServer((q,s)=>s.end('x')).listen($port,'127.0.0.1');setInterval(()=>{},1000)" | Set-Content -Path $imposterJs -Encoding ascii
    $imposter = Start-Process $nodeExe -PassThru -WindowStyle Hidden -ArgumentList @('"' + $imposterJs + '"')
    foreach ($i in 1..20) {
      if (@(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue).Count -gt 0) { break }
      Start-Sleep -Milliseconds 250
    }
    $r = Invoke-Tray @('-Restart', '-Port', $port, '-TaskName', ('Statfeed Inexistente ' + [guid]::NewGuid()))
    Assert ($r.Output -like '*left it alone*') "-Restart recusa matar node de outro projeto ('$($r.Output)')"
    Assert (-not (Get-Process -Id $imposter.Id -ErrorAction SilentlyContinue).HasExited) "node de outro projeto continua vivo depois do -Restart"
    Stop-Process -Id $imposter.Id -Force -ErrorAction SilentlyContinue
    Remove-Item $imposterJs -Force -ErrorAction SilentlyContinue
  } else {
    Write-Host "SKIP  node fora do PATH - caso 4b (node imposter) pulado"
  }

  # 5. -Install creates the shortcut pointing to the sibling VBS (in a temp folder, not the real Startup).
  #    Nonexistent -LegacyTaskName in EVERY -Install call from here on: -Install now
  #    REMOVES the old task (the rename), and the machine of whoever runs the suite may have the real one.
  $semLegado = 'RL Stats Inexistente ' + [guid]::NewGuid()
  [void](New-Item -ItemType Directory -Path $tmp)
  $r = Invoke-Tray @('-Install', '-StartupDir', $tmp, '-LegacyTaskName', $semLegado, '-SkipLegacyKill', '-UICulture', 'xx-XX')
  $lnk = Join-Path $tmp 'Statfeed Tray.lnk'
  Assert ((Test-Path $lnk) -and $r.Code -eq 0) "-Install cria 'Statfeed Tray.lnk'"
  if (Test-Path $lnk) {
    $sc = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
    Assert ($sc.TargetPath -like '*wscript.exe') "atalho aponta pro wscript.exe ($($sc.TargetPath))"
    Assert ($sc.Arguments -like '*statfeed-tray.vbs*') "atalho passa o statfeed-tray.vbs"
    Assert (Test-Path ($sc.Arguments.Trim('"'))) "o .vbs referenciado existe no disco"
    Assert ($sc.Description -ceq 'Statfeed supervisor in the tray') "shortcut description with no table => English ('$($sc.Description)')"
    # the one localized piece of -Install: Explorer shows it. Round trip through the saved .lnk (WScript.Shell), in 5.1.
    # WScript.Shell stores it in the ANSI code page: Japanese survives on a cp932 machine and falls
    # back to English elsewhere - never '?'.
    [void](Invoke-Tray @('-Install', '-StartupDir', $tmp, '-LegacyTaskName', $semLegado, '-SkipLegacyKill', '-UICulture', 'ja-JP'))
    $scPt = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
    $ansi = [System.Text.Encoding]::Default
    $jaDesc = if ($null -ne $raw) { $raw.ja.shortcutDescription } else { '' }
    $wantDesc = if ($ansi.GetString($ansi.GetBytes($jaDesc)) -ceq $jaDesc) { $jaDesc } else { 'Statfeed supervisor in the tray' }
    Assert (($jaDesc -ne '') -and ($scPt.Description -ceq $wantDesc) -and (-not $scPt.Description.Contains('?'))) "shortcut description for ja-JP: Japanese if the ANSI code page holds it, else English - never '?'  ('$($scPt.Description)')"
  }

  # 5b. -Install COUNTS what else starts at logon and hands over the command - without removing anything (I3).
  #     Nonexistent TaskName on purpose: the result must not depend on whether the machine of
  #     whoever runs the test has the "Statfeed" scheduled task installed (the dev machine does).
  $semTarefa = 'Statfeed Inexistente ' + [guid]::NewGuid()
  $r = Invoke-Tray @('-Install', '-StartupDir', $tmp, '-TaskName', $semTarefa, '-LegacyTaskName', $semLegado, '-SkipLegacyKill')
  Assert (-not $r.Output.Contains('WARNING')) "-Install em pasta so com o tray nao inventa rival"

  $legado = Join-Path $tmp 'rlstats.cmd'
  Set-Content -Path $legado -Value '@echo off' -Encoding Ascii
  $r = Invoke-Tray @('-Install', '-StartupDir', $tmp, '-TaskName', $semTarefa, '-LegacyTaskName', $semLegado, '-SkipLegacyKill')
  Assert ($r.Output.Contains('WARNING')) "-Install avisa quando outra coisa tambem sobe no logon"
  Assert ($r.Output.Contains("del `"$legado`"")) "-Install entrega o comando exato de remocao"
  # cleanup belongs to the machine owner: the script counts, they delete
  Assert (Test-Path $legado) "-Install NAO remove o rival por conta propria"

  # 5c. OLD-NAME TRANSITION: the autostart from the old-name era points to scripts/rlstats-*.vbs, which
  #     no longer exist. -Install REPLACES it - deletes the old shortcut and leaves only the new one.
  #     What each seam covers, because "nothing real is touched" was too vague and was WRONG until
  #     a review finding: -StartupDir sends both the creation AND the removal of the shortcut to a
  #     temp folder (never the Startup folder of whoever runs the tests); -LegacyTaskName points to a name
  #     with a guid, which does not exist, so Unregister-ScheduledTask is never even called;
  #     -SkipLegacyKill turns off the process scan, which without it would Stop-Process -Force
  #     powershell/pwsh/wscript on THIS machine - and -Install runs for real here, in the test run.
  #     What no seam covers - the legacy tray identity CRITERION - is tested in 1b',
  #     on synthetic command lines, with no process at all.
  $lnkVelho = Join-Path $tmp 'RL Stats Tray.lnk'
  $scVelho = (New-Object -ComObject WScript.Shell).CreateShortcut($lnkVelho)
  $scVelho.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
  $scVelho.Arguments  = '"' + (Join-Path $PSScriptRoot 'rlstats-tray.vbs') + '"'
  $scVelho.Save()
  Assert (Test-Path $lnkVelho) "cenario montado: 'RL Stats Tray.lnk' existe antes do -Install"
  $r = Invoke-Tray @('-Install', '-StartupDir', $tmp, '-TaskName', $semTarefa, '-LegacyTaskName', $semLegado, '-SkipLegacyKill')
  Assert (-not (Test-Path $lnkVelho)) "-Install remove o 'RL Stats Tray.lnk' da epoca do nome antigo"
  Assert (Test-Path $lnk) "-Install deixa o 'Statfeed Tray.lnk' no lugar dele"
  Assert ($r.Output.Contains('old shortcut removed')) "-Install DIZ o que removeu ('$($r.Output)')"
  Assert ($r.Code -eq 0) "-Install da transicao sai 0 (veio $($r.Code))"

  # 6. Stop-ScheduledTask fails (QUAL-015): fake "Running" task, Stop-ScheduledTask throws
  #    an exception. Get-NetTCPConnection also becomes a function (always "busy") and Get-Process always
  #    null, so Stop-PortOwner never finds an owner and the port never really frees up - it goes straight
  #    to the "still busy" diagnosis, which has to carry the Stop cause along.
  $shimStopFails = @'
function Get-ScheduledTask { param($TaskName,$ErrorAction) [pscustomobject]@{ State = 'Running' } }
function Stop-ScheduledTask { param($TaskName,$ErrorAction) throw 'ACCESS_DENIED_MOCK: nao foi possivel parar a tarefa' }
function Get-NetTCPConnection { param($LocalPort,$State,$ErrorAction) [pscustomobject]@{ LocalPort = $LocalPort; State = 'Listen'; OwningProcess = 999999 } }
function Get-Process { param($Id,$ErrorAction) $null }
'@
  $r = Invoke-TrayWithShims -ShimCode $shimStopFails -Port 39001 -TaskName ('Statfeed Mock ' + [guid]::NewGuid())
  Assert ($r.Output -like '*still in use*') "-Restart com Stop-ScheduledTask falhando ainda diagnostica porta ocupada ('$($r.Output)')"
  Assert ($r.Output -like '*ACCESS_DENIED_MOCK*') "-Restart preserva a causa do Stop-ScheduledTask no diagnostico ('$($r.Output)')"

  # 7. Start-ScheduledTask fails (QUAL-015): the task exists but is not "Running" (skips Stop), port
  #    free (fake Get-NetTCPConnection always empty), Start-ScheduledTask throws an exception.
  #    Confirms the fallback to the VBS still fires (Start-Process also becomes a function, without
  #    launching a real process) and that the final message carries the Start cause along.
  $shimStartFails = @'
function Get-ScheduledTask { param($TaskName,$ErrorAction) [pscustomobject]@{ State = 'Ready' } }
function Start-ScheduledTask { param($TaskName,$ErrorAction) throw 'TASK_DISABLED_MOCK: tarefa desabilitada' }
function Get-NetTCPConnection { param($LocalPort,$State,$ErrorAction) @() }
function Start-Process { param($FilePath,$ArgumentList) }
'@
  $r = Invoke-TrayWithShims -ShimCode $shimStartFails -Port 39001 -TaskName ('Statfeed Mock ' + [guid]::NewGuid())
  Assert ($r.Code -eq 0) "-Restart com Start-ScheduledTask falhando ainda sai com codigo 0 (veio $($r.Code))"
  Assert ($r.Output -like '*statfeed-hidden.vbs*') "-Restart com Start-ScheduledTask falhando aciona o fallback VBS ('$($r.Output)')"
  Assert ($r.Output -like '*TASK_DISABLED_MOCK*') "-Restart preserva a causa do Start-ScheduledTask no diagnostico ('$($r.Output)')"
} finally {
  if ($null -ne $mock) { Stop-Process -Id $mock.Id -Force -ErrorAction SilentlyContinue }
  Remove-Item $mockPath -Force -ErrorAction SilentlyContinue
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ""
if ($script:fails -eq 0) { Write-Host "TODOS OS TESTES PASSARAM"; exit 0 }
Write-Host "$($script:fails) TESTE(S) FALHARAM"
exit 1
