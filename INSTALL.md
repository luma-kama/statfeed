# Installing Statfeed

This guide is written for people **and** for AI agents. Every step says what it changes on the
computer and how to check that it worked.

**Agents:** run each check, **stop at the first one that fails and tell the user what failed**, unless
the step says that result is expected. Don't improvise fixes outside the Statfeed folders, and ask the
user before anything marked *(ask first)*.

**What Statfeed touches, in full:**

- its install folder, `%LOCALAPPDATA%\Programs\Statfeed` on Windows (the app, plus the data folder below);
- its data folder: `data\` inside the install folder on Windows, `data/` inside the checkout on Linux
  (`STATFEED_DATA_DIR` moves it). It holds your matches (the database), the raw recordings and the other
  files Statfeed keeps for itself, among them `audit.log` (one line for each request that changes
  something or that Statfeed refuses: time, method, route pattern, status code and the address the
  request came from, never names or contents) and a small `statfeed-<pid>.lock` file that keeps a second
  copy from starting (a Statfeed that is killed leaves it behind, and the next start clears it). On
  Linux Statfeed creates this folder with mode 700 (your account only) and, if it already exists, is
  yours and is open to other accounts, sets it to 700 when it starts. It does not do this to your home
  folder (or a folder that holds it) or to a folder that is not yours, and on a filesystem without
  permissions it cannot: it says so in its log;
- its settings: `config.json` and the `skins` folder, both in `%LOCALAPPDATA%\statfeed` on Windows; on
  Linux, `config.json` is in `~/.config/statfeed` and the skins are in `~/.local/share/statfeed/skins`
  (`XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `STATFEED_CONFIG_DIR` and `STATFEED_SKINS_DIR` move them);
- one setting in the game's `DefaultStatsAPI.ini` (`PacketSendRate`): Statfeed turns the Stats API on
  when it starts, saves the original value and puts it back on uninstall;
- a Start Menu shortcut and, only if the user agrees, a shortcut that starts Statfeed with Windows.

By default, Statfeed opens no network connection of its own (the optional update check is off unless
the user configures it). Installing means two downloads from GitHub: the install script, and then the
ZIP it points to. For each of them GitHub sees your IP address and the User-Agent of the program that
downloads (PowerShell, or your browser if you download by hand), as it does for any download.

---

## Windows 10/11 (64-bit)

You need a normal PowerShell window (the installer refuses to run as administrator) and PowerShell 5.1
or newer, which every supported Windows has.

1. **Close Rocket League.** The game reads the Stats API setting only when it starts.
2. **Ask the user** whether Statfeed should also start with Windows. The installer does not ask: it
   starts with Windows only if you pass `-Autostart`. *(ask first)*
3. **Install**:

   ```powershell
   irm https://github.com/luma-kama/statfeed/releases/latest/download/install.ps1 | iex
   ```

   With the Startup shortcut (the `irm | iex` form cannot take a parameter, so use this one):

   ```powershell
   & ([scriptblock]::Create((irm https://github.com/luma-kama/statfeed/releases/latest/download/install.ps1))) -Autostart
   ```

   Changes: the app in `%LOCALAPPDATA%\Programs\Statfeed`, a Start Menu shortcut "Statfeed", the
   "Uninstall Statfeed" shortcut next to it, and the Startup shortcut only with `-Autostart`. It then starts Statfeed.
   The installer checks the SHA-256 of what it downloaded and that `node.exe` carries a valid
   signature from the OpenJS Foundation; if either check fails, it refuses to install.

   **Check:** the last line printed is a JSON summary:

   ```json
   {"ok":true,"version":"0.2.0","url":"http://localhost:8123/","installDir":"<LocalAppData>\\Programs\\Statfeed","autostart":false}
   ```

   `ok` must be `true`. On failure it is `false` and an `error` field says why: stop and report that
   text to the user. In the real line, `installDir` is the full path, which contains the Windows
   account name: replace it before pasting the line anywhere public.

