// @vitest-environment jsdom
// web/src/hud/hasOwnMissing.test.tsx
// The screens must draw with `Object.hasOwn` ABSENT (an OBS with an old embedded browser). The test next door
// (Hud.inheritedNick.test.tsx, "Object.hasOwn is missing") installs its stand-in after the modules are loaded, so an alias taken
// when a module loads (`const ho = Object.hasOwn;`) kept the real function and the test stayed green; and the stack filter
// there reads `web/src` with a forward slash, which on a Windows path would match nothing and make the test pass empty.
// Here the stand-in is installed BEFORE the modules load (vi.resetModules + dynamic import), so an alias captures the
// stand-in too, and every path is read with its separators normalised. jsdom itself calls Object.hasOwn, so the function
// cannot just be deleted: it behaves as absent for a caller in shipped code (web/src or shared, not a test) and works for the rest.
import { afterEach, describe, expect, it, vi } from 'vitest';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const original = Object.hasOwn;

/** true when the stack line names a shipped source file (web/src or shared, not a test), whatever the path separator */
export function isShippedFrame(line: string): boolean {
  const p = line.replace(/\\/g, '/');
  return /\/(web\/src|shared)\/[^\s)]*\.tsx?/.test(p) && !/\.test\.tsx?/.test(p);
}

function installStandIn(): void {
  Object.defineProperty(Object, 'hasOwn', {
    configurable: true,
    writable: true,
    value: (o: object, k: PropertyKey) => {
      const caller = (new Error().stack ?? '').split('\n')[2] ?? ''; // [0] Error, [1] this function, [2] who called it
      if (isShippedFrame(caller)) throw new TypeError('Object.hasOwn is not a function');
      return original(o, k);
    },
  });
}

afterEach(() => {
  Object.defineProperty(Object, 'hasOwn', { value: original, configurable: true, writable: true });
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

describe('the stand-in tells shipped code from the rest', () => {
  it.each([
    ['a POSIX path', '    at ho (/home/dev/statfeed/web/src/hud/state.ts:360:12)'],
    ['a Windows path', '    at ho (C:\\repo\\statfeed\\web\\src\\hud\\state.ts:360:12)'],
    ['shared/ on a Windows path', '    at f (C:\\repo\\statfeed\\shared\\mask-names.ts:10:1)'],
  ])('%s is shipped code', (_n, line) => {
    expect(isShippedFrame(line)).toBe(true);
  });
  it.each([
    ['a test file', '    at x (/home/dev/statfeed/web/src/hud/state.test.ts:1:1)'],
    ['a test file on a Windows path', '    at x (C:\\repo\\statfeed\\web\\src\\hud\\Hud.test.tsx:1:1)'],
    ['a dependency', '    at x (/home/dev/statfeed/node_modules/jsdom/lib/x.js:1:1)'],
  ])('%s is not', (_n, line) => {
    expect(isShippedFrame(line)).toBe(false);
  });

  it('the stand-in really throws for a caller whose file is in web/src, with either separator (not an empty test)', () => {
    installStandIn();
    for (const url of ['/repo/web/src/hud/probe.ts', 'C:\\repo\\web\\src\\hud\\probe.ts']) {
      const probe = new Function('o', 'k', `return Object.hasOwn(o, k);\n//# sourceURL=${url}`) as (o: object, k: string) => boolean;
      expect(() => probe({}, 'a'), url).toThrow('Object.hasOwn is not a function');
    }
    expect(Object.hasOwn({}, 'a')).toBe(false); // a caller that is this test file still works
  });
});

describe('Object.hasOwn is missing for shipped code, installed before any module loads', () => {
  it.each([
    ['/hud', 'Hud'],
    ['/overlay', 'Overlay'],
    ['/hud?names=synthetic', 'Hud'],
  ] as const)('%s draws a live tick, an ordinary goal and an inherited-nick goal', async (route, which) => {
    installStandIn();
    vi.resetModules();
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const React = await import('react');
    const Screen = which === 'Hud' ? (await import('./Hud')).default : (await import('./Overlay')).default;

    const [pathname, search = ''] = route.split('?');
    window.history.pushState({}, '', `${pathname}${search ? `?${search}` : ''}`);
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/me') return Promise.resolve({ ok: true, json: () => Promise.resolve({ primaryId: 'steam:owner', name: 'Vantage' }) });
        return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
      }),
    );
    const box: { ws?: { onmessage?: (ev: { data: string }) => void; close: () => void } } = {};
    vi.stubGlobal(
      'WebSocket',
      vi.fn(function (this: { close: () => void }) {
        this.close = vi.fn();
        box.ws = this as unknown as { onmessage?: (ev: { data: string }) => void; close: () => void };
      }),
    );
    const deliver = (msg: unknown) => act(async () => box.ws?.onmessage?.({ data: JSON.stringify(msg) }));
    const player = (p: { primaryId: string; name: string; team: number; rating: number }) => ({
      score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0,
      carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
      ...p,
    });
    const live = (nick: string, rating: number, phase: 'live' | 'goal_replay') => ({
      type: 'live', phase, score: [1, 0], clock: 25, overtime: false,
      players: [player({ primaryId: 'steam:owner', name: 'Vantage', team: 1, rating: 6 }), player({ primaryId: `epic:${nick}`, name: nick, team: 0, rating })],
    });
    const scoreAs = async (nick: string, wallClock: number) => {
      const goal = { playerName: nick, team: 0, speedKmh: 80, shotFrom: null, impact: null, wallClock };
      await deliver(live(nick, 6.5, 'live'));
      await deliver({ type: 'goal', goal, history: [goal] });
      await deliver(live(nick, 6.5, 'goal_replay'));
      await deliver(live(nick, 6.9, 'goal_replay'));
    };

    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => root.render(React.createElement(Screen)));
    await scoreAs('Zeca', 1000);
    await scoreAs('constructor', 2000);

    const shown = el.querySelector('.gc-nick') ?? el.querySelector('.ov-goal-name');
    expect(shown?.textContent).toBeTruthy();
    expect(el.innerHTML.length).toBeGreaterThan(0);
    if (!route.includes('names=synthetic')) expect(shown?.textContent).toBe('constructor');
    await act(async () => root.unmount());
    el.remove();
  }, 20_000); // each case imports the whole HUD tree again after vi.resetModules(): ~0.7 s on a fast PC, several times that on a loaded or slow one (a CI runner)
});
