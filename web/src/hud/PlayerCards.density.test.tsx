// @vitest-environment jsdom
// web/src/hud/PlayerCards.density.test.tsx
// The card picks one of three sizes (full, compact, strip) from the height ONE card really gets. This file proves the rule
// (a pure function, at its boundaries), that the constants the rule shares with hud.css are the same numbers, that the CSS
// budgets hold (derived from the stylesheet, not copied by hand), and the wiring: the first frame, the player count, a column
// that shrinks and comes back, and that the attribute is written only when it changes. jsdom has no layout, so offsetHeight
// and ResizeObserver are stubbed; what the browser really lays out (heights, clipping, the first painted frame) is not
// covered here and has to be measured in a real browser.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARD_LAYOUT, PlayerCards, cardHeight, density, estimatedColumnHeight, roomRamp } from './PlayerCards';
import { buildVitrineState } from './vitrine/vitrine';
import type { HudPlayer } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HUD_DIR = dirname(fileURLToPath(import.meta.url));
const HUD_CSS = readFileSync(join(HUD_DIR, 'hud.css'), 'utf8');
const HUD_RULES = HUD_CSS.replace(/\/\*[\s\S]*?\*\//g, ''); // the stylesheet without comments
const BROADCAST_CSS = readFileSync(join(HUD_DIR, 'skins/broadcast/skin.css'), 'utf8');
// every stylesheet that can restyle a card: hud.css and each skin's own css (comments removed)
const ALL_CSS: Array<[string, string]> = [
  ['hud.css', HUD_RULES],
  ...readdirSync(join(HUD_DIR, 'skins'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).flatMap((dir) =>
    readdirSync(join(HUD_DIR, 'skins', dir))
      .filter((f) => f.endsWith('.css'))
      .map((f): [string, string] => [`skins/${dir}/${f}`, readFileSync(join(HUD_DIR, 'skins', dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')]),
  ),
];

describe('density(): the pure rule', () => {
  const EPS = 0.01;
  it('the ramp is the screen-height ramp of the card: 0 at 720p, 13.5 at 900p, 27 at 1080p, capped at 35', () => {
    expect(roomRamp(600)).toBe(0);
    expect(roomRamp(720)).toBe(0);
    expect(roomRamp(900)).toBeCloseTo(13.5, 10);
    expect(roomRamp(1080)).toBeCloseTo(27, 10);
    expect(roomRamp(1440)).toBe(35);
    expect(roomRamp(2160)).toBe(35);
  });
  for (const vh of [720, 900, 1080, 1440]) {
    const R = roomRamp(vh);
    it(`${vh}p: full from 79 + R, compact from 60 + 0.8 R, strip below (both edges, just under and exactly on)`, () => {
      expect(density(79 + R, vh)).toBe('full');
      expect(density(79 + R + EPS, vh)).toBe('full');
      expect(density(79 + R - EPS, vh)).toBe('compact');
      expect(density(60 + 0.8 * R, vh)).toBe('compact');
      expect(density(60 + 0.8 * R + EPS, vh)).toBe('compact');
      expect(density(60 + 0.8 * R - EPS, vh)).toBe('strip');
      expect(density(0, vh)).toBe('strip');
      expect(density(1000, vh)).toBe('full');
    });
  }
  it('never goes back as the card grows: strip, then compact, then full', () => {
    for (const vh of [720, 800, 900, 1080, 1440, 2160]) {
      const order = { strip: 0, compact: 1, full: 2 } as const;
      let prev = 0;
      for (let h = 0; h <= 250; h += 0.5) {
        const now = order[density(h, vh)];
        expect(now).toBeGreaterThanOrEqual(prev);
        prev = now;
      }
    }
  });
  it('lands where the default state puts each roster (column = 100vh - 351px, one card = column minus gaps over the count)', () => {
    const at = (vh: number, players: number) => density(cardHeight(vh - 351, players), vh);
    // 2v2 is the reference card: full from 720p up
    for (const vh of [720, 800, 900, 1080, 1440]) expect(at(vh, 4)).toBe('full');
    // 3v3 (six cards) and 4v4 (eight)
    expect([at(720, 6), at(900, 6), at(1080, 6)]).toEqual(['strip', 'compact', 'full']);
    expect([at(720, 8), at(900, 8), at(1080, 8), at(1200, 8), at(1440, 8)]).toEqual(['strip', 'strip', 'compact', 'compact', 'full']);
  });
  it('an odd count and a column that shrank still pick by height, not by count', () => {
    expect(density(cardHeight(720 - 351, 3), 720)).toBe('full');
    expect(density(cardHeight(257, 4), 720)).toBe('strip'); // 2v2 with the loss-streak banner and the kickoff widget
    expect(density(cardHeight(300, 4), 720)).toBe('compact');
  });
  it('the estimate is the one hud.css falls back to', () => {
    expect(estimatedColumnHeight(720)).toBe(369);
    expect(estimatedColumnHeight(1080)).toBe(729);
  });
});

describe('the constants live in one place and match hud.css', () => {
  it('the screen-height ramp, the column gap and the first-frame estimate are the ones --pc-room, .pcards and --pc-h use', () => {
    expect(CARD_LAYOUT.rampStart).toBe(720);
    expect(HUD_CSS).toContain(`clamp(0px, calc((100vh - ${CARD_LAYOUT.rampStart}px) * ${CARD_LAYOUT.rampSlope}), ${CARD_LAYOUT.rampMax}px)`);
    expect(HUD_CSS).toMatch(new RegExp(`\\.pcards \\{[^}]*gap: ${CARD_LAYOUT.columnGap}px;`));
    expect(HUD_CSS).toContain(`- ${CARD_LAYOUT.columnGap}px * (var(--pc-n) - 1)`);
    expect(HUD_CSS).toContain(`--pcards-h, calc(100vh - ${CARD_LAYOUT.estimateRest}px)`);
  });
  it('the thresholds are the ones the CSS budgets below were written for', () => {
    expect([CARD_LAYOUT.fullBase, CARD_LAYOUT.compactBase, CARD_LAYOUT.compactSlope]).toEqual([79, 60, 0.8]);
  });
  it('the full card needs what its content needs: fullBase is the 77px --pc-room already subtracts (the content with a boost row) plus 2px', () => {
    const content = num(/--pc-room: max\(0px, calc\(var\(--pc-h\) - ([\d.]+)px - clamp\(/, HUD_CSS);
    expect(content).toBe(77);
    expect(CARD_LAYOUT.fullBase).toBe(content + 2);
  });
  it('the density attribute never takes the value full: the full card is the stylesheet without the attribute', () => {
    expect(HUD_CSS).not.toMatch(/data-density=['"]full['"]/);
    // every rule about the new sizes is scoped to compact or strip
    const rules = HUD_RULES.match(/[^{}]*data-density[^{}]*\{/g) ?? [];
    expect(rules.length).toBeGreaterThan(20);
    for (const r of rules) expect(r).toMatch(/data-density=['"](compact|strip)['"]/);
  });
});

// the stylesheet's own numbers, so a change to the CSS that breaks a budget fails here
function block(selectorStart: string): string {
  const i = HUD_CSS.indexOf(selectorStart);
  expect(i, `${selectorStart} not found in hud.css`).toBeGreaterThanOrEqual(0);
  return HUD_CSS.slice(i, HUD_CSS.indexOf('}', i));
}
const num = (re: RegExp, text: string): number => {
  const m = re.exec(text);
  expect(m, `${re} not found`).not.toBeNull();
  return Number(m![1]);
};

describe('the CSS budgets of the two new sizes, derived from hud.css', () => {
  // the value row's line box hangs 0.138 x the score size past the row on each side (measured, line-height 1)
  const SCORE_HANG = 0.138;
  it('compact: the name row (1.25 x name, the platform icon is the tallest thing in it) plus the value row (1 + 2 x 0.138 of the score) fit the space after the caption', () => {
    const rule = block(".pcards[data-density='compact'] .pcard {");
    const nameDiv = num(/--pc-name: clamp\(13px, calc\(var\(--pc-fit\) \/ ([\d.]+)\)/, rule);
    const scoreK = num(/--pc-score: clamp\(22px, calc\(var\(--pc-fit\) \* ([\d.]+)\)/, rule);
    const iconK = num(/\.pcards\[data-density='compact'\] \.platform-icon,[^{]*\{[^}]*calc\(var\(--pc-name\) \* ([\d.]+)\)/, BROADCAST_CSS);
    const used = iconK / nameDiv + (1 + 2 * SCORE_HANG) * scoreK;
    expect(used).toBeLessThan(1);
    // the room being divided is the card minus its border and the 1px minimum row gap, minus one caption line
    expect(rule).toContain('--pc-fit: calc(var(--pc-h) - 3px - var(--pc-cap))');
  });
  it('strip: the rating chip (value + border + padding) fits the row the card leaves, and the border the row subtracts is the card border', () => {
    const rule = block(".pcards[data-density='strip'] .pcard {");
    const slack = num(/--pc-rating: clamp\(12px, calc\(var\(--pc-fit\) - ([\d.]+)px\)/, rule);
    const chip = HUD_CSS.slice(HUD_CSS.indexOf('.pcard-rating {'), HUD_CSS.indexOf('}', HUD_CSS.indexOf('.pcard-rating {')));
    const stripChip = block(".pcards[data-density='strip'] .pcard-rating {");
    const border = num(/border: ([\d.]+)px solid/, chip);
    const padY = num(/padding: ([\d.]+)px/, stripChip);
    expect(slack).toBeGreaterThanOrEqual(2 * (border + padY));
    const cardBorder = num(/border: ([\d.]+)px solid var\(--border\)/, block('.pcard {'));
    expect(rule).toContain(`--pc-fit: calc(var(--pc-h) - ${2 * cardBorder}px - 2 * var(--pc-pad))`);
  });
  it('strip: the words leave the screen but not the accessibility tree (a visually-hidden caption keeps the number named)', () => {
    const rule = block(".pcards[data-density='strip'] .sc-label,");
    expect(rule).toMatch(/\.boost-label/);
    expect(HUD_CSS).toMatch(/\.pcards\[data-density='strip'\] \.sc-label,[\s\S]*?\{[^}]*position: absolute[^}]*clip-path: inset\(50%\)/);
    expect(HUD_CSS).not.toMatch(/\.pcards\[data-density='strip'\] \.sc-label[^{]*\{[^}]*display: none/);
  });
  it('option A is ONE rule: the three low-weight stats leave the strip, and nothing else in the sheet refers to it', () => {
    const lo = HUD_CSS.match(/\.pcards\[data-density='strip'\] \.stat-col\[data-weight='lo'\] \{[^}]*\}/g) ?? [];
    expect(lo).toHaveLength(1);
    expect(lo[0]).toContain('display: none');
  });
  it('the platform icon of the broadcast skin follows the name size in both new sizes', () => {
    for (const d of ['compact', 'strip']) {
      expect(HUD_CSS + BROADCAST_CSS).toContain(`[data-theme='broadcast'] .pcards[data-density='${d}'] .platform-icon`);
    }
  });
  it('every rule of the card-density block is scoped to a size: one that loses its [data-density] would change the full card', () => {
    const start = HUD_RULES.indexOf('.pcards[data-density=');
    const end = HUD_RULES.indexOf('.topscorers {');
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const rules = [...HUD_RULES.slice(start, end).matchAll(/([^{}]+)\{[^{}]*\}/g)];
    expect(rules.length).toBeGreaterThan(30);
    for (const [, selectors] of rules) {
      for (const sel of selectors.split(',')) expect(sel.trim(), `unscoped rule in the density block: ${sel.trim()}`).toMatch(/\[data-density=['"](compact|strip)['"]\]/);
    }
  });
  it('the strip keeps a line height of at least 1.25 on the nick and its line, and the compact size 1.15: in EVERY rule of hud.css and of every skin that sets one', () => {
    // tighter and the box shaves the accent of an upper-case letter; an override later in the sheet, or in a skin, counts too
    // A value the test cannot read as a plain number (`1.1 !important`, a unit, var(), calc(), and the `font` shorthand, which
    // resets the line height) is NOT skipped: it fails, naming the rule.
    const found = (size: 'strip' | 'compact', part: 'name' | 'id') => {
      const out: Array<{ where: string; selector: string; value: number }> = [];
      for (const [where, css] of ALL_CSS) {
        for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
          for (const sel of selectors.split(',').map((s) => s.trim())) {
            if (!(sel.includes(`[data-density='${size}']`) && new RegExp(`\\.pcard-${part}(?![\\w-])`).test(sel))) continue;
            for (const decl of body.split(';').map((d) => d.trim()).filter(Boolean)) {
              const colon = decl.indexOf(':');
              const prop = decl.slice(0, colon).trim().toLowerCase();
              const value = decl.slice(colon + 1).trim();
              if (prop === 'line-height') {
                expect(value, `${where}: ${sel} sets line-height "${value}", which this test cannot read as a plain number: make it one (or teach the test)`).toMatch(/^\d*\.?\d+$/);
                out.push({ where, selector: sel, value: Number(value) });
              } else if (prop === 'font') {
                expect.fail(`${where}: ${sel} uses the font shorthand ("${decl}"), which resets the line height: set the properties apart`);
              }
            }
          }
        }
      }
      return out;
    };
    for (const [size, min] of [['strip', 1.25], ['compact', 1.15]] as const) {
      for (const part of ['name', 'id'] as const) {
        const rules = found(size, part);
        if (size === 'strip' || part === 'name') expect(rules.length, `no ${size} .pcard-${part} line-height rule found`).toBeGreaterThan(0);
        for (const r of rules) expect(r.value, `${r.where}: ${r.selector} sets line-height ${r.value}, below ${min}`).toBeGreaterThanOrEqual(min);
      }
    }
  });
  it('a step between sizes is dry: no transition or animation on a density rule', () => {
    const rules = HUD_RULES.match(/[^{}]*data-density[^{}]*\{[^}]*\}/g) ?? [];
    for (const r of rules) expect(r).not.toMatch(/transition|animation/);
  });
});

// ── wiring ──
const BASE = buildVitrineState('live', Date.UTC(2026, 8, 1, 22, 0, 0));
const roster = (n: number): HudPlayer[] =>
  Array.from({ length: n }, (_, i) => ({ ...BASE.players[i % BASE.players.length], primaryId: `Epic|p${i}`, name: `P${i}`, team: i % 2, bDemolished: i === 1, attacker: i === 1 ? 'Halcyon' : null }));

let root: Root;
let el: HTMLDivElement;
let height = 369;
let roCallbacks: Array<() => void> = [];

function setViewport(h: number) {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
}
beforeEach(() => {
  height = 369;
  roCallbacks = [];
  setViewport(720);
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => height });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        roCallbacks.push(cb);
      }
      observe() {}
      disconnect() {}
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as unknown as { offsetHeight?: number }).offsetHeight;
});
const render = (n: number) =>
  act(() => root.render(<PlayerCards players={roster(n)} teams={BASE.teams} mePrimaryId="Epic|p0" meName="P0" recurring={new Set()} />));
const column = () => el.querySelector<HTMLElement>('.pcards')!;
const shrinkTo = (h: number) => {
  height = h;
  act(() => roCallbacks.forEach((cb) => cb()));
};

describe('the density attribute on .pcards', () => {
  it('the full card has NO attribute (a 2v2 at 720p, measured)', () => {
    render(4);
    expect(column().hasAttribute('data-density')).toBe(false);
  });
  it('six players at 720p measure to a strip, at 900p to a compact card', () => {
    render(6);
    expect(column().getAttribute('data-density')).toBe('strip');
    setViewport(900);
    height = 549;
    render(6);
    act(() => roCallbacks.forEach((cb) => cb()));
    expect(column().getAttribute('data-density')).toBe('compact');
  });
  it('the first frame, before any measure (no layout), sizes the cards from the 100vh - 351px estimate and leaves --pcards-h unset', () => {
    height = 0;
    render(6);
    expect(column().getAttribute('data-density')).toBe('strip'); // (369 - 40) / 6 = 54.8
    expect(column().style.getPropertyValue('--pcards-h')).toBe('');
  });
  it('the estimate is only a reserve: once there is a measure it wins, even where the two disagree (a column shorter than the default screen has)', () => {
    setViewport(1080);
    height = 0;
    render(6);
    expect(column().hasAttribute('data-density')).toBe(false); // estimate: (729 - 40) / 6 = 114.8, a full card
    height = 637; // the profile question on screen: 92px less than the estimate assumes
    act(() => roCallbacks.forEach((cb) => cb()));
    expect(column().getAttribute('data-density')).toBe('compact'); // measured: (637 - 40) / 6 = 99.5 < 79 + 27
  });
  it('the resize listener leaves with the component: after unmount a screen-height change touches nothing', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    render(6);
    const col = column();
    const added = add.mock.calls.filter((c) => c[0] === 'resize').map((c) => c[1]);
    expect(added).toHaveLength(1);
    act(() => root.unmount());
    root = createRoot(el); // afterEach unmounts it
    expect(remove.mock.calls.filter((c) => c[0] === 'resize').map((c) => c[1])).toEqual(added);
    const before = col.getAttribute('data-density');
    setViewport(1080);
    height = 729;
    window.dispatchEvent(new Event('resize'));
    expect(col.getAttribute('data-density')).toBe(before); // a leaked listener would have re-evaluated this detached column
    vi.restoreAllMocks();
  });
  it('a reload in the middle of a match (the first render already has six players) is right from the first layout phase', () => {
    let seen: string | null = 'unset';
    function Parent() {
      useLayoutEffect(() => {
        seen = el.querySelector<HTMLElement>('.pcards')!.getAttribute('data-density');
      }, []);
      return <PlayerCards players={roster(6)} teams={BASE.teams} mePrimaryId="Epic|p0" meName="P0" recurring={new Set()} />;
    }
    act(() => root.render(<Parent />));
    expect(seen).toBe('strip');
  });
  it('follows the player count: 4 -> 6 -> 8 -> 4, with the column height unchanged', () => {
    setViewport(1080);
    height = 729;
    render(4);
    expect(column().hasAttribute('data-density')).toBe(false);
    render(6);
    expect(column().hasAttribute('data-density')).toBe(false); // (729 - 40) / 6 = 114.8 >= 79 + 27
    render(8);
    expect(column().getAttribute('data-density')).toBe('compact'); // (729 - 56) / 8 = 84.1
    setViewport(720);
    height = 369;
    render(8);
    act(() => roCallbacks.forEach((cb) => cb()));
    expect(column().getAttribute('data-density')).toBe('strip');
    render(4);
    expect(column().hasAttribute('data-density')).toBe(false);
  });
  it('a count change at the same column height is picked up without a resize event', () => {
    render(4);
    expect(column().hasAttribute('data-density')).toBe(false);
    render(6);
    expect(column().getAttribute('data-density')).toBe('strip');
  });
  it('a column that shrinks and comes back (loss-streak banner, then the kickoff widget): full -> compact -> strip -> full', () => {
    render(4);
    expect(column().hasAttribute('data-density')).toBe(false);
    shrinkTo(300);
    expect(column().getAttribute('data-density')).toBe('compact');
    shrinkTo(257);
    expect(column().getAttribute('data-density')).toBe('strip');
    shrinkTo(369);
    expect(column().hasAttribute('data-density')).toBe(false);
  });
  it('a screen-height change alone re-evaluates the rule', () => {
    render(6);
    expect(column().getAttribute('data-density')).toBe('strip');
    setViewport(1080);
    height = 729;
    act(() => window.dispatchEvent(new Event('resize')));
    expect(column().hasAttribute('data-density')).toBe(false);
  });
  it('writes the attribute only when the size changes (a resize inside the same size, or a repeat, writes nothing)', () => {
    render(4);
    const col = column();
    const sets: string[] = [];
    const removes: string[] = [];
    const set = col.setAttribute.bind(col);
    const rem = col.removeAttribute.bind(col);
    col.setAttribute = (n: string, v: string) => (n === 'data-density' && sets.push(v), set(n, v));
    col.removeAttribute = (n: string) => (n === 'data-density' && removes.push(n), rem(n));
    act(() => roCallbacks.forEach((cb) => cb())); // same height
    shrinkTo(360); // another height, still full
    render(4); // a re-render
    expect(sets).toEqual([]);
    expect(removes).toEqual([]);
    shrinkTo(300); // compact
    shrinkTo(290); // still compact
    shrinkTo(285);
    expect(sets).toEqual(['compact']);
    shrinkTo(369); // back to full: removed once
    shrinkTo(370);
    expect(removes).toEqual(['data-density']);
  });
  it('without ResizeObserver (old CEF) it still picks a size at mount', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    render(6);
    expect(column().getAttribute('data-density')).toBe('strip');
  });
});

describe('what is on the screen with six and with eight players', () => {
  for (const n of [6, 8]) {
    it(`${n} players: one card each, every number with its caption in the DOM, the demolished badge's text in its own element`, () => {
      render(n);
      const cards = el.querySelectorAll('.pcard');
      expect(cards).toHaveLength(n);
      for (const c of cards) {
        expect(c.querySelectorAll('.stat-col')).toHaveLength(6);
        expect(c.querySelectorAll('.sc-label')).toHaveLength(6);
        expect(c.querySelector('.pcard-points-label')?.textContent).toBeTruthy();
        expect(c.querySelector('.pcard-score')).not.toBeNull();
        expect(c.querySelector('.pcard-rating-label')?.textContent).toBeTruthy();
        expect(c.querySelector('.pcard-name')).not.toBeNull();
      }
      const badge = el.querySelector('.demo-badge')!;
      expect(badge.querySelector('.demo-text')?.textContent).toContain('Halcyon');
      expect(badge.querySelector('svg, .icon, [class*="icon"]') ?? badge.firstElementChild).not.toBeNull();
    });
  }
  it('the low-weight stats carry data-weight="lo" so one rule can drop them from the strip', () => {
    render(6);
    const lo = [...el.querySelectorAll('.pcard:first-child .stat-col[data-weight="lo"]')].map((e) => e.getAttribute('data-stat'));
    expect(lo).toEqual(['shots', 'touches', 'demos']);
  });
});
