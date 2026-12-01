// server/src/uninstall.ts
// Uninstall cleanup.
//
// Called from Inno's [UninstallRun]. Two rules above everything else:
//  1. NEVER deletes user data (matches, skins). Uninstalling the app isn't deleting a
//     player's history — whoever wants to delete it does that by hand.
//  2. NEVER fails noisily. An uninstaller that throws an error leaves the program
//     looking "half-installed" in the user's mind, and that's the worst possible impression.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readConfig } from './config.js';
import {
  enableStatsApi,
  findRocketLeague,
  isGameRunning,
  readStatsApiIni,
  removeLegacyStartupShortcut,
  statsApiIniPath,
} from './rl-config.js';

/** What the cleanup did, in sentences that fit in a support log. */
export async function cleanup(): Promise<string[]> {
  const feito: string[] = [];
  const original = readConfig().originalPacketSendRate;
  const install = findRocketLeague();

  if (original !== undefined && install) {
    const ini = statsApiIniPath(install);
    const atual = fs.existsSync(ini) ? readStatsApiIni(ini) : null;
    if (atual && atual.packetSendRate !== original) {
      if (await isGameRunning(atual.port)) {
        // the same rule that applies everywhere else in the product: with the game open,
        // writing is useless (it rewrites the ini on exit) and it's the pattern most likely to look like tampering
        feito.push('Rocket League is open — PacketSendRate was not restored right now');
      } else {
        // rule 2 of this file: cleanup doesn't fail noisily. If restoring doesn't
        // work out (the ini became read-only, the value was rejected by enableStatsApi's
        // guard), the uninstaller says what it couldn't do and MOVES ON — the autostart
        // below still has to go. An uninstaller that stops halfway leaves the worst of both worlds.
        try {
          enableStatsApi(ini, original);
          feito.push(`PacketSendRate restored to ${original}`);
        } catch (err) {
          feito.push(`could not restore PacketSendRate (${String(err)})`);
        }
      }
    }
  }

  const removido = removeLegacyStartupShortcut();
  if (removido) feito.push(`legacy autostart removed: ${removido}`);

  // Inno itself removes the .lnk shortcut in the Startup folder — it undoes what it
  // created in [Icons]. Only what Inno doesn't know about leaves from here.
  return feito;
}

// only runs when called as a program (the test imports `cleanup` directly)
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  cleanup()
    .then((feito) => {
      for (const linha of feito) console.log('[statfeed]', linha);
    })
    .catch((err) => {
      // 2nd rule: log it and exit with 0. Uninstalling doesn't get stuck over this.
      console.error('[statfeed] incomplete cleanup (continuing):', err);
      process.exit(0);
    });
}
