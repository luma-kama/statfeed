// server/src/index.ts
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirBancoPrincipal } from './banco.js';
import { recoverOpenState } from './boot-recover.js';
import { Collector } from './collector.js';
import { readConfig, writeConfig } from './config.js';
import { getSetting } from './db.js';
import * as env from './env.js';
import { criarPublisher } from './live-publish.js';
import { abrirFita } from './live-tape.js';
import { ownerProfiles } from './owner.js';
import { mkdirPrivate, tightenDataDir } from './private-fs.js';
import { Recorder } from './recorder.js';
import { ensureStatsApiRate, findAutostarts, iniStatusMessage } from './rl-config.js';
import { buildServer, candidatePorts, findRunningStatfeed, listenWithFallback } from './server.js';
import { appVersion, updateCheck } from './update-check.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// STATFEED_DATA_DIR isolates a disposable instance (simulator/debugging) from the real database
const dataDir = env.dataDir();
// owner-only on POSIX: the data folder holds the database, the raws and the tapes (see private-fs.ts)
mkdirPrivate(dataDir);
// ...and one that already existed, from before the owner-only modes, is closed too when it is the user's (one log line)
tightenDataDir(dataDir);

// External folder for community skins — OUTSIDE the install directory, to
// survive an app update.
// STATFEED_SKINS_DIR
// isolates a test/QA folder (same pattern as STATFEED_DATA_DIR above).
const skinsDir = env.skinsDir();
fs.mkdirSync(skinsDir, { recursive: true });

const db = abrirBancoPrincipal(dataDir);
const recorder = new Recorder(db);
// the QA simulator's fixture (SIM-0001, server/fixtures/*.ndjson) once leaked
// into production — the collector (RL_PORT, default 49123) and the simulator (SIM_PORT,
// same default) connect to the same place when neither is overridden, and the
// always-on collector (autostart) can't tell the real game from the simulator. The
// guard only turns on with the default STATFEED_DATA_DIR (real production): an isolated
// QA/dev instance (which sets its own STATFEED_DATA_DIR on purpose) NEEDS the fixture's
// guid to become a cataloged match — that's the whole point of browser QA with the
// simulator — so it's never blocked.
const FIXTURE_GUID_PREFIX = 'SIM-';
const collector = new Collector({
  port: Number(process.env.RL_PORT ?? 49123),
  rawDir: path.join(dataDir, 'raw'),
  blockGuidPrefix: env.dataDirIsolado() ? undefined : FIXTURE_GUID_PREFIX,
});

collector.on('connected', (rawPath: string) => {
  console.log('[statfeed] Rocket League connected — recording to', rawPath);
  recorder.sessionStarted(rawPath);
});
collector.on('connected', () => {
  if (!livePublish) return;
  try {
    // "who is the Owner" is read from the database on EVERY message the publisher handles (a function, not a
    // snapshot of the session's opening): every confirmed profile is the Owner for the mask, and confirming or
    // removing one counts from the next message. Synthetic names and tokens are born fresh every session:
    // the mapping lives only in this publisher's RAM and dies with it.
    const fita = abrirFita(liveDir, {
      aoErro: (err, arquivo) =>
        console.error('[statfeed] failed to write the live tape (staying alive):', arquivo, err),
    });
    publisher = criarPublisher({ owner: () => ownerProfiles(db), fita });
    console.log('[statfeed] live tape:', fita.arquivo);
  } catch (err) {
    console.error('[statfeed] failed to open the live tape (staying alive):', err);
    publisher = null;
  }
});
collector.on('message', (m) => {
  try {
    recorder.handle(m);
  } catch (err) {
    // golden rule: the collector never crashes the process — the raw log preserves the data
    console.error('[statfeed] error processing message (staying alive):', err);
  }
});
collector.on('disconnected', () => {
  console.log('[statfeed] Rocket League disconnected — waiting for it to reopen');
  recorder.sessionEnded();
  publisher?.fechar();
  publisher = null; // new session = new tape, new roster, new tokens
});
collector.on('raw-compress-error', (err: Error, rawPath: string) => {
  // golden rule: the collector never crashes the process — the raw stays uncompressed
  // and a manual `raw:compress` picks it up later
  console.error('[statfeed] failed to compress the closed session\'s raw (staying alive):', rawPath, err);
});
collector.on('raw-write-error', (err: Error, rawPath: string) => {
  // golden rule: the collector never crashes the process. This session's raw is
  // truncated from here on (disk full, permission) — the live database keeps being
  // written normally; only a future rebuild of this stretch loses out.
  console.error('[statfeed] failed to WRITE the session raw (staying alive):', rawPath, err);
});
collector.on('guid-blocked', (guid: string) => {
  // fixture guid blocked before becoming a cataloged match — the raw
  // is still recorded (for audit), only the cataloging was blocked
  console.error('[statfeed] fixture guid blocked — never becomes a cataloged match:', guid);
});

const webDist = path.join(here, '..', '..', 'web', 'dist');

// The GATE and the tape (items 1-5, 7, and 9). `live.publish` is OFF by default: with no
// key in `settings`, nothing is masked, nothing is recorded, and the server is exactly
// what it was. Turned on, the publisher receives the same broadcast pipe (`onRelay`),
// applies the mask/token/slimming, and records the SESSION's tape to `<dataDir>/live/`.
// Fire-and-forget end to end: nothing here crashes the local HUD.
const livePublish = getSetting(db, 'live.publish') === 'on';
const liveDir = path.join(dataDir, 'live');
let publisher: ReturnType<typeof criarPublisher> | null = null;

