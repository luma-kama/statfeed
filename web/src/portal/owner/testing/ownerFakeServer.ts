// web/src/portal/owner/testing/ownerFakeServer.ts
// TEST-ONLY: imported by *.test.tsx only, never by the app (it imports vitest). A guard test keeps it out of the bundle graph.
// Test double of the server's Owner routes (server/src/owner.ts contract, shared/dto.ts) — a stateful `fetch` stub,
// so the tests exercise the real `get()`/`send()` and the real hook. Invented data only.
import { vi } from 'vitest';
import type { OwnerCandidate, OwnerMe, OwnerProfileDto } from '../ownerApi';

export interface FakeState {
  profiles: OwnerProfileDto[];
  candidates: OwnerCandidate[];
  suggestions: 'on' | 'off';
  orphanMatches: number;
  /** every request, in order: "POST /api/me {...}" */
  calls: string[];
  /** ids whose dismiss answers the 409 profile_is_confirmed */
  confirmedOnDismiss: Set<string>;
  /** makes GET /api/me answer 500 */
  meFails: boolean;
}

export const profile = (primaryId: string, name: string, matches: number, lastSeen = '2026-09-30T20:00:00Z'): OwnerProfileDto =>
  ({ primaryId, name, isMe: true, lastSeen, matches });
export const cand = (primaryId: string, name: string, over: Partial<OwnerCandidate> = {}): OwnerCandidate =>
  ({ primaryId, name, matches: 4, sameName: false, suggested: false, dismissed: false, sharedMatches: 0, ...over });

const PS = { matches: 1, wins: 1, losses: 0, winRate: 100, goals: 1, assists: 0, saves: 0, shots: 1, demos: 0, mvps: 0, perGame: { goals: 0, assists: 0, saves: 0, shots: 0, score: 0 }, shotAccuracy: 0, avgRating: 7 };

export function installFake(init: Partial<FakeState> = {}): FakeState {
  const st: FakeState = {
    profiles: [], candidates: [], suggestions: 'on', orphanMatches: 0, calls: [], confirmedOnDismiss: new Set(), meFails: false, ...init,
  };
  const me = (): OwnerMe => ({
    primaryId: st.profiles.at(-1)?.primaryId ?? null, name: st.profiles.at(-1)?.name ?? null,
    profiles: st.profiles, candidates: st.candidates.map((c) => ({ ...c, suggested: c.suggested && st.suggestions === 'on' })),
    suggestions: st.suggestions, orphanMatches: st.orphanMatches,
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    const reply = (status: number, b: unknown) => ({ ok: status < 400, status, url, json: async () => b } as Response);
    if (url.startsWith('/api/me')) {
      st.calls.push(`${method} ${url}${method === 'GET' ? '' : ' ' + JSON.stringify(body)}`);
      if (method === 'GET' && url === '/api/me') return st.meFails ? reply(500, { error: 'boom' }) : reply(200, me());
      if (method === 'POST' && url === '/api/me') {
        const c = st.candidates.find((x) => x.primaryId === body.primaryId);
        if (!c) return reply(404, { error: 'player not found', code: 'player_not_found' });
        if (c.sharedMatches > 0 && body.confirm !== true) return reply(409, { error: 'shares', code: 'profile_shares_matches', matches: c.sharedMatches });
        st.candidates = st.candidates.filter((x) => x !== c);
        st.profiles = [...st.profiles, profile(c.primaryId, c.name, c.matches)];
        st.orphanMatches = Math.max(0, st.orphanMatches - c.matches);
        return reply(200, { ...me(), ok: true, resultsFilled: c.matches });
      }
      if (method === 'DELETE') {
        const id = decodeURIComponent(url.slice('/api/me/'.length));
        const p = st.profiles.find((x) => x.primaryId === id);
        if (!p) return reply(404, { error: 'profile not found', code: 'profile_not_found' });
        st.profiles = st.profiles.filter((x) => x !== p);
        st.candidates = [...st.candidates, cand(p.primaryId, p.name, { matches: p.matches, dismissed: true })];
        return reply(200, { ...me(), ok: true });
      }
      if (method === 'POST' && url === '/api/me/dismiss') {
        if (st.confirmedOnDismiss.has(String(body.primaryId))) return reply(409, { error: 'confirmed', code: 'profile_is_confirmed' });
        st.candidates = st.candidates.map((c) => (c.primaryId === body.primaryId ? { ...c, dismissed: true, suggested: false } : c));
        return reply(200, { ...me(), ok: true });
      }
      if (method === 'POST' && url === '/api/me/suggestions') {
        st.suggestions = body.enabled ? 'on' : 'off';
        return reply(200, { ...me(), ok: true });
      }
    }
    st.calls.push(`${method} ${url}`);
    if (url.startsWith('/api/stats/overview')) {
      return reply(200, { stats: { ...PS, matches: st.profiles.reduce((a, p) => a + p.matches, 0) }, stats7: PS, series: [], recent: [], bests: [],
        streaks: { current: 0, best: 0, isRecord: false, bestAt: null }, reencontro: [] });
    }
    if (url.startsWith('/api/periods')) return reply(200, { auto: [], custom: [] });
    if (url.startsWith('/api/tournament')) return reply(200, { status: 'nenhum' });
    return reply(200, { key: url, value: null });
  }));
  return st;
}
