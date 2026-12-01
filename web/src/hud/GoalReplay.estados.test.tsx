// @vitest-environment jsdom
// web/src/hud/GoalReplay.estados.test.tsx
// Render coverage for the Carta do lance's ESTADO ZERO states: first career goal, an opponent's
// goal, a goal with no `shotFrom` at all, a long nick, the replay never
// arriving, and reduced-motion. Same harness as GoalReplay.momento.test.tsx
// (duplicated on purpose — same convention that file and Hud.podioEChipGol.test.tsx
// already use, each test file self-contained).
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
  // Cleaned up here, not at the end of the one test that sets it — a thrown assertion mid-test used to skip the
  // removeProperty call and leak `--fx-level: 0` into every test after it.
  document.documentElement.style.removeProperty('--fx-level');
});

async function mount() {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud />));
}

const OWNER = { primaryId: 'steam:owner-real', name: 'Vantage' };
const OPPONENT = { primaryId: 'epic:opponent-1', name: 'Ridgeback' };

function stubFetch() {
  return vi.fn((url: string) => {
    if (url === '/api/me') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ primaryId: OWNER.primaryId, name: OWNER.name }) });
    }
    if (url === '/api/settings/ui.lang') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ value: 'pt-BR' }) });
    }
    if (url === '/api/hud/summary') {
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            windows: [{ id: 'all', label: 'SEMPRE', matches: 0, wins: 0, losses: 0, goals: 0, assists: 0, saves: 0, mvps: 0, avgRating: 0 }],
            streak: { current: 0, best: 0, isRecord: false },
            bests: [],
            career: { total: 0, byMoment: {}, unclassifiable: 0, unclassifiableReasons: [] },
          }),
      });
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

const live = (phase: 'live' | 'goal_replay' = 'live'): ServerMsg => ({
  type: 'live', phase, score: [1, 0], clock: 25, overtime: false,
  players: [player({ ...OWNER, team: 0, rating: 6.5 }), player({ ...OPPONENT, team: 1, rating: 6.5 })],
});

async function deliverGoal(ws: ReturnType<typeof stubWs>, goal: LastGoal, history?: LastGoal[]) {
  await ws.deliver(live());
  await ws.deliver({ type: 'goal', goal, ...(history ? { history } : {}) });
  await ws.deliver(live('goal_replay'));
}

