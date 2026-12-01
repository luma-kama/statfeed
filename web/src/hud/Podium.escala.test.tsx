// @vitest-environment jsdom
// web/src/hud/Podium.escala.test.tsx
// The podium "Capa do jogo" goes up to the mock's scale — the MVP is the cover, ONE width for the whole
// column, ONE "Streak" label (the session's; the career chase says it is the career's).
// Two kinds of guard here:
//  1. the label: the career chase label differs from the session one in all 11 languages
//     and is what the rendered podium shows;
//  2. the scale: derived from the SOURCE (podium.css), so shrinking the cover back or
//     reintroducing per-block widths fails here instead of being judged by eye.
// Letter spacing (tracking tokens) is NOT touched by the scale change — guarded below too.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DICT, IDIOMAS } from '../i18n';
import Hud from './Hud';
import type { ArrangementDoc } from './presets/arrangement';
import { buildVitrineState } from './vitrine/vitrine';
import { VITRINE_ME, VITRINE_RESUMO, VITRINE_TOUCHES } from './vitrine/fixtures';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HUD_DIR = dirname(fileURLToPath(import.meta.url));
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const CSS = stripComments(readFileSync(join(HUD_DIR, 'podium.css'), 'utf8'));
const rules = (css: string) => css.match(/[^{}]+\{[^{}]*\}/g) ?? [];

