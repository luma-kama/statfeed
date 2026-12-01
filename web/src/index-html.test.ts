// web/src/index-html.test.ts - the page shell (web/index.html) does not choose the app's language.
//
// The HUD and the portal speak 11 languages and pick one at run time (the saved `ui.lang`, else the browser's), so a fixed
// `lang="pt-BR"` in the HTML told every browser, reader and translator that an English page was Portuguese until the app
// corrected it. The shell now ships the neutral default the app itself falls back to (`resolveInitialLang` answers `en` when
// nothing matches) and main.tsx sets the real language before the first render (main.test.tsx).
//
// Nothing in the CSS or the HUD may depend on the value the shell ships: they read `data-script` and `dir`, which the app
// sets together with `lang` (aplicarIdioma). The last test keeps it that way.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(join(WEB, 'index.html'), 'utf8');

describe('web/index.html', () => {
  it('ships lang="en" on the root element, never a fixed Portuguese', () => {
    const rootTag = /<html\b[^>]*>/i.exec(html)?.[0] ?? '';
    expect(rootTag).toMatch(/\blang="en"/);
    expect(html).not.toMatch(/pt-BR/i);
  });

  it('is written in English: plain ASCII, none of the Portuguese words its old comment used', () => {
    expect(html).not.toMatch(/[^\x00-\x7F]/);
    expect(html).not.toMatch(/\b(?:nao|que|para|uma|tem|proprio|dos|das|sao|competiria|quebraria|achado)\b/i);
  });

  it('keeps telling browsers not to translate the page (the app has its own i18n)', () => {
    expect(html).toMatch(/<meta\s+name="google"\s+content="notranslate"\s*\/?>/);
  });
});

describe('the CSS and the HUD do not depend on the language the shell ships', () => {
  // Any selector keyed on the root element's `lang` (html[lang=...], :lang(...), [lang|=...]) would break the day the shell's
  // default changes again; direction and script have their own attributes (dir, data-script).
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = join(dir, e.name);
      if (e.isDirectory()) return sources(p);
      return /\.css$/.test(e.name) ? [p] : [];
    });

  it('no stylesheet in web/src selects on [lang] or :lang()', () => {
    const files = sources(join(WEB, 'src'));
    expect(files.length).toBeGreaterThan(5); // the walk found the stylesheets
    const offenders = files.filter((f) => /\[\s*lang\b|:lang\(/i.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')));
    expect(offenders).toEqual([]);
  });
});
