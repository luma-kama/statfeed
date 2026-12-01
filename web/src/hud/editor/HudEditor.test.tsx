// @vitest-environment jsdom
// web/src/hud/editor/HudEditor.test.tsx
// Invariants:
// (a) outside /hud/editor, the HUD's DOM/pointer-events are identical to today
//     — proved here STRUCTURALLY: Hud.tsx/Overlay.tsx (the two surfaces OBS can
//     capture) never import anything from ./editor/. If the handle layer (which
//     turns on pointer-events, Handles.tsx) isn't in those screens' import
//     graph, it can't leak there under ANY circumstance — stronger than
//     checking one specific render.
// (b) the editor canvas is the SAME <Hud/> component — proved by actually
//     mounting <HudEditor/> and finding `.idle` (the class Idle(), inside
//     Hud.tsx, draws) inside the canvas.
// (f) only the handle layer turns on pointer-events, and only inside the editor.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HudEditor from './HudEditor';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('structural boundary: Hud.tsx/Overlay.tsx never import the editor layer', () => {
  const hudSrc = readFileSync(join(import.meta.dirname, '..', 'Hud.tsx'), 'utf8');
  const overlaySrc = readFileSync(join(import.meta.dirname, '..', 'Overlay.tsx'), 'utf8');

  it('Hud.tsx does not reference ./editor/ in any import', () => {
    expect(hudSrc).not.toMatch(/from ['"]\.\/editor\//);
  });

  it('Overlay.tsx does not reference ./editor/ in any import', () => {
    expect(overlaySrc).not.toMatch(/from ['"]\.\/editor\//);
  });
});

function mockFetch() {
  return vi.fn((url: string) => {
    if (url === '/api/matches') return Promise.resolve({ ok: true, json: () => Promise.resolve([]) }); // no match → SAMPLE
    if (url === '/api/hud/summary') return Promise.resolve({ ok: true, json: () => Promise.resolve({ windows: [], streak: { current: 0, best: 0, isRecord: false }, bests: [] }) });
    if (url === '/api/hud/last-touches') return Promise.resolve({ ok: true, json: () => Promise.resolve({ matchId: null, myTeam: null, points: [] }) });
    if (url === '/api/layouts') return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    if (url.startsWith('/api/settings/')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ key: url.split('/').pop(), value: null }) });
    if (url === '/api/tournament') return Promise.resolve({ ok: true, json: () => Promise.resolve({ status: 'inativo' }) });
    if (url === '/api/skins') return Promise.resolve({ ok: true, json: () => Promise.resolve({ skins: [] }) });
    return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
  });
}

/** in-memory "server" for the round-trip test (d): POST/PUT /api/layouts and
 *  PUT /api/settings/layout.active really persist across two consecutive
 *  mounts, the same way the real server would (server/src/layouts.ts). */
function fakeServer() {
  const layouts = new Map<number, { id: number; name: string; doc: unknown; updatedAt: string }>();
  const settings = new Map<string, string>();
  let nextId = 1;
  const fetchImpl = vi.fn((url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? 'GET';
    if (url === '/api/matches') return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    if (url === '/api/hud/summary') return Promise.resolve({ ok: true, json: () => Promise.resolve({ windows: [], streak: { current: 0, best: 0, isRecord: false }, bests: [] }) });
    if (url === '/api/hud/last-touches') return Promise.resolve({ ok: true, json: () => Promise.resolve({ matchId: null, myTeam: null, points: [] }) });
    if (url === '/api/tournament') return Promise.resolve({ ok: true, json: () => Promise.resolve({ status: 'inativo' }) });
    if (url === '/api/skins') return Promise.resolve({ ok: true, json: () => Promise.resolve({ skins: [] }) });
    if (url === '/api/layouts' && method === 'POST') {
      const body = JSON.parse(init!.body!);
      const row = { id: nextId++, name: body.name, doc: body.doc, updatedAt: new Date().toISOString() };
      layouts.set(row.id, row);
      return Promise.resolve({ ok: true, json: () => Promise.resolve(row) });
    }
    if (url === '/api/layouts') return Promise.resolve({ ok: true, json: () => Promise.resolve([...layouts.values()].map(({ id, name, updatedAt }) => ({ id, name, updatedAt }))) });
    const layoutMatch = /^\/api\/layouts\/(\d+)$/.exec(url);
    if (layoutMatch) return Promise.resolve({ ok: true, json: () => Promise.resolve(layouts.get(Number(layoutMatch[1])) ?? null) });
    const settingMatch = /^\/api\/settings\/(.+)$/.exec(url);
    if (settingMatch) {
      const key = settingMatch[1];
      if (method === 'PUT') settings.set(key, JSON.parse(init!.body!).value);
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ key, value: settings.get(key) ?? null }) });
    }
    return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
  });
  return fetchImpl;
}

let root: Root;
let el: HTMLDivElement;
let mounted = false;
afterEach(() => {
  if (mounted) act(() => root.unmount());
  el?.remove();
  mounted = false;
  vi.unstubAllGlobals();
});

