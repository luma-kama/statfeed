// @vitest-environment jsdom
// web/src/i18n/browser-language.test.ts - applyBrowserLanguage: the browser's language, resolved and applied to the document
// in one step (main.tsx calls it before the first render; main.test.tsx proves the order).
import { afterEach, describe, expect, it } from 'vitest';
import { applyBrowserLanguage } from './index';

afterEach(() => {
  const el = document.documentElement;
  el.removeAttribute('lang');
  el.removeAttribute('dir');
  el.removeAttribute('data-script');
});

describe('applyBrowserLanguage', () => {
  it('resolves the first preferred language the app has, applies lang, dir and data-script, and returns the code', () => {
    expect(applyBrowserLanguage(['xx', 'ja-JP', 'en'])).toBe('ja');
    const el = document.documentElement;
    expect(el.lang).toBe('ja');
    expect(el.dir).toBe('ltr');
    expect(el.getAttribute('data-script')).toBe('jp');
  });

  it('with nothing the app has, falls back to English', () => {
    expect(applyBrowserLanguage([])).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(applyBrowserLanguage(['xx-YY'])).toBe('en');
  });

  it('switching from a right-to-left language back to a Latin one clears direction and script', () => {
    applyBrowserLanguage(['he']);
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.getAttribute('data-script')).toBe('hebrew');
    applyBrowserLanguage(['fr-CA']);
    expect(document.documentElement.lang).toBe('fr');
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.hasAttribute('data-script')).toBe(false);
  });
});
