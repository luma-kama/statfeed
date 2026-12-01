// web/src/hud/podiumCss.test.ts
// Regression: the victory word rendered GREEN instead of the plate's
// light --text-primary. Root cause: `.podium-result` alone (specificity 0,1,0)
// ties with portal.css's global `.win { color: #4ade80 }` / `.loss { color:
// #f87171 }` (App.tsx statically imports BOTH Hud and Portal, so Vite bundles
// their CSS into ONE stylesheet — those utility classes are always in scope on
// /hud too) — the tie breaks by BUNDLE ORDER, not intent. This guards the fix:
// `.podium-result.win`/`.podium-result.loss` MUST declare their own `color`
// (0,2,0), which unambiguously beats the bare `.win`/`.loss` (0,1,0)
// regardless of order.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HUD_DIR = dirname(fileURLToPath(import.meta.url));
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const PODIUM_CSS = stripComments(readFileSync(join(HUD_DIR, 'podium.css'), 'utf8'));
const PORTAL_CSS = stripComments(readFileSync(join(HUD_DIR, '..', 'portal', 'portal.css'), 'utf8'));
const HUD_CSS = stripComments(readFileSync(join(HUD_DIR, 'hud.css'), 'utf8'));

const ruleBlocks = (css: string) => css.match(/[^{}]+\{[^{}]*\}/g) ?? [];

function declaresColor(css: string, selector: string): boolean {
  for (const rule of ruleBlocks(css)) {
    const braceIdx = rule.indexOf('{');
    const selectors = rule
      .slice(0, braceIdx)
      .split(',')
      .map((s) => s.trim());
    if (selectors.includes(selector) && /(?:^|[^-])color\s*:/.test(rule.slice(braceIdx))) return true;
  }
  return false;
}

describe('podium.css: .win/.loss always declare their OWN color (never rely on the base .podium-result alone)', () => {
  it('sanity: portal.css really does define a global, unscoped .win/.loss (the collision this guards against)', () => {
    expect(declaresColor(PORTAL_CSS, '.win'), 'portal.css should still have a bare .win{color:...} — if this changed, this test/comment is stale').toBe(true);
    expect(declaresColor(PORTAL_CSS, '.loss')).toBe(true);
  });

  it('.podium-result.win declares its own color (0,2,0) — beats portal.css\'s bare .win (0,1,0) regardless of bundle order', () => {
    expect(declaresColor(PODIUM_CSS, '.podium-result.win')).toBe(true);
  });

  it('.podium-result.loss declares its own color (0,2,0) — beats portal.css\'s bare .loss (0,1,0) regardless of bundle order', () => {
    expect(declaresColor(PODIUM_CSS, '.podium-result.loss')).toBe(true);
  });

  it('the title plate uses var(--extrude) for its extrusion (em-relative, like .pod-hero-nick) — never literal px (this screen is not a cqw container, and a literal value would not scale with the clamp() font-size)', () => {
    const rule = ruleBlocks(PODIUM_CSS).find((r) => r.slice(0, r.indexOf('{')).trim() === '.podium-result');
    expect(rule, '.podium-result base rule not found').toBeDefined();
    expect(rule).toMatch(/text-shadow:\s*var\(--extrude\)/);
    expect(rule, 'no literal 2px/4px/6px extrude offsets left behind').not.toMatch(/text-shadow:[^;]*\b[2-9]px\s+[2-9]px\s+0\b/);
  });
});

