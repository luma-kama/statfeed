// @vitest-environment jsdom
// web/src/hud/Hud.scoreLive.test.tsx
// Dashboard `?view=score` ("Statfeed Score Live").
// Harness via `preview`
// (VitrineOutput, same design as Hud.sessaoA3.test.tsx): injects `state.sfsLedger` +
// `state.players` directly, no WS. `?view=score` is set via window.history.pushState
// BEFORE the mount (same pattern as useSkin.test.tsx/Hud.namesSynthetic.test.tsx) —
// the query is read once, in useDashboardView's lazy useState.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import { buildVitrineState } from './vitrine/vitrine';
import { VITRINE_RESUMO, VITRINE_TOUCHES } from './vitrine/fixtures';
import type { VitrineOutput } from './vitrine/useVitrine';
import type { HudPlayer, HudState, SfsLedgerLine, SfsLedgerPlayer } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AGORA = Date.UTC(2026, 8, 2, 20, 0, 0);
const ESTADO_LIVE = buildVitrineState('live', AGORA);

const hudPlayer = (over: Partial<HudPlayer> = {}): HudPlayer => ({
  primaryId: 'steam:x',
  name: 'X',
  team: 0,
  rating: 6.5,
  score: 0,
  goals: 0,
  assists: 0,
  saves: 0,
  shots: 0,
  demos: 0,
  touches: 0,
  carTouches: 0,
  boost: 55,
  bBoosting: false,
  bDemolished: false,
  attacker: null,
  boostSpent: 0,
  eventCounts: {},
  ...over,
});

const linha = (over: Partial<SfsLedgerLine> = {}): SfsLedgerLine => ({
  id: 1, gameTime: 200, overtime: false, type: 'Save', peso: 1.0, nota: 6.5, ...over,
});

const ledgerPlayer = (over: Partial<SfsLedgerPlayer> = {}): SfsLedgerPlayer => ({
  primaryId: 'steam:x', name: 'X', team: 0, nota: 6.5, linhas: [], ...over,
});

function fonte(over: Partial<HudState> = {}): VitrineOutput {
  const state: HudState = { ...ESTADO_LIVE, players: [], sfsLedger: [], score: [0, 0], overtime: false, ...over };
  return {
    scene: 'live',
    state,
    mePrimaryId: 'steam:vantage',
    meName: 'Vantage',
    resumo: VITRINE_RESUMO,
    touches: VITRINE_TOUCHES,
    isExample: false,
  };
}

let root: Root;
let el: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve(null) })));
});

afterEach(() => {
  act(() => root?.unmount());
  el?.remove();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

async function mount(preview: VitrineOutput) {
  window.history.pushState({}, '', '/hud?view=score');
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud preview={preview} />));
}

async function rerender(preview: VitrineOutput) {
  await act(async () => root.render(<Hud preview={preview} />));
}