4. **Health check:**

   ```powershell
   & "$env:LOCALAPPDATA\Programs\Statfeed\Statfeed.cmd" doctor --json --share
   ```

   `Statfeed.cmd` with no argument starts Statfeed; with `doctor` it runs the health check instead.
   With `--json` it prints one line: `{"ok":…,"version":"…","checks":[{"id":"…","ok":…,"detail":"…","fix":"…"}]}`.
   Without any flag it prints a report for people (add `--share` to that one too). Every failing check
   carries a `fix`, the next step; the first failing check in the list is the root cause. The exit code
   (PowerShell: `$LASTEXITCODE`) is 0 when every check is ok, 1 when at least one failed, 2 when the
   command was used wrongly. There are 13 checks today. The ids are kept stable by convention and new
   checks are added at the end of the list, but that is a convention of the code, not a guarantee.

   Some checks are **expected to be red until the game has run once**, and that is not a problem:
   - `game-stats-api` and `last-raw` stay red until Rocket League is started and connects (the
     first recording appears then);
   - `statfeed-running` and `ini-packet-rate` are red only if Statfeed has not started yet or has
     not yet written the setting: run the check again a minute later.

   Everything else describes the installation and should be `ok`. `--share` replaces your home
   folder, user name and computer name in the output; use it **every time** you will paste the
   output somewhere (an issue, a chat). Without it, the paths are the real ones.

5. **Start Rocket League** and play any online match. Open <http://localhost:8123/hud>: it switches
   to the live scoreboard on its own at kickoff. Run the health check again: `game-stats-api` and
   `last-raw` are now `ok`.

If port 8123 is held by some other program, Statfeed moves to the next free port; the address it chose
is the `url` in the installer's JSON and the `statfeed-running` line of the doctor. If it is held by
another Statfeed, the new copy prints `Statfeed is already open at ...` and exits without starting: use
the copy that is open.

### OBS overlay (optional)

Add a **Browser Source** with URL `http://localhost:8123/overlay`, width 1920, height 1080. It is
transparent; nothing else to configure. Layouts: append `?layout=facecam-left`, `facecam-right` or
`vertical`.

### Update

