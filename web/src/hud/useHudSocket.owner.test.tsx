// @vitest-environment jsdom
// web/src/hud/useHudSocket.owner.test.tsx
// One profile owner, several Profiles in the HUD hook. Covers the profile resolved per
// frame, the first-tick guard, ONE `GET /api/me` per waiting screen, the answers by `code`, the
// between-matches question and the `ownerSeen` reset of the capture mode.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OwnerCandidate, OwnerMe } from '../../../shared/dto';
import { useHudSocket } from './useHudSocket';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const A = { primaryId: 'Steam|A', name: 'Vantage' };
const B = { primaryId: 'Epic|B', name: 'Vantage' };
const THIRD = { primaryId: 'Steam|troll', name: 'Vantage' };

const cand = (n: number, over: Partial<OwnerCandidate> = {}): OwnerCandidate => ({
  primaryId: `Epic|c${n}`, name: `Cand${n}`, matches: 4, sameName: false, suggested: true, dismissed: false, sharedMatches: 0, ...over,
});

function me(over: Partial<OwnerMe> = {}): OwnerMe {
  return {
    primaryId: A.primaryId,
    name: A.name,
    profiles: [
      { ...A, isMe: true, lastSeen: '2026-10-01', matches: 10 },
      { ...B, isMe: true, lastSeen: '2026-10-02', matches: 4 },
    ],
    candidates: [],
    suggestions: 'on',
    orphanMatches: 0,
    ...over,
  };
}

type Call = { url: string; method: string; body: unknown };
let calls: Call[];
let current: OwnerMe | 'fail';
let postReply: (url: string, body: unknown) => { status?: number; json: unknown };

function stubFetch() {
  calls = [];
  postReply = () => ({ json: { ...(current as OwnerMe), ok: true } });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: { method?: string; body?: string }) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });
      if (method === 'GET') {
        if (current === 'fail') return Promise.reject(new Error('down'));
        return Promise.resolve({ ok: true, json: () => Promise.resolve(current) });
      }
      const r = postReply(url, body);
      return Promise.resolve({ ok: (r.status ?? 200) < 400, status: r.status ?? 200, json: () => Promise.resolve(r.json) });
    }),
  );
}

function stubWs() {
  const box: { instance?: { onmessage?: (ev: { data: string }) => void; close: () => void } } = {};
  vi.stubGlobal(
    'WebSocket',
    vi.fn(function (this: { close: () => void }) {
      this.close = vi.fn();
      box.instance = this as unknown as { onmessage?: (ev: { data: string }) => void; close: () => void };
    }),
  );
  return box as { instance: { onmessage?: (ev: { data: string }) => void; close: () => void } };
}

type Hook = ReturnType<typeof useHudSocket>;
let hook: Hook;
let root: Root;
let el: HTMLDivElement;
function Harness() {
  hook = useHudSocket(false);
  return null;
}
async function mount() {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Harness />));
}
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

const player = (p: { primaryId: string; name: string }, team: number) => ({
  ...p, team, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0,
  boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
});
const live = (...ps: { primaryId: string; name: string; team: number }[]) => ({
  type: 'live', phase: 'live', score: [0, 0], clock: 100, overtime: false, players: ps.map((p) => player(p, p.team)),
});
const send = (ws: ReturnType<typeof stubWs>, msg: unknown) => act(async () => ws.instance.onmessage?.({ data: JSON.stringify(msg) }));
const gets = () => calls.filter((c) => c.method === 'GET' && c.url === '/api/me').length;
const posts = (url: string) => calls.filter((c) => c.method === 'POST' && c.url === url);

describe('profile resolved per frame', () => {
  it('D/B: with profile B on the field, "me" is B (not the compatibility pair A)', async () => {
    current = me();
    stubFetch();
    const ws = stubWs();
    await mount();
    expect(hook.mePrimaryId).toBe(A.primaryId); // outside a match: compatibility pair
    await send(ws, live({ ...B, team: 1 }, { ...THIRD, team: 0 }));
    expect(hook.mePrimaryId).toBe(B.primaryId);
    expect(hook.meName).toBe('Vantage');
  });

  it('M: a POST made with the match open shows up in the next live frame, without reloading', async () => {
    current = me({ profiles: [{ ...A, isMe: true, lastSeen: '', matches: 1 }] });
    stubFetch();
    const ws = stubWs();
    await mount();
    await send(ws, live({ ...B, team: 1 }));
    expect(hook.mePrimaryId).toBe(A.primaryId); // B is not mine yet
    current = me();
    await act(async () => hook.chooseMe(B.primaryId));
    await send(ws, live({ ...B, team: 1 }));
    expect(hook.mePrimaryId).toBe(B.primaryId);
  });
});

