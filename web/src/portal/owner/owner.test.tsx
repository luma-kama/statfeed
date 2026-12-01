// @vitest-environment jsdom
// web/src/portal/owner/owner.test.tsx
// Acceptance (multi-profile owner): "Your profiles" in Settings and the pending-profile card in the Dashboard,
// against a stateful fake of the server's Owner routes (./testing/ownerFakeServer.ts). Invented nicks only.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DICT, IDIOMAS, LangContext } from '../../i18n';
import Config from '../pages/Config';
import Dashboard from '../pages/Dashboard';
import { cand, installFake, profile, type FakeState } from './testing/ownerFakeServer';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLDivElement | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  el?.remove(); root = null; el = null;
  vi.unstubAllGlobals(); vi.restoreAllMocks();
  window.history.pushState({}, '', '/');
});

const flush = async () => { await act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); }); };

async function mount(node: React.ReactNode, lang = 'pt-BR'): Promise<HTMLDivElement> {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root!.render(<LangContext.Provider value={{ lang, setLang: () => {} }}>{node}</LangContext.Provider>); });
  await flush();
  return el;
}
const mountConfig = () => mount(<Config />);
const mountDash = () => mount(<Dashboard />);

const buttons = (c: ParentNode, label: string) => [...c.querySelectorAll('button')].filter((b) => b.textContent === label);
async function click(b: Element | undefined): Promise<void> {
  if (!b) throw new Error('button not found');
  await act(async () => { (b as HTMLButtonElement).click(); });
  await flush();
}
const clickLabel = async (c: ParentNode, label: string, nth = 0) => click(buttons(c, label)[nth]);
const panel = (c: ParentNode) => c.querySelector('[data-testid="profiles-section"]') as HTMLElement;
const mutations = (st: FakeState) => st.calls.filter((x) => /^(POST|DELETE) \/api\/me/.test(x));

describe('Z — no Owner (zero state)', () => {
  it('Settings shows the empty state with the way to identify yourself; the Dashboard has no card; no console error', async () => {
    const err = vi.spyOn(console, 'error');
    installFake();
    const c = await mountConfig();
    expect(panel(c).querySelector('[data-testid="owp-empty"]')?.textContent).toContain('HUD');
    expect(panel(c).querySelector('[data-testid="owp-profiles"]')).toBeNull();
    expect(err).not.toHaveBeenCalled();
    act(() => root!.unmount()); el!.remove();
    const d = await mountDash();
    expect(d.querySelector('.owp')).toBeNull();
  });
});

describe('first load', () => {
  it('shows "loading" until GET /api/me answers — never "no profile"', async () => {
    installFake();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => { if (url === '/api/me') await gate; return real(url, init); }));
    const c = await mountConfig();
    expect(panel(c).querySelector('[data-testid="owp-loading"]')).not.toBeNull();
    expect(panel(c).querySelector('[data-testid="owp-empty"]')).toBeNull();
    release(); await flush();
    expect(panel(c).querySelector('[data-testid="owp-loading"]')).toBeNull();
    expect(panel(c).querySelector('[data-testid="owp-empty"]')).not.toBeNull();
  });

  it('GET /api/me failing: Settings offers a retry; the Dashboard is unaffected', async () => {
    const st = installFake({ meFails: true });
    const c = await mountConfig();
    expect(buttons(panel(c), 'Tentar de novo')).toHaveLength(1);
    st.meFails = false;
    await clickLabel(panel(c), 'Tentar de novo');
    expect(panel(c).querySelector('[data-testid="owp-empty"]')).not.toBeNull();
    act(() => root!.unmount()); el!.remove();
    st.meFails = true;
    const d = await mountDash();
    expect(d.querySelector('.owp')).toBeNull();
    expect(d.textContent).not.toContain('Erro');
  });
});

describe('U — one profile', () => {
  it('lists it with platform (prefix only), matches and last seen; no raw id; no card in the Dashboard', async () => {
    installFake({ profiles: [profile('Steam|76561100000000001|0', 'Vexa', 120)] });
    const c = await mountConfig();
    const row = panel(c).querySelector('[data-testid="owp-profile"]')!;
    expect(row.textContent).toContain('Vexa');
    expect(row.textContent).toContain('Steam');
    expect(row.textContent).toContain('120 partidas');
    expect(c.textContent).not.toContain('76561100000000001');
    act(() => root!.unmount()); el!.remove();
    const d = await mountDash();
    expect(d.querySelector('.owp')).toBeNull();
  });
});

