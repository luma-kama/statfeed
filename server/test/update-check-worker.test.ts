// server/test/update-check-worker.test.ts
//
// Tests the `worker/update-check/` Worker — it's plain platform JS (no build, no
// dependencies), so it runs directly in the server's vitest with a fake KV. It lives
// HERE, not in its own workspace, because a third workspace with a runner and config
// just for two test files would weigh more than what it tests.
import { describe, expect, it } from 'vitest';
// @ts-expect-error — platform JS, no types: the Worker does not go through the server's tsc
import worker, { isoWeek } from '../../worker/update-check/src/index.js';

/** A fake KV: just the `get`/`put` the Worker uses, and the list of what was written. */
function kvFalso(inicial: Record<string, string> = {}) {
  const dados = new Map(Object.entries(inicial));
  const escritas: string[] = [];
  return {
    dados,
    escritas,
    get: async (k: string) => dados.get(k) ?? null,
    put: async (k: string, v: string) => {
      escritas.push(k);
      dados.set(k, v);
    },
  };
}

const ping = (corpo: unknown = { version: '0.1.0' }): Request =>
  new Request('https://exemplo.workers.dev/', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });

describe('the update-check worker — the count', () => {
  it("POST increments the week's counter", async () => {
    const COUNTS = kvFalso();
    const r = await worker.fetch(ping(), { COUNTS });
    expect(r.status).toBe(200);
    const chave = `count:${isoWeek(new Date())}`;
    expect(COUNTS.dados.get(chave)).toBe('1');
  });

  it('two pings add on top of what already existed', async () => {
    const chave = `count:${isoWeek(new Date())}`;
    const COUNTS = kvFalso({ [chave]: '41' });
    await worker.fetch(ping(), { COUNTS });
    await worker.fetch(ping(), { COUNTS });
    expect(COUNTS.dados.get(chave)).toBe('43');
  });

  it('a corrupted value in the KV does not zero the count to NaN', async () => {
    const chave = `count:${isoWeek(new Date())}`;
    const COUNTS = kvFalso({ [chave]: 'lixo' });
    await worker.fetch(ping(), { COUNTS });
    expect(COUNTS.dados.get(chave)).toBe('1');
  });

  it('an invalid body still counts: the instance is alive, which is the data point', async () => {
    const COUNTS = kvFalso();
    const r = await worker.fetch(
      new Request('https://exemplo.workers.dev/', { method: 'POST', body: 'isto não é json' }),
      { COUNTS },
    );
    expect(r.status).toBe(200);
    expect(COUNTS.escritas).toHaveLength(1);
  });
});

describe('the update-check worker — what it can NOT store (the privacy rule)', () => {
  it('the ONLY key written is the week\'s: the version does not enter the key', async () => {
    const COUNTS = kvFalso();
    await worker.fetch(ping({ version: '1.2.3' }), { COUNTS });
    await worker.fetch(ping({ version: '9.9.9' }), { COUNTS });
    // two different versions, one single key. Counting by version would be one more
    // dimension than the ADR authorizes, and the Privacy page promises ONE number, not a table.
    expect([...new Set(COUNTS.escritas)]).toEqual([`count:${isoWeek(new Date())}`]);
    expect([...COUNTS.dados.keys()]).toHaveLength(1);
  });

  it('extra fields in the body are discarded, not persisted', async () => {
    const COUNTS = kvFalso();
    await worker.fetch(ping({ version: '0.1.0', machineId: 'nao-devia-existir', ip: '1.2.3.4' }), { COUNTS });
    const gravado = JSON.stringify([...COUNTS.dados.entries()]);
    expect(gravado).not.toContain('nao-devia-existir');
    expect(gravado).not.toContain('1.2.3.4');
    expect(gravado).toBe(JSON.stringify([[`count:${isoWeek(new Date())}`, '1']]));
  });
});

describe('the update-check worker — the other routes', () => {
  it('GET returns the version and does NOT count (this is how you check the Worker is up)', async () => {
    const COUNTS = kvFalso();
    const r = await worker.fetch(new Request('https://exemplo.workers.dev/'), { COUNTS, LATEST_VERSION: '0.2.0' });
    expect(await r.json()).toEqual({ version: '0.2.0' });
    expect(COUNTS.escritas).toHaveLength(0);
  });

  it('with no LATEST_VERSION configured, responds null instead of inventing a version', async () => {
    const r = await worker.fetch(ping(), { COUNTS: kvFalso() });
    expect(await r.json()).toEqual({ version: null });
  });

  it('the count response must not be cacheable', async () => {
    const r = await worker.fetch(ping(), { COUNTS: kvFalso() });
    expect(r.headers.get('cache-control')).toBe('no-store');
  });

  it('an unknown route is 404 and a wrong method is 405 — neither one counts', async () => {
    const COUNTS = kvFalso();
    const r404 = await worker.fetch(new Request('https://exemplo.workers.dev/qualquer'), { COUNTS });
    const r405 = await worker.fetch(new Request('https://exemplo.workers.dev/', { method: 'DELETE' }), { COUNTS });
    expect([r404.status, r405.status]).toEqual([404, 405]);
    expect(COUNTS.escritas).toHaveLength(0);
  });
});

describe("the update-check worker — the server's week", () => {
  it('uses the same ISO rule as the client, so both sides talk about the same week', () => {
    expect(isoWeek(new Date(Date.UTC(2026, 7, 29)))).toBe('2026-W35');
    expect(isoWeek(new Date(Date.UTC(2027, 0, 1)))).toBe('2026-W53');
  });
});
