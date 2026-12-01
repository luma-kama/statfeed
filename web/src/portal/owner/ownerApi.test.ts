// @vitest-environment jsdom
// web/src/portal/owner/ownerApi.test.ts — the portal's client for /api/me (multi-profile owner).
// The contract that matters here: errors are told apart by the body's `code`, never by HTTP status.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiCodeError } from '../api';
import { ownerApi, normalizeMe } from './ownerApi';

type Call = { url: string; method: string; body: unknown };

function stubFetch(respond: (c: Call) => { status?: number; body: unknown }): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const c: Call = { url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(c);
    const r = respond(c);
    const status = r.status ?? 200;
    return { ok: status < 400, status, url, json: async () => r.body } as Response;
  }));
  return calls;
}

const ME = { primaryId: 'Steam|1|0', name: 'Ana', profiles: [], candidates: [], suggestions: 'on', orphanMatches: 0 };

afterEach(() => { vi.unstubAllGlobals(); window.history.pushState({}, '', '/'); });

describe('ownerApi — routes and bodies', () => {
  it('GET /api/me', async () => {
    const calls = stubFetch(() => ({ body: ME }));
    await ownerApi.me();
    expect(calls).toEqual([{ url: '/api/me', method: 'GET', body: undefined }]);
  });

  it('claim POSTs the id; `confirm: true` only when asked', async () => {
    const calls = stubFetch(() => ({ body: { ...ME, ok: true, resultsFilled: 0 } }));
    await ownerApi.claim('Epic|9|0');
    await ownerApi.claim('Epic|9|0', true);
    expect(calls[0]).toMatchObject({ method: 'POST', url: '/api/me', body: { primaryId: 'Epic|9|0' } });
    expect(calls[1].body).toEqual({ primaryId: 'Epic|9|0', confirm: true });
  });

  it('remove DELETEs with the id encoded in the path', async () => {
    const calls = stubFetch(() => ({ body: { ...ME, ok: true } }));
    await ownerApi.remove('Epic|9|0');
    expect(calls[0]).toMatchObject({ method: 'DELETE', url: '/api/me/Epic%7C9%7C0' });
  });

  it('dismiss and suggestions use their own routes', async () => {
    const calls = stubFetch(() => ({ body: { ...ME, ok: true } }));
    await ownerApi.dismiss('Epic|9|0');
    await ownerApi.setSuggestions(false);
    expect(calls[0]).toMatchObject({ method: 'POST', url: '/api/me/dismiss', body: { primaryId: 'Epic|9|0' } });
    expect(calls[1]).toMatchObject({ method: 'POST', url: '/api/me/suggestions', body: { enabled: false } });
  });
});

describe('ownerApi — errors by `code`', () => {
  it('a 409 profile_shares_matches surfaces its code (and the 409 status is irrelevant to the caller)', async () => {
    stubFetch(() => ({ status: 409, body: { error: 'shares', code: 'profile_shares_matches', matches: 3 } }));
    const e = await ownerApi.claim('Epic|9|0').catch((x) => x);
    expect(e).toBeInstanceOf(ApiCodeError);
    expect((e as ApiCodeError).code).toBe('profile_shares_matches');
  });

  it('the other 409, profile_is_confirmed, is a different code', async () => {
    stubFetch(() => ({ status: 409, body: { error: 'confirmed', code: 'profile_is_confirmed' } }));
    const e = await ownerApi.dismiss('Steam|1|0').catch((x) => x);
    expect((e as ApiCodeError).code).toBe('profile_is_confirmed');
  });

  it('a body without JSON still throws an ApiCodeError, with no code', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 502, json: async () => { throw new SyntaxError('x'); } } as unknown as Response)));
    const e = await ownerApi.me().catch((x) => x);
    expect(e).toBeInstanceOf(ApiCodeError);
    expect((e as ApiCodeError).code).toBeUndefined();
  });
});

describe('ownerApi — ?names=synthetic', () => {
  const real = { ...ME, profiles: [{ primaryId: 'Steam|1|0', name: 'RealOwner', isMe: true, lastSeen: '2026-01-01T00:00:00Z', matches: 3 }],
    candidates: [{ primaryId: 'Epic|9|0', name: 'RealStranger', matches: 2, sameName: false, suggested: true, dismissed: false, sharedMatches: 0 }] };

  it('masks candidates also on a POST response (send() does not mask by itself); the Owner profiles keep the real name', async () => {
    window.history.pushState({}, '', '/?names=synthetic');
    stubFetch(() => ({ body: { ...real, ok: true } }));
    const out = await ownerApi.dismiss('Epic|9|0');
    expect(out.profiles[0].name).toBe('RealOwner');
    expect(out.candidates[0].name).not.toBe('RealStranger');
  });
});

describe('normalizeMe — a payload that is not an OwnerMe never breaks the page', () => {
  it('fills the missing parts with the zero state', () => {
    expect(normalizeMe({ key: 'x', value: null })).toMatchObject({ profiles: [], candidates: [], suggestions: 'on', orphanMatches: 0 });
    expect(normalizeMe(null).profiles).toEqual([]);
  });
});
