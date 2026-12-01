// @vitest-environment jsdom
// web/src/portal/owner/owner.safety.test.tsx
// What protects the career from a misclick (double click on a row that shifts), the weight of each answer,
// keyboard/screen-reader behaviour and the Dashboard's layout. Invented nicks only.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LangContext } from '../../i18n';
import Config from '../pages/Config';
import Dashboard from '../pages/Dashboard';
import { CANDIDATE_LOCK_MS, useOwnerMe } from './useOwnerMe';
import { cand, installFake, profile, type FakeState } from './testing/ownerFakeServer';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLDivElement | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  el?.remove(); root = null; el = null;
  vi.useRealTimers(); vi.unstubAllGlobals();
});

const flush = async () => { await act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); }); };
async function mount(node: React.ReactNode): Promise<HTMLDivElement> {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root!.render(<LangContext.Provider value={{ lang: 'pt-BR', setLang: () => {} }}>{node}</LangContext.Provider>); });
  await flush();
  return el;
}
const mutations = (st: FakeState) => st.calls.filter((x) => /^(POST|DELETE) \/api\/me/.test(x));
const btn = (c: ParentNode, label: string, nth = 0) => [...c.querySelectorAll('button')].filter((b) => b.textContent === label)[nth] as HTMLButtonElement;
/** clicks without waiting for anything in between — the second click of a double click */
async function clickNow(b: HTMLButtonElement) { await act(async () => { b.click(); }); }

const three = () => installFake({
  profiles: [profile('Steam|1|0', 'Vexa', 10)], orphanMatches: 9,
  candidates: ['A', 'B', 'C'].map((n, i) => cand(`Epic|${i}|0`, `Rival_${n}`, { suggested: true, matches: 3 })),
});

describe('double click on a row that shifts (the neighbour must not be hit)', () => {
  it('Dashboard: two "Not me" clicks in a row = ONE dismiss; the neighbour is untouched', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const st = three();
    const d = await mount(<Dashboard />);
    await clickNow(btn(d, 'Não sou eu', 0));
    await clickNow(btn(d, 'Não sou eu', 0)); // the next row is now exactly where the first one was
    expect(mutations(st)).toEqual(['POST /api/me/dismiss {"primaryId":"Epic|0|0"}']);
    expect(st.candidates.filter((c) => c.dismissed).map((c) => c.primaryId)).toEqual(['Epic|0|0']);
  });

  it('Dashboard: "It\'s mine" then a second click = the neighbour is NOT added to the career', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const st = three();
    const d = await mount(<Dashboard />);
    await clickNow(btn(d, 'É meu', 0));
    await clickNow(btn(d, 'É meu', 0));
    expect(mutations(st)).toEqual(['POST /api/me {"primaryId":"Epic|0|0"}']);
    expect(st.profiles.map((p) => p.primaryId)).toEqual(['Steam|1|0', 'Epic|0|0']);
  });

  it('Settings: same protection', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const st = three();
    const c = await mount(<Config />);
    await clickNow(btn(c, 'Não sou eu', 0));
    await clickNow(btn(c, 'Não sou eu', 0));
    expect(mutations(st)).toHaveLength(1);
  });

  it(`after ${CANDIDATE_LOCK_MS} ms the next answer is accepted again`, async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.useFakeTimers();
    const st = three();
    const d = await mount(<Dashboard />);
    await clickNow(btn(d, 'Não sou eu', 0));
    await act(async () => { vi.advanceTimersByTime(CANDIDATE_LOCK_MS + 50); });
    await clickNow(btn(d, 'Não sou eu', 0));
    expect(mutations(st)).toHaveLength(2);
  });

  it('a profile removal also locks the candidate answers for a moment (the lists shift too)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const st = three();
    st.profiles = [profile('Steam|1|0', 'Vexa', 10), profile('Epic|7|0', 'Vexa', 2)];
    const c = await mount(<Config />);
    await clickNow(btn(c, 'Remover', 1));
    await flush();
    await clickNow(btn(c, 'Remover perfil'));
    await flush();
    await clickNow(btn(c, 'É meu', 0));
    expect(mutations(st).filter((m) => m.startsWith('POST /api/me {'))).toEqual([]);
  });
});

