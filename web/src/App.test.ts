// web/src/App.test.ts
// Route decision (E6): pure, no window — /hud/editor must win over /hud
// (shared prefix). Structural proof of acceptance criterion (a): the "pure"
// /hud route never resolves to 'hud-editor'.
import { describe, expect, it } from 'vitest';
import { resolveRoute } from './App';

describe('resolveRoute', () => {
  it('/hud/editor (and sub-routes) → hud-editor, NEVER plain hud', () => {
    expect(resolveRoute('/hud/editor')).toBe('hud-editor');
    expect(resolveRoute('/hud/editor/')).toBe('hud-editor');
    expect(resolveRoute('/hud/editor/algumacoisa')).toBe('hud-editor');
  });

  it('/hud (without /editor) → hud, same as always', () => {
    expect(resolveRoute('/hud')).toBe('hud');
    expect(resolveRoute('/hud/')).toBe('hud');
    expect(resolveRoute('/hud/outrasubrota')).toBe('hud');
  });

  it('/overlay → overlay', () => {
    expect(resolveRoute('/overlay')).toBe('overlay');
  });

  it('anything else → portal (the usual default)', () => {
    expect(resolveRoute('/')).toBe('portal');
    expect(resolveRoute('/dashboard')).toBe('portal');
  });

  // Blocker found in live-preview QA: on Pages the same bundle is served
  // from `site/app/`, so the frame points to `/app/hud?fita=...` — and the pathname
  // `/app/hud` matched nothing, falling through to the PORTAL inside the iframe.
  describe('/app prefix (bundle served from site/app/ on Pages)', () => {
    it('/app/hud → hud, same as the root', () => {
      expect(resolveRoute('/app/hud')).toBe('hud');
      expect(resolveRoute('/app/hud/')).toBe('hud');
    });

    it('/app/hud/editor still wins over /app/hud', () => {
      expect(resolveRoute('/app/hud/editor')).toBe('hud-editor');
    });

    it('/app/overlay → overlay', () => {
      expect(resolveRoute('/app/overlay')).toBe('overlay');
    });

    it('/app alone is the portal, same as /', () => {
      expect(resolveRoute('/app')).toBe('portal');
      expect(resolveRoute('/app/')).toBe('portal');
    });

    it('only the /app SEGMENT is stripped — no eating a similar-looking prefix', () => {
      // if the cut were done on a loose string, these two would wrongly become
      // 'hud' and 'portal'; `(?=/|$)` is what separates the segment from the rest
      expect(resolveRoute('/apphud')).toBe('portal');
      expect(resolveRoute('/application/hud')).toBe('portal');
    });
  });
});
