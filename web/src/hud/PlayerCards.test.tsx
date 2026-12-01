// @vitest-environment jsdom
// web/src/hud/PlayerCards.test.tsx
// The cards size their breathing room from the REAL height of the column (`--pcards-h`, measured) and from the
// player count (`--pc-n`). jsdom has no layout, so offsetHeight and ResizeObserver are stubbed: what is under test is the
// wiring (count -> --pc-n, measured height -> --pcards-h, re-measured when the column resizes), not the pixels. The
// pixels are checked outside this suite, by a browser measurement script.
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerCards } from './PlayerCards';
import { buildVitrineState } from './vitrine/vitrine';
import type { HudPlayer } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BASE = buildVitrineState('live', Date.UTC(2026, 8, 1, 22, 0, 0));
const roster = (n: number): HudPlayer[] =>
  Array.from({ length: n }, (_, i) => ({ ...BASE.players[i % BASE.players.length], primaryId: `Epic|p${i}`, name: `P${i}`, team: i % 2 }));

let root: Root;
let el: HTMLDivElement;
let height = 369;
let roCallbacks: Array<() => void> = [];
let observed = 0;
let observedEl: Element | null = null;
let setCalls = 0;
let disconnected = 0;

beforeEach(() => {
  height = 369;
  roCallbacks = [];
  observed = 0;
  observedEl = null;
  setCalls = 0;
  disconnected = 0;
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => height });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        roCallbacks.push(cb);
      }
      observe(target: Element) {
        observed++;
        observedEl = target;
      }
      disconnect() {
        disconnected++;
      }
      unobserve() {}
    },
  );
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as unknown as { offsetHeight?: number }).offsetHeight;
});

const render = (n: number) =>
  act(() => root.render(<PlayerCards players={roster(n)} teams={BASE.teams} mePrimaryId="Epic|p0" meName="P0" recurring={new Set()} />));
const column = () => el.querySelector<HTMLElement>('.pcards')!;

describe('PlayerCards sizing inputs', () => {
  it('six players set --pc-n to 6 on .pcards, and one cell per player renders', () => {
    render(6);
    expect(column().style.getPropertyValue('--pc-n')).toBe('6');
    expect(el.querySelectorAll('.pcard')).toHaveLength(6);
  });
  it('an empty list still sets --pc-n to 1 (never a division by zero in the CSS)', () => {
    render(0);
    expect(column().style.getPropertyValue('--pc-n')).toBe('1');
  });
  it('writes the measured column height to --pcards-h before the first paint', () => {
    render(4);
    expect(column().style.getPropertyValue('--pcards-h')).toBe('369px');
  });
  it('re-measures when the column resizes (a banner or the kickoff widget shortens it) and keeps --pc-n', () => {
    render(4);
    height = 257;
    act(() => roCallbacks.forEach((cb) => cb()));
    expect(column().style.getPropertyValue('--pcards-h')).toBe('257px');
    render(6); // a re-render does not wipe the measured value
    expect(column().style.getPropertyValue('--pcards-h')).toBe('257px');
    expect(column().style.getPropertyValue('--pc-n')).toBe('6');
  });
  it('does not write a height while the column has none (hidden / not laid out): the CSS estimate stays in charge', () => {
    height = 0;
    render(4);
    expect(column().style.getPropertyValue('--pcards-h')).toBe('');
  });
  it('observes THE column (.pcards itself) and disconnects on unmount', () => {
    render(4);
    expect(observed).toBe(1);
    expect(observedEl).toBe(column());
    act(() => root.unmount());
    expect(disconnected).toBe(1);
    root = createRoot(el); // afterEach unmounts it
  });
  it('writes --pcards-h only when the height changed (a width-only resize must not rewrite it: RO loop warning)', () => {
    render(4);
    const proto = column().style;
    const real = proto.setProperty.bind(proto);
    proto.setProperty = (name: string, value: string | null) => {
      if (name === '--pcards-h') setCalls++;
      return real(name, value);
    };
    act(() => roCallbacks.forEach((cb) => cb())); // same height, e.g. the column got narrower
    act(() => roCallbacks.forEach((cb) => cb()));
    expect(setCalls).toBe(0);
    height = 300;
    act(() => roCallbacks.forEach((cb) => cb()));
    act(() => roCallbacks.forEach((cb) => cb()));
    expect(setCalls).toBe(1);
    expect(column().style.getPropertyValue('--pcards-h')).toBe('300px');
  });
  it('the measurement lands in the LAYOUT phase: a parent layout effect already sees --pcards-h (a passive effect would be one painted frame late)', () => {
    let seen: string | null = null;
    function Parent() {
      useLayoutEffect(() => {
        // a parent's layout effect runs after its children's layout effects and before ANY passive effect
        seen = el.querySelector<HTMLElement>('.pcards')!.style.getPropertyValue('--pcards-h');
      }, []);
      return <PlayerCards players={roster(4)} teams={BASE.teams} mePrimaryId="Epic|p0" meName="P0" recurring={new Set()} />;
    }
    act(() => root.render(<Parent />));
    expect(seen).toBe('369px');
  });
  it('without ResizeObserver (old CEF) it still measures once and does not throw', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    render(4);
    expect(column().style.getPropertyValue('--pcards-h')).toBe('369px');
  });
});
