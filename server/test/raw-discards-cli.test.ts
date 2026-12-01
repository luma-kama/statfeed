// server/test/raw-discards-cli.test.ts
// The CLIs are what a human runs and reads: the count of discarded raw objects has to reach THEIR output, not only the
// result object the library functions return (raw-discards.test.ts). Each CLI is run for real (tsx, a child process) against
// a disposable data folder — its own database, its own raws — so what is checked is the line the human actually sees.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_MAX_PENDING } from '../src/framer.js';

const SERVER = path.join(import.meta.dirname, '..');
const FRAME = (n: number): string => JSON.stringify({ Event: 'UpdateState', Data: JSON.stringify({ MatchGuid: 'G', Players: [], n }) });
const NEVER_CLOSES = `{"Event":"Never","Data":"${'x'.repeat(DEFAULT_MAX_PENDING + 100_000)}`;
const BROKEN = 'session-1700000100000.raw.json';
const CLEAN = 'session-1700000000000.raw.json';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-raw-discards-cli-'));
  fs.mkdirSync(path.join(dir, 'data', 'raw'), { recursive: true });
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Runs a CLI of server/src for real, with ONLY the disposable data folder in its environment. Returns stdout + stderr. */
function run(cli: string, args: string[] = []): string {
  const r = execFileSync(process.execPath, ['--import', 'tsx', path.join(SERVER, 'src', cli), ...args], {
    cwd: SERVER,
    encoding: 'utf8',
    timeout: 90_000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { HOME: os.homedir(), PATH: process.env.PATH ?? '', STATFEED_DATA_DIR: path.join(dir, 'data') },
  });
  return r;
}
const putRaw = (name: string, text: string): void => fs.writeFileSync(path.join(dir, 'data', 'raw', name), text);

// the summary line, whose wording the CLIs share through describeDiscards: the objects, the files, and the CHARACTERS thrown away
// (the whole unterminated tail, which here is the last thing in the raw)
const BROKEN_RE = BROKEN.replace(/\./g, '\\.');
const SUMMARY = new RegExp(
  `\\[raw\\] 1 unterminated raw object discarded in 1 file, ${NEVER_CLOSES.length} characters in all — ${BROKEN_RE} \\(1\\): ${NEVER_CLOSES.length} characters — `,
);

describe('the CLIs print the discards of the raws they read', () => {
  it('backfill:events', () => {
    putRaw(CLEAN, FRAME(1));
    putRaw(BROKEN, FRAME(2) + NEVER_CLOSES);
    expect(run('backfill-events.ts')).toMatch(SUMMARY);
  });

  it('backfill:touches', () => {
    putRaw(CLEAN, FRAME(1));
    putRaw(BROKEN, FRAME(2) + NEVER_CLOSES);
    expect(run('backfill-touches.ts')).toMatch(SUMMARY);
  });

  it('backfill:kickoffs', () => {
    putRaw(CLEAN, FRAME(1));
    putRaw(BROKEN, FRAME(2) + NEVER_CLOSES);
    expect(run('backfill-kickoffs.ts')).toMatch(SUMMARY);
  });

  it('backfill (the reclassification, dry run): the per-file line names the discards and the summary repeats them', () => {
    putRaw(CLEAN, FRAME(1));
    putRaw(BROKEN, FRAME(2) + NEVER_CLOSES);
    const out = run('backfill.ts');
    expect(out).toMatch(SUMMARY);
    const lines = out.split('\n');
    expect(lines.some((l) => l.includes(BROKEN) && new RegExp(`1 unterminated object\\(s\\) discarded, ${NEVER_CLOSES.length} characters`).test(l))).toBe(true);
    expect(lines.some((l) => l.includes(CLEAN) && /discarded/.test(l))).toBe(false);
  });

  it('with clean raws none of them prints a [raw] line', () => {
    putRaw(CLEAN, FRAME(1));
    putRaw(BROKEN, FRAME(2));
    for (const cli of ['backfill-events.ts', 'backfill-touches.ts', 'backfill-kickoffs.ts', 'backfill.ts']) {
      expect(run(cli), cli).not.toMatch(/\[raw\]/);
    }
  });

  // the output of the slice tool is the real frames of a match: owner-only when it is born, and a file that already exists keeps
  // the mode it has (it is rewritten, not re-moded). The children inherit the umask, so under 0 a plain write would be 0666.
  const sliceFrame = (n: number): string => `{"Event":"UpdateState","Data":"{\\"MatchGuid\\":\\"GUID-1\\",\\"n\\":${n}}"}`;
  function sliceUnderUmask0(rawFile: string, out: string): void {
    let before: number | undefined;
    try {
      before = process.umask(0);
    } catch {
      before = undefined; // a worker thread cannot change it
    }
    try {
      run('slice-raw-cli.ts', [rawFile, 'GUID-1', out]);
    } finally {
      if (before !== undefined) process.umask(before);
    }
  }
  it.skipIf(process.platform === 'win32')('slice-raw-cli: the output NDJSON is born 0600, even under the most permissive umask', () => {
    const raw = path.join(dir, 'in.raw.json');
    fs.writeFileSync(raw, sliceFrame(1) + sliceFrame(2));
    const out = path.join(dir, 'frames.ndjson');
    sliceUnderUmask0(raw, out);
    expect((fs.statSync(out).mode & 0o777).toString(8)).toBe('600');
    expect(fs.readFileSync(out, 'utf8').split('\n').filter(Boolean)).toHaveLength(2);
  });

  it.skipIf(process.platform === 'win32')('slice-raw-cli: an output file that already exists is rewritten and keeps the mode it has', () => {
    const raw = path.join(dir, 'in.raw.json');
    fs.writeFileSync(raw, sliceFrame(1) + sliceFrame(2));
    const out = path.join(dir, 'existing.ndjson');
    fs.writeFileSync(out, 'old content that is longer than nothing\n');
    fs.chmodSync(out, 0o644);
    sliceUnderUmask0(raw, out);
    expect((fs.statSync(out).mode & 0o777).toString(8)).toBe('644');
    expect(fs.readFileSync(out, 'utf8').split('\n').filter(Boolean)).toHaveLength(2); // the content is the new slice
  });

  it('slice-raw-cli: the closing line says how many objects were discarded inside the slice', () => {
    const withGuid = (n: number): string => `{"Event":"UpdateState","Data":"{\\"MatchGuid\\":\\"GUID-1\\",\\"n\\":${n}}"}`;
    const raw = path.join(dir, 'in.raw.json');
    fs.writeFileSync(raw, withGuid(1) + NEVER_CLOSES + withGuid(2));
    const out = run('slice-raw-cli.ts', [raw, 'GUID-1', path.join(dir, 'out.ndjson')]);
    // the unterminated object AND the frame behind it, to the end of the slice
    expect(out).toMatch(new RegExp(`\\[slice\\] 1 messages?, .*1 unterminated object\\(s\\) discarded \\(${NEVER_CLOSES.length + withGuid(2).length} characters\\)`));
    expect(fs.readFileSync(path.join(dir, 'out.ndjson'), 'utf8').split('\n').filter(Boolean)).toHaveLength(1);

    const clean = path.join(dir, 'clean.raw.json');
    fs.writeFileSync(clean, withGuid(1) + withGuid(2));
    expect(run('slice-raw-cli.ts', [clean, 'GUID-1', path.join(dir, 'out2.ndjson')])).not.toMatch(/discarded/);
  });
});
