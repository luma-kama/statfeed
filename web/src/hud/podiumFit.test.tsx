// @vitest-environment jsdom
// web/src/hud/podiumFit.test.tsx
// The two fit hooks, run for real in jsdom with SIMULATED geometry (jsdom has no layout, so
// offsetHeight / clientWidth / scrollWidth / innerHeight / the chip's rect are stubbed). The tests check
// behavior (the real hooks, and the real <Hud> podium), not "wiring" regexes over Podium.tsx's source.
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import type { ArrangementDoc } from './presets/arrangement';
import { escalaOf, fitColumnScale, podiumMargin, PODIUM_MIN_SCALE, PODIUM_SAFE_FRACTION, useFitLine, usePodiumFit } from './podiumFit';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const geo = { contentH: 500, clientW: 600, scrollW: 600, chipBottom: 42, base: 100 };
const seen: string[] = []; // title inline font-size seen by every column measurement (order proof)
const columnSeen: Array<{ title: string; nick: string }> = []; // the same, only for the REAL podium column (.postgame-main)
const proto = HTMLElement.prototype;
const orig = {
  oh: Object.getOwnPropertyDescriptor(proto, 'offsetHeight'),
  cw: Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth'),
  sw: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth'),
  gcs: window.getComputedStyle,
  ih: Object.getOwnPropertyDescriptor(window, 'innerHeight'),
};
beforeEach(() => {
  Object.assign(geo, { contentH: 500, clientW: 600, scrollW: 600, chipBottom: 42 });
  seen.length = 0;
  columnSeen.length = 0;
  Object.defineProperty(proto, 'offsetHeight', {
    configurable: true,
    get() {
      seen.push(document.querySelector<HTMLElement>('.podium-result, [data-t]')?.style.fontSize ?? '');
      if ((this as HTMLElement).classList.contains('postgame-main')) {
        columnSeen.push({ title: document.querySelector<HTMLElement>('.podium-result')?.style.fontSize ?? '', nick: document.querySelector<HTMLElement>('.pod-hero-nick')?.style.fontSize ?? '' });
      }
      return geo.contentH;
    },
  });
  Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get: () => geo.clientW });
  Object.defineProperty(Element.prototype, 'scrollWidth', {
    configurable: true,
    get() {
      const px = parseFloat((this as HTMLElement).style?.fontSize || '') || geo.base;
      return geo.scrollW * (px / geo.base); // text width scales with the font size
    },
  });
  window.getComputedStyle = ((el: Element, pseudo?: string | null) =>
    new Proxy(orig.gcs.call(window, el, pseudo), {
      get(t, p) {
        if (p === 'fontSize') return (el as HTMLElement).style.fontSize || `${geo.base}px`;
        if (p === 'paddingRight') return '10px';
        const v = Reflect.get(t, p) as unknown;
        return typeof v === 'function' ? (v as () => unknown).bind(t) : v;
      },
    })) as never;
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 720 });
  const chip = document.createElement('div');
  chip.className = 'odometer';
  chip.getBoundingClientRect = () => ({ bottom: geo.chipBottom, top: 14, left: 38, right: 318, width: 280, height: 28, x: 38, y: 14, toJSON() {} }) as DOMRect;
  document.body.appendChild(chip);
});
afterEach(() => {
  if (orig.oh) Object.defineProperty(proto, 'offsetHeight', orig.oh);
  else delete (proto as unknown as Record<string, unknown>).offsetHeight;
  if (orig.cw) Object.defineProperty(Element.prototype, 'clientWidth', orig.cw);
  if (orig.sw) Object.defineProperty(Element.prototype, 'scrollWidth', orig.sw);
  window.getComputedStyle = orig.gcs;
  if (orig.ih) Object.defineProperty(window, 'innerHeight', orig.ih);
  document.querySelector('.odometer')?.remove();
  vi.unstubAllGlobals();
});

function Probe({ k, text }: { k: number; text: string }) {
  const col = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLDivElement>(null);
  useFitLine(title, text);
  const fit = usePodiumFit(col, k);
  return (
    <div ref={col} data-fit={String(fit)}>
      <div ref={title} data-t="1">
        {text}
      </div>
    </div>
  );
}
let root: Root;
let el: HTMLDivElement;
async function mount(ui: React.ReactElement) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(ui));
}
afterEach(() => {
  if (root) act(() => root.unmount());
  el?.remove();
  root = undefined as unknown as Root;
});
const titleEl = () => el.querySelector<HTMLElement>('[data-t]')!;
const fitOf = () => Number(el.querySelector<HTMLElement>('[data-fit]')!.dataset.fit);

