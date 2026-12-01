; installer/statfeed.iss — Windows installer (Inno Setup)
;
; Compile: ISCC.exe /DAppVersion=<x.y.z> installer\statfeed.iss  (after `npm run release`; <x.y.z> is the "version"
;          of package.json, the one release\Statfeed\README.txt names on its first line). There is no version written
;          here: an installer that says another version than the files it carries is refused at compile time.
;
; WARNING — this is NOT the closed-beta artifact. The maintainer's decision is to distribute
; the portable folder (ZIP) and no EXE of ours until there is code signing
; (a pending decision): with no EXE of ours there is no SmartScreen of ours to
; block. This script exists ready for the day signing arrives, and to
; measure right now what it produces.
;
; The official install is scripts/install.ps1 with the release ZIP: it installs into the SAME folder and does what
; this script does not (the SHA-256 and signature checks, the database backup, the match-in-progress check,
; install.json, the "Uninstall Statfeed" shortcut). Before this script ever ships, it has to catch up with that.
;
; Choices that are not style, they are signal reduction (fewer things antivirus and SmartScreen heuristics flag):
;   PrivilegesRequired=lowest + {localappdata}  -> never asks for UAC, never needs admin
;   [Icons] with {userstartup}                  -> ONE visible .lnk shortcut in the
;                                                  Startup folder, the way the single-autostart
;                                                  decision asks: no scheduled task, no .vbs,
;                                                  no cmd /c, no powershell, no npm
;   [UninstallRun]                              -> restores PacketSendRate and cleans up the
;                                                  legacy autostart; whoever cleans up its
;                                                  own mess looks less like malware
;   no [Registry] Run                           -> the Run key is the most-flagged
;                                                  persistence artifact there is

#define AppName "Statfeed"
#ifndef AppVersion
  #error Pass the version: ISCC.exe /DAppVersion=<x.y.z> installer\statfeed.iss (the "version" of package.json)
#endif
#define AppExe "node.exe"
#define ServerJs "server\dist\index.js"

[Setup]
AppId={{7A1E4B62-3C58-4E9D-9E1F-5B2D0C4A8F31}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=Luma Kama
DefaultDirName={localappdata}\Programs\{#AppName}
DefaultGroupName={#AppName}
; per-user install: no UAC, no admin, no elevation
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
; a single screen (no "choose the components")
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
OutputDir=..\release
OutputBaseFilename={#AppName}-{#AppVersion}-Setup
; LZMA2 compresses better than the ZIP's Deflate (measured: the portable ZIP is 34.1 MB)
Compression=lzma2/max
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern
UninstallDisplayName={#AppName}
; the language of the Windows UI picks the wizard's language; the "Select Language" dialog only
; shows up when nothing below matches it, preselected to English (the first entry)
ShowLanguageDialog=auto

[Languages]
; English FIRST: it is the fallback. The rest are the product's languages (web/src/i18n) that
; Inno Setup ships in compiler:Languages — no text of ours to translate here: the [Icons] comments
; and the [Run] checkbox use the standard messages every official .isl already carries
; (LaunchProgram, AutoStartProgram), translated by the Inno Setup maintainers.
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "french"; MessagesFile: "compiler:Languages\French.isl"
Name: "german"; MessagesFile: "compiler:Languages\German.isl"
Name: "italian"; MessagesFile: "compiler:Languages\Italian.isl"
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"
Name: "japanese"; MessagesFile: "compiler:Languages\Japanese.isl"
Name: "hebrew"; MessagesFile: "compiler:Languages\Hebrew.isl"
; official only since Inno Setup 6.5 (Arabic) and 7.1 (Chinese Simplified): taken when this
; compiler ships them; with an older one those players get the dialog preselected to English
#if FileExists(AddBackslash(CompilerPath) + "Languages\Arabic.isl")
Name: "arabic"; MessagesFile: "compiler:Languages\Arabic.isl"
#endif
#if FileExists(AddBackslash(CompilerPath) + "Languages\ChineseSimplified.isl")
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
#endif

[Files]
; the whole portable folder, exactly as `npm run release` produced it — the installer
; is just a 1-click wrapper on top of a directory that already works on its own
Source: "..\release\Statfeed\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[InstallDelete]
; ONE autostart, decided at install time and not only at uninstall (single-autostart decision,
; taken after a power-outage recovery): two mechanisms starting Statfeed at logon
; are two collectors on the same game, and powering back on after an outage fires
; all of them within the same millisecond window. Installing is the moment the user
; asked for it — this is where the old autostart goes, before the new one comes in right below.
;
; Only `rlstats.cmd`, which is OURS and which we wrote (the previous phase's
; `installStartupShortcut`). The "RL Stats" scheduled task is NOT removed from here: deleting it would require
; `schtasks` in the installer, and a LOLBin inside the installer is exactly what to
; avoid in a product that is already going to fight SmartScreen reputation. On a
; player's machine it does not exist — whoever has it is whoever ran the repo, and for that case the server
; warns at boot and `npm run setup -- --startup` hands over the command.
Type: files; Name: "{userstartup}\rlstats.cmd"

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExe}"; Parameters: """{app}\{#ServerJs}"""; WorkingDir: "{app}"; Comment: "{cm:LaunchProgram,{#AppName}}"
; the autostart delivered: ONE shortcut, visible in Task Manager's "Startup apps"
; and removable by the user with no tool at all
Name: "{userstartup}\{#AppName}"; Filename: "{app}\{#AppExe}"; Parameters: """{app}\{#ServerJs}"""; WorkingDir: "{app}"; Comment: "{cm:AutoStartProgram,{#AppName}}"; Flags: runminimized

[Run]
; opens the portal at the end of the install. The address comes from the config.json the
; server writes with the EFFECTIVE port — the default stays here because the server has
; not started yet at this point.
Filename: "{app}\{#AppExe}"; Parameters: """{app}\{#ServerJs}"""; WorkingDir: "{app}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent runminimized

[UninstallRun]
; restores the original PacketSendRate and removes the legacy autostart. `runhidden` because
; nobody needs to see a console flashing on uninstall.
Filename: "{app}\{#AppExe}"; Parameters: """{app}\server\dist\uninstall.js"""; WorkingDir: "{app}"; RunOnceId: "statfeed-cleanup"; Flags: runhidden

[UninstallDelete]
; the database and logs stay: they belong to the user, not to us (§ rule 1 of uninstall.ts).
; only what the app itself generated as a runtime cache goes away.
Type: filesandordirs; Name: "{app}\server\dist"
