// @vitest-environment jsdom
// web/src/hud/Hud.ownerFooter.test.tsx
// While the owner question is pending it IS the footer strip of the waiting screen, in the place of the
// goals ticker (never a third row between the middle band and the footer: that row used to cover the session panel).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OwnerCandidate, OwnerMe } from '../../../shared/dto';
import Hud from './Hud';
import { VITRINE_RESUMO } from './vitrine/fixtures';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ME = { primaryId: 'Steam|A', name: 'Vantage' };
const cand = (n: number): OwnerCandidate => ({
  primaryId: `Epic|c${n}`, name: `Cand${n}`, matches: 4, sameName: false, suggested: true, dismissed: false, sharedMatches: 0,
});
const me = (candidates: OwnerCandidate[], over: Partial<OwnerMe> = {}): OwnerMe => ({
  primaryId: ME.primaryId, name: ME.name, profiles: [{ ...ME, isMe: true, lastSeen: '', matches: 9 }],
  candidates, suggestions: 'on', orphanMatches: 0, ...over,
});

let root: Root;
let el: HTMLDivElement;
let meBody: OwnerMe;
let postOk = true;

function stubs() {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: { method?: string }) => {
      const method = init?.method ?? 'GET';
      if (url === '/api/me' && method === 'GET') return Promise.resolve({ ok: true, json: () => Promise.resolve(meBody) });
      if (url === '/api/hud/summary') return Promise.resolve({ ok: true, json: () => Promise.resolve(VITRINE_RESUMO) });
      if (method === 'POST') return Promise.resolve({ ok: postOk, json: () => Promise.resolve(postOk ? { ...meBody, ok: true } : {}) });
      return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
    }),
  );
  vi.stubGlobal('WebSocket', vi.fn(function (this: { close: () => void }) { this.close = vi.fn(); }));
}

async function mount() {
  window.history.pushState({}, '', '/hud');
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud />));
}
const click = (sel: string) => act(async () => { (el.querySelector(sel) as HTMLElement).click(); });
const footer = () => el.querySelector('.idle-band[data-band="rodape"]')!;

afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
  postOk = true;
});

describe('the owner question is the footer strip', () => {
  it('zero state: no pending question, the ticker is there and the footer has no question', async () => {
    meBody = me([]);
    stubs();
    await mount();
    expect(el.querySelector('.owner-ask')).toBeNull();
    expect(footer().querySelector('.bests-ticker')).not.toBeNull();
  });

  it.each([1, 2, 3, 5])('%i suggested: the question sits in the footer band and the ticker is gone', async (n) => {
    meBody = me(Array.from({ length: n }, (_, i) => cand(i + 1)));
    stubs();
    await mount();
    expect(footer().querySelector('.owner-ask')).not.toBeNull();
    expect(el.querySelectorAll('.owner-ask')).toHaveLength(1);
    expect(el.querySelector('.bests-ticker')).toBeNull();
    // never a sibling of the bands: that was the third grid row that covered the session panel
    expect(el.querySelector('.idle > .owner-ask')).toBeNull();
  });

  it('the ticker comes back when the question leaves ("no other account" and the confirmation strip aside)', async () => {
    meBody = me([cand(1), cand(2), cand(3), cand(4)]);
    stubs();
    await mount();
    expect(el.querySelector('.bests-ticker')).toBeNull();
    meBody = me([cand(1), cand(2), cand(3), cand(4)].map((c) => ({ ...c, suggested: false })), { suggestions: 'off' });
    await click('[data-act="no-other"]');
    expect(el.querySelector('.owner-ask')).toBeNull();
    expect(footer().querySelector('.bests-ticker')).not.toBeNull();
    expect(footer().children).toHaveLength(1);
  });

  it('the confirmation strip and the error line live inside the same footer strip, with no ticker', async () => {
    meBody = me([cand(1)]);
    stubs();
    await mount();
    postOk = false;
    await click('[data-act="mine"]');
    expect(footer().querySelector('.owner-ask [data-testid="owner-error"]')).not.toBeNull();
    expect(el.querySelector('.bests-ticker')).toBeNull();
    postOk = true;
    meBody = me([]);
    await new Promise((r) => setTimeout(r, 450)); // action cooldown
    await click('[data-act="mine"]');
    expect(footer().querySelector('.owner-ask [data-testid="owner-confirmed"]')).not.toBeNull();
    expect(el.querySelector('.bests-ticker')).toBeNull();
  });

  it('confirmation + the suggestions still pending + the error line: all in the strip, in DOM order (confirmation, question, error)', async () => {
    meBody = me([cand(1), cand(2), cand(3)]);
    stubs();
    await mount();
    meBody = me([cand(2), cand(3)]); // the server answers with the rest of the suggestions
    await click('[data-act="mine"]');
    const ask = footer().querySelector('.owner-ask')!;
    expect(ask.querySelector('[data-testid="owner-confirmed"]')).not.toBeNull();
    expect(ask.querySelectorAll('.oq-row')).toHaveLength(2);
    expect(ask.querySelector('.oq-title')).not.toBeNull();
    expect(ask.querySelector('.oq-actions')).not.toBeNull();
    postOk = false;
    await new Promise((r) => setTimeout(r, 450)); // action cooldown
    await click('[data-act="mine"]');
    const order = [...ask.children].map((e) => e.className.split(' ')[0]);
    expect(order).toEqual(['oq-confirmed', 'oq-title', 'oq-list', 'oq-actions', 'oq-error']);
    expect(el.querySelector('.bests-ticker')).toBeNull();
  });
});