describe('useFitLine', () => {
  it('a word that FITS keeps the CSS size: no inline font-size at all (regression: it shrank every title ~8%)', async () => {
    geo.scrollW = 600; // == clientWidth: nothing overflows
    await mount(<Probe k={1} text="VITÓRIA" />);
    expect(titleEl().style.fontSize).toBe('');
  });
  it('a word that is a little too long shrinks just enough (never below what fits)', async () => {
    geo.scrollW = 900;
    await mount(<Probe k={1} text="ПОРАЖЕНИЕ" />);
    const px = parseFloat(titleEl().style.fontSize);
    expect(px).toBeLessThan(100);
    expect(px).toBeGreaterThan(50);
    expect((900 + 10) * (px / 100)).toBeLessThanOrEqual(600 + 1); // what it asks at the new size fits the plate
  });
  it('a very long word stops at the house floor (50%) — the CSS ellipsis/clip takes over below it', async () => {
    geo.scrollW = 5000;
    await mount(<Probe k={1} text="X" />);
    expect(parseFloat(titleEl().style.fontSize)).toBe(50);
  });
});

describe('useFitLine floor parameter', () => {
  it('a lower floor lets a very long line shrink further (the MVP nick uses 40%)', async () => {
    geo.scrollW = 5000;
    function P2() {
      const r = useRef<HTMLDivElement>(null);
      useFitLine(r, 'k', 0.4);
      return <div ref={r} data-t="1" />;
    }
    await mount(<P2 />);
    expect(parseFloat(titleEl().style.fontSize)).toBe(40);
  });
});

describe('usePodiumFit', () => {
  it('a column that fits keeps the requested scale (normal and "grande")', async () => {
    geo.contentH = 500;
    await mount(<Probe k={1} text="A" />);
    expect(fitOf()).toBe(1);
    act(() => root.unmount());
    await mount(<Probe k={1.15} text="A" />);
    expect(fitOf()).toBe(1.15);
  });
  it('a TALL column (3v3/4v4 table) shrinks even at "normal", and stays inside the band below the chip', async () => {
    geo.contentH = 700;
    await mount(<Probe k={1} text="A" />);
    const f = fitOf();
    expect(f).toBeLessThan(1);
    expect(700 * f).toBeLessThanOrEqual(720 - 2 * (42 + 720 * 0.006) + 0.01);
  });
  it('"grande" on a tall column is capped below 1.15; "compacto" is never GROWN by the cap', async () => {
    geo.contentH = 620;
    await mount(<Probe k={1.15} text="A" />);
    expect(fitOf()).toBeLessThan(1.15);
    act(() => root.unmount());
    await mount(<Probe k={0.85} text="A" />);
    expect(fitOf()).toBeLessThanOrEqual(0.85);
  });
  it('perceives a chip that moves: a lower chip leaves less room', async () => {
    geo.contentH = 650;
    await mount(<Probe k={1} text="A" />);
    const withChip42 = fitOf();
    act(() => root.unmount());
    geo.chipBottom = 100;
    await mount(<Probe k={1} text="A" />);
    expect(fitOf()).toBeLessThan(withChip42);
  });
  it('ORDER: the title is already shrunk when the column is first measured (no frame with a scale from the unshrunk title)', async () => {
    geo.scrollW = 900;
    await mount(<Probe k={1} text="ПОРАЖЕНИЕ" />);
    expect(seen[0], 'first column measurement must see the shrunk title').not.toBe('');
  });
});

describe('usePodiumFit: the exact cap', () => {
  it('"grande" on a 620 px column under a chip ending at 42 px is capped to exactly the free height over the column', async () => {
    geo.contentH = 620;
    await mount(<Probe k={1.15} text="A" />);
    expect(fitOf()).toBeCloseTo((720 - 2 * podiumMargin(720, 42)) / 620, 10);
  });
});

describe('escalaOf: the scale a preset wrote into the slot transform', () => {
  it('reads each preset step', () => {
    expect(escalaOf('scale(1.15)')).toBe(1.15);
    expect(escalaOf('scale(0.85)')).toBe(0.85);
    expect(escalaOf('scale(1)')).toBe(1);
    expect(escalaOf('scale(.5)')).toBe(0.5);
  });
  it('is 1 when there is nothing to read: no transform, empty, or no scale in it', () => {
    expect(escalaOf(undefined)).toBe(1);
    expect(escalaOf(null)).toBe(1);
    expect(escalaOf('')).toBe(1);
    expect(escalaOf('translate(10px, 4px)')).toBe(1);
    expect(escalaOf('scale(abc)')).toBe(1);
  });
  it('finds the scale among other transform functions', () => {
    expect(escalaOf('translateY(4px) scale(1.15) rotate(2deg)')).toBe(1.15);
  });
});

