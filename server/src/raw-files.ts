// server/src/raw-files.ts
// Transparent reading of the raws: accepts both `.raw.json` (text) and
// `.raw.json.gz` (compressed by raw:compress). Consumers (backfill,
// events-rebuild, touches) don't need to know which of the two it is — they just ask
// for the already-framed messages.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { StringDecoder } from 'node:string_decoder';
import type { Db } from './db.js';
import { F } from './fields.js';
import { DEFAULT_MAX_PENDING, JsonStreamFramer } from './framer.js';

/** Lists the raw files in a directory (names, not full paths). */
export function listRawFiles(rawDir: string): string[] {
  return fs.readdirSync(rawDir).filter((f) => f.endsWith('.raw.json') || f.endsWith('.raw.json.gz'));
}

// decoding chunk: well under V8's string limit (~512MB), large enough to
// not needlessly fragment messages (the framer reframes them anyway)
const DECODE_CHUNK = 64 * 1024 * 1024;

/** What reading one raw gives: its messages, and what the framer had to throw away. */
export interface RawRead {
  msgs: unknown[];
  /** how many unterminated objects the framer discarded */
  discards: number;
  /**
   * how many characters those discards threw away in all: each one runs from the unterminated object to the END of the block
   * being read (see `readRawFile`), so this is the size of the hole in this pass, not the size of one object
   */
  discardedChars: number;
}

/** The discards of one file, as a summary carries them (only files with at least one). */
export interface RawDiscard {
  file: string;
  count: number;
  /** the characters thrown away in the file, all its discards together */
  chars: number;
}

/**
 * Reads a raw (by file name inside rawDir) and returns the already-framed JSON
 * messages, decompressing if it's .gz. Decodes in CHUNKS via the incremental framer:
 * materializing the whole file as ONE string blew up with ERR_STRING_TOO_LONG on a .gz
 * from a long session (>512MB decompressed). StringDecoder holds onto a multi-byte
 * character cut at the chunk boundary — a player nickname doesn't turn into U+FFFD.
 *
 * The framer has a ceiling on an object that never closes (framer.ts): what follows such an object, up to the end of
 * the chunk, is swallowed into it and thrown away. That is counted here (`discards`, and `discardedChars` for how much) and
 * said in the log WITH the file name; the consumers carry both to the summary of the backfill or the rebuild. The raw keeps
 * every byte.
 */
export function readRawFile(rawDir: string, file: string): RawRead {
  const buf = fs.readFileSync(path.join(rawDir, file));
  const data = file.endsWith('.gz') ? zlib.gunzipSync(buf) : buf;
  let discards = 0;
  let discardedChars = 0;
  const framer = new JsonStreamFramer({
    onOverflow: (discarded) => {
      discards += 1;
      discardedChars += discarded;
      // never the content: it is a game frame, with nicks in it
      console.warn(
        `[statfeed] raw ${file}: discarded ${discarded} characters, from a JSON object that never closed (ceiling ${DEFAULT_MAX_PENDING}) to the end of the block being read; reading goes on with the next block`,
      );
    },
  });
  const dec = new StringDecoder('utf8');
  const out: unknown[] = [];
  // loop, NEVER spread: `out.push(...msgs)` expands each message as a call
  // argument, and V8 blows up around ~130k args — a dense chunk of small messages
  // used to exceed that (finding 1.1 from the SFS-2.1 batch QA, reproduced with a synthetic raw)
  const drain = (msgs: unknown[]): void => {
    for (const m of msgs) out.push(m);
  };
  for (let i = 0; i < data.length; i += DECODE_CHUNK) {
    drain(framer.push(dec.write(data.subarray(i, Math.min(i + DECODE_CHUNK, data.length)))));
  }
  drain(framer.push(dec.end()));
  return { msgs: out, discards, discardedChars };
}

/** The messages of a raw, without the count (the original signature; most callers only want these). */
export function readRawMessages(rawDir: string, file: string): unknown[] {
  return readRawFile(rawDir, file).msgs;
}

/**
 * ONE line for the summary of a backfill or a rebuild, or `null` when nothing was discarded: how many objects, in how many
 * files, which ones, and how many characters were thrown away. It says what the loss is — the raw still has every byte, but
 * THIS pass is missing everything from each unterminated object to the END of the block it was reading (the framer judges the
 * unclosed tail once per block, of up to 64 MiB, and drops all of it), not just one object's worth. A file smaller than a block
 * is a single block: the loss runs to its end.
 */
export function describeDiscards(discards: readonly RawDiscard[]): string | null {
  if (discards.length === 0) return null;
  const total = discards.reduce((n, d) => n + d.count, 0);
  const chars = discards.reduce((n, d) => n + d.chars, 0);
  const files = discards.map((d) => `${d.file} (${d.count}): ${d.chars} characters`).join(', ');
  return (
    `${total} unterminated raw object${total === 1 ? '' : 's'} discarded in ${discards.length} file${discards.length === 1 ? '' : 's'}, ` +
    `${chars} characters in all — ${files} — ` +
    'the raw still has every byte, but everything from each unterminated object to the END of the block being read ' +
    `(blocks are up to ${DECODE_CHUNK / (1024 * 1024)} MiB; a smaller file is one block) is missing from this pass`
  );
}

// ── Capture guard ──────────────────────────────────────────────────────────────
// Two copies of
// Statfeed reading the same game record the SAME match into two raws that COEXIST in
// time (the plugin sends the stream to every TCP client), and the five consumers used
// to ingest both copies: 4 matches with every stat_event and every ball_touch doubled.
// The guard lives here because this is where all five pass through — one per consumer
// would mean 5 diffs and 4 chances to forget the next one.
//
// The rule looks at the CAPTURE, never at the data, and is therefore structurally unable
// to eat a legitimate event: it never compares events. Content-based dedupe was
// REJECTED with numbers — it would have erased 360 legitimate
// CrossbarHits across 94 clean matches.

