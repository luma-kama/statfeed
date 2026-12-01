// server/src/fixture-clean-cli.ts
// Usage:  npm run fixture:clean                       (dry run, writes nothing)
//         npm run fixture:clean -- --apply             (applies, in one transaction)
//         npm run fixture:clean -- --db=path/db.db     (targets a COPY — never real production)
//         npm run fixture:clean -- --guid-prefix=SIM-  (default; rarely needs changing)
//
// Opens the database directly (skipping db.ts's SCHEMA/migrate on purpose): dry-run and
// apply only touch exactly the tables this file touches — no migration side effect mixing
// into the "only the target match disappears" promise apply makes.
import Database from 'better-sqlite3';
import { caminhoBancoPrincipal } from './banco.js';
import * as env from './env.js';
import { planFixtureClean, applyFixtureClean } from './fixture-clean.js';

const apply = process.argv.includes('--apply');
const dbArg = process.argv.find((a) => a.startsWith('--db='));
// Without `--db=`, the path comes from the helper, not a hardcoded literal: in a folder
// that hasn't been migrated yet, a `statfeed.db` hardcoded here would open an EMPTY
// database and `--apply` would report "nothing to clean" — a lie nobody checks. The
// helper migrates or aborts, it never makes things up.
const dbPath = dbArg ? dbArg.slice('--db='.length) : caminhoBancoPrincipal(env.dataDir());
const guidPrefix = process.argv.find((a) => a.startsWith('--guid-prefix='))?.slice('--guid-prefix='.length) || 'SIM-';

const db = new Database(dbPath, { readonly: !apply });

console.log(`database: ${dbPath}`);
console.log(`fixture guid prefix: "${guidPrefix}"`);

const plan = apply ? applyFixtureClean(db, guidPrefix) : planFixtureClean(db, guidPrefix);

if (plan.matches.length === 0) {
  console.log('\nno match with that guid prefix — nothing to clean.');
} else {
  console.log(`\n${apply ? 'deleted' : 'would delete'}: ${plan.matches.length} match(es)`);
  for (const m of plan.matches) console.log(`  match_id=${m.id} guid=${m.matchGuid} started_at=${m.startedAt}`);
  console.log(`  match_players: ${plan.matchPlayers}`);
  console.log(`  stat_events: ${plan.statEvents}`);
  console.log(`  ball_touches: ${plan.ballTouches}`);
  if (plan.tournamentPointers > 0) {
    console.log(`  tournament_runs.last_signaled_match_id cleared (not deleted): ${plan.tournamentPointers}`);
  }
}

if (!apply) {
  console.log('\nDRY RUN — nothing was written. Run with --apply to apply (NEVER directly on production).');
}
