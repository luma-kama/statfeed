/// <reference types="node" />
// web/src/fonts.test.ts
// Typographic-signature guardrail (a past finding claimed Rajdhani wasn't embedded;
// that diagnosis turned out to be false — the app already embeds Rajdhani via
// @fontsource; this test is what guarantees that stays true). Three things:
// 1. Every REAL Rajdhani font-weight used in any CSS in the bundle has the matching weight
//    imported in main.tsx (catches a "missing weight" before it turns into a silent fallback).
// 2. The imported weights are 100% embedded (no `local()` in @font-face) — if a
//    future version of @fontsource/rajdhani changes that, the test flags the system-font
//    dependency we're guarding against.
// 3. The font stack (--font-display/--font-body) has 'Rajdhani' as the FIRST option.
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC_DIR = dirname(fileURLToPath(import.meta.url)); // web/src
const MAIN_TSX = readFileSync(join(SRC_DIR, 'main.tsx'), 'utf8');
const TOKENS_CSS = readFileSync(join(SRC_DIR, 'hud', 'skins', 'tokens.css'), 'utf8');

// Weights that Rajdhani (Google Fonts / @fontsource) actually has. 800 shows up in some
// components (e.g. .pcard-rating-val) but does NOT exist in the family — the browser's
// font matching still falls back to the embedded 700 (not the system fallback), so it
// isn't included in this check; see the D6 diagnosis for details.
const REAL_WEIGHTS = [300, 400, 500, 600, 700];

function cssFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...cssFiles(p));
    else if (e.name.endsWith('.css')) out.push(p);
  }
  return out;
}

function importedWeights(): number[] {
  return [...MAIN_TSX.matchAll(/@fontsource\/rajdhani\/(\d+)\.css/g)].map((m) => Number(m[1]));
}

function usedWeights(): Set<number> {
  const found = new Set<number>();
  for (const file of cssFiles(SRC_DIR)) {
    const css = readFileSync(file, 'utf8');
    for (const m of css.matchAll(/font-weight:\s*(\d+)/g)) {
      const w = Number(m[1]);
      if (REAL_WEIGHTS.includes(w)) found.add(w);
    }
  }
  return found;
}

describe('embedded house font (Rajdhani)', () => {
  it('main.tsx imports at least one weight', () => {
    expect(importedWeights().length).toBeGreaterThan(0);
  });

  it('every real weight used in CSS is imported in main.tsx', () => {
    const imported = new Set(importedWeights());
    const missing = [...usedWeights()].filter((w) => !imported.has(w));
    expect(missing, `weight(s) missing @fontsource/rajdhani/N.css in main.tsx: ${missing.join(', ')}`).toEqual([]);
  });

  it('the imported weights are 100% embedded (no local(), no dependence on Windows)', () => {
    const require = createRequire(import.meta.url);
    const fontDir = dirname(require.resolve('@fontsource/rajdhani/package.json'));
    for (const w of importedWeights()) {
      const css = readFileSync(join(fontDir, `${w}.css`), 'utf8');
      expect(css, `${w}.css must not have local() — it would break the embedded-font guarantee`).not.toMatch(/local\(/);
      expect(css).toMatch(/@font-face/);
    }
  });

  it("--font-display and --font-body start with 'Rajdhani'", () => {
    for (const token of ['--font-display', '--font-body']) {
      const m = TOKENS_CSS.match(new RegExp(`${token}:\\s*([^;]+);`));
      expect(m?.[1], `token ${token} not found in tokens.css`).toBeTruthy();
      expect(m![1].trim().replace(/^['"]|['"]$/g, '').startsWith('Rajdhani')).toBe(true);
    }
  });
});
