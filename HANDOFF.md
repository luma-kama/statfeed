# Statfeed — Technical Handoff

> A map of the codebase for someone reading it for the first time: what runs where, which module
> owns what, and the design decisions (and game quirks) that are easy to break by accident. For
> what the product is and how to run it, start with the [README](README.md).

## What it is

A **local** Rocket League stats portal plus a live broadcast HUD. Everything runs on the player's
own machine. The data source is the game's official **Stats API**, which opens a local TCP socket
on port **49123** and streams JSON while a match is running.

Main surfaces:

- **Capture** — TCP collector → SQLite + a raw log of every byte received.
- **Live HUD** — a broadcast-style overlay driven by a server-side phase machine, with themeable skins.
- **Stats portal** — match history, players, comparisons, periods, ranks, records, settings and dashboards.
- **Statfeed Score** — a contextual 0–10 rating per player per match, shown in the HUD and the portal.
- **Touch heatmap** — every ball touch is stored and drawn per match after the game.

## Running it

```bash
npm ci                 # once (Node 24)
npm run build          # once, and after changing web/: builds web/dist, which the repository doesn't ship
npm start              # starts the server (tsx src/index.ts) at http://localhost:8123; it serves web/dist if it exists
npm run dev:server     # same, with reload (tsx watch) — for development
npm run dev:web        # Vite dev server on :5173 — proxies /api and /ws to STATFEED_PORT (required,
                        # no default; e.g. `STATFEED_PORT=<your server's port> npm run dev:web`.
                        # Developing against your own local server on 8123? Set STATFEED_PORT=8123 on purpose.)
npm run sim -- <fixture>  # simulator: a fake Rocket League streaming a fixture from server/fixtures/ (see AGENTS.md)
npm run setup          # detects the game install and shows the ini state (--enable turns the API on; --json for programs;
                        # --share hides your home folder and user name, like the doctor's)
npm run doctor         # read-only health check: Node, game, ini, ports, folders, last recording (--json for agents,
                        # --share hides your home folder and user name so the output can be pasted into an issue)