describe('Carta do lance — estado zero', () => {
  it('first career goal ever (no window totals, no history): ordinal 1, "da carreira" fallback, never a blank/undefined ordinal', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    const goal: LastGoal = { playerName: OWNER.name, team: 0, speedKmh: 80, shotFrom: null, impact: null, wallClock: 1000 };
    await deliverGoal(ws, goal, [goal]);

    const ribbon = el.querySelector('.gc-ribbon');
    expect(ribbon?.querySelector('.gc-ord')?.textContent).toBe('1º');
    expect(ribbon?.querySelector('.gc-ord-t')?.textContent).toBe('Golda carreira');
    expect(el.querySelector('.goal-card')).not.toBeNull();
  });

  it('my own named-moment goal: the ribbon\'s line 1 is its OWN grammatical phrase (cartaFaixaVirada), never the live badge\'s bare label reused raw', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await ws.deliver(live());
    const goal: LastGoal = { playerName: OWNER.name, team: 0, speedKmh: 80, shotFrom: null, impact: null, wallClock: 1000 };
    await ws.deliver({ type: 'feed', eventType: 'Goal', playerName: OWNER.name, team: 0, gameTime: 25, wallClock: 1000, diffAntes: 0, esteveAtras: true, leverage: 1.8 });
    await ws.deliver({ type: 'goal', goal, history: [goal] });
    await ws.deliver(live('goal_replay'));

    // The comeback ribbon has its own key (a self-contained noun phrase, rendered here
    // in pt-BR), not the live badge's key — reused raw, that one reads ungrammatically
    // on the ribbon for the other moments (an ordinal + the raw "took the lead" label +
    // "of the career").
    expect(el.querySelector('.gc-ord-t')?.textContent).toBe('GOL DE VIRADAda carreira');
  });

  it('isMe resolves by primaryId first: chooseMe updates mePrimaryId right away but meName can lag — a freshly-renamed "me" must still see their own goal as "da carreira", not "na partida"', async () => {
    const staleName = 'OldNickBeforeRename';
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/me') {
          // /api/me still reports the STALE name — only primaryId is fresh —
          // matching what chooseMe(primaryId) alone actually updates.
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ primaryId: OWNER.primaryId, name: staleName }) });
        }
        if (url === '/api/settings/ui.lang') {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ value: 'pt-BR' }) });
        }
        if (url === '/api/hud/summary') {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                windows: [{ id: 'all', label: 'SEMPRE', matches: 0, wins: 0, losses: 0, goals: 0, assists: 0, saves: 0, mvps: 0, avgRating: 0 }],
                streak: { current: 0, best: 0, isRecord: false },
                bests: [],
              }),
          });
        }
        return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
      }),
    );
    const ws = stubWs();
    await mount();
    // the roster's CURRENT nick for this primaryId is fresh ("NewNick"), which
    // matches neither OWNER.name nor the stale /api/me name above.
    await ws.deliver({ type: 'live', phase: 'live', score: [1, 0], clock: 25, overtime: false, players: [player({ primaryId: OWNER.primaryId, name: 'NewNick', team: 0, rating: 6.5 })] });
    const goal: LastGoal = { playerName: 'NewNick', team: 0, speedKmh: 80, shotFrom: null, impact: null, wallClock: 1000 };
    await ws.deliver({ type: 'goal', goal, history: [goal] });
    await ws.deliver({ type: 'live', phase: 'goal_replay', score: [1, 0], clock: 25, overtime: false, players: [player({ primaryId: OWNER.primaryId, name: 'NewNick', team: 0, rating: 6.5 })] });

    expect(el.querySelector('.gc-ord-t')?.textContent).toBe('Golda carreira');
  });

  it('isMe: an opponent who HAPPENS to share a name with "me" never matches by name once we have their (different) primaryId', async () => {
    vi.stubGlobal('fetch', stubFetch()); // /api/me: OWNER.primaryId / OWNER.name
    const ws = stubWs();
    await mount();
    // a DIFFERENT player, same NAME as the owner, but a different primaryId —
    // e.g. two accounts that both picked the nick "Vantage".
    const homonym = { primaryId: 'epic:some-other-account', name: OWNER.name };
    await ws.deliver({ type: 'live', phase: 'live', score: [0, 1], clock: 25, overtime: false, players: [player({ ...homonym, team: 1, rating: 6.5 })] });
    const goal: LastGoal = { playerName: OWNER.name, team: 1, speedKmh: 80, shotFrom: null, impact: null, wallClock: 1000 };
    await ws.deliver({ type: 'goal', goal, history: [goal] });
    await ws.deliver({ type: 'live', phase: 'goal_replay', score: [0, 1], clock: 25, overtime: false, players: [player({ ...homonym, team: 1, rating: 6.5 })] });

    // primaryId mismatch wins over the name coincidence — "na partida", never "da carreira".
    expect(el.querySelector('.gc-ord-t')?.textContent).toBe('Golna partida');
  });

  it("opponent's goal: the ribbon falls back to \"na partida\" with THEIR match goal count, never the career total", async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    const goal: LastGoal = { playerName: OPPONENT.name, team: 1, speedKmh: 90, shotFrom: null, impact: null, wallClock: 1000 };
    await deliverGoal(ws, goal, [goal]);

    const ribbon = el.querySelector('.gc-ribbon');
    expect(ribbon?.querySelector('.gc-ord')?.textContent).toBe('1º');
    expect(ribbon?.querySelector('.gc-ord-t')?.textContent).toBe('Golna partida');
  });

  it('goal with no shotFrom AND no impact: the figure disappears entirely — no empty .gc-art box, nothing crashes', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    const goal: LastGoal = { playerName: OWNER.name, team: 0, speedKmh: 70, shotFrom: null, impact: null, wallClock: 1000 };
    await deliverGoal(ws, goal, [goal]);

    expect(el.querySelector('.gc-art')).toBeNull();
    expect(el.querySelector('.gc-fig')).toBeNull();
    expect(el.querySelector('.goal-card')).not.toBeNull(); // the rest of the card still renders
  });

  it('long nick: renders as ONE element, full text present (CSS text-overflow handles the visual truncation, never a line break in markup)', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    const longName = 'the.longest.nick.ever__';
    const goal: LastGoal = { playerName: longName, team: 0, speedKmh: 70, shotFrom: null, impact: null, wallClock: 1000 };
    await ws.deliver({ type: 'live', phase: 'live', score: [1, 0], clock: 25, overtime: false, players: [player({ primaryId: 'x', name: longName, team: 0, rating: 6.5 })] });
    await ws.deliver({ type: 'goal', goal, history: [goal] });
    await ws.deliver({ type: 'live', phase: 'goal_replay', score: [1, 0], clock: 25, overtime: false, players: [player({ primaryId: 'x', name: longName, team: 0, rating: 6.5 })] });

    const nicks = el.querySelectorAll('.gc-nick');
    expect(nicks).toHaveLength(1);
    expect(nicks[0].textContent).toBe(longName);
    expect(nicks[0].querySelector('br')).toBeNull();
  });

  it('replay skipped (impact never arrives): the card stays at act 1 — no .act2 class, no crash, a further identical "live" tick changes nothing', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    const goal: LastGoal = { playerName: OWNER.name, team: 0, speedKmh: 70, shotFrom: { x: 0, y: 0, z: 50 }, impact: null, wallClock: 1000 };
    await deliverGoal(ws, goal, [goal]);
    await ws.deliver(live('goal_replay')); // another tick, still no echo

    expect(el.querySelector('.goal-card.act2')).toBeNull();
    expect(el.querySelector('.goal-card')).not.toBeNull();
  });

  it('reduced-motion: the rating chip shows the FINAL value immediately (no intermediate count), everything else still renders', async () => {
    const media = vi.fn((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.stubGlobal('matchMedia', media);
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await ws.deliver({ type: 'live', phase: 'live', score: [1, 0], clock: 25, overtime: false, players: [player({ ...OWNER, team: 0, rating: 6.5 })] });
    const goal: LastGoal = { playerName: OWNER.name, team: 0, speedKmh: 70, shotFrom: null, impact: null, wallClock: 1000 };
    await ws.deliver({ type: 'goal', goal, history: [goal] });
    await ws.deliver({ type: 'live', phase: 'goal_replay', score: [1, 0], clock: 25, overtime: false, players: [player({ ...OWNER, team: 0, rating: 6.9 })] });

    // no counting step ever ran — the chip is already at the final "after" value
    expect(el.querySelector('.pcard-rating-val')?.textContent).toBe('6.9');
    expect(el.querySelector('.gc-nick')?.textContent).toBe(OWNER.name);
    expect(el.querySelector('.goal-card')).not.toBeNull();
  });

  it('--fx-level: 0: the card stays fully visible/structural — .gc-cardwrap must NOT carry .fx (hud.css#.fx-off .fx{display:none} would hide the WHOLE card, not just a decorative loop); jsdom applies no CSS, so this is a class/structure assertion, not a rendered-pixel one', async () => {
    document.documentElement.style.setProperty('--fx-level', '0');
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    const goal: LastGoal = { playerName: OWNER.name, team: 0, speedKmh: 70, shotFrom: null, impact: null, wallClock: 1000 };
    await deliverGoal(ws, goal, [goal]);

    expect(el.querySelector('.goal-card.fx-off')).not.toBeNull(); // fx-off DID engage
    expect(el.querySelector('.gc-cardwrap')?.classList.contains('fx')).toBe(false);
    // the card's own content survives fx-off entirely — never collapses to
    // nothing. Stronger than "the element exists": none of these sit INSIDE
    // any `.fx`-marked ancestor either (that's exactly the shape of the
    // original bug — `.gc-cardwrap` carrying `.fx` hid everything nested
    // under it, including all three of these).
    expect(el.querySelector('.gc-card')).not.toBeNull();
    expect(el.querySelector('.gc-nick')?.textContent).toBe(OWNER.name);
    expect(el.querySelector('.gc-nick')?.closest('.fx')).toBeNull();
    expect(el.querySelector('.gc-ribbon')).not.toBeNull();
    expect(el.querySelector('.gc-ribbon')?.closest('.fx')).toBeNull();
    expect(el.querySelector('.gc-rate')).not.toBeNull();
    expect(el.querySelector('.gc-rate')?.closest('.fx')).toBeNull();
  });
});
