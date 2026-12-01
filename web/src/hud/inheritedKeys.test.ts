// web/src/hud/inheritedKeys.test.ts
// A nick, an event name, an arena asset or a skin id that is spelled like a member of Object.prototype
// (`constructor`, `toString`, `valueOf`, `hasOwnProperty`, `__proto__`) must behave like any other text.
// The readers that take such text — the per-nick goal ratings, event names, arena assets, icon names, record ids, skin
// ids and widget ids — read only OWN keys (`ownValue`/`hasOwnKey`); these tests pin them one by one. Maps keyed by a
// closed list of the code's own keys are left as plain indexing. The render-level proof is in
// Hud.inheritedNick.test.tsx.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { goalDelta, ratingAfterGoal, ratingAtTick, ratingBeforeGoal, ratingSteps } from './goalChip';
import { initialHudState, reduce, type FeedItem, type HudPlayer } from './state';
import { metaFor } from './events';
import { hasIcon, Icon } from './icons';
import { parseArena } from './format';
import { clusterTimeline } from './timeline';
import { isSkin } from './skins/registry';
import { catalogExternalSkins, type ExternalSkin } from './skins/external';
import { isWidgetId, resolveWidgetId } from './presets/registry';
import { hasOwnKey, ownValue } from './maskNames';
import { recordColor, recordIcon, recordLabel } from '../records';
import { resolvedCell, widgetOn } from './widgetSlots';
import { OFFICIAL_DOC } from './presets/arrangement';

const INHERITED = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'] as const;

const player = (name: string, rating: number | null): HudPlayer => ({
  primaryId: `steam:${name}`, name, team: 0, rating, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0,
  touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
});

describe.each(INHERITED)('nick %s on the goal chip', (nick) => {
  it('with nothing frozen for the nick, "before" is null and "after" falls back to the live rating (never a function)', () => {
    expect(ratingBeforeGoal({}, nick)).toBeNull();
    expect(ratingAfterGoal({}, [{ name: nick, rating: 6.3 }], nick)).toBe(6.3);
    expect(ratingAfterGoal({}, [{ name: 'Other', rating: 6.3 }], nick)).toBeNull();
  });

  it('the reducer freezes before/after under the nick itself, and the chip counts 6.5 -> 6.9 like for any other player', () => {
    let s = reduce(initialHudState, {
      type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false, players: [player(nick, 6.5), player('Other', 5.0)],
    });
    s = reduce(s, { type: 'goal', goal: { playerName: nick, team: 0, speedKmh: 80, shotFrom: null, impact: null, wallClock: 1 } });
    s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 299, overtime: false, players: [player(nick, 6.5), player('Other', 5.0)] });
    expect(ownValue(s.goalRatingsBefore, nick)).toBe(6.5);
    expect(ownValue(s.goalRatingsAfter, nick)).toBeUndefined(); // no tick has moved the rating yet
    s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 298, overtime: false, players: [player(nick, 6.9), player('Other', 5.0)] });
    // a later tick (the rating decaying on its own) must not move what was frozen
    s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 297, overtime: false, players: [player(nick, 6.8), player('Other', 5.0)] });

    const before = ratingBeforeGoal(s.goalRatingsBefore, nick);
    const after = ratingAfterGoal(s.goalRatingsAfter, s.players, nick);
    expect(before).toBe(6.5);
    expect(after).toBe(6.9);
    expect(ratingSteps(before, after as number)).toEqual([6.6, 6.7, 6.8, 6.9]);
    expect(ratingAtTick(before, after as number, 0)).toBe(6.5);
    expect(goalDelta(before, after as number)).toBe(0.4);
    // the other player is untouched by the nick's entry
    expect(ratingBeforeGoal(s.goalRatingsBefore, 'Other')).toBe(5.0);
  });
});

describe('freezing "after" one player at a time', () => {
  it('a player frozen earlier keeps the frozen value when another player freezes later', () => {
    const tick = (a: number, b: number) => ({
      type: 'live' as const, phase: 'goal_replay' as const, score: [1, 0] as [number, number], clock: 290, overtime: false,
      players: [player('constructor', a), player('Other', b)],
    });
    let s = reduce(initialHudState, { ...tick(6.5, 5.0), phase: 'live' });
    s = reduce(s, { type: 'goal', goal: { playerName: 'constructor', team: 0, speedKmh: 80, shotFrom: null, impact: null, wallClock: 1 } });
    s = reduce(s, tick(6.9, 5.0)); // constructor freezes at 6.9
    s = reduce(s, tick(6.8, 5.4)); // Other freezes at 5.4; constructor's decayed 6.8 must not replace 6.9
    expect(ownValue(s.goalRatingsAfter, 'constructor')).toBe(6.9);
    expect(ownValue(s.goalRatingsAfter, 'Other')).toBe(5.4);
  });
});

