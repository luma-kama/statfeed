// web/src/hud/Hud.test.ts
// Only the pure id-to-translation functions — Hud.tsx itself is the HUD
// screen shell (no render test, same pattern as the rest of the file: pure logic
// lives/is tested separately, format.ts/goals.ts/tables.ts etc.).
import { describe, expect, it } from 'vitest';
import { t } from '../i18n';
import { WINDOW_LABEL_KEY, windowLabel, slotStyle, widgetOn } from './Hud';
import { OFFICIAL_ARRANGEMENT, OFFICIAL_DOC } from './presets/arrangement';
import { toggleWidget, moveGroup } from './editor/draft';

const IDS = ['today', 'week', 'month', 'all'];

describe('WINDOW_LABEL_KEY / windowLabel (window → translation key mapping)', () => {
  it('covers the 4 hudSummary windows', () => {
    for (const id of IDS) expect(WINDOW_LABEL_KEY[id], id).toBeDefined();
  });

  it('translates in pt-BR and en by id, ignoring the server\'s raw label', () => {
    const w = { id: 'today', label: 'HOJE' };
    expect(windowLabel((k) => t('pt-BR', k), w)).toBe('Hoje');
    expect(windowLabel((k) => t('en', k), w)).toBe('Today');
    expect(windowLabel((k) => t('en', k), { id: 'week', label: '7 DIAS' })).toBe('7 days');
    expect(windowLabel((k) => t('en', k), { id: 'month', label: '30 DIAS' })).toBe('30 days');
    expect(windowLabel((k) => t('en', k), { id: 'all', label: 'SEMPRE' })).toBe('All time');
  });

  it('unknown id falls back to the server label (compat, does not break)', () => {
    expect(windowLabel((k) => t('en', k), { id: 'naoexiste', label: 'ALGO NOVO' })).toBe('ALGO NOVO');
  });
});

// Invariant: outside /hud/editor, HUD DOM/style identical
// to today's. widgetOn/slotStyle are the ONLY two points where the ACTIVE
// arrangement can make Idle/Postgame/Live render diverge from the usual
// hardcoded output — proving here that, under the OFFICIAL arrangement (what
// EVERY user has today, with no saved preset), both are no-ops, the proof
// covers the invariant without needing to mount the whole tree (Hud.tsx has
// no render test, see the file header).
describe('widgetOn/slotStyle on OFFICIAL_DOC — the base of the "today\'s DOM does not change" acceptance criterion', () => {
  it('every hud.idle.*/hud.postgame.* widget of the official arrangement is ON', () => {
    for (const fase of ['idle', 'postgame'] as const) {
      for (const id of Object.keys(OFFICIAL_ARRANGEMENT[fase])) {
        expect(widgetOn(OFFICIAL_DOC, fase, id), `${fase}.${id}`).toBe(true);
      }
    }
  });

  it('hud.live.kickoff is OFF by default — same result as the retired KICKOFF_ENABLED=false', () => {
    expect(widgetOn(OFFICIAL_DOC, 'live', 'hud.live.kickoff')).toBe(false);
  });

  it('slotStyle returns undefined for the 5 slots in the official arrangement — React does not even write the style attribute', () => {
    const slots: [string, string, string][] = [
      ['idle', 'hud.idle.brand', 'b2c1'],
      ['idle', 'hud.idle.form-tower', 'b2c2'],
      ['idle', 'hud.idle.bests-ticker', 'b3c1'],
      ['postgame', 'hud.postgame.podium', 'b2c1'],
      ['postgame', 'hud.postgame.heatmap', 'b2c2'],
    ];
    for (const [fase, anchor, defaultCell] of slots) {
      expect(slotStyle(OFFICIAL_DOC, fase, anchor, defaultCell), `${fase}.${anchor}`).toBeUndefined();
    }
  });
});

// Regression: proves the mechanism is NOT a disguised no-op — a real
// custom preset changes both signals Hud.tsx reads.
describe('widgetOn/slotStyle react to a custom arrangement (proof it is not a disguised no-op)', () => {
  it('turning off a non-mandatory widget flips widgetOn to false', () => {
    const off = toggleWidget(OFFICIAL_DOC, 'idle', 'hud.idle.bests-ticker', true);
    expect(widgetOn(off, 'idle', 'hud.idle.bests-ticker')).toBe(false);
  });

  it('moving a slot to another column changes slotStyle (explicit order)', () => {
    const moved = moveGroup(OFFICIAL_DOC, 'idle', ['hud.idle.form-tower'], 'b2c1');
    const style = slotStyle(moved, 'idle', 'hud.idle.form-tower', 'b2c2');
    expect(style).toEqual({ order: 1 });
  });
});
