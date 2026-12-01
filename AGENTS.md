# AGENTS.md: briefing for AI agents working on Statfeed

Statfeed is a local-first Rocket League stats tracker and broadcast HUD. A Node server reads the
game's official Stats API (a TCP socket on `127.0.0.1:49123`), stores matches in SQLite, and serves
a React app (portal, HUD and OBS overlay) on `http://localhost:8123`.

**Installing Statfeed for a user rather than changing the code?** Follow [`INSTALL.md`](INSTALL.md)
and stop there.

## Commands

| Goal | Command |
|---|---|
| Install dependencies | `npm ci` (Node 24 exactly: `engines` is `>=24 <25`, and the doctor's `node-version` check is red on any other major; see `.node-version`) |
| Everything CI checks | `npm test && npm run build` (`npm test` runs the server suite, the web suite and the site build check) |
| Server tests only | `npm test -w server` · one file: `npx vitest run test/<file>.test.ts` from `server/` |
| Web tests only | `npm test -w web` |
| Run the app | `npm run build` once (the repository doesn't ship the web build), then `npm start` → <http://localhost:8123> |
| Health check | `npm run -s doctor -- --json` (one line of JSON; exit 0 = all ok, 1 = a check failed, 2 = bad usage; add `--share` before pasting it anywhere) |
| Game setup | `npm run setup` shows the Stats API state; `-- --enable` turns it on; `-- --json` for programs |
| Fake Rocket League | `npm run sim -- <fixture>` plays a generated match from `server/fixtures/` (see "Seeing the UI without the game") |
| Web dev server | `STATFEED_PORT=<your server's port> npm run dev:web` (Vite on :5173, proxies `/api` and `/ws`) |
| Dependency audit | `npm audit --audit-level=high` |

The doctor and `setup` look at the copy of Statfeed that the `STATFEED_*` variables of your shell describe (the
doctor reads `RL_PORT` too): run them with exactly the variables you gave `npm start`, or they report on the
default copy. Run `env | grep STATFEED_` first: your shell may already export some. If it prints variables
you did not set for this instance, `unset` them, or override all of them as step 1 of "Seeing the UI
without the game" does.

## Map

- `server/src/`: collector (`collector.ts`, `framer.ts`), the only place that knows Stats API field
  names (`fields.ts`), the match state machine and live rating (`recorder.ts`, `machine.ts`),
  SQLite schema and migrations (`db.ts`), HTTP/WebSocket (`server.ts`, `api.ts`), the Statfeed
  Score engine (`statfeed-score.ts` + `statfeed-score-config.ts`), the health check (`doctor.ts`),
  the game setup (`setup.ts`, `rl-config.ts`) and every environment variable (`env.ts`).
- `web/src/`: `hud/` (broadcast HUD, overlay, layout editor, skins), `portal/` (match history),
  `i18n/` (one folder per language; 11 languages).
- `shared/dto.ts`: the server-to-web contract.
- `site/`: the static product website. `worker/`: an update-check endpoint the app does not call
  unless the user configures it. `installer/`, `scripts/`: Windows packaging, the PowerShell
  installer and the tray supervisor.
- [`HANDOFF.md`](HANDOFF.md): the architecture map and the game quirks that are easy to break.
  Read its "Gotchas" before debugging the HUD.

## Rules that keep a player's data safe

1. **Never run a test instance against real data or real settings.** Give every instance you start its
   own `STATFEED_DATA_DIR`, `STATFEED_CONFIG_DIR` and `STATFEED_SKINS_DIR` (absolute paths to scratch
   folders) and a free port in `STATFEED_PORT`. The default data folder is `data/` in the checkout, and
   it holds the player's real match history. The default config folder holds `config.json`, which the
   server also writes (it saves the port it chose there), and a Statfeed already open on a port saved
   there makes a new instance print "already open" and exit 0 without starting.
2. **Never touch the player's game file from a test instance.** Start it with `STATFEED_SKIP_INI=1`:
   without it, a running server edits the real `DefaultStatsAPI.ini` of the game installed on the
   machine, at start and every five minutes. `npm run setup -- --enable` edits that file too and ignores
   the variable: don't run it for a test instance.
3. **Never take port 49123 from a running game or a running Statfeed.** For a simulated game, set the
   same free port in `SIM_PORT` (simulator) and `RL_PORT` (your test server).
4. **Stop only the processes you started**, by the PID you recorded when you started them, and
   never by name. Check that the process is yours before you signal it. `npm start` and `npm run sim`
   each start a tree of processes: stop the whole group (last step of "Seeing the UI without the game").
5. **Don't edit the game's `DefaultStatsAPI.ini` by hand.** `npm run setup` owns that file and keeps
   a backup of the original value.
6. **Nothing leaves the player's machine.** By default Statfeed opens no connection of its own: the
   optional update check is off unless the user configures it. Don't add network calls, analytics or new
   outbound hosts.
7. **Every route that changes something goes through the mutation guard in `server.ts`** (same
   origin, JSON body). Don't open a write route that bypasses it, and keep the server on `127.0.0.1`.
8. **Don't use Statfeed's recordings to train or tune an AI model.** The fixtures in
   `server/fixtures/` and any raw log (`data/raw/`) are not training data. For any other use of game
   data, check the Rocket League EULA.

## Conventions

- TypeScript, strict, ES modules with `.js` suffixes in relative imports. The server runs through
  `tsx`; its build step is a type-check.
- **Code, comments, test names, logs and error messages are in English.** User-facing text goes
  through the i18n dictionaries: add the English string and the other ten languages.
- **Persisted names don't change**: database columns, raw-log fields and the types in
  `shared/dto.ts` live on players' machines; renaming them needs a migration.
- Visual values come only from design tokens (`web/src/hud/skins/tokens.css`); a hex colour inside
  a component fails `tokens.test.ts`.
- Every behaviour change ships with a test in the same change. Never weaken or skip an existing
  test to make it pass: fix the code.
- Prefer no new dependency. If one is unavoidable, explain why in the change and keep
  `npm audit --audit-level=high` clean.

## Seeing the UI without the game

1. Start an isolated server (the three folders must be absolute paths to scratch folders you made):
   `STATFEED_DATA_DIR=<scratch1> STATFEED_CONFIG_DIR=<scratch2> STATFEED_SKINS_DIR=<scratch3> STATFEED_SKIP_INI=1 STATFEED_PORT=<free> RL_PORT=<free2> npm start`
   It then runs next to a Statfeed that is already open and leaves that one's settings alone.
2. Play a fixture into it: `SIM_PORT=<free2> npm run sim -- fixtures/sample-live.ndjson`
   (`sample-live-3v3.ndjson` and `sample-live-4v4.ndjson` also exist; the path is resolved from `server/`,
   so `fixtures/...` is right even when you run the command from the repository root).
   Use a clean data folder per fixture, and no `--loop` on a database you want to keep. Keep the default
   pace for a live fixture: the replay takes a little over four minutes (322 messages, `SIM_DELAY_MS` is 800
   by default), and a match shorter than one minute of real time is not counted as a match, so a faster
   replay leaves the portal empty.
3. Open `http://localhost:<free>/hud`. A live fixture played as it is has no "me" card, and the portal lists
   nothing: the fixture's players are nobody's profile. To get a "me" card, play
   `fixtures/sample-live-warmup.ndjson` first (same ports, `SIM_DELAY_MS=50`), then `POST /api/me` (step 4),
   then open or reload the HUD, then play the live fixture. The header of `server/src/simulator.ts` has the
   full sequence. To fill the portal from a replay that has already run, send the same `POST /api/me` once
   it has ended: the match then appears as a 2-1 win with its Statfeed Score.
4. The request: `curl -sS -X POST http://localhost:<free>/api/me -H 'Content-Type: application/json' -H 'Origin: http://localhost:<free>' -d '{"primaryId":"Steam|10000000000000000|0"}'`.
   Send it only to your isolated server: it changes who "me" is on the copy that receives it. A 200 answer
   carries the profile and ends with `"ok":true,"resultsFilled":1` (the finished match that got its result;
   0 when none was waiting). The mutation guard answers 403 (`origin_not_allowed`) to an `Origin` that is
   not this server's own host and port (the URL with `127.0.0.1` and an `Origin` with `localhost` is
   refused) and 415 to a body that is not JSON, each with an `error` and a `code`; a client that sends no
   `Origin` at all passes.
5. The live feed is the WebSocket `ws://localhost:<free>/ws`, under the same rule: a client that sends an
   `Origin` must send this server's own host name and port (`ws://127.0.0.1:<free>/ws` with
   `Origin: http://localhost:<free>` gets 403); a client that sends none connects.
