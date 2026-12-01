// server/src/backfill-touches.ts
// Populates ball_touches from the raw logs (retroactive). Idempotent — safe to
// run as many times as you want. Usage: npm run backfill:touches
import path from 'node:path';
import { abrirBancoPrincipal } from './banco.js';
import * as env from './env.js';
import { describeDiscards } from './raw-files.js';
import { backfillTouches } from './touches.js';

const dataDir = env.dataDir();
const rawDir = path.join(dataDir, 'raw');
const db = abrirBancoPrincipal(dataDir);

console.log('extracting touches from', rawDir);
const r = backfillTouches(db, rawDir);
console.log(`done: ${r.touches} touches in ${r.matches} matches.`);
if (r.preserved) {
  console.log(`${r.preserved} match(es) with partial raw preserved — neither wiped nor reinserted (raw doesn't cover the start of the match)`);
}
const descartes = describeDiscards(r.discards ?? []);
if (descartes) console.log(`[raw] ${descartes}`);
