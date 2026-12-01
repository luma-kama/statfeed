import { describe, expect, it } from 'vitest';
import { CENTER_CLEAR_TYPES, EVENT_META, metaFor } from './events';
import { hasIcon } from './icons';
import { t } from '../i18n';

describe('EVENT_META (single source of events)', () => {
  it('Goal is tier 1 and opens a moment card', () => {
    expect(metaFor('Goal')).toMatchObject({ label: 'evGoal', tier: 1, card: true });
  });

  it('Shot is tier 3 and does NOT open a card (timeline only)', () => {
    expect(metaFor('Shot')).toMatchObject({ label: 'evShot', tier: 3, card: false });
  });

  it('CrossbarHit opens a card even though it is tier 2', () => {
    expect(metaFor('CrossbarHit').card).toBe(true);
  });

  it('ClearBall (derived detector) is badge/stat only, does NOT open a card', () => {
    expect(metaFor('ClearBall')).toMatchObject({ label: 'evClearBall', icon: 'clear', tier: 2, card: false });
  });

  it('ClearBall label is invariant across all 11 languages (native statfeed label)', () => {
    for (const lang of ['pt-BR', 'en', 'es', 'de', 'it', 'fr', 'ru', 'ja', 'zh', 'he', 'ar']) {
      expect(t(lang, 'evClearBall')).toBe('CLEAR BALL');
    }
  });

  it('includes Playmaker and LowFive (gaps from the old EVENT_META)', () => {
    expect(metaFor('Playmaker').label).toBe('evPlaymaker');
    expect(metaFor('LowFive').label).toBe('evLowFive');
  });

  it('goal flavors are marked as badge', () => {
    for (const e of [
      'AerialGoal', 'LongGoal', 'BackwardsGoal', 'OvertimeGoal', 'HatTrick',
      'TurtleGoal', 'PoolShot', 'BicycleGoal',
    ])
      expect(metaFor(e).badge).toBe(true);
  });

  it('TurtleGoal, PoolShot and BicycleGoal escape the generic fallback', () => {
    expect(metaFor('TurtleGoal')).toMatchObject({ label: 'evTurtleGoal', icon: 'turtle', tier: 1 });
    expect(metaFor('PoolShot')).toMatchObject({ label: 'evPoolShot', icon: 'pool', tier: 1 });
    expect(metaFor('BicycleGoal')).toMatchObject({ label: 'evBicycleGoal', icon: 'bicycle', tier: 1 });
  });

  it('label is an i18n key: resolves in pt-BR and en via the HUD dictionary', () => {
    expect(t('pt-BR', metaFor('Goal').label)).toBe('Gol');
    expect(t('en', metaFor('Goal').label)).toBe('Goal');
    expect(t('pt-BR', metaFor('TurtleGoal').label)).toBe('De tartaruga');
    // The HUD badge is adjectival and terse ('Aerial'/'Backwards'/'Turtle');
    // the spelled-out form ('Turtle Goal') lives in match.ts, not here.
    expect(t('en', metaFor('TurtleGoal').label)).toBe('Turtle');
  });

  it('Win reuses the portal\'s "vitoria" key (same text, no duplication)', () => {
    expect(metaFor('Win').label).toBe('vitoria');
    expect(t('pt-BR', 'vitoria')).toBe('Vitória');
  });

  it('rare moments are marked as rare (extended celebration)', () => {
    expect(metaFor('FlipReset').rare).toBe(true);
    expect(metaFor('BicycleHit').rare).toBe(true);
  });

  it('unknown EventName falls back to the generic default', () => {
    const m = metaFor('SomeNewEvent');
    expect(m).toMatchObject({ icon: 'dot', label: 'SOMENEWEVENT', tier: 3, card: false });
  });

  it('covers the 18 EventNames observed in logs + TurtleGoal/PoolShot/BicycleGoal', () => {
    const observed = [
      'Shot', 'Goal', 'Assist', 'Save', 'Demolish', 'Win', 'BicycleHit', 'EpicSave', 'MVP',
      'AerialGoal', 'HatTrick', 'Savior', 'LongGoal', 'Playmaker', 'OvertimeGoal', 'LowFive',
      'FlipReset', 'BackwardsGoal', 'TurtleGoal', 'PoolShot', 'BicycleGoal',
    ];
    for (const e of observed) expect(EVENT_META[e], e).toBeDefined();
  });

  it('CenterBall (shadow confirmed and removed): same shape as ClearBall, verbatim label', () => {
    expect(metaFor('CenterBall')).toMatchObject({ label: 'evCenterBall', icon: 'center', tier: 2, card: false });
  });

  it('CenterBall label is "CENTER BALL" verbatim (not "Centered Ball"), invariant across all 11 languages', () => {
    for (const lang of ['pt-BR', 'en', 'es', 'de', 'it', 'fr', 'ru', 'ja', 'zh', 'he', 'ar']) {
      expect(t(lang, 'evCenterBall')).toBe('CENTER BALL');
    }
  });

  it('KickoffWon (?view=score): "1º toque"/"1st Touch", its own icon, no card', () => {
    expect(metaFor('KickoffWon')).toMatchObject({ label: 'evKickoffWon', icon: 'kickoff', tier: 3, card: false });
    expect(t('pt-BR', 'evKickoffWon')).toBe('1º toque');
    // per note (item g): "1st Touch", NOT "Kickoff" — it's not the same thing as
    // kickoffLabel ("Saque", the kickoff-moment widget).
    expect(t('en', 'evKickoffWon')).toBe('1st Touch');
  });

  it('VIEW toggle: CENTER and CLEAR enter the same cut together, nothing else', () => {
    expect(CENTER_CLEAR_TYPES.has('CenterBall')).toBe(true);
    expect(CENTER_CLEAR_TYPES.has('ClearBall')).toBe(true);
    expect(CENTER_CLEAR_TYPES.size).toBe(2);
  });

  it('every EVENT_META[*].icon has an artwork or emoji — never falls back to a silent "•"', () => {
    for (const [name, meta] of Object.entries(EVENT_META)) {
      expect(hasIcon(meta.icon), `${name} points at the icon "${meta.icon}", which nobody drew`).toBe(true);
    }
  });
});
