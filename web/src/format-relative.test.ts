import { afterEach, describe, expect, it } from 'vitest';
import { formatRelative } from './format-relative';
import { DICT } from './i18n';

describe('formatRelative', () => {
  const now = Date.parse('2026-08-10T15:00:00.000Z');
  const dias = (n: number) => new Date(now - n * 86_400_000).toISOString();

  it('invalid and future → null (the caller decides the fallback)', () => {
    expect(formatRelative(null, now, false)).toBeNull();
    expect(formatRelative('nada', now, false)).toBeNull();
    expect(formatRelative(new Date(now + 86_400_000).toISOString(), now, false)).toBeNull();
  });

  it('today and yesterday', () => {
    expect(formatRelative(dias(0), now, false)).toBe('hoje');
    expect(formatRelative(dias(1), now, false)).toBe('ontem');
  });

  it('day/week/month boundaries: 6, 7, 29, 30, 364, 365', () => {
    expect(formatRelative(dias(6), now, false)).toBe('há 6 dias');
    expect(formatRelative(dias(7), now, false)).toBe('há 1 semana');
    expect(formatRelative(dias(29), now, false)).toBe('há 4 semanas');
    expect(formatRelative(dias(30), now, false)).toBe('há 1 mês');
    expect(formatRelative(dias(364), now, false)).toBe('há 12 meses');
    expect(formatRelative(dias(365), now, false)).toBe('há 1 ano');
  });

  it('year + month: only shows up with comMeses=true', () => {
    expect(formatRelative(dias(400), now, false)).toBe('há 1 ano'); // remainder discarded
    expect(formatRelative(dias(400), now, true)).toBe('há 1 ano e 1 mês');
    expect(formatRelative(dias(365), now, true)).toBe('há 1 ano'); // no remainder: no "e X meses"
  });

  it('lang is additive and optional: without passing it, behavior is identical to before (default pt-BR)', () => {
    expect(formatRelative(dias(0), now, false)).toBe(formatRelative(dias(0), now, false, 'pt-BR'));
  });

  it('lang="en": same unit scale, English text', () => {
    const em = (n: number, comMeses = false) => formatRelative(dias(n), now, comMeses, 'en');
    expect(em(0)).toBe('today');
    expect(em(1)).toBe('yesterday');
    expect(em(6)).toBe('6 days ago');
    expect(em(7)).toBe('1 week ago');
    expect(em(29)).toBe('4 weeks ago');
    expect(em(30)).toBe('1 month ago');
    expect(em(365)).toBe('1 year ago');
    expect(em(400, true)).toBe('1 year and 1 month ago'); // "ago" closes the whole phrase, not just "1 year"
    expect(em(365, true)).toBe('1 year ago'); // no remainder: no "and X months"
  });

  it('lang="ru": real dictionary text (infra68 — no longer a pt-BR-only fallback)', () => {
    // Intl.PluralRules('ru').select(6) === 'many', which this dictionary's 2-category
    // (one/other) engine collapses into 'other' — same simplification as records.ts.
    expect(formatRelative(dias(6), now, false, 'ru')).toBe('6 дней назад');
    expect(formatRelative(dias(0), now, false, 'ru')).toBe('сегодня');
  });

  it('a lang code with no entry in DICT (truly unreviewed) falls back to pt-BR, never a raw key', () => {
    expect(formatRelative(dias(6), now, false, 'xx')).toBe('há 6 dias');
  });

  // Rodada 1 finding: `.replace(searchValue, replaceValue)` interprets `$&`/`$1`/`$$`
  // INSIDE `replaceValue` (a translated phrase, or a phrase built from one) as special
  // patterns — a bug independent of the actual translations shipped today, but a trap for
  // whoever adds one that happens to contain a literal "$" (a price, a code). Injects a
  // throwaway fake language into DICT (removed in afterEach) instead of relying on any
  // real translation staying "$"-free forever.
  describe('a translated phrase containing $-patterns is inserted literally (not interpreted by String.replace)', () => {
    afterEach(() => {
      delete DICT['zz-dollar-wrapper'];
      delete DICT['zz-dollar-combo'];
    });

    it('single substitution: relativoWrapper receives a `frase` containing "$&"', () => {
      DICT['zz-dollar-wrapper'] = { ...DICT['pt-BR'], relativoDias_other: '{n} dias $&', relativoWrapper: 'há {frase}' };
      expect(formatRelative(dias(6), now, false, 'zz-dollar-wrapper')).toBe('há 6 dias $&');
    });

    it('nested substitution: relativoAnosEMeses receives {anos}="...$&" and {meses}="...$$"', () => {
      DICT['zz-dollar-combo'] = {
        ...DICT['pt-BR'],
        relativoAnos_one: '{n} ano $&',
        relativoMeses_one: '{n} mes $$',
        relativoAnosEMeses: '{anos} e {meses}',
        relativoWrapper: 'há {frase}',
      };
      // dias(400) with comMeses: a=1 (365d), remainder 35d → m=1 (both hit the _one form)
      expect(formatRelative(dias(400), now, true, 'zz-dollar-combo')).toBe('há 1 ano $& e 1 mes $$');
    });
  });
});
