// server/test/raw-discards.test.ts
// The framer has a ceiling on an object that never closes (see framer.ts), and the REPROCESSING of the raws (backfill,
// rebuild, touches, kickoffs, the slice tool) reads through it too. A discard used to come out only as a console.warn in the
// middle of the output; now every consumer carries the count PER FILE to its summary, so a rebuild that skipped a stretch of
// a raw says so where the human reads the result. The raw still has every byte: only this pass lost that stretch.
//
// The stretch is NOT one object's worth: the framer judges the unclosed tail once per block it is fed (64 MiB for a raw), and
// drops all of it — the unterminated object AND every good frame after it up to the end of the block. The summary says so,
// with the number of characters thrown away (`RawDiscard.chars`), so that nobody reads "1 object" as a small loss.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planReclassify } from '../src/backfill.js';
import { openDb } from '../src/db.js';
import { rebuildEvents } from '../src/events-rebuild.js';
import { DEFAULT_MAX_PENDING } from '../src/framer.js';
import { backfillKickoffs } from '../src/kickoffs.js';
import { describeDiscards, eachRawFile, readRawFile, readRawMessages } from '../src/raw-files.js';
import { sliceRaw } from '../src/slice-raw.js';
import { backfillTouches } from '../src/touches.js';

const FRAME = (n: number): string => JSON.stringify({ Event: 'UpdateState', Data: JSON.stringify({ MatchGuid: 'G', Players: [], n }) });
/** An object that opens and never closes, longer than the framer's ceiling: everything after it is swallowed. */
const NEVER_CLOSES = `{"Event":"Never","Data":"${'x'.repeat(DEFAULT_MAX_PENDING + 100_000)}`;

let dir: string;
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-raw-discards-'));
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

const put = (name: string, text: string): void => fs.writeFileSync(path.join(dir, name), text);
const CLEAN = 'session-1700000000000.raw.json';
const BROKEN = 'session-1700000100000.raw.json';

