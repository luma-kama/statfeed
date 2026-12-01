// @vitest-environment node
// web/src/portal/owner/owner.css.test.ts
// Guards derived from owner.css itself (no list of selectors to keep in sync): translated text never gets a fixed
// tracking or a fixed uppercase, nothing leaks out of `.owp`, motion respects reduced-motion, and the test-only fake
// server never reaches the app.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = path.dirname(new URL(import.meta.url).pathname);
const css = fs.readFileSync(path.join(dir, 'owner.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** top-level rules: [prelude, body] (a nested @media keeps its inner rules in `body`) */
function blocks(src: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  let depth = 0, start = 0, prelude = '';
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '{') { if (depth === 0) { prelude = src.slice(start, i).trim(); start = i + 1; } depth++; }
    else if (src[i] === '}') { depth--; if (depth === 0) { out.push([prelude, src.slice(start, i)]); start = i + 1; } }
  }
  return out;
}
const decls = (body: string, prop: string) => [...body.matchAll(new RegExp(`(?:^|[;{\\s])${prop}\\s*:\\s*([^;}]+)`, 'g'))].map((m) => m[1].trim());

describe('owner.css — tracking and case follow the language', () => {
  it('every letter-spacing is derived from --tracking-script (a fixed value breaks joined scripts)', () => {
    const all = decls(css, 'letter-spacing');
    expect(all.length).toBeGreaterThan(3);
    for (const v of all) expect(v, `letter-spacing: ${v}`).toContain('var(--tracking-script');
  });

  it('every text-transform comes from --caps-script, never a fixed `uppercase`', () => {
    const all = decls(css, 'text-transform');
    expect(all.length).toBeGreaterThan(3);
    for (const v of all) expect(v, `text-transform: ${v}`).toMatch(/^var\(--caps-script/);
  });
});

describe('owner.css — scope and motion', () => {
  it('every selector starts with .owp (nothing global — backlog infra 89), and there is no !important', () => {
    expect(css).not.toContain('!important');
    for (const [prelude, body] of blocks(css)) {
      if (prelude.startsWith('@keyframes')) continue;
      const rules = prelude.startsWith('@media') ? blocks(body).map(([p]) => p) : [prelude];
      for (const sel of rules.flatMap((r) => r.split(','))) expect(sel.trim(), sel).toMatch(/^\.owp/);
    }
  });

  it('transition and animation only exist inside prefers-reduced-motion: no-preference', () => {
    for (const [prelude, body] of blocks(css)) {
      if (prelude.startsWith('@keyframes')) continue;
      const inner = prelude.startsWith('@media') ? body : `${prelude}{${body}}`;
      if (/(^|[;{\s])(transition|animation)\s*:/.test(inner)) expect(prelude, prelude).toBe('@media (prefers-reduced-motion: no-preference)');
    }
  });

  it('the × target is at least 32px', () => {
    const x = blocks(css).find(([p]) => p === '.owp-x')![1];
    expect(Number(decls(x, 'min-width')[0].replace('px', ''))).toBeGreaterThanOrEqual(32);
    expect(Number(decls(x, 'min-height')[0].replace('px', ''))).toBeGreaterThanOrEqual(32);
  });

  // CHANGED after review (it used to REQUIRE `.owp-card .owp-list` to scroll — that requirement was the defect): "None of these"
  // dismisses every player of the question's list, so no inner scroll area may sit between the user and a candidate
  // who will be dismissed. Only the DISMISSED list (no bulk action) may scroll, and it has its own class.
  it('nothing that holds the question\'s list can hide a row: overflow/max-height exist only on the dismissed list', () => {
    const rules = blocks(css).flatMap(([prelude, body]) => (prelude.startsWith('@media') ? blocks(body) : prelude.startsWith('@keyframes') ? [] : [[prelude, body] as [string, string]]));
    const hiding = rules.filter(([, body]) => ['overflow', 'overflow-y', 'overflow-x', 'max-height', 'height'].some((p) => decls(body, p).length > 0));
    expect(hiding.length).toBeGreaterThan(0); // the dismissed list does scroll
    for (const [sel] of hiding) expect(sel, sel).toBe('.owp-list--scroll');
  });

  it('the blocked row dims only the name: the reason keeps the secondary text colour', () => {
    expect(css).not.toMatch(/\.owp-row--blocked\s+\.owp-who\s*\{[^}]*opacity/);
    const meta = blocks(css).find(([p]) => p === '.owp-row--blocked .owp-meta')![1];
    expect(decls(meta, 'color')).toEqual(['var(--text-secondary)']);
  });
});

describe('owner.css — the profile question is "me" green, like the HUD', () => {
  const rules = blocks(css).flatMap(([prelude, body]) => (prelude.startsWith('@media') ? blocks(body) : prelude.startsWith('@keyframes') ? [] : [[prelude, body] as [string, string]]));
  const rule = (sel: string) => rules.filter(([p]) => p.split(',').map((x) => x.trim()).includes(sel)).map(([, b]) => b).join(';');

  it('the Dashboard card has its edge in --accent-me and its title in --accent-me', () => {
    expect(decls(rule('.owp-card'), 'border-inline-start')[0]).toContain('var(--accent-me)');
    expect(decls(rule('.owp-title'), 'color')).toEqual(['var(--accent-me)']);
  });

  it('the Settings question block has the same green edge and title (only the ask block, the other blocks stay plain)', () => {
    expect(decls(rule('.owp-block--ask'), 'border-inline-start')[0]).toContain('var(--accent-me)');
    expect(decls(rule('.owp-block--ask .owp-sub'), 'color')).toEqual(['var(--accent-me)']);
    expect(rule('.owp-block')).not.toContain('--accent-me');
    expect(decls(rule('.owp-sub'), 'color')).toEqual(['var(--text-muted)']);
  });

  /** selectors of every rule (any nesting of combinators, any @media) that styles the question and still mentions amber */
  const amberOnQuestion = (src: string): string[] => {
    const all = blocks(src).flatMap(([prelude, body]) => (prelude.startsWith('@media') ? blocks(body) : prelude.startsWith('@keyframes') ? [] : [[prelude, body] as [string, string]]));
    const out: string[] = [];
    for (const [prelude, body] of all) {
      if (!body.includes('--accent-score')) continue;
      for (const sel of prelude.split(',').map((x) => x.trim())) {
        const last = sel.split(/[\s>+~]+/).pop() ?? '';
        const underAsk = sel.includes('.owp-block--ask') && last.includes('.owp-sub');
        if (/\.owp-title|\.owp-card|\.owp-block--ask/.test(last) || underAsk) out.push(sel);
      }
    }
    return out;
  };

  it('no amber is left on the question: no rule whose target is the title, the card or the ask block mentions --accent-score', () => {
    expect(amberOnQuestion(css)).toEqual([]);
  });

  it('the amber scan catches every way of putting amber back (descendant, child, scoped, in @media)', () => {
    const injected = [
      '.owp-dash .owp-title { color: var(--accent-score); }',
      '.owp-card > .owp-title { color: var(--accent-score); }',
      '.owp-config .owp-block--ask { border-inline-start-color: var(--accent-score); }',
      '.owp-block--ask .owp-sub { color: var(--accent-score); }',
      '.owp-config .owp-block--ask > .owp-sub { color: var(--accent-score); }',
      '@media (max-width: 500px) { .owp-card { border-inline-start: 4px solid var(--accent-score); } }',
    ];
    for (const rule of injected) {
      const found = amberOnQuestion(`${css}\n${rule}`);
      expect(found.length, rule).toBe(1);
    }
  });

  it('the block after the question panel drops its divider (the panel has its own border: no double rule), and the panel pads 12px like the card', () => {
    expect(decls(rule('.owp-block--ask + .owp-block'), 'border-top')).toEqual(['none']);
    expect(decls(rule('.owp-block--ask'), 'padding')).toEqual(['12px 16px']);
  });

  it('amber stays where it is not the question: the confirmations, the last-profile warning and the link', () => {
    expect(rule('.owp-confirm')).toContain('var(--accent-score)');
    expect(decls(rule('.owp-confirm p.owp-warn'), 'color')).toEqual(['var(--accent-score)']);
    expect(decls(rule('.owp-link'), 'color')).toEqual(['var(--accent-score)']);
  });

  it('uses only the existing token: no hard-coded colour in the question rules', () => {
    for (const sel of ['.owp-card', '.owp-title', '.owp-block--ask', '.owp-block--ask .owp-sub']) expect(rule(sel), sel).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});

describe('test-only fake server', () => {
  it('no non-test file of web/src imports it (it imports vitest and must never reach the bundle)', () => {
    const root = path.join(dir, '..', '..'); // web/src
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    const offenders = walk(root).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f) && !f.includes(`${path.sep}testing${path.sep}`))
      .filter((f) => fs.readFileSync(f, 'utf8').includes('ownerFakeServer'));
    expect(offenders).toEqual([]);
  });
});
