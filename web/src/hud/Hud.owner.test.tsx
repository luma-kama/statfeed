// @vitest-environment jsdom
// web/src/hud/Hud.owner.test.tsx
// The profile-owner question at the screen level: the waiting-screen question (only in idle), the zero-state
// banner (not before /api/me answers), and "me" decided by id on the live surfaces.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OwnerCandidate, OwnerMe } from '../../../shared/dto';
import Hud from './Hud';
import { buildVitrineState } from './vitrine/vitrine';
import { VITRINE_ME, VITRINE_RESUMO, VITRINE_TOUCHES } from './vitrine/fixtures';
import type { VitrineOutput } from './vitrine/useVitrine';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const A = { primaryId: 'Steam|A', name: 'Vantage' };
const B = { primaryId: 'Epic|B', name: 'Vantage' };
const TROLL = { primaryId: 'Steam|troll', name: 'Vantage' };
const cand = (n: number, over: Partial<OwnerCandidate> = {}): OwnerCandidate => ({
  primaryId: `Epic|c${n}`, name: `Cand${n}`, matches: 4, sameName: false, suggested: true, dismissed: false, sharedMatches: 0, ...over,
});
const me = (over: Partial<OwnerMe> = {}): OwnerMe => ({
  primaryId: A.primaryId, name: A.name,
  profiles: [{ ...A, isMe: true, lastSeen: '', matches: 9 }, { ...B, isMe: true, lastSeen: '', matches: 3 }],
  candidates: [], suggestions: 'on', orphanMatches: 0, ...over,
});

let calls: { url: string; method: string; body: unknown }[];
let meBody: OwnerMe | 'fail';
let release: (() => void) | null;
let wsInstance: { onmessage?: (ev: { data: string }) => void; close: () => void };
let root: Root;
let el: HTMLDivElement;

function stubs(opts: { holdMe?: boolean } = {}) {
  calls = [];
  release = null;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: { method?: string; body?: string }) => {
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: init?.body ? JSON.parse(init.body) : undefined });
      if (url === '/api/me' && method === 'GET') {
        if (meBody === 'fail') return Promise.reject(new Error('down'));
        const body = meBody;
        if (opts.holdMe) return new Promise((res) => { release = () => res({ ok: true, json: () => Promise.resolve(body) }); });
        return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
      }
      if (method === 'POST') return Promise.resolve({ ok: true, json: () => Promise.resolve(meBody === 'fail' ? {} : { ...meBody, ok: true }) });
      return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    }),
  );
  vi.stubGlobal('WebSocket', vi.fn(function (this: typeof wsInstance) { this.close = vi.fn(); wsInstance = this; }));
}

async function mount(search = '') {
  window.history.pushState({}, '', `/hud${search}`);
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud />));
}
const send = (msg: unknown) => act(async () => wsInstance.onmessage?.({ data: JSON.stringify(msg) }));
const pl = (p: { primaryId: string; name: string }, team: number) => ({
  ...p, team, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0,
  boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
});
const live = (...ps: [{ primaryId: string; name: string }, number][]) => ({
  type: 'live', phase: 'live', score: [0, 0], clock: 100, overtime: false, players: ps.map(([p, t]) => pl(p, t)),
});
const posts = (url: string) => calls.filter((c) => c.method === 'POST' && c.url === url);
const click = (sel: string) => act(async () => { (el.querySelector(sel) as HTMLElement).click(); });

afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

describe('the zero-state banner', () => {
  it('does not flash before /api/me answers; appears when it answers with no Owner; the click POSTs and the banner goes', async () => {
    meBody = me({ profiles: [], primaryId: null, name: null });
    stubs({ holdMe: true });
    await mount();
    await send(live([A, 0], [TROLL, 1]));
    expect(el.querySelector('.choose-me'), 'banner before the GET resolved').toBeNull();
    await act(async () => release!());
    expect(el.querySelector('.choose-me')).not.toBeNull();
    meBody = me({ profiles: [{ ...A, isMe: true, lastSeen: '', matches: 0 }] });
    await click('.choose-me button');
    expect(posts('/api/me')).toHaveLength(1);
    expect(el.querySelector('.choose-me')).toBeNull();
    expect(el.querySelector('.owner-ask')).toBeNull();
  });

  it('GET fails: the banner appears as today', async () => {
    meBody = 'fail';
    stubs();
    await mount();
    await send(live([A, 0]));
    expect(el.querySelector('.choose-me')).not.toBeNull();
  });
});