npm test               # server (Vitest) + web (Vitest) + site build check
npm run build          # web (vite) + server (tsc, type-check only)
```

- **Portal:** http://localhost:8123/#/dashboard
- **HUD:** http://localhost:8123/hud (full screen on a second monitor)
- **OBS overlay:** http://localhost:8123/overlay — widgets via `overlay.widgets` / `?widgets=` and
  position via `overlay.layout` / `?layout=` (presets `default`, `facecam-left`, `facecam-right`,
  `vertical` with a 9:16 safe zone).
- **Tray supervisor (Windows only):** `scripts/statfeed-tray.ps1` — a green/red dot in the notification area with
  Open HUD/Portal, Restart server, View log and Exit. It starts the server when it stops answering
  (through `scripts/statfeed-hidden.vbs` → `scripts/statfeed-start.cmd`, which is `npm start` with
  output in `data/server.log`). Run at logon with
  `powershell -ExecutionPolicy Bypass -File scripts\statfeed-tray.ps1 -Install`.
- **The game must have the Stats API enabled:** `DefaultStatsAPI.ini` under
  `<your game folder>/TAGame/Config/` (on Windows, found through Steam or the Epic launcher's records;
  elsewhere, set `rocketLeagueDir` in `config.json`). The HUD looks best with
  `PacketSendRate=30` (it works anywhere from 1 to 120 Hz). Run `npm run setup -- --enable` and
  restart the game. Game updates reset the ini, so the server re-applies the rate on every boot
  (`ensureStatsApiRate()` in `server/src/rl-config.ts`); the game only reads the ini at launch, so
  the fix takes effect the next time it starts.

Environment overrides (all absolute paths): `STATFEED_DATA_DIR` (database, raw logs, server log;
default `data/`), `STATFEED_CONFIG_DIR` and `STATFEED_SKINS_DIR` (default: under
`%LOCALAPPDATA%\statfeed` on Windows, and `$XDG_CONFIG_HOME/statfeed` / `$XDG_DATA_HOME/statfeed/skins`
elsewhere, i.e. `~/.config/statfeed` and `~/.local/share/statfeed/skins`), `STATFEED_PORT` (default
8123), `RL_PORT` (the port the collector connects to; default 49123, the game's) and `SIM_PORT` (the simulator's).
`STATFEED_SKIP_INI=1` makes a server leave the game's `DefaultStatsAPI.ini` alone. Point `STATFEED_DATA_DIR`,
`STATFEED_CONFIG_DIR` and `STATFEED_SKINS_DIR` at scratch folders, and set `STATFEED_SKIP_INI=1`, whenever you run a second
instance for testing (the server also writes `config.json`, and a Statfeed already open on the port saved there makes a
second one refuse to start). On Linux the
skins folder used to default to `<root>/data/statfeed/skins`; it is now `~/.local/share/statfeed/skins`, and nothing is
migrated — whoever wants the old folder sets `STATFEED_SKINS_DIR` to it.

## Stack

TypeScript on Node 24, npm workspaces (`server/` + `web/`). Backend: TCP socket via `net`,
**better-sqlite3** (WAL), **Fastify** (`@fastify/websocket`, `@fastify/static`). Frontend: **React +
Vite**, native WebSocket, hand-rolled SVG charts (no charting library), hash routing (no
react-router). Tests: **Vitest**. Runtime: **tsx** — the server is never compiled to `dist`; its
build step is a type-check only.

## File map

**server/src/**
- `index.ts` — wiring: collector + recorder + server. Entry point.
- `collector.ts` — TCP socket with endless reconnect (~3 s); writes every byte to the raw log BEFORE parsing.
- `framer.ts` — splits the concatenated JSON objects in the stream (string/escape state machine).
- `fields.ts` — the **only** place that knows the API's field names and formats. If the game changes its schema, recalibrate here.
- `recorder.ts` — match state machine → SQLite: lifecycle, player catalog, `stat_events`, re-encounters, live rating and every broadcast derivative (pressure, possession, boost spent, event counts, display session).
- `derived.ts` — pure broadcast functions (pressure, possession, boost spent, session split by inactivity) and `countsAsMatch()`.
- `machine.ts` — pure `nextPhase`: idle / intro / stinger / live / goal_replay / paused / postgame / freeplay.
- `statfeed-score.ts` + `statfeed-score-config.ts` — the Statfeed Score engine (pure) and its tunable constants.
- `touches.ts`, `events-rebuild.ts` — rebuild `ball_touches` and `stat_events` from the raw logs; both idempotent.
- `rl-config.ts` — game install discovery (the user's `rocketLeagueDir`, then Steam, then the Epic launcher's records), reading/writing `DefaultStatsAPI.ini`, `ensureStatsApiRate()`.
- `env.ts` — the one place that reads `STATFEED_*` environment variables (paths must be absolute); `private-fs.ts` — owner-only modes for what the app creates on POSIX.
- `doctor.ts` — `npm run doctor`: the read-only health check (13 checks with stable ids, `--json`, `--share`, exit 0/1/2); `setup.ts` — `npm run setup` (`--enable`, `--startup`, `--json`, `--share`).
- `db.ts` — SQLite schema (WAL) and idempotent migrations.
- `server.ts` — Fastify: `/ws`, `/api/live`, `/api/me`, the portal plugin, the web build with SPA fallback. Sends **CSP + nosniff** on every response (`export const CSP`).
- `api.ts` — REST routes for the portal. `stats.ts` — the query layer (`myMatches()` is the base of every aggregate). `periods.ts` — automatic months, custom periods, `resolvePeriod`. `ranks.ts` — manual rank tracking.
- `skins.ts` — external skins served with an extension allowlist; a remote `url()` and any `@import` in a skin's CSS are refused.
- `simulator.ts` — fake game for development.
- **Maintenance scripts** (idempotent; the raw logs are the source of truth): `npm run backfill`, `backfill:events`, `backfill:touches`, `sfs:calibrate` and friends — see `server/package.json`.

**web/src/**
- `App.tsx` — `/hud` → the HUD, `/hud/editor` → the HUD layout editor, `/overlay` → the OBS overlay, anything else → the portal.
- `hud/` — the broadcast HUD. `Hud.tsx` renders one screen per phase; state lives in `state.ts` (the server's phase is authoritative). Pure, tested modules: `events.ts` (the single `EVENT_META`), `format.ts`, `timeline.ts`, `tables.ts`, `correlation.ts`, `goalgeom.ts`, `heatmap.ts`. `anim.ts` does rAF tweens and FLIP without a library. Skins live in `hud/skins/`.
- `portal/` — the stats portal: shell, hash router, `useApi`, components and pages (matches, players, compare, periods, ranks, monthly report, records, settings, three dashboard variants over the same data).
- `i18n/` — UI dictionaries, one folder per language.

**shared/dto.ts** — the server ↔ web contract. **site/** — the static product website. **worker/** —
the update-check endpoint (the app ships with the check switched off, so it never calls it unless the user
configures addresses in `config.json`). **scripts/** — the Windows installer and uninstaller
(`install.ps1`, `uninstall.ps1`), the release build (`build-release.mjs`) and the tray. **installer/** — an
Inno Setup script kept for the day the installer can be code-signed; it is not what a release ships.

## Design decisions (don't reverse without a reason)

1. **Win/loss comes from the final SCORE plus my team**, not from `matches.result`. `result` stays `abandoned`/`null` when the server restarts mid-match (the `MatchEnded` event is lost); the score is the portal's source of truth.
2. **Real duration is wall-clock time** (`ended_at - started_at`), NOT `duration_seconds`, which stores the game clock (counting down).
3. **A match "counts"** only if it has a `match_guid`, a non-null `ended_at`, different final scores (no draws/0-0) and lasts at least one minute. That filters restart fragments. The rule lives in **`derived.countsAsMatch()`** and both sides use it (the portal in `myMatches`, the recorder when classifying) — the `WHERE` in `myMatches` is only an index pre-filter. Don't duplicate the rule: HUD and portal disagreeing on win/loss has been a bug before.
4. **`matches.ended_reason`** records HOW a match ended:
   - `ended` — saw `MatchEnded` (normal end). **Only this one is final**: it is what stops the podium from reopening the match (see Gotcha #2).
   - `forfeit` — ended without `MatchEnded` but was a real match by the rule above. The score was already settled, so it **counts as a win/loss**.
   - `abandoned` — a fragment (no guid, draw or < 1 min): menu, freeplay, restart. Doesn't count.

   `npm run backfill` reclassifies history from the raw logs (dry run by default; `-- --apply` writes, backing up the database first). It **only fills empty values** and never overwrites an `ended_reason` the recorder stamped: its evidence is indexed by guid, so on a row without one it cannot confirm anything.
5. **Overtime clock:** in regulation `TimeSeconds` counts DOWN (300 → 0); in overtime it counts UP from 0. Overtime length is the **maximum** seen with `bOvertime`, not the last value (the podium sends 0) — hence `matches.overtime_seconds`. Corollary: an `ended` match with a high clock is an opponent who quit, not a bug.
6. **Personal records** (`stats.personalBests`) and win streaks (`stats.winStreaks`) are DERIVED, never stored. A stored number drifts out of sync on the first backfill.
7. **Unified periods:** automatic months + custom periods (`custom_periods`) + all time. No hard-coded official season calendar (it ages and gets dates wrong); you create a "season" by marking the range.
8. **Every player of every match goes into the catalog** (`players`). Re-encounters are a core feature; they only count matches with a guid, which avoids false positives from menu ghost matches.
9. **No tick table.** SQLite holds match-level rows plus discrete events; `match_players` is upserted on every `UpdateState` (only the final state survives). The tick-by-tick history exists only in the raw NDJSON logs (`data/raw/`), which are what every backfill reprocesses and are never discarded.

## Stats API calibration (what the real game does — encoded in `fields.ts`)

- Every message is `{"Event":"...","Data":"{...escaped json...}"}` — **`Data` is a STRING holding double-encoded JSON**.
- `Teams`, `Arena`, `bOvertime` and `TimeSeconds` live **inside `Game`**.
- An empty `MatchGuid` (`""`) means not in an online match (menu/freeplay). The guid is not always ready at `MatchCreated`.
- `Scorer`/`MainTarget` in events **carry no `PrimaryId`** → they are linked by name within the current match.
- The game emits `GoalScored` **and** a statfeed `Goal` → deduplicated (only `GoalScored` counts; it carries the speed). `AerialGoal`, `LongGoal` and the like pass through as flavors.
- A menu `UpdateState` has no guid → it does NOT create a match (otherwise it makes a ghost that makes everyone a re-encounter).
- **`Boost` and `Speed` only exist for YOUR team / when spectating.** Live opponents have `PrimaryId` and full stats but no `Boost`/`Speed`. Parser rule: `Boost ?? null` (no data) vs stats `?? 0`.
- Real PrimaryIds: `Steam|<id64>|0`, `Epic|<hex>|0`, `PS4|<num>|0`, `XboxOne|<num>|0`.
- `GoalSpeed`/`Ball.Speed` are **already km/h** — don't convert (`format.ts::kmh` only rounds).
- Team colors come back **gray** (`959595`) outside real matches; `format.ts::teamColor` uses the API color only when it is meaningful, else default blue/orange.
- `MatchInitialized` fires instantly after `MatchCreated`. Real order: `MatchCreated → MatchInitialized → CountdownBegin → RoundStarted → … → MatchEnded → PodiumStart → MatchDestroyed`. That is why the switch to LIVE happens on **`RoundStarted`** (kickoff), not on `MatchInitialized` (which would kill the intro).
- **`GoalScored` has an ECHO.** When the ball re-crosses the line in the replay simulation, the game fires a **second** `GoalScored` (empty `Scorer`, `GoalSpeed` 0) with the **correct** `ImpactLocation` — the only source for the exact point where the ball went in. **The real `GoalScored`'s `ImpactLocation` is stale:** `{0,0,0}` on the first goal of the process and the PREVIOUS goal's point after that. Never use it; the recorder stores `impact: null` on the real goal. Not every goal has an echo (skipped replay).
- During a goal replay, `UpdateState` **re-broadcasts the recorded car state** (boost/demolished from the replay, not the live game). That is why `goal_replay` has its own HUD screen and the accumulators ignore replay ticks.

To list the event names seen in your raw logs:

```bash
grep -ho 'EventName\\":\\"[^\\]*' data/raw/*.raw.json | sed 's/.*\\"//' | sort -u
```

Unknown names fall back to `•` and log a console warning; add them to `web/src/hud/events.ts`.

## How some things work

- **HUD:** the server keeps trying to connect to :49123; once connected it relays the events over WebSocket; the reducer (`state.ts`) accumulates and React redraws.
- **Screen phases** (pure machine in `server/src/machine.ts`, authoritative on the server): IDLE → INTRO (arena + roster + storylines + re-encounters) or STINGER (hot-join) → LIVE → GOAL_REPLAY / PAUSED → POSTGAME. `freeplay` (a guid-less match with a single player) has its own screen, doesn't feed the odometer and records no `stat_events`.
- **Goal screen (GOAL_REPLAY):** while the game shows the replay, the HUD shows the goal card (`GoalReplay.tsx`): scorer, assist, km/h, distance, flavors, the goal mouth with the exact entry point (from the echo above) and the shot line on a top-down pitch. It stays until the next kickoff. Geometry is pure in `web/src/hud/goalgeom.ts`. The entry point cannot be predicted before the echo arrives — the API simply doesn't carry it — so until then the drawing is honestly incomplete.
- **IDLE screen:** session scoreboard and a form tower (today / 7 days / 30 days / all time) from `GET /api/hud/summary` — REST, historical aggregate, refreshed every time the HUD enters IDLE. The windows are ranges over the SAME `stats.periodStats`; don't add a second aggregation path. "Today" cuts at LOCAL midnight.
- **Session = one TCP connection.** `connected` opens a row in `sessions`, `disconnected` closes it; a reconnect is a new session. The "display session" on the HUD is different: it is split by 60 minutes of inactivity and survives socket drops.
- **External skins:** a folder per skin under `STATFEED_SKINS_DIR` (`manifest.json` + `tokens.css`, optional `skin.css`), cataloged at `GET /api/skins`.

## Gotchas

### #1 — a stale server holding the port (read BEFORE debugging the HUD)

Bugs that look like code (no intro, possession stuck at 50/50, touches/demos not counting, podium
vanishing) are almost always **an OLD server process holding :8123**. `npm start` serves `web/dist`
from disk (so the new client shows up) but loads the **server code into memory** at boot. If an old
process holds :8123, a restart falls back to :8124 and you keep talking to the old server.

- **Fix:** find who owns the port (Linux: `ss -ltnp 'sport = :8123'`; Windows: `Get-NetTCPConnection -LocalPort 8123,8124 -State Listen`),
  confirm by its command line and folder that it is a Statfeed server **you** started, stop that one process by its PID,
  then start cleanly with `npm start` (check that :8123, not :8124, is the new process). Never stop a process just because
  it holds the port: it may be the player's real Statfeed.
- **Check it is the new one** (during a match): `curl http://localhost:8123/api/live` must include `"phase"`, `"possession"` and `"touches"`. Outside a match it only returns a status (inconclusive).

### #2 — the PODIUM sends `UpdateState` with the guid of the match that just ended

After `MatchEnded` the game emits around **180 more `UpdateState`, all with the same `MatchGuid`**.
Since a known guid is treated as a *reconnect*, this used to reopen the row and the next match
stamped it `abandoned` — no win was ever counted. The rule now: a tick never resurrects a match
whose `ended_reason = 'ended'`; an explicit `MatchCreated` with the same guid still reopens it (real
reconnect, and the simulator's `--loop`).

When touching the match lifecycle, the recorder test for "the podium does not resurrect an ended
match" is the umbrella for this. The simulator fixture does **not** include podium ticks —
reproducing the bug needs a real raw log (or repeated `UpdateState` after `MatchEnded`).

## Local hardening, install and release (0.2.0)

- **Mutation guard** (`mutationRefusal` in `server.ts`): any request that is not GET/HEAD/OPTIONS is refused unless it
  comes from the server's own origin (`Origin` / `Sec-Fetch-Site`) with a JSON body (403 `origin_not_allowed`, 415
  `unsupported_media_type`). Every route that changes something sits behind it. The server listens on `127.0.0.1`
  only, refuses a `Host` that is not `localhost` or `127.0.0.1`, and the WebSocket checks `Origin` the same way.
- **Folders:** outside Windows, config lives in `$XDG_CONFIG_HOME/statfeed` (`~/.config/statfeed`) and skins in
  `$XDG_DATA_HOME/statfeed/skins`; on Windows both live under `%LOCALAPPDATA%\statfeed`. Data is `data/` in the checkout
  from source and `...\Programs\Statfeed\data` in the Windows install. On POSIX what the app creates is owner-only
  (folders 0700, files 0600, see `private-fs.ts`).
- **No network of its own:** the update check (`update-check.ts`) needs `updateLatestUrl` / `updateCountUrl` in
  `config.json`; with neither, nothing is contacted. The doctor's `update-check` line says which it is.
- **For programs and agents:** `npm run -s doctor -- --json [--share]` and `npm run setup -- --json [--share]` print one
  line of JSON and nothing else. See `INSTALL.md` for how they are used.
- **Release:** `npm run release` builds the portable folder (`scripts/build-release.mjs`: the official `node.exe`,
  checked against two pinned hashes and its signature, plus the bundled server and web). On a version tag, the CI
  (`.github/workflows/ci.yml`) builds it on Windows, runs the installer and update tests against the fresh ZIP and
  prepares a draft release with `install.ps1`, `uninstall.ps1`, the SBOM and `SHA256SUMS`. The installer places the app
  in `%LOCALAPPDATA%\Programs\Statfeed`, never replaces `data\`, copies the database to `data\backup-before-<version>`
  before an update and refuses to update during a match unless `-Force` is passed. The portable folder's `Statfeed.cmd`
  starts the app and, given `doctor [--json] [--share]`, runs the bundled `server/dist/doctor.js` and hands back its exit
  code. The installer also adds an "Uninstall Statfeed" Start Menu shortcut that runs the kept `uninstall.ps1` as a
  script block (a command, which the default execution policy allows, unlike running the `.ps1` file); it keeps `data\`
  and asks for no confirmation.

## Statfeed Score

A 0.0–10.0 rating per player per match, semantically anchored at a 6.5 median, neutral to result
and play style.

- **Engine:** `server/src/statfeed-score.ts` (pure: a context lever of situation × clock, capped,
  approximating win probability) + `server/src/statfeed-score-config.ts` (tunable constants and
  `SFS_VERSION`, persisted in `matches.sfs_version`). The score is derived from `stat_events` on
  every read, so recalibrating needs no migration.
- **Anchors** are percentiles of a real local population (`npm run sfs:calibrate`) — beta by
  design until there are enough players to calibrate per mode.
- **Context:** `events-rebuild.ts` rebuilds `stat_events` with the score before each event,
  overtime and the goal's last touch; `npm run backfill:events` reprocesses history.
- **Shown everywhere:** live in the HUD (damped: it starts at the 6.5 anchor and converges as
  events arrive), post-game, the IDLE form tower and the portal.
- **Style is a separate track:** FlipReset, AerialGoal, BackwardsGoal, LongGoal and BicycleHit
  don't move the rating; the only v1 negative is an own goal.

## Touch heatmap

Every `BallHit` stores a point (`ball_touches`); post-game draws the pitch per team on a canvas
(radial splats, percentile-capped normalization). `server/src/touches.ts` extracts the points from
the raw logs and `npm run backfill:touches` fills history (idempotent, clears and reinserts per
match). Frontend: `web/src/hud/HeatmapCanvas.tsx` + `heatmap.ts` (pure, tested).
