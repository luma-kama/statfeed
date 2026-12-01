// @vitest-environment jsdom
// nf()/dataCurta() read document.documentElement.lang (same technique as
// api.ts#readableError) — needs a DOM to test both locales.
import { afterEach, describe, expect, it } from 'vitest';
import { dataCurta, dayKey, dayTitle, desde, fmtNota, fmtWhen, movingAverage, nf, notaPercentilLinha } from './format';

afterEach(() => {
  document.documentElement.lang = '';
});

describe('fmtNota', () => {
  it('Statfeed Score ALWAYS with a dot, in any language (the SFS citation guide applies to the portal)', () => {
    document.documentElement.lang = 'pt-BR';
    expect(fmtNota(6.5)).toBe('6.5');
    expect(fmtNota(6.512, 2)).toBe('6.51');
    // the contrast that motivated this function: nf() follows the language (correct
    // for km/h, %, minutes, weights) — the RATING doesn't. Same bug as the goal chip (found 09/01).
    expect(nf(6.5)).toBe('6,5');
  });
});

describe('desde', () => {
  const base = Date.parse('2026-07-18T12:00:00.000Z');
  const atras = (dias: number) => desde(new Date(base - dias * 86_400_000).toISOString(), base);

  it('uses a coarser unit depending on distance', () => {
    expect(atras(0)).toBe('hoje');
    expect(atras(1)).toBe('ontem');
    expect(atras(3)).toBe('há 3 dias');
    expect(atras(6)).toBe('há 6 dias');
    expect(atras(7)).toBe('há 1 semana');
    expect(atras(20)).toBe('há 2 semanas');
    expect(atras(30)).toBe('há 1 mês');
    expect(atras(200)).toBe('há 6 meses');
    expect(atras(365)).toBe('há 1 ano');
    expect(atras(900)).toBe('há 2 anos');
  });

  it('handles absence and an out-of-order clock', () => {
    expect(desde(null)).toBeNull();
    expect(desde('nada')).toBeNull();
    // future → null (no longer 'agora'): a policy unified with the HUD's fmtDesde,
    // see web/src/format-relative.ts. The call site in Bests.tsx already handles it with `?? '—'`.
    expect(desde(new Date(base + 86_400_000).toISOString(), base)).toBeNull();
  });

  it('dataCurta formats in pt-BR (no lang on the document, the usual fallback) and tolerates empty', () => {
    expect(dataCurta('2026-07-18T12:00:00.000Z')).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(dataCurta(null)).toBe('—');
  });

  // A live-QA finding: dataCurta was hardcoded to 'pt-BR' — the date came out
  // in the wrong format with ui.lang=en. Now reads document.documentElement.lang.
  it('dataCurta follows document.documentElement.lang when it\'s set (en)', () => {
    document.documentElement.lang = 'en';
    expect(dataCurta('2026-07-18T12:00:00.000Z')).toBe(new Date('2026-07-18T12:00:00.000Z').toLocaleDateString('en'));
    expect(dataCurta('2026-07-18T12:00:00.000Z')).toMatch(/^\d{1,2}\/\d{1,2}\/\d{4}$/);
  });
});

describe('Dashboard helpers', () => {
  // LOCAL noon: stable in any timezone (the day cutoff is local on purpose)
  const meioDia = (dias: number) => {
    const d = new Date();
    d.setDate(d.getDate() - dias);
    d.setHours(12, 0, 0, 0);
    return d.toISOString();
  };

  it('fmtWhen: today/yesterday with a time, everything else with a date', () => {
    expect(fmtWhen(meioDia(0))).toMatch(/^hoje \d{2}:\d{2}$/);
    expect(fmtWhen(meioDia(1))).toMatch(/^ontem \d{2}:\d{2}$/);
    expect(fmtWhen(meioDia(5))).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
    expect(fmtWhen('nada')).toBe('—');
  });

  it('dayTitle: Hoje/Ontem, otherwise the spelled-out date', () => {
    expect(dayTitle(dayKey(meioDia(0)))).toBe('Hoje');
    expect(dayTitle(dayKey(meioDia(1)))).toBe('Ontem');
    expect(dayTitle('2026-07-18')).toContain('julho');
  });

  // A review finding: "HOJE 14:32" showed up in pt-BR even with
  // lang=en in the match-detail header — fmtWhen/dayTitle weren't receiving a
  // language. `lang` is the 3rd parameter, optional, default 'pt-BR' — the tests above
  // (without passing lang) keep covering the old behavior intact.
  it('fmtWhen/dayTitle in en', () => {
    // time in the 'en' locale comes in 12h with AM/PM (Intl's native behavior,
    // unlike pt-BR's 24h) — only the word and the structure matter here.
    expect(fmtWhen(meioDia(0), Date.now(), 'en')).toMatch(/^today \d{1,2}:\d{2}/);
    expect(fmtWhen(meioDia(1), Date.now(), 'en')).toMatch(/^yesterday \d{1,2}:\d{2}/);
    expect(dayTitle(dayKey(meioDia(0)), Date.now(), 'en')).toBe('Today');
    expect(dayTitle(dayKey(meioDia(1)), Date.now(), 'en')).toBe('Yesterday');
    expect(dayTitle('2026-07-18', Date.now(), 'en')).toContain('July');
  });

  it('fmtWhen/dayTitle: a language with no reviewed translation falls back to pt-BR (never a raw key)', () => {
    expect(fmtWhen(meioDia(0), Date.now(), 'xx')).toMatch(/^hoje \d{2}:\d{2}$/);
    expect(dayTitle(dayKey(meioDia(0)), Date.now(), 'xx')).toBe('Hoje');
  });

  it('movingAverage: partial window at the start, full afterward', () => {
    expect(movingAverage([2, 4, 6], 2)).toEqual([2, 3, 5]);
    expect(movingAverage([], 7)).toEqual([]);
  });

  it('nf formats pt-BR with fixed decimals (no lang on the document, the usual fallback)', () => {
    expect(nf(6.45, 2)).toBe('6,45');
    expect(nf(5)).toBe('5,0');
  });

  // A live-QA finding: nf was hardcoded to 'pt-BR' — "9,20" on an
  // English screen. Now reads document.documentElement.lang (same technique as api.ts).
  it('nf follows document.documentElement.lang when it\'s set (en, a dot instead of a comma)', () => {
    document.documentElement.lang = 'en';
    expect(nf(6.45, 2)).toBe('6.45');
    expect(nf(5)).toBe('5.0');
  });

  // percentile glued to the number — same line in the Dashboard's gauge and the
  // Dossie's KPI (Estudio.tsx, DossieKpis.tsx).
  it('notaPercentilLinha interpolates band and n into the language template', () => {
    expect(notaPercentilLinha('pt-BR', { band: 55, n: 1115 })).toBe('melhor que ~55% desta base · n=1115 atuações');
    expect(notaPercentilLinha('en', { band: 55, n: 1115 })).toBe('better than ~55% of this base · n=1115 appearances');
  });
});
