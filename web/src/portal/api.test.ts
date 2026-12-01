// @vitest-environment jsdom
// web/src/portal/api.test.ts — `get`/`send` are the single point of
// translation for API errors (by `code`, see the comment in api.ts). Mocks
// the global `fetch` (no test server — the translation is pure client logic).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { get, send } from './api';

function mockFetch(status: number, body: unknown, ok = status < 400): void {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok,
    status,
    url: '/api/x',
    json: async () => body,
  } as Response)));
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.lang = '';
});

describe('get/send — error translation by code (I18N-003)', () => {
  it('translates a known code in the current language (pt-BR)', async () => {
    document.documentElement.lang = 'pt-BR';
    mockFetch(404, { error: 'match not found', code: 'match_not_found' });
    await expect(get('/api/matches/999')).rejects.toThrow('Partida não encontrada.');
  });

  it('the same code translates to en when the current language is en', async () => {
    document.documentElement.lang = 'en';
    mockFetch(404, { error: 'match not found', code: 'match_not_found' });
    await expect(get('/api/matches/999')).rejects.toThrow('Match not found.');
  });

  it('a code the client doesn\'t know falls back: shows the server\'s error', async () => {
    document.documentElement.lang = 'pt-BR';
    mockFetch(400, { error: 'mensagem nova que o front ainda não conhece', code: 'code_novo_sem_traducao' });
    await expect(send('POST', '/api/periods', {})).rejects.toThrow('mensagem nova que o front ainda não conhece');
  });

  it('a response with no code (or no JSON body) falls back to the usual behavior', async () => {
    document.documentElement.lang = 'pt-BR';
    mockFetch(500, {});
    await expect(get('/api/x')).rejects.toThrow('/api/x → 500');
  });

  it('a non-JSON body (e.g. a raw network/proxy error) doesn\'t break — falls back to url → status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 502,
      url: '/api/x',
      json: async () => { throw new SyntaxError('Unexpected token'); },
    } as unknown as Response)));
    await expect(get('/api/x')).rejects.toThrow('/api/x → 502');
  });

  it('with no lang on the document, falls back to the pt-BR default', async () => {
    document.documentElement.lang = '';
    mockFetch(403, { error: 'host not allowed', code: 'host_not_allowed' });
    await expect(get('/api/periods')).rejects.toThrow('Host não permitido.');
  });

  it('an ok response doesn\'t go through the error path', async () => {
    mockFetch(200, { ok: true });
    await expect(get('/api/x')).resolves.toEqual({ ok: true });
  });
});

describe('get — ?names=synthetic flag (same precedence as ?skin=)', () => {
  afterEach(() => {
    window.history.pushState({}, '', '/');
  });

  it('without the flag: response passes through untouched (production)', async () => {
    window.history.pushState({}, '', '/#/dashboard');
    mockFetch(200, { reencontro: [{ name: 'Xeno_77', n: 4 }] });
    await expect(get('/api/stats/overview')).resolves.toEqual({ reencontro: [{ name: 'Xeno_77', n: 4 }] });
  });

  it('with ?names=synthetic: player names come out masked', async () => {
    window.history.pushState({}, '', '/?names=synthetic#/dashboard');
    mockFetch(200, { reencontro: [{ name: 'Xeno_77', n: 4 }] });
    const out = await get<{ reencontro: { name: string; n: number }[] }>('/api/stats/overview');
    expect(out.reencontro[0].name).not.toBe('Xeno_77');
    expect(out.reencontro[0].n).toBe(4);
  });

  it('any other query value (not "synthetic") doesn\'t turn the flag on', async () => {
    window.history.pushState({}, '', '/?names=1#/dashboard');
    mockFetch(200, { reencontro: [{ name: 'Xeno_77', n: 4 }] });
    const out = await get<{ reencontro: { name: string; n: number }[] }>('/api/stats/overview');
    expect(out.reencontro[0].name).toBe('Xeno_77');
  });
});
