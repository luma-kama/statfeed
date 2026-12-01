// @vitest-environment jsdom
// web/src/portal/format.fallbackLocale.test.ts - a language with no dictionary is formatted in pt-BR, not in the locale of the HOST.
//
// `toLocaleTimeString('xx')` does not throw: an unknown language gets the locale of the machine. fmtWhen/dayTitle took the words
// from t() (pt-BR for a language with no dictionary) but the clock and the date from the host, so `format.test.ts` ("a language with
// no reviewed translation falls back to pt-BR") passed on a Brazilian PC and failed on the CI runner, whose locale is en-US:
// "hoje 12:00 PM". The tests here do not depend on the locale of the machine they run on: they look at WHICH locale the formatter is
// asked for, and compare an unknown language with pt-BR, so they fail on every host when the fallback is missing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DICT, PADRAO } from '../i18n';
import { dayKey, dayTitle, fmtWhen, formatLocale } from './format';

afterEach(() => {
  vi.restoreAllMocks();
});

// a fixed "now" (local noon) so no case depends on the day the suite runs
const agora = new Date(2026, 6, 18, 12, 0, 0).getTime();
const at = (daysAgo: number, hour = 9, minute = 5): string => new Date(2026, 6, 18 - daysAgo, hour, minute, 0).toISOString();

describe('formatLocale', () => {
  it('a language with a dictionary is formatted as itself - derived from DICT, not a copied list', () => {
    const languages = Object.keys(DICT);
    expect(languages.length).toBeGreaterThan(1);
    for (const lang of languages) expect(formatLocale(lang), lang).toBe(lang);
  });

  it('a language with no dictionary - and a key that only exists on every object - is pt-BR', () => {
    for (const lang of ['xx', 'tlh', '', 'en-XX', 'constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(formatLocale(lang), JSON.stringify(lang)).toBe(PADRAO);
    }
  });
});

describe('fmtWhen / dayTitle ask Intl for the same locale the words come from', () => {
  it('an unknown language asks for pt-BR - on every host', () => {
    const time = vi.spyOn(Date.prototype, 'toLocaleTimeString');
    const date = vi.spyOn(Date.prototype, 'toLocaleDateString');
    fmtWhen(at(0), agora, 'xx'); // today: a time
    fmtWhen(at(5), agora, 'xx'); // older: a date and a time
    dayTitle(dayKey(at(5)), agora, 'xx'); // older: the spelled-out date
    expect(time.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(date.mock.calls.length).toBeGreaterThanOrEqual(2);
    for (const call of [...time.mock.calls, ...date.mock.calls]) expect(call[0]).toBe('pt-BR');
  });

  it('a language with a dictionary keeps asking for itself', () => {
    const time = vi.spyOn(Date.prototype, 'toLocaleTimeString');
    const date = vi.spyOn(Date.prototype, 'toLocaleDateString');
    fmtWhen(at(5), agora, 'en');
    dayTitle(dayKey(at(5)), agora, 'en');
    // the same floor the unknown-language case has: a loop over no calls at all passes whatever the formatter was asked
    expect(time.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(date.mock.calls.length).toBeGreaterThanOrEqual(2);
    for (const call of [...time.mock.calls, ...date.mock.calls]) expect(call[0]).toBe('en');
  });

  it('what comes out for an unknown language is exactly what comes out for pt-BR - today, yesterday, older', () => {
    for (const daysAgo of [0, 1, 5, 40]) {
      expect(fmtWhen(at(daysAgo), agora, 'xx'), `fmtWhen ${daysAgo} days ago`).toBe(fmtWhen(at(daysAgo), agora, 'pt-BR'));
      expect(dayTitle(dayKey(at(daysAgo)), agora, 'xx'), `dayTitle ${daysAgo} days ago`).toBe(dayTitle(dayKey(at(daysAgo)), agora, 'pt-BR'));
    }
  });
});