Run the install line again: it installs the latest release over the old one. It leaves `data\` alone,
and refuses to update while a match is being recorded (`a match is in progress: run this again when it
ends`); wait for the end of the match, or add `-Force` only if the user agrees. Before replacing
anything it copies the database to `data\backup-before-<new version>\` (only the latest backup is kept).
**That backup holds the same player names as the database itself**, so treat it as private data, and
don't send it to anyone.

### Uninstall

*(ask first)* The user must say they want Statfeed removed. **None of the ways below asks for a
confirmation: they start uninstalling at once**, and they stop Statfeed first, so don't do it in the
middle of a match. Pick one (the first two need no network):

- **Start Menu → Uninstall Statfeed.** It opens a Windows PowerShell window, runs the uninstaller that
  the install keeps in its folder, **keeps your data** (`data\`) and leaves the window open, with the
  result as its last line. It has no `-RemoveData`; to delete the data too, use the next form.
- The same thing from a terminal, where you can add flags:

  ```powershell
  & ([scriptblock]::Create((Get-Content -Raw -LiteralPath (Join-Path $env:LOCALAPPDATA 'Programs\Statfeed\uninstall.ps1'))))
  ```

- From the release (needs the network):

  ```powershell
  irm https://github.com/luma-kama/statfeed/releases/latest/download/uninstall.ps1 | iex
  ```

Don't run `uninstall.ps1` by its path (`& "...\uninstall.ps1"`): the default Windows execution policy
blocks script files, while the forms above are commands and are not affected.

It stops Statfeed, puts the game's original `PacketSendRate` back, and removes the shortcuts (this
"Uninstall Statfeed" one included) and the app files. **Your match history stays** in
`%LOCALAPPDATA%\Programs\Statfeed\data`, and so do your settings and skins in
`%LOCALAPPDATA%\statfeed`. To remove the data too (matches, recordings, logs and the update backup),
add `-RemoveData` to the terminal form (the `irm | iex` form cannot take a parameter; to pass one with
a download, wrap it as `& ([scriptblock]::Create((irm <url>))) -RemoveData`). Add `-WhatIf` first to
see what it would do without changing anything:

```powershell
& ([scriptblock]::Create((Get-Content -Raw -LiteralPath (Join-Path $env:LOCALAPPDATA 'Programs\Statfeed\uninstall.ps1')))) -RemoveData -WhatIf
```

The last line it prints is JSON too: `{"ok":true,"installDir":"…","removed":true,"dataKept":true}`.

### Downloading the ZIP by hand

Every release also has the portable folder, `Statfeed-<version>-win-x64.zip`, with `SHA256SUMS` next to
it.

1. **Check the hash**: `certutil -hashfile <file> SHA256` prints the SHA-256 on its second line; it
   must equal the line for that file in `SHA256SUMS` (a text file, open it in Notepad). `certutil` is
   a program that comes with Windows. The PowerShell commands for hashing and unpacking are left out
   on purpose: the default execution policy of a client Windows can refuse to load their modules.
2. **Unpack it** anywhere you own: right-click the ZIP → **Extract All**, or in a terminal
   `tar -xf Statfeed-<version>-win-x64.zip -C <an existing folder>`.
3. Run `Statfeed.cmd` from the unpacked folder (and `Statfeed.cmd doctor` for the health check).

Release files carry a build attestation: `gh attestation verify <file> -R luma-kama/statfeed`.

Statfeed's own files are not code-signed. A ZIP downloaded **in a browser** is marked as coming from
the internet, so Windows SmartScreen may say "Windows protected your PC" when you run it: choose **More
info → Run anyway** only if the file came from this repository's Releases page and its hash matches.
The one-line installer doesn't show that warning only because PowerShell does not mark what it
downloads, which says nothing about whether the files can be trusted. What the installer does is check
the SHA-256 of the ZIP and the signature of the `node.exe` inside it.

---

## Linux (from source)

**Already have a Statfeed on this machine, no game, or just trying it out?** Read the note at the end of
step 2 before you go on: steps 4 and 5 would write your real settings.

Statfeed runs on Linux **as-is**, from the source code, with Rocket League under Proton (Steam) or Heroic.
There is no Linux package and no automatic game discovery: you point Statfeed at the game folder once.

1. **Requirements:** `git`, Node.js 24 exactly (`engines` in `package.json` is `>=24 <25`, and the doctor's
   `node-version` check is red on any other major), and a C/C++ toolchain only if no prebuilt SQLite
   binary exists for your platform. Get Node 24 from your distribution or with a version manager such as
   nvm, fnm or mise; the repository's `.node-version` file says `24`.
2. **Get the code:**

   ```bash
   git clone --depth 1 https://github.com/luma-kama/statfeed.git ~/statfeed && cd ~/statfeed && npm ci && npm run build
   ```

   `npm run build` builds the web interface, which the repository doesn't ship; without it the server
   starts but serves no page. **Check:** `node -v` prints `v24.x`, both npm commands exit 0, and
   `web/dist/index.html` exists. (`npm ci` prints a `deprecated prebuild-install` warning and the build
   "Some chunks are larger than 500 kB": both are expected.)

   **No game, or a Statfeed already on this machine, or just trying it out?** Do steps 1 and 2, skip 3 to 5,
   start the throwaway copy from the README ("No Rocket League at hand?" in [`README.md`](README.md)), and
   run step 6 with that copy's variables. Steps 4 and 5 would write your real `config.json`, change the
   game's `DefaultStatsAPI.ini` and start Statfeed on port 8123.
3. **Find the game folder**: the one that contains `TAGame/Config/DefaultStatsAPI.ini`. On Linux
   Statfeed looks only at the `rocketLeagueDir` setting of `config.json` (the Steam and Epic lookup that
   its messages mention is Windows-only: it knows nothing about where Steam, Proton or Heroic keep the
   game), so you tell it in the next step. Where the folder usually is, as a hint for you: with Steam
   (Proton), `~/.local/share/Steam/steamapps/common/rocketleague` (a Steam library on another drive has
   its own `steamapps/common/rocketleague`); with Heroic, under its games folder, `~/Games/Heroic` by
   default. A search of just those two places takes a moment:
   `find ~/.local/share/Steam/steamapps/common ~/Games/Heroic -name DefaultStatsAPI.ini 2>/dev/null`.
   If it prints nothing and the game is somewhere else under your home folder,
   `find ~ -name DefaultStatsAPI.ini 2>/dev/null` finds it (slowly); if it is on another drive, search
   that drive. Either way, the game folder is everything before `/TAGame/Config/DefaultStatsAPI.ini`.
4. **Tell Statfeed where it is**: set `rocketLeagueDir` to that folder in `~/.config/statfeed/config.json`
   (`$XDG_CONFIG_HOME/statfeed/config.json` if you set that variable, or `STATFEED_CONFIG_DIR/config.json`
   if you set that one; the doctor's `config-path` line shows the exact path; create the folder if
   needed):

   ```json
   { "rocketLeagueDir": "/path/to/the/game/folder" }
   ```

5. **Close Rocket League, turn on the Stats API and start:**

   ```bash
   npm run setup -- --enable
   npm start
   ```

   `setup` changes `PacketSendRate` in that `DefaultStatsAPI.ini` and keeps the original value in
   `config.json`. **Check:** `npm start` prints `[statfeed] portal at http://localhost:8123 …` and keeps
   running (leave it in its own terminal or run it under your service manager).
   `setup`, `npm start` and the doctor (step 6) all read the `STATFEED_*` variables of your shell: on a
   plain install none should be set, so run `env | grep STATFEED_` first. If it prints variables you did
   not set on purpose, `unset` them (for example `unset STATFEED_CONFIG_DIR`) or use the throwaway copy
   from the note at the end of step 2, which sets its own; if you set some on purpose, give the same
   ones to all three.