describe('weight of each answer', () => {
  it('full green "It\'s mine" only for the SUGGESTED one; the not-suggested and dismissed ones are one level down (ghost)', async () => {
    installFake({
      profiles: [profile('Steam|1|0', 'Vexa', 10)], orphanMatches: 6,
      candidates: [cand('E|1|0', 'Sug', { suggested: true }), cand('E|2|0', 'Outro'), cand('E|3|0', 'Desp', { dismissed: true })],
    });
    const c = await mount(<Config />);
    const cls = (kind: string) => c.querySelector(`[data-testid="owp-row-${kind}"] .owp-btn`)!.className;
    expect(cls('asked')).toContain('owp-btn--primary');
    expect(cls('others')).toContain('owp-btn--ghost');
    expect(cls('others')).not.toContain('primary');
    expect(cls('dismissed')).toContain('owp-btn--ghost');
  });

  it('"I have no other account" says what it does and where to turn it back on BEFORE the click', async () => {
    three();
    const d = await mount(<Dashboard />);
    const off = d.querySelector('.owp-off')!;
    expect(off.querySelector('.owp-hint')!.textContent).toContain('desliga a pergunta de vez');
    expect(off.querySelector('.owp-hint')!.textContent).toContain('Configurações › Seus perfis › Voltar a perguntar');
    expect(off.querySelector('button')!.textContent).toBe('Não tenho outra conta');
  });

  it('answering "Not me" in the Dashboard tells where the profile went (the card vanishes, the way back must show)', async () => {
    three();
    const d = await mount(<Dashboard />);
    await clickNow(btn(d, 'Não sou eu', 0));
    await flush();
    expect(d.querySelector('.owp-strip')!.textContent).toContain('Configurações › Seus perfis › Dispensados');
  });
});

describe('accessibility', () => {
  it('buttons repeated per row carry the profile name in their accessible name', async () => {
    installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], orphanMatches: 3, candidates: [cand('E|1|0', 'Rival_Z', { suggested: true }), cand('E|2|0', 'Blk', { sharedMatches: 1 })] });
    const c = await mount(<Config />);
    const names = [...c.querySelectorAll('.owp-row button')].map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(expect.arrayContaining(['Remover — Vexa', 'É meu — Rival_Z', 'Não sou eu — Rival_Z', 'É meu mesmo assim — Blk']));
    expect([...c.querySelectorAll('.owp-row button')].every((b) => b.getAttribute('aria-label'))).toBe(true);
  });

  it('the removal dialog takes the focus when it opens and gives it back to the button when it closes', async () => {
    installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)] });
    const c = await mount(<Config />);
    const remove = btn(c, 'Remover');
    remove.focus();
    await clickNow(remove);
    expect(document.activeElement).toBe(c.querySelector('[role="alertdialog"]'));
    await clickNow(btn(c, 'Cancelar'));
    expect(c.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.activeElement).toBe(remove);
  });

  it('the strip\'s × is a button with a name (its 32px target is checked in the CSS test)', async () => {
    installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], orphanMatches: 3, candidates: [cand('E|1|0', 'Rival_Z', { suggested: true })] });
    const d = await mount(<Dashboard />);
    await clickNow(btn(d, 'Não sou eu', 0));
    await flush();
    expect(d.querySelector('.owp-x')!.getAttribute('aria-label')).toBe('Fechar');
  });
});

