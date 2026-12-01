import { describe, expect, it } from 'vitest';
import { catalogExternalSkins, externalSkinHrefs, resolveSkin, type ExternalSkin } from './external';

const skin = (over: Partial<ExternalSkin> = {}): ExternalSkin => ({
  id: 'example-external',
  name: 'External Example',
  author: 'Studio',
  apiVersion: '1',
  css: ['tokens.css', 'skin.css'],
  valid: true,
  ...over,
});

describe('catalogExternalSkins', () => {
  it('indexes only the valid ones by id', () => {
    const cat = catalogExternalSkins([skin(), skin({ id: 'quebrada', valid: false, reason: 'x' })]);
    expect(Object.keys(cat)).toEqual(['example-external']);
  });

  it('empty list → empty catalog (no skins folder, server still starting up, etc.)', () => {
    expect(catalogExternalSkins([])).toEqual({});
  });
});

describe('resolveSkin (precedence: query > saved preference > default)', () => {
  const isKnown = (id: string) => id === 'broadcast' || id === 'example-external';

  it('known query wins over everything', () => {
    expect(resolveSkin('example-external', 'broadcast', isKnown, 'reference')).toBe('example-external');
  });

  it('unknown query is ignored — falls back to default, not to the saved preference', () => {
    expect(resolveSkin('inexistente', 'broadcast', isKnown, 'reference')).toBe('reference');
  });

  it('no query, known saved preference wins', () => {
    expect(resolveSkin(null, 'broadcast', isKnown, 'reference')).toBe('broadcast');
  });

  it('no query, unknown saved preference → default', () => {
    expect(resolveSkin(null, 'sumiu', isKnown, 'reference')).toBe('reference');
  });

  it('nothing at all → default', () => {
    expect(resolveSkin(null, null, isKnown, 'reference')).toBe('reference');
  });
});

describe('externalSkinHrefs', () => {
  it('builds one <link> per file, under /skins/<id>/, with the nonce as cache-bust', () => {
    expect(externalSkinHrefs(skin(), 3)).toEqual([
      '/skins/example-external/tokens.css?v=3',
      '/skins/example-external/skin.css?v=3',
    ]);
  });

  it('respects the manifest order (tokens.css first)', () => {
    expect(externalSkinHrefs(skin({ css: ['tokens.css'] }), 0)).toEqual(['/skins/example-external/tokens.css?v=0']);
  });
});
