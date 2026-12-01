// server/test/play-fixture.ts
// Plays an NDJSON fixture through the REAL path (TCP socket -> Collector -> Recorder) with an
// injected clock, and returns what the HUD would have seen. Shared by the live-fixture tests.
import net from 'node:net';
import { vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Collector } from '../src/collector.js';
import { openDb, type Db } from '../src/db.js';
import { Recorder } from '../src/recorder.js';
import { addProfile } from '../src/owner.js';
import { DEFAULT_DELAY_MS } from '../src/simulator.js';

/** The simulator's default cadence (`SIM_DELAY_MS` absent). */
export const SIM_DEFAULT_DELAY_MS = DEFAULT_DELAY_MS;

export interface LiveSnapshot {
  phase: string;
  /** The live rating of the Owner's titular in the open match; null while nobody confirmed is playing it. */
  myRating: number | null;
  players: { primaryId?: string; name?: string; team?: number; boost?: number | null }[];
  score: [number, number];
  ballSpeed: number | null;
}

export interface FixtureTrace {
  db: Db;
  /** Phase transitions the recorder emitted, in order. */
  phases: string[];
  /** Interleaved 'phase:<x>' / 'goal' / 'live:<phase>' markers, in emission order. */
  timeline: string[];
  /** The first `live` snapshot of each phase. */
  firstLive: Record<string, LiveSnapshot>;
  /** The very first `live` snapshot of the fixture (any phase); null if none was emitted. */
  first: LiveSnapshot | null;
  /** Number of messages (lines) in the fixture. */
  lineCount: number;
  /** Highest `ballSpeed` seen in any `live` snapshot (km/h). */
  maxBallSpeed: number;
  /** Every `console.warn` the pipeline printed while the fixture played (e.g. "undecomposed residue"). */
  warnings: string[];
  /** `impact` of every goal in the last `goal` message's history (null = the replay echo never stamped it). */
  goalImpacts: ({ x: number; y: number; z: number } | null)[];
  /** Fixture line index of the first MatchCreated and of the MatchEnded. */
  matchCreatedLine: number;
  matchEndedLine: number;
  /** Every `reencontro` (reunion) card the recorder emitted while the fixture (not the warm-up) played. */
  reencontros: { primaryId: string; name: string }[];
}

/** A short pass played BEFORE the fixture, then the profile is confirmed (what `POST /api/me` does), then the fixture. */
export interface Warmup {
  file: string;
  /** The `primaryId` confirmed as the Owner between the two passes. */
  ownerId: string;
}

export async function playFixture(
  file: string,
  delayMs = SIM_DEFAULT_DELAY_MS,
  warmup?: Warmup,
): Promise<FixtureTrace> {
  const readLines = (f: string): string[] => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
  const lines = readLines(file);
  const names = lines.map((l) => (JSON.parse(l) as { event: string }).event);

  // Injected clock: message i is "received" at t0 + i * delayMs, exactly what the simulator does,
  // so the match's wall-clock duration is lines x delay with no sleeping.
  const t0 = Date.parse('2026-01-01T00:00:00.000Z');
  let handled = 0;
  const db = openDb(':memory:');
  const recorder = new Recorder(db, () => new Date(t0 + Math.max(0, handled - 1) * delayMs).toISOString());
  const trace: FixtureTrace = {
    db,
    phases: [],
    timeline: [],
    firstLive: {},
    first: null,
    lineCount: lines.length,
    maxBallSpeed: 0,
    goalImpacts: [],
    warnings: [],
    matchCreatedLine: names.indexOf('MatchCreated'),
    matchEndedLine: names.indexOf('MatchEnded'),
    reencontros: [],
  };
  // the trace is the fixture's, not the warm-up's: it only records once the fixture itself is playing
  let recording = false;
  let done: () => void = () => {};
  recorder.on('phase', (m: { phase: string }) => {
    if (recording) {
      trace.phases.push(m.phase);
      trace.timeline.push(`phase:${m.phase}`);
    }
    if (m.phase === 'idle') done();
  });
  recorder.on('goal', (m: { history: { impact: { x: number; y: number; z: number } | null }[] }) => {
    if (!recording) return;
    trace.goalImpacts = m.history.map((g) => g.impact);
    if (!trace.timeline.includes('goal')) trace.timeline.push('goal');
  });
  recorder.on('live', (m: LiveSnapshot) => {
    if (!recording) return;
    trace.timeline.push(`live:${m.phase}`);
    trace.firstLive[m.phase] ??= m;
    trace.first ??= m;
    trace.maxBallSpeed = Math.max(trace.maxBallSpeed, m.ballSpeed ?? 0);
  });
  recorder.on('reencontro', (m: { primaryId: string; name: string }) => {
    if (recording) trace.reencontros.push({ primaryId: m.primaryId, name: m.name });
  });

  /** One connection: the file goes through socket -> Collector -> Recorder until the recorder is idle again. */
  const rawDirs: string[] = [];
  const pass = async (passLines: string[]): Promise<void> => {
    const server = net.createServer((sock) => {
      for (const line of passLines) sock.write(line);
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;
    const finished = new Promise<void>((r) => (done = r));

    const rawDir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-live-fixture-'));
    rawDirs.push(rawDir);
    const collector = new Collector({ port, retryMs: 50, rawDir });
    collector.on('connected', (p: string) => recorder.sessionStarted(p));
    collector.on('message', (m) => {
      handled++;
      recorder.handle(m);
    });
    collector.on('disconnected', () => recorder.sessionEnded());
    collector.start();

    let timer: NodeJS.Timeout | undefined;
    await Promise.race([finished, new Promise((r) => (timer = setTimeout(r, 5000)))]);
    clearTimeout(timer);
    const closed = new Promise<void>((r) => collector.once('disconnected', () => r()));
    collector.stop();
    server.close();
    // `disconnected` also ends the session in the recorder, so it is awaited here: the next pass must open a new one.
    await Promise.race([closed, new Promise((r) => setTimeout(r, 1000).unref())]);
  };

  /**
   * The collector closes its raw-log stream asynchronously and then compresses the file in the background, with no
   * "finished" signal (`disconnected` fires before the flush). Waited ONCE for all passes (a warm-up must not double the
   * worst case): until every plain .raw.json is gone (compressed), then remove with retries: Windows refuses to delete a
   * file that is still open.
   */
  const cleanRawDirs = async (): Promise<void> => {
    for (let i = 0; i < 30 && rawDirs.some((d) => fs.readdirSync(d).some((f) => f.endsWith('.raw.json'))); i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    for (const d of rawDirs) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };

  // try/finally: a throw in any pass must not leave the spy installed for the next test file's warnings
  const warn = vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => {
    trace.warnings.push(a.map(String).join(' '));
  });
  try {
    if (warmup) {
      await pass(readLines(warmup.file));
      const r = addProfile(db, warmup.ownerId); // the same call `POST /api/me` makes
      if (r.status !== 'ok') throw new Error(`warm-up did not introduce ${warmup.ownerId}: ${r.status}`);
    }
    recording = true;
    await pass(lines);
  } finally {
    warn.mockRestore();
    await cleanRawDirs();
  }
  return trace;
}
