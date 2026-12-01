import { describe, expect, it } from 'vitest';
import {
  ALL_WIDGETS,
  ANCHORS,
  goalEligible,
  goalFlavorLabels,
  groupByAnchor,
  parseLayout,
  parseWidgetList,
  PRESETS,
  ratingsEligible,
  resolveLayout,
  resolveWidgets,
  sessionEligible,
  sortByRating,
  widgetOn,
} from './overlayWidgets';
import type { FeedItem, HudPlayer, LastGoal, SessionSummary } from './state';
import { EMPTY_SESSION } from './state';

function player(over: Partial<HudPlayer> = {}): HudPlayer {
  return {
    primaryId: 'steam|1|0',
    name: 'Fulano',
    team: 0,
    rating: null,
    score: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    demos: 0,
    touches: 0,
    carTouches: 0,
    boost: null,
    bBoosting: false,
    bDemolished: false,
    attacker: null,
    boostSpent: 0,
    eventCounts: {},
    ...over,
  };
}

describe('overlayWidgets: toggle parsing and precedence', () => {
  it('parseWidgetList: null = no override, "" = everything off, filters unknown ids', () => {
    expect(parseWidgetList(null)).toBeNull();
    expect(parseWidgetList('')).toEqual([]);
    expect(parseWidgetList('ratings,session')).toEqual(['ratings', 'session']);
    expect(parseWidgetList('ratings, lixo ,goal')).toEqual(['ratings', 'goal']);
  });

  it('resolveWidgets: querystring > setting > default (everything on)', () => {
    expect(resolveWidgets(null, null)).toEqual(ALL_WIDGETS);
    expect(resolveWidgets(null, 'ratings,brand')).toEqual(['ratings', 'brand']);
    expect(resolveWidgets('goal', 'ratings,brand')).toEqual(['goal']); // query wins
    expect(resolveWidgets('', 'ratings,brand')).toEqual([]); // explicit override for nothing, even with a setting
  });

  it('widgetOn checks simple membership', () => {
    expect(widgetOn(['ratings', 'goal'], 'ratings')).toBe(true);
    expect(widgetOn(['ratings', 'goal'], 'session')).toBe(false);
  });
});

describe('overlayWidgets: eligibility by phase/data', () => {
  it('ratingsEligible: only live/paused/goal_replay, and only with some non-null rating', () => {
    expect(ratingsEligible('live', [player({ rating: 5 })])).toBe(true);
    expect(ratingsEligible('paused', [player({ rating: 5 })])).toBe(true);
    expect(ratingsEligible('goal_replay', [player({ rating: 5 })])).toBe(true);
    expect(ratingsEligible('live', [player({ rating: null })])).toBe(false);
    expect(ratingsEligible('idle', [player({ rating: 5 })])).toBe(false);
    expect(ratingsEligible('intro', [player({ rating: 5 })])).toBe(false);
    expect(ratingsEligible('live', [])).toBe(false);
  });

  it('goalEligible: only goal_replay with a goal present', () => {
    const goal: LastGoal = {
      playerName: 'Fulano',
      team: 0,
      speedKmh: 100,
      shotFrom: null,
      impact: null,
      wallClock: 1,
    };
    expect(goalEligible('goal_replay', goal)).toBe(true);
    expect(goalEligible('goal_replay', null)).toBe(false);
    expect(goalEligible('live', goal)).toBe(false);
  });

  it('sessionEligible: needs a started session (since != null)', () => {
    expect(sessionEligible(EMPTY_SESSION)).toBe(false);
    const s: SessionSummary = { ...EMPTY_SESSION, since: '2026-07-31T00:00:00.000Z' };
    expect(sessionEligible(s)).toBe(true);
  });
});