describe('Dashboard layout', () => {
  it('without a profile to confirm (almost everyone) nothing of ours is ever in the page — it cannot move', async () => {
    installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], candidates: [cand('E|1|0', 'Dis', { dismissed: true })] });
    el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
    await act(async () => { root!.render(<Dashboard />); });
    expect(el.querySelector('.owp')).toBeNull(); // before GET /api/me answers
    await flush();
    expect(el.querySelector('.owp')).toBeNull(); // after
  });

  // CHANGED after review (it used to say the card "scrolls inside" — that was the defect): the user must pass by every row
  // that "None of these" dismisses.
  const eight = () => installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], orphanMatches: 9,
    candidates: Array.from({ length: 8 }, (_, i) => cand(`E|${i}|0`, `Rival_${i}`, { suggested: true })) });

  it('8 suggested players are all in the card, and no ancestor of their list is a scroll area', async () => {
    eight();
    const d = await mount(<Dashboard />);
    const rows = d.querySelectorAll('.owp-card [data-testid="owp-row-asked"]');
    expect(rows).toHaveLength(8);
    for (let n: Element | null = rows[0].parentElement; n && n !== d; n = n.parentElement) expect(n.className, n.className).not.toContain('owp-list--scroll');
  });

  it('"None of these" with 8 on screen makes exactly 8 dismiss calls (Dashboard and Settings)', async () => {
    const st = eight();
    const d = await mount(<Dashboard />);
    await clickNow(btn(d, 'Nenhum destes'));
    await flush();
    expect(mutations(st).filter((m) => m.startsWith('POST /api/me/dismiss'))).toHaveLength(8);
    act(() => root!.unmount()); el!.remove();
    const st2 = eight();
    const c = await mount(<Config />);
    expect(c.querySelector('[data-testid="owp-row-asked"]')!.closest('.owp-list--scroll')).toBeNull();
    await clickNow(btn(c, 'Nenhum destes'));
    await flush();
    expect(mutations(st2).filter((m) => m.startsWith('POST /api/me/dismiss'))).toHaveLength(8);
  });
});

describe('round 2 — visible lock, Escape, focus, where "desfazer" lands', () => {
  it('during the lock the candidate buttons are disabled (and enabled again afterwards)', async () => {
    vi.useFakeTimers();
    three();
    const d = await mount(<Dashboard />);
    await clickNow(btn(d, 'Não sou eu', 0));
    await flush();
    expect(btn(d, 'Não sou eu', 0).disabled).toBe(true);
    expect(btn(d, 'Nenhum destes').disabled).toBe(true);
    await act(async () => { vi.advanceTimersByTime(CANDIDATE_LOCK_MS + 10); });
    expect(btn(d, 'Não sou eu', 0).disabled).toBe(false);
  });

  it('the hook itself refuses a second candidate answer inside the window (defence beyond the disabled attribute)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const st = three();
    let owner!: import('./useOwnerMe').OwnerState;
    function Probe() { owner = useOwnerMe(); return null; }
    await mount(<Probe />);
    await act(async () => { await owner.dismiss(['Epic|0|0']); });
    await act(async () => { await owner.dismiss(['Epic|1|0']); });
    expect(mutations(st)).toEqual(['POST /api/me/dismiss {"primaryId":"Epic|0|0"}']);
  });

  it('Escape closes the removal dialog like Cancelar, calling nothing', async () => {
    const st = installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)] });
    const c = await mount(<Config />);
    const remove = btn(c, 'Remover');
    remove.focus();
    await clickNow(remove);
    expect(c.querySelector('[role="alertdialog"]')).not.toBeNull();
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(c.querySelector('[role="alertdialog"]')).toBeNull();
    expect(mutations(st)).toEqual([]);
    expect(document.activeElement).toBe(remove);
  });

  it('when the origin button is gone (removal confirmed) the focus goes to the section title, never to body', async () => {
    installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10), profile('Epic|2|0', 'Vexa', 2)] });
    const c = await mount(<Config />);
    const remove = btn(c, 'Remover', 1);
    remove.focus();
    await clickNow(remove);
    await clickNow(btn(c, 'Remover perfil'));
    await flush();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement!.hasAttribute('data-owp-title') || document.activeElement!.classList.contains('owp-strip')).toBe(true);
  });

  it('"Undo" says where the profile is: Dismissed when it is dismissed, "Already played with you" when it shared matches, nowhere-listed otherwise', async () => {
    // (a) plain: ends up dismissed
    let st = installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], orphanMatches: 4, candidates: [cand('Epic|9|0', 'Vexa_Epic', { suggested: true })] });
    let d = await mount(<Dashboard />);
    await clickNow(btn(d, 'É meu')); await flush();
    await clickNow(btn(d, 'Desfazer')); await flush();
    expect(d.querySelector('.owp-strip')!.textContent).toContain('Configurações › Seus perfis › Dispensados');
    act(() => root!.unmount()); el!.remove(); vi.unstubAllGlobals();
    // (b) added "mesmo assim": the server lists it again WITH sharedMatches > 0
    st = installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], candidates: [cand('Epic|8|0', 'Parceiro_X', { sharedMatches: 3, matches: 9 })] });
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const r = await real(url, init);
      if (init?.method === 'DELETE') { // the real server lists a removed profile that shared matches under that group, not as dismissed
        const b = await r.json();
        return { ok: true, status: 200, url, json: async () => ({ ...b, candidates: b.candidates.map((x: { primaryId: string }) => (x.primaryId === 'Epic|8|0' ? { ...x, dismissed: true, sharedMatches: 3 } : x)) }) } as Response;
      }
      return r;
    }));
    const c = await mount(<Config />);
    await clickNow(btn(c, 'É meu mesmo assim')); await clickNow(btn(c, 'Somar mesmo assim')); await flush();
    await clickNow(btn(c, 'Desfazer')); await flush();
    const strip = c.querySelector('.owp-strip')!.textContent!;
    expect(strip).toContain('Configurações › Seus perfis › Já jogaram com você');
    expect(strip).not.toContain('Dispensados');
    expect(st.profiles.map((p) => p.primaryId)).toEqual(['Steam|1|0']);
    act(() => root!.unmount()); el!.remove(); vi.unstubAllGlobals();
    // (c) the server lists it nowhere (removed with sharedMatches outside the top 3): the text promises no list
    installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], candidates: [cand('Epic|7|0', 'Zed', { suggested: true, matches: 5 })], orphanMatches: 5 });
    const real2 = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const r = await real2(url, init);
      if (init?.method === 'DELETE') { const b = await r.json(); return { ok: true, status: 200, url, json: async () => ({ ...b, candidates: [] }) } as Response; }
      return r;
    }));
    d = await mount(<Dashboard />);
    await clickNow(btn(d, 'É meu')); await flush();
    await clickNow(btn(d, 'Desfazer')); await flush();
    const t3 = d.querySelector('.owp-strip')!.textContent!;
    // CHANGED after review: it used to expect the "open the HUD in a match" advice — advice that cannot work here (the Owner still exists, so
    // the HUD banner never comes back). Now it only states what is true and what this screen offers.
    expect(t3).toContain('não aparece nas listas desta tela');
    expect(t3).toContain('por aqui não há como somá-lo de novo');
    expect(t3).not.toContain('HUD');
    expect(t3).not.toContain('Dispensados');
  });
});