describe('D — two profiles and removing one', () => {
  const two = () => installFake({ profiles: [profile('Steam|1|0', 'Vexa', 120), profile('Epic|2|0', 'Vexa', 7)] });

  it('lists both in order; remove asks first and says what changes; confirming removes it, which then shows among the dismissed with "It\'s mine"', async () => {
    const st = two();
    const c = await mountConfig();
    const rows = [...panel(c).querySelectorAll('[data-testid="owp-profile"]')];
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('Steam'), expect.stringContaining('Epic')]);
    await click(buttons(rows[1], 'Remover')[0]);
    const dlg = panel(c).querySelector('[role="alertdialog"]')!;
    expect(dlg.textContent).toContain('7 partidas deste perfil saem da sua carreira');
    expect(dlg.textContent).toContain('Nada é apagado');
    expect(dlg.textContent).not.toContain('último perfil');
    expect(mutations(st)).toEqual([]); // nothing called yet
    await clickLabel(dlg, 'Remover perfil');
    expect(mutations(st)).toEqual(['DELETE /api/me/Epic%7C2%7C0 {}']);
    expect(panel(c).querySelectorAll('[data-testid="owp-profile"]')).toHaveLength(1);
    const dismissed = panel(c).querySelector('[data-testid="owp-dismissed"]')!;
    expect(dismissed.textContent).toContain('Vexa');
    expect(buttons(dismissed, 'É meu')).toHaveLength(1);
  });

  it('cancel in the dialog calls nothing', async () => {
    const st = two();
    const c = await mountConfig();
    await click(buttons(panel(c), 'Remover')[0]);
    await clickLabel(panel(c), 'Cancelar');
    expect(panel(c).querySelector('[role="alertdialog"]')).toBeNull();
    expect(mutations(st)).toEqual([]);
  });
});

describe('removing the last profile', () => {
  it('says the career stays empty until a profile is chosen again; then shows the empty state', async () => {
    installFake({ profiles: [profile('Steam|1|0', 'Vexa', 30)] });
    const c = await mountConfig();
    await clickLabel(panel(c), 'Remover');
    expect(panel(c).querySelector('[role="alertdialog"]')!.textContent).toContain('a carreira fica vazia até você escolher um perfil de novo');
    // the last profile appears in no list afterwards: the text must not promise a button, it says how to come back
    expect(panel(c).querySelector('[role="alertdialog"]')!.textContent).toContain('abra o HUD numa partida');
    expect(panel(c).querySelector('[role="alertdialog"]')!.textContent).not.toContain('voltam se você somar');
    await clickLabel(panel(c), 'Remover perfil');
    expect(panel(c).querySelector('[data-testid="owp-empty"]')).not.toBeNull();
  });
});

