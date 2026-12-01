// web/src/hud/hudCss.test.ts
// i18n/bidi guardrails for the HUD.
//
// Physical/logical edges: hud.css needs to mirror in RTL (he/ar) outside the reunion card block, which was
// already fixed. Edge/gutter marking the TEXT side use border-inline-start/
// padding-inline-start, never physical border-left/padding-left.
//
// Arabic tracking: the reunion card's tracking (2px on the .re-papel chip, 2px on .re-voce,
// 1px on .re-quando) didn't zero out under data-script='arabic' — only the
// --tracking-script token responds to the script, and these three rules used a literal px.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HUD_DIR = dirname(fileURLToPath(import.meta.url));
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const CSS = stripComments(readFileSync(join(HUD_DIR, 'hud.css'), 'utf8'));
// Same physical/logical guardrail, now also
// over overlay.css (its own file, doesn't import hud.css).
const OVERLAY_CSS = stripComments(readFileSync(join(HUD_DIR, 'overlay.css'), 'utf8'));

// Extracts "selector { declarations }" blocks — also works inside @media,
// because the regex matches the inner block (not the @media's brace, which doesn't
// close right after the following [^{}]*).
const ruleBlocks = (css: string) => css.match(/[^{}]+\{[^{}]*\}/g) ?? [];
// The scope is literal: border-left/-right and padding-left/-right (the
// "panel with an edge" 5px edge and the gutter alongside it). margin-left/
// -right is NOT in scope on purpose — there are ~12 uses in hud.css (an inline icon
// before/after a label, `margin-left: auto` to push to the end of a flex),
// none of them a panel's edge/gutter, and auditing each one is a bigger scope
// than a small guardrail. A candidate for later if
// someone asks for real RTL (not just the card) — today no screen runs in he/ar.
// (-color|-width|-style)?: covers both the shorthand (`border-left: ...`) and
// the 3 longhands overlay.css uses separately (`border-left-width`/`-color`
// on `.ov-goal`) — without `-width`/`-style` the guardrail wouldn't flag
// `.ov-goal` in overlay.css.
const PHYSICAL_EDGE = /\b(?:border|padding)-(?:left|right)(?:-color|-width|-style)?\s*:/;

describe('hud.css: physical edge only where the geometry is not text', () => {
  // The only physical one allowed today: the timeline's overtime segment. The
  // WHOLE axis (.tl-axis/.tl-elapsed/.tl-now/.tl-tick, hud.css ~356-361) is already
  // a PHYSICAL coordinate (left: N%, not text) — mirroring only .tl-ot would leave the
  // OT badge loose on the wrong side of the axis. Mirroring the whole timeline (flipping
  // the time axis) is a different decision, outside this guardrail's scope.
  const ALLOW = ['.tl-ot'];

  it('no border/padding/margin -left/-right outside the documented allowlist', () => {
    const violations: string[] = [];
    for (const rule of ruleBlocks(CSS)) {
      if (!PHYSICAL_EDGE.test(rule)) continue;
      const selector = rule.slice(0, rule.indexOf('{')).trim();
      const parts = selector.split(',').map((s) => s.trim());
      if (parts.some((p) => ALLOW.includes(p))) continue;
      violations.push(selector);
    }
    expect(violations, `Switch to *-inline-start/-end (or justify it and list it in ALLOW):\n${violations.join('\n')}`).toEqual([]);
  });

  it('guards the guardrail itself (flags physical, doesn’t flag logical)', () => {
    const hasPhysical = (css: string) => ruleBlocks(stripComments(css)).some((r) => PHYSICAL_EDGE.test(r));
    expect(hasPhysical('.x { border-left: 4px solid red; }')).toBe(true);
    expect(hasPhysical('.x { padding-right: 2px; }')).toBe(true);
    expect(hasPhysical('.x { border-left-width: 4px; }')).toBe(true);
    expect(hasPhysical('.x { border-right-style: solid; }')).toBe(true);
    expect(hasPhysical('.x { border-inline-start: 4px solid red; }')).toBe(false);
    expect(hasPhysical('.x { padding-inline-end: 2px; }')).toBe(false);
    expect(hasPhysical('.x { border-inline-start-width: 4px; }')).toBe(false);
  });
});