describe('the maps the reducer builds keep every nick as an own key', () => {
  it('all five coexist in "before" and in "after"', () => {
    const live = (rating: number) => ({
      type: 'live' as const, phase: 'live' as const, score: [0, 0] as [number, number], clock: 300, overtime: false,
      players: INHERITED.map((n, i) => player(n, rating + i / 10)),
    });
    let s = reduce(initialHudState, live(6));
    s = reduce(s, { type: 'goal', goal: { playerName: 'constructor', team: 0, speedKmh: 80, shotFrom: null, impact: null, wallClock: 1 } });
    s = reduce(s, live(7));
    for (const [i, n] of INHERITED.entries()) {
      expect(ownValue(s.goalRatingsBefore, n)).toBeCloseTo(6 + i / 10);
      expect(ownValue(s.goalRatingsAfter, n)).toBeCloseTo(7 + i / 10);
    }
  });
});

describe('event names', () => {
  it.each(INHERITED)('metaFor(%s) is the generic fallback, never a member of Object.prototype', (name) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const meta = metaFor(name);
    expect(typeof meta.label).toBe('string');
    expect(meta.label).toBe(name.toUpperCase());
    expect(meta.icon).toBe('dot');
    warn.mockRestore();
  });

  it.each(INHERITED)('clusterTimeline ranks %s as an unknown event (50), so a Save in the same cluster still wins', (name) => {
    const ev = (eventType: string, wallClock: number): FeedItem => ({ eventType, playerName: 'A', team: 0, gameTime: 100 - wallClock, wallClock });
    const [mark] = clusterTimeline([ev(name, 0), ev('Save', 1)]);
    expect(mark.eventType).toBe('Save');
  });

  it.each(INHERITED)('hasIcon(%s) is false', (name) => {
    expect(hasIcon(name)).toBe(false);
  });
});

describe('icon names', () => {
  it.each(INHERITED)('<Icon name="%s"> draws the generic dot, never an inherited member', (name) => {
    expect(renderToStaticMarkup(createElement(Icon, { name }))).toBe('<span aria-hidden="true">\u{2022}</span>');
  });
});

describe('arena asset', () => {
  it('"constructor_P" is shown as an unknown arena by its own text, not as a function', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parseArena('constructor_P')).toEqual({ name: 'constructor', environment: null });
    warn.mockRestore();
  });
});

describe('skin ids and widget ids', () => {
  it.each(INHERITED)('%s is not a house skin, not a widget id, and a widget alias lookup returns the id itself', (id) => {
    expect(isSkin(id)).toBe(false);
    expect(isWidgetId(id)).toBe(false);
    expect(resolveWidgetId(id)).toBe(id);
  });

  it('the external catalog keeps a skin whose id is `__proto__` or `constructor` as an own key, and nothing else', () => {
    const skin = (id: string): ExternalSkin => ({ id, name: id, author: null, apiVersion: null, css: ['skin.css'], valid: true });
    const catalog = catalogExternalSkins([skin('__proto__'), skin('constructor'), skin('plain')]);
    expect(Object.keys(catalog).sort()).toEqual(['__proto__', 'constructor', 'plain']);
    expect(ownValue(catalog, '__proto__')?.id).toBe('__proto__');
    expect(hasOwnKey(catalogExternalSkins([]), 'toString')).toBe(false);
  });
});

describe('record ids and arrangement cells', () => {
  it.each(INHERITED)('record id %s gets the generic color, icon and the server label', (id) => {
    expect(recordColor(id)).toBe('var(--stat-shot)');
    expect(recordIcon(id)).toBe('star');
    expect(recordLabel((k) => `translated:${String(k)}`, id, 'Server label')).toBe('Server label');
  });

  it.each(INHERITED)('widgetOn/resolvedCell treat %s as absent / use the default cell', (id) => {
    expect(widgetOn(OFFICIAL_DOC, 'idle', id)).toBe(false);
    expect(resolvedCell(OFFICIAL_DOC, 'idle', id, 'b9c9')).toBe('b9c9');
  });
});
