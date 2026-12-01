// @vitest-environment jsdom
// web/src/main.test.tsx - the entry point puts the browser's language on the document BEFORE React renders.
//
// web/index.html ships a neutral `lang="en"` (index-html.test.ts). Without this step a Portuguese or Arabic browser would get
// `lang="en"` and `dir="ltr"` on the first frame, and the portal formats numbers and dates by `document.documentElement.lang`
// (portal/format.ts), so the first render would use the wrong locale. Portal, HUD and Overlay still re-apply the SAVED `ui.lang`
// once it arrives; this only fixes the frame before that.
//
// `react-dom/client` is replaced by a stand-in that records what the document looked like at the moment of `render`, and
// `./App` by an empty component: what is measured here is the order of the two steps in main.tsx, not the screens.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Seen { lang: string; dir: string; script: string | null }
const atRender: Seen[] = [];

vi.mock('react-dom/client', () => ({
  createRoot: () => ({
    render: () => {
      const el = document.documentElement;
      atRender.push({ lang: el.lang, dir: el.dir, script: el.getAttribute('data-script') });
    },
  }),
}));
vi.mock('./App', () => ({ default: () => null }));

/** Boots main.tsx fresh with the browser reporting these preferred languages. */
async function boot(languages: readonly string[]): Promise<Seen> {
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(languages);
  vi.resetModules();
  atRender.length = 0;
  await import('./main');
  expect(atRender, 'main.tsx did not render').toHaveLength(1);
  return atRender[0];
}

beforeEach(() => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.replaceChildren(root);
  const el = document.documentElement;
  el.setAttribute('lang', 'shell-default'); // whatever index.html shipped: not a code the app ever produces, so a match proves main.tsx wrote it
  el.removeAttribute('dir');
  el.removeAttribute('data-script');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('main.tsx: the document already speaks the browser language when React renders', () => {
  it('Portuguese browser: lang pt-BR, left to right, Latin script', async () => {
    expect(await boot(['pt-BR', 'en'])).toEqual({ lang: 'pt-BR', dir: 'ltr', script: null });
  });

  it('German browser, region included: matched by prefix', async () => {
    expect(await boot(['de-DE', 'en'])).toMatchObject({ lang: 'de', dir: 'ltr' });
  });

  it('Arabic browser: right to left and the Arabic script, from the very first frame', async () => {
    expect(await boot(['ar-EG'])).toEqual({ lang: 'ar', dir: 'rtl', script: 'arabic' });
  });

  it('a language the app does not have, or no preference at all: English', async () => {
    expect((await boot(['xx-YY'])).lang).toBe('en');
    expect((await boot([])).lang).toBe('en');
  });
});