describe('overlayWidgets: formatting/sorting', () => {
  it('sortByRating: highest first, no rating goes to the end', () => {
    const players = [
      player({ name: 'Baixo', rating: 3 }),
      player({ name: 'SemNota', rating: null }),
      player({ name: 'Alto', rating: 9 }),
      player({ name: 'Meio', rating: 6 }),
    ];
    expect(sortByRating(players).map((p) => p.name)).toEqual(['Alto', 'Meio', 'Baixo', 'SemNota']);
  });

  it('goalFlavorLabels: no goal → [], with a flavor in the window → i18n key', () => {
    expect(goalFlavorLabels(undefined, [])).toEqual([]);
    const goal: FeedItem = { eventType: 'Goal', playerName: 'Fulano', team: 0, gameTime: 10, wallClock: 1000 };
    const aerial: FeedItem = { eventType: 'AerialGoal', playerName: 'Fulano', team: 0, gameTime: 10, wallClock: 1200 };
    expect(goalFlavorLabels(goal, [goal, aerial])).toEqual(['evAerialGoal']);
  });
});

describe('overlayWidgets: position (9-anchor grid + presets + safe zone)', () => {
  it('ANCHORS has exactly the 9 cells of the 3×3 grid', () => {
    expect(ANCHORS).toHaveLength(9);
    expect(new Set(ANCHORS).size).toBe(9);
    expect(ANCHORS).toContain('middle-center');
  });

  it('parseLayout: null/"" = no override; a token with no "=" is a preset; "widget=anchor" is an override', () => {
    expect(parseLayout(null)).toBeNull();
    expect(parseLayout('')).toBeNull();
    expect(parseLayout('facecam-left')).toEqual({ preset: 'facecam-left', overrides: {} });
    expect(parseLayout('vertical,ratings=top-right')).toEqual({
      preset: 'vertical',
      overrides: { ratings: 'top-right' },
    });
  });

  it('parseLayout: unknown preset/widget/anchor silently disappear', () => {
    expect(parseLayout('receita-da-vovo')).toEqual({ preset: 'default', overrides: {} });
    expect(parseLayout('lixo=top-left,ratings=lugar-nenhum,session=bottom-right')).toEqual({
      preset: 'default',
      overrides: { session: 'bottom-right' },
    });
  });

  it('parseLayout: with no preset token it falls to "default", only the override lands', () => {
    expect(parseLayout('ratings=top-right')).toEqual({ preset: 'default', overrides: { ratings: 'top-right' } });
  });

  it('resolveLayout: querystring > setting > default; override overrides the preset', () => {
    expect(resolveLayout(null, null)).toEqual(PRESETS.default);
    expect(resolveLayout(null, 'facecam-right')).toEqual(PRESETS['facecam-right']);
    expect(resolveLayout('vertical', 'facecam-right')).toEqual(PRESETS.vertical); // query wins
    expect(resolveLayout('ratings=middle-center', null)).toEqual({
      ...PRESETS.default,
      ratings: 'middle-center',
    });
  });

  it('presets: no widget shares an anchor except in vertical (default/facecam stay 1-per-cell)', () => {
    for (const id of ['default', 'facecam-left', 'facecam-right'] as const) {
      const anchors = Object.values(PRESETS[id]);
      expect(new Set(anchors).size).toBe(anchors.length);
    }
    // vertical is the only one that deliberately pushes everything into the center column (safe zone).
    expect(new Set(Object.values(PRESETS.vertical)).size).toBeLessThan(ALL_WIDGETS.length);
    expect(Object.values(PRESETS.vertical).every((a) => a.endsWith('-center'))).toBe(true);
  });

  it('facecam-left frees up bottom-left; facecam-right frees up bottom-right', () => {
    expect(Object.values(PRESETS['facecam-left'])).not.toContain('bottom-left');
    expect(Object.values(PRESETS['facecam-right'])).not.toContain('bottom-right');
  });

  it('groupByAnchor: groups only the active widgets, in ALL_WIDGETS order, by anchor', () => {
    const layout = PRESETS.vertical; // ratings+brand on top-center; session+goal on bottom-center
    const grouped = groupByAnchor(layout, { ratings: true, session: true, goal: false, brand: true });
    expect(grouped['top-center']).toEqual(['ratings', 'brand']);
    expect(grouped['bottom-center']).toEqual(['session']);
    expect(grouped['top-left']).toBeUndefined();
  });

  it('groupByAnchor: no active widget → no cell populated', () => {
    expect(groupByAnchor(PRESETS.default, {})).toEqual({});
  });
});
