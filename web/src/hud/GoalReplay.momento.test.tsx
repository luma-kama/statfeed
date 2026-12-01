// @vitest-environment jsdom
// web/src/hud/GoalReplay.momento.test.tsx
// Render test for the MOMENT stat cell on the Carta do lance. Written for the card
// markup (not the old `.gr-badges`/`.flavor-badge`/`.gr-momento` strip from the
// pre-carta `.gr-hero` screen, which GoalReplay.tsx no longer renders at all).
// Same harness as Hud.podioEChipGol.test.tsx: live script → feed(Goal
// with the 3 optional fields) → goal → live(goal_replay).
//
// What moved where, for anyone diffing against the old file:
//  - moment label + "×N" stamp: now the 3rd stat cell (.gc-stat--moment), not a
//    floating badge — REUSES the exact same i18n key as the live chip
//    (momentoVirada/…), never a duplicate string.
//  - the rating chip (.gr-nota-stack/.pcard-rating-val/.gr-delta): UNCHANGED,
//    same component (GoalRatingChip), just repositioned into the card header.
//  - hat trick / hit-record text badge: GONE. A hat trick or a personal record
//    now only shows up as the card turning RARE (foil frame, goalCard.ts#
//    isRareGoal) — there is no more standalone "Hat trick" text anywhere.
//  - the secondary CLUTCH clock stamp (selosDoGol, next to a situation-named
//    moment): GONE — the card has room for one moment label, not two.
//  - the "share one size class" bug guard: the bug
//    can't recur structurally in the card (every stat cell renders through the
//    SAME .gc-stat/.gc-stat-num/.gc-stat i markup, whatever its content) —
//    replaced by a structural assertion below instead of a size-class check.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import type { LastGoal, ServerMsg } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

async function mount() {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud />));
}

const OWNER = { primaryId: 'steam:owner-real', name: 'Vantage' };
const SCORER = { primaryId: 'epic:random-1', name: 'Ridgeback' };

// lang pinned to pt-BR (setting), to match the literal label used in these
// assertions without depending on jsdom's language guess.
function stubFetch() {
  return vi.fn((url: string) => {
    if (url === '/api/me') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ primaryId: OWNER.primaryId, name: OWNER.name }) });
    }
    if (url === '/api/settings/ui.lang') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ value: 'pt-BR' }) });
    }
    return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
  });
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
  return { deliver: (msg: ServerMsg) => act(async () => box.instance?.onmessage?.({ data: JSON.stringify(msg) })) };
}

const player = (p: { primaryId: string; name: string; team: number; rating?: number }) => ({
  rating: 6.5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0,
  carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
  ...p,
});

const live = (scorerRating: number, phase: 'live' | 'goal_replay' = 'live'): ServerMsg => ({
  type: 'live', phase, score: [2, 1], clock: 25, overtime: false,
  players: [player({ ...OWNER, team: 0 }), player({ ...SCORER, team: 0, rating: scorerRating })],
});

const GOAL: LastGoal = { playerName: SCORER.name, team: 0, speedKmh: 103, shotFrom: null, impact: null, wallClock: 5000 };
// z=630 -> shotHeightM = 6.3m
const AERIAL_GOAL: LastGoal = { ...GOAL, shotFrom: { x: 0, y: 0, z: 630 } };

// common script: live (freezes "before") → [API flavors, if any] → feed(Goal,
// with the server's 3 optional fields) → goal (act 1, impact null; `history`
// optional = scorer's previous goals + this one) → live (freezes "after").
async function goalScript(
  ws: ReturnType<typeof stubWs>,
  feedExtra: { diffAntes?: number; esteveAtras?: boolean; leverage?: number; overtime?: boolean; gameTime?: number },
  opts: { flavors?: string[]; history?: LastGoal[]; goal?: LastGoal } = {},
) {
  await ws.deliver(live(6.5));
  for (const eventType of opts.flavors ?? []) {
    await ws.deliver({ type: 'feed', eventType, playerName: SCORER.name, team: 0, gameTime: 25, wallClock: 5000 } as ServerMsg);
  }
  await ws.deliver({
    type: 'feed',
    eventType: 'Goal',
    playerName: SCORER.name,
    team: 0,
    gameTime: 25,
    wallClock: 5000,
    ...feedExtra,
  } as ServerMsg);
  await ws.deliver({ type: 'goal', goal: opts.goal ?? GOAL, ...(opts.history ? { history: opts.history } : {}) });
  await ws.deliver(live(6.9, 'goal_replay'));
}