/** Body of the rule whose selector list contains exactly `selector` (last one wins, like the cascade). */
function body(selector: string): string {
  let found = '';
  for (const r of rules(CSS)) {
    const i = r.indexOf('{');
    if (r.slice(0, i).split(',').map((s) => s.trim()).includes(selector)) found += r.slice(i + 1, r.lastIndexOf('}')) + ';';
  }
  return found;
}
/** Preferred (vh) term of a `font-size: clamp(min, Nvh, max)` declaration, last declaration wins. */
function vhOf(selector: string, prop = 'font-size'): number {
  const all = [...body(selector).matchAll(new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*clamp\\([^,]+,\\s*([\\d.]+)vh\\s*,`, 'g'))];
  expect(all.length, `${selector} must declare ${prop}: clamp(.., Nvh, ..)`).toBeGreaterThan(0);
  return Number(all[all.length - 1][1]);
}

describe('podium labels — the career chase label differs from the session label (11 languages)', () => {
  it('sequenciaCarreiraLabel exists in every language and is not the session "sequenciaLabel"', () => {
    for (const { code } of IDIOMAS) {
      const d = DICT[code];
      expect(d.sequenciaCarreiraLabel, `${code}: sequenciaCarreiraLabel`).toBeTruthy();
      expect(d.sequenciaCarreiraLabel, `${code}: must differ from the session label`).not.toBe(d.sequenciaLabel);
    }
  });
});

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  if (root) act(() => root.unmount());
  el?.remove();
  root = undefined as unknown as Root;
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});
async function montar(query: string, arrangementOverride?: ArrangementDoc) {
  window.history.pushState({}, '', `/hud?${query}`);
  vi.stubGlobal('fetch', vi.fn((url: string) =>
    Promise.resolve(url === '/api/settings/ui.lang' ? { ok: true, json: () => Promise.resolve({ value: 'pt-BR' }) } : { ok: false, json: () => Promise.resolve(null) })));
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud arrangementOverride={arrangementOverride} />));
  await act(async () => {});
}

describe('podium labels — the rendered podium has ONE "streak" label (session) and the career chase says so', () => {
  it('session strip keeps "streak"; the StreakGoal label is the career one', async () => {
    await montar('vitrine=postgame');
    const sess = document.querySelector('.pod-session-streak .cap')!.textContent;
    const chase = document.querySelector('.streak-goal .sg-label')!.textContent;
    expect(sess).toBe(DICT['pt-BR'].sequenciaLabel);
    expect(chase).toBe(DICT['pt-BR'].sequenciaCarreiraLabel);
    expect(chase).not.toBe(sess);
    void buildVitrineState; void VITRINE_ME; void VITRINE_RESUMO; void VITRINE_TOUCHES;
  });
});

describe('podium scale — scale guard, derived from podium.css (the MVP is the cover)', () => {
  it('MVP note is >= 3.5x the table note (mock: 134/38 ~ 3.5x; before: 1.28x)', () => {
    expect(vhOf('.pod-hero-note b') / vhOf('.pod-score-num')).toBeGreaterThanOrEqual(3.5);
  });
  it('MVP note and nick reach the mock scale at 1080p (mock: 134px / 73px), by the vh term', () => {
    expect((vhOf('.pod-hero-note b') * 1080) / 100).toBeGreaterThanOrEqual(120);
    expect((vhOf('.pod-hero-nick') * 1080) / 100).toBeGreaterThanOrEqual(65);
  });
  it('the title plate is bigger than the MVP note (cover hierarchy: title > MVP > table)', () => {
    expect(vhOf('.podium-result')).toBeGreaterThan(vhOf('.pod-hero-note b'));
    expect(vhOf('.pod-hero-note b')).toBeGreaterThan(vhOf('.pod-score-num') * 3);
  });
  it('the table is support: its rows are NOT painted by the tier across the whole row', () => {
    expect(body('.pgs-row')).not.toMatch(/background:[^;]*--tier-color/);
  });
  it('ONE width: the column owns it; title, hero, table and session strip stretch (no own width of their own)', () => {
    expect(body('.postgame-main')).toMatch(/(?:^|[;\s])width\s*:/);
    for (const sel of ['.podium-result', '.pod-hero', '.postgame-scores', '.pod-session']) {
      expect(body(sel), `${sel} must not size itself`).not.toMatch(/(?:^|[;\s])(?:width|max-width|min-width)\s*:\s*(?![ ]|100%|auto|none|0[;\s])/);
      expect(body(sel), `${sel} must not shrink-wrap`).not.toMatch(/fit-content|inline-block/);
    }
  });
  it('letter spacing untouched: the title/hero tracking tokens are exactly the ones from before the scale change', () => {
    expect(body('.podium-result')).toMatch(/letter-spacing:\s*var\(--tracking-script\)/);
    expect(body('.pod-hero-lbl .cap')).toMatch(/letter-spacing:\s*var\(--tracking-caps\)/);
    expect(body('.pod-hero-line')).toMatch(/letter-spacing:\s*var\(--tracking-script\)/);
  });
});

describe('podium scale — editor presets are obeyed (the single width lives on the same element the arrangement drives)', () => {
  it('scale + moved heatmap + scoreboard off: the column carries the inline scale, the title/hero/session stay INSIDE it, nothing breaks', async () => {
    const doc: ArrangementDoc = {
      v: 1, name: 'test', skin: null,
      fases: { postgame: { 'hud.postgame.heatmap': 'b2c1', 'hud.postgame.scoreboard': 'off' } },
      escala: { postgame: { 'hud.postgame.podium': 'grande' } },
    };
    await montar('vitrine=postgame', doc);
    const col = document.querySelector<HTMLElement>('.postgame-main')!;
    expect(col.style.transform).toBe('scale(1.15)');
    expect(col.dataset.cell).toBe('b2c1');
    expect(document.querySelector('.postgame-heat')!.getAttribute('data-cell')).toBe('b2c1');
    expect(col.querySelector('.podium-result')).not.toBeNull();
    expect(col.querySelector('.pod-hero')).not.toBeNull();
    expect(col.querySelector('.pod-session')).not.toBeNull();
    expect(document.querySelector('.postgame-scores'), 'scoreboard off: the table is gone, the column keeps its width rule').toBeNull();
  });
});

describe('podium labels — the "career" label lives ONLY on the podium (live and idle keep the short "streak" label)', () => {
  for (const scene of ['live', 'idle']) {
    it(`/hud?vitrine=${scene}: every .streak-goal label is the short sequenciaLabel, never the career one`, async () => {
      await montar(`vitrine=${scene}`);
      const labels = [...document.querySelectorAll('.streak-goal .sg-label')].map((e) => e.textContent);
      expect(labels.length, `${scene} must render at least one StreakGoal`).toBeGreaterThan(0);
      for (const l of labels) {
        expect(l).toBe(DICT['pt-BR'].sequenciaLabel);
        expect(l).not.toBe(DICT['pt-BR'].sequenciaCarreiraLabel);
      }
    });
  }
});