describe('suggested candidate', () => {
  const withSuggested = () => installFake({
    profiles: [profile('Steam|1|0', 'Vexa', 120)], orphanMatches: 4,
    candidates: [cand('Epic|9|0', 'Vexa_Epic', { suggested: true, matches: 4 })],
  });

  it('card in the Dashboard AND a row in Settings', async () => {
    withSuggested();
    const d = await mountDash();
    expect(d.querySelector('.owp-card')!.textContent).toContain('Vexa_Epic');
    act(() => root!.unmount()); el!.remove();
    const c = await mountConfig();
    expect(panel(c).querySelector('[data-testid="owp-row-asked"]')!.textContent).toContain('Vexa_Epic');
  });

  it('"It\'s mine" in the Dashboard: the card goes, the numbers refetch without a page reload, and "Undo" shows how many came in', async () => {
    const st = withSuggested();
    const d = await mountDash();
    const before = st.calls.filter((x) => x.startsWith('GET /api/stats/overview')).length;
    await clickLabel(d, 'É meu');
    expect(d.querySelector('.owp-card')).toBeNull();
    expect(st.calls.filter((x) => x.startsWith('GET /api/stats/overview')).length).toBeGreaterThan(before);
    expect(d.querySelector('.owp-strip')!.textContent).toContain('4 partidas de Vexa_Epic entraram na sua carreira');
    expect(buttons(d, 'Desfazer')).toHaveLength(1);
  });

  it('case 15: wrong "It\'s mine" -> "Undo" calls DELETE and the profile is out again', async () => {
    const st = withSuggested();
    const d = await mountDash();
    await clickLabel(d, 'É meu');
    await clickLabel(d, 'Desfazer');
    expect(mutations(st).at(-1)).toBe('DELETE /api/me/Epic%7C9%7C0 {}');
    expect(st.profiles.map((p) => p.primaryId)).toEqual(['Steam|1|0']);
    expect(d.querySelector('.owp-strip')!.textContent).toContain('saiu da sua carreira');
    // it says WHERE it went and that nobody will ask about it again
    expect(d.querySelector('.owp-strip')!.textContent).toContain('Configurações › Seus perfis › Dispensados');
    expect(d.querySelector('.owp-strip')!.textContent).toContain('não será mais perguntado');
    expect(buttons(d, 'Desfazer')).toHaveLength(0);
    // ...and that is really where the candidate is: dismissed on the server, listed under Dismissed with "It's mine"
    expect(st.candidates.find((x) => x.primaryId === 'Epic|9|0')!.dismissed).toBe(true);
    act(() => root!.unmount()); el!.remove();
    const c = await mountConfig();
    expect(panel(c).querySelector('[data-testid="owp-dismissed"]')!.textContent).toContain('Vexa_Epic');
    expect(panel(c).querySelector('[data-testid="owp-row-asked"]')).toBeNull();
  });

  it('"Not me" dismisses that one: gone from both places and it does not come back', async () => {
    const st = withSuggested();
    const d = await mountDash();
    await clickLabel(d, 'Não sou eu');
    expect(mutations(st)).toEqual(['POST /api/me/dismiss {"primaryId":"Epic|9|0"}']);
    expect(d.querySelector('.owp-card')).toBeNull();
    act(() => root!.unmount()); el!.remove();
    const d2 = await mountDash(); // a fresh mount (like a reload): same state, from the server
    expect(d2.querySelector('.owp-card')).toBeNull();
    act(() => root!.unmount()); el!.remove();
    const c = await mountConfig();
    expect(panel(c).querySelector('[data-testid="owp-row-asked"]')).toBeNull();
    expect(panel(c).querySelector('[data-testid="owp-dismissed"]')!.textContent).toContain('Vexa_Epic');
  });

  it('"I have no other account": card and row go, suggestions off, Settings offers "Ask again"; a new candidate does not bring the card back', async () => {
    const st = withSuggested();
    const d = await mountDash();
    await clickLabel(d, 'Não tenho outra conta');
    expect(mutations(st)).toEqual(['POST /api/me/suggestions {"enabled":false}']);
    expect(d.querySelector('.owp-card')).toBeNull();
    st.candidates = [...st.candidates, cand('Epic|10|0', 'Novato', { suggested: true })];
    act(() => root!.unmount()); el!.remove();
    const d2 = await mountDash();
    expect(d2.querySelector('.owp-card')).toBeNull();
    act(() => root!.unmount()); el!.remove();
    const c = await mountConfig();
    expect(panel(c).querySelector('[data-testid="owp-row-asked"]')).toBeNull();
    await clickLabel(panel(c), 'Voltar a perguntar');
    expect(st.suggestions).toBe('on');
    expect(panel(c).querySelector('[data-testid="owp-row-asked"]')).not.toBeNull();
  });

  it('B — nothing lives only in the browser: no localStorage/sessionStorage write for any of this', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    withSuggested();
    const d = await mountDash();
    await clickLabel(d, 'Não sou eu');
    expect(set).not.toHaveBeenCalled();
  });
});

