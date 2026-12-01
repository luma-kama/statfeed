// server/test/update-check.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readConfig, writeConfig } from '../src/config.js';
import { appVersion, podeContar, updateCheck, versaoMaisNova } from '../src/update-check.js';

function configTemp(inicial: Record<string, unknown> = {}): string {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'upd-')), 'config.json');
  if (Object.keys(inicial).length) writeConfig(inicial, file);
  return file;
}

/** A fake `fetch` that logs everything that passed through it. */
function fetchFalso(resposta: unknown = { version: '0.1.0' }, ok = true) {
  const chamadas: { url: string; init?: RequestInit }[] = [];
  const impl = (async (url: string | URL, init?: RequestInit) => {
    chamadas.push({ url: String(url), init });
    return { ok, json: async () => resposta } as unknown as Response;
  }) as unknown as typeof fetch;
  return { impl, chamadas };
}

const URLS = {
  updateLatestUrl: 'https://statfeed.gg/latest.json',
  updateCountUrl: 'https://exemplo.workers.dev/',
};

describe("update-check — off by default (turning it on is a maintainer decision)", () => {
  it('with no URL in the config, NOTHING leaves the machine', async () => {
    const { impl, chamadas } = fetchFalso();
    const r = await updateCheck({ configFile: configTemp(), fetchImpl: impl, versao: '0.1.0' });
    expect(r.status).toBe('desligado');
    // the assert that matters isn't the status: it's that no connection was opened
    expect(chamadas).toHaveLength(0);
  });

  it('with only the static URL, the counting ping does not happen', async () => {
    const { impl, chamadas } = fetchFalso({ version: '0.2.0' });
    const file = configTemp({ updateLatestUrl: URLS.updateLatestUrl });
    const r = await updateCheck({ configFile: file, fetchImpl: impl, versao: '0.1.0' });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].url).toBe(URLS.updateLatestUrl);
    expect(chamadas[0].init?.method).toBeUndefined(); // GET
    expect(r.novaVersao).toBe('0.2.0');
    expect(r.contou).toBe(false);
    expect(readConfig(file).updateCountedAt).toBeUndefined();
  });
});

describe('update-check — one count every 7 days, and nothing else', () => {
  it('counts the first time and does NOT count again on the same day', async () => {
    const file = configTemp(URLS);
    const agora = new Date(2026, 7, 29, 20, 0, 0);

    const primeira = fetchFalso();
    const r1 = await updateCheck({ configFile: file, fetchImpl: primeira.impl, versao: '0.1.0', agora });
    expect(r1.contou).toBe(true);
    expect(readConfig(file).updateCountedAt).toBe(agora.getTime());
    expect(primeira.chamadas.filter((c) => c.init?.method === 'POST')).toHaveLength(1);

    const segunda = fetchFalso();
    const r2 = await updateCheck({ configFile: file, fetchImpl: segunda.impl, versao: '0.1.0', agora });
    expect(r2.contou).toBe(false);
    expect(segunda.chamadas.filter((c) => c.init?.method === 'POST')).toHaveLength(0);
  });

  it('6 days and 23h does not count; 7 days counts', async () => {
    // the boundary is the whole point of the §11 decision: the window is anchored on
    // THIS instance's last check-in, not the calendar week's rollover — that's what
    // stops every instance in the world from writing to the KV on the same Monday
    const ancora = new Date(2026, 7, 29, 20, 0, 0).getTime();
    const quase = new Date(ancora + 7 * 24 * 3600_000 - 3600_000);
    const naHora = new Date(ancora + 7 * 24 * 3600_000);

    const a = fetchFalso();
    const r1 = await updateCheck({
      configFile: configTemp({ ...URLS, updateCountedAt: ancora }),
      fetchImpl: a.impl,
      versao: '0.1.0',
      agora: quase,
    });
    expect(r1.contou).toBe(false);

    const b = fetchFalso();
    const file = configTemp({ ...URLS, updateCountedAt: ancora });
    const r2 = await updateCheck({ configFile: file, fetchImpl: b.impl, versao: '0.1.0', agora: naHora });
    expect(r2.contou).toBe(true);
    // the anchor moves to the new check-in: the next window counts from here, not from
    // the old timestamp (otherwise the instance would go back to being glued to a fixed
    // calendar)
    expect(readConfig(file).updateCountedAt).toBe(naHora.getTime());
  });

  it('a clock running backward does not silence the instance forever', async () => {
    // a future timestamp (timezone adjustment, motherboard battery, a user fiddling with
    // it): without handling it, `agora - ultimo` goes negative, never reaches 7 days, and
    // the instance never counts again
    const file = configTemp({ ...URLS, updateCountedAt: new Date(2027, 0, 1).getTime() });
    const { impl } = fetchFalso();
    const agora = new Date(2026, 7, 29);
    const r = await updateCheck({ configFile: file, fetchImpl: impl, versao: '0.1.0', agora });
    expect(r.contou).toBe(true);
    expect(readConfig(file).updateCountedAt).toBe(agora.getTime());
  });

  it('a broken timestamp in the config (hand-edited) counts instead of silencing the instance', async () => {
    const file = configTemp({ ...URLS, updateCountedAt: 'ontem' });
    const { impl } = fetchFalso();
    const agora = new Date(2026, 7, 29);
    const r = await updateCheck({ configFile: file, fetchImpl: impl, versao: '0.1.0', agora });
    expect(r.contou).toBe(true);
    // and the broken value gets replaced with a good timestamp, without requiring anything from the user
    expect(readConfig(file).updateCountedAt).toBe(agora.getTime());
  });

  it('the old rule\'s key gets ERASED from the file on the first write', async () => {
    const file = configTemp({ ...URLS, updateCountedWeek: '2026-W35' });
    const { impl } = fetchFalso();
    await updateCheck({ configFile: file, fetchImpl: impl, versao: '0.1.0', agora: new Date(2026, 7, 29) });
    // the RAW file, not the object: what matters is what's left on disk for the user to read
    const cru = fs.readFileSync(file, 'utf8');
    expect(cru).not.toContain('updateCountedWeek');
    expect(cru).toContain('updateCountedAt');
    // and the rest of the config stays there — erasing the dead key can't take the live stuff with it
    expect(readConfig(file).updateCountUrl).toBe(URLS.updateCountUrl);
  });

  it("the ping's body is EXACTLY {version} — nothing else (the project's privacy rule and the published Privacy page)", async () => {
    const { impl, chamadas } = fetchFalso();
    await updateCheck({ configFile: configTemp(URLS), fetchImpl: impl, versao: '9.9.9', agora: new Date(2026, 7, 29) });
    const post = chamadas.find((c) => c.init?.method === 'POST');
    // if someone adds a field here, they broke the privacy rule and the Privacy page in the same
    // commit — this test is what makes that hurt before it reaches someone's machine
    expect(JSON.parse(String(post?.init?.body))).toEqual({ version: '9.9.9' });
  });
});

