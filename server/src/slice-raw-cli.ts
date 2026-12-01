// server/src/slice-raw-cli.ts
// ponytail: disposable tool for media recapture.
// Cuts the slice of ONE session raw (concatenated, no newlines — collector.ts writes byte by
// byte, framer.ts reassembles) that belongs to ONE match_guid, and returns NDJSON (one message
// per line) — the format simulator.ts already knows how to play (`split('\n')`). Reuses the
// real framer (the same class the collector uses in production) instead of reinventing the
// brace scanner. Doesn't need to be exact at the edges: the search for
// MatchCreated/MatchDestroyed is best-effort with a distance fallback, and the
// framer resyncs on its own if the slice cuts an object in half.
//
// Usage: tsx src/slice-raw-cli.ts <raw-file> <match-guid> <out.ndjson>
import fs from 'node:fs';
import { PRIVATE_FILE_MODE } from './private-fs.js';
import { sliceRaw } from './slice-raw.js';

const [rawPath, guid, outPath] = process.argv.slice(2);
if (!rawPath || !guid || !outPath) {
  console.error('usage: tsx src/slice-raw-cli.ts <raw-file> <match-guid> <out.ndjson>');
  process.exit(1);
}

const raw = fs.readFileSync(rawPath, 'utf8');
const slice = sliceRaw(raw, guid);
if (slice === null) {
  console.error(`guid ${guid} doesn't appear in ${rawPath}`);
  process.exit(1);
}

// the output is the real frames of a match — other players' nicks and platform ids included: owner-only when it is created
// (a file that already exists is rewritten and keeps the mode it has, like everything else — see private-fs.ts)
fs.writeFileSync(outPath, slice.messages.map((m) => JSON.stringify(m)).join('\n') + '\n', { encoding: 'utf8', mode: PRIVATE_FILE_MODE });
console.log(
  `[slice] ${slice.messages.length} messages, ${(slice.sliceChars / 1e6).toFixed(1)}MB slice → ${outPath}` +
    (slice.discards > 0
      ? ` — ${slice.discards} unterminated object(s) discarded (${slice.discardedChars} characters): the output is missing what followed ${slice.discards === 1 ? 'it' : 'each one'} inside the slice`
      : ''),
);