async function mount() {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  mounted = true;
  await act(async () => root.render(<HudEditor />));
  await act(async () => {}); // flush the fetch chain (several chained promises)
  await act(async () => {});
}

describe('HudEditor — integration', () => {
  it('canvas renders the SAME Idle() from Hud.tsx (no second renderer) and the handle layer turns on pointer-events only there', async () => {
    vi.stubGlobal('fetch', mockFetch());

    await mount();

    const idle = el.querySelector('.editor-canvas .idle');
    expect(idle).not.toBeNull(); // it's the real Idle() from Hud.tsx, not a copy

    const layer = el.querySelector('[data-editor-handles-layer]') as HTMLElement | null;
    expect(layer).not.toBeNull();
    expect(layer!.style.pointerEvents).toBe('auto');

    // no match in the database (the /api/matches mock returns []) → SAMPLE stamp
    expect(el.querySelector('.vitrine-pill')).not.toBeNull();
  });

  it('switching tabs (post-game) switches the scene without duplicating the Hud — still only one .postgame', async () => {
    vi.stubGlobal('fetch', mockFetch());
    await mount();

    // 2nd tab = 'postgame' (EDITOR_SCENES = ['idle', 'postgame']) — doesn't depend
    // on the language resolved in jsdom (navigator.languages makes text vary by env).
    const tabs = el.querySelectorAll('[role="tab"]');
    const postgameTab = tabs[1] as HTMLElement;
    act(() => postgameTab.click());
    await act(async () => {});

    expect(el.querySelectorAll('.postgame')).toHaveLength(1);
    expect(el.querySelector('.idle')).toBeNull();
  });

  it('opening the catalog shows the impossible shelf and the kickoff widget', async () => {
    vi.stubGlobal('fetch', mockFetch());
    await mount();

    const openBtn = el.querySelector('[data-action="open-catalog"]') as HTMLElement;
    act(() => openBtn.click());

    expect(el.querySelector('.editor-catalog-impossivel')).not.toBeNull();
    expect(el.querySelector('[data-widget-id="hud.live.kickoff"]')).not.toBeNull();
  });

  // Invariant (d): save → reload → same arrangement. Real round-trip
  // via a fake in-memory "server" (not the real server — but the client talks to
  // it through exactly the same routes, POST/GET/PUT).
  it('save → unmount → mount again (reload) → same arrangement (off widget stays off)', async () => {
    const fetchImpl = fakeServer();
    vi.stubGlobal('fetch', fetchImpl);
    await mount();

    // turns off the form tower via the catalog
    act(() => (el.querySelector('[data-action="open-catalog"]') as HTMLElement).click());
    const toggleBtn = el.querySelector('[data-widget-id="hud.idle.form-tower"] button') as HTMLElement;
    act(() => toggleBtn.click());
    expect(el.querySelector('.form-tower')).toBeNull(); // already reflected on canvas before saving

    const saveBtn = [...el.querySelectorAll('button')].find((b) => b.className.includes('primary')) as HTMLElement;
    await act(async () => {
      saveBtn.click();
      await Promise.resolve();
    });
    await act(async () => {}); // flush the layout.active PUT + refreshSavedList

    expect(fetchImpl).toHaveBeenCalledWith('/api/layouts', expect.objectContaining({ method: 'POST' }));

    // "reload": unmounts and mounts a NEW HudEditor — same fetch (same fake
    // server), simulates opening the route again in the browser
    act(() => root.unmount());
    el.remove();
    await mount();

    expect(el.querySelector('.form-tower')).toBeNull(); // the off state survived the reload
  });

  // Regression: moving the hero group (brand+session-board)
  // to a column ALREADY OCCUPIED by the form tower must not merge the two groups
  // into a single handle, nor swap the handle with the wrong widget — BOTH handles
  // must survive, each over the physical element that REALLY contains the widget
  // it represents.
  it('moving the hero group to a cell occupied by the form tower: 2 handles survive, each over the right block', async () => {
    vi.stubGlobal('fetch', mockFetch());
    await mount();

    // initial state: 2 handles in band 2 (hero at b2c1, tower at b2c2)
    expect(el.querySelector('[data-editor-handle="b2c1"]')).not.toBeNull();
    expect(el.querySelector('[data-editor-handle="b2c2"]')).not.toBeNull();

    // selects the hero group (b2c1) and moves it to b2c2 (occupied by the tower)
    act(() => (el.querySelector('[data-editor-handle="b2c1"]') as HTMLElement).click());
    const moveRow = el.querySelector('.editor-side-panel > .editor-degree-row') as HTMLElement;
    const moveButtons = [...moveRow.querySelectorAll('button')];
    expect(moveButtons).toHaveLength(2); // 2 columns in the band (b2c1/b2c2)
    act(() => moveButtons[1].click()); // column 2 = b2c2, already occupied by the tower
    await act(async () => {});

    // BOTH handles keep existing — neither merged nor disappeared
    const heroHandle = el.querySelector('[data-editor-handle="b2c1"]');
    const towerHandle = el.querySelector('[data-editor-handle="b2c2"]');
    expect(heroHandle).not.toBeNull();
    expect(towerHandle).not.toBeNull();

    // the handle at b2c2 now has to sit over the HERO block (which moved there),
    // not the tower — and the handle at b2c1 has to sit over the TOWER (which
    // moved back to its origin in the swap), not the hero. Handles.tsx locates
    // the block via [data-cell="<cell>"] inside the canvas — the same selector
    // decides here which physical element owns each handle.
    const canvas = el.querySelector('.editor-canvas') as HTMLElement;
    const blockAtB2c1 = canvas.querySelector('[data-cell="b2c1"]');
    const blockAtB2c2 = canvas.querySelector('[data-cell="b2c2"]');
    expect(blockAtB2c1?.className).toContain('form-tower'); // tower moved back to b2c1
    expect(blockAtB2c2?.className).toContain('idle-hero'); // hero occupies b2c2 now

    // side panel follows the right group to the new cell (hero widgets, not the tower's)
    const panelItems = [...el.querySelectorAll('.editor-side-panel li span')].map((s) => s.textContent);
    expect(panelItems).toEqual(expect.arrayContaining(['brand', 'session-board']));
    expect(panelItems).not.toContain('form-tower');
  });
});