describe('update-check — failing must cost nothing', () => {
  it('network down: returns failed, does not throw, and does NOT move the anchor', async () => {
    const file = configTemp(URLS);
    const impl = (async () => {
      throw new Error('getaddrinfo ENOTFOUND');
    }) as unknown as typeof fetch;
    const r = await updateCheck({ configFile: file, fetchImpl: impl, versao: '0.1.0', agora: new Date(2026, 7, 29) });
    expect(r.status).toBe('falhou');
    expect(r.contou).toBe(false);
    // the window stays open: the rule is a COUNT every 7 days, and a ping that didn't
    // arrive counted nothing — so the next boot tries again
    expect(readConfig(file).updateCountedAt).toBeUndefined();
  });

  it('an error HTTP response also does not move the anchor', async () => {
    const file = configTemp(URLS);
    const { impl } = fetchFalso({ erro: 'oops' }, false);
    const r = await updateCheck({ configFile: file, fetchImpl: impl, versao: '0.1.0', agora: new Date(2026, 7, 29) });
    expect(r.contou).toBe(false);
    expect(readConfig(file).updateCountedAt).toBeUndefined();
  });

  it('a response with no version field does not become an update notice', async () => {
    const { impl } = fetchFalso({ qualquer: 'coisa' });
    const r = await updateCheck({ configFile: configTemp(URLS), fetchImpl: impl, versao: '0.1.0' });
    expect(r.status).toBe('ok');
    expect(r.latest).toBeNull();
    expect(r.novaVersao).toBeNull();
  });

  it('a published version equal or older does not become a notice', async () => {
    for (const publicada of ['0.1.0', '0.0.9']) {
      const { impl } = fetchFalso({ version: publicada });
      const r = await updateCheck({ configFile: configTemp(URLS), fetchImpl: impl, versao: '0.1.0' });
      expect(r.novaVersao).toBeNull();
    }
  });
});

describe('podeContar — the §11 moving window', () => {
  const ancora = new Date(2026, 7, 29, 20, 0, 0).getTime();
  const depois = (ms: number) => new Date(ancora + ms);

  it('counts the first time; not before 7 days; yes from 7 days on', () => {
    expect(podeContar(new Date(ancora), undefined)).toBe(true);
    expect(podeContar(depois(0), ancora)).toBe(false);
    expect(podeContar(depois(7 * 24 * 3600_000 - 1), ancora)).toBe(false);
    expect(podeContar(depois(7 * 24 * 3600_000), ancora)).toBe(true);
  });

  it('a future timestamp counts instead of locking up', () => {
    expect(podeContar(new Date(ancora), ancora + 60_000)).toBe(true);
  });

  it('a timestamp that isn\'t a finite number counts as absent, never as "already counted"', () => {
    // the config is a text file on the user's machine and nobody validates what's in it.
    // With a value like this, `agora - ultimo` becomes NaN — and since `NaN >= x` and
    // `NaN < 0` are both false, the instance would go silent FOREVER (found during QA).
    // It's the same effect the backward-clock clause exists to prevent, coming in
    // through another door.
    for (const lixo of ['ontem', Number.NaN, {}, [], null, true, '', '2026-W35', Infinity]) {
      expect(podeContar(new Date(ancora), lixo)).toBe(true);
    }
  });
});

describe('versaoMaisNova', () => {
  it('compares number by number, not as text', () => {
    // the case a string comparison gets wrong: '0.10.0' < '0.9.0' alphabetically
    expect(versaoMaisNova('0.10.0', '0.9.0')).toBe(true);
    expect(versaoMaisNova('0.9.0', '0.10.0')).toBe(false);
  });

  it('equal is not newer, and a pre-release suffix does not confuse it', () => {
    expect(versaoMaisNova('0.1.0', '0.1.0')).toBe(false);
    expect(versaoMaisNova('0.2.0', '0.1.0-beta')).toBe(true);
  });

  it('different lengths: 0.2 and 0.2.0 are the same thing', () => {
    expect(versaoMaisNova('0.2', '0.2.0')).toBe(false);
    expect(versaoMaisNova('0.2.1', '0.2')).toBe(true);
  });
});

describe('appVersion', () => {
  it('reads the version from package.json in development', () => {
    // in the packaged artifact there's no package.json at the root — there the value is
    // injected by the build (esbuild's define). Here the dev path has to work.
    expect(appVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('with no package.json alongside, returns the dev marker instead of throwing', () => {
    expect(appVersion(path.join(os.tmpdir(), 'lugar-nenhum'))).toBe('0.0.0-dev');
  });
});
