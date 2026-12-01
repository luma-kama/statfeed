// server/src/raw-compress-cli.ts
// Usage:  npm run raw:compress            (dry run, writes nothing)
//         npm run raw:compress -- --apply (applies, with a byte-by-byte check before removing)
import path from 'node:path';
import { abrirBancoPrincipal } from './banco.js';
import * as env from './env.js';
import { eligibleFiles, compressOne } from './raw-compress.js';

const dataDir = env.dataDir();
const apply = process.argv.includes('--apply');

const db = abrirBancoPrincipal(dataDir);
const rawDir = path.join(dataDir, 'raw');

const files = eligibleFiles(db, rawDir);
console.log(`${files.length} eligible closed-session raw(s) in ${rawDir}`);

let before = 0;
let after = 0;
for (const file of files) {
  try {
    const r = await compressOne(rawDir, file, apply);
    before += r.before;
    after += r.after;
    const pct = r.before > 0 ? (100 * (1 - r.after / r.before)).toFixed(1) : '0.0';
    console.log(`  ${r.file}: ${r.before} -> ${r.after} bytes (-${pct}%)`);
  } catch (err) {
    console.error(`  ${file}: ERROR — ${(err as Error).message}`);
  }
}

if (before > 0) {
  const pct = (100 * (1 - after / before)).toFixed(1);
  console.log(`\ntotal: ${before} -> ${after} bytes (-${pct}%)`);
}
if (!apply) {
  console.log('\nDRY RUN — nothing was written. Run with --apply to apply.');
}