describe('5 suggested (round 3)', () => {
  const five = () => installFake({
    profiles: [profile('Steam|1|0', 'Vexa', 10)], orphanMatches: 6,
    candidates: ['A', 'B', 'C', 'D', 'E'].map((n, i) => cand(`Epic|${i}|0`, `Rival_${n}`, { suggested: true, matches: 3 })),
  });

  it('the card and the section show all 5; "Nenhum destes" makes 5 dismiss calls, one per name on screen', async () => {
    const st = five();
    const d = await mountDash();
    expect(d.querySelectorAll('[data-testid="owp-row-asked"]')).toHaveLength(5);
    await clickLabel(d, 'Nenhum destes');
    expect(mutations(st)).toEqual([0, 1, 2, 3, 4].map((i) => `POST /api/me/dismiss {"primaryId":"Epic|${i}|0"}`));
    expect(d.querySelector('.owp-card')).toBeNull();
    act(() => root!.unmount()); el!.remove();
    const c = await mountConfig();
    expect(panel(c).querySelectorAll('[data-testid="owp-row-dismissed"]')).toHaveLength(5);
  });

  it('"Nenhum destes" with a profile that turned out already confirmed (409): the other four are still dismissed and the list refreshes', async () => {
    const st = five();
    st.confirmedOnDismiss.add('Epic|1|0');
    const d = await mountDash();
    await clickLabel(d, 'Nenhum destes');
    expect(mutations(st)).toHaveLength(5);
    expect(d.querySelector('.owp-strip')!.textContent).toContain('desatualizada');
  });
});

describe('suggestions off + orphan matches (passive notice)', () => {
  const off = (orphanMatches: number) => installFake({
    profiles: [profile('Steam|1|0', 'Vexa', 10)], suggestions: 'off', orphanMatches,
    candidates: [cand('Epic|9|0', 'Segredo_Nick', { suggested: true })],
  });

  it('orphanMatches 4: Settings and the Dashboard say "4 real matches with no profile of yours", no nick, no card', async () => {
    off(4);
    const c = await mountConfig();
    expect(panel(c).querySelector('[data-testid="owp-orphans"]')!.textContent).toContain('4 partidas reais sem perfil seu');
    expect(buttons(panel(c), 'Voltar a perguntar')).toHaveLength(1);
    act(() => root!.unmount()); el!.remove();
    const d = await mountDash();
    expect(d.querySelector('[data-testid="owp-orphans"]')!.textContent).toContain('4 partidas reais sem perfil seu');
    expect(d.querySelector('.owp-card')).toBeNull();
    expect(d.querySelector('.owp')!.textContent).not.toContain('Segredo_Nick');
  });

  it('orphanMatches 0: nothing in the Dashboard', async () => {
    off(0);
    const d = await mountDash();
    expect(d.querySelector('.owp')).toBeNull();
  });
});

describe('dismissed section and the 409 "That\'s me anyway"', () => {
  it('a dismissed player has "It\'s mine" that adds it back', async () => {
    const st = installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], candidates: [cand('Epic|7|0', 'Dispensado_1', { dismissed: true })] });
    const c = await mountConfig();
    await clickLabel(panel(c).querySelector('[data-testid="owp-dismissed"]')!, 'É meu');
    expect(mutations(st)).toEqual(['POST /api/me {"primaryId":"Epic|7|0"}']);
    expect(st.profiles.map((p) => p.primaryId)).toContain('Epic|7|0');
  });

  it('a player who already shared matches shows dimmed with the reason; "That\'s me anyway" opens a second confirmation, then POSTs with confirm:true', async () => {
    const st = installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], candidates: [cand('Epic|8|0', 'Parceiro_X', { sharedMatches: 3, matches: 9 })] });
    const c = await mountConfig();
    const row = panel(c).querySelector('[data-testid="owp-row-blocked"]')!;
    expect(row.textContent).toContain('Já jogou 3 partidas com um perfil seu');
    expect(buttons(row, 'É meu')).toHaveLength(0);
    await clickLabel(row, 'É meu mesmo assim');
    expect(mutations(st)).toEqual([]); // asking only
    expect(row.querySelector('[role="alertdialog"]')).not.toBeNull();
    await clickLabel(row, 'Somar mesmo assim');
    expect(mutations(st)).toEqual(['POST /api/me {"primaryId":"Epic|8|0","confirm":true}']);
    expect(panel(c).querySelectorAll('[data-testid="owp-profile"]')).toHaveLength(2);
    expect(buttons(panel(c), 'Desfazer')).toHaveLength(1);
  });

  it('the server answering 409 profile_shares_matches to a plain "It\'s mine" opens the same second confirmation (by `code`)', async () => {
    const st = installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], orphanMatches: 3,
      candidates: [cand('Epic|8|0', 'Parceiro_X', { suggested: true, sharedMatches: 0 })] });
    st.candidates[0].sharedMatches = 0;
    // the list the screen got is stale: by the time of the click the server already knows they shared a match
    const real = globalThis.fetch;
    let armed = false;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/me' && init?.method === 'POST' && !armed) {
        armed = true;
        const body = JSON.parse(String(init.body));
        if (!body.confirm) return { ok: false, status: 409, url, json: async () => ({ error: 'x', code: 'profile_shares_matches', matches: 2 }) } as Response;
      }
      return real(url, init);
    }));
    const d = await mountDash();
    await clickLabel(d, 'É meu');
    expect(d.querySelector('[role="alertdialog"]')).not.toBeNull();
    // the count comes from the 409 body (2), not from the stale list (0)
    expect(d.querySelector('[role="alertdialog"]')!.textContent).toContain('Já jogou 2 partidas');
    expect(d.querySelector('[role="alertdialog"]')!.textContent).not.toContain('Já jogou 0');
  });
});