const app = await buildServer({
  db,
  recorder,
  webDist: fs.existsSync(webDist) ? webDist : null,
  skinsDir,
  auditFile: path.join(dataDir, 'audit.log'),
  onRelay: (_evento, payload) => publisher?.handle(payload),
});

const preferred = env.port();
// single instance: `listenWithFallback` walks to another port silently, and when the
// port's occupant is us ourselves, walking means TWO copies reading the same game —
// the 4 duplicated matches from the double-collector incident. The second one exits quietly.
// Searches the whole range, not just the preferred port: the live copy might have come up
// on a neighboring port and the preferred one drifted afterward (reproduced with two
// live copies at once during QA).
const jaAberto = await findRunningStatfeed(candidatePorts(preferred, readConfig().port));
if (jaAberto !== null) {
  console.log(`[statfeed] Statfeed is already open at http://localhost:${jaAberto} — this copy will not start`);
  process.exit(0);
}
// a lockfile PER INSTANCE (statfeed-<pid>.lock) inside dataDir
// (env.ts#dataDir(), the same production-vs-test fence as always) — decides "is this
// ours?" by a live PID instead of waiting on HTTP, and each instance only deletes its OWN
// file on close (no read beforehand, no race — see listenWithFallback's doc in server.ts).
const listen = await listenWithFallback(app, preferred, dataDir);
if ('jaAbertoEm' in listen) {
  // lost the race: between the findRunningStatfeed above and the listen here, another
  // copy grabbed the port (two shortcuts clicked together). Same outcome as the check above.
  console.log(`[statfeed] Statfeed is already open at http://localhost:${listen.jaAbertoEm} — this copy will not start`);
  process.exit(0);
}
const { port } = listen;
// the EFFECTIVE port gets saved: whoever opens the shortcut or tray reads it from here
// instead of hardcoding 8123 and not finding the server that came up on the neighboring port
writeConfig({ port });
console.log(`[statfeed] portal at http://localhost:${port}  ·  HUD at http://localhost:${port}/hud`);

// More than one autostart is the cause of the double collector, not a tidiness detail —
// when restarting after a power outage, a single logon fires all of them at once and they
// hit the guard within the same window. The product COUNTS and says how to remove; it
// doesn't remove: touching someone's Startup folder unasked is what we don't do.
const autostarts = findAutostarts();
if (autostarts.length > 1) {
  console.error(
    `[statfeed] ${autostarts.length} mechanisms start Statfeed at logon on this machine — two running at the same time record the same match twice. Keep only one:`,
  );
  for (const a of autostarts) console.error(`[statfeed]   · ${a.nome} — to remove: ${a.remover}`);
}

// RL updates reset the DefaultStatsAPI.ini; the game only reads the ini at launch, so
// checking at boot + every 5 min catches a reset with the game closed in time for the next launch.
// the dedupe key is the WHOLE SENTENCE, not the status (the rate is inside it;
// rationale in `iniStatusMessage`). Silence resets the key: after an `ok`, a fresh reset
// with the same rate becomes news again and has to be said.
let ultimaLinhaIni = '';
async function ensureIni(): Promise<void> {
  try {
    const msg = iniStatusMessage(await ensureStatsApiRate());
    const linha = msg?.text ?? '';
    if (linha === ultimaLinhaIni) return;
    ultimaLinhaIni = linha;
    if (msg) console[msg.level](msg.text);
  } catch (err) {
    console.error('[statfeed] failed to check DefaultStatsAPI.ini (staying alive):', err);
  }
}
void ensureIni();
setInterval(() => void ensureIni(), 5 * 60_000).unref();

// State scan at boot. Closes any session and match left open because the previous process
// died without saying goodbye (power outage, Stop-Process, a button). Without this the
// match from the outage doesn't come out wrong: it DISAPPEARS, because `ended_at IS NOT
// NULL` filters every piece of statistics in the house.
// HERE, and nowhere else: AFTER the single-instance guard — before it, this copy would
// close a LIVE copy's session — and BEFORE `collector.start()`, which opens the new
// session. Decision: stay QUIET with the player; the line below is for support,
// it has no surface in the HUD or the portal.
try {
  const { sessoes, partidas } = recoverOpenState(db);
  if (sessoes > 0) {
    console.log(
      `[statfeed] boot: ${sessoes} session(s) and ${partidas} match(es) left open by an abnormal exit were closed`,
    );
  }
} catch (err) {
  // house golden rule: nothing here crashes the process. Without the scan the product
  // still comes up — whatever stayed open stays open, as it was before this feature existed.
  console.error('[statfeed] boot state scan failed (staying alive):', err);
}

// Update-check — the product's only egress, and the traction gauge: at most one ping
// per week, with `{version}` and nothing else. Comes AFTER everything and with no `await`
// on purpose: the server is already up by the time this starts, and nothing here can delay
// the boot or crash it (same rule as `raw-write-error`). Born off — until the URLs are
// written to the config, no connection opens at all. Fails silently: a Worker being down
// isn't news for someone who just wants to see the HUD.
void updateCheck()
  .then((r) => {
    if (r.novaVersao) {
      console.log(`[statfeed] version ${r.novaVersao} available (you're on ${appVersion()}) — statfeed.gg`);
    }
  })
  .catch(() => {});

collector.start();