describe('Statfeed Score Live (?view=score)', () => {
  it('(a) 2v2: 4 columns in PAYLOAD order (team 0 → team 1), never by rating; chip = players[].rating byte for byte', async () => {
    // payload shuffled on purpose (Sonora/t1 first) — proves the component sorts
    // by team, doesn't trust arrival order or rating.
    const ledger = [
      ledgerPlayer({ primaryId: 'steam:sonora', name: 'Sonora', team: 1, nota: 9.9 }),
      ledgerPlayer({ primaryId: 'steam:ridgeback', name: 'Ridgeback', team: 0, nota: 1.1 }),
      ledgerPlayer({ primaryId: 'steam:vantage', name: 'Vantage', team: 0, nota: 1.1 }),
      ledgerPlayer({ primaryId: 'steam:vantablack', name: 'Vantablack', team: 1, nota: 9.9 }),
    ];
    const players = [
      hudPlayer({ primaryId: 'steam:ridgeback', name: 'Ridgeback', team: 0, rating: 6.4 }),
      hudPlayer({ primaryId: 'steam:vantage', name: 'Vantage', team: 0, rating: 7.1 }),
      hudPlayer({ primaryId: 'steam:sonora', name: 'Sonora', team: 1, rating: 5.5 }),
      hudPlayer({ primaryId: 'steam:vantablack', name: 'Vantablack', team: 1, rating: 8.0 }),
    ];
    await mount(fonte({ sfsLedger: ledger, players }));

    const cols = el.querySelectorAll('.sl-grid .sl-col');
    expect(cols).toHaveLength(4);
    expect([...cols].map((c) => c.querySelector('.sl-name')?.textContent)).toEqual([
      'Ridgeback', 'Vantage', 'Sonora', 'Vantablack',
    ]);
    // chip = players[].rating, NEVER ledger.nota (which here is deliberately 1.1/9.9,
    // very different, to prove it didn't leak into the DOM)
    const chips = [...cols].map((c) => c.querySelector('.pcard-rating-val')?.textContent);
    expect(chips).toEqual(['6.4', '7.1', '5.5', '8.0']);
    // "me" (mePrimaryId) marks the right column, not the position
    expect(cols[1].className).toContain('me');
    expect(cols[0].className).not.toContain('me');
  });

  it('(b) peso:null row → .sem-peso and the "—" stamp', async () => {
    const ledger = [
      ledgerPlayer({
        primaryId: 'steam:a', name: 'A', team: 0,
        linhas: [linha({ type: 'CenterBall', peso: null, nota: 5.8 })],
      }),
    ];
    await mount(fonte({ sfsLedger: ledger, players: [hudPlayer({ primaryId: 'steam:a', name: 'A', rating: 5.8 })] }));

    const row = el.querySelector('.sl-row')!;
    expect(row.className).toContain('sem-peso');
    expect(row.querySelector('.sl-peso')?.textContent).toBe('—');
  });

  it('(c) chip ≠ the ledger\'s first line is EXPECTED (test fixture: chip 6.4, most recent line 6.7 — clock drift, not a bug)', async () => {
    const ledger = [
      ledgerPlayer({
        primaryId: 'steam:ridgeback', name: 'Ridgeback', team: 0, nota: 6.7, // rating at the top of the ledger (not used for the chip)
        linhas: [linha({ type: 'Save', peso: 3.0, nota: 6.7, gameTime: 20 })],
      }),
    ];
    const players = [hudPlayer({ primaryId: 'steam:ridgeback', name: 'Ridgeback', rating: 6.4 })];
    await mount(fonte({ sfsLedger: ledger, players }));

    expect(el.querySelector('.pcard-rating-val')?.textContent).toBe('6.4'); // chip = NOW
    expect(el.querySelector('.sl-sfs')?.textContent).toBe('6.7'); // ledger = RECEIPT
    // the test's assertion is the DIFFERENCE, never the equality
    expect(el.querySelector('.pcard-rating-val')?.textContent).not.toBe(el.querySelector('.sl-sfs')?.textContent);
  });

  it('(d) stable order: a new sfs-ledger with swapped ratings doesn\'t reorder the columns', async () => {
    const players0 = [
      hudPlayer({ primaryId: 'steam:a', name: 'A', team: 0, rating: 5.0 }),
      hudPlayer({ primaryId: 'steam:b', name: 'B', team: 1, rating: 9.0 }),
    ];
    const ledger0 = [ledgerPlayer({ primaryId: 'steam:a', name: 'A', team: 0 }), ledgerPlayer({ primaryId: 'steam:b', name: 'B', team: 1 })];
    await mount(fonte({ sfsLedger: ledger0, players: players0 }));
    expect([...el.querySelectorAll('.sl-name')].map((n) => n.textContent)).toEqual(['A', 'B']);

    // ratings flipped — if sorting were by rating, B (now the lowest) would rise
    const players1 = [
      hudPlayer({ primaryId: 'steam:a', name: 'A', team: 0, rating: 9.5 }),
      hudPlayer({ primaryId: 'steam:b', name: 'B', team: 1, rating: 3.0 }),
    ];
    await rerender(fonte({ sfsLedger: ledger0, players: players1 }));
    expect([...el.querySelectorAll('.sl-name')].map((n) => n.textContent)).toEqual(['A', 'B']);
  });

  it('(e) empty column (no plays yet): centered .sl-vazio, no crash', async () => {
    const ledger = [ledgerPlayer({ primaryId: 'steam:a', name: 'A', team: 0, nota: 6.5, linhas: [] })];
    await mount(fonte({ sfsLedger: ledger, players: [hudPlayer({ primaryId: 'steam:a', name: 'A', rating: 6.5 })] }));

    const vazio = el.querySelector('.sl-vazio');
    expect(vazio).not.toBeNull();
    // jsdom resolves the browser language (en) by default in this harness — see
    // resolveInitialLang in useLang.ts; the key itself is tested across the 11
    // languages in i18n/index.test.ts.
    expect(vazio!.textContent).toBe('no plays yet');
  });

  it('(f) the weight stamp is ×1.4 with U+00D7 (not the letter "x") and a decimal point', async () => {
    const ledger = [
      ledgerPlayer({ primaryId: 'steam:a', name: 'A', team: 0, linhas: [linha({ type: 'Assist', peso: 1.4, nota: 6.2 })] }),
    ];
    await mount(fonte({ sfsLedger: ledger, players: [hudPlayer({ primaryId: 'steam:a', name: 'A', rating: 6.2 })] }));

    const peso = el.querySelector('.sl-peso')!.textContent!;
    expect(peso).toBe('×1.4');
    expect(peso.charCodeAt(0)).toBe(0x00d7); // U+00D7, not 0x78 (lowercase 'x')
  });

  it('(g) 3v3: --cols: 6 and 6 columns rendered', async () => {
    const times: (0 | 1)[] = [0, 0, 0, 1, 1, 1];
    const ledger = times.map((team, i) => ledgerPlayer({ primaryId: `steam:p${i}`, name: `P${i}`, team }));
    const players = times.map((team, i) => hudPlayer({ primaryId: `steam:p${i}`, name: `P${i}`, team, rating: 6.5 }));
    await mount(fonte({ sfsLedger: ledger, players }));

    expect(el.querySelectorAll('.sl-grid .sl-col')).toHaveLength(6);
    const shell = el.querySelector('.sl-shell') as HTMLElement;
    expect(shell.style.getPropertyValue('--cols').trim()).toBe('6');
  });

  // The chip has ONE source — players[].rating. Without it, the
  // chip doesn't exist (podium precedent: empty cell, never a dash inside the
  // chip). The ledger's rating is a receipt and never bubbles up to the chip.
  it('(h) null rating (or a player not even in the live) → no chip, and NEVER the ledger\'s rating in its place', async () => {
    const ledger = [
      // ledger ratings deliberately absurd: if they leak to the chip, they show up in the DOM
      ledgerPlayer({ primaryId: 'steam:a', name: 'A', team: 0, nota: 9.9, linhas: [linha({ nota: 6.7 })] }),
      ledgerPlayer({ primaryId: 'steam:b', name: 'B', team: 1, nota: 1.1 }),
    ];
    // A is in the live with rating null (out of the match); B never reached any live
    const players = [hudPlayer({ primaryId: 'steam:a', name: 'A', team: 0, rating: null })];
    await mount(fonte({ sfsLedger: ledger, players }));

    const cols = [...el.querySelectorAll('.sl-grid .sl-col')];
    expect(cols).toHaveLength(2);
    expect(el.querySelectorAll('.pcard-rating')).toHaveLength(0);
    expect(el.textContent).not.toContain('9.9');
    expect(el.textContent).not.toContain('1.1');
    // the column still stands: name and ledger are still there
    expect(cols.map((c) => c.querySelector('.sl-name')?.textContent)).toEqual(['A', 'B']);
    expect(el.querySelector('.sl-sfs')?.textContent).toBe('6.7');
  });

  it('(i) the chip comes back as soon as the rating arrives, at the right value (no counting up from nothing)', async () => {
    const ledger = [ledgerPlayer({ primaryId: 'steam:a', name: 'A', team: 0, nota: 9.9 })];
    await mount(fonte({ sfsLedger: ledger, players: [hudPlayer({ primaryId: 'steam:a', name: 'A', rating: null })] }));
    expect(el.querySelector('.pcard-rating')).toBeNull();

    await rerender(fonte({ sfsLedger: ledger, players: [hudPlayer({ primaryId: 'steam:a', name: 'A', rating: 7.2 })] }));
    expect(el.querySelector('.pcard-rating-val')?.textContent).toBe('7.2');
  });

  // The row's key is `stat_events.id`. A key built from the content
  // changes when the content is corrected — and swapping the key REMOUNTS the node,
  // which re-triggers the CSS `cut-in`. "The row doesn't re-animate after entering"
  // means, in the DOM, "the row's node is the same before and after the
  // correction".
  it('(j) the goal corrects the Assist weight (×1.0/6.1 → ×1.4/6.2) in the SAME DOM node — doesn\'t remount, doesn\'t re-animate', async () => {
    const players = [hudPlayer({ primaryId: 'steam:a', name: 'A', rating: 6.1 })];
    const comPeso = (peso: number, nota: number) => [
      ledgerPlayer({ primaryId: 'steam:a', name: 'A', team: 0, linhas: [linha({ id: 77, type: 'Assist', gameTime: 88, peso, nota })] }),
    ];
    await mount(fonte({ sfsLedger: comPeso(1.0, 6.1), players }));
    const noAntes = el.querySelector('.sl-row')!;
    expect(noAntes.querySelector('.sl-peso')?.textContent).toBe('×1.0');

    await rerender(fonte({ sfsLedger: comPeso(1.4, 6.2), players }));
    const noDepois = el.querySelector('.sl-row')!;
    expect(noDepois.querySelector('.sl-peso')?.textContent).toBe('×1.4');
    expect(noDepois.querySelector('.sl-sfs')?.textContent).toBe('6.2');
    expect(noDepois).toBe(noAntes); // same node: React updated the row, didn't replace it
  });

  it('(k) two identical plays in the same second are two distinct rows, no key collision', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    // same type, same clock, same weight, same rating — only the stat_events id differs
    const gemeas = [
      linha({ id: 10, type: 'Save', gameTime: 240, peso: 1.0, nota: 6.6 }),
      linha({ id: 11, type: 'Save', gameTime: 240, peso: 1.0, nota: 6.6 }),
    ];
    await mount(fonte({
      sfsLedger: [ledgerPlayer({ primaryId: 'steam:a', name: 'A', team: 0, linhas: gemeas })],
      players: [hudPlayer({ primaryId: 'steam:a', name: 'A', rating: 6.6 })],
    }));

    expect(el.querySelectorAll('.sl-row')).toHaveLength(2);
    expect(erro.mock.calls.map((c) => c.join(' ')).join('\n')).not.toContain('same key');
    erro.mockRestore();
  });

  // Within a team, the canonical order is the
  // `live`'s — the game's scoreboard. The `sfs-ledger` arrives in DATABASE
  // order (the roster SQL has no ORDER BY, so it's `players.id`): it only takes one
  // player who already appeared in an earlier match for the column to be born out
  // of order.
  it('(l) order = the live\'s: live [A,X,B,Y] (interleaved teams) + ledger [B,A,Y,X] → columns [A,B,X,Y]', async () => {
    const live = [
      hudPlayer({ primaryId: 'steam:a', name: 'A', team: 0, rating: 6.1 }),
      hudPlayer({ primaryId: 'steam:x', name: 'X', team: 1, rating: 6.2 }),
      hudPlayer({ primaryId: 'steam:b', name: 'B', team: 0, rating: 6.3 }),
      hudPlayer({ primaryId: 'steam:y', name: 'Y', team: 1, rating: 6.4 }),
    ];
    const ledger = [ // database order: whoever the database met first, teams mixed
      ledgerPlayer({ primaryId: 'steam:b', name: 'B', team: 0 }),
      ledgerPlayer({ primaryId: 'steam:a', name: 'A', team: 0 }),
      ledgerPlayer({ primaryId: 'steam:y', name: 'Y', team: 1 }),
      ledgerPlayer({ primaryId: 'steam:x', name: 'X', team: 1 }),
    ];
    await mount(fonte({ sfsLedger: ledger, players: live }));

    expect([...el.querySelectorAll('.sl-name')].map((n) => n.textContent)).toEqual(['A', 'B', 'X', 'Y']);
    // and the chip follows the player, not the position
    expect([...el.querySelectorAll('.pcard-rating-val')].map((n) => n.textContent)).toEqual(['6.1', '6.3', '6.2', '6.4']);
  });

  it('(m) whoever hasn\'t appeared in the live yet goes to the end of their own team, without shuffling the rest', async () => {
    const live = [
      hudPlayer({ primaryId: 'steam:a', name: 'A', team: 0, rating: 6.1 }),
      hudPlayer({ primaryId: 'steam:b', name: 'B', team: 0, rating: 6.3 }),
    ];
    const ledger = [
      ledgerPlayer({ primaryId: 'steam:novo', name: 'Novo', team: 0 }), // just joined: no live yet
      ledgerPlayer({ primaryId: 'steam:b', name: 'B', team: 0 }),
      ledgerPlayer({ primaryId: 'steam:a', name: 'A', team: 0 }),
    ];
    await mount(fonte({ sfsLedger: ledger, players: live }));

    expect([...el.querySelectorAll('.sl-name')].map((n) => n.textContent)).toEqual(['A', 'B', 'Novo']);
  });

  // ── the order is frozen, and that only proves out over TWO ticks ─────────
  // Tests (a), (l) and (m) mount only once: they prove the initial order and would
  // pass even with the column drifting on its own. `live` brings a new `players[]`
  // on every tick and the Stats API reorders the SAME set without anything having
  // happened on the field (a reproduced defect). From here down, every test
  // re-renders.
  const nomes = () => [...el.querySelectorAll('.sl-name')].map((n) => n.textContent);
  const p = (id: string, nome: string, team: 0 | 1, rating = 6.5) =>
    hudPlayer({ primaryId: `steam:${id}`, name: nome, team, rating });
  const lp = (id: string, nome: string, team: 0 | 1) =>
    ledgerPlayer({ primaryId: `steam:${id}`, name: nome, team });

  it('(n) SAME set in a different order on the next tick: the column does NOT move', async () => {
    const ledger = [lp('a', 'A', 0), lp('b', 'B', 0)];
    await mount(fonte({ sfsLedger: ledger, players: [p('a', 'A', 0), p('b', 'B', 0)], sfsMatchId: 7 }));
    expect(nomes()).toEqual(['A', 'B']);

    // tick 2: the Stats API sent the same set reversed — nothing happened on the field
    await rerender(fonte({ sfsLedger: ledger, players: [p('b', 'B', 0), p('a', 'A', 0)], sfsMatchId: 7 }));
    expect(nomes()).toEqual(['A', 'B']);
  });

  it('(o) whoever joins later goes to the end of their OWN team, without pushing whoever was already there', async () => {
    const live0 = [p('a', 'A', 0), p('x', 'X', 1)];
    await mount(fonte({ sfsLedger: [lp('a', 'A', 0), lp('x', 'X', 1)], players: live0, sfsMatchId: 7 }));
    expect(nomes()).toEqual(['A', 'X']);

    // B joins (team 0) and the live even lists them FIRST
    const live1 = [p('b', 'B', 0), p('a', 'A', 0), p('x', 'X', 1)];
    await rerender(fonte({ sfsLedger: [lp('a', 'A', 0), lp('b', 'B', 0), lp('x', 'X', 1)], players: live1, sfsMatchId: 7 }));
    expect(nomes()).toEqual(['A', 'B', 'X']); // B at the end of team 0, never before A
  });

  it('(p) whoever leaves loses the column; when they come back, they return to the SAME spot', async () => {
    const live = [p('a', 'A', 0), p('b', 'B', 0), p('c', 'C', 0)];
    const todos = [lp('a', 'A', 0), lp('b', 'B', 0), lp('c', 'C', 0)];
    await mount(fonte({ sfsLedger: todos, players: live, sfsMatchId: 7 }));
    expect(nomes()).toEqual(['A', 'B', 'C']);

    // B leaves (the server removes them from the on-field roster)
    await rerender(fonte({ sfsLedger: [lp('a', 'A', 0), lp('c', 'C', 0)], players: [p('a', 'A', 0), p('c', 'C', 0)], sfsMatchId: 7 }));
    expect(nomes()).toEqual(['A', 'C']);

    // B comes back — and the live sends them last, to prove the saved spot is what decides
    await rerender(fonte({ sfsLedger: todos, players: [p('a', 'A', 0), p('c', 'C', 0), p('b', 'B', 0)], sfsMatchId: 7 }));
    expect(nomes()).toEqual(['A', 'B', 'C']);
  });

  it('(q) a new match (matchId) and an empty ledger (CLEARED) forget the frozen order', async () => {
    await mount(fonte({ sfsLedger: [lp('a', 'A', 0), lp('b', 'B', 0)], players: [p('a', 'A', 0), p('b', 'B', 0)], sfsMatchId: 7 }));
    expect(nomes()).toEqual(['A', 'B']);

    // CLEARED (end of match): no ledger, no column
    await rerender(fonte({ sfsLedger: [], players: [], sfsMatchId: null }));
    expect(nomes()).toEqual([]);

    // NEW match with the same players and the scoreboard reversed: the new one wins, not the old one
    await rerender(fonte({ sfsLedger: [lp('a', 'A', 0), lp('b', 'B', 0)], players: [p('b', 'B', 0), p('a', 'A', 0)], sfsMatchId: 8 }));
    expect(nomes()).toEqual(['B', 'A']);
  });

  it('(r) the frozen order doesn\'t freeze the CONTENT: the ledger\'s new row lands on the next tick', async () => {
    // the chip is left out of this assertion on purpose: it relies on `useTween`
    // (a tween), so right after the rerender it still shows the previous value — that's
    // animation, not stubbornness. Test (i) covers the chip for the case where it
    // mounts (no tween to run through).
    const vazio = [ledgerPlayer({ primaryId: 'steam:a', name: 'A', team: 0, linhas: [] })];
    await mount(fonte({ sfsLedger: vazio, players: [p('a', 'A', 0, 6.1)], sfsMatchId: 7 }));
    expect(el.querySelector('.sl-vazio')).not.toBeNull();

    const comGol = [ledgerPlayer({ primaryId: 'steam:a', name: 'A', team: 0, linhas: [linha({ id: 3, type: 'Goal', peso: 1.4, nota: 7.2 })] })];
    await rerender(fonte({ sfsLedger: comGol, players: [p('a', 'A', 0, 7.2)], sfsMatchId: 7 }));
    expect(el.querySelector('.sl-vazio')).toBeNull();
    expect(el.querySelector('.sl-sfs')?.textContent).toBe('7.2');
    expect(el.querySelector('.sl-peso')?.textContent).toBe('×1.4');
    expect(nomes()).toEqual(['A']); // and the column stays where it was
  });

  // ── who writes to memory first?
  // On RESUME the server emits a PROVISIONAL `sfs-ledger` from history (SQL with no
  // ORDER BY, database order) BEFORE the first `live`, and a socket connecting in
  // that window only gets the ledger. Freezing that order would make the database-order defect
  // permanent, when the server fixes it on the next tick — worse than not freezing
  // anything.
  it('(s) the RESUME ledger arrives before the live: the GAME\'s order still wins once it arrives', async () => {
    const doBanco = [lp('b', 'B', 0), lp('a', 'A', 0)]; // database order: B was created first
    await mount(fonte({ sfsLedger: doBanco, players: [], sfsMatchId: 7 }));
    expect(nomes()).toEqual(['B', 'A']); // provisional: it's all the screen has

    // resume's first `live`, with the scoreboard order
    await rerender(fonte({ sfsLedger: doBanco, players: [p('a', 'A', 0), p('b', 'B', 0)], sfsMatchId: 7 }));
    expect(nomes()).toEqual(['A', 'B']);

    // and from here on it truly freezes: permuting the live no longer moves anything
    await rerender(fonte({ sfsLedger: doBanco, players: [p('b', 'B', 0), p('a', 'A', 0)], sfsMatchId: 7 }));
    expect(nomes()).toEqual(['A', 'B']);
  });

  it('(t) a live covering only PART of the roster also doesn\'t freeze (a substitute the live hasn\'t brought yet)', async () => {
    const ledger = [lp('b', 'B', 0), lp('a', 'A', 0)];
    // the live only knows A — B just joined and hasn't appeared yet; the on-screen order is provisional
    await mount(fonte({ sfsLedger: ledger, players: [p('a', 'A', 0)], sfsMatchId: 7 }));
    expect(nomes()).toEqual(['A', 'B']); // A has a spot in the live; B goes to the end of the team

    // when the live covers both, with B in front, that's the order that counts and freezes
    await rerender(fonte({ sfsLedger: ledger, players: [p('b', 'B', 0), p('a', 'A', 0)], sfsMatchId: 7 }));
    expect(nomes()).toEqual(['B', 'A']);
    await rerender(fonte({ sfsLedger: ledger, players: [p('a', 'A', 0), p('b', 'B', 0)], sfsMatchId: 7 }));
    expect(nomes()).toEqual(['B', 'A']);
  });
});