describe('first tick and failures', () => {
  it('meResolved is false until GET /api/me answers, true after', async () => {
    current = me();
    let release: (v: unknown) => void = () => {};
    stubFetch();
    (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(
      () => new Promise((res) => { release = res; }),
    );
    stubWs();
    await mount();
    expect(hook.meResolved).toBe(false);
    await act(async () => release({ ok: true, json: () => Promise.resolve(current) }));
    expect(hook.meResolved).toBe(true);
  });

  it('GET failure: resolved with no profiles (the zero-state banner appears as today)', async () => {
    current = 'fail';
    stubFetch();
    stubWs();
    await mount();
    expect(hook.meResolved).toBe(true);
    expect(hook.mePrimaryId).toBeNull();
  });

  it('old stub answering only { primaryId, name } still works (profile list built from the pair)', async () => {
    current = { primaryId: A.primaryId, name: A.name } as unknown as OwnerMe;
    stubFetch();
    const ws = stubWs();
    await mount();
    await send(ws, live({ ...A, team: 0 }));
    expect(hook.mePrimaryId).toBe(A.primaryId);
  });
});

describe('GET /api/me once per waiting screen', () => {
  it('no refetch per frame; one more when the phase returns to idle', async () => {
    current = me();
    stubFetch();
    const ws = stubWs();
    await mount();
    expect(gets()).toBe(1);
    for (let i = 0; i < 12; i++) await send(ws, live({ ...B, team: 1 }));
    expect(gets()).toBe(1);
    await send(ws, { type: 'phase', phase: 'postgame' });
    expect(gets()).toBe(1);
    await send(ws, { type: 'phase', phase: 'idle' });
    expect(gets()).toBe(2);
    await send(ws, { type: 'phase', phase: 'idle' });
    expect(gets()).toBe(2);
  });
});

describe('chooseMe answers by code', () => {
  it('409 profile_shares_matches: nothing is applied, state is refetched', async () => {
    current = me({ profiles: [], primaryId: null, name: null });
    stubFetch();
    stubWs();
    await mount();
    postReply = () => ({ status: 409, json: { error: 'x', code: 'profile_shares_matches', matches: 2 } });
    await act(async () => hook.chooseMe(A.primaryId));
    expect(hook.mePrimaryId).toBeNull();
    expect(gets()).toBe(2);
  });

  it('ok without a profile list (old server): optimistic pair keeps the old behavior', async () => {
    current = { primaryId: null, name: null } as unknown as OwnerMe;
    stubFetch();
    const ws = stubWs();
    await mount();
    await send(ws, live({ ...A, team: 0 }));
    postReply = () => ({ json: { ok: true } });
    await act(async () => hook.chooseMe(A.primaryId));
    expect(hook.mePrimaryId).toBe(A.primaryId);
  });
});

describe('between-matches question', () => {
  const idleWith = async (candidates: OwnerCandidate[], extra: Partial<OwnerMe> = {}) => {
    current = me({ candidates, ...extra });
    stubFetch();
    const ws = stubWs();
    await mount();
    return ws;
  };

  it('asks only in idle: not in live, goal_replay, postgame, intro or freeplay', async () => {
    const ws = await idleWith([cand(1)]);
    expect(hook.ownerPrompt?.prompt).toEqual({ kind: 'ask', candidates: [cand(1)] });
    for (const phase of ['live', 'goal_replay', 'postgame', 'intro', 'freeplay']) {
      await send(ws, { type: 'phase', phase });
      expect(hook.ownerPrompt, phase).toBeNull();
    }
  });

  it('never asks with ?names=synthetic', async () => {
    window.history.pushState({}, '', '/hud?names=synthetic');
    await idleWith([cand(1)]);
    expect(hook.ownerPrompt).toBeNull();
  });

  it('"mine": POST /api/me, then the strip tells where to undo it until the end of the screen', async () => {
    await idleWith([cand(1)]);
    current = me({ candidates: [] });
    await act(async () => hook.ownerPrompt!.confirm('Epic|c1'));
    expect(posts('/api/me')).toEqual([expect.objectContaining({ body: { primaryId: 'Epic|c1' } })]);
    expect(hook.ownerPrompt?.prompt).toBeNull();
    expect(hook.ownerPrompt?.confirmed).toBe('Cand1');
  });

  it('confirmed strip dies when the screen ends', async () => {
    const wsBox = await idleWith([cand(1)]);
    current = me({ candidates: [] });
    await act(async () => hook.ownerPrompt!.confirm('Epic|c1'));
    await send(wsBox, { type: 'phase', phase: 'intro' });
    await send(wsBox, { type: 'phase', phase: 'idle' });
    expect(hook.ownerPrompt).toBeNull();
  });

  it('"not me" with 3 suggested: exactly 3 dismiss, then refetch; a profile_is_confirmed does not abort the rest', async () => {
    await idleWith([cand(1), cand(2), cand(3)]);
    postReply = (url, body) =>
      url === '/api/me/dismiss' && (body as { primaryId: string }).primaryId === 'Epic|c2'
        ? { status: 409, json: { error: 'x', code: 'profile_is_confirmed' } }
        : { json: { ok: true } };
    const before = gets();
    current = me({ candidates: [] });
    await act(async () => hook.ownerPrompt!.dismiss(['Epic|c1', 'Epic|c2', 'Epic|c3']));
    expect(posts('/api/me/dismiss').map((c) => (c.body as { primaryId: string }).primaryId)).toEqual(['Epic|c1', 'Epic|c2', 'Epic|c3']);
    expect(gets()).toBe(before + 1);
    expect(hook.ownerPrompt).toBeNull();
  });

  it('more than three: portal line, "not now" sends nothing and silences it; "no other account" POSTs suggestions', async () => {
    const wsBox = await idleWith([1, 2, 3, 4, 5].map((n) => cand(n)));
    expect(hook.ownerPrompt?.prompt).toEqual({ kind: 'portal' });
    await act(async () => hook.ownerPrompt!.snooze());
    expect(hook.ownerPrompt).toBeNull();
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
    // back after the session ends
    await send(wsBox, { type: 'session-ended' });
    expect(hook.ownerPrompt?.prompt).toEqual({ kind: 'portal' });
    current = me({ candidates: [1, 2, 3, 4, 5].map((n) => cand(n, { suggested: false })), suggestions: 'off' });
    await act(async () => hook.ownerPrompt!.disableSuggestions());
    expect(posts('/api/me/suggestions')).toEqual([expect.objectContaining({ body: { enabled: false } })]);
    expect(posts('/api/me/dismiss')).toEqual([]);
    expect(hook.ownerPrompt).toBeNull();
  });

  it('suggestions off from the start: nothing, and a candidate arriving in a refetch does not bring it back', async () => {
    const wsBox = await idleWith([cand(1)], { suggestions: 'off' });
    expect(hook.ownerPrompt).toBeNull();
    await send(wsBox, { type: 'phase', phase: 'intro' });
    current = me({ candidates: [cand(9)], suggestions: 'off' });
    await send(wsBox, { type: 'phase', phase: 'idle' });
    expect(hook.ownerPrompt).toBeNull();
  });

  it('one account only and a suggested candidate: the question appears (U with candidate)', async () => {
    await idleWith([cand(1, { sameName: false })], {
      profiles: [{ ...A, isMe: true, lastSeen: '', matches: 3 }],
    });
    expect(hook.ownerPrompt?.prompt?.kind).toBe('ask');
  });
});

describe('?names=synthetic: ownerSeen is zeroed when the match turns', () => {
  it('after an intro, a name-only event with the Owner nick is masked until the id is seen again', async () => {
    window.history.pushState({}, '', '/hud?names=synthetic');
    current = me();
    stubFetch();
    const ws = stubWs();
    await mount();
    const feedFromNick = { type: 'feed', eventType: 'Goal', playerName: 'Vantage', team: 0, gameTime: 1, wallClock: 1 };
    await send(ws, live({ ...A, team: 0 }));
    await send(ws, feedFromNick);
    expect(hook.state.feed[0]?.playerName).toBe('Vantage'); // seen by id: in clear
    await send(ws, { type: 'phase', phase: 'intro' });
    await send(ws, feedFromNick);
    expect(hook.state.feed[0]?.playerName).not.toBe('Vantage'); // homonym-safe: seen memory zeroed
    await send(ws, live({ ...A, team: 0 }));
    await send(ws, feedFromNick);
    expect(hook.state.feed[0]?.playerName).toBe('Vantage');
  });
});

describe('a failed GET never erases an identity already loaded', () => {
  const scenario = async (breakIt: () => void) => {
    current = me({ profiles: [{ ...A, isMe: true, lastSeen: '', matches: 5 }] });
    stubFetch();
    const ws = stubWs();
    await mount();
    await send(ws, live({ ...A, team: 0 }));
    expect(hook.mePrimaryId).toBe(A.primaryId);
    await send(ws, { type: 'phase', phase: 'postgame' });
    breakIt();
    await send(ws, { type: 'phase', phase: 'idle' });
    await send(ws, { type: 'phase', phase: 'intro' });
    await send(ws, live({ ...A, team: 0 }));
    expect(hook.mePrimaryId).toBe(A.primaryId);
    expect(hook.meResolved).toBe(true);
    return ws;
  };
  it('network rejection keeps the identity', async () => {
    await scenario(() => { current = 'fail'; });
  });
  it('a 500 with a JSON body keeps the identity', async () => {
    const real = globalThis.fetch as unknown as (url: string, init?: { method?: string }) => Promise<unknown>;
    await scenario(() => {
      const f = vi.fn((url: string, init?: { method?: string }): Promise<unknown> =>
        (init?.method ?? 'GET') === 'GET' && url === '/api/me'
          ? Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ statusCode: 500, error: 'x', message: 'y' }) })
          : real(url, init));
      vi.stubGlobal('fetch', f);
    });
  });
  it('a 200 whose body has no expected shape keeps the identity; the next idle tries again and recovers', async () => {
    const ws = await scenario(() => { current = {} as unknown as OwnerMe; });
    current = me({ profiles: [{ ...B, isMe: true, lastSeen: '', matches: 1 }], primaryId: B.primaryId });
    await send(ws, { type: 'phase', phase: 'postgame' });
    await send(ws, { type: 'phase', phase: 'idle' });
    await send(ws, { type: 'phase', phase: 'intro' });
    await send(ws, live({ ...B, team: 0 }));
    expect(hook.mePrimaryId).toBe(B.primaryId);
  });
});