describe('?names=synthetic', () => {
  it('Owner profiles keep the real name; candidates (also after an answer) show synthetic names', async () => {
    window.history.pushState({}, '', '/?names=synthetic');
    installFake({ profiles: [profile('Steam|1|0', 'NickReal', 10)], orphanMatches: 3,
      candidates: [cand('Epic|9|0', 'NickAlheio', { suggested: true }), cand('Epic|8|0', 'OutroAlheio', { suggested: true })] });
    const c = await mountConfig();
    expect(panel(c).textContent).toContain('NickReal');
    expect(panel(c).textContent).not.toContain('NickAlheio');
    await click(buttons(panel(c), 'Não sou eu')[0]); // response of a POST goes through the mask too
    expect(panel(c).textContent).not.toContain('NickAlheio');
    expect(panel(c).textContent).not.toContain('OutroAlheio');
    expect(panel(c).textContent).toContain('NickReal');
  });
});

describe('i18n', () => {
  it('en renders English', async () => {
    installFake({ profiles: [profile('Steam|1|0', 'Vexa', 1)] });
    const c = await mount(<Config />, 'en');
    expect(panel(c).querySelector('h4')!.textContent).toBe('Your profiles');
    expect(panel(c).textContent).toContain('1 match');
  });

  it('every one of the 11 languages has every `profiles*` key itself (no pt-BR fallback) with the same placeholders', () => {
    const keys = Object.keys(DICT['pt-BR']).filter((k) => k.startsWith('profiles'));
    expect(keys.length).toBeGreaterThan(40);
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const { code } of IDIOMAS) {
      for (const k of keys) {
        const v = DICT[code][k];
        expect(v, `${code}.${k}`).toBeTruthy();
        expect(ph(v), `${code}.${k} placeholders`).toBe(ph(DICT['pt-BR'][k]));
      }
    }
  });

  it('every language renders the whole section (all groups, dialog and notice) with no raw key on screen', async () => {
    for (const { code } of IDIOMAS) {
      installFake({
        profiles: [profile('Steam|1|0', 'Vexa', 3)], orphanMatches: 4,
        candidates: [cand('E|1|0', 'Sug', { suggested: true }), cand('E|2|0', 'Oth'), cand('E|3|0', 'Dis', { dismissed: true }), cand('E|4|0', 'Blk', { sharedMatches: 2 })],
      });
      const c = await mount(<Config />, code);
      await act(async () => { (panel(c).querySelector('.owp-row--profile .owp-btn') as HTMLButtonElement).click(); });
      await act(async () => { (panel(c).querySelector('.owp-row--asked .owp-btn--primary') as HTMLButtonElement).click(); });
      await flush();
      const raw = Object.keys(DICT['pt-BR']).filter((k) => /^(profiles|owner)[A-Z]/.test(k) && panel(c).textContent!.includes(k));
      expect(raw, `${code}: raw keys on screen`).toEqual([]);
      expect(panel(c).textContent, code).not.toMatch(/\{\w+\}/);
      act(() => root!.unmount()); el!.remove(); root = null; el = null;
      vi.unstubAllGlobals();
    }
  });
});
