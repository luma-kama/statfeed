// server/src/backfill-events.ts
// CLI: rebuilds stat_events from the raws with Statfeed Score context. Idempotent.
// Usage: npm run backfill:events -w server
import path from 'node:path';
import { abrirBancoPrincipal } from './banco.js';
import * as env from './env.js';
import { rebuildEvents } from './events-rebuild.js';
import { describeDiscards } from './raw-files.js';

const dataDir = env.dataDir();
const db = abrirBancoPrincipal(dataDir);
const r = rebuildEvents(db, path.join(dataDir, 'raw'));
console.log(`stat_events rebuilt: ${r.events} events in ${r.matches} matches`);
if (r.residues > 0) {
  console.log(`[score-delta] ${r.residues} Score residue(s) not decomposed into CLEAR/CENTER (§3.4 — health signal, not an event)`);
}
if (r.preserved > 0) {
  console.log(`${r.preserved} match(es) with partial raw preserved — neither wiped nor reinserted (raw doesn't cover the start of the match)`);
}
const descartes = describeDiscards(r.discards ?? []);
if (descartes) console.log(`[raw] ${descartes}`);
