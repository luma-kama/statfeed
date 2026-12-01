import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { criarSimulador } from '../src/simulator.js';

let server: net.Server | null = null;
afterEach(() => { server?.close(); server = null; });

const linhas = (n: number) => Array.from({ length: n }, (_, i) => JSON.stringify({ Event: 'UpdateState', i }));
const conectar = (port: number) => new Promise<net.Socket>((ok) => { const s = net.connect(port, '127.0.0.1', () => ok(s)); });

/**
 * Starts the simulator on a port the OS picks (`listen(0)`) and returns which one — no
 * hardcoded port. The two constants that used to live here (49331/49332) were
 * inside Windows's ephemeral range (49152-65535), which is where the OS pulls a port for
 * another process from: two agents once landed on the same port without knowing it and
 * silently contaminated captures. Ironic finding: the one hardcoding a port was exactly the
 * test that exists to prove the simulator refuses a second client. Same pattern as
 * `rl-config.test.ts#listenOn`, without the ask-close-use race window: here the simulator
 * itself keeps the port, directly.
 */
async function subir(opts: Omit<Parameters<typeof criarSimulador>[0], 'port'>): Promise<number> {
  server = criarSimulador({ ...opts, port: 0 });
  await new Promise((r) => server!.once('listening', r));
  return (server!.address() as net.AddressInfo).port;
}

describe('simulator', () => {
  // The live rating divides by the WALL clock, so the replay's cadence IS the rating's
  // denominator. With sleep-between-messages, Windows's timer (~15.6ms) overshoots by
  // 40% and accumulates; with an absolute deadline the error doesn't accumulate. This test
  // bites if someone goes back to a fixed sleep.
  it('delivers the requested cadence (absolute deadline, no accumulating timer error)', async () => {
    const port = await subir({ lines: linhas(400), delayMs: 10, log: () => {} });
    const sock = await conectar(port);
    let recebidas = 0;
    sock.on('data', (b) => { recebidas += (b.toString().match(/\{"Event"/g) ?? []).length; });
    const t0 = Date.now();
    await new Promise((r) => setTimeout(r, 2000));
    const taxa = recebidas / ((Date.now() - t0) / 1000);
    sock.destroy();
    // target 100 msg/s; loose tolerance because the test runs alongside others
    expect(taxa).toBeGreaterThan(80);
    expect(taxa).toBeLessThan(120);
  });

  it('refuses the second client (two collectors = duplicated matches)', async () => {
    const logs: string[] = [];
    const port = await subir({ lines: linhas(200), delayMs: 5, log: (m) => logs.push(m) });
    const a = await conectar(port);
    const b = await conectar(port);
    const fechou = new Promise<void>((ok) => b.on('close', () => ok()));
    await fechou;
    a.destroy();
    expect(logs.some((l) => l.includes('REFUSED'))).toBe(true);
  });

  // backlog infra 45: `servindo` turned on for the 1st client and never turned off — not on
  // close, not on error. If anything (a vitest worker, a reconnect) touched the port before
  // the real collector, the slot stayed stuck forever (an e2e flake found elsewhere, ~1/21).
  // The "one track at a time" rule should only hold WHILE the connection is alive — once
  // the client closes, the next connection has to be served.
  it('frees the slot when the 1st client closes: the next client is served (not refused forever)', async () => {
    const port = await subir({ lines: linhas(5), delayMs: 5, log: () => {} });
    const a = await conectar(port);
    await new Promise<void>((ok) => a.once('data', () => ok())); // A received at least 1 message
    const fechouA = new Promise<void>((ok) => a.once('close', () => ok()));
    a.destroy();
    await fechouA;

    // the CLIENT side's `close` fires before the SERVER processes the end of the
    // connection (the RST/FIN arrives via I/O, not on the same tick) — a real TCP race, not
    // a test flake. The Collector itself lives with this by reconnecting (`retryMs`); we
    // replicate the same pattern here instead of hardcoding a delay: try, and if it comes
    // back REFUSED (closed with no data), try again — event by event, no blind sleep. The `it`'s timeout is the cap.
    async function tentativa(): Promise<boolean> {
      const b = await conectar(port);
      return new Promise<boolean>((ok) => {
        b.once('error', () => ok(false));
        b.once('data', () => { b.destroy(); ok(true); });
        b.once('close', () => ok(false));
      });
    }
    let servido = false;
    let tentativas = 0;
    while (!servido && tentativas++ < 200) servido = await tentativa();
    expect(servido).toBe(true);
  }, 2000);
});