6. **Health check**, from another terminal in the same folder:

   ```bash
   npm run -s doctor -- --json --share
   ```

   Same output, exit codes and expected-red checks as on Windows (above). Run it with exactly the
   variables you gave `npm start`, `RL_PORT` included (the doctor looks for the game on that port):
   without them it describes the default copy of Statfeed. Your data lives in `STATFEED_DATA_DIR` if you
   set it, and otherwise in `data/` inside the checkout (the doctor's `data-dir` line shows which).

   With the throwaway copy and no game, the doctor exits 1: `game-install` and the five `ini-*` checks are
   red (and `game-stats-api` and `last-raw` too, until the fake game has started and connected). That is
   the expected result of this step: go on. While the fake game is connected, the `game-stats-api` check
   connects to it too, and the simulator prints `[sim] REFUSED 2nd client`: harmless, the replay goes on.
7. **Play a match** and open <http://localhost:8123/hud>.

To remove it: stop `npm start`; put the game's `PacketSendRate` back to its original value (it is saved
as `originalPacketSendRate` in `config.json`); then delete the checkout (it holds `data/`),
`~/.config/statfeed` and `~/.local/share/statfeed` (the skins). If you set `XDG_CONFIG_HOME` or
`XDG_DATA_HOME`, or `STATFEED_CONFIG_DIR`, `STATFEED_SKINS_DIR` or `STATFEED_DATA_DIR`, delete those
folders instead.

---

## When something is off

| Symptom | Cause and fix |
|---|---|
| The HUD stays on "waiting" during a match | The game was already running when the setting changed: restart Rocket League. |
| The doctor says the Stats API is off after a game update | Updates can reset the ini. Statfeed re-applies it at start and every five minutes; restart the game once. |
| The page doesn't load at all | Statfeed isn't running. Windows: Start Menu → Statfeed. Linux: `npm start`. |
| Port 8123 is taken | If another program has it, Statfeed moves to the next free port: see the installer's `url` or the `portal at ...` line of `npm start`. If another Statfeed has it, the new copy prints `Statfeed is already open at ...` and exits: use the copy that is open. |
| The installer says `a match is in progress` | Wait for the match to end and run it again. |
| The installer says it must not run as administrator | Close the window and open a normal PowerShell. |

Still stuck? Open an [issue](https://github.com/luma-kama/statfeed/issues) with the output of the doctor's
`--json --share` report (there is no promise of a reply). **An issue is public**: paste only that
`--share` report, and leave out your Windows account name, the installer's JSON line and anything
else personal.

---

> Statfeed is a free, independent tool. It is not affiliated with, endorsed by, or sponsored by
> Psyonix LLC or Epic Games, Inc. Rocket League is a trademark of Psyonix LLC.
