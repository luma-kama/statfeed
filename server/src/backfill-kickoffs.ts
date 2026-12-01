// server/src/backfill-kickoffs.ts
// Populates stat_events(type='KickoffWon') from the raw logs (retroactive).
// Idempotent — safe to run as many times as you want. Usage: npm run backfill:kickoffs
import path from 'node:path';
import { abrirBancoPrincipal } from './banco.js';
import * as env from './env.js';
import { backfillKickoffs } from './kickoffs.js';
import { describeDiscards } from './raw-files.js';

const dataDir = env.dataDir();
const rawDir = path.join(dataDir, 'raw');
const db = abrirBancoPrincipal(dataDir);

console.log('extracting kickoffs from', rawDir);
const r = backfillKickoffs(db, rawDir);
// `preserved` (partial raw, criterion D) disappears from the log without this —
// a run that preserves everything used to print just "0 kickoffs in 0 matches", same as
// a run that found nothing to do.
console.log(`done: ${r.kickoffs} kickoffs in ${r.matches} matches.${r.preserved ? ` (${r.preserved} preserved — partial raw)` : ''}`);
const descartes = describeDiscards(r.discards ?? []);
if (descartes) console.log(`[raw] ${descartes}`);