describe('answers and races', () => {
  it('a mutation reply is not overwritten by an older GET still in flight', async () => {
    current = me({ profiles: [], primaryId: null, name: null });
    stubFetch();
    const ws = stubWs();
    await mount();
    const f = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const impl = f.getMockImplementation() as (url: string, init?: { method?: string }) => Promise<unknown>;
    let releaseOld: (v: unknown) => void = () => {};
    f.mockImplementationOnce(() => new Promise((res) => { releaseOld = res; })); // the next GET hangs
    await send(ws, { type: 'phase', phase: 'postgame' });
    await send(ws, { type: 'phase', phase: 'idle' }); // starts the hanging GET
    current = me({ profiles: [{ ...A, isMe: true, lastSeen: '', matches: 1 }] });
    f.mockImplementation(impl);
    await act(async () => hook.chooseMe(A.primaryId));
    expect(hook.mePrimaryId).toBe(A.primaryId);
    await act(async () => releaseOld({ ok: true, json: () => Promise.resolve({ primaryId: null, name: null, profiles: [], candidates: [], suggestions: 'on', orphanMatches: 0 }) }));
    expect(hook.mePrimaryId).toBe(A.primaryId);
  });
});

describe('question actions', () => {
  const setup = async (cands: OwnerCandidate[]) => {
    current = me({ candidates: cands });
    stubFetch();
    const ws = stubWs();
    await mount();
    return ws;
  };

  it('double click: one request; accepted again only after the interval', async () => {
    vi.useFakeTimers();
    try {
      await setup([cand(1), cand(2)]);
      current = me({ candidates: [cand(2)] });
      await act(async () => { void hook.ownerPrompt!.confirm('Epic|c1'); void hook.ownerPrompt!.confirm('Epic|c2'); });
      await act(async () => { await vi.advanceTimersByTimeAsync(100); });
      expect(posts('/api/me')).toHaveLength(1);
      await act(async () => { void hook.ownerPrompt!.confirm('Epic|c2'); });
      expect(posts('/api/me')).toHaveLength(1); // still inside the interval
      await act(async () => { await vi.advanceTimersByTimeAsync(500); });
      await act(async () => { void hook.ownerPrompt!.confirm('Epic|c2'); });
      expect(posts('/api/me')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a non-2xx reply is a failure even if the body has no code: error line, nothing confirmed', async () => {
    await setup([cand(1)]);
    postReply = () => ({ status: 403, json: { message: 'forbidden' } });
    await act(async () => hook.ownerPrompt!.confirm('Epic|c1'));
    expect(hook.ownerPrompt?.error).toBe('failed');
    expect(hook.ownerPrompt?.confirmed).toBeNull();
  });

  it('profile_shares_matches sends to the portal; the error clears on the next action', async () => {
    vi.useFakeTimers();
    try {
      await setup([cand(1)]);
      postReply = () => ({ status: 409, json: { error: 'x', code: 'profile_shares_matches' } });
      await act(async () => { await hook.ownerPrompt!.confirm('Epic|c1'); });
      expect(hook.ownerPrompt?.error).toBe('portal');
      await act(async () => { await vi.advanceTimersByTimeAsync(600); });
      postReply = () => ({ json: { ...(current as OwnerMe), ok: true } });
      await act(async () => { await hook.ownerPrompt!.dismiss(['Epic|c1']); });
      expect(hook.ownerPrompt?.error ?? null).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a "mine" that resolves after the screen ended shows no confirmation on the next waiting screen', async () => {
    const ws = await setup([cand(1)]);
    let finish: () => void = () => {};
    const f = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const impl = f.getMockImplementation()!;
    f.mockImplementation((url: string, init?: { method?: string }) =>
      init?.method === 'POST' ? new Promise((res) => { finish = () => res({ ok: true, status: 200, json: () => Promise.resolve({ ...me({ candidates: [] }), ok: true }) }); }) : (impl as unknown as (u: string, i?: unknown) => unknown)(url, init));
    let pending: Promise<void> = Promise.resolve();
    await act(async () => { pending = hook.ownerPrompt!.confirm('Epic|c1'); });
    await send(ws, { type: 'phase', phase: 'intro' });
    await act(async () => { finish(); await pending; });
    await send(ws, { type: 'phase', phase: 'postgame' });
    await send(ws, { type: 'phase', phase: 'idle' });
    expect(hook.ownerPrompt?.confirmed ?? null).toBeNull();
  });
});

describe('?names=synthetic: ownerSeen also zeroed on match-ended, session-ended and reconnect', () => {
  const feed = { type: 'feed', eventType: 'Goal', playerName: 'Vantage', team: 0, gameTime: 1, wallClock: 1 };
  const prime = async () => {
    window.history.pushState({}, '', '/hud?names=synthetic');
    current = me();
    stubFetch();
    const ws = stubWs();
    await mount();
    await send(ws, live({ ...A, team: 0 }));
    await send(ws, feed);
    expect(hook.state.feed[0]?.playerName).toBe('Vantage');
    return ws;
  };
  it.each(['match-ended', 'session-ended'])('after %s a name-only event is masked', async (type) => {
    const ws = await prime();
    await send(ws, { type, scores: [] });
    await send(ws, feed);
    expect(hook.state.feed[0]?.playerName).not.toBe('Vantage');
  });
  it('after a reconnect a name-only event is masked until the id is seen again', async () => {
    vi.useFakeTimers();
    try {
      const ws = await prime();
      await act(async () => { (ws.instance as unknown as { onclose?: () => void }).onclose?.(); await vi.advanceTimersByTimeAsync(2100); });
      const ws2 = (globalThis.WebSocket as unknown as { mock: { contexts: { onmessage?: (ev: { data: string }) => void }[] } }).mock.contexts.at(-1)!;
      await act(async () => ws2.onmessage?.({ data: JSON.stringify(feed) }));
      expect(hook.state.feed[0]?.playerName).not.toBe('Vantage');
    } finally {
      vi.useRealTimers();
    }
  });
});
