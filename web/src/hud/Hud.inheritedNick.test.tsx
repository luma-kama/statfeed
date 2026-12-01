// @vitest-environment jsdom
// web/src/hud/Hud.inheritedNick.test.tsx
// A player whose nick is a member of Object.prototype (`constructor`, `toString`, `valueOf`, `hasOwnProperty`,
// `__proto__`) scores: the goal card (/hud, normal and `?names=synthetic`) and the overlay's lower third (/overlay)
// must render the nick and the rating count like for any other player — the screen used to go blank on the
// first goal. Also: a frame the hook cannot handle is skipped (and logged once per kind), the next one goes on.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import Overlay from './Overlay';
import { resetSkippedFrameLog, useHudSocket } from './useHudSocket';
import { useSkin } from './useSkin';
import type { HudState, LastGoal, ServerMsg } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const INHERITED = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'] as const;
const OWNER = { primaryId: 'steam:owner-real', name: 'Vantage' };

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  el?.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.pushState({}, '', '/');
  delete document.documentElement.dataset.theme;
});

function stubFetch() {
  return vi.fn((url: string) => {
    if (url === '/api/me') return Promise.resolve({ ok: true, json: () => Promise.resolve({ primaryId: OWNER.primaryId, name: OWNER.name }) });
    if (url === '/api/settings/ui.lang') return Promise.resolve({ ok: true, json: () => Promise.resolve({ value: 'pt-BR' }) });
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
  return {
    deliver: (msg: ServerMsg) => act(async () => box.instance?.onmessage?.({ data: JSON.stringify(msg) })),
    deliverRaw: (data: string) => act(async () => box.instance?.onmessage?.({ data })),
  };
}

const player = (p: { primaryId: string; name: string; team: number; rating: number }) => ({
  score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0,
  carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
  ...p,
});

const live = (nick: string, rating: number, phase: 'live' | 'goal_replay'): ServerMsg => ({
  type: 'live', phase, score: [1, 0], clock: 25, overtime: false,
  players: [
    player({ ...OWNER, team: 1, rating: 6.0 }),
    player({ primaryId: `epic:${nick}`, name: nick, team: 0, rating }),
  ],
});

async function mount(node: React.ReactElement) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(node));
}

/** live(6.5) -> goal by `nick` -> live(6.5, replay) -> live(6.9, replay): the chip counts 6.5 -> 6.9. */
async function scoreAs(ws: ReturnType<typeof stubWs>, nick: string, wallClock = 1000) {
  const goal: LastGoal = { playerName: nick, team: 0, speedKmh: 80, shotFrom: null, impact: null, wallClock };
  await ws.deliver(live(nick, 6.5, 'live'));
  await ws.deliver({ type: 'goal', goal, history: [goal] });
  await ws.deliver(live(nick, 6.5, 'goal_replay'));
  await ws.deliver(live(nick, 6.9, 'goal_replay'));
}

describe.each(INHERITED)('goal by a player nicknamed %s', (nick) => {
  it('/hud: the goal card shows the nick, the rating chip counts up from the frozen "before" and the badge reads +0.4', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount(<Hud />);
    await scoreAs(ws, nick);

    expect(el.querySelector('.goal-card')).not.toBeNull();
    expect(el.querySelector('.gc-nick')?.textContent).toBe(nick);
    expect(el.querySelector('.gr-rating-chip .pcard-rating-val')?.textContent).toBe('6.5');
    expect(el.querySelector('.gr-delta')?.textContent).toBe('+0.4');
  });

  it('/hud?names=synthetic: the card shows a synthetic name (never the real nick) and the same chip', async () => {
    window.history.pushState({}, '', '/hud?names=synthetic');
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount(<Hud />);
    await scoreAs(ws, nick);

    const shown = el.querySelector('.gc-nick')?.textContent;
    expect(shown).toBeTruthy();
    expect(shown).not.toBe(nick);
    expect(el.querySelector('.gr-rating-chip .pcard-rating-val')?.textContent).toBe('6.5');
    expect(el.querySelector('.gr-delta')?.textContent).toBe('+0.4');
  });

  it('/overlay: the lower third shows the nick, the rating and the +0.4 badge', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount(<Overlay />);
    await scoreAs(ws, nick);

    expect(el.querySelector('.ov-goal-name')?.textContent).toBe(nick);
    expect(el.querySelector('.ov-goal-rating')?.textContent).toBe('6.9+0.4');
    expect(el.querySelector('.ov-goal-delta')?.textContent).toBe('+0.4');
  });
});

describe('?skin= spelled like an inherited key', () => {
  it.each(INHERITED)('?skin=%s leaves the default skin on and the page standing', async (id) => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve({}) })));
    window.history.pushState({}, '', `/hud?skin=${id}`);
    function Harness() {
      useSkin();
      return null;
    }
    await mount(<Harness />);
    await act(async () => {});
    expect(document.documentElement.dataset.theme).toBe('broadcast');
  });
});

