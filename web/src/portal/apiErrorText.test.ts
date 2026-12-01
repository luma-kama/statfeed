// @vitest-environment jsdom
// web/src/portal/apiErrorText.test.ts
// Pages that show `String(e)` (useApi, Periods, Ranks) must print exactly what they printed before `ApiCodeError`
// existed: "Error: <message>" — not "ApiCodeError: <message>".
import { afterEach, describe, expect, it, vi } from 'vitest';
import { get, send } from './api';

afterEach(() => { vi.unstubAllGlobals(); document.documentElement.lang = ''; });
const fail = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status, url: '/api/x', json: async () => body } as Response)));

describe('error text seen on the pages that were not touched', () => {
  it('no code, no body: "Error: /api/x → 500", as on master', async () => {
    fail(500, {});
    expect(String(await get('/api/x').catch((e) => e))).toBe('Error: /api/x → 500');
  });
  it('translated code: the error shows the dictionary text for match_not_found (pt-BR)', async () => {
    document.documentElement.lang = 'pt-BR';
    fail(404, { error: 'x', code: 'match_not_found' });
    expect(String(await send('POST', '/api/x').catch((e) => e))).toBe('Error: Partida não encontrada.');
  });
  it('unknown code falls back to the server text: "Error: <error>"', async () => {
    fail(400, { error: 'texto do servidor', code: 'code_sem_chave' });
    expect(String(await get('/api/x').catch((e) => e))).toBe('Error: texto do servidor');
  });
});