describe('overlay.css: physical edge only where the geometry is not text', () => {
  // Unlike hud.css: overlay.css has NO legitimate physical case today
  // (hud.css's `.tl-ot` is a timeline coordinate, and there's no timeline in the
  // overlay) — empty allowlist on purpose. `margin-left`/`-right` on
  // `.ov-anchor[data-col=...]` (lines 67/69) are ANCHOR position in the 3×3
  // grid (a physical screen coordinate, not text — same reasoning as
  // `.tl-ot`), and the regex above never caught margin, so they don't even enter here.
  const ALLOW: string[] = [];

  it('no border/padding -left/-right (shorthand or longhand -color/-width/-style) outside the allowlist', () => {
    const violations: string[] = [];
    for (const rule of ruleBlocks(OVERLAY_CSS)) {
      if (!PHYSICAL_EDGE.test(rule)) continue;
      const selector = rule.slice(0, rule.indexOf('{')).trim();
      const parts = selector.split(',').map((s) => s.trim());
      if (parts.some((p) => ALLOW.includes(p))) continue;
      violations.push(selector);
    }
    expect(violations, `Switch to *-inline-start/-end (or justify it and list it in ALLOW):\n${violations.join('\n')}`).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Overlay.tsx writes data-calmo from the SAME layout.active that Hud.tsx already
// reads (same hook, useActiveArrangement, with no `disabled` — see Overlay.tsx).
// This describe proves the CSS side: same technique as the hud.css calm sweep (derives "who is an
// entrance" from the sheet itself, doesn't hand-list it) and resolves the real
// cascade (specificity), not regex — overlay.css doesn't load a skin (comment
// at the top of the file), so the proof is simpler than hud.css's (no
// `[data-theme=...]` to beat), but it still has to be cascade-based: the calm
// rule has to BEAT the base, not just "show up somewhere in the file".
describe('overlay.css: entrance choreography obeys [data-calmo="1"] (ov-fade/ov-cut-in)', () => {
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

  const allDecls = extractAnimationDecls(OVERLAY_CSS);
  const definitions = allDecls.filter((d) => d.value !== 'none');
  const killRules = allDecls.filter((d) => d.value === 'none');

  const infiniteKeyframes = new Set<string>();
  for (const { value } of allDecls) {
    for (const seg of value.split(',')) {
      const name = seg.trim().split(/\s+/)[0];
      if (/\binfinite\b/.test(seg)) infiniteKeyframes.add(name);
    }
  }

  // overlay.css's minimal vocabulary: only class (.) and attribute ([data-calmo=...]),
  // no :not()/pseudo — enough for what the file actually uses here, and
  // throws if something outside that shows up (fail loud, never miscount silently).
  type Spec = [number, number];
  function specificity(selector: string): Spec {
    let classes = 0;
    let attrs = 0;
    let i = 0;
    while (i < selector.length) {
      const c = selector[i];
      if (c === ' ') { i++; continue; }
      if (c === '.') {
        const m = /^\.[\w-]+/.exec(selector.slice(i));
        if (!m) throw new Error(`specificity: '.' with no valid class name in "${selector}"`);
        classes++;
        i += m[0].length;
        continue;
      }
      if (c === '[') {
        const end = selector.indexOf(']', i);
        if (end === -1) throw new Error(`specificity: '[' with no closing ']' in "${selector}"`);
        attrs++;
        i = end + 1;
        continue;
      }
      throw new Error(`specificity: token "${selector.slice(i)}" outside the supported vocabulary (overlay.css only uses class/attribute)`);
    }
    return [classes + attrs, 0]; // 2nd slot just to reuse beats() below without rewriting it
  }
  function beats(a: Spec, b: Spec): boolean {
    return a[0] > b[0];
  }

  it('guards the calculator itself on known cases', () => {
    expect(specificity('.ov-ratings')).toEqual([1, 0]);
    expect(specificity("[data-calmo='1'] .ov-ratings")).toEqual([2, 0]);
    expect(beats(specificity("[data-calmo='1'] .ov-ratings"), specificity('.ov-ratings'))).toBe(true);
  });

  // The battery
  // above resolves specificity of the selector's TEXT, but never checked WHERE the
  // rule lives — a mutation that pasted the calm rule INSIDE
  // `@media (prefers-reduced-motion: reduce) { ... }` would pass green here (the
  // `[data-calmo='1'] .ov-x` selector still exists and wins by
  // specificity, except then it would only apply when the OS ALSO asks for reduced
  // motion — breaking the decision, which is independent of that). This
  // block proves by POSITION (brace-matching, not text regex) that the calm
  // rule is top-level, outside ANY `@media`.
  function mediaSpans(css: string): [number, number][] {
    const spans: [number, number][] = [];
    const re = /@media[^{]*\{/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(css))) {
      let depth = 1;
      let i = m.index + m[0].length;
      while (i < css.length && depth > 0) {
        if (css[i] === '{') depth++;
        else if (css[i] === '}') depth--;
        i++;
      }
      spans.push([m.index, i]);
    }
    return spans;
  }

  it('guards mediaSpans on a synthetic snippet (nested @media included)', () => {
    const css = 'a{b:c} @media (x) { d{e:f} @media (y) { g{h:i} } } j{k:l}';
    const spans = mediaSpans(css);
    expect(spans).toHaveLength(2);
    const idxD = css.indexOf('d{e:f}');
    const idxJ = css.indexOf('j{k:l}');
    expect(spans.some(([s, e]) => idxD >= s && idxD < e), 'd is inside the outer @media (x)').toBe(true);
    expect(spans.some(([s, e]) => idxJ >= s && idxJ < e), 'j is outside any @media').toBe(false);
  });

  it("the [data-calmo='1'] rule (animation: none) is NEVER inside an @media — otherwise calm would depend on the OS's prefers-reduced-motion, which is a different preference", () => {
    const spans = mediaSpans(OVERLAY_CSS);
    let checked = 0;
    for (const rule of ruleBlocks(OVERLAY_CSS)) {
      const selectorPart = rule.slice(0, rule.indexOf('{'));
      if (!selectorPart.includes("[data-calmo='1']")) continue;
      if (!/animation:\s*none/.test(rule)) continue;
      checked++;
      const idx = OVERLAY_CSS.indexOf(rule);
      const inside = spans.some(([s, e]) => idx >= s && idx < e);
      expect(inside, `calm-mode rule ended up inside an @media — it has to be top-level:\n${rule}`).toBe(false);
    }
    expect(checked, 'sanity: found at least one animation:none rule with [data-calmo=\'1\']').toBeGreaterThan(0);
  });

  it('found at least the two known entrances (ov-fade, ov-cut-in) and none is continuous', () => {
    expect(definitions.length, 'sanity: the extraction found animation: in overlay.css').toBeGreaterThanOrEqual(2);
    for (const { value } of definitions) {
      const kinds = value.split(',').map((seg) => infiniteKeyframes.has(seg.trim().split(/\s+/)[0]));
      expect(kinds.some(Boolean), `overlay.css gained a CONTINUOUS animation (${value}) — this describe only covers entrances; review the scope`).toBe(false);
    }
  });

  const calmoKilled = new Set<string>();
  for (const { selector } of killRules) {
    for (const part of selector.split(',').map((s) => s.trim())) {
      if (part.startsWith("[data-calmo='1']")) calmoKilled.add(part.replace(/^\[data-calmo='1'\]\s*/, ''));
    }
  }
  const expectedCovered = [...new Set(definitions.map((d) => d.selector))];

  it('every ENTRANCE animation in overlay.css has coverage in [data-calmo="1"] (animation: none)', () => {
    const missing = expectedCovered.filter((s) => !calmoKilled.has(s));
    expect(missing, `missing from [data-calmo='1'] (animation: none):\n${missing.join('\n')}`).toEqual([]);
  });

  it("each calm coverage BEATS the base by specificity ([data-calmo='1'] .x > .x), not just file order", () => {
    for (const bare of expectedCovered) {
      const mine = specificity(`[data-calmo='1'] ${bare}`);
      const base = specificity(bare);
      expect(beats(mine, base), `[data-calmo='1'] ${bare} has to beat ${bare} on specificity`).toBe(true);
    }
  });

  it('the continuous ones (.ov-goal opacity, .ov-r-val color — both via `transition:`) are NEVER touched by [data-calmo=\'1\'] — score/chip keep moving', () => {
    for (const rule of ruleBlocks(OVERLAY_CSS)) {
      const selectorPart = rule.slice(0, rule.indexOf('{'));
      if (!selectorPart.includes("[data-calmo='1']")) continue;
      // `(?!-)` after `.ov-goal`: must not match `.ov-goal-in` (legitimate entrance
      // in this block) — only the bare `.ov-goal` (continuous wrapper, opacity via transition).
      expect(rule, `calm-mode rule should not touch .ov-goal/.ov-r-val (they are continuous, transition):\n${rule}`).not.toMatch(/\.ov-goal(?!-)|\.ov-r-val\b/);
      expect(rule, "calm-mode rule should not declare transition: (animation only, same scope as the hud.css calm sweep)").not.toMatch(/[^-]transition\s*:/);
    }
  });
});

describe('hud.css: reunion card tracking in Arabic', () => {
  // A version using calc(var(--tracking-script) * N/3) would assume
  // --tracking-caps is always 3px. False: skins/broadcast/tokens.css (DEFAULT skin) redefines
  // --tracking-caps to 0.1em — a unit relative to the element's own font-size,
  // not a fixed 3px — so the calc() came out to ~1.37px/1.0px/0.65px on broadcast, not
  // the intended 2px/2px/1px. Minimal fix: literal px (valid on ANY skin, it's the
  // intended design) + zeroed out specifically under data-script='arabic'.
  const CASOS = [
    { selector: '.re-papel', px: 2 }, // relationship chip
    { selector: '.re-voce', px: 2 }, // "you" label
    { selector: '.re-quando', px: 1 }, // "Xdays ago"
  ] as const;

  for (const { selector, px } of CASOS) {
    it(`${selector} uses literal letter-spacing: ${px}px (not calc/token — valid on every skin)`, () => {
      const escaped = selector.replace('.', '\\.');
      const re = new RegExp(`${escaped}\\s*\\{[^}]*letter-spacing:\\s*${px}px\\b`);
      expect(CSS, `${selector} should have a literal letter-spacing: ${px}px`).toMatch(re);
      // and it shouldn't depend on --tracking-caps/--tracking-script (that's exactly
      // the dependency that broke on the default skin)
      const dependsOnToken = new RegExp(`${escaped}\\s*\\{[^}]*letter-spacing:\\s*var\\(--tracking`);
      expect(CSS, `${selector} should not derive from --tracking-* (regresses on broadcast)`).not.toMatch(dependsOnToken);
    });
  }

  it("zeroes out under data-script='arabic' for all three (cursive ligatures break under any tracking != 0)", () => {
    const re = /\[data-script='arabic'\]\s*\.re-papel,\s*\[data-script='arabic'\]\s*\.re-voce,\s*\[data-script='arabic'\]\s*\.re-quando\s*\{\s*letter-spacing:\s*0\s*;?\s*\}/;
    expect(CSS, "missing the rule [data-script='arabic'] .re-papel/.re-voce/.re-quando { letter-spacing: 0 }").toMatch(re);
  });

  it("doesn't use the default skin to measure the pixel: --tracking-caps IS 0.1em (relative) on broadcast, not 3px", () => {
    const broadcastTokens = readFileSync(join(HUD_DIR, 'skins', 'broadcast', 'tokens.css'), 'utf8');
    expect(broadcastTokens, 'this test bites if broadcast goes back to a fixed-px --tracking-caps (then the original bug would not even exist)').toMatch(
      /--tracking-caps:\s*0\.1em/,
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Entrance choreography turns off under calm/reduced-motion — WITHOUT touching
// --dur-fast/-base/-slow/-slower (they're shared with continuous live
// transitions; collapsing the token would make live bars jump). The fix lives
// in the CONSUMER: each entrance
// selector zeroes its own `animation` under `[data-calmo='1']`/
// `prefers-reduced-motion`. This block DERIVES the list of "who is an entrance" from
// hud.css itself (every `animation:` whose keyframe never shows up with
// `infinite`) and checks that the file's coverage matches the source — it doesn't
// hand-list what should be covered, it lists what IS, and compares.
describe('hud.css: entrance choreography obeys calm/reduced-motion', () => {
  function extractAnimationDecls(css: string): { selector: string; value: string }[] {
    const out: { selector: string; value: string }[] = [];
    for (const rule of ruleBlocks(css)) {
      // "animation:" (colon right after) doesn't match "animation-name:"/"-duration:"/
      // "-delay:" — the hyphen right after "animation" already breaks the literal.
      const m = rule.match(/animation:\s*([^;]+);/);
      if (!m) continue;
      const value = m[1].trim();
      // a compound selector (e.g. ".shot-map .sm-shot, .shot-map .sm-to, ...")
      // becomes one entry PER PART — that's how the "turn off" rules below
      // (killRules) are also read, otherwise the comparison wouldn't be 1:1.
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

  const allDecls = extractAnimationDecls(CSS);
  const definitions = allDecls.filter((d) => d.value !== 'none'); // excludes the "turn off" rules themselves
  const killRules = allDecls.filter((d) => d.value === 'none');

  // keyframe → continuous? (shows up with `infinite` in any use, on any selector)
  const infiniteKeyframes = new Set<string>();
  for (const { value } of allDecls) {
    for (const seg of value.split(',')) {
      const name = seg.trim().split(/\s+/)[0];
      if (/\binfinite\b/.test(seg)) infiniteKeyframes.add(name);
    }
  }

  function classify(value: string): 'entrance' | 'infinite' | 'mixed' {
    const kinds = value.split(',').map((seg) => (infiniteKeyframes.has(seg.trim().split(/\s+/)[0]) ? 'infinite' : 'entrance'));
    if (kinds.every((k) => k === 'entrance')) return 'entrance';
    if (kinds.every((k) => k === 'infinite')) return 'infinite';
    return 'mixed';
  }

  const pureEntrance = definitions.filter((d) => classify(d.value) === 'entrance').map((d) => d.selector);
  const mixed = definitions.filter((d) => classify(d.value) === 'mixed').map((d) => d.selector);
  const pureContinuous = definitions.filter((d) => classify(d.value) === 'infinite').map((d) => d.selector);

  // bare selector covered by [data-calmo='1'] / by @media reduce, read from
  // EVERY "animation: none" rule in the file (doesn't matter which block it lives in —
  // catches both the new block and pre-existing exceptions like .gr-delta).
  const calmoKilled = new Set<string>();
  const reduceKilled = new Set<string>();
  for (const { selector } of killRules) {
    for (const part of selector.split(',').map((s) => s.trim())) {
      if (part.includes('data-calmo')) {
        calmoKilled.add(part.replace(/^:root:root\[data-calmo='1'\]\s*/, '').replace(/^\[data-calmo='1'\]\s*/, ''));
      } else {
        reduceKilled.add(part);
      }
    }
  }

  it('guards the classifier itself (entrance/infinite/mixed on known samples)', () => {
    expect(classify('cut-in 0.3s ease')).toBe('entrance');
    expect(classify('pulse 1.5s ease-in-out infinite')).toBe('infinite');
    expect(classify('moment-in 0.45s ease, pulse 1.5s ease-in-out infinite 0.45s')).toBe('mixed');
  });

  // `.gr-record`/`gr-record-glow` (the pre-carta screen's personal-record badge)
  // is gone — the Carta do lance folds a personal record into the rarity rule
  // (goalCard.ts#isRareGoal) and shows it via the foil frame, not a separate
  // badge. The card has 2 continuous keyframes of its own: `gc-holo`/
  // `gc-rare-glow` (the rare foil's drift + pulse).
  it('found at least the known continuous keyframes (pulse, status-breathe, gr-rating-glow, gc-holo, gc-rare-glow, tournament-glow)', () => {
    for (const k of ['pulse', 'status-breathe', 'gr-rating-glow', 'gc-holo', 'gc-rare-glow', 'tournament-glow']) {
      expect(infiniteKeyframes.has(k), `${k} should have been classified as continuous`).toBe(true);
    }
  });

  it('the only MIXED selectors (entrance + continuous in the same `animation:`) are the ones already handled separately — if a 4th shows up, someone needs to decide the treatment before this test passes', () => {
    // Includes `.gc-emb-burst` (the Carta do lance's emblem: burst-in entrance + breathe loop in the SAME `animation:`).
    // Same treatment as `.tournament-scene.campeao` below (killed together,
    // no rare exception here — the emblem's breathing isn't itself the rarity
    // signal, see hud.css's own comment next to `.rare .gc-front`).
    expect([...new Set(mixed)].sort()).toEqual(['.gc-emb-burst', '.moment.rare', '.tournament-scene.campeao']);
  });

  // .team-panel.right only swaps the NAME via `animation-name:` (not the whole
  // `animation:`) — the extractor above doesn't catch animation-name on purpose
  // (negative regex), so this is the test's only manual entry, with the reason
  // written here instead of hidden in a bigger list.
  const EXTRA_MANUAL_ENTRANCE = ['.team-panel.right'];
  // .tournament-scene.campeao is MIXED (cut-in + tournament-glow) but follows the
  // pre-existing decision to kill both together under
  // reduced-motion — the calm mirror replicates the SAME choice, not a new one.
  // .gc-emb-burst: same blanket treatment — see the note above.
  const EXTRA_MANUAL_BLANKET = ['.tournament-scene.campeao', '.gc-emb-burst'];
  // .moment: the generic check compares the selector's
  // STRING, and the rule that kills .moment's entrance can't be bare ".moment" —
  // bare would beat .moment.rare (0,2,0) by specificity and wipe out the
  // whole `animation-name` (moment-in AND pulse), killing the rare's continuous
  // pulse. The real rule is ".moment:not(.rare)" — excluded here, checked in the
  // dedicated describe right below (".moment vs .moment.rare").
  const EXCLUDE_FROM_GENERIC_CHECK = ['.moment'];

  const expectedCovered = [...pureEntrance.filter((s) => !EXCLUDE_FROM_GENERIC_CHECK.includes(s)), ...EXTRA_MANUAL_ENTRANCE, ...EXTRA_MANUAL_BLANKET];

  it('every ENTRANCE (non-infinite) animation has coverage in [data-calmo="1"]', () => {
    expect(pureEntrance.length, 'sanity: the extraction found at least one entrance').toBeGreaterThan(5);
    const missing = expectedCovered.filter((s) => !calmoKilled.has(s));
    expect(missing, `missing from [data-calmo='1'] (animation: none):\n${missing.join('\n')}`).toEqual([]);
  });

  it('every ENTRANCE (non-infinite) animation has coverage in prefers-reduced-motion', () => {
    const missing = expectedCovered.filter((s) => !reduceKilled.has(s));
    expect(missing, `missing from @media (prefers-reduced-motion: reduce) (animation: none):\n${missing.join('\n')}`).toEqual([]);
  });

  // MOTION RULE: reduced-motion and --fx-level: 0 = NO loop; calm = only the
  // rare's pulse. There is no test that "calm leaves the live loops running":
  // that requirement was replaced by the opposite one on purpose. The
  // "decorative ones are killed under calm" case (.gc-row, .gc-gol::before,
  // .gc-sheen) is REQUIRED by the exhaustive test below, and the survivor
  // (.rare .gc-front) is asserted alive there too.
  //
  // This describe does NOT check "nothing calm-killed BY MISTAKE" against a
  // hand-maintained allowlist of what calm IS allowed to touch — a list that
  // has to be remembered and updated, and .clock em/.banner.tilt would slip
  // through because nobody's list includes them. It applies the INVERSE,
  // exhaustive rule: "calm = zero loop except the raro signal" — EVERY
  // continuous (infinite) animation in hud.css's base layer must be
  // calm-killed, with ONE explicit exception. Reduced-motion has NO exception
  // at all (stricter than calm) — not even the raro signal.
  //
  // `.rare .gc-front` (the Carta do lance's own rare glow) is the ONLY
  // survivor under calm. `.moment.rare` (the live
  // board's rare glow) does NOT appear here at all — it's `mixed` (entrance +
  // pulse in the SAME `animation:`), not `pureContinuous`, and is proven by
  // its own dedicated describe below.
  const RARE_SURVIVES_CALM = ['.rare .gc-front'];

  it('EVERY continuous (infinite) animation in hud.css dies under calm, except the documented raro signal — derived from the file, not a hand-picked list', () => {
    const shouldDieUnderCalm = pureContinuous.filter((s) => !RARE_SURVIVES_CALM.includes(s));
    const notKilled = shouldDieUnderCalm.filter((s) => !calmoKilled.has(s));
    expect(notKilled, `continuous animation(s) NOT silenced under calm (and not the documented raro exception):\n${notKilled.join('\n')}`).toEqual([]);
    for (const rare of RARE_SURVIVES_CALM) {
      expect(calmoKilled.has(rare), `${rare} is the documented raro exception — calm must NOT kill it`).toBe(false);
    }
  });

  it('EVERY continuous (infinite) animation in hud.css dies under reduced-motion — no exception at all, not even the raro signal', () => {
    const notKilled = pureContinuous.filter((s) => !reduceKilled.has(s));
    expect(notKilled, `continuous animation(s) NOT silenced under reduced-motion:\n${notKilled.join('\n')}`).toEqual([]);
  });

  it('none of the new calm/reduce rules touch `transition:` (only `animation`/`animation-duration`)', () => {
    // marks the start of the block by real CODE (its 1st selector), not by
    // comment text — the comment is already gone from `CSS`'s stripComments().
    const idx = CSS.indexOf(":root:root[data-calmo='1'] .pause-overlay");
    expect(idx, '"entrance choreography" block not found (marker: .pause-overlay)').toBeGreaterThan(-1);
    expect(CSS.slice(idx)).not.toMatch(/[^-]transition\s*:/);
  });

  // ── specificity: the list above has to beat the default skin, not just
  // exist. broadcast/skin.css swaps .demo-badge/.rtable/.moment::after for its
  // own keyframes with a [data-theme='broadcast'] selector (0,2,0) — a
  // lone [data-calmo='1'] (0,2,0 too) would tie and lose by import order
  // (Hud.tsx loads the skin AFTER the core).
  //
  // RESTRICTED specificity calculator: a naive one would count `:where()` as a
  // pseudo-class (it's always 0), `:not()/:is()/:has()` as a fixed 1 (it's
  // actually the specificity of the MOST specific argument), a legacy
  // pseudo-element (`:before`/`:after`, 1 colon) as a pseudo-class, and wouldn't
  // count type selectors — and the `:not(.rare)` rule depends on exactly the
  // `:not()` handling. Instead of trying to cover all of CSS, this one only understands the
  // vocabulary hud.css actually uses (id/class/attribute/`:root`/
  // `:not()`/`::pseudo-element`/`html`/`body`) and THROWS on a selector outside
  // that vocabulary — fail loud, never miscount silently.
  const KNOWN_PSEUDO_CLASSES = new Set(['root']); // :not()/:is()/:has()/:where() are functional, handled separately below
  const LEGACY_PSEUDO_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter']);
  const FUNCTIONAL_ZERO = new Set(['where']); // specificity 0, ALWAYS, but the argument still has to be valid syntax
  const FUNCTIONAL_MAX_OF_ARG = new Set(['not', 'is', 'has']); // specificity = that of the list's most specific argument
  const KNOWN_TYPES = new Set(['html', 'body']);

  type Spec = [number, number, number];
  const addSpec = (a: Spec, b: Spec): Spec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const maxSpec = (a: Spec, b: Spec): Spec => {
    if (a[0] !== b[0]) return a[0] > b[0] ? a : b;
    if (a[1] !== b[1]) return a[1] > b[1] ? a : b;
    return a[2] >= b[2] ? a : b;
  };

  function specificity(selector: string): Spec {
    let i = 0;
    let total: Spec = [0, 0, 0];
    const fail = (why: string) => {
      throw new Error(`specificity: ${why} in "${selector}" (position ${i}) — unsupported vocabulary, extend the calculator on purpose`);
    };
    while (i < selector.length) {
      const c = selector[i];
      if (/\s|>|\+|~/.test(c)) {
        i++;
        continue;
      } // combinator: doesn't count
      if (c === '*') {
        i++;
        continue;
      } // universal: always 0
      if (c === '#') {
        const m = /^#[\w-]+/.exec(selector.slice(i));
        if (!m) fail("'#' without a valid id name after it");
        total = addSpec(total, [1, 0, 0]);
        i += m![0].length;
        continue;
      }
      if (c === '.') {
        const m = /^\.[\w-]+/.exec(selector.slice(i));
        if (!m) fail("'.' without a valid class name after it");
        total = addSpec(total, [0, 1, 0]);
        i += m![0].length;
        continue;
      }
      if (c === '[') {
        const end = selector.indexOf(']', i);
        if (end === -1) fail("'[' without a closing ']'");
        total = addSpec(total, [0, 1, 0]);
        i = end + 1;
        continue;
      }
      if (c === ':') {
        const isPseudoElement = selector[i + 1] === ':';
        const nameStart = i + (isPseudoElement ? 2 : 1);
        const m = /^[\w-]+/.exec(selector.slice(nameStart));
        if (!m) fail("':' without a valid pseudo name after it");
        const name = m![0];
        const afterName = nameStart + name.length;
        if (isPseudoElement) {
          total = addSpec(total, [0, 0, 1]);
          i = afterName;
          continue;
        }
        if (LEGACY_PSEUDO_ELEMENTS.has(name)) {
          total = addSpec(total, [0, 0, 1]); // legacy :before/:after = pseudo-ELEMENT
          i = afterName;
          continue;
        }
        if (selector[afterName] === '(') {
          const close = selector.indexOf(')', afterName);
          if (close === -1) fail(`':${name}(' without a closing ')'`);
          const arg = selector.slice(afterName + 1, close);
          if (FUNCTIONAL_ZERO.has(name)) {
            specificity(arg); // validates syntax, but :where() adds nothing
          } else if (FUNCTIONAL_MAX_OF_ARG.has(name)) {
            let best: Spec = [0, 0, 0];
            for (const part of arg.split(',').map((p) => p.trim())) best = maxSpec(best, specificity(part));
            total = addSpec(total, best);
          } else {
            fail(`functional pseudo-class ":${name}(...)" not supported`);
          }
          i = close + 1;
          continue;
        }
        if (!KNOWN_PSEUDO_CLASSES.has(name)) fail(`pseudo-class ":${name}" not supported`);
        total = addSpec(total, [0, 1, 0]);
        i = afterName;
        continue;
      }
      const m = /^[\w-]+/.exec(selector.slice(i));
      if (!m) fail(`caractere inesperado '${c}'`);
      if (!KNOWN_TYPES.has(m![0])) fail(`type selector "${m![0]}" not supported`);
      total = addSpec(total, [0, 0, 1]);
      i += m![0].length;
    }
    return total;
  }
  function beats(a: Spec, b: Spec): boolean {
    return a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2];
  }

  it('guards the specificity calculator itself on known cases (including :not() and legacy)', () => {
    expect(specificity("[data-theme='broadcast'] .demo-badge")).toEqual([0, 2, 0]);
    expect(specificity(":root:root[data-calmo='1'] .demo-badge")).toEqual([0, 4, 0]);
    expect(specificity("[data-theme='broadcast'] .moment::after")).toEqual([0, 2, 1]);
    expect(specificity(":root:root[data-calmo='1'] .moment::after")).toEqual([0, 4, 1]);
    expect(beats(specificity(":root:root[data-calmo='1'] .demo-badge"), specificity("[data-theme='broadcast'] .demo-badge"))).toBe(true);
    // :not(.rare) adds the ARGUMENT's specificity (one class = 0,1,0), not a fixed 1
    expect(specificity('.moment:not(.rare)')).toEqual([0, 2, 0]);
    expect(specificity(":root:root[data-calmo='1'] .moment:not(.rare)")).toEqual([0, 5, 0]);
    // :where() is ALWAYS 0, even with a "heavy" argument
    expect(specificity(':where(#a.b.c)')).toEqual([0, 0, 0]);
    // legacy pseudo-element (1 colon) counts as a pseudo-ELEMENT, not a pseudo-class
    expect(specificity('.x:after')).toEqual([0, 1, 1]);
    // syntax outside the known vocabulary throws, doesn't miscount
    expect(() => specificity('.x:hover')).toThrow();
    expect(() => specificity('div.x')).toThrow();
    expect(() => specificity('.x:where(:unsupported)')).toThrow();
  });

  it('calm coverage for .demo-badge/.rtable/.moment::after beats broadcast by specificity (not by order)', () => {
    const broadcastSkin = readFileSync(join(HUD_DIR, 'skins', 'broadcast', 'skin.css'), 'utf8');
    const CONFLICTS = ['.demo-badge', '.rtable', '.moment::after'];
    for (const bare of CONFLICTS) {
      expect(calmoKilled.has(bare), `${bare} has to be covered in [data-calmo='1']`).toBe(true);
      const escaped = bare.replace(/[.[\]='*]/g, (c) => `\\${c}`);
      const broadcastRule = broadcastSkin.match(new RegExp(`\\[data-theme='broadcast'\\]\\s*${escaped}\\s*\\{[^}]*animation`));
      expect(broadcastRule, `${bare} should have an animation override in broadcast/skin.css (otherwise there is nothing to beat)`).not.toBeNull();
      const mineSpec = specificity(`:root:root[data-calmo='1'] ${bare}`);
      const theirsSpec = specificity(`[data-theme='broadcast'] ${bare}`);
      expect(beats(mineSpec, theirsSpec), `[data-calmo] specificity for ${bare} (${mineSpec}) has to beat broadcast's (${theirsSpec})`).toBe(
        true,
      );
    }
  });

  // ───────────────────────────────────────────────────────────────────────
  // The rule that kills `.moment`'s entrance can't be
  // bare `.moment` — bare (0,4,0 under calm) BEATS `.moment.rare`
  // (0,2,0) by specificity and `animation: none` resets the WHOLE
  // `animation-name` (wipes out moment-in AND pulse), and the positional
  // duration override doesn't give the name back. It has to be `.moment:not(.rare)`.
  // A text REGEX ("preserves the pulse") would be a
  // false positive, because it never computes WHO WINS the cascade for
  // `.moment.rare`. This one resolves the real cascade
  // (specificity + order + which longhand each rule declares) for both modes.
  describe('.moment vs .moment.rare: the entrance dies, the pulse survives — proven by cascade', () => {
    type AnimRule = { selectorFull: string; prop: 'animation' | 'animation-duration'; value: string; index: number };

    // finds every rule whose selector (one of the parts split by comma,
    // WITH or WITHOUT the calm prefix) is EXACTLY `bare` — the same way
    // calmoKilled/reduceKilled already work, except it returns the WHOLE
    // declaration (prop + value + position), not just "exists". `selectorFull`
    // only records the PART that matched (not the whole 26-selector list of
    // the calm/reduce rule) — recording the whole list breaks both
    // compoundMatches (sees ".pause-overlay,..." and gives up on the 1st token) and
    // specificity() (comma isn't a supported vocabulary, and it would throw).
    function findRules(css: string, bare: string): AnimRule[] {
      const out: AnimRule[] = [];
      const wanted = new Set([bare, `:root:root[data-calmo='1'] ${bare}`]);
      for (const rule of ruleBlocks(css)) {
        const braceIdx = rule.indexOf('{');
        const selectorsText = rule.slice(0, braceIdx).trim();
        const selectors = selectorsText.split(',').map((s) => s.trim());
        const matched = selectors.find((s) => wanted.has(s));
        if (!matched) continue;
        const body = rule.slice(braceIdx);
        const anim = body.match(/animation:\s*([^;]+);/);
        const dur = body.match(/animation-duration:\s*([^;]+);/);
        const index = css.indexOf(rule);
        if (anim) out.push({ selectorFull: matched, prop: 'animation', value: anim[1].trim(), index });
        if (dur) out.push({ selectorFull: matched, prop: 'animation-duration', value: dur[1].trim(), index });
      }
      return out;
    }

    // real matching against a classList (no hardcoding "I know it
    // matches") — only understands `.class` and `:not(...)`, which is the whole
    // vocabulary used in the .moment/.moment.rare rules.
    function compoundMatches(compound: string, classList: string[]): boolean {
      let i = 0;
      while (i < compound.length) {
        if (compound[i] === '.') {
          const m = /^\.[\w-]+/.exec(compound.slice(i));
          if (!m) throw new Error(`compoundMatches: invalid '.' in "${compound}"`);
          if (!classList.includes(m[0].slice(1))) return false;
          i += m[0].length;
          continue;
        }
        if (compound.startsWith(':not(', i)) {
          const close = compound.indexOf(')', i);
          if (close === -1) throw new Error(`compoundMatches: ':not(' with no closing ')' in "${compound}"`);
          if (compoundMatches(compound.slice(i + 5, close), classList)) return false;
          i = close + 1;
          continue;
        }
        throw new Error(`compoundMatches: unsupported token in "${compound.slice(i)}"`);
      }
      return true;
    }

    // minimal decomposer for the `animation` shorthand — only this file's
    // real vocabulary: a bare name, var(--dur-*) (duration, in the order it
    // appears), var(--ease-*)/easing keyword (ignored in this proof),
    // "infinite"/number (iteration-count), both/forwards/backwards (ignored).
    function decompose(value: string): { name: string[]; duration: string[]; iteration: string[] } {
      if (value.trim() === 'none') return { name: ['none'], duration: [], iteration: [] };
      const name: string[] = [];
      const duration: string[] = [];
      const iteration: string[] = [];
      const EASE_KEYWORDS = new Set(['ease', 'linear', 'ease-in', 'ease-out', 'ease-in-out', 'step-start', 'step-end']);
      const FILL_KEYWORDS = new Set(['both', 'forwards', 'backwards']);
      for (const seg of value.split(',').map((s) => s.trim())) {
        const tokens = seg.split(/\s+/);
        let segIteration = '1';
        let segName = '';
        const segDuration = tokens.find((t) => /^var\(--dur-/.test(t)) ?? '0s';
        for (const tok of tokens) {
          // ANY var(--dur-*) is ignored here — the 1st already became segDuration
          // above; a 2nd one (delay) doesn't matter for this test, but it STILL has
          // to be skipped, or it falls into the name catch-all by mistake.
          if (/^var\(--dur-/.test(tok)) continue;
          if (tok === 'infinite' || /^\d+$/.test(tok)) {
            segIteration = tok;
            continue;
          }
          if (/^var\(--ease-/.test(tok) || EASE_KEYWORDS.has(tok) || FILL_KEYWORDS.has(tok)) continue;
          segName = tok;
        }
        name.push(segName);
        duration.push(segDuration);
        iteration.push(segIteration);
      }
      return { name, duration, iteration };
    }

    it('guards its own decomposer on known samples', () => {
      expect(decompose('moment-in var(--dur-base) var(--ease-broadcast)')).toEqual({
        name: ['moment-in'],
        duration: ['var(--dur-base)'],
        iteration: ['1'],
      });
      expect(decompose('moment-in var(--dur-slow) var(--ease-broadcast), pulse var(--dur-pulse) ease-in-out infinite var(--dur-slow)')).toEqual({
        name: ['moment-in', 'pulse'],
        duration: ['var(--dur-slow)', 'var(--dur-pulse)'],
        iteration: ['1', 'infinite'],
      });
      expect(decompose('none')).toEqual({ name: ['none'], duration: [], iteration: [] });
    });

    it('guards its own compoundMatches', () => {
      expect(compoundMatches('.moment', ['moment', 'rare'])).toBe(true);
      expect(compoundMatches('.moment.rare', ['moment', 'rare'])).toBe(true);
      expect(compoundMatches('.moment:not(.rare)', ['moment', 'rare'])).toBe(false); // this is the heart of the bug
      expect(compoundMatches('.moment:not(.rare)', ['moment'])).toBe(true);
    });

    const TARGET = ['moment', 'rare']; // MomentBoard.tsx's real classList when the moment is rare

    // finds the [start, end) spans of every
    // `@media (prefers-reduced-motion: reduce) { ... }` block in the file, matching
    // real braces (the file has several such blocks, including the
    // pre-existing one for .gr-delta/.tournament-scene and the new one at the
    // end) — you can't just find the "first `}`" with regex, there's a nested rule inside.
    function reduceMediaSpans(css: string): [number, number][] {
      const spans: [number, number][] = [];
      const re = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(css))) {
        let depth = 1;
        let i = m.index + m[0].length;
        while (i < css.length && depth > 0) {
          if (css[i] === '{') depth++;
          else if (css[i] === '}') depth--;
          i++;
        }
        spans.push([m.index, i]);
      }
      return spans;
    }
    const REDUCE_SPANS = reduceMediaSpans(CSS);

    // classifies each occurrence found by WHERE it lives, not by which
    // property it declares (the previous version used "prop === 'animation' =>
    // base", which only worked for .moment.rare by coincidence — for
    // bare .moment, the reduce rule ALSO uses the `animation` shorthand, and
    // the heuristic misclassified it; caught here by the real position inside
    // an actual @media reduce block).
    function classify(r: AnimRule): 'base' | 'calmo' | 'reduce' {
      if (r.selectorFull.startsWith(":root:root[data-calmo='1']")) return 'calmo';
      return REDUCE_SPANS.some(([s, e]) => r.index >= s && r.index < e) ? 'reduce' : 'base';
    }

    function resolve(context: 'calmo' | 'reduce') {
      const found = [...findRules(CSS, '.moment'), ...findRules(CSS, '.moment.rare'), ...findRules(CSS, '.moment:not(.rare)')];
      const candidates = found.filter((r) => {
        const bare = r.selectorFull.replace(/^:root:root\[data-calmo='1'\]\s*/, '');
        if (!compoundMatches(bare, TARGET)) return false;
        const kind = classify(r);
        return kind === 'base' || kind === context;
      });

      function winner(prop: 'animation' | 'animation-duration'): AnimRule {
        const relevant = candidates.filter((r) => r.prop === prop || (prop === 'animation-duration' && r.prop === 'animation'));
        expect(relevant.length, `no candidate ${prop} rule for .moment.rare in ${context}`).toBeGreaterThan(0);
        return relevant.reduce((best, r) => {
          const rSpec = specificity(r.selectorFull);
          const bestSpec = specificity(best.selectorFull);
          const rWins = beats(rSpec, bestSpec) || (JSON.stringify(rSpec) === JSON.stringify(bestSpec) && r.index > best.index);
          return rWins ? r : best;
        });
      }

      const nameWinner = winner('animation'); // animation-duration alone NEVER sets animation-name
      const durationWinner = winner('animation-duration');
      const nameDecomp = decompose(nameWinner.value);
      const duration = durationWinner.prop === 'animation-duration' ? durationWinner.value.split(',').map((s) => s.trim()) : decompose(durationWinner.value).duration;
      return { name: nameDecomp.name, duration, iteration: nameDecomp.iteration };
    }

    it('sanity: there are exactly 3 declarations for .moment.rare (base + calm override + reduce override) — if this changes, the classification below needs revisiting', () => {
      expect(findRules(CSS, '.moment.rare')).toHaveLength(3);
    });

    it('the rule that kills .moment (calm and reduce) uses :not(.rare) — never bare, never ".moment.rare" directly in animation:none', () => {
      expect(calmoKilled.has('.moment:not(.rare)'), 'calm mode has to kill .moment:not(.rare)').toBe(true);
      expect(calmoKilled.has('.moment'), 'bare .moment in animation:none would kill .moment.rare too (animation-name included)').toBe(false);
      expect(reduceKilled.has('.moment:not(.rare)'), 'reduce has to kill .moment:not(.rare)').toBe(true);
      expect(reduceKilled.has('.moment'), 'bare .moment in animation:none would break the symmetry with calm mode').toBe(false);
    });

    // Reduced-motion kills EVERY loop, the rare pulse included (accessibility +
    // parity with the Carta do lance, whose OWN rare signal — `.rare .gc-front`
    // — dies under reduced-motion and survives only calm). Calm keeps the rare
    // pulse via a positional `animation-duration` override: it's the one mode
    // where the rare pulse is the point.
    // The pulse uses a dedicated `moment-rare-pulse` keyframe (stays purple),
    // not the shared `pulse` keyframe (its 50% swaps in --danger, red).
    it('calmo: final animation-name of .moment.rare is moment-in,moment-rare-pulse (no kill matches .rare)', () => {
      expect(resolve('calmo').name).toEqual(['moment-in', 'moment-rare-pulse']);
    });
    it('calmo: final duration is var(--dur-instant) on the entrance, var(--dur-pulse) intact on the pulse', () => {
      expect(resolve('calmo').duration).toEqual(['var(--dur-instant)', 'var(--dur-pulse)']);
    });
    it('calmo: final iteration-count keeps the pulse infinite (comes from the base — nothing overrides it)', () => {
      expect(resolve('calmo').iteration).toEqual(['1', 'infinite']);
    });

    it('reduce: .moment.rare goes fully static — animation: none beats the base entirely (name/duration/iteration all empty/none)', () => {
      const r = resolve('reduce');
      expect(r.name).toEqual(['none']);
      expect(r.duration).toEqual([]);
      expect(r.iteration).toEqual([]);
    });
  });

  // ───────────────────────────────────────────────────────────────────────
  // --delay-1..4 + `both` trap the element
  // invisible during the delay if the entrance is STILL animating when the
  // delay survives (the risk of collapsing the --dur-* TOKEN instead of
  // turning `animation` off on the consumer).
  // Today, whoever declares `animation-delay: var(--delay-N)` in the SAME
  // rule as `animation:` already falls into `pureEntrance` and is charged by
  // the coverage tests above (the selector is identical to the one the
  // calm/reduce blocks kill). The OTHER case — a delay staggered in a rule
  // MORE SPECIFIC than the animation itself (`.tr-stat:nth-child(N)`,
  // hud.css:651-653) — doesn't show up in those tests because the delay rule
  // doesn't declare any `animation:`; this section proves it also doesn't
  // declare a hidden `animation-name` (which would make that more specific
  // rule beat the base that kills the entrance and leave the delay active
  // with the name still alive).
  describe('--delay-1..4: a staggered delay in a more specific selector never outlives the entrance', () => {
    function findSplitDelayRules(css: string): string[] {
      const out: string[] = [];
      for (const rule of ruleBlocks(css)) {
        if (!/animation-delay:\s*var\(--delay-\d\)/.test(rule)) continue;
        if (/\banimation\s*:/.test(rule)) continue; // "combined": already pureEntrance, already covered above
        out.push(rule.slice(0, rule.indexOf('{')).trim());
      }
      return out;
    }

    const splitSelectors = findSplitDelayRules(CSS);

    // Includes `.gc-slabs i:nth-child(2/3)`
    // (the stinger's stagger, reusing --delay-1/-2 instead of a magic literal).
    // Same shape as .tr-stat: the base `.gc-slabs i` carries the full
    // `animation:` (and is covered generically above, no bespoke test needed
    // here), each nth-child only adds `animation-delay`.
    it('sanity: today only .gc-slabs and .tr-stat have a staggered delay in a rule separate from its own animation (if this grows, revisit this describe)', () => {
      expect(splitSelectors).toEqual([
        '.gc-slabs i:nth-child(2)',
        '.gc-slabs i:nth-child(3)',
        '.tr-stat:nth-child(2)',
        '.tr-stat:nth-child(3)',
        '.tr-stat:nth-child(4)',
      ]);
    });

    it.each(splitSelectors)('%s: the delay rule does NOT declare animation/animation-name (or it would beat, by specificity, the base that kills the entrance)', (sel) => {
      const rule = ruleBlocks(CSS).find((r) => r.slice(0, r.indexOf('{')).trim() === sel);
      expect(rule, `rule for ${sel} not found`).toBeDefined();
      expect(rule).not.toMatch(/\banimation(-name)?\s*:/);
    });

    it('the bases (.gc-slabs i, .tr-stat) that suffer the staggered delay are covered under calm AND under reduced-motion (reuses the sets already proven above)', () => {
      for (const base of ['.gc-slabs i', '.tr-stat']) {
        expect(calmoKilled.has(base), `${base} has to be in [data-calmo='1'] { animation: none }`).toBe(true);
        expect(reduceKilled.has(base), `${base} has to be in @media reduce { animation: none }`).toBe(true);
      }
    });
  });

  // ── The sweep above only reads hud.css, so a
  // loop declared in a SKIN (e.g. broadcast's OT clock border pulse animating the
  // .center-block ANCESTOR) would survive --fx-level: 0 and calm. Same rule, now over
  // every skin sheet, DERIVED from the directory — a new skin or a new loop in
  // an existing one fails here without anyone updating a list.
  // Rule: reduced-motion and --fx-level: 0 = NO loop; calm =
  // none either, except the rare's signal (that one lives in hud.css, and its
  // skin copies would be listed here on purpose).
  const SKIN_RARE_SURVIVES_CALM: string[] = [];

  interface CtxRule { selectors: string[]; body: string; media: string }
  // Flat list of rules with the @media prelude they sit in ('' = top level).
  function rulesWithMedia(css: string): CtxRule[] {
    const out: CtxRule[] = [];
    const stack: string[] = [];
    let buf = '';
    for (const ch of css) {
      if (ch === '{') {
        stack.push(buf.trim());
        buf = '';
      } else if (ch === '}') {
        const prelude = stack.pop() ?? '';
        if (!prelude.startsWith('@')) {
          out.push({
            selectors: prelude.split(',').map((x) => x.trim()),
            body: buf,
            media: stack.filter((x) => x.startsWith('@media')).join(' '),
          });
        }
        buf = '';
      } else buf += ch;
    }
    return out;
  }
  // a kill selector reduced to the loop selector it targets (.fx-off / calm prefix removed)
  const stripGate = (sel: string) =>
    sel
      .replace(/:root:root\[data-calmo='1'\]/g, '')
      .replace(/(^|\s)\.fx-off(?=\s|$)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();

  const SKINS_DIR = join(HUD_DIR, 'skins');
  const skinSheets = readdirSync(SKINS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => ({ skin: d.name, path: join(SKINS_DIR, d.name, 'skin.css') }))
    .filter((f) => existsSync(f.path))
    .map((f) => ({ ...f, rules: rulesWithMedia(stripComments(readFileSync(f.path, 'utf8'))) }));
  const isLoop = (body: string) => /animation(?:-iteration-count)?\s*:[^;]*\binfinite\b/.test(body);
  const isNone = (body: string) => /(?:^|[;\s])animation\s*:\s*none\s*(?:;|$)/.test(body);

  it('sanity: the sweep found the skin sheets and the known OT-clock loop in broadcast', () => {
    expect(skinSheets.map((f) => f.skin)).toEqual(expect.arrayContaining(['broadcast', 'reference']));
    const bc = skinSheets.find((f) => f.skin === 'broadcast')!;
    const loops = bc.rules.filter((r) => isLoop(r.body)).flatMap((r) => r.selectors);
    expect(loops).toContain("[data-theme='broadcast'] .center-block:has(.clock.ot)");
  });

  for (const sheet of skinSheets) {
    const loops = sheet.rules.filter((r) => isLoop(r.body)).flatMap((r) => r.selectors);
    const kills = sheet.rules.filter((r) => isNone(r.body));
    const loopSpec = (sel: string) => specificity(sel);
    const killedBy = (loop: string, gate: (r: CtxRule, sel: string) => boolean) =>
      kills.some((r) => r.selectors.some((k) => gate(r, k) && stripGate(k) === loop && beats(specificity(k), loopSpec(loop))));

    it(`skin "${sheet.skin}": every continuous loop dies under reduced-motion`, () => {
      const missing = loops.filter((l) => !kills.some((r) => /prefers-reduced-motion:\s*reduce/.test(r.media) && r.selectors.includes(l)));
      expect(missing, `loop(s) in ${sheet.skin}/skin.css with no reduced-motion kill:\n${missing.join('\n')}`).toEqual([]);
    });

    it(`skin "${sheet.skin}": every continuous loop dies under --fx-level: 0 (.fx-off), with a rule that BEATS the loop's specificity`, () => {
      const missing = loops.filter((l) => !killedBy(l, (r, k) => r.media === '' && /(^|\s)\.fx-off(\s|$)/.test(k)));
      expect(missing, `loop(s) in ${sheet.skin}/skin.css that survive .fx-off:\n${missing.join('\n')}`).toEqual([]);
    });

    it(`skin "${sheet.skin}": every continuous loop dies under calm ([data-calmo='1']), except the documented raro signal`, () => {
      const missing = loops
        .filter((l) => !SKIN_RARE_SURVIVES_CALM.includes(l))
        .filter((l) => !killedBy(l, (r, k) => r.media === '' && k.includes("[data-calmo='1']")));
      expect(missing, `loop(s) in ${sheet.skin}/skin.css that survive calm:\n${missing.join('\n')}`).toEqual([]);
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────
// The plate/foil/top-light work
// must show up beyond the `reference` skin (no skin.css override) — under
// `broadcast` (DEFAULT_SKIN, skins/registry.ts), the skin's OWN, MORE
// SPECIFIC rules for the same selectors silently win every property they
// both declare, `.moment.rare`'s `border` shorthand even resetting
// `border-image` to `none` in the process. Verified empirically by CDP
// (getComputedStyle under `data-theme='broadcast'`).
describe('scoreboard plates: fixes hold under the DEFAULT skin (broadcast), not just reference', () => {
  const BROADCAST_CSS = stripComments(readFileSync(join(HUD_DIR, 'skins', 'broadcast', 'skin.css'), 'utf8'));

  it('.moment.rare.fx-off silences the rare pulse under --fx-level:0 — no OS media query involved (MomentBoard.tsx reads the token once via anim.ts#useFxLevelOff, same technique as the Carta do lance)', () => {
    expect(CSS).toMatch(/\.moment\.rare\.fx-off\s*\{\s*animation:\s*none;?\s*\}/);
  });

  it("broadcast's .moment.rare override explicitly beats the generic glass-panel rule by DOUBLING the attribute selector — (0,4,0) vs the panel rule's (0,3,0) — same idiom hud.css already uses for :root:root[data-calmo='1'], not a source-order coincidence", () => {
    const panelRule = BROADCAST_CSS.match(/\[data-theme='broadcast'\]\s*\.live-right > \*:not\(\.topscorers\)\s*\{[^}]*border:/);
    expect(panelRule, "sanity: the generic panel rule (border: 1px solid var(--border)) should still exist — this test proves something beats it, not that it's gone").not.toBeNull();
    const rareOverride = BROADCAST_CSS.match(/\[data-theme='broadcast'\]\[data-theme='broadcast'\]\s*\.moment\.rare\s*\{[^}]*border-image:\s*var\(--foil-rare\)/);
    expect(rareOverride, 'broadcast/skin.css needs a doubled-attribute .moment.rare rule declaring border-image — otherwise `border` (a shorthand) resets it to `none` under the DEFAULT skin').not.toBeNull();
  });

  it("broadcast's .team-block carries the plate-3b top light (radial highlight + --glow-team) — the skin's OWN background/box-shadow (0,2,0) beats the core's (0,1,0), so the skin needs its OWN copy of the light, not just the core's", () => {
    const rule = BROADCAST_CSS.match(/\[data-theme='broadcast'\]\s*\.team-block\s*\{[^}]*\}/);
    expect(rule, '.team-block rule not found in broadcast/skin.css').not.toBeNull();
    expect(rule![0]).toMatch(/radial-gradient/);
    expect(rule![0]).toMatch(/var\(--glow-team\)/);
  });

  it("broadcast's .pcard carries the top edge light (team-tinted inset) as the FIRST box-shadow layer (box-shadow stacking: the first shadow in the list paints on top)", () => {
    const rule = BROADCAST_CSS.match(/\[data-theme='broadcast'\]\s*\.pcard\s*\{[^}]*\}/);
    expect(rule, '.pcard rule not found in broadcast/skin.css').not.toBeNull();
    expect(rule![0]).toMatch(/box-shadow:\s*inset 0 1px 0 color-mix\(in srgb, var\(--team\) 65%, white\)/);
  });
});

// The owner question's translated text must follow the script, like
// .sl-title/.sl-sub do — a literal 3px tracking breaks Arabic ligatures and over-spaces CJK/Hebrew.
describe('owner question (.oq-*): tracking and caps follow the script', () => {
  const rules = ruleBlocks(CSS).filter((b) => /\.owner-ask \.oq-(title|meta|btn)\s*(,|\{)/.test(b) && /letter-spacing/.test(b));
  it('finds the three text rules', () => {
    expect(rules.length).toBeGreaterThanOrEqual(3);
  });
  it('none uses the fixed --tracking-caps or a literal uppercase', () => {
    for (const b of rules) {
      expect(b).not.toMatch(/--tracking-caps/);
      expect(b).not.toMatch(/text-transform:\s*uppercase/);
      expect(b).toMatch(/letter-spacing:\s*var\(--tracking-script\)/);
      expect(b).toMatch(/text-transform:\s*var\(--caps-script\)/);
    }
  });
  it('buttons show a focus ring and do not select text on double click', () => {
    expect(CSS).toMatch(/\.owner-ask \.oq-btn:focus-visible\s*\{[^}]*outline/);
    expect(CSS).toMatch(/\.owner-ask \.oq-btn\s*\{[^}]*user-select:\s*none/);
    expect(CSS).toMatch(/\.owner-ask \.oq-title\s*,?[^{]*\{[^}]*user-select:\s*none/);
  });
});

// The owner question is the footer strip of the waiting screen, never an extra row of `.idle`. As a third
// row (`1fr auto auto`) it covered 64px of the session panel in 1080p with three profiles. The runtime guard is
// a browser measurement script (CDP); these are the static checks that run in CI.
describe('owner question: footer strip, not a third grid row', () => {
  it('.idle has exactly two rows (middle band, footer band) in every rule', () => {
    const rows = ruleBlocks(CSS).filter((b) => /grid-template-rows/.test(b) && /^\s*\.idle(\.[\w-]+)?\s*\{/.test(b));
    expect(rows.length).toBeGreaterThan(0);
    for (const b of rows) expect(b).toMatch(/grid-template-rows:\s*1fr auto\s*;/);
    expect(CSS).not.toMatch(/\.has-owner-ask/);
  });
  it('the question has no fixed/centered width of its own and is never absolutely positioned', () => {
    const own = ruleBlocks(CSS).filter((b) => /^\s*\.owner-ask\s*\{/.test(b)); // the base rule and the taller-than-3:2 one
    expect(own.length).toBeGreaterThanOrEqual(1);
    for (const b of own) {
      expect(b).not.toMatch(/position:\s*(absolute|fixed)/);
      expect(b).not.toMatch(/(^|[\s;{])width:/);
      expect(b).not.toMatch(/justify-self:\s*center/);
    }
  });
  it('rows are auto-placed: no part of the question pins itself to a grid row (confirmation + question never share row 1)', () => {
    // every way to pin an item to a line: the shorthands and the start/end longhands
    for (const b of ruleBlocks(CSS).filter((b) => /\.owner-ask\b/.test(b))) expect(b).not.toMatch(/(^|[\s;{])grid-(row|area)(-start|-end)?\s*:/);
  });
  it('the ticker and the strip read the same footer-line height (--b3-h), so one profile moves nothing by construction', () => {
    expect(CSS).toMatch(/\.idle-band\[data-band='rodape'\]\s*\{[^}]*--b3-h:/);
    expect(CSS).toMatch(/\.bests-ticker\s*\{[^}]*padding:\s*var\(--b3-pad\)[^}]*font-size:\s*var\(--b3-fs\);\s*line-height:\s*var\(--b3-lh\)/);
    expect(CSS).toMatch(/\.owner-ask\s*\{[^}]*min-height:\s*var\(--b3-h\)/);
  });
  it('"I have no other account" is frameless, away from "not me"', () => {
    expect(CSS).toMatch(/\.owner-ask \.oq-btn\.oq-quiet\s*\{[^}]*border-color:\s*transparent/);
    expect(CSS).toMatch(/\.owner-ask \.oq-actions\s*\{[^}]*gap:\s*2\.4vw/);
  });
  it('the strip sits in the Idle footer band (DOM guard lives in Hud.ownerFooter.test.tsx)', () => {
    const hud = readFileSync(join(HUD_DIR, 'Hud.tsx'), 'utf8');
    expect(hud).toMatch(/data-band="rodape">\s*\{ownerPrompt \?/);
  });
});

// The player cards breathe at 1080p and stay IDENTICAL at 720p. Space and labels scale with the screen height
// from 720px, with a ceiling, and only spend the room the card really has (3v3/4v4 cards are shorter). Derived from the
// source (the clamp()s are read from hud.css and evaluated), so a rewrite that moves the 720p value, drops the ceiling,
// drops the room limit or detaches a label from the ramp fails here. The runtime guard is
// a browser measurement script (CDP: 720p pixel-equal to the previous layout, nothing overflows that did not before).
describe('player cards: breathing room scales with the height and the room, 720p unchanged', () => {
  const RAMP = /clamp\(\s*([\d.]+)px\s*,\s*min\(\s*calc\(\s*([\d.]+)px\s*\+\s*\(100vh\s*-\s*720px\)\s*\*\s*([\d.]+)\s*\)\s*,\s*calc\(\s*([\d.]+)px\s*\+\s*var\(--pc-room\)\s*\*\s*([\d.]+)\s*\)\s*\)\s*,\s*([\d.]+)px\s*\)/;
  const ramp = (decl: string) => {
    const m = RAMP.exec(decl);
    if (!m) return null;
    const [floor, base, k, base2, kRoom, cap] = m.slice(1).map(Number);
    // room = free px of the card beyond its 720p-recipe content; Infinity = a card with all the room in the world
    return { floor, base, base2, cap, kRoom, at: (vh: number, room = Infinity) => Math.min(cap, Math.max(floor, Math.min(base + (vh - 720) * k, base2 + room * kRoom))) };
  };
  const decl = (selectorRe: RegExp, prop: string) => {
    for (const b of ruleBlocks(CSS)) {
      if (!selectorRe.test(b.slice(0, b.indexOf('{')).trim())) continue;
      const m = new RegExp(`(?:^|[;{\\s])${prop}\\s*:\\s*([^;}]+)`).exec(b);
      if (m) return m[1].trim();
    }
    return null;
  };
  // [name, selector, property, value measured at 1280x720 on master, ceiling]
  const RAMPS: Array<[string, RegExp, string, number, number]> = [
    ['.pcard gap', /^\.pcard$/, 'gap', 1, 12],
    ['.pcard vertical padding', /^\.pcard$/, '--pc-pad-y', 3, 14],
  ];
  for (const [name, sel, prop, at720, cap] of RAMPS) {
    it(`${name}: ${at720}px at 720p (as on master), ramps up, capped at ${cap}px, never past the card's room`, () => {
      const d = decl(sel, prop);
      expect(d, `${name} must declare ${prop} as clamp(floor, min(height ramp, room ramp), ceiling)`).not.toBeNull();
      const r = ramp(d!);
      expect(r, `${name}: ${d}`).not.toBeNull();
      expect(r!.at(720)).toBeCloseTo(at720, 6);
      expect(r!.at(600)).toBeCloseTo(at720, 6); // below 720p it never shrinks past today's value
      expect(r!.at(1080)).toBeGreaterThan(at720);
      expect(r!.at(1080)).toBeLessThanOrEqual(cap);
      expect(r!.cap).toBe(cap);
      expect(r!.at(2160)).toBe(cap); // ceiling holds at 4K
      expect(r!.at(900)).toBeLessThan(r!.at(1080)); // continuous, not a step
      expect(r!.base).toBe(at720); // both ramps start at the 720p value
      expect(r!.base2).toBe(at720);
      expect(r!.at(2160, 0)).toBe(at720); // a card with no room stays at the 720p recipe at ANY screen height
      expect(r!.at(1080, 5)).toBeLessThan(r!.at(1080)); // little room: less breathing room than the plain ramp
    });
  }
  // The label sizes: master's own ramp (clamp(floor, k*vh, masterCap)) is the FLOOR of the new ramp, so a 3v3/4v4 card
  // with no room keeps today's label size (10px / 9px at 1080p) instead of falling back to the 720p size (8px / 7px).
  const LABEL = /clamp\(\s*([\d.]+)px\s*,\s*max\(\s*clamp\(\s*([\d.]+)px\s*,\s*([\d.]+)vh\s*,\s*([\d.]+)px\s*\)\s*,\s*min\(\s*calc\(\s*([\d.]+)px\s*\+\s*\(100vh\s*-\s*720px\)\s*\*\s*([\d.]+)\s*\)\s*,\s*calc\(\s*([\d.]+)px\s*\+\s*var\(--pc-room\)\s*\*\s*([\d.]+)\s*\)\s*\)\s*\)\s*,\s*([\d.]+)px\s*\)/;
  const label = (d: string) => {
    const m = LABEL.exec(d);
    if (!m) return null;
    const [floor, mFloor, mVh, mCap, base, k, base2, kRoom, cap] = m.slice(1).map(Number);
    const master = (vh: number) => Math.min(mCap, Math.max(mFloor, (mVh / 100) * vh));
    return { floor, base, base2, cap, kRoom, master, at: (vh: number, room = Infinity) => Math.min(cap, Math.max(floor, Math.max(master(vh), Math.min(base + (vh - 720) * k, base2 + room * kRoom)))) };
  };
  // [name, property, master's value at 720p, master's value at 1080p (the floor with no room), ceiling]
  const LABELS: Array<[string, string, number, number, number]> = [
    ['stat/points/boost labels', '--pc-label', 8, 10, 13],
    ['rating label', '--pc-label-rating', 7, 9, 11],
  ];
  for (const [name, prop, at720, master1080, cap] of LABELS) {
    it(`${name}: ${at720}px at 720p, never below master's own ramp (${master1080}px at 1080p), ramps to ${cap}px with the room`, () => {
      const d = decl(/^\.pcard$/, prop);
      expect(d, `${name} must declare ${prop} as clamp(floor, max(master ramp, min(height ramp, room ramp)), ceiling)`).not.toBeNull();
      const r = label(d!);
      expect(r, `${name}: ${d}`).not.toBeNull();
      expect(r!.at(720)).toBeCloseTo(at720, 6);
      expect(r!.at(600)).toBeCloseTo(at720, 6);
      expect(r!.at(720, 0)).toBeCloseTo(at720, 6);
      expect(r!.at(1080, 0)).toBeCloseTo(master1080, 6); // 3v3/4v4 with no room: exactly today's size, not smaller
      expect(r!.at(2160, 0)).toBeCloseTo(master1080, 6); // and master's ceiling still holds without room
      expect(r!.at(1080)).toBeGreaterThan(master1080);
      expect(r!.at(1080)).toBeLessThanOrEqual(cap);
      expect(r!.cap).toBe(cap);
      expect(r!.at(2160)).toBe(cap);
      expect(r!.at(900)).toBeLessThan(r!.at(1080));
      expect(r!.base).toBe(at720);
      expect(r!.base2).toBe(at720);
    });
  }
  // The coefficients must be checked, not just read. The room a card has is a BUDGET: what the gaps, the
  // paddings and the labels add at full ramp may not exceed it. --pc-room already subtracts 10px: 6px is the card's base
  // vertical padding (2 x 3px, already inside the 720p recipe), 2px is the card's border, so only 2px are real slack.
  // Cost model of a card with the boost row: 2 gaps + 2 paddings + the stat-label row + the rating label.
  it('the breathing room never spends more than the card has: 2 gaps + 2 paddings + labels <= room + 2px, at every room', () => {
    const g = ramp(decl(/^\.pcard$/, 'gap')!)!;
    const pad = ramp(decl(/^\.pcard$/, '--pc-pad-y')!)!;
    const lab = label(decl(/^\.pcard$/, '--pc-label')!)!;
    const rat = label(decl(/^\.pcard$/, '--pc-label-rating')!)!;
    // vh = Infinity-ish (the height ramp is at its ceiling), so the ROOM is the only limit
    for (let room = 0; room <= 400; room += 1) {
      const spent =
        2 * (g.at(4000, room) - g.at(720)) + 2 * (pad.at(4000, room) - pad.at(720)) +
        (lab.at(4000, room) - lab.at(4000, 0)) + (rat.at(4000, room) - rat.at(4000, 0));
      expect(spent, `room ${room}px`).toBeLessThanOrEqual(room + 2); // 2px = the 10px margin minus 6px base padding minus 2px border
    }
  });
  it('the label coefficients are capped too (no label may grow faster than 0.2px per px of room)', () => {
    expect(label(decl(/^\.pcard$/, '--pc-label')!)!.kRoom).toBeLessThanOrEqual(0.2);
    expect(label(decl(/^\.pcard$/, '--pc-label-rating')!)!.kRoom).toBeLessThanOrEqual(0.2);
  });
  it('1080p lands on the target values (12px gap, 13px labels, 11px Statfeed Score label)', () => {
    expect(Math.round(ramp(decl(/^\.pcard$/, 'gap')!)!.at(1080))).toBe(12);
    expect(Math.round(label(decl(/^\.pcard$/, '--pc-label')!)!.at(1080))).toBe(13);
    expect(Math.round(label(decl(/^\.pcard$/, '--pc-label-rating')!)!.at(1080))).toBe(11);
  });
  it('the labels read the ramp variables; the Statfeed Score label is scoped to the card (other screens keep their sizes)', () => {
    for (const s of [/^\.sc-label$/, /^\.pcard-points-label$/, /^\.boost-label$/]) expect(decl(s, 'font-size')).toBe('var(--pc-label)');
    expect(decl(/^\.pcard \.pcard-rating-label$/, 'font-size')).toBe('var(--pc-label-rating)');
    expect(decl(/^\.pcard-rating-label$/, 'font-size')).toBe('clamp(7px, 0.9vh, 9px)'); // the shared rule is untouched
  });
  it('the card padding reads the vertical ramp, and the inline paddings stay 18/22 (RTL/tracking untouched)', () => {
    expect(decl(/^\.pcard$/, 'padding')).toBe('var(--pc-pad-y) 18px var(--pc-pad-y) 22px');
  });
  it('the room is derived from the card height: the measured column (--pcards-h, fallback 100vh - 351px), the 8px column gap and the player count', () => {
    expect(decl(/^\.pcards$/, 'container-type')).toBeNull(); // a size container would change the content-driven column width
    expect(decl(/^\.pcards$/, 'gap')).toBe('8px'); // --pc-h subtracts 8px per gap: keep them in sync
    // the column height is the MEASURED one (--pcards-h, written by PlayerCards.tsx); the 351px estimate is only the fallback
    expect(decl(/^\.pcard$/, '--pc-h')).toBe('calc((var(--pcards-h, calc(100vh - 351px)) - 8px * (var(--pc-n) - 1)) / var(--pc-n))');
    expect(decl(/^\.pcard$/, '--pc-room')).toMatch(/^max\(0px, calc\(var\(--pc-h\) - 77px - clamp\(0px, calc\(\(100vh - 720px\) \* 0\.075\), 35px\) - 10px\)\)$/);
    const tsx = readFileSync(join(HUD_DIR, 'PlayerCards.tsx'), 'utf8');
    expect(tsx).toMatch(/'--pc-n' as string\]: Math\.max\(1, players\.length\)/);
  });
});
