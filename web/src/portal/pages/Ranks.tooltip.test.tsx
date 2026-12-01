// @vitest-environment jsdom
// web/src/portal/pages/Ranks.tooltip.test.tsx
// The rank chart's tooltip is an HTML STRING (`data-tip`) that the delegated <Tips/> hands to `innerHTML`. Every
// value that reaches it from the API has to leave `tipRank` escaped: a rank entry stored with markup in `recordedAt`
// (the server used to accept any text that `Date.parse` could read) would otherwise turn into live elements in the
// portal. `rank` and `division` are checked the same way — the client does not trust the type the API promises.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Ranks, { tipRank } from './Ranks';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const T = (k: string): string => (k === 'divN' ? 'Div {n}' : k);

const HOSTILE_DATE = '<img src=x onerror="alert(1)"> 2026';
const HOSTILE_RANK = '<b id="inj-rank">Gold</b>';
const HOSTILE_DIVISION = '<i id="inj-div">3</i>' as unknown as number; // typed number | null, but JSON can carry anything

/** the tags a browser creates when it parses this tooltip HTML, in document order (parsed into an inert document) */
function tagsOf(html: string): string[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.body.querySelectorAll('*')].map((n) => n.tagName);
}

describe('tipRank — the tooltip HTML never carries API text as markup', () => {
  it('a normal entry renders exactly as before (the escape does not change plain text)', () => {
    const html = tipRank({ id: 1, playlist: '2v2', rank: 'Grand Champion', division: 2, recordedAt: '2026-06-01' }, T);
    expect(html).toBe('<span class="tt-title">Grand Champion Div 2</span><br><span class="tt-muted">2026-06-01</span>');
  });

  it('a null division adds no division fragment', () => {
    const html = tipRank({ id: 1, playlist: '2v2', rank: 'Gold', division: null, recordedAt: '2026-06-01' }, T);
    expect(html).toBe('<span class="tt-title">Gold</span><br><span class="tt-muted">2026-06-01</span>');
  });

  it('a hostile recordedAt comes out escaped: no element is created from it', () => {
    const html = tipRank({ id: 1, playlist: '2v2', rank: 'Gold', division: 1, recordedAt: HOSTILE_DATE }, T);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt; 2026');
    expect(tagsOf(html)).toEqual(['SPAN', 'BR', 'SPAN']); // the two spans and the break the function itself writes
  });

  it('a hostile rank comes out escaped', () => {
    const html = tipRank({ id: 1, playlist: '2v2', rank: HOSTILE_RANK, division: 1, recordedAt: '2026-06-01' }, T);
    expect(html).not.toContain('<b id=');
    expect(html).toContain('&lt;b id=&quot;inj-rank&quot;&gt;Gold&lt;/b&gt;');
    expect(tagsOf(html)).toEqual(['SPAN', 'BR', 'SPAN']);
  });

  it('a hostile division comes out escaped', () => {
    const html = tipRank({ id: 1, playlist: '2v2', rank: 'Gold', division: HOSTILE_DIVISION, recordedAt: '2026-06-01' }, T);
    expect(html).not.toContain('<i id=');
    expect(html).toContain('&lt;i id=&quot;inj-div&quot;&gt;3&lt;/i&gt;');
    expect(tagsOf(html)).toEqual(['SPAN', 'BR', 'SPAN']);
  });

  it('ampersands are escaped too, so a literal "&amp;" typed by someone shows as typed', () => {
    const html = tipRank({ id: 1, playlist: '2v2', rank: 'Gold', division: 1, recordedAt: '&amp;' }, T);
    expect(html).toContain('<span class="tt-muted">&amp;amp;</span>');
  });

  it('a value that is not a string (the type promises one, a stored row can hold another) is written as text and never throws', () => {
    const html = tipRank({ id: 1, playlist: '2v2', rank: 'Gold', division: 1, recordedAt: 20260601 as unknown as string }, T);
    expect(html).toBe('<span class="tt-title">Gold Div 1</span><br><span class="tt-muted">20260601</span>');
  });
});

describe('Ranks page — hovering a chart point with hostile stored values', () => {
  let root: Root | null = null;
  let el: HTMLDivElement | null = null;

  afterEach(() => {
    if (root) act(() => root!.unmount());
    el?.remove();
    root = null; el = null;
    vi.unstubAllGlobals();
  });

  function rankFixture() {
    const ok = { id: 1, playlist: '2v2', rank: 'Diamond', division: 2, recordedAt: '2026-06-01' };
    // division stays numeric here: the unit tests above cover a hostile one, and a string would only add a NaN
    // chart position (a React warning) that has nothing to do with the tooltip
    const bad = { id: 2, playlist: '2v2', rank: HOSTILE_RANK, division: 3, recordedAt: HOSTILE_DATE };
    return {
      latest: [bad],
      history: { '1v1': [], '2v2': [ok, bad], '3v3': [] },
      vocab: { playlists: ['1v1', '2v2', '3v3'], ranks: ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Champion', 'Grand Champion', 'Supersonic Legend'] },
    };
  }

  async function mount(): Promise<HTMLDivElement> {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, status: 200, url, json: async () => rankFixture() }) as Response));
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => { root!.render(<Ranks />); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    return el;
  }

  it('the tooltip the browser builds holds the hostile text as TEXT — no injected element, no attribute', async () => {
    const page = await mount();
    const points = page.querySelectorAll('circle[data-tip]');
    expect(points).toHaveLength(2);
    const hostilePoint = points[1];
    expect(hostilePoint.getAttribute('data-tip')).not.toContain('<img');

    await act(async () => { hostilePoint.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 20, clientY: 20 })); });

    const tooltip = page.querySelector('.tooltip') as HTMLElement;
    expect(tooltip.style.display).toBe('block');
    expect([...tooltip.querySelectorAll('*')].map((n) => n.tagName)).toEqual(['SPAN', 'BR', 'SPAN']);
    expect(tooltip.querySelector('img, b, i')).toBeNull();
    expect(tooltip.textContent).toContain(HOSTILE_DATE); // what the user sees is exactly what was stored
    expect(tooltip.textContent).toContain(HOSTILE_RANK);
    expect(page.querySelector('img')).toBeNull(); // nor did the rest of the page grow one
  });

  it('a normal point still shows its rank, division and date', async () => {
    const page = await mount();
    const first = page.querySelectorAll('circle[data-tip]')[0];
    await act(async () => { first.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 20, clientY: 20 })); });
    const tooltip = page.querySelector('.tooltip') as HTMLElement;
    expect(tooltip.querySelector('.tt-title')?.textContent).toMatch(/^Diamond .*2$/);
    expect(tooltip.querySelector('.tt-muted')?.textContent).toBe('2026-06-01');
  });
});