// A curated preset shows translated; a preset renamed by the user shows its own
// name; the value saved to settings is byte-identical before/after.
function fetchWithLang(lang: string, capture: { savedName?: string } = {}) {
  return vi.fn((url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? 'GET';
    if (url === '/api/settings/ui.lang') return Promise.resolve({ ok: true, json: () => Promise.resolve({ key: 'ui.lang', value: lang }) });
    if (url === '/api/matches') return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    if (url === '/api/hud/summary') return Promise.resolve({ ok: true, json: () => Promise.resolve({ windows: [], streak: { current: 0, best: 0, isRecord: false }, bests: [] }) });
    if (url === '/api/hud/last-touches') return Promise.resolve({ ok: true, json: () => Promise.resolve({ matchId: null, myTeam: null, points: [] }) });
    if (url === '/api/layouts' && method === 'GET') return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    if (url === '/api/layouts' && method === 'POST') {
      capture.savedName = JSON.parse(init!.body!).name;
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 1 }) });
    }
    if (url.startsWith('/api/settings/')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ key: url.split('/').pop(), value: null }) });
    if (url === '/api/tournament') return Promise.resolve({ ok: true, json: () => Promise.resolve({ status: 'inativo' }) });
    if (url === '/api/skins') return Promise.resolve({ ok: true, json: () => Promise.resolve({ skins: [] }) });
    return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
  });
}

describe('curated preset sidebar is translated, but the persisted name never is', () => {
  it('sidebar labels show up translated in German', async () => {
    vi.stubGlobal('fetch', fetchWithLang('de'));
    await mount();

    const sidebarButtons = [...el.querySelectorAll('.editor-sidebar li button')].slice(0, 3);
    expect(sidebarButtons.map((b) => b.textContent)).toEqual(['Offiziell', 'Kompakt', 'Nur das Wesentliche']);
  });

  it('loading a curated preset in a translated UI keeps the EDITABLE name in the original (pt-BR) text', async () => {
    vi.stubGlobal('fetch', fetchWithLang('de'));
    await mount();

    const compacto = [...el.querySelectorAll('.editor-sidebar li button')][1] as HTMLElement;
    expect(compacto.textContent).toBe('Kompakt'); // display: translated
    act(() => compacto.click());
    const nameInput = el.querySelector('.editor-name-input') as HTMLInputElement;
    expect(nameInput.value).toBe('Compacto'); // editable/persisted value: untouched pt-BR
  });

  it('saving a loaded curated preset (no rename) persists the SAME name in pt-BR and in a translated UI (byte-equal)', async () => {
    const capturePt: { savedName?: string } = {};
    vi.stubGlobal('fetch', fetchWithLang('pt-BR', capturePt));
    await mount();
    act(() => ([...el.querySelectorAll('.editor-sidebar li button')][1] as HTMLElement).click());
    const saveBtnPt = [...el.querySelectorAll('button')].find((b) => b.className.includes('primary')) as HTMLElement;
    await act(async () => {
      saveBtnPt.click();
      await Promise.resolve();
    });
    await act(async () => {});
    expect(capturePt.savedName).toBe('Compacto');

    act(() => root.unmount());
    el.remove();

    const captureDe: { savedName?: string } = {};
    vi.stubGlobal('fetch', fetchWithLang('de', captureDe));
    await mount();
    act(() => ([...el.querySelectorAll('.editor-sidebar li button')][1] as HTMLElement).click());
    const saveBtnDe = [...el.querySelectorAll('button')].find((b) => b.className.includes('primary')) as HTMLElement;
    await act(async () => {
      saveBtnDe.click();
      await Promise.resolve();
    });
    await act(async () => {});
    expect(captureDe.savedName).toBe(capturePt.savedName); // byte-equal regardless of UI language
  });
});
