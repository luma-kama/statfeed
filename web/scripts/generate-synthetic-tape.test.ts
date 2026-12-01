// web/scripts/generate-synthetic-tape.test.ts - the synthetic tape generator still writes the tape it always wrote.
//
// The script was renamed (it had a Portuguese file name) and its local names translated; this holds the output: a valid NDJSON tape
// in the contract format, the same bytes on every run (the `now` is fixed), the scenes in the narrative order, and the long idle
// wait on the LAST line. The script reads its argument and writes the file at load time, so each case loads it fresh.
//
// It is loaded through Vitest on purpose: the HUD modules it imports pull in `.css` files (fixtures.ts -> Podium.tsx -> podium.css),
// which Vite handles and plain Node does not, so a run of the script itself under `npx tsx` stops at the first stylesheet today.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const realArgv = process.argv;
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'statfeed-tape-'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  process.argv = realArgv;
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

/** Runs the script with these CLI arguments (after the script name). */
async function run(...args: string[]): Promise<void> {
  process.argv = [realArgv[0], 'generate-synthetic-tape', ...args];
  vi.resetModules();
  await import('./generate-synthetic-tape');
}

async function tape(name: string): Promise<string> {
  const out = join(dir, name);
  await run(out);
  return readFileSync(out, 'utf8');
}

describe('generate-synthetic-tape', () => {
  it('writes one JSON object per line, {dt, msg}, and reports how many in the file it wrote', async () => {
    const out = join(dir, 'tape.ndjson');
    await run(out);
    const text = readFileSync(out, 'utf8');
    expect(text.endsWith('\n')).toBe(true);
    const lines = text.trimEnd().split('\n');
    expect(lines.length).toBeGreaterThan(20);
    for (const line of lines) {
      const entry = JSON.parse(line);
      expect(Object.keys(entry).sort()).toEqual(['dt', 'msg']);
      expect(Number.isInteger(entry.dt) && entry.dt >= 0).toBe(true);
      expect(typeof entry.msg.type).toBe('string');
    }
    expect(console.log).toHaveBeenCalledWith(`${lines.length} lines in ${out}`);
  });

  it('starts at dt 0 with the intro, and ends with the long idle wait on the last line', async () => {
    const lines = (await tape('a.ndjson')).trimEnd().split('\n').map((l) => JSON.parse(l));
    expect(lines[0]).toMatchObject({ dt: 0, msg: { type: 'phase', phase: 'intro' } });
    expect(lines.at(-1)).toEqual({ dt: 90_000, msg: { type: 'phase', phase: 'idle' } });
    // 90 s of waiting happens exactly once, at the end: the player cuts it at its 15 s cap
    expect(lines.filter((l) => l.dt === 90_000)).toHaveLength(1);
  });

  it('keeps its pace: 250 ms between messages, 2 s between scenes, a 90 s wait at the end - and no other gap', async () => {
    const gaps = (await tape('pace.ndjson')).trimEnd().split('\n').map((l) => JSON.parse(l).dt);
    expect([...new Set<number>(gaps)].sort((a, b) => a - b)).toEqual([0, 250, 2_000, 90_000]);
    expect(gaps.filter((dt) => dt === 0)).toHaveLength(1); // only the very first message starts at 0
    expect(gaps.filter((dt) => dt === 2_000)).toHaveLength(4); // one breather before each of the four scenes after the first
  });

  it('is deterministic: the same command writes the same bytes', async () => {
    expect(await tape('one.ndjson')).toBe(await tape('two.ndjson'));
  });

  it('runs the scenes in the narrative order: intro, live, goal replay, the match ending, then the menu', async () => {
    const msgs = (await tape('order.ndjson')).trimEnd().split('\n').map((l) => JSON.parse(l).msg);
    const at = (found: (m: { type: string; phase?: string }) => boolean): number => msgs.findIndex(found);
    const order = [
      at((m) => m.phase === 'intro'),
      at((m) => m.phase === 'live'),
      at((m) => m.phase === 'goal_replay'),
      at((m) => m.type === 'match-ended'),
      at((m) => m.phase === 'idle'),
    ];
    expect(order.every((i) => i >= 0), 'a scene is missing from the tape').toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('without an output file it stops and names itself by its current file name', async () => {
    await expect(run()).rejects.toThrow('usage: npx tsx web/scripts/generate-synthetic-tape.ts <output.ndjson>');
  });
});
