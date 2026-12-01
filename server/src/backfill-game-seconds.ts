// server/src/backfill-game-seconds.ts
// Prerequisite: `game_seconds` wasn't recorded for older matches —
// but it's DERIVABLE from what was always recorded, with the SAME math as recorder::endMatch:
// 300 + overtime_seconds (with OT) | 300 − duration_seconds (raw final clock, no OT).
// This isn't invented data: it's the match's real clock, just recomputed. Idempotent
// (WHERE game_seconds IS NULL); forfeit/abandoned stay NULL (they have no final clock
// recorded — the rating's denominator honestly falls back to wall-clock time).
import { abrirBancoPrincipal } from './banco.js';
import * as env from './env.js';

const dataDir = env.dataDir();
const db = abrirBancoPrincipal(dataDir);

const n = db
  .prepare(
    `UPDATE matches SET game_seconds =
       CASE WHEN overtime_seconds IS NOT NULL THEN 300 + overtime_seconds
            ELSE 300 - duration_seconds END
     WHERE game_seconds IS NULL AND ended_reason = 'ended'
       AND duration_seconds IS NOT NULL AND duration_seconds BETWEEN 0 AND 300`,
  )
  .run().changes;
console.log(`game_seconds derived for ${n} historical match(es).`);
