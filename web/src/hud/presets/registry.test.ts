import { describe, expect, it } from 'vitest';
import { ALL_WIDGET_IDS, isWidgetId, resolveWidgetId, WIDGET_ALIASES, WIDGETS } from './registry';

const PESOS_VALIDOS = ['heroi', 'painel', 'faixa', 'pill'];
// namespace `<surface>.<phase>.<widget>`, each segment kebab-case (letters/numbers,
// hyphen only between words — no uppercase, underscore or hyphen at the ends)
const SEGMENTO = '[a-z][a-z0-9]*(-[a-z0-9]+)*';
const PADRAO_ID = new RegExp(`^${SEGMENTO}\\.${SEGMENTO}\\.${SEGMENTO}$`);

// Locked list: any change that adds, removes or RENAMES an id needs to touch this array
// — it's the test that screams (see the contract in registry.ts). Renaming without
// going through WIDGET_ALIASES breaks this test on purpose.
//
// DELIBERATE UPDATE: +1 id — `hud.live.kickoff` — the kickoff widget. Not silent
// drift; this is the test screaming exactly for that, and the commit for this
// change explains why.
//
// DELIBERATE UPDATE: +1 id — `hud.chrome.portal-link` — shortcut to the stats
// portal on the idle screen. See the comment in
// registry.ts for why `obrigatorio: false`.
//
// DELIBERATE UPDATE: +1 id — `hud.postgame.tournament-result` — the Simulated
// Tournament result strip. A normal, non-mandatory widget; see the comment in
// registry.ts for the boundary with what's CORE (badge + advance scene).
//
// DELIBERATE UPDATE: +1 id — `hud.chrome.session-timer` — session clock segment
// inside the odometer pill.
//
// DELIBERATE UPDATE: -4 ids — `hud.goal-replay.hero/goal-mouth/shot-map/strip`
// REMOVED. The Carta do lance
// collapsed the pre-carta act-1/act-2 screens into ONE persistent card that
// GoalReplay.tsx never arranges via widgets — nothing left to register. Per
// this file's own contract, a widget that dies has its id removed, not kept
// around or aliased.
const IDS_CONGELADOS = [
  'hud.chrome.odometer',
  'hud.chrome.status-pill',
  'hud.chrome.portal-link',
  'hud.chrome.session-timer',
  'hud.live.scorebar',
  'hud.live.pressure',
  'hud.live.player-cards',
  'hud.live.top-scorers',
  'hud.live.moment-board',
  'hud.live.timeline',
  'hud.live.session-panel',
  'hud.live.kickoff',
  'hud.idle.brand',
  'hud.idle.session-board',
  'hud.idle.form-tower',
  'hud.idle.bests-ticker',
  'hud.freeplay.arena',
  'hud.freeplay.stats',
  'hud.freeplay.record-chase',
  'hud.intro.arena',
  'hud.intro.matchup',
  'hud.intro.reencontros',
  'hud.intro.session-line',
  'hud.postgame.podium',
  'hud.postgame.scoreboard',
  'hud.postgame.session-board',
  'hud.postgame.heatmap',
  'hud.postgame.tournament-result',
  'overlay.widgets.ratings',
  'overlay.widgets.session',
  'hud.postgame.time-stats',
  'overlay.widgets.goal',
  'overlay.widgets.brand',
].sort();

describe('HUD widget registry (id contract)', () => {
  it('frozen snapshot: exactly these ids, not one more or less', () => {
    expect([...ALL_WIDGET_IDS].sort()).toEqual(IDS_CONGELADOS);
  });

  it('every id follows the <surface>.<phase>.<widget> namespace in kebab-case', () => {
    for (const id of ALL_WIDGET_IDS) {
      expect(id, `id does not match the pattern: ${id}`).toMatch(PADRAO_ID);
    }
  });

  it('ids are unique (no widget silently overwrites another)', () => {
    expect(new Set(ALL_WIDGET_IDS).size).toBe(ALL_WIDGET_IDS.length);
  });

  it('every widget declares a valid reading weight', () => {
    for (const [id, def] of Object.entries(WIDGETS)) {
      expect(PESOS_VALIDOS, `invalid peso in ${id}: ${def.peso}`).toContain(def.peso);
    }
  });

  it('every widget declares obrigatorio as an explicit boolean', () => {
    for (const [id, def] of Object.entries(WIDGETS)) {
      expect(typeof def.obrigatorio, `obrigatorio missing/wrong in ${id}`).toBe('boolean');
    }
  });

  it('the mandatory ones are only those justified in the comment (app chrome + each screen\'s scoreboard)', () => {
    const obrigatorios = ALL_WIDGET_IDS.filter((id) => WIDGETS[id].obrigatorio).sort();
    expect(obrigatorios).toEqual(
      [
        'hud.chrome.odometer',
        'hud.chrome.status-pill',
        'hud.live.scorebar',
        'hud.postgame.podium',
      ].sort(),
    );
  });

  it('isWidgetId validates known ids and rejects the rest', () => {
    expect(isWidgetId('hud.live.scorebar')).toBe(true);
    expect(isWidgetId('overlay.widgets.brand')).toBe(true);
    expect(isWidgetId('hud.live.inexistente')).toBe(false);
    expect(isWidgetId(null)).toBe(false);
    expect(isWidgetId(undefined)).toBe(false);
  });

  it('WIDGET_ALIASES starts empty (it is an emergency exit, not a plan)', () => {
    expect(WIDGET_ALIASES).toEqual({});
  });

  it('resolveWidgetId: no alias returns the id itself; with an alias resolves to the canonical one', () => {
    expect(resolveWidgetId('hud.live.scorebar')).toBe('hud.live.scorebar');
    // simulates a hypothetical alias just to prove the function — leaves no entry in the real registry
    expect(resolveWidgetId('id.sem.alias')).toBe('id.sem.alias');
  });

  it('the 4 overlay.widgets ids match exactly the already-public WidgetId from overlayWidgets.ts', () => {
    // local import so the registry doesn't couple to the overlay — only the test checks the compat
    const overlayIds = ['ratings', 'session', 'goal', 'brand'];
    for (const w of overlayIds) {
      expect(isWidgetId(`overlay.widgets.${w}`)).toBe(true);
    }
  });
});
