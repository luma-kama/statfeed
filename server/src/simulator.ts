// server/src/simulator.ts
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Default cadence, in ms between messages (`SIM_DELAY_MS` overrides it). */
export const DEFAULT_DELAY_MS = 800;

/**
 * Fake Rocket League: plays an NDJSON fixture to the collector.
 *
 * To see the LIVE screen (player cards, bands) pass a live fixture; the default one never leaves the
 * intro/replay/podium screens. ALWAYS set an explicit SIM_PORT (and the same RL_PORT on the server under test),
 * or a collector on the default port 49123 connects to this simulator:
 *   SIM_PORT=<free port> npm run sim -- fixtures/sample-live.ndjson   (2v2; also sample-live-3v3.ndjson, sample-live-4v4.ndjson)
 * Live fixtures: use a clean STATFEED_DATA_DIR per fixture (the three share ids and trigger "reunion" in one database);
 * no --loop on a persistent database (the same guid accumulates goals and rating).
 * The live fixtures come from fixtures/generate-sample-live.ts (`npm run fixtures:live -w server`).
 *
 * Played as they are, a live fixture has NO owner: no "me" card, myRating null, the "which player are you" question on
 * screen and no boost bar (the HUD draws it only on the owner's team). To have the owner on the FIRST pass, introduce him
 * first with the warm-up (a few ticks of another match, only him on the field; it stores no play and does not count as
 * a match, but it stays in the database as a 0-0 match closed as `abandoned`: the HUD session clock counts from it,
 * `GET /api/matches` lists it, the totals' abandoned counter is 1, and there are two sessions and two raw files), on a
 * clean STATFEED_DATA_DIR, with the same SIM_PORT and RL_PORT for the whole sequence:
 *   1. SIM_PORT=<port> SIM_DELAY_MS=50 npm run sim -- fixtures/sample-live-warmup.ndjson
 *      Wait for the line `[sim] fixture finished`, then stop it (the collector reconnects every 3 s: stopping earlier
 *      can make step 2 answer 404).
 *   2. curl -X POST http://127.0.0.1:<isolated server port, NEVER 8123>/api/me -H 'Content-Type: application/json' \
 *        -d '{"primaryId":"Steam|10000000000000000|0"}'                                      (a 200 with "ok": true)
 *   3. Open - or reload - http://127.0.0.1:<isolated server port>/hud NOW. The HUD asks who the owner is only when the
 *      page loads and when the phase returns to `idle`, and the POST tells nobody: a HUD opened before step 2 plays the
 *      whole example with no "me" card, no boost bar and the profile question on screen.
 *   4. SIM_PORT=<port> npm run sim -- fixtures/sample-live.ndjson   (or -3v3 / -4v4)
 *
 * Two rules that look like details and aren't:
 *
 * 1. **Absolute deadline, no sleep between messages.** The live rating divides the impact by
 *    the WALL clock (`recorder.ts` — `minutes = (Date.now() - matchStartedAtMs)/60000`), so
 *    replay speed feeds directly into the rating. Windows's timer has ~15.6 ms granularity:
 *    `setTimeout(32)` delivers ~45 ms, and with sleep-between-messages that error ACCUMULATES
 *    (42% measured, minutes of drift over a match). Scheduling each message at `t0 + i*delay`
 *    and not sleeping when already late keeps the exact average cadence (measured drift: 0.0% over 550s replays).
 * 2. **One client at a time.** Each connection fires an independent pass over the fixture; two
 *    collectors on the same simulator = two tracks in the same database, which is the
 *    double-collector pathology (duplicated matches). The second client is refused and
 *    logged — two agents once landed on the same port without knowing it and silently
 *    contaminated captures.
 */
export function criarSimulador({
  lines,
  port,
  delayMs,
  loop = false,
  log = console.log,
}: {
  lines: string[];
  port: number;
  delayMs: number;
  loop?: boolean;
  log?: (msg: string) => void;
}): net.Server {
  let servindo = false;
  const server = net.createServer(async (sock) => {
    sock.on('error', () => {});
    if (servindo) {
      log('[sim] REFUSED 2nd client — replay in progress (one track at a time)');
      sock.destroy();
      return;
    }
    servindo = true;
    // backlog infra 45: without this, `servindo` never went back to `false` — the slot stayed
    // taken forever after the 1st client, even with a dead connection (`close` covers `error`
    // and `destroy` too: they're always followed by `close`). "One track at a time" still
    // holds — it just applies WHILE the connection is alive, exactly as the rule always said.
    sock.on('close', () => { servindo = false; });
    log(`[sim] client connected — sending ${lines.length} messages every ${delayMs}ms`);
    const t0 = Date.now();
    let i = 0;
    do {
      for (const line of lines) {
        if (sock.destroyed) return;
        const atraso = t0 + i * delayMs - Date.now();
        if (atraso > 1) await new Promise((r) => setTimeout(r, atraso));
        sock.write(line); // concatenated, no \n — like the real game
        i++;
      }
    } while (loop && !sock.destroyed);
    log('[sim] fixture finished (connection stays open; Ctrl+C to quit)');
  });
  server.listen(port, '127.0.0.1', () => {
    const real = (server.address() as net.AddressInfo).port; // port=0: the OS picked it
    log(`[sim] fake Rocket League listening on 127.0.0.1:${real} (delay ${delayMs}ms)`);
  });
  return server;
}

// run directly (`npm run sim`), not imported by a test
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // first non-flag argument = fixture (otherwise `npm run sim -- --loop`, the documented
  // usage, would try to open a file named "--loop")
  const fixture =
    process.argv.slice(2).find((a) => !a.startsWith('--')) ??
    path.join(here, '..', 'fixtures', 'sample-session.ndjson');
  criarSimulador({
    lines: fs.readFileSync(fixture, 'utf8').split('\n').filter(Boolean),
    port: Number(process.env.SIM_PORT ?? 49123),
    delayMs: Number(process.env.SIM_DELAY_MS ?? DEFAULT_DELAY_MS),
    loop: process.argv.includes('--loop'),
  });
}
