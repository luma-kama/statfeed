// server/test/single-instance.test.ts
// The single-instance lock (phase 0.4). What's being protected: two copies of
// Statfeed reading the same game record the same match twice — the root cause of
// the 4 duplicated matches.
import Fastify, { type FastifyInstance } from 'fastify';
import http from 'node:http';
import fs, { existsSync, linkSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerApi } from '../src/api.js';
import { openDb } from '../src/db.js';
import {
  candidatePorts,
  escreverExclusivoERenomear,
  findRunningStatfeed,
  listenWithFallback,
  LOCK_PING,
  statfeedAlreadyRunning,
} from '../src/server.js';

// FIXED literal, deliberately NOT derived from `LOCK_PING` —
// a test whose own ceiling scales with the constant it's supposed to be guarding can
// never catch that constant creeping up (an earlier version passed even at LOCK_PING = 3000ms,
// since the threshold grew right along with it). Production `LOCK_PING` is ≤150ms
// (enforced below by a dedicated guard test); a healthy ping is sub-ms to ~20ms (measured);
// 500ms leaves generous room for CI jitter while staying an order of magnitude
// under EADDRINUSE_PING's ~2.7s ceiling. Raising `LOCK_PING` on purpose means touching
// this literal on purpose too, in the open, in a diff someone reviews.
const LOCK_PING_CEILING_MS = 500;

let app: FastifyInstance | undefined;
let intruso: net.Server | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
  intruso?.close();
  intruso = undefined;
});

async function subirStatfeed(): Promise<number> {
  app = Fastify();
  registerApi(app, openDb(':memory:'));
  await app.listen({ port: 0, host: '127.0.0.1' });
  return (app.server.address() as net.AddressInfo).port;
}

/** Asks the OS for a free port, closes it and returns the number — contract §1.4 (ask-close-use). */
async function portaLivre(): Promise<number> {
  const s = net.createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address() as net.AddressInfo;
  await new Promise<void>((r) => s.close(() => r()));
  return port;
}

describe('production LOCK_PING stays short on purpose', () => {
  it('LOCK_PING.timeoutMs must stay at or under 200ms — raising it on purpose means updating this test on purpose', () => {
    // This is the other half of the fixed (not derived) `LOCK_PING_CEILING_MS` above: that
    // literal assumes production's lock-only probe stays short. This test is what actually
    // enforces the assumption — bump `LOCK_PING` past 200ms in `server.ts` and THIS fails,
    // pointing whoever did it straight at `LOCK_PING_CEILING_MS` to reconsider on purpose,
    // instead of every timing test silently inheriting a bigger number.
    expect(LOCK_PING.timeoutMs).toBeLessThanOrEqual(200);
  });
});

describe('statfeedAlreadyRunning', () => {
  it('reconhece outro Statfeed na porta', async () => {
    expect(await statfeedAlreadyRunning(await subirStatfeed())).toBe(true);
  });

  it('a free port is not a Statfeed', async () => {
    const port = await subirStatfeed();
    await app?.close();
    app = undefined;
    expect(await statfeedAlreadyRunning(port)).toBe(false);
  });

  it('another program on the same port is NOT confused with Statfeed', async () => {
    // this is the case that justifies the /api/ping route: here moving to the next
    // port is correct, and it's the opposite of what we do when the occupant is us
    intruso = net.createServer((s) => s.end());
    await new Promise<void>((resolve) => intruso!.listen(0, '127.0.0.1', resolve));
    const { port } = intruso.address() as net.AddressInfo;
    expect(await statfeedAlreadyRunning(port)).toBe(false);
  });

  describe('retry — a branch an earlier review found without coverage', () => {
    // The two listenWithFallback tests with an 800ms ping pass on the 1st attempt
    // (production EADDRINUSE_PING's timeoutMs: 1200) — server.ts's `if (tentativa <
    // retries...)` never runs there. Here the scenario is the SAME in both tests (the
    // 1st request ALWAYS takes longer than the test's short timeout) — only `retries`
    // changes — to prove it's the retry, not the timeout, that decides.

    it('mutation-proof: WITHOUT retry (retries: 0), the 1st attempt that times out is already the final verdict → false', async () => {
      app = Fastify();
      app.addHook('onRequest', async () => {
        await new Promise((r) => setTimeout(r, 150)); // always delays: there's never a 2nd chance
      });
      registerApi(app, openDb(':memory:'));
      await app.listen({ port: 0, host: '127.0.0.1' });
      const viva = (app.server.address() as net.AddressInfo).port;

      expect(await statfeedAlreadyRunning(viva, { timeoutMs: 50, retries: 0 })).toBe(false);
    });

    it('WITH retry (retries: 1): 1st attempt times out, 2nd responds fast → true, and it went through BOTH', async () => {
      let tentativas = 0;
      app = Fastify();
      app.addHook('onRequest', async () => {
        tentativas++;
        if (tentativas === 1) await new Promise((r) => setTimeout(r, 150)); // only the 1st delays
      });
      registerApi(app, openDb(':memory:'));
      await app.listen({ port: 0, host: '127.0.0.1' });
      const viva = (app.server.address() as net.AddressInfo).port;

      expect(await statfeedAlreadyRunning(viva, { timeoutMs: 50, retries: 1, retryDelayMs: 20 })).toBe(true);
      expect(tentativas).toBe(2); // it wasn't luck on the 1st: both attempts actually ran
    });
  });

  describe("the cheap option — Fastify's fixed-shape 503 gets the retry", () => {
    // Raw http server (not Fastify): controls the body byte by byte, to prove that it's
    // the SHAPE of the body that decides, not "any 503" — the exact shape is measured
    // straight from Fastify's installed source.
    let servidorCru: http.Server | undefined;
    afterEach(async () => {
      if (servidorCru) await new Promise<void>((r) => servidorCru!.close(() => r()));
      servidorCru = undefined;
    });

    it("503 with Fastify's fixed body (close()) gets the SAME retry as a TimeoutError → true", async () => {
      let tentativas = 0;
      servidorCru = http.createServer((_req, res) => {
        tentativas++;
        if (tentativas === 1) {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end('{"error":"Service Unavailable","message":"Service Unavailable","statusCode":503}');
        } else {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ statfeed: true }));
        }
      });
      await new Promise<void>((r) => servidorCru!.listen(0, '127.0.0.1', r));
      const port = (servidorCru.address() as net.AddressInfo).port;

      expect(await statfeedAlreadyRunning(port, { timeoutMs: 500, retries: 1, retryDelayMs: 20 })).toBe(true);
      expect(tentativas).toBe(2); // didn't decide on the 1st: waited and tried again, like a TimeoutError
    });

    it("a plain 503 (a different body than Fastify's) does NOT get the retry — foreign occupant, no 2nd attempt spent", async () => {
      let tentativas = 0;
      servidorCru = http.createServer((_req, res) => {
        tentativas++;
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end('{"msg":"fora do ar"}'); // a real 503, but NOT Fastify's shape
      });
      await new Promise<void>((r) => servidorCru!.listen(0, '127.0.0.1', r));
      const port = (servidorCru.address() as net.AddressInfo).port;

      expect(await statfeedAlreadyRunning(port, { timeoutMs: 500, retries: 1, retryDelayMs: 20 })).toBe(false);
      expect(tentativas).toBe(1); // decided on the 1st — not the fixed 503, doesn't deserve a retry
    });
  });
});