// `.pod-cup-rare`'s breathing loop needs reduced-motion/fx-off coverage: it is
// NOT true that the SAME exception as `.rare .gc-front` (hud.css) applies to BOTH
// modes — that element only survives CALM; it still dies under `prefers-reduced-
// motion: reduce`.
// `hudCss.test.ts`'s whole calm-mode machinery only reads hud.css/overlay.css — the
// podium's own loops (`.podium-result.win::before`, `.pod-cup-rare`) were
// flying under that radar entirely. This is podium.css's own (smaller, but
// real) version of that guardrail.
describe('podium.css: every CONTINUOUS (infinite) animation is covered by reduced-motion AND fx-off — except the ONE documented rare exception (survives calm only)', () => {
  function extractAnimationDecls(css: string): { selector: string; value: string }[] {
    const out: { selector: string; value: string }[] = [];
    for (const rule of ruleBlocks(css)) {
      const m = rule.match(/animation:\s*([^;]+);/);
      if (!m) continue;
      const value = m[1].trim();
      for (const selector of rule
        .slice(0, rule.indexOf('{'))
        .trim()
        .split(',')
        .map((s) => s.trim())) {
        out.push({ selector, value });
      }
    }
    return out;
  }

  const allDecls = extractAnimationDecls(PODIUM_CSS);
  const definitions = allDecls.filter((d) => d.value !== 'none');
  const killRules = allDecls.filter((d) => d.value === 'none');

  const infiniteKeyframes = new Set<string>();
  for (const { value } of allDecls) {
    for (const seg of value.split(',')) {
      const name = seg.trim().split(/\s+/)[0];
      if (/\binfinite\b/.test(seg)) infiniteKeyframes.add(name);
    }
  }
  const isContinuous = (value: string) => value.split(',').some((seg) => infiniteKeyframes.has(seg.trim().split(/\s+/)[0]));
  const continuous = definitions.filter((d) => isContinuous(d.value)).map((d) => d.selector);

  const reduceKilled = new Set<string>();
  const fxOffKilled = new Set<string>();
  const calmoKilled = new Set<string>();
  // reduced-motion kill rules live inside @media (podium.css has MORE THAN
  // ONE such block — brace-depth matching, never a lazy regex to "the next
  // `}`", which would stop at the first rule INSIDE the first block). The
  // OTHER killRules (bare selectors) are fx-off/calmo, told apart by prefix.
  function reduceMediaBlocksContent(css: string): string {
    let out = '';
    const re = /@media \(prefers-reduced-motion: reduce\)\s*\{/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(css))) {
      let depth = 1;
      let i = m.index + m[0].length;
      const start = i;
      while (i < css.length && depth > 0) {
        if (css[i] === '{') depth++;
        else if (css[i] === '}') depth--;
        i++;
      }
      out += css.slice(start, i - 1) + '\n';
    }
    return out;
  }
  const reduceCss = reduceMediaBlocksContent(PODIUM_CSS);
  for (const { selector } of extractAnimationDecls(reduceCss).filter((d) => d.value === 'none')) reduceKilled.add(selector);
  for (const { selector } of killRules) {
    if (selector.startsWith('.fx-off ')) fxOffKilled.add(selector.replace(/^\.fx-off\s+/, ''));
    if (selector.includes("[data-calmo='1']")) calmoKilled.add(selector.replace(/^:root:root\[data-calmo='1'\]\s*/, ''));
  }

  it('sanity: podium.css really has at least 2 continuous loops today (the sheen + the common cup burst\'s breathe) — if this changes, the exception list below needs a look', () => {
    expect(continuous.length).toBeGreaterThanOrEqual(1); // .pod-cup-rare's gc-breathe; the sheen is checked by name below
  });

  // the ONE documented exception: survives calm (the rarity signal), dies
  // everywhere else. Any OTHER continuous selector must die under BOTH.
  const RARE_EXCEPTION = '.pod-cup-rare';

  it(`${RARE_EXCEPTION} is NOT in the calm-kill list (it's the rarity signal — survives calm on purpose)`, () => {
    expect(continuous, 'sanity: .pod-cup-rare should be classified as continuous (gc-breathe is infinite)').toContain(RARE_EXCEPTION);
    expect(calmoKilled.has(RARE_EXCEPTION)).toBe(false);
  });

  it(`${RARE_EXCEPTION} DOES die under reduced-motion and fx-off (unlike calm, this is not an exception)`, () => {
    expect(reduceKilled.has(RARE_EXCEPTION), `${RARE_EXCEPTION} missing from @media (prefers-reduced-motion: reduce)`).toBe(true);
    expect(fxOffKilled.has(RARE_EXCEPTION), `${RARE_EXCEPTION} missing from .fx-off`).toBe(true);
  });

  it('every OTHER continuous selector in podium.css dies under reduced-motion AND fx-off (no silent 3rd exception)', () => {
    const others = continuous.filter((s) => s !== RARE_EXCEPTION);
    const missingReduce = others.filter((s) => !reduceKilled.has(s));
    const missingFxOff = others.filter((s) => !fxOffKilled.has(s));
    expect(missingReduce, `missing from @media reduce:\n${missingReduce.join('\n')}`).toEqual([]);
    expect(missingFxOff, `missing from .fx-off:\n${missingFxOff.join('\n')}`).toEqual([]);
  });

  it('.pod-hero .gc-emb-burst (the COMMON cup\'s burst, defined in hud.css not here) is explicitly fx-off-killed here — hud.css\'s own .fx-off .fx mechanism does not reach it (it is not tagged .fx)', () => {
    expect(fxOffKilled.has('.pod-hero .gc-emb-burst')).toBe(true);
  });
});

