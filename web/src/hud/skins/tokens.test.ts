/// <reference types="node" />
// web/src/hud/skins/tokens.test.ts
// Contract guardrail: no HUD or skin CSS may contain a "magic" visual value —
// hex/rgb/hsl, a literal duration or a cubic-bezier — outside tokens.css.
// Scans web/src/hud recursively (covers future skins automatically). Allowed:
// var(--token), color-mix(...), and keywords (white/black/transparent/currentColor).
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HUD_DIR = join(dirname(fileURLToPath(import.meta.url)), '..'); // web/src/hud

function cssFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...cssFiles(p));
    else if (e.name.endsWith('.css') && e.name !== 'tokens.css') out.push(p);
  }
  return out;
}

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// Evaluated: extending this list to also catch
// loose px/clamp() outside tokens.css. Did NOT land now — hud.css today has ~80
// legitimate font-size clamp()s, one per component (pcard, moment, goal-replay,
// tower...), calibrated for the current compact overlay; turning the guardrail on
// for them would break in bulk with no gain (nothing about them is actually wrong)
// and would force a retroactive migration out of scope here (just tokens +
// .intro-kicker as the 1st consumer of the new scale). Right path: a ratchet — the
// fluid scale (--fs-*) exists now for whatever gets built afterward to adopt; the
// px/clamp guardrail turns on when that migration actually happens, not before.
const FORBIDDEN: { name: string; re: RegExp }[] = [
  { name: 'cor hex', re: /#[0-9a-fA-F]{3,8}\b/g },
  { name: 'cor rgb/hsl', re: /\b(?:rgba?|hsla?)\(/g },
  { name: 'duração literal', re: /\b\d+(?:\.\d+)?m?s\b/g },
  { name: 'cubic-bezier literal', re: /cubic-bezier\(/g },
];

describe('token guardrail', () => {
  const files = cssFiles(HUD_DIR);

  it('finds the HUD CSS files to audit', () => {
    expect(files.length).toBeGreaterThan(0); // hud.css + skins/*/skin.css
  });

  it('the rules detect known magic values (guards the guardrail itself)', () => {
    const bad = 'a{color:#f5b93d;background:rgba(0,0,0,.5);transition:all 0.3s cubic-bezier(.1,1,.2,1)}';
    for (const { re } of FORBIDDEN) {
      expect(bad.match(re), `rule did not catch the bad sample`).not.toBeNull();
    }
    // and raises no false positive on what's allowed
    const good = 'a{color:var(--x);background:color-mix(in srgb, white 6%, transparent);width:12px}';
    for (const { re } of FORBIDDEN) {
      expect(good.match(re)).toBeNull();
    }
  });

  it("hud.css doesn't lock the body scroll shared with the portal", () => {
    const css = stripComments(readFileSync(join(HUD_DIR, 'hud.css'), 'utf8'));
    // the generic body { } rule also applies to the portal (single bundle) — no overflow in it
    const generic = css.match(/(?:^|\})\s*body\s*\{([^}]*)\}/);
    expect(generic?.[1] ?? '', 'generic body must not declare overflow').not.toMatch(/overflow\s*:/);
    // the broadcast scroll-lock lives in the rule scoped by data-app
    const scoped = css.match(/body\[data-app='hud'\]\s*\{([^}]*)\}/);
    expect(scoped?.[1] ?? '', "body[data-app='hud'] needs overflow: hidden").toMatch(/overflow\s*:\s*hidden/);
  });

  it('no magic visual value outside tokens.css', () => {
    const violations: string[] = [];
    for (const file of files) {
      const css = stripComments(readFileSync(file, 'utf8'));
      const rel = relative(HUD_DIR, file);
      for (const { name, re } of FORBIDDEN) {
        for (const m of css.matchAll(re)) {
          violations.push(`${rel}: ${name} "${m[0]}"`);
        }
      }
    }
    expect(violations, `Move these values to skins/tokens.css:\n${violations.join('\n')}`).toEqual([]);
  });
});

// Collapsing --dur-fast/-base/-slow/-slower here in tokens.css is NOT
// acceptable: those tokens are SHARED with continuous live transitions (.pressure-fill/
// .pressure-ball, .poss-bar i, .tl-elapsed/.tl-now, .sg-fill in hud.css) —
// collapsing the TOKEN would make those bars jump mid-point. The correct fix lives on
// the CONSUMER side, in hud.css (with specificity that beats the default skin
// without touching skins/broadcast/skin.css) — see hudCss.test.ts.
// The false premise this describe block tested (removed, not just disabled):
// that collapsing the 4 duration tokens in tokens.css was safe. It isn't.
