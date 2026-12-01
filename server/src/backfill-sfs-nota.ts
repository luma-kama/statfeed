// server/src/backfill-sfs-nota.ts
// Freezes the displayed rating for historical matches (ended + forfeit) that
// don't yet have match_players.sfs_nota — same math as the current reading, so this does NOT
// change any displayed number: it just makes it immune to future recalibration.
// Re-running with --recompute re-freezes EVERYTHING under the current version — this is an
// EXPLICIT recompute ("under vN"), never a side effect of a read.
// SFS-2.1: denominator via notaMinutes (GAME clock when recorded) — the old version used
// wall-clock time here, diverging from the reading and the podium.
import { abrirBancoPrincipal } from './banco.js';
import * as env from './env.js';
import { freezeMatchNotas, notaMinutes } from './stats.js';

const dataDir = env.dataDir();
const db = abrirBancoPrincipal(dataDir);
const recompute = process.argv.includes('--recompute');

const rows = db
  .prepare(
    `SELECT m.id, m.started_at AS startedAt, m.ended_at AS endedAt, m.game_seconds AS gameSeconds FROM matches m
     WHERE m.ended_at IS NOT NULL AND m.ended_reason IN ('ended','forfeit')` +
      (recompute
        ? ''
        : ` AND EXISTS (SELECT 1 FROM match_players mp WHERE mp.match_id = m.id AND mp.sfs_nota IS NULL)`),
  )
  .all() as { id: number; startedAt: string; endedAt: string; gameSeconds: number | null }[];

let n = 0;
for (const r of rows) {
  const minutes = notaMinutes(r.gameSeconds, r.startedAt, r.endedAt);
  if (minutes <= 0) continue;
  freezeMatchNotas(db, r.id, minutes);
  n++;
}
console.log(`sfs_nota frozen for ${n} match(es)${recompute ? ' (recompute under the current version)' : ''}.`);