describe('escreverExclusivoERenomear (adversarial review finding)', () => {
  let dir: string;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("a hardlink planted at the temp file's path: refuses (EEXIST), never writes through — external target intact", () => {
    // reproduces the finding from an adversarial review: the original version opened the
    // temp file with 'w' (create OR truncate) at a predictable path — a link planted
    // there BEFORE the write would redirect writeFileSync to the real file behind it.
    // Here the caller picks `tmp` (no need to guess the random name writeLockFile
    // generates in production): the hardlink makes `tmpPlantado` and `vitima` point to
    // the SAME inode, so if the write followed the link, the victim's content would
    // change — that's exactly what this test proves does NOT happen.
    dir = mkdtempSync(join(tmpdir(), 'statfeed-lock-exclusivo-'));
    const vitima = join(dir, 'vitima-externa.txt');
    const conteudoOriginal = 'NAO TOCAR — arquivo de fora do lockfile';
    writeFileSync(vitima, conteudoOriginal, 'utf8');

    const tmpPlantado = join(dir, 'statfeed.lock.json.99999.plantado.tmp');
    linkSync(vitima, tmpPlantado); // hardlink: the same inode entry as the victim

    const destino = join(dir, 'statfeed.lock.json');
    const ok = escreverExclusivoERenomear(tmpPlantado, '{"pid":1,"port":2,"startedAt":"ataque"}', destino);

    expect(ok).toBe(false); // refused — 'wx' hit EEXIST, never wrote through the link
    expect(readFileSync(vitima, 'utf8')).toBe(conteudoOriginal); // external target intact
    expect(existsSync(destino)).toBe(false); // rename never happened (there was nothing to swap)
  });

  it("free path: writes and renames normally (it's not just refusal — the happy path still works)", () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-lock-exclusivo-ok-'));
    const tmp = join(dir, 'novo.tmp');
    const destino = join(dir, 'lock.json');

    expect(escreverExclusivoERenomear(tmp, '{"ok":true}', destino)).toBe(true);
    expect(readFileSync(destino, 'utf8')).toBe('{"ok":true}');
    expect(existsSync(tmp)).toBe(false); // rename moved, didn't copy — the temp file doesn't linger
  });
});

describe('candidatePorts', () => {
  it('covers the whole range listenWithFallback could have placed the instance in', () => {
    expect(candidatePorts(8123)).toEqual([8123, 8124, 8125, 8126, 8127, 8128, 8129, 8130, 8131, 8132]);
  });

  it('includes the port recorded in the config when it is OUTSIDE the range', () => {
    // happens when someone changes the preferred port between one run and another: the
    // live copy stayed on the old port, which the new range doesn't reach
    expect(candidatePorts(9000, 8124)).toContain(8124);
  });

  it('does not repeat the config port when it is already in the range', () => {
    const ports = candidatePorts(8123, 8124);
    expect(ports.filter((p) => p === 8124)).toHaveLength(1);
  });

  it('a config with no port adds nothing', () => {
    expect(candidatePorts(8123, undefined)).toHaveLength(10);
  });
});

describe('findRunningStatfeed — the hole found during QA', () => {
  it('finds the live copy on the NEIGHBORING port when the preferred one freed up', async () => {
    // the sequence reproduced with two live copies at the same time: Statfeed came up on
    // the neighbor because the preferred port was occupied, and then the preferred port
    // freed up.
    //
    // The "preferred" port can't be one we just HOPE has no Statfeed on it: the OS hands
    // out ephemeral ports sequentially (measured: distance 1), and with several worktrees
    // running the suite at the same time, the neighbor below can be another real
    // Statfeed — the `expect(false)` below used to fail 2 in 6 full-suite runs and pass
    // 5/5 in isolation. It's the same mechanism the two defended cases (the next `it` and
    // the following describe block) already handle; it was missing here. So the test
    // OCCUPIES the preferred port itself, with a server that is NOT Statfeed: the
    // response becomes a property of whoever's on the port, not of the environment being
    // empty. The scenario stays faithful — what this test asserts is "there's no
    // Statfeed on the preferred port", and for the ping it doesn't matter whether it's
    // free or occupied by another program (the first describe block in this file is
    // exactly that distinction).
    let viva = 0;
    for (let tentativa = 0; tentativa < 10 && intruso === undefined; tentativa++) {
      viva = await subirStatfeed();
      const candidato = net.createServer((s) => s.end());
      const ocupou = await new Promise<boolean>((resolve) => {
        candidato.once('error', () => resolve(false)); // the neighbor below already has an owner
        candidato.listen(viva - 1, '127.0.0.1', () => resolve(true));
      });
      if (ocupou) intruso = candidato;
      else {
        candidato.close();
        await app?.close(); // this Statfeed doesn't work: release the port before trying another
        app = undefined;
      }
    }
    expect(intruso, 'could not occupy the neighbor below in 10 attempts').toBeDefined();
    const preferida = viva - 1;

    // this is the OLD behavior, and it's exactly why the 2nd copy used to come up:
    expect(await statfeedAlreadyRunning(preferida)).toBe(false);

    // and this is the fix: the whole range, not just the preferred port. The scan starts
    // at the preferred port, so this `toBe(viva)` stays deterministic even if there's
    // another Statfeed further up the range.
    expect(await findRunningStatfeed(candidatePorts(preferida))).toBe(viva);
  });

  it('finds it by the config port when the live copy is outside the range', async () => {
    const viva = await subirStatfeed();
    expect(await findRunningStatfeed(candidatePorts(viva + 500, viva))).toBe(viva);
  });

  it('with no live copy at all, returns null', async () => {
    const port = await subirStatfeed();
    await app?.close();
    app = undefined;
    // this test's OWN port, not the range of 10 starting from it: `candidatePorts(port)`
    // scans port..port+9, and the OS hands out ephemeral ports sequentially (measured:
    // distance 1), so with several worktrees running the suite at the same time the
    // neighbor is another real Statfeed — the test used to fail ~1 in 3 in the full
    // suite and pass in isolation. Reproduced on purpose: with a Statfeed on `port+1`,
    // the range search returns `port+1` and the `[port]` search returns null.
    // The range scan doesn't go uncovered: that's what the two tests above ensure.
    expect(await findRunningStatfeed([port])).toBeNull();
  });
});