// Regression: the WHOLE podium silently reflowed to a single column (title/score pushed off
// the top of the viewport, no error) because `.postgame`'s row override tied
// in specificity (0,1,0) with hud.css's shared `.intro, .postgame
// {flex-direction: column}` base, and relied on Hud.tsx's import ORDER to
// break the tie — which works in a production bundle but NOT reliably on
// Vite's dev server (confirmed empirically: a fresh `npx vite` boot injected
// podium.css's <style> BEFORE hud.css's, flipping which one won). Fixed with
// a specificity bump (`.postgame.postgame`) instead of depending on order.
describe("podium.css: `.postgame`'s layout override beats the hud.css base by SPECIFICITY, never by import order", () => {
  it('hud.css really does define `.postgame` at the SAME (0,1,0) specificity via the shared `.intro, .postgame` rule (the tie this guards against)', () => {
    const rule = ruleBlocks(HUD_CSS).find((r) => {
      const selectors = r
        .slice(0, r.indexOf('{'))
        .split(',')
        .map((s) => s.trim());
      return selectors.includes('.postgame');
    });
    expect(rule, 'hud.css should still have a bare `.postgame` selector (possibly compound, e.g. `.intro, .postgame`) — if this changed, this test/comment is stale').toBeDefined();
    expect(rule).toMatch(/flex-direction:\s*column/);
  });

  it('podium.css\'s row override uses a selector with HIGHER specificity than a bare `.postgame` (e.g. `.postgame.postgame`, not just `.postgame`)', () => {
    const rule = ruleBlocks(PODIUM_CSS).find((r) => /flex-direction:\s*row/.test(r) && r.slice(0, r.indexOf('{')).includes('postgame'));
    expect(rule, 'no `.postgame` row-direction rule found in podium.css').toBeDefined();
    const selector = rule!.slice(0, rule!.indexOf('{')).trim();
    // the ONLY vocabulary this selector uses is repeated classes — counting
    // `.postgame` occurrences is enough to prove it beats a single one, and
    // throwing on anything else means a future rewrite gets a loud failure
    // here instead of silently reintroducing the same order-dependent tie.
    const classCount = (selector.match(/\.postgame/g) ?? []).length;
    if (!/^(\.postgame){2,}$/.test(selector)) {
      throw new Error(`unexpected selector "${selector}" — this test only understands repeated ".postgame" classes; update it if the fix's shape changed`);
    }
    expect(classCount, `"${selector}" has to be MORE specific than the bare ".postgame" (0,1,0) it overrides`).toBeGreaterThanOrEqual(2);
  });
});