6. No terminal to type into (an agent, a script)? Start each long-running command in the background, in a
   process group of its own, with its output in a file. On Linux:
   `setsid sh -c 'echo $$ > "$1"; exec npm start' sh <scratch>/server.pid > <scratch>/server.log 2>&1 &`,
   with the variables of step 1 in the environment (the same form works for `npm run sim`). The pid in the
   file is then also the process group id. The file appears a few milliseconds after the `&`: wait until it
   exists before you read it. Then wait for `[statfeed] portal at http://localhost:<port>` in the log
   before you start the simulator (the port can differ from `STATFEED_PORT` if that one was taken) and for
   `[sim] fixture finished` before you stop it. `npm start` and `npm run sim` each run a tree of processes
   (npm, tsx, the `node` that holds the port, an esbuild helper), and a signal sent to the npm pid alone may
   not reach the rest (SIGKILL does not), so stop the whole group, by the pid you recorded:
   `kill -- -$(cat <scratch>/server.pid)` on Linux, `taskkill /PID <pid> /T /F` on Windows. Then check that
   the port is free: `curl -s http://localhost:<port>/api/ping` prints nothing once it is.

---

> Statfeed is a free, independent tool. It is not affiliated with, endorsed by, or sponsored by
> Psyonix LLC or Epic Games, Inc. Rocket League is a trademark of Psyonix LLC.
