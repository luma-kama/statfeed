// server/src/backfill-sfs-version.ts
// Stamps the current SFS_VERSION on closed matches that predate this ticket, escalated to
// blocking. Idempotent: only touches sfs_version IS NULL.
// --recompute re-stamps ALL closed matches with the current version — symmetric to
// backfill-sfs-nota.ts's --recompute. Run BEFORE that one.
// Usage: npm run backfill:sfs-version -w server [-- --recompute]
import { abrirBancoPrincipal } from './banco.js';
import { backfillSfsVersion } from './db.js';
import * as env from './env.js';
import { SFS_VERSION } from './statfeed-score-config.js';

const dataDir = env.dataDir();
const db = abrirBancoPrincipal(dataDir);
const recompute = process.argv.includes('--recompute');
const n = backfillSfsVersion(db, SFS_VERSION, recompute);
console.log(`sfs_version stamped (${SFS_VERSION}) on ${n} historical match(es)${recompute ? ' (recompute — ALL closed matches)' : ''}.`);