describe('readRawFile / readRawMessages', () => {
  it('counts how many unterminated objects the framer threw away in the file, and keeps what came before', () => {
    put(BROKEN, FRAME(1) + NEVER_CLOSES);
    const r = readRawFile(dir, BROKEN);
    expect(r.discards).toBe(1);
    expect(r.discardedChars).toBe(NEVER_CLOSES.length); // the whole unterminated tail, to the end of the block
    expect(r.msgs).toHaveLength(1);
    expect(readRawMessages(dir, BROKEN)).toEqual(r.msgs); // the old function is the same read, minus the count
  });

  it('the loss is everything AFTER the unterminated object in the block too: the good frames behind it go, and the characters say how much', () => {
    put(BROKEN, FRAME(1) + NEVER_CLOSES + FRAME(2) + FRAME(3));
    const r = readRawFile(dir, BROKEN);
    expect(r.discards).toBe(1);
    expect(r.msgs).toHaveLength(1); // frames 2 and 3 were swallowed into the object that never closed
    expect(r.discardedChars).toBe(NEVER_CLOSES.length + FRAME(2).length + FRAME(3).length);
  });

  it('a clean raw has no discards', () => {
    put(CLEAN, FRAME(1) + FRAME(2));
    expect(readRawFile(dir, CLEAN)).toMatchObject({ discards: 0, discardedChars: 0 });
    expect(readRawFile(dir, CLEAN).msgs).toHaveLength(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it('the warning in the log names the FILE (the generic framer line does not know it) and never prints the content', () => {
    put(BROKEN, FRAME(1) + NEVER_CLOSES);
    readRawFile(dir, BROKEN);
    expect(warn).toHaveBeenCalledTimes(1);
    const text = warn.mock.calls.flat().join(' ');
    expect(text).toContain(BROKEN);
    expect(text).toMatch(/to the end of the block being read/); // not "up to the ceiling": the loss runs to the end of the block
    expect(text).not.toContain('xxxxxxxx');
  });
});

describe('describeDiscards — the line a summary prints', () => {
  it('is null when nothing was discarded', () => {
    expect(describeDiscards([])).toBeNull();
  });
  it('says the total, the files and the per-file counts, and that the raw still has the bytes', () => {
    const line = describeDiscards([
      { file: 'a.raw.json', count: 2, chars: 1_100_000 },
      { file: 'b.raw.json.gz', count: 1, chars: 200_500 },
    ])!;
    expect(line).toContain('3 ');
    expect(line).toContain('2 file');
    expect(line).toContain('a.raw.json (2)');
    expect(line).toContain('b.raw.json.gz (1)');
    expect(line).toMatch(/raw still has/);
  });
  it('prints the characters thrown away — per file and in all — and says the loss runs to the END of the block, not to the ceiling', () => {
    const line = describeDiscards([
      { file: 'a.raw.json', count: 2, chars: 1_100_000 },
      { file: 'b.raw.json.gz', count: 1, chars: 200_500 },
    ])!;
    expect(line).toContain('1300500 characters in all');
    expect(line).toContain('a.raw.json (2): 1100000 characters');
    expect(line).toContain('b.raw.json.gz (1): 200500 characters');
    expect(line).toMatch(/everything from each unterminated object to the END of the block being read/);
    expect(line).toContain('blocks are up to 64 MiB; a smaller file is one block');
    expect(line).not.toMatch(/framer's ceiling/); // the old text promised a loss "up to the ceiling"
    expect(describeDiscards([{ file: 'c.raw.json', count: 1, chars: 7 }])).toMatch(/^1 unterminated raw object discarded in 1 file, 7 characters in all — c\.raw\.json \(1\): 7 characters — /);
  });
});

describe('eachRawFile — the discards of each file', () => {
  it('yields them per file, in file order, and 0 for a clean one', () => {
    put(CLEAN, FRAME(1));
    put(BROKEN, FRAME(2) + NEVER_CLOSES);
    const db = openDb(':memory:');
    const lidos = [...eachRawFile(db, dir)].map((l) => ({ file: l.file, discards: l.discards, chars: l.discardedChars, n: l.msgs.length }));
    expect(lidos).toEqual([
      { file: CLEAN, discards: 0, chars: 0, n: 1 },
      { file: BROKEN, discards: 1, chars: NEVER_CLOSES.length, n: 1 },
    ]);
  });
});

describe('eachRawFile — a raw whose name is not a session\'s (outside the capture guard) carries its discards too', () => {
  it('yields them as well', () => {
    put('legacy.raw.json', FRAME(1) + NEVER_CLOSES);
    const db = openDb(':memory:');
    const lidos = [...eachRawFile(db, dir)].map((l) => ({ file: l.file, discards: l.discards, chars: l.discardedChars, n: l.msgs.length }));
    expect(lidos).toEqual([{ file: 'legacy.raw.json', discards: 1, chars: NEVER_CLOSES.length, n: 1 }]);
  });
});

describe('the summaries of the reprocessing consumers carry the discards per file', () => {
  const discards = [{ file: BROKEN, count: 1, chars: NEVER_CLOSES.length }];

  it('rebuildEvents (backfill:events): result.discards, and no key at all when there were none (the old shape)', () => {
    const db = openDb(':memory:');
    put(CLEAN, FRAME(1));
    expect(rebuildEvents(db, dir)).toEqual({ matches: 0, events: 0, residues: 0, preserved: 0 });
    put(BROKEN, FRAME(2) + NEVER_CLOSES);
    expect(rebuildEvents(db, dir)).toMatchObject({ discards });
  });

  it('backfillTouches (backfill:touches)', () => {
    const db = openDb(':memory:');
    put(CLEAN, FRAME(1));
    expect(backfillTouches(db, dir)).toEqual({ matches: 0, touches: 0 });
    put(BROKEN, FRAME(2) + NEVER_CLOSES);
    expect(backfillTouches(db, dir)).toMatchObject({ discards });
  });

  it('backfillKickoffs (backfill:kickoffs)', () => {
    const db = openDb(':memory:');
    put(CLEAN, FRAME(1));
    expect(backfillKickoffs(db, dir)).toEqual({ matches: 0, kickoffs: 0 });
    put(BROKEN, FRAME(2) + NEVER_CLOSES);
    expect(backfillKickoffs(db, dir)).toMatchObject({ discards });
  });

  it('planReclassify (backfill): plan.discards, and the per-file line in the log names them too', () => {
    const db = openDb(':memory:');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    put(CLEAN, FRAME(1));
    expect(planReclassify(db, dir).discards).toBeUndefined();
    log.mockClear();
    put(BROKEN, FRAME(2) + NEVER_CLOSES);
    const plan = planReclassify(db, dir);
    expect(plan.discards).toEqual(discards);
    const lines = log.mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.includes(BROKEN) && /discard/.test(l))).toBe(true);
    expect(lines.some((l) => l.includes(CLEAN) && /discard/.test(l))).toBe(false);
  });
});

describe('sliceRaw (the slice-raw tool)', () => {
  // in the raw bytes the guid quotes are ESCAPED (the Data field is double-encoded JSON)
  const withGuid = (guid: string, n: number): string => `{"Event":"UpdateState","Data":"{\\"MatchGuid\\":\\"${guid}\\",\\"n\\":${n}}"}`;

  it('cuts the match and reports no discards on a clean raw', () => {
    const slice = sliceRaw(withGuid('GUID-1', 1) + withGuid('GUID-1', 2), 'GUID-1');
    expect(slice).not.toBeNull();
    expect(slice!.messages).toHaveLength(2);
    expect(slice!.discards).toBe(0);
    expect(slice!.discardedChars).toBe(0);
  });

  it('counts the unterminated object the framer threw away inside the slice, and keeps the frames before it', () => {
    const raw = withGuid('GUID-1', 1) + NEVER_CLOSES + withGuid('GUID-1', 2);
    const slice = sliceRaw(raw, 'GUID-1');
    expect(slice).not.toBeNull();
    expect(slice!.discards).toBe(1);
    expect(slice!.messages).toHaveLength(1);
    // the unterminated object AND the frame behind it, to the end of the slice
    expect(slice!.discardedChars).toBe(NEVER_CLOSES.length + withGuid('GUID-1', 2).length);
  });

  it('a guid that is not in the raw → null (the tool says so and exits)', () => {
    expect(sliceRaw(withGuid('GUID-1', 1), 'NOT-THERE')).toBeNull();
  });
});