describe('listenWithFallback — bind first, ask later', () => {
  let segunda: FastifyInstance | undefined;
  afterEach(async () => {
    await segunda?.close();
    segunda = undefined;
  });

  function novaCopia(): FastifyInstance {
    segunda = Fastify();
    registerApi(segunda, openDb(':memory:'));
    return segunda;
  }

  it('EADDRINUSE with a Statfeed on the other side: does NOT move to another port and does not come up', async () => {
    // the index's check runs BEFORE listen, and another copy fits in the gap between the
    // question and the answer (two shortcuts clicked together, or the post-outage
    // reconnect autostarts landing in the same window). EADDRINUSE is the only point
    // without that race: here the OS has already decided who got the port. Moving on
    // here means opening a 2nd collector on the same game.
    const viva = await subirStatfeed();

    expect(await listenWithFallback(novaCopia(), viva)).toEqual({ jaAbertoEm: viva });
    expect(segunda!.server.listening).toBe(false);
  });

  it('EADDRINUSE with a SLOW Statfeed (800ms ping, stuck event loop): waits instead of moving to another port', async () => {
    // reproduces the finding from an adversarial review: the guard measured HTTP
    // responsiveness, not port ownership. A healthy ping is sub-millisecond (measured:
    // median 0.6 ms, max 19.1 ms) — 800 ms simulates a pathological case and has to fit
    // within the new cap (2-3 s), not the old one (fixed 500 ms, no retry).
    app = Fastify();
    app.addHook('onRequest', async () => {
      await new Promise((r) => setTimeout(r, 800));
    });
    registerApi(app, openDb(':memory:'));
    await app.listen({ port: 0, host: '127.0.0.1' });
    const viva = (app.server.address() as net.AddressInfo).port;

    expect(await listenWithFallback(novaCopia(), viva)).toEqual({ jaAbertoEm: viva });
    expect(segunda!.server.listening).toBe(false);
  });

  it('a free port (zero state): comes up directly, without the retry wait (the retry does not run on the happy path)', async () => {
    // `0` is a special value for Node ("any port"), so
    // `listenWithFallback(app, 0)` NEVER produces EADDRINUSE and the test was
    // tautological — it never exercised the real port loop. Here it's a real NUMERIC
    // port, asked from the OS and returned free (contract §1.4), so
    // `app.listen({port: thatPort})` goes through the same path a real configured port
    // would.
    const porta = await portaLivre();
    const antes = Date.now();
    const r = await listenWithFallback(novaCopia(), porta);
    expect(r).toEqual({ port: porta });
    expect(Date.now() - antes).toBeLessThan(300); // bem abaixo do teto de retry (2-3 s)
  });

  it('EADDRINUSE with another program on the other side: moves to another port, as it always did', async () => {
    // the intruder needs to land on a port whose NEIGHBORHOOD is free of other Statfeed
    // instances: `listenWithFallback` searches port..port+9, and with several worktrees
    // running the suite at the same time the neighbor could be a real Statfeed — in
    // which case the right behavior is for it NOT to come up (that's the test above),
    // and this one would fail with no actual product defect. Same flake mechanism
    // measured one describe block above.
    let port = 0;
    for (let tentativa = 0; tentativa < 10; tentativa++) {
      intruso = net.createServer((s) => s.end());
      await new Promise<void>((resolve) => intruso!.listen(0, '127.0.0.1', resolve));
      port = (intruso.address() as net.AddressInfo).port;
      if ((await findRunningStatfeed(candidatePorts(port).slice(1))) === null) break;
      intruso.close();
      intruso = undefined;
    }

    const r = await listenWithFallback(novaCopia(), port);

    expect(r).toHaveProperty('port');
    expect((r as { port: number }).port).toBeGreaterThan(port);
  });

  describe('per-instance lock files (one statfeed-<pid>.lock per instance — fixes an adversarial-review finding against the single shared path)', () => {
    // The first design used a single SHARED lock path for every instance, so `listenWithFallback`
    // took a file path (`novoLockFile()` below, now removed). The fix is precisely
    // to stop sharing that path: `listenWithFallback` now takes the lock DIRECTORY, and
    // every test in this block writes/expects `statfeed-<pid>.lock` filenames inside it.
    // This is a requirement change, not a loosened assertion — every test below still
    // proves the same behavior (or more) than its predecessor.
    let lockDir: string;
    afterEach(() => {
      if (lockDir) rmSync(lockDir, { recursive: true, force: true });
    });

    /** Fresh lock DIRECTORY for each test — stands in for `dataDir()` in production. */
    function novoLockDir(): string {
      lockDir = mkdtempSync(join(tmpdir(), 'statfeed-lock-'));
      return lockDir;
    }

    /** Occupies a port with a FOREIGN program (not Statfeed) whose neighborhood is free
     * of another real Statfeed — same robustness as the earlier test ("EADDRINUSE with
     * another program on the other side"), reused here because the lock file tests
     * below also need to end in "moved to another port" without flaking between
     * worktrees. */
    async function ocuparComEstranho(): Promise<number> {
      let port = 0;
      for (let tentativa = 0; tentativa < 10; tentativa++) {
        intruso = net.createServer((s) => s.end());
        await new Promise<void>((resolve) => intruso!.listen(0, '127.0.0.1', resolve));
        port = (intruso.address() as net.AddressInfo).port;
        if ((await findRunningStatfeed(candidatePorts(port).slice(1))) === null) break;
        intruso.close();
        intruso = undefined;
      }
      return port;
    }

    it('dead-pid lock + leftover .tmp file are swept at BOOT, even with no EADDRINUSE at all (preferred port free)', async () => {
      // Before the boot-time sweep existed, the ONLY place a lock file ever got read was inside the
      // EADDRINUSE branch — a boot whose preferred port happens to be free never looked at
      // `lockDir` at all, so a leftover from a crashed instance (or an interrupted
      // writeLockFile) sat there forever. This is the zero-state-with-litter case:
      // nothing is occupying the port, yet the sweep still runs.
      const dir = novoLockDir();
      const porta = await portaLivre();
      const deadLock = join(dir, 'statfeed-999999.lock');
      writeFileSync(deadLock, JSON.stringify({ pid: 999999, port: porta, startedAt: new Date().toISOString() }));
      const strayTmp = join(dir, 'statfeed-999999.lock.999999.deadbeef1234.tmp');
      writeFileSync(strayTmp, '{"pid":999999,"port":' + porta + ',"startedAt":"stray"}');

      expect(await listenWithFallback(novaCopia(), porta, dir)).toEqual({ port: porta });

      expect(existsSync(deadLock)).toBe(false); // dead pid — swept at boot
      expect(existsSync(strayTmp)).toBe(false); // leftover temp file — swept at boot
    });

    it('infra 66 (item a): live pid + matching port that ANSWERS as Statfeed → jaAbertoEm, confirmed via HTTP, lock survives (never deletes a confirmed-alive lock)', async () => {
      // Before infra 66, a live pid + matching port short-circuited to `jaAbertoEm`
      // WITHOUT ever asking the port whether it's actually Statfeed. This test keeps that
      // positive case working — real Statfeed, real pid, port genuinely confirms — but the
      // fix is proven by the tests below (a live pid pointing at something that ISN'T
      // Statfeed no longer gets the same trust).
      const dir = novoLockDir();
      const viva = await subirStatfeed();
      const lockFile = join(dir, `statfeed-${process.pid}.lock`);
      writeFileSync(lockFile, JSON.stringify({ pid: process.pid, port: viva, startedAt: new Date().toISOString() }));

      expect(await listenWithFallback(novaCopia(), viva, dir)).toEqual({ jaAbertoEm: viva });
      expect(existsSync(lockFile)).toBe(true); // confirmed alive — the boot-time sweep leaves it alone
    });

    it('live pid + matching port that does NOT answer as Statfeed → NOT jaAbertoEm, comes up on another port, orphaned lock removed', async () => {
      // This is the reported bug: the recorded pid got reused by some unrelated live
      // process while the port it points to is occupied by something that plainly isn't
      // Statfeed. A live pid alone used to be enough to make the boot wrongly refuse to
      // start ("already open") with no real Statfeed anywhere. A pid OTHER than our own is
      // mocked alive here (not `process.pid`): this instance still boots for real a couple
      // ports over and writes its OWN lock — using our own pid for the orphan too would let
      // that later, perfectly legitimate write silently overwrite the very file this test
      // is checking, hiding whether the orphan was actually swept.
      const dir = novoLockDir();
      const port = await ocuparComEstranho(); // a dumb HTTP-less occupant, not Statfeed
      const reusedPid = 99999; // stand-in for a pid reused by an unrelated live process
      const lockFile = join(dir, `statfeed-${reusedPid}.lock`);
      writeFileSync(lockFile, JSON.stringify({ pid: reusedPid, port, startedAt: new Date().toISOString() }));

      const killSpy = vi.spyOn(process, 'kill').mockImplementation((pid: number) => {
        if (pid === reusedPid) return true; // "alive" — no throw
        return true;
      });
      try {
        const r = await listenWithFallback(novaCopia(), port, dir);
        expect(r).toHaveProperty('port'); // NOT jaAbertoEm — the boot is not blocked
        expect((r as { port: number }).port).toBeGreaterThan(port);
        expect(existsSync(lockFile)).toBe(false); // orphaned lock: cleaned up, not left behind
      } finally {
        killSpy.mockRestore();
      }
    });

    it('live pid + a port that ACCEPTS the connection and never answers (silent) → jaAbertoEm, lock intact, without paying the ~2.7s ceiling', async () => {
      // A timeout is an ABSENCE of evidence, not
      // proof the occupant isn't us. Without this, a genuinely live copy of our own with
      // a wedged event loop (port still held, HTTP never answers) would have its lock
      // swept as an orphan and a 2nd collector would boot next to it on another port —
      // reopening the double-collector bug the lock exists to prevent.
      const dir = novoLockDir();
      // MUTE occupant: accepts the connection, never answers. If 'silent' were ever
      // treated as an orphan, this would come back with `{ port: ... }` on another port
      // instead, and the lock below would be gone.
      app = Fastify();
      app.addHook('onRequest', async () => {
        await new Promise((r) => setTimeout(r, 5000));
      });
      registerApi(app, openDb(':memory:'));
      await app.listen({ port: 0, host: '127.0.0.1' });
      const viva = (app.server.address() as net.AddressInfo).port;
      const lockFile = join(dir, `statfeed-${process.pid}.lock`);
      writeFileSync(lockFile, JSON.stringify({ pid: process.pid, port: viva, startedAt: new Date().toISOString() }));

      const antes = Date.now();
      expect(await listenWithFallback(novaCopia(), viva, dir)).toEqual({ jaAbertoEm: viva });
      // derived from LOCK_PING, not a hand-picked number — the
      // lock-only probe runs once during the boot sweep, and the EADDRINUSE branch itself
      // makes no network call at all for an already-confirmed lock, so total time should
      // track LOCK_PING's own timeout, not the production EADDRINUSE_PING ~2.7s ceiling.
      expect(Date.now() - antes).toBeLessThan(LOCK_PING_CEILING_MS);
      expect(existsSync(lockFile)).toBe(true); // silent — trusted, not deleted
    });

    it('live pid + a genuinely FREE port (ECONNREFUSED) → orphaned lock removed, boot unaffected', async () => {
      // ECONNREFUSED is a confident 'foreign' (a free port is explicitly
      // an orphan case, distinct from 'silent') — ruled on by the boot sweep
      // alone, no EADDRINUSE needed: the lock's recorded port and the port this instance
      // actually binds to are unrelated here.
      const dir = novoLockDir();
      const portaDoLock = await portaLivre(); // recorded by the lock, but nobody is listening there
      const portaPreferida = await portaLivre();
      const reusedPid = 99998;
      const lockFile = join(dir, `statfeed-${reusedPid}.lock`);
      writeFileSync(lockFile, JSON.stringify({ pid: reusedPid, port: portaDoLock, startedAt: new Date().toISOString() }));

      const killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true); // "alive" — no throw
      try {
        expect(await listenWithFallback(novaCopia(), portaPreferida, dir)).toEqual({ port: portaPreferida });
        expect(existsSync(lockFile)).toBe(false); // orphaned lock: cleaned up at boot
      } finally {
        killSpy.mockRestore();
      }
    });

    it('rmSync failing on a foreign lock must not resurrect it as trusted (decision cannot depend on the delete succeeding)', async () => {
      // Before this fix, a failed delete left the file on disk for a LATER, SEPARATE
      // directory re-scan (the old `findMatchingLiveLock`) to find and wrongly re-trust by
      // pid alone, without ever re-checking the port — the exact "already open" bug this
      // design closes. The fix removes the second scan entirely: the trust
      // decision now comes from the SAME in-memory map the sweep built, which never added
      // this entry (classified 'foreign') regardless of whether rmSync below succeeds.
      const dir = novoLockDir();
      const port = await ocuparComEstranho(); // foreign occupant — fast, unambiguous
      const reusedPid = 99996;
      const lockFile = join(dir, `statfeed-${reusedPid}.lock`);
      writeFileSync(lockFile, JSON.stringify({ pid: reusedPid, port, startedAt: new Date().toISOString() }));

      const killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true); // "alive"
      const rmSpy = vi.spyOn(fs, 'rmSync').mockImplementation(() => {
        throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); // antivirus-style: delete never happens
      });
      try {
        const r = await listenWithFallback(novaCopia(), port, dir);
        expect(r).toHaveProperty('port'); // NOT jaAbertoEm — must not be trusted even though the file is still on disk
        expect((r as { port: number }).port).toBeGreaterThan(port);
      } finally {
        rmSpy.mockRestore();
        killSpy.mockRestore();
      }
    });

    it('lock content that parses to null/number/string/array does not crash the boot', async () => {
      // `JSON.parse('null')`, `JSON.parse('42')`, etc. all parse WITHOUT throwing — the
      // old code destructured `pid`/`port` off whatever came out, unguarded, right after
      // the `try` that only caught JSON SYNTAX errors. Since the sweep now runs
      // unconditionally on every boot (infra 66 item b), a single such file used to be
      // able to throw a raw TypeError out of `listenWithFallback` and stop the server from
      // starting at all.
      const dir = novoLockDir();
      const porta = await portaLivre();
      writeFileSync(join(dir, 'statfeed-1.lock'), 'null');
      writeFileSync(join(dir, 'statfeed-2.lock'), '42');
      writeFileSync(join(dir, 'statfeed-3.lock'), '"just a string"');
      writeFileSync(join(dir, 'statfeed-4.lock'), '[1,2,3]');

      await expect(listenWithFallback(novaCopia(), porta, dir)).resolves.toEqual({ port: porta });
    });

    it('a trusted lock for ANOTHER pid, on a port different from `preferred`, refuses the boot BEFORE any listen attempt', async () => {
      // Reproduction: A drifted to P+1 while P was busy, then got its event loop wedged
      // there (port still held, HTTP silent). P frees up later. B's `preferred` is P
      // itself — `app.listen({port: P})` just SUCCEEDS (P is genuinely free), no
      // EADDRINUSE ever fires, and the per-port EADDRINUSE check never runs at all. Only
      // an upfront check of the whole trusted-lock set (any pid other than ours) catches
      // this before B ever tries to bind.
      const dir = novoLockDir();
      app = Fastify(); // stands in for A: wedged, never answers
      app.addHook('onRequest', async () => {
        await new Promise((r) => setTimeout(r, 5000));
      });
      registerApi(app, openDb(':memory:'));
      await app.listen({ port: 0, host: '127.0.0.1' });
      const portaDeA = (app.server.address() as net.AddressInfo).port;
      const pidDeA = 99994; // a different process entirely — not this test runner
      writeFileSync(
        join(dir, `statfeed-${pidDeA}.lock`),
        JSON.stringify({ pid: pidDeA, port: portaDeA, startedAt: new Date().toISOString() }),
      );
      const preferredLivre = await portaLivre(); // "P": free right now, unrelated to A's port

      const killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true); // A's pid: "alive"
      try {
        const r = await listenWithFallback(novaCopia(), preferredLivre, dir);
        expect(r).toEqual({ jaAbertoEm: portaDeA }); // refused, pointing at A — not a fresh port
        expect(segunda!.server.listening).toBe(false); // never even attempted to bind
      } finally {
        killSpy.mockRestore();
      }
    });

    it('a lock rewritten WHILE its port is mid-probe is not deleted (revalidate before rmSync)', async () => {
      // `cleanupOrphanedLocks` reads a lock, `await`s the network probe on its port, and
      // only then decides to delete it — a window where a fresh, legitimate write could
      // land on the exact same filename. Controlled with a raw HTTP server whose response
      // is held back until the test says so, so the rewrite below deterministically lands
      // WHILE the probe's `fetch` is still pending.
      //
      // an earlier version of this test waited a fixed 30ms and
      // HOPED the request had arrived by then — on a slow enough CI run it could rewrite
      // and respond before `probeStatfeed`'s `fetch` had even reached the handler, passing
      // WITHOUT ever exercising `removeIfUnchanged`. This version instead waits for the
      // request to ACTUALLY ARRIVE (a promise resolved from inside the handler) before
      // doing anything — no timing guess, the ordering is enforced by the code itself.
      const dir = novoLockDir();
      let responder: (() => void) | undefined;
      let requestChegou: () => void;
      const chegou = new Promise<void>((resolve) => {
        requestChegou = resolve;
      });
      const servidorCru = http.createServer((_req, res) => {
        responder = () => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ notStatfeed: true })); // a real, but non-Statfeed, answer
        };
        requestChegou();
      });
      await new Promise<void>((r) => servidorCru.listen(0, '127.0.0.1', r));
      const port = (servidorCru.address() as net.AddressInfo).port;
      const reusedPid = 99995;
      const lockFile = join(dir, `statfeed-${reusedPid}.lock`);
      writeFileSync(lockFile, JSON.stringify({ pid: reusedPid, port, startedAt: 'original' }));
      const rewritten = JSON.stringify({ pid: reusedPid, port, startedAt: 'rewritten-mid-probe' });
      const preferredLivre = await portaLivre();

      const killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true);
      try {
        const promise = listenWithFallback(novaCopia(), preferredLivre, dir);
        // Deterministic: `probeStatfeed`'s `fetch` for this exact lock has now reached the
        // handler (still pending — `servidorCru` hasn't responded yet). Only THEN rewrite
        // the file, THEN let the response through.
        await chegou;
        writeFileSync(lockFile, rewritten);
        responder?.();
        // this result only happens if the probe classified the lock as
        // foreign — proves the removeIfUnchanged path actually ran (not a silent fall-through).
        expect(await promise).toEqual({ port: preferredLivre });

        expect(readFileSync(lockFile, 'utf8')).toBe(rewritten); // untouched — stale-content guard refused the delete
      } finally {
        killSpy.mockRestore();
        servidorCru.close();
      }
    });

    it('a lock published for the target port AFTER the boot sweep, then silent, is still trusted (fresh re-check at EADDRINUSE, not the stale sweep map)', async () => {
      // "B" is already bound on `port` for real BEFORE this test even calls
      // `listenWithFallback` — A's own `app.listen()` below is guaranteed to hit
      // EADDRINUSE against it. The directory is EMPTY at the exact moment A's boot sweep
      // runs (synchronously, before `listenWithFallback` yields control back to this test
      // — an async function's body runs up to its first real suspension point before
      // returning a pending promise), so B's lock, written on the very next line, is
      // provably invisible to that sweep's snapshot — yet still has to be honored when A
      // actually hits EADDRINUSE moments later.
      const dir = novoLockDir();
      app = Fastify(); // stands in for "B": mute, never answers
      app.addHook('onRequest', async () => {
        await new Promise((r) => setTimeout(r, 5000));
      });
      registerApi(app, openDb(':memory:'));
      await app.listen({ port: 0, host: '127.0.0.1' });
      const port = (app.server.address() as net.AddressInfo).port;

      const promise = listenWithFallback(novaCopia(), port, dir); // A: sweep's snapshot is empty
      writeFileSync(
        join(dir, `statfeed-${process.pid}.lock`),
        JSON.stringify({ pid: process.pid, port, startedAt: new Date().toISOString() }),
      ); // B publishes its lock right after that snapshot, before A's listen() attempt lands

      expect(await promise).toEqual({ jaAbertoEm: port });
      expect(segunda!.server.listening).toBe(false); // A never actually bound
    });

    it('a 503 whose BODY read times out (headers arrived, body stalls) is silent, not foreign — the lock survives', async () => {
      // Distinct from a connection that never gets a response at all: here the server
      // commits to a 503 status and headers, then stalls forever on the body. Before the
      // fix, `e503DeFechamentoFastify` swallowed the resulting TimeoutError internally and
      // reported "not the fixed shape" → `probeStatfeed` returned 'foreign' → the boot
      // sweep deleted a lock that was, in fact, still alive and merely slow to finish
      // responding.
      const dir = novoLockDir();
      const servidorCru = http.createServer((_req, res) => {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.write('{'); // a real chunk, so `fetch()` itself resolves with status 503 —
        // and then nothing else ever follows: `res.json()` is what stalls (measured: a
        // response with NO body bytes at all times out the outer `fetch()` call instead,
        // which is a different, already-covered path — see the top-level catch below).
      });
      await new Promise<void>((r) => servidorCru.listen(0, '127.0.0.1', r));
      const port = (servidorCru.address() as net.AddressInfo).port;
      // a pid OTHER than our own: this instance boots for real on `preferredLivre` and
      // writes ITS OWN lock at `statfeed-<our pid>.lock` — using our own pid here too
      // would let that later, legitimate write silently overwrite the very file this test
      // is checking, masking whether the one under test actually survived.
      const outroPid = 99993;
      const lockFile = join(dir, `statfeed-${outroPid}.lock`);
      writeFileSync(lockFile, JSON.stringify({ pid: outroPid, port, startedAt: new Date().toISOString() }));

      const killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true); // alive
      try {
        const preferredLivre = await portaLivre(); // unrelated to `port` — just needs to boot
        await listenWithFallback(novaCopia(), preferredLivre, dir);
        expect(existsSync(lockFile)).toBe(true); // silent, not foreign — never deleted
      } finally {
        killSpy.mockRestore();
        servidorCru.close();
      }
    });

    it('two lock files, one dead and one live → finds the live one, best-effort deletes the dead one, keeps the confirmed one', async () => {
      const dir = novoLockDir();
      const viva = await subirStatfeed();
      const deadLock = join(dir, 'statfeed-999999.lock');
      writeFileSync(deadLock, JSON.stringify({ pid: 999999, port: viva, startedAt: new Date().toISOString() })); // ESRCH, measured in the design's §2.5
      const liveLock = join(dir, `statfeed-${process.pid}.lock`);
      writeFileSync(liveLock, JSON.stringify({ pid: process.pid, port: viva, startedAt: new Date().toISOString() }));

      // the temporal assertion this test once lost, restored — a healthy
      // Statfeed answers in ~ms (measured), so this should be nowhere near even
      // LOCK_PING's own short timeout, let alone the production ~2.7s ceiling.
      const antes = Date.now();
      expect(await listenWithFallback(novaCopia(), viva, dir)).toEqual({ jaAbertoEm: viva });
      // two FAST probes (sweep + fresh re-check) against a
      // live Statfeed, no timeout on this path — the original 300ms bound still holds.
      expect(Date.now() - antes).toBeLessThan(300);

      expect(existsSync(deadLock)).toBe(false); // orphan opportunistically cleaned up
      expect(existsSync(liveLock)).toBe(true); // confirmed via HTTP — left alone
    });

    it('dead pid in the lock → falls back to HTTP (foreign occupant keeps walking ports), lock swept away', async () => {
      const dir = novoLockDir();
      const port = await ocuparComEstranho();
      const deadLock = join(dir, 'statfeed-999999.lock');
      writeFileSync(deadLock, JSON.stringify({ pid: 999999, port, startedAt: new Date().toISOString() }));

      const r = await listenWithFallback(novaCopia(), port, dir);
      expect(r).toHaveProperty('port'); // NOT jaAbertoEm — a dead pid grants nothing
      expect((r as { port: number }).port).toBeGreaterThan(port);
      expect(existsSync(deadLock)).toBe(false); // boot-time sweep (infra 66, item b) removed it
    });

    it('EPERM from process.kill (Windows: a live process we cannot signal — elevated Statfeed, protected pid) confirmed via HTTP → treated as ALIVE, lock never deleted', async () => {
      // Measured on Windows: protected/elevated pids (4, csrss, lsass)
      // answer process.kill(pid, 0) with EPERM, not ESRCH — EPERM means "exists, no
      // permission to signal it", not "gone". Treating any throw as dead (the original
      // bug) let an elevated Statfeed (Run as administrator / all-users installer) lose
      // its own lock to an unelevated prober that could never actually confirm it was dead.
      // EPERM alone still isn't enough — this test also confirms the
      // port genuinely answers as Statfeed before trusting it.
      const dir = novoLockDir();
      const viva = await subirStatfeed();
      const protectedPid = 4; // stand-in pid — we mock process.kill, never touch a real pid 4
      const lockFile = join(dir, `statfeed-${protectedPid}.lock`);
      writeFileSync(lockFile, JSON.stringify({ pid: protectedPid, port: viva, startedAt: new Date().toISOString() }));

      const killSpy = vi.spyOn(process, 'kill').mockImplementation((pid: number) => {
        if (pid === protectedPid) {
          throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
        }
        return true;
      });
      try {
        expect(await listenWithFallback(novaCopia(), viva, dir)).toEqual({ jaAbertoEm: viva });
        expect(existsSync(lockFile)).toBe(true); // EPERM + confirmed via HTTP — never deleted
      } finally {
        killSpy.mockRestore();
      }
    });

    it('EPERM from process.kill but the port does NOT answer as Statfeed → orphaned lock removed, does not block the boot', async () => {
      // Same protected/unsignalable pid as above, but this time nothing at the recorded
      // port is actually Statfeed (a reused protected pid coinciding with a foreign
      // occupant) — EPERM ("alive") must not be trusted on its own either.
      const dir = novoLockDir();
      const port = await ocuparComEstranho();
      const protectedPid = 4;
      const lockFile = join(dir, `statfeed-${protectedPid}.lock`);
      writeFileSync(lockFile, JSON.stringify({ pid: protectedPid, port, startedAt: new Date().toISOString() }));

      const killSpy = vi.spyOn(process, 'kill').mockImplementation((pid: number) => {
        if (pid === protectedPid) {
          throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
        }
        return true;
      });
      try {
        const r = await listenWithFallback(novaCopia(), port, dir);
        expect(r).toHaveProperty('port'); // NOT jaAbertoEm
        expect((r as { port: number }).port).toBeGreaterThan(port);
        expect(existsSync(lockFile)).toBe(false); // orphan removed
      } finally {
        killSpy.mockRestore();
      }
    });

    it('unrecognized errno from process.kill (neither ESRCH nor EPERM) → lock neither trusted nor deleted, falls back to HTTP', async () => {
      // Can't tell alive from dead here, so the only safe move is "do nothing to the
      // file and don't treat it as a match" — same posture as a corrupt lock.
      const dir = novoLockDir();
      const port = await ocuparComEstranho();
      const weirdPid = 42;
      const lockFile = join(dir, `statfeed-${weirdPid}.lock`);
      writeFileSync(lockFile, JSON.stringify({ pid: weirdPid, port, startedAt: new Date().toISOString() }));

      const killSpy = vi.spyOn(process, 'kill').mockImplementation((pid: number) => {
        if (pid === weirdPid) {
          throw Object.assign(new Error('EWEIRD'), { code: 'EWEIRD' });
        }
        return true;
      });
      try {
        const r = await listenWithFallback(novaCopia(), port, dir);
        expect(r).toHaveProperty('port'); // NOT jaAbertoEm — couldn't confirm alive
        expect((r as { port: number }).port).toBeGreaterThan(port);
        expect(existsSync(lockFile)).toBe(true); // NOT deleted — couldn't confirm dead either
      } finally {
        killSpy.mockRestore();
      }
    });

    it.each([
      ['0 — process.kill(0,0) on Windows returns true (signal to the PROBER itself, not a real pid)', 0, 0],
      ['-1 (negative)', -1, 1],
      ['1.5 (fractional)', 1.5, 1],
      ['"123" (string, not a number)', '123', 123],
    ])(
      'lock with invalid content pid (%s) → shortcut ignored, falls back to HTTP (adversarial review finding)',
      async (_descricao, pidInvalido, pidNoNome) => {
        const dir = novoLockDir();
        const port = await ocuparComEstranho();
        writeFileSync(
          join(dir, `statfeed-${pidNoNome}.lock`),
          JSON.stringify({ pid: pidInvalido, port, startedAt: new Date().toISOString() }),
        );

        const r = await listenWithFallback(novaCopia(), port, dir);
        expect(r).toHaveProperty('port'); // NOT jaAbertoEm — invalid pid gives no shortcut
        expect((r as { port: number }).port).toBeGreaterThan(port);
      },
    );

    it('lock file name disagrees with its own content → ignored (a renamed lock cannot forge a match)', async () => {
      const dir = novoLockDir();
      const port = await ocuparComEstranho();
      // filename says pid 111, content says our OWN (real, live) pid — the two have to
      // agree, or renaming any live process's lock onto another pid would forge jaAbertoEm.
      writeFileSync(
        join(dir, 'statfeed-111.lock'),
        JSON.stringify({ pid: process.pid, port, startedAt: new Date().toISOString() }),
      );

      const r = await listenWithFallback(novaCopia(), port, dir);
      expect(r).toHaveProperty('port'); // ignored → fallback, not jaAbertoEm
      expect((r as { port: number }).port).toBeGreaterThan(port);
    });

    it('different port in the lock (live pid) → shortcut ignored, falls back to HTTP', async () => {
      const dir = novoLockDir();
      const port = await ocuparComEstranho();
      writeFileSync(
        join(dir, `statfeed-${process.pid}.lock`),
        JSON.stringify({ pid: process.pid, port: port + 500, startedAt: new Date().toISOString() }),
      );

      const r = await listenWithFallback(novaCopia(), port, dir);
      expect(r).toHaveProperty('port');
      expect((r as { port: number }).port).toBeGreaterThan(port);
    });

    it('corrupt lock file → falls back to HTTP WITHOUT throwing', async () => {
      const dir = novoLockDir();
      const port = await ocuparComEstranho();
      writeFileSync(join(dir, `statfeed-${process.pid}.lock`), '{ this is not json');

      await expect(listenWithFallback(novaCopia(), port, dir)).resolves.toHaveProperty('port');
    });

    it('foreign occupant with NO lock files at all → walks to the neighbor port — installer QA scenario 2 does not regress', async () => {
      const dir = novoLockDir(); // directory exists, no lock file was ever written in it
      const port = await ocuparComEstranho();

      const r = await listenWithFallback(novaCopia(), port, dir);
      expect(r).toHaveProperty('port');
      expect((r as { port: number }).port).toBeGreaterThan(port);
    });

    it('zero state (no locks, free port): boots normally, writes its own statfeed-<pid>.lock, removes it on close', async () => {
      const dir = novoLockDir();
      const porta = await portaLivre();
      const copia = novaCopia();
      const ownLock = join(dir, `statfeed-${process.pid}.lock`);

      expect(await listenWithFallback(copia, porta, dir)).toEqual({ port: porta });
      const gravado = JSON.parse(readFileSync(ownLock, 'utf8'));
      expect(gravado).toEqual({ pid: process.pid, port: porta, startedAt: expect.any(String) });
      expect(() => new Date(gravado.startedAt).toISOString()).not.toThrow(); // startedAt is a valid ISO string

      await copia.close();
      segunda = undefined; // already closed here — the describe's afterEach won't close it again
      expect(existsSync(ownLock)).toBe(false); // onClose removed its own lock
    });

    it('rmSync failing in onClose (EBUSY/EPERM-style, e.g. antivirus holding the file) does not block close() from resolving', async () => {
      const dir = novoLockDir();
      const porta = await portaLivre();
      const copia = novaCopia();
      await listenWithFallback(copia, porta, dir);

      const rmSpy = vi.spyOn(fs, 'rmSync').mockImplementation(() => {
        throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
      });
      try {
        await expect(copia.close()).resolves.not.toThrow();
      } finally {
        rmSpy.mockRestore();
        segunda = undefined; // already closed here — the describe's afterEach won't close it again
      }
    });

    it('B publishes its own lock while A is closing → A only ever deletes its OWN file, B survives (the fix for an adversarial-review finding)', async () => {
      // The scenario with a single shared path: A starts closing with
      // a request still pending (onClose hasn't fired), the port is ALREADY free, B boots
      // on it and writes its lock over the SAME path A owned. The fix removes the
      // shared path instead of narrowing the race: A and B now write to DIFFERENT
      // filenames (one per pid), so there is nothing for A's close to read-then-delete —
      // it always targets its own filename only. "B" here is simulated with a different
      // pid so its lock lands on a different filename, exactly like a real second process
      // would; no real timing race is needed to prove the fix, because the fix is
      // structural (no shared path to race on), not timing-dependent.
      const dir = novoLockDir();
      const porta = await portaLivre();
      const copiaA = novaCopia();

      expect(await listenWithFallback(copiaA, porta, dir)).toEqual({ port: porta });
      const ownLockA = join(dir, `statfeed-${process.pid}.lock`);
      expect(existsSync(ownLockA)).toBe(true);

      const lockDoB = join(dir, `statfeed-${process.pid + 1}.lock`);
      const loteDoB = { pid: process.pid + 1, port: porta, startedAt: new Date().toISOString() };
      writeFileSync(lockDoB, JSON.stringify(loteDoB)); // B "won the race" and published its own lock

      await copiaA.close();
      segunda = undefined;

      expect(existsSync(ownLockA)).toBe(false); // A cleaned up its own lock
      expect(existsSync(lockDoB)).toBe(true); // B's lock survives A's close, untouched
      expect(JSON.parse(readFileSync(lockDoB, 'utf8'))).toEqual(loteDoB);
    });
  });
});
