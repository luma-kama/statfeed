<div align="center">

# STATFEED

**Live stats and a broadcast-grade HUD for Rocket League.**<br>
Every match you play, casual included, read straight from the game's official Stats API,<br>
scored in real time, and kept on your own PC.

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-ffd75e?style=flat-square&labelColor=0e1626)](LICENSE)
[![CI](https://github.com/luma-kama/statfeed/actions/workflows/ci.yml/badge.svg)](https://github.com/luma-kama/statfeed/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/luma-kama/statfeed?style=flat-square&labelColor=0e1626&color=34d399)](https://github.com/luma-kama/statfeed/releases/latest)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-1878e8?style=flat-square&labelColor=0e1626)
![Languages](https://img.shields.io/badge/languages-11-c084fc?style=flat-square&labelColor=0e1626)

<img src="site/hud-live.jpg" alt="Statfeed HUD during a simulated demo match: 2-2 with 2:26 on the clock, an EPIC SAVE card, per-player stat cards with live Statfeed Scores, own-team boost bars, the goal feed and the full event timeline along the bottom. The players are invented." width="100%">

<sub>A simulated demo match, played into Statfeed by a fake game (the kind `npm run sim` runs, with a richer generated match). The players are invented.</sub>

</div>

---

## Up and running in a minute

**Windows**: open PowerShell (a normal window, no administrator rights) and paste:

```powershell
irm https://github.com/luma-kama/statfeed/releases/latest/download/install.ps1 | iex
```

It downloads the latest release, checks its SHA-256, unpacks it into your user folder
(`%LOCALAPPDATA%\Programs\Statfeed`) and starts Statfeed. When Statfeed starts it turns on the
game's Stats API setting for you. Then launch Rocket League and play.

**Let your AI agent do it.** In Claude Code, Codex, Cursor, Gemini CLI, Copilot or any agent that
can run commands, say:

```text
Install Statfeed on this PC by following https://github.com/luma-kama/statfeed/blob/HEAD/INSTALL.md
```

[`INSTALL.md`](INSTALL.md) is written for humans *and* agents: exact commands, what each step
changes, and how to verify it worked before moving on.

**From source** (Windows or Linux; Node 24 exactly, see "Requirements" below):

```bash
git clone https://github.com/luma-kama/statfeed.git && cd statfeed
npm ci
npm run build               # builds the web interface (the repository doesn't ship it)
# Linux: do INSTALL.md steps 3-4 (rocketLeagueDir) first, or setup exits 1
npm run setup -- --enable   # finds Rocket League and turns on the Stats API
npm start                   # http://localhost:8123
```

On Linux, Statfeed does not look for the game: you point it at the game folder once (steps 3 and 4 of
[`INSTALL.md`](INSTALL.md)), and until you do, `setup` exits 1 with "Rocket League not found".

**No Rocket League at hand?** A fake game plays a generated match into a throwaway copy of Statfeed.
The copy has its own database, settings and skins folders and its own ports, so it runs next to a
Statfeed you already have open and leaves your data and settings alone. Do `npm ci` and `npm run build`
first, as in "From source" above (without the web build the server answers, but there is no page to
open). Then, from the repository root, give each terminal you use for this copy the same `DEMO` and
`export` lines (the doctor in [`INSTALL.md`](INSTALL.md) needs those variables too):

```bash
# in each terminal: the throwaway folder (it must not exist yet; the last step deletes it) and the ports
DEMO="$HOME/statfeed-demo"
export STATFEED_DATA_DIR="$DEMO/data" STATFEED_CONFIG_DIR="$DEMO/config" \
  STATFEED_SKINS_DIR="$DEMO/skins" STATFEED_SKIP_INI=1 STATFEED_PORT=8200 RL_PORT=28200 SIM_PORT=28200
# terminal 1: Statfeed
npm start
# terminal 2: the fake game, after the first terminal prints its address
# (the fixture path is resolved from server/, so it is right even from the root)
npm run sim -- fixtures/sample-live.ndjson
# when you are done, press Ctrl+C in both terminals (npm then prints "npm error ... code 130": expected)
# then, once, so that the next run starts clean (this deletes the folder above and nothing else)
rm -r "$DEMO"
# and in each terminal
unset STATFEED_DATA_DIR STATFEED_CONFIG_DIR STATFEED_SKINS_DIR STATFEED_SKIP_INI STATFEED_PORT RL_PORT SIM_PORT DEMO
```

Then open <http://localhost:8200/hud> (or the address terminal 1 printed, if port 8200 was taken).

On Windows, give each terminal its own PowerShell window. In window 1, create three empty folders and
set `$env:STATFEED_DATA_DIR`, `$env:STATFEED_CONFIG_DIR` and `$env:STATFEED_SKINS_DIR` to their full
(absolute) paths, set `$env:STATFEED_SKIP_INI = "1"`, `$env:STATFEED_PORT = "8200"` and
`$env:RL_PORT = "28200"`, then run `npm start`. In window 2, set `$env:SIM_PORT = "28200"` and run the
`npm run sim` line. Close both windows afterwards, so that none of these variables reaches a real run
of Statfeed.

The replay takes a little over four minutes (322 messages, 0.8 seconds apart). When terminal 2 prints
`[sim] fixture finished`, press Ctrl+C there; Statfeed in terminal 1 keeps running. Ctrl+C ends
`npm run sim` and `npm start` with exit code 130, so npm prints a few `npm error` lines ending in
`code 130`: that is expected, not a failure.

The fixture's players are nobody's profile, so the HUD asks which player you are, in your browser's
language ("Which player are you?" in English), and the portal lists nothing. Answer on the HUD while the
match is on screen (pick Zephyra), or, once the replay has ended, run this (on Windows, answer on the
HUD). Use the port terminal 1 printed if it isn't 8200, and never the port of your real Statfeed: this
call changes who `me` is on the copy that receives it.

```bash
curl -sS -X POST http://localhost:8200/api/me -H 'Content-Type: application/json' \
  -H 'Origin: http://localhost:8200' -d '{"primaryId":"Steam|10000000000000000|0"}'
```

That id is Zephyra's. The answer ends with `"ok":true,"resultsFilled":1` (the one match that was waiting
for a result), and the match then appears in the portal as a 2-1 win with its Statfeed Score. (`curl`
sends no `Origin` unless you add one; if you do, it must name the same host and port as the URL.)

Driving this from a script or an agent, with no terminal to type into? "Seeing the UI without the game"
in [`AGENTS.md`](AGENTS.md) has the non-interactive form.

Once Statfeed is running, on the default port: **portal** at <http://localhost:8123>, **HUD** at
<http://localhost:8123/hud>, **OBS overlay** at <http://localhost:8123/overlay>.

---

## What you get

### Real-time match telemetry, straight from the game
Statfeed connects to Rocket League's **official Stats API**: a local socket the game opens on your
own PC once a setting is on. No mod, no injection, no replay to find and upload. Every goal, save,
shot, demo and ball touch arrives the moment it happens, and the scoreboard and clock refresh at
30 Hz (the game allows up to 120; 30 is what the HUD needs). Every byte is written to a raw log
before it is parsed, so your history can be rebuilt from it.

### Statfeed Score: a rating with context, computed live
A **0 to 10 rating for every player, every match**, updated while you play. Each event is weighted
by the scoreboard and the clock at the moment it happened: the same save is worth more at 2-2 with
twenty seconds left than at 5-0. It is **neutral to the final result** (no win bonus), frozen at
the final whistle, stamped with its model version, and every match exports a **JSON receipt** with
the exact events and parameters behind the number, so anyone can redo the math.

### A broadcast HUD for your second monitor
A TV-style transmission that runs itself: kickoff and goal sequences, a goal card with scorer,
assist, shot speed and the exact point the ball crossed the line, live player cards, the event
timeline, the end-of-match podium and your session record.

<table>
  <tr>
    <td width="50%"><img src="site/goal-map.jpg" alt="Goal card from a simulated demo match: a pitch map traces the shot from origin to goal and a small goal-mouth inset marks where it went in; the card reads the scorer's invented name, 117 km/h, 39.0 m and a go-ahead stamp."></td>
    <td width="50%"><img src="site/statfeed-final-score.jpg" alt="End-of-match HUD after a simulated 4-3 win: an MVP block, four players with Statfeed Scores 9.0, 8.2, 7.5 and 7.4, an MVP crown on the top score, a session summary and a touch heatmap split by team colour. The players are invented."></td>
  </tr>
  <tr>
    <td align="center"><sub>Goal breakdown</sub></td>
    <td align="center"><sub>End of match: score, podium and touch map</sub></td>
  </tr>
</table>

<sub>Every screenshot on this page comes from the same simulated demo match; the players are invented.</sub>

### An OBS overlay that is transparent from the first pixel
One Browser Source, one URL. Pick the widgets, pick a layout (`default`, `facecam-left`,
`facecam-right` or `vertical` for a 9:16 safe zone) and it floats over your gameplay capture. No
green screen, no chroma key.

### Your whole history, in a local portal
Dashboards, player profiles, personal records, period-over-period comparisons, touch heatmaps per
match, and **rematch tracking**: the random teammates and opponents you have crossed before.

<img src="site/portal-dashboard.jpg" alt="Statfeed portal dashboard filled with 36 simulated demo matches: last-10 form strip, a 6.03 average Statfeed Score gauge, recent records and a 30-match score chart. The players are invented." width="100%">

<sub>Every screenshot on this page comes from the same simulated demo match; the players are invented.</sub>

### Yours to restyle
Skins change the HUD's colours, type and chrome through design tokens: drop a folder in, reload,
done ([`SKINS.md`](SKINS.md)). A layout editor at `/hud/editor` moves the pieces around. The
interface is available in **11 languages**: English, plus 10 machine translations that no native
speaker has reviewed yet.

---

## Private by design

- **Everything stays on your PC.** Matches, stats and raw logs live in a local SQLite database and
  plain files you own. No account, no cloud, no analytics library, nothing to sign up for.
- **By default, Statfeed opens no network connection of its own.** The traffic is the game's local
  socket and your own browser talking to `localhost`. (The code has an optional update check; it
  ships switched off and does nothing unless you put addresses for it in `config.json`.)
- **The server listens on your machine only** (`127.0.0.1`), never on your network. It refuses
  requests addressed to any other host name, and it keeps other websites out: it refuses what they
  send that would change something, and their attempts to open its live feed.

The full statement is on the [privacy page](https://statfeed.gg/privacy).

---

## How it works

```mermaid
flowchart LR
  RL["Rocket League<br/>Stats API · TCP 49123"] -->|JSON stream| C["Collector"]
  C --> RAW[("Raw log<br/>every byte")]
  C --> R["Recorder<br/>phase machine · Statfeed Score"]
  R --> DB[("SQLite")]
  R -->|WebSocket| HUD["Broadcast HUD"]
  R -->|WebSocket| OBS["OBS overlay"]
  DB --> P["Match history portal"]
```

TypeScript on Node 24 · Fastify · better-sqlite3 · React + Vite · Vitest. The only place that
knows the Stats API's field names is [`server/src/fields.ts`](server/src/fields.ts); the
server-to-web contract lives in [`shared/dto.ts`](shared/dto.ts). [`HANDOFF.md`](HANDOFF.md) maps
every module and the game quirks that are easy to break.

---

## Agent-ready

**Built with AI agents.** Statfeed was designed, written, tested and reviewed by a team of AI
agents directed by one person, so it is made to be installed, run, debugged and forked by agents as
comfortably as by people:

- **[`AGENTS.md`](AGENTS.md)**: the briefing every coding agent reads first: commands, layout,
  conventions and the rules that keep a player's real data safe while you work.
- **[`INSTALL.md`](INSTALL.md)**: a deterministic install procedure with a verification step
  after each change.
- **A health check made for programs**: `npm run -s doctor -- --json` prints one line of JSON, with
  check ids that are kept stable by convention (not a guarantee) and, for every failure, the next
  step. `--share` makes the output safe to paste into an issue.
- **A fake Rocket League**: `npm run sim` replays generated 2v2, 3v3 and 4v4 matches, so an agent
  can watch the HUD, the overlay and the portal react without the game.
- **Isolation built in**: `STATFEED_DATA_DIR`, `STATFEED_CONFIG_DIR`, `STATFEED_SKINS_DIR`,
  `STATFEED_PORT`, `RL_PORT` and `SIM_PORT` give every test instance its own database, settings, skins
  and ports, far from the player's real history. `STATFEED_SKIP_INI=1` keeps the running server off the
  game's own files (`npm run setup` ignores it: don't run it for a test instance).

---

## Requirements

| | |
|---|---|
| **OS** | Windows 10 or 11 (64-bit), PowerShell 5.1 or newer for the installer. Linux runs from source, as-is, with the game under Proton or Heroic: you point Statfeed at the game folder once ([`INSTALL.md`](INSTALL.md)). |
| **Game** | Rocket League on PC. On Windows, Steam installs are found automatically. The code also looks for Epic Games Store installs, but that detection has never been tried on a real Epic installation, so treat it as unsupported. For Epic, or any other location, set `rocketLeagueDir` in `%LOCALAPPDATA%\statfeed\config.json`. |
| **Node** | 24 exactly: `engines` is `>=24 <25`, and the doctor's `node-version` check is red on any other major. Only needed to run from source (the Windows release carries its own). On Linux, install it from your distribution or with a version manager such as nvm, fnm or mise; the `.node-version` file in the repository says `24`. |
| **Ports** | `8123` for Statfeed and `49123`, the game's Stats API. If another program has 8123, Statfeed moves to the next free port; if another Statfeed has it, the new copy prints that it is already open and exits without starting. |

**HUD stuck on "waiting"?** The game only reads the Stats API setting when it starts: restart
Rocket League after the first run. A game update can reset the setting; Statfeed re-applies it on
its own and it takes effect on the next launch.

---

## Project status

Statfeed is released **as-is**. This repository is the official source and it doesn't take pull
requests from outside contributors ([`CONTRIBUTING.md`](CONTRIBUTING.md)). Bug reports are welcome
as [issues](https://github.com/luma-kama/statfeed/issues): include
the doctor's `--json --share` report (the exact command is in [`INSTALL.md`](INSTALL.md); `--share`
hides your home folder and user name), with no promise of a reply or a fix. The code is yours to
use: clone it, study it, fork it, change it. Under the AGPL-3.0, if you distribute a modified
version, or run one that other people use over a network, you must give them its source code under
the same license. This is a summary; the [`LICENSE`](LICENSE) file is what applies.

Found a security problem? Please report it privately through
[GitHub's private vulnerability reporting](https://github.com/luma-kama/statfeed/security/advisories/new)
or by e-mail to `privacy@statfeed.gg`. See [`SECURITY.md`](SECURITY.md).

## License and trademark

Code: [AGPL-3.0-only](LICENSE). The names "Statfeed" and "Statfeed Score" and the logos are not
covered by the license; see [`TRADEMARK.md`](TRADEMARK.md). Fork freely; just give your fork its
own name.

> Statfeed is a free, independent tool made by one player with a team of AI agents. It is not
> affiliated with, endorsed by, or sponsored by Psyonix LLC or Epic Games, Inc. Rocket League is a
> trademark of Psyonix LLC. Statfeed reads the game's official Stats API, which the player enables
> in the game's own configuration file.
