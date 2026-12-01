// web/src/hud/editor/draft.test.ts
import { describe, expect, it } from 'vitest';
import { OFFICIAL_DOC, resolveArrangement, resolveEscala, resolveOpacidade } from '../presets/arrangement';
import type { ArrangementDoc } from '../presets/arrangement';
import { groupsByCell, moveGroup, setCalmoAoVivo, setEscala, setOpacidade, slotContaining, toggleWidget } from './draft';

function doc(over: Partial<ArrangementDoc> = {}): ArrangementDoc {
  return { v: 1, name: 'Rascunho', skin: null, fases: {}, ...over };
}

describe('toggleWidget', () => {
  it('turns off a widget with an official position → writes off', () => {
    const d = toggleWidget(OFFICIAL_DOC, 'idle', 'hud.idle.bests-ticker', true);
    expect(resolveArrangement(d, 'idle')).not.toHaveProperty('hud.idle.bests-ticker');
    expect(OFFICIAL_DOC.fases).toEqual({}); // original untouched
  });

  it('turns an off widget back on → removes the diff (back to official, minimal doc)', () => {
    const off = doc({ fases: { idle: { 'hud.idle.bests-ticker': 'off' } } });
    const on = toggleWidget(off, 'idle', 'hud.idle.bests-ticker', false);
    expect(on.fases.idle).toEqual({});
    expect(resolveArrangement(on, 'idle')).toHaveProperty('hud.idle.bests-ticker');
  });

  it('widget with no official position (kickoff/live): turning it on writes a cell, turning it off removes it', () => {
    const on = toggleWidget(OFFICIAL_DOC, 'live', 'hud.live.kickoff', false);
    expect(resolveArrangement(on, 'live')).toHaveProperty('hud.live.kickoff');
    const off = toggleWidget(on, 'live', 'hud.live.kickoff', true);
    expect(resolveArrangement(off, 'live')).not.toHaveProperty('hud.live.kickoff');
    expect(off.fases.live).toEqual({});
  });
});

describe('moveGroup', () => {
  it('moves all the group ids to the new cell, together', () => {
    const d = moveGroup(OFFICIAL_DOC, 'idle', ['hud.idle.brand', 'hud.idle.session-board'], 'b2c2');
    const resolved = resolveArrangement(d, 'idle');
    expect(resolved['hud.idle.brand']).toBe('b2c2');
    expect(resolved['hud.idle.session-board']).toBe('b2c2');
  });

  // Regression: moving a group to a cell ALREADY
  // OCCUPIED by another group must not merge the two into a single cell —
  // that used to break groupsByCell (3 handles become 2).
  it('moving to an occupied cell does a SWAP (the target group returns to its origin) instead of merging', () => {
    const d = moveGroup(OFFICIAL_DOC, 'idle', ['hud.idle.brand', 'hud.idle.session-board'], 'b2c2');
    const resolved = resolveArrangement(d, 'idle');
    // moved group occupies the new cell...
    expect(resolved['hud.idle.brand']).toBe('b2c2');
    expect(resolved['hud.idle.session-board']).toBe('b2c2');
    // ...and whoever lived there (form-tower) goes back to the origin cell, doesn't vanish or merge
    expect(resolved['hud.idle.form-tower']).toBe('b2c1');

    const groups = groupsByCell('idle', d);
    expect(groups).toHaveLength(3); // b2c1, b2c2, b3c1 — never 2 (merge) nor overlap
    expect(groups.find((g) => g.cell === 'b2c1')?.widgetIds).toEqual(['hud.idle.form-tower']);
    expect(groups.find((g) => g.cell === 'b2c2')?.widgetIds?.sort()).toEqual(['hud.idle.brand', 'hud.idle.session-board'].sort());
  });

  it('swap is symmetric: moving the 1-widget group to a cell occupied by a 2-widget group returns the 2 together to the origin', () => {
    const d = moveGroup(OFFICIAL_DOC, 'idle', ['hud.idle.form-tower'], 'b2c1');
    const resolved = resolveArrangement(d, 'idle');
    expect(resolved['hud.idle.form-tower']).toBe('b2c1');
    expect(resolved['hud.idle.brand']).toBe('b2c2');
    expect(resolved['hud.idle.session-board']).toBe('b2c2');

    const groups = groupsByCell('idle', d);
    expect(groups).toHaveLength(3);
    expect(groups.find((g) => g.cell === 'b2c2')?.widgetIds?.sort()).toEqual(['hud.idle.brand', 'hud.idle.session-board'].sort());
  });

  it('moving to an empty cell (band 3, bests-ticker only) does not touch anything else — no phantom swap', () => {
    const d = moveGroup(OFFICIAL_DOC, 'idle', ['hud.idle.brand', 'hud.idle.session-board'], 'b2c2');
    // after the swap above, b2c1 has only form-tower — moving form-tower back to b2c1 (its own cell) is a no-op
    const back = moveGroup(d, 'idle', ['hud.idle.form-tower'], 'b2c1');
    expect(resolveArrangement(back, 'idle')['hud.idle.form-tower']).toBe('b2c1');
    expect(groupsByCell('idle', back)).toHaveLength(3);
  });
});