describe('"me" by id on the live surfaces (and the homonym)', () => {
  it('B on the field: B card has data-me, the homonym with another id does not', async () => {
    meBody = me();
    stubs();
    await mount();
    await send(live([B, 1], [TROLL, 0]));
    const cards = [...el.querySelectorAll('[data-me]')];
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain('Vantage');
  });

  it('reloading mid-match with 2 profiles: the first live already has the right highlight (B)', async () => {
    meBody = me();
    stubs();
    await mount();
    await send(live([TROLL, 0], [B, 1]));
    const marked = el.querySelector('[data-me]')!;
    expect(marked).not.toBeNull();
    expect(el.querySelectorAll('[data-me]')).toHaveLength(1);
  });

  it('intro team panel (TeamPanel): one highlighted row, the homonym with another id is not', async () => {
    meBody = me();
    stubs();
    await mount();
    await send({ type: 'phase', phase: 'intro' });
    await send({ ...live([B, 1], [TROLL, 0]), phase: 'intro' });
    expect(el.querySelectorAll('.tp-player').length).toBe(2);
    expect(el.querySelectorAll('.tp-player.me')).toHaveLength(1);
  });
});

describe('the between-matches question', () => {
  const idle = async (cands: OwnerCandidate[], extra: Partial<OwnerMe> = {}, search = '') => {
    meBody = me({ candidates: cands, ...extra });
    stubs();
    await mount(search);
  };

  it('1 suggested: title, nick, platform and count; "mine" POSTs and the strip says where to undo', async () => {
    await idle([cand(1)]);
    const ask = el.querySelector('.owner-ask')!;
    expect(ask.textContent).toContain('Cand1');
    expect(ask.textContent).toContain('Epic');
    expect(ask.querySelector('[data-act="not-me"]')).not.toBeNull();
    meBody = me({ candidates: [] });
    await click('[data-act="mine"]');
    expect(posts('/api/me')[0].body).toEqual({ primaryId: 'Epic|c1' });
    expect(el.querySelector('[data-testid="owner-confirmed"]')?.textContent).toContain('Cand1');
    expect(el.querySelector('[data-act="mine"]')).toBeNull();
  });

  it('3 suggested: lists the three; "none of these" sends exactly 3 dismiss', async () => {
    await idle([cand(1), cand(2), cand(3), cand(4, { suggested: false }), cand(5, { dismissed: true, suggested: false })]);
    expect(el.querySelectorAll('.oq-row')).toHaveLength(3);
    meBody = me({ candidates: [] });
    await click('[data-act="not-me"]');
    expect(posts('/api/me/dismiss').map((c) => (c.body as { primaryId: string }).primaryId)).toEqual(['Epic|c1', 'Epic|c2', 'Epic|c3']);
  });

  it('more than three: no nick, no "none of these", no dismiss ever; "not now" posts nothing; "no other account" posts suggestions', async () => {
    await idle([1, 2, 3, 4, 5].map((n) => cand(n)));
    const ask = el.querySelector('.owner-ask')!;
    expect(ask.querySelector('[data-testid="owner-portal-line"]')).not.toBeNull();
    expect(ask.textContent).not.toMatch(/Cand\d/);
    expect(ask.querySelector('[data-act="not-me"]')).toBeNull();
    expect(ask.querySelector('[data-act="mine"]')).toBeNull();
    await click('[data-act="not-now"]');
    expect(el.querySelector('.owner-ask')).toBeNull();
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
  });

  it('more than three: "no other account" posts /api/me/suggestions and goes away', async () => {
    await idle([1, 2, 3, 4].map((n) => cand(n)));
    meBody = me({ candidates: [1, 2, 3, 4].map((n) => cand(n, { suggested: false })), suggestions: 'off' });
    await click('[data-act="no-other"]');
    expect(posts('/api/me/suggestions')[0].body).toEqual({ enabled: false });
    expect(posts('/api/me/dismiss')).toEqual([]);
    expect(el.querySelector('.owner-ask')).toBeNull();
  });

  it.each(['live', 'goal_replay', 'postgame', 'intro', 'freeplay'])('never in %s', async (phase) => {
    await idle([cand(1)]);
    expect(el.querySelector('.owner-ask')).not.toBeNull();
    await send({ type: 'phase', phase });
    expect(el.querySelector('.owner-ask')).toBeNull();
  });

  it('never with ?names=synthetic', async () => {
    await idle([cand(1)], {}, '?names=synthetic');
    expect(el.querySelector('.owner-ask')).toBeNull();
  });

  it('never in tape/vitrine/editor preview (a source is injected)', async () => {
    meBody = me({ candidates: [cand(1)] });
    stubs();
    const preview: VitrineOutput = {
      scene: 'idle', state: buildVitrineState('idle', Date.UTC(2026, 8, 1)), mePrimaryId: VITRINE_ME.primaryId, meName: VITRINE_ME.name,
      resumo: VITRINE_RESUMO, touches: VITRINE_TOUCHES, isExample: true,
    };
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<Hud preview={preview} />));
    expect(el.querySelector('.owner-ask')).toBeNull();
    expect(calls.filter((c) => c.url === '/api/me')).toEqual([]);
  });

  it('suggestions off from the start: nothing appears', async () => {
    await idle([cand(1)], { suggestions: 'off' });
    expect(el.querySelector('.owner-ask')).toBeNull();
  });
  it('one profile and a suggested candidate of another nick: asks', async () => {
    await idle([cand(1)], { profiles: [{ ...A, isMe: true, lastSeen: '', matches: 3 }] });
    expect(el.querySelector('.owner-ask')).not.toBeNull();
  });
});