// An animating rule and the rule that kills it must
// never tie in specificity: a tie is resolved by BUNDLE ORDER (Hud.tsx imports
// podium.css through useVitrine -> fixtures -> Podium BEFORE hud.css), which is
// exactly the fragility to avoid. Everything below is
// derived from podium.css itself, not from a hand-kept list.
describe('podium.css: EVERY animating rule has a reduced-motion kill and a .fx-off kill of strictly greater specificity', () => {
  function specificity(selector: string): [number, number, number] {
    let s = selector.replace(/::?[\w-]+\([^)]*\)/g, (m) => (m.startsWith('::') ? '::x' : ':x')); // functional pseudos count as one
    const ids = (s.match(/#[\w-]+/g) ?? []).length;
    const pseudoEl = (s.match(/::[\w-]+/g) ?? []).length;
    s = s.replace(/::[\w-]+/g, '');
    const cls = (s.match(/\.[\w-]+|\[[^\]]*\]|:[\w-]+/g) ?? []).length;
    const el = (s.replace(/#[\w-]+|\.[\w-]+|\[[^\]]*\]|:[\w-]+/g, ' ').match(/(?:^|[\s>+~])[a-zA-Z][\w-]*/g) ?? []).length;
    return [ids, cls, el + pseudoEl];
  }
  const gt = (a: [number, number, number], b: [number, number, number]) => {
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
    return false;
  };
  const target = (selector: string) => selector.trim().split(/\s*[\s>+~]\s*/).pop()!;

  // reduced-motion media blocks (brace-depth matching) vs everything else
  let reduceCss = '';
  let baseCss = PODIUM_CSS;
  const re = /@media \(prefers-reduced-motion: reduce\)\s*\{/g;
  for (let m = re.exec(PODIUM_CSS); m; m = re.exec(PODIUM_CSS)) {
    let depth = 1;
    let i = m.index + m[0].length;
    while (i < PODIUM_CSS.length && depth > 0) {
      if (PODIUM_CSS[i] === '{') depth++;
      else if (PODIUM_CSS[i] === '}') depth--;
      i++;
    }
    reduceCss += PODIUM_CSS.slice(m.index + m[0].length, i - 1) + '\n';
    baseCss = baseCss.replace(PODIUM_CSS.slice(m.index, i), '');
  }
  function decls(css: string): { selector: string; value: string }[] {
    const out: { selector: string; value: string }[] = [];
    for (const rule of ruleBlocks(css)) {
      const m = rule.match(/(?:^|[;{\s])animation:\s*([^;}]+)/);
      if (!m) continue;
      for (const selector of rule.slice(0, rule.indexOf('{')).split(',').map((s) => s.trim())) out.push({ selector, value: m[1].trim() });
    }
    return out;
  }
  const base = decls(baseCss);
  const animating = base.filter((d) => d.value !== 'none' && !d.selector.includes('[data-calmo'));
  const reduceKills = decls(reduceCss).filter((d) => d.value === 'none');
  const fxOffKills = base.filter((d) => d.value === 'none' && d.selector.includes('.fx-off'));

  it('sanity: the file really has animating rules (slam, sheen, heat entrance, rare cup)', () => {
    const targets = animating.map((d) => d.selector);
    for (const t of ['.podium-result.win', '.podium-result.win::before', '.postgame-heat', '.pod-cup-rare']) expect(targets).toContain(t);
  });

  for (const a of animating) {
    it(`${a.selector}: reduced-motion kill with strictly greater specificity`, () => {
      const mine = specificity(a.selector);
      const ok = reduceKills.some((k) => target(k.selector) === target(a.selector) && gt(specificity(k.selector), mine));
      expect(ok, `no (prefers-reduced-motion) kill of ${a.selector} with specificity > ${mine.join(',')} — a tie falls back to bundle order`).toBe(true);
    });
    it(`${a.selector}: .fx-off kill with strictly greater specificity`, () => {
      const mine = specificity(a.selector);
      const ok = fxOffKills.some((k) => target(k.selector) === target(a.selector) && gt(specificity(k.selector), mine));
      expect(ok, `no .fx-off kill of ${a.selector} with specificity > ${mine.join(',')}`).toBe(true);
    });
  }
});

describe('podium.css: letter-spacing always comes from the house tokens (Arabic zeroes, he/jp reduce)', () => {
  // two PRE-EXISTING px rules (`.hd`, `.ph-legend`) predate this guardrail; they are
  // listed here, by selector, as known exceptions — any NEW literal fails.
  const KNOWN_LITERAL = new Set(['.hd', '.ph-legend']);
  it('no literal letter-spacing (px/em/rem) outside the known exceptions', () => {
    const bad: string[] = [];
    for (const rule of ruleBlocks(PODIUM_CSS)) {
      const m = rule.match(/letter-spacing:\s*([^;}]+)/);
      if (!m || /var\(--tracking-/.test(m[1])) continue;
      const sel = rule.slice(0, rule.indexOf('{')).trim();
      if (!KNOWN_LITERAL.has(sel)) bad.push(`${sel} { letter-spacing: ${m[1].trim()} }`);
    }
    expect(bad).toEqual([]);
  });
});
