import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Collector } from '../src/collector.js';
import { removeTree } from './remove-tree.js';

/** The raw folders the running test created, by their exact paths: removed in afterEach — they used to stay in /tmp. */
const made: string[] = [];
function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-collector-'));
  made.push(dir);
  return dir;
}
function removeMade(): void {
  for (const dir of made.splice(0)) removeTree(dir);
}

function once<T>(emitter: Collector, event: string): Promise<T> {
  return new Promise((resolve) => emitter.once(event, resolve as never));
}

/**
 * Polls with a cap until the condition holds. ALWAYS wait for the terminal condition,
 * never an intermediate signal: `compressOne` (raw-compress.ts) writes the .gz → rereads
 * and verifies it → only THEN `unlink`s the original, so the .gz existing is midway
 * through and races the verification. The original having disappeared is the end, and it
 * implies the .gz was written and checked.
 * ponytail: a generous cap on purpose — a 2s one flaked twice under heavy parallel I/O.
 */
async function waitFor(cond: () => boolean, ms = 10000) {
  const deadline = Date.now() + ms;
  while (!cond() && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe('Collector', () => {
  let collector: Collector | null = null;
  let server: net.Server | null = null;

  afterEach(() => {
    collector?.stop();
    server?.close();
    removeMade();
  });

  it('connects, writes the raw and emits framed messages', async () => {
    const rawDir = tmpDir();
    server = net.createServer((sock) => {
      sock.write('{"event":"MatchCreated","data":{}}{"event":"Update');
      sock.write('State","data":{"Players":[]}}');
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;

    collector = new Collector({ port, retryMs: 50, rawDir });
    const messages: unknown[] = [];
    collector.on('message', (m) => messages.push(m));
    collector.start();

    const rawPath = await once<string>(collector, 'connected');
    await new Promise((r) => setTimeout(r, 200));

    expect(messages).toEqual([
      { event: 'MatchCreated', data: {} },
      { event: 'UpdateState', data: { Players: [] } },
    ]);
    expect(fs.readFileSync(rawPath, 'utf8')).toContain('"MatchCreated"');
  });

  it('a peer that opens an object and never closes it: the framer drops it with a warning, the next frame still comes through, and the raw keeps every byte', async () => {
    const rawDir = tmpDir();
    const junkChars = 1024 * 1024 + 500_000; // past the framer's default ceiling
    server = net.createServer((sock) => {
      sock.on('error', () => {});
      sock.write('{"event":"Never","data":"');
      const piece = 'x'.repeat(64 * 1024);
      for (let sent = 0; sent < junkChars; sent += piece.length) sock.write(piece);
      sock.write('"}}{"event":"Next","data":{"n":2}}');
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      collector = new Collector({ port, retryMs: 5000, rawDir });
      const messages: unknown[] = [];
      collector.on('message', (m) => messages.push(m));
      collector.start();
      const rawPath = await once<string>(collector, 'connected');
      await waitFor(() => messages.length > 0);

      expect(messages).toEqual([{ event: 'Next', data: { n: 2 } }]); // the junk object never became a message
      expect(warn).toHaveBeenCalled();
      expect(warn.mock.calls.flat().join(' ')).toContain('framer');

      // the raw was written BEFORE framing: nothing the framer dropped is missing from disk
      await waitFor(() => fs.existsSync(rawPath) && fs.statSync(rawPath).size > junkChars);
      const raw = fs.readFileSync(rawPath, 'utf8');
      expect(raw.startsWith('{"event":"Never"')).toBe(true);
      expect(raw.endsWith('{"event":"Next","data":{"n":2}}')).toBe(true);
      expect(raw.length).toBeGreaterThan(junkChars);
    } finally {
      warn.mockRestore();
    }
  });

  it('reconnects when the server comes back', async () => {
    const rawDir = tmpDir();
    // a port asked from the OS (contract §1.4 — 49177 lived in Windows's ephemeral range,
    // where the OS pulls a port for another process from). Here, unlike
    // simulator.test.ts, the server can NOT be standing when the collector starts: the
    // test exists specifically to prove the retry against nobody. So it's
    // ask-close-use, with the window that implies — what it doesn't do is what the
    // constant did, which was collide in the same spot every time, on every machine,
    // silently.
    const reserva = net.createServer();
    await new Promise<void>((r) => reserva.listen(0, '127.0.0.1', r));
    const port = (reserva.address() as net.AddressInfo).port;
    await new Promise<void>((r) => reserva.close(() => r()));

    collector = new Collector({ port, retryMs: 50, rawDir });
    collector.start();
    // the server only comes up AFTER the collector starts trying
    await new Promise((r) => setTimeout(r, 150));
    server = net.createServer(() => {});
    await new Promise<void>((r) => server!.listen(port, '127.0.0.1', r));

    await expect(
      Promise.race([
        once(collector, 'connected'),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000)),
      ]),
    ).resolves.toBeTruthy();
  });

  it('compresses the raw when the session closes: .gz appears, the original disappears only afterward', async () => {
    const rawDir = tmpDir();
    server = net.createServer((sock) => {
      sock.on('error', () => {}); // an abrupt destroy() can produce ECONNRESET on the server side
      sock.write('{"event":"MatchCreated","data":{}}');
      setTimeout(() => sock.destroy(), 30);
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;

    collector = new Collector({ port, retryMs: 5000, rawDir }); // high retryMs: doesn't reconnect during the test
    collector.start();

    const rawPath = await once<string>(collector, 'connected');
    await once(collector, 'disconnected');

    // compression is async (fire-and-forget) — poll with a cap, no arbitrary sleep
    const gzPath = rawPath + '.gz';
    await waitFor(() => !fs.existsSync(rawPath)); // terminal: the .gz appearing is midway through

    expect(fs.existsSync(gzPath)).toBe(true);
    expect(fs.existsSync(rawPath)).toBe(false); // the original only disappears after verification
    expect(zlib.gunzipSync(fs.readFileSync(gzPath)).toString('utf8')).toContain('MatchCreated');
  });

  it('a compression error does not bring down the collector and preserves the original raw', async () => {
    const rawDir = tmpDir();
    server = net.createServer((sock) => {
      sock.on('error', () => {}); // an abrupt destroy() can produce ECONNRESET on the server side
      sock.write('{"event":"MatchCreated","data":{}}');
      setTimeout(() => sock.destroy(), 30);
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;

    collector = new Collector({ port, retryMs: 5000, rawDir });
    collector.start();

    const rawPath = await once<string>(collector, 'connected');
    // pre-creates the .gz destination as a directory: the gzip writeFile fails (EISDIR)
    // without ever touching the original raw, forcing a deterministic compression error
    fs.mkdirSync(rawPath + '.gz');

    // 'raw-compress-error' emits (err, path) — two arguments, the generic `once` helper
    // only captures the first one, so here's a dedicated listener
    const [err, erroredPath] = await new Promise<[Error, string]>((resolve) => {
      collector!.once('raw-compress-error', (e: Error, p: string) => resolve([e, p]));
    });

    expect(erroredPath).toBe(rawPath);
    expect(err).toBeInstanceOf(Error);
    expect(fs.existsSync(rawPath)).toBe(true); // original untouched
    expect(fs.readFileSync(rawPath, 'utf8')).toContain('MatchCreated');
  });

  it('a reconnect during compression does not conflict — a new session is a new file', async () => {
    const rawDir = tmpDir();
    let connections = 0;
    server = net.createServer((sock) => {
      sock.on('error', () => {}); // an abrupt destroy() can produce ECONNRESET on the server side
      connections++;
      if (connections === 1) {
        sock.write('{"event":"MatchCreated","data":{"n":1}}');
        setTimeout(() => sock.destroy(), 30);
      } else {
        sock.write('{"event":"MatchCreated","data":{"n":2}}');
        // session 2 stays "open" (not destroyed) until afterEach cleans it up
      }
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;

    collector = new Collector({ port, retryMs: 50, rawDir });
    const paths: string[] = [];
    collector.on('connected', (p: string) => paths.push(p));
    collector.start();

    await once(collector, 'connected'); // session 1
    await once(collector, 'disconnected'); // closes session 1, triggers compression in parallel
    await once(collector, 'connected'); // session 2 (reconnected)

    expect(paths).toHaveLength(2);
    expect(paths[0]).not.toBe(paths[1]);

    // session 2 stays alive and untouched while session 1 finishes compressing in
    // parallel. `connected` fires in createWriteStream's synchronous sequence
    // (collector.ts:72-77), but the open() underneath is async: the file existing IS the
    // condition the test wants to assert
    await waitFor(() => fs.existsSync(paths[1]));
    expect(fs.existsSync(paths[1])).toBe(true);

    const gzPath1 = paths[0] + '.gz';
    await waitFor(() => !fs.existsSync(paths[0])); // terminal: the .gz appearing is midway through
    expect(fs.existsSync(gzPath1)).toBe(true);
    expect(fs.existsSync(paths[0])).toBe(false);
    // session 2 wasn't touched by session 1's compression work
    expect(fs.existsSync(paths[1])).toBe(true);
    expect(fs.existsSync(paths[1] + '.gz')).toBe(false);
  });

  it('blockGuidPrefix: quarantines the WHOLE SESSION — including frames with no guid — until MatchDestroyed', async () => {
    // QA round 2: in the real fixture only 6/16 frames carry a MatchGuid; the others
    // (StatfeedEvent, GoalScored, GoalReplayStart/End, PodiumStart, MatchDestroyed)
    // don't. A per-frame filter let those leak into the recorder — if a real match was
    // open, they'd turn into phantom stat_events on it and could even close it. This
    // test replicates the real shape (frames with no guid in the middle) and proves
    // that NOTHING from the blocked session gets through, only what comes after
    // MatchDestroyed (the blocked session's end of life) reaches 'message'.
    const rawDir = tmpDir();
    server = net.createServer((sock) => {
      sock.write('{"event":"MatchCreated","data":{"MatchGuid":"SIM-0001"}}');
      sock.write('{"event":"StatfeedEvent","data":{"EventName":"Shot","Player":{"Name":"Fake"}}}');
      sock.write('{"event":"GoalScored","data":{"Scorer":{"Name":"Fake"}}}');
      sock.write('{"event":"GoalReplayStart","data":{}}');
      sock.write('{"event":"GoalReplayEnd","data":{}}');
      sock.write('{"event":"UpdateState","data":{"MatchGuid":"SIM-0001","Players":[]}}');
      sock.write('{"event":"MatchEnded","data":{"MatchGuid":"SIM-0001"}}');
      sock.write('{"event":"PodiumStart","data":{}}');
      sock.write('{"event":"MatchDestroyed","data":{}}'); // end of the blocked session — unlocks
      sock.write('{"event":"MatchCreated","data":{"MatchGuid":"REAL-123"}}');
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;

    collector = new Collector({ port, retryMs: 50, rawDir, blockGuidPrefix: 'SIM-' });
    const messages: unknown[] = [];
    const blocked: string[] = [];
    collector.on('message', (m) => messages.push(m));
    collector.on('guid-blocked', (g: string) => blocked.push(g));
    collector.start();

    const rawPath = await once<string>(collector, 'connected');
    await new Promise((r) => setTimeout(r, 200));

    // only what comes AFTER MatchDestroyed gets through — nothing from the blocked
    // session, not even the frames with no guid (the leak the QA found)
    expect(messages).toEqual([{ event: 'MatchCreated', data: { MatchGuid: 'REAL-123' } }]);
    expect(blocked).toEqual(['SIM-0001']); // detected once, on entering quarantine
    // the raw stays the raw log: the filter only applies to cataloging, not capture
    const rawContent = fs.readFileSync(rawPath, 'utf8');
    expect(rawContent).toContain('SIM-0001');
    expect(rawContent).toContain('Fake');
  });

  it("with no blockGuidPrefix (default), a fixture guid passes through normally — doesn't break QA/integration", async () => {
    const rawDir = tmpDir();
    server = net.createServer((sock) => {
      sock.write('{"event":"MatchCreated","data":{"MatchGuid":"SIM-0001"}}');
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;

    collector = new Collector({ port, retryMs: 50, rawDir });
    const messages: unknown[] = [];
    collector.on('message', (m) => messages.push(m));
    collector.start();

    await once<string>(collector, 'connected');
    await new Promise((r) => setTimeout(r, 200));

    expect(messages).toEqual([{ event: 'MatchCreated', data: { MatchGuid: 'SIM-0001' } }]);
  });
});

describe('Collector — WRITE error on the raw', () => {
  let collector: Collector | null = null;
  let server: net.Server | null = null;

  afterEach(() => {
    collector?.stop();
    server?.close();
    vi.restoreAllMocks();
    removeMade();
  });

  it('becomes a raw-write-error event instead of crashing the process with an uncaught exception', async () => {
    const rawDir = tmpDir();
    server = net.createServer((sock) => sock.write('{"event":"MatchCreated","data":{}}'));
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;

    // a REAL open error (EISDIR: opening a directory for writing), not a fake stream —
    // it's the same mechanism as a full disk or a folder with no permissions, the case
    // this describes. Without the listener this surfaces as an 'error' with no
    // listener, which in Node is an uncaught exception: the whole process dies.
    const real = fs.createWriteStream;
    vi.spyOn(fs, 'createWriteStream').mockImplementation(() => real(rawDir));

    collector = new Collector({ port, retryMs: 50, rawDir });
    const erro = once<Error>(collector, 'raw-write-error');
    collector.start();

    expect(((await erro) as NodeJS.ErrnoException).code).toBe('EISDIR');
  });
});