describe('pure helpers', () => {
  it('floor: never below PODIUM_MIN_SCALE (or the requested scale if that is lower)', () => {
    expect(fitColumnScale(1, 5000, 720, 46)).toBe(PODIUM_MIN_SCALE);
    expect(fitColumnScale(0.5, 5000, 720, 46)).toBe(0.5);
  });
  it('margin follows the chip when there is one, the fallback fraction when there is not', () => {
    expect(podiumMargin(720, 42)).toBeCloseTo(42 + 720 * 0.006);
    expect(podiumMargin(720, null)).toBeCloseTo(720 * PODIUM_SAFE_FRACTION);
  });
});

// The same behaviors through the REAL podium (<Hud>, vitrine postgame): proves the hooks are wired AND their
// output is applied (a regex over Podium.tsx's text would pass even with the result ignored).
describe('Podium wiring (real <Hud>)', () => {
  async function hud(arr?: ArrangementDoc) {
    window.history.pushState({}, '', '/hud?vitrine=postgame');
    vi.stubGlobal('fetch', vi.fn((u: string) => Promise.resolve(u === '/api/settings/ui.lang' ? { ok: true, json: () => Promise.resolve({ value: 'pt-BR' }) } : { ok: false, json: () => Promise.resolve(null) })));
    await mount(<Hud arrangementOverride={arr} />);
    await act(async () => {});
  }
  const col = () => document.querySelector<HTMLElement>('.postgame-main')!;
  afterEach(() => window.history.pushState({}, '', '/'));
  it('a tall column at the default scale gets a scale < 1 applied inline; a long title word gets an inline font-size', async () => {
    geo.contentH = 900;
    geo.scrollW = 900;
    await hud();
    expect(col().style.transform).toMatch(/^scale\(0\.\d+\)$/);
    expect(document.querySelector<HTMLElement>('.podium-result')!.style.fontSize).toMatch(/px$/);
    expect(document.querySelector<HTMLElement>('.pod-hero-nick')!.style.fontSize, 'a too-long MVP nick shrinks too').toMatch(/px$/);
  });
  it('ORDER, in the real podium: the title and the MVP nick are already shrunk when the column is first measured', async () => {
    geo.contentH = 900;
    geo.scrollW = 900;
    await hud();
    expect(columnSeen.length, 'the real column was never measured').toBeGreaterThan(0);
    expect(columnSeen[0].title, 'the first column measurement must see the shrunk title').toMatch(/px$/);
    expect(columnSeen[0].nick, 'the first column measurement must see the shrunk MVP nick').toMatch(/px$/);
  });
  it('fits everywhere: no inline scale, no inline title size', async () => {
    geo.contentH = 500;
    geo.scrollW = 600;
    await hud();
    expect(col().style.transform).toBe('');
    expect(document.querySelector<HTMLElement>('.podium-result')!.style.fontSize).toBe('');
    expect(document.querySelector<HTMLElement>('.pod-hero-nick')!.style.fontSize).toBe('');
  });
  it('preset "grande" on a column that fits keeps scale(1.15); on a tall one it is capped below it', async () => {
    const doc: ArrangementDoc = { v: 1, name: 't', skin: null, fases: {}, escala: { postgame: { 'hud.postgame.podium': 'grande' } } };
    geo.contentH = 500;
    geo.scrollW = 600;
    await hud(doc);
    expect(col().style.transform).toBe('scale(1.15)');
    act(() => root.unmount());
    geo.contentH = 640;
    await hud(doc);
    const k = Number(/scale\(([\d.]+)\)/.exec(col().style.transform)![1]);
    expect(k).toBeLessThan(1.15);
  });
});

// The fallback margin (used when the chip can't be measured) is derived from what POSITIONS the chip, not from
// literals: hud.css `.odometer { top: <N>vh }` + its measured height (~3.9vh at 720p: 14 -> 42 px of 720).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
describe('fallback margin follows the chip definition in hud.css', () => {
  it('PODIUM_SAFE_FRACTION clears `.odometer` top + its height, so moving the chip in CSS fails here', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'hud.css'), 'utf8');
    const rule = /\.odometer\s*\{([^}]*)\}/.exec(css)![1];
    const topVh = Number(/top:\s*([\d.]+)vh/.exec(rule)![1]);
    const CHIP_HEIGHT_VH = 28 / 7.2; // measured at 1280x720 (y 14..42); scales with vh
    expect(PODIUM_SAFE_FRACTION * 100).toBeGreaterThanOrEqual(topVh + CHIP_HEIGHT_VH);
  });
});