const NOME_SESSAO = /^session-(\d+)\.raw\.json(?:\.gz)?$/;

interface Janela {
  ini: number;
  /** null = unknown end; see JANELA_MAX_MS. */
  fim: number | null;
}

// A capture session is a game session: it lasts hours, never days. When the end comes
// from mtime (an estimate, not an observed fact) and the window comes out larger than this,
// the mtime isn't the end of the capture — it's the time someone copied/restored the file
// without preserving the date. Treating that as the REAL end inflates the window up to today
// and makes the file swallow every legitimate split that comes after, which is the only
// expensive mistake here (the other side is the status quo). Without a trustworthy end,
// the guard stays out of it.
const JANELA_MAX_MS = 48 * 60 * 60 * 1000;

/**
 * Each raw's capture window, in epoch ms. Start = the epoch from the file's own name
 * (`session-<epoch>.raw.json`, stamped at `createWriteStream`). End = the session's
 * `disconnected_at`, with the file's **mtime** as a fallback for one that died without
 * closing cleanly (power outage, process killed) — which today covers every orphaned raw
 * on record. That fallback is exactly what `compressOne`'s `utimes` call
 * protects: without it, compressing an orphan would swap the capture's end for the
 * compression time.
 *
 * A file whose name doesn't match the pattern stays OUTSIDE the guard (window not
 * comparable) — it passes through whole, as before.
 */
function janelasDeCaptura(db: Db, rawDir: string, files: string[]): Map<string, Janela> {
  const fimDaSessao = new Map<string, number>();
  const rows = db
    .prepare(
      'SELECT raw_log_path AS p, disconnected_at AS fim FROM sessions WHERE disconnected_at IS NOT NULL AND raw_log_path IS NOT NULL',
    )
    .all() as { p: string; fim: string }[];
  for (const { p, fim } of rows) {
    const t = Date.parse(fim);
    if (!Number.isNaN(t)) fimDaSessao.set(path.basename(p), t);
  }
  const out = new Map<string, Janela>();
  for (const file of files) {
    const m = NOME_SESSAO.exec(file);
    if (!m) continue;
    const ini = Number(m[1]);
    // the database stores the `.raw.json` path; on disk the file may already be `.gz`
    const observado = fimDaSessao.get(file.replace(/.gz$/, ''));
    if (observado !== undefined) {
      out.set(file, { ini, fim: Math.max(ini, observado) });
      continue;
    }
    const mtime = fs.statSync(path.join(rawDir, file)).mtimeMs;
    out.set(file, { ini, fim: mtime >= ini && mtime - ini <= JANELA_MAX_MS ? mtime : null });
  }
  return out;
}

/**
 * Walks the raws in chronological order, yielding each one's messages already stripped
 * of matches that file only has because it's a CONCURRENT capture of another one.
 *
 * Rule: each `match_guid` is adopted by the first file that presents it; a later file
 * only **continues** that match if its window starts after the owner's window ends
 * (a real sequential reconnect, which is how m10 spreads across seven files). An
 * overlapping window = concurrent capture ⇒ the guid is ignored there.
 *
 * Replaces the `listRawFiles(...).sort()` + `readRawMessages(...)` pair in consumers:
 * they change the call, not the logic.
 */
export function* eachRawFile(db: Db, rawDir: string): Generator<{ file: string; msgs: unknown[]; discards: number; discardedChars: number }> {
  const files = listRawFiles(rawDir).sort(); // name = epoch ms = chronological order
  const janelas = janelasDeCaptura(db, rawDir, files);
  const donoAte = new Map<string, number>(); // guid -> end of the owner's window

  for (const file of files) {
    const { msgs, discards, discardedChars } = readRawFile(rawDir, file);
    const janela = janelas.get(file);
    if (janela === undefined) {
      yield { file, msgs, discards, discardedChars };
      continue;
    }
    // decision per (file, guid), made the 1st time the guid shows up here — adoption
    // can only happen once per file
    const decidido = new Map<string, boolean>();
    const aceita = (guid: string): boolean => {
      const jaDecidido = decidido.get(guid);
      if (jaDecidido !== undefined) return jaDecidido;
      const ate = donoAte.get(guid);
      // `>=` and not `>`: touching boundaries count as sequential. This isn't a
      // knife-edge decision — a real split starts 1-2s after the end (the collector's
      // retryMs), while a concurrent capture lands MINUTES inside the owner's window.
      const ok = ate === undefined || janela.ini >= ate;
      // unknown end ⇒ this file doesn't claim any window: whoever comes next
      // passes through and becomes the owner, exactly as before the guard existed
      if (ok) donoAte.set(guid, janela.fim ?? -Infinity);
      decidido.set(guid, ok);
      return ok;
    };

    // same reasoning as the collector's `SIM-` quarantine: a blocked guid takes along the
    // frames that don't carry MatchGuid (StatfeedEvent, GoalScored, MatchDestroyed...) —
    // they belong to the same match, they just don't carry the field. Every consumer
    // already handles this with "last guid seen"; here it's the same math, one level up.
    let atual: string | null = null;
    const out: unknown[] = [];
    for (const msg of msgs) {
      const guid = F.matchGuid(F.eventData(msg));
      if (guid !== undefined) atual = guid;
      if (atual !== null && !aceita(atual)) continue;
      out.push(msg);
    }
    yield { file, msgs: out, discards, discardedChars };
  }
}
