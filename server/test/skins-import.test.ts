// server/test/skins-import.test.ts
// A skin's CSS may not use `@import`. It takes a plain STRING (`@import "https://…"`), which the remote-`url()` filter
// never looks at, and what it pulls in is never read by the loader. The CSP already stops the browser from fetching it
// (defense in depth held); this is the loader refusing the skin with a clear reason instead of leaning on the CSP alone.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findImportRules, findRemoteUrls, listInstalledSkins } from '../src/skins.js';

describe('findImportRules', () => {
  it('finds the string form — the hole: the remote-url() filter has nothing to match', () => {
    const css = '@import "https://evil.example/x.css";\n:root{--a:1}';
    expect(findRemoteUrls(css)).toEqual([]);
    expect(findImportRules(css)).toEqual(['@import "https://evil.example/x.css"']);
  });

  it('finds the url() form, single quotes, a string glued to the keyword, and a protocol-relative host', () => {
    expect(findImportRules('@import url(https://evil.example/x.css);')).toHaveLength(1);
    expect(findImportRules("@import 'https://evil.example/x.css';")).toHaveLength(1);
    expect(findImportRules('@import"//evil.example/x.css";')).toHaveLength(1);
  });

  it('is case-insensitive, like the CSS parser', () => {
    for (const kw of ['@IMPORT', '@Import', '@iMpOrT']) expect(findImportRules(`${kw} "x.css";`), kw).toHaveLength(1);
  });

  it('sees through CSS escapes in the keyword: a browser reads each of these as the same at-rule', () => {
    const spellings = [
      '@\\69mport', //          \69 is "i"
      '@\\69 mport', //         the space after a hex escape belongs to the escape
      '@\\69\nmport', //        so does a newline
      '@\\69\r\nmport', //      and a CRLF pair
      '@\\000069mport', //      up to six hex digits
      '@\\49mport', //          "I" — and the compare is case-insensitive
      '@imp\\6frt', //          an escape in the middle
      '@impor\\74 ', //         an escape at the end
      '@\\i\\m\\p\\o\\r\\t', // a backslash before a non-hex letter is just that letter
    ];
    for (const kw of spellings) expect(findImportRules(`${kw}"https://evil.example/x.css";`), JSON.stringify(kw)).toHaveLength(1);
  });

  it('finds it wherever it sits: after other rules, inside @media, with a comment or newlines before the value', () => {
    expect(findImportRules('a{color:red}\n@import "x.css";')).toHaveLength(1);
    expect(findImportRules('@media screen{@import "x.css";}')).toHaveLength(1);
    expect(findImportRules('@import/* note */"x.css";')).toHaveLength(1);
    expect(findImportRules('@import\n\t"x.css";')).toHaveLength(1);
  });

  it('counts each one', () => {
    expect(findImportRules('@import "a.css"; @import "b.css";')).toHaveLength(2);
  });

  it('refuses a relative or same-origin import too: the rule is "no @import", not "no remote @import"', () => {
    expect(findImportRules('@import "more.css";')).toHaveLength(1);
    expect(findImportRules('@import url(/skins/other/tokens.css);')).toHaveLength(1);
  });

  it('does not flag other at-rules, or names that only start with the same letters', () => {
    const css = [
      '@media (min-width:1px){a{b:c}}',
      '@font-face{font-family:X;src:url(assets/x.woff2)}',
      '@keyframes k{from{a:b}}',
      '@layer base;',
      '@supports (display:grid){a{b:c}}',
      '@charset "utf-8";',
      '@important x;',
      '@imports x;',
      '@import-x;',
    ].join('\n');
    expect(findImportRules(css)).toEqual([]);
  });

  it('an ordinary @ is not a keyword: "@ import" (a space) and a bare "@" are not at-rules', () => {
    expect(findImportRules('a{content:"@ import"} b{content:"@"}')).toEqual([]);
  });

  it('the snippet is one short line: whitespace collapsed, cut at the end of the statement, capped at 80 characters', () => {
    expect(findImportRules('@import\n   url( "x.css" )\n  screen;')).toEqual(['@import url( "x.css" ) screen']);
    const [long] = findImportRules(`@import "https://evil.example/${'a'.repeat(300)}.css";`);
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.startsWith('@import "https://evil.example/aaa')).toBe(true);
  });
});

describe('listInstalledSkins — a skin with @import is refused with a reason, never silently', () => {
  // every temporary folder this describe creates, removed by its exact path (a test that loads twice leaks nothing)
  const made: string[] = [];

  afterEach(() => {
    for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  /** one skin folder with the files given, scanned by the real loader */
  function load(id: string, files: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), 'statfeed-skins-import-'));
    made.push(dir);
    const skinDir = join(dir, id);
    mkdirSync(skinDir);
    writeFileSync(join(skinDir, 'manifest.json'), JSON.stringify({ id, name: id }), 'utf8');
    for (const [name, text] of Object.entries(files)) writeFileSync(join(skinDir, name), text, 'utf8');
    return listInstalledSkins(dir)[0];
  }
  const tokens = (id: string, extra = '') => `${extra}:root[data-theme='${id}']{--bg:#000}`;

  it('@import "https://…" in tokens.css → invalid, and the reason names the file and the rule', () => {
    const e = load('with-import', { 'tokens.css': tokens('with-import', '@import "https://evil.example/x.css";\n') });
    expect(e.valid).toBe(false);
    expect(e.css).toEqual([]);
    expect(e.reason).toMatch(/^tokens\.css has an @import/);
    expect(e.reason).toContain('@import "https://evil.example/x.css"');
  });

  it('in skin.css it is caught too, not just tokens.css', () => {
    const e = load('import-in-skin-css', { 'tokens.css': tokens('import-in-skin-css'), 'skin.css': '@import "more.css";\n.logo{opacity:1}' });
    expect(e.valid).toBe(false);
    expect(e.reason).toMatch(/^skin\.css has an @import/);
  });

  it('an escaped keyword does not slip through', () => {
    const e = load('escaped-import', { 'tokens.css': tokens('escaped-import', '@\\69mport "https://evil.example/x.css";\n') });
    expect(e.valid).toBe(false);
    expect(e.reason).toMatch(/has an @import/);
  });

  it('the remote url() verdict is unchanged when both are present: it still comes first, with its own reason', () => {
    const e = load('both-filters', { 'tokens.css': tokens('both-filters', '@import url(https://evil.example/x.css);\n') });
    expect(e.valid).toBe(false);
    expect(e.reason).toMatch(/^tokens\.css has a remote url\(\)/);
  });

  it('fails closed: even a comment that spells the keyword is refused (the loader reads text, it does not parse CSS)', () => {
    const e = load('comment-only', { 'tokens.css': tokens('comment-only', '/* never use @import in a skin */\n') });
    expect(e.valid).toBe(false);
    expect(e.reason).toMatch(/has an @import/);
  });

  it('nothing else changes: other at-rules and local url() still load', () => {
    const e = load('clean', {
      'tokens.css': tokens('clean'),
      'skin.css': "@font-face{font-family:L;src:url(assets/l.woff2)}\n@media (min-width:1px){[data-theme='clean'] .a{color:red}}\n@keyframes k{from{opacity:0}}",
    });
    expect(e).toMatchObject({ id: 'clean', valid: true, css: ['tokens.css', 'skin.css'] });
    expect(e.reason).toBeUndefined();
  });
});
