// web/src/portal/router.test.ts
import { describe, expect, it } from 'vitest';
import { parseHash } from './router';

describe('parseHash', () => {
  it('parses the route and parameter', () => {
    expect(parseHash('#/dashboard')).toEqual({ page: 'dashboard', param: null, query: {} });
    expect(parseHash('#/jogadores/Steam%7C123')).toEqual({ page: 'jogadores', param: 'Steam|123', query: {} });
    expect(parseHash('')).toEqual({ page: 'dashboard', param: null, query: {} });
  });

  it('splits off the query without contaminating page or param', () => {
    expect(parseHash('#/comparar?a=month:2026-08&b=all')).toEqual({
      page: 'comparar', param: null, query: { a: 'month:2026-08', b: 'all' },
    });
    expect(parseHash('#/partidas/12?x=1')).toEqual({ page: 'partidas', param: '12', query: { x: '1' } });
  });

  it('an empty or missing query becomes an empty object', () => {
    expect(parseHash('#/comparar?')).toEqual({ page: 'comparar', param: null, query: {} });
    expect(parseHash('?a=all')).toEqual({ page: 'dashboard', param: null, query: { a: 'all' } });
  });

  it('decodes the query value (custom:1 arrives whole)', () => {
    expect(parseHash('#/comparar?a=custom%3A1').query).toEqual({ a: 'custom:1' });
  });
});