describe('round 3 — texts that promise a path, and the focus fallback', () => {
  it('removing one of several profiles does not promise a button: it names the two lists where it MAY show up', async () => {
    installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10), profile('Epic|2|0', 'Vexa', 2)] });
    const c = await mount(<Config />);
    await clickNow(btn(c, 'Remover', 1));
    const t = c.querySelector('[role="alertdialog"]')!.textContent!;
    expect(t).not.toContain('voltam se você somar');
    expect(t).toContain('Se o perfil aparecer em Dispensados ou em Já jogaram com você, dá para somá-lo de novo por lá.');
    expect(t).not.toContain('HUD'); // the HUD advice is only right when the LAST profile goes
  });

  it('after "Somar mesmo assim" the row is gone: the focus lands on the notice strip (focusable), not on body', async () => {
    installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], candidates: [cand('Epic|8|0', 'Parceiro_X', { sharedMatches: 3, matches: 9 })] });
    const c = await mount(<Config />);
    const origin = btn(c, 'É meu mesmo assim');
    origin.focus();
    await clickNow(origin);
    await clickNow(btn(c, 'Somar mesmo assim'));
    await flush();
    const strip = c.querySelector('.owp-strip') as HTMLElement;
    expect(strip.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(strip);
  });

  it('the fallback focus does not scroll the page', async () => {
    installFake({ profiles: [profile('Steam|1|0', 'Vexa', 10)], candidates: [cand('Epic|8|0', 'Parceiro_X', { sharedMatches: 3, matches: 9 })] });
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const c = await mount(<Config />);
    const origin = btn(c, 'É meu mesmo assim');
    origin.focus();
    await clickNow(origin);
    await clickNow(btn(c, 'Somar mesmo assim'));
    await flush();
    const onStrip = focus.mock.calls.filter((_, i) => focus.mock.contexts[i] === c.querySelector('.owp-strip'));
    expect(onStrip.length).toBeGreaterThan(0);
    for (const call of onStrip) expect(call[0]).toEqual({ preventScroll: true });
    focus.mockRestore();
  });
});