const momentCell = () => el.querySelector('.gc-stat--moment');

describe('MOMENT stat cell on the Carta do lance', () => {
  it('comeback goal: the 3rd stat cell shows the moment label + "×N" stamp (U+00D7, never the letter "x"); the card turns rare; delta stays in the rating chip', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await goalScript(ws, { diffAntes: 0, esteveAtras: true, leverage: 1.8 });

    const cell = momentCell();
    // The CELL caption is short ("VIRADA") — the full
    // sentence lives on the ribbon (cartaFaixaVirada), tested separately below.
    expect(cell?.querySelector('i')?.textContent).toBe('VIRADA');
    const carimbo = cell?.querySelector('.gc-stat-num b')?.textContent ?? '';
    expect(carimbo).toBe('×1.8');
    expect(carimbo.charCodeAt(0)).toBe(0x00d7);
    // momentoVirada is one of the NAMED rare moments — foil frame
    expect(el.querySelector('.goal-card.rare')).not.toBeNull();
    expect(cell?.classList.contains('rare')).toBe(true);

    // rating chip: UNCHANGED component, still shows before->after + delta
    const stack = el.querySelector('.gr-nota-stack');
    expect(stack?.querySelector('.pcard-rating-val')).not.toBeNull();
    expect(stack?.querySelector('.gr-delta')?.textContent).toBe('+0.4');

    // this fixture's scorer (Ridgeback) isn't "me" (Vantage) — the ribbon
    // shows the opponent fallback here; the grammatical per-moment ribbon line
    // (isMe=true) is covered in GoalReplay.estados.test.tsx, where the scorer
    // IS the logged-in player.
    expect(el.querySelector('.gc-ord-t')?.textContent).toBe('Golna partida');
  });

  it('leverage 0.88 (below the gate): the cell falls back to "Nº na partida", never a filler "×1.0"; the card stays common', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await goalScript(ws, { diffAntes: 0, esteveAtras: false, leverage: 0.88 });

    expect(momentCell()?.querySelector('i')?.textContent).toBe('Na partida');
    expect(momentCell()?.textContent).not.toContain('×');
    expect(el.querySelector('.goal-card.common')).not.toBeNull();
    // the rating chip stays up — only the moment falls back
    expect(el.querySelector('.gr-rating-chip')).not.toBeNull();
  });

  it('no leverage (old payload): same fallback — never "—", never a filler stamp', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await goalScript(ws, {});

    expect(momentCell()?.querySelector('i')?.textContent).toBe('Na partida');
    expect(momentCell()?.textContent).not.toContain('×');
  });

  it('hat trick by COUNT (3rd goal by the same scorer): no "Hat trick" text anywhere — it only turns the card rare (folded into the rarity rule, goalCard.ts#isRareGoal)', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await goalScript(ws, {}, {
      history: [{ ...GOAL, wallClock: 1000 }, { ...GOAL, wallClock: 3000 }, GOAL],
    });

    expect(el.textContent).not.toContain('Hat trick');
    expect(el.querySelector('.goal-card.rare')).not.toBeNull();
  });

  // The OTHER hat-trick source — the Stats API's own HatTrick
  // event (goalBadges, ±3s window) — needs its own exercise: a goal that is
  // NOT the 3rd by count (history has only 1 entry) but still carries the
  // API's flavor must turn the card rare exactly the same way.
  it('hat trick from the API flavor alone (not the 3rd goal by count): still turns the card rare', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await goalScript(ws, {}, { flavors: ['HatTrick'], history: [GOAL] });

    expect(el.textContent).not.toContain('Hat trick');
    expect(el.querySelector('.goal-card.rare')).not.toBeNull();
  });

  it('aerial goal with a moment: the height cell and the moment cell share the exact same shape (.gc-stat > .gc-stat-num + i) — no cell can render smaller than another', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await goalScript(
      ws,
      { diffAntes: 0, esteveAtras: true, leverage: 1.4 },
      { flavors: ['AerialGoal'], goal: AERIAL_GOAL },
    );

    const cells = [...el.querySelectorAll('.gc-stats > .gc-stat')];
    expect(cells.length).toBe(3); // speed + height + moment (act 1: no distance cell yet)
    for (const cell of cells) {
      expect(cell.querySelector(':scope > .gc-stat-num'), `${cell.className} is missing .gc-stat-num`).not.toBeNull();
      expect(cell.querySelector(':scope > i'), `${cell.className} is missing its caption <i>`).not.toBeNull();
    }
    const heightCell = el.querySelector('.gc-stat--height');
    // pt-BR: fmtDecimal uses a comma, "6,3" (the height from shotFrom.z=630 -> 6.3m)
    expect(heightCell?.textContent).toContain('6,3');
    // The FIGURE's own height label must use the SAME
    // locale-aware formatter as the stat cell — it used a raw .toFixed(1)
    // before (always a dot), so pt-BR showed "1.2" in the figure next to "1,2"
    // in the cell.
    expect(el.querySelector('.gc-f-lbl .v')?.textContent).toBe('6,3');
    // The CELL caption is the short, one-word label —
    // the full sentence (the long comeback-goal phrase) belongs on the ribbon, which has room.
    expect(momentCell()?.querySelector('i')?.textContent).toBe('VIRADA');
    // moment stamp (goalMoment.ts#momentoDoGol) always uses a DOT (fmtNota),
    // even in pt-BR — unlike height above, which is a measurement (fmtDecimal).
    expect(momentCell()?.textContent).toBe('×1.4VIRADA');
  });

  it('OT goal: the moment cell reuses the already-short "OT" label (otLabel) — no separate flavor badge exists to repeat it', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await goalScript(ws, { overtime: true, gameTime: 0, diffAntes: 0, esteveAtras: false, leverage: 3.0 }, { flavors: ['OvertimeGoal'] });

    // The cell caption is short — "OT" (otLabel), reused
    // as-is rather than a new key, not the live badge's full "No overtime".
    expect(momentCell()?.querySelector('i')?.textContent).toBe('OT');
    expect(momentCell()?.querySelector('.gc-stat-num b')?.textContent).toBe('×3.0');
    // the card turns rare (OT is one of the named rare moments) and "OT" shows
    // up exactly once on the whole card (the API's OvertimeGoal flavor doesn't
    // get a separate badge anywhere on the carta)
    expect(el.querySelector('.goal-card.rare')).not.toBeNull();
    const hits = [...el.querySelectorAll('.goal-card *')].filter(
      (n) => (n.textContent ?? '').trim() === 'OT' && ![...n.children].some((c) => (c.textContent ?? '').trim() === 'OT'),
    );
    expect(hits).toHaveLength(1);
  });

  // Act 2's own "+0.4" delta pill — the mock
  // keeps it visible after the count finishes, but the replay echo (SAME
  // wallClock, only `impact` filled in — recorder.ts#stampGoalEcho) was
  // wiping goalRatingsBefore/After in the reducer (state.ts#reduce, fixed
  // separately), silently dropping the pill the instant act 2 arrived.
  it('act 2 (echo arrives): the delta pill stays visible — the rating chip does not re-freeze on the echo', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await goalScript(ws, { diffAntes: 0, esteveAtras: true, leverage: 1.8 });
    // the echo: SAME wallClock as GOAL, impact now filled in.
    await ws.deliver({ type: 'goal', goal: { ...GOAL, impact: { x: 0, y: 5120, z: 200 } } });

    expect(el.querySelector('.goal-card.act2')).not.toBeNull();
    const stack = el.querySelector('.gr-nota-stack');
    expect(stack?.querySelector('.gr-delta')?.textContent).toBe('+0.4');
  });
});