describe('setSkin with an id spelled like an inherited key', () => {
  it.each(INHERITED)('setSkin(%s) is refused: the skin and the page stay as they were', async (id) => {
    // the catalog request never answers: `setSkin` runs while the catalog is still the initial empty object
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    let setSkin: (id: string) => void = () => {};
    function Harness() {
      setSkin = useSkin().setSkin;
      return null;
    }
    await mount(<Harness />);
    await act(async () => {});
    await act(async () => setSkin(id));
    expect(document.documentElement.dataset.theme).toBe('broadcast');
  });
});

describe('a frame the hook cannot handle', () => {
  let lastState: HudState;
  function StateHarness() {
    lastState = useHudSocket(false).state;
    return null;
  }

  beforeEach(() => resetSkippedFrameLog());
  const skippedLogs = (error: { mock: { calls: unknown[][] } }) =>
    error.mock.calls.map((c) => String(c[0])).filter((m) => m.startsWith('[HUD] frame skipped:'));

  it('is skipped, logged once per kind of error, and the next frame is still applied', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount(<StateHarness />);

    await ws.deliverRaw('null'); // parses, but `raw.type` throws
    await ws.deliverRaw('null');
    await ws.deliverRaw('{not json'); // a second kind of failure
    await ws.deliverRaw('{not json');
    expect(skippedLogs(error)).toHaveLength(2);

    await ws.deliver(live('Xeno_77', 6.5, 'live'));
    expect(lastState.players.map((p) => p.name)).toEqual([OWNER.name, 'Xeno_77']);
    expect(lastState.phase).toBe('live');
  });

  it('with ?names=synthetic a frame whose mask throws is dropped whole: the real nick reaches neither the state nor the page', async () => {
    window.history.pushState({}, '', '/hud?names=synthetic');
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount(<StateHarness />);

    // the mask throws on the `null` item; the second player carries a real nick
    const poisoned = live('RealNick', 6.5, 'live') as unknown as { players: unknown[] };
    poisoned.players = [null, poisoned.players[1]];
    await ws.deliver(poisoned as unknown as ServerMsg);
    expect(lastState.players).toHaveLength(0);
    expect(JSON.stringify(lastState)).not.toContain('RealNick');
    expect(el.textContent).not.toContain('RealNick');

    await ws.deliver(live('Xeno_77', 6.5, 'live'));
    expect(lastState.players).toHaveLength(2);
    expect(lastState.players.map((p) => p.name)).not.toContain('Xeno_77');
  });

  it('errors of one class with different messages are different kinds; a frame that is not JSON never quotes the frame', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount(<StateHarness />);

    const parse = vi.spyOn(JSON, 'parse').mockImplementation(() => {
      throw new TypeError(`boom ${++parseCalls}`);
    });
    let parseCalls = 0;
    await ws.deliverRaw('a');
    await ws.deliverRaw('b');
    parse.mockRestore();
    expect(skippedLogs(error)).toEqual(['[HUD] frame skipped: TypeError: boom 1', '[HUD] frame skipped: TypeError: boom 2']);

    await ws.deliverRaw('{"name":"RealNick", oops');
    await ws.deliverRaw('{"name":"OtherNick", oops');
    const jsonLogs = skippedLogs(error).slice(2);
    expect(jsonLogs).toEqual(['[HUD] frame skipped: SyntaxError: frame is not valid JSON']);
  });

  it('a long message is cut to 200 characters and only 20 kinds are ever logged', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount(<StateHarness />);

    let n = 0;
    const parse = vi.spyOn(JSON, 'parse').mockImplementation(() => {
      throw new Error(`${++n} ${'x'.repeat(500)}`);
    });
    for (let i = 0; i < 25; i++) await ws.deliverRaw('a');
    parse.mockRestore();
    const logs = skippedLogs(error);
    expect(logs).toHaveLength(20);
    expect(logs.every((m) => m.length <= '[HUD] frame skipped: '.length + 200)).toBe(true);
  });
});

describe('Object.hasOwn is missing (an OBS with an old embedded browser)', () => {
  const original = Object.hasOwn;
  afterEach(() => {
    Object.defineProperty(Object, 'hasOwn', { value: original, configurable: true, writable: true });
  });

  it.each([
    ['/hud', <Hud />],
    ['/overlay', <Overlay />],
  ] as const)('%s draws a live tick, an ordinary goal and an inherited-nick goal', async (_route, node) => {
    // jsdom itself calls Object.hasOwn, so the function cannot simply be deleted: it behaves as absent for any caller
    // that is shipped code (a frame in web/src or shared that is not a test file) and works for everyone else.
    Object.defineProperty(Object, 'hasOwn', {
      configurable: true,
      writable: true,
      value: (o: object, k: PropertyKey) => {
        const caller = (new Error().stack ?? '').split('\n')[2] ?? ''; // [0] Error, [1] this function, [2] who called it
        if (/(web\/src|\/shared)\/\S*\.tsx?/.test(caller) && !/\.test\.tsx?/.test(caller)) {
          throw new TypeError('Object.hasOwn is not a function');
        }
        return original(o, k);
      },
    });
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount(node);
    await scoreAs(ws, 'Zeca');
    await scoreAs(ws, 'constructor', 2000);

    const shown = el.querySelector('.gc-nick') ?? el.querySelector('.ov-goal-name');
    expect(shown?.textContent).toBe('constructor');
  });
});