describe('setEscala/setOpacidade', () => {
  it('writes the step and removes it when going back to normal (minimal doc)', () => {
    const grande = setEscala(OFFICIAL_DOC, 'idle', 'hud.idle.brand', 'grande');
    expect(resolveEscala(grande, 'idle', 'hud.idle.brand')).toBe('grande');
    const normal = setEscala(grande, 'idle', 'hud.idle.brand', 'normal');
    expect(normal.escala?.idle).toEqual({});
    expect(resolveEscala(normal, 'idle', 'hud.idle.brand')).toBe('normal');
  });

  it('opacity follows the same contract', () => {
    const recuado = setOpacidade(OFFICIAL_DOC, 'postgame', 'hud.postgame.heatmap', 'recuado');
    expect(resolveOpacidade(recuado, 'postgame', 'hud.postgame.heatmap')).toBe('recuado');
  });
});

describe('setCalmoAoVivo', () => {
  it('turns the single flag on/off', () => {
    expect(setCalmoAoVivo(OFFICIAL_DOC, true).calmoAoVivo).toBe(true);
    expect(setCalmoAoVivo(OFFICIAL_DOC, false).calmoAoVivo).toBe(false);
  });
});

describe('groupsByCell', () => {
  it('groups widgets stacked in the same cell (official: hero has 2 ids in b2c1)', () => {
    const groups = groupsByCell('idle', OFFICIAL_DOC);
    const hero = groups.find((g) => g.cell === 'b2c1');
    expect(hero?.widgetIds.sort()).toEqual(['hud.idle.brand', 'hud.idle.session-board'].sort());
  });

  it('a phase outside idle/postgame returns empty (v1 only edits those two)', () => {
    expect(groupsByCell('live' as never, OFFICIAL_DOC)).toEqual([]);
  });
});

describe('slotContaining', () => {
  it('finds the slot (anchor) that contains a stacked widget', () => {
    const slot = slotContaining('idle', OFFICIAL_DOC, 'hud.idle.session-board');
    expect(slot?.anchorId).toBe('hud.idle.brand');
  });

  it('even after moving the group, the slot is still findable by the new cell', () => {
    const moved = moveGroup(OFFICIAL_DOC, 'idle', ['hud.idle.brand', 'hud.idle.session-board'], 'b2c2');
    const slot = slotContaining('idle', moved, 'hud.idle.session-board');
    expect(slot?.anchorId).toBe('hud.idle.brand');
  });

  it('an unknown/off widget returns undefined', () => {
    const off = toggleWidget(OFFICIAL_DOC, 'idle', 'hud.idle.bests-ticker', true);
    expect(slotContaining('idle', off, 'hud.idle.bests-ticker')).toBeUndefined();
  });
});
