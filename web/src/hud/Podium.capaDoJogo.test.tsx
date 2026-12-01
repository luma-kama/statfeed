// @vitest-environment jsdom
// web/src/hud/Podium.capaDoJogo.test.tsx
// Render coverage for the podium's "Capa do jogo": the MVP hero (record/tied/ordinal), the
// win-only choreography (stinger/marquee/confetti) staying OFF on a loss, and
// the estado-zero touch map. Same harness as GoalReplay.estados.test.tsx (own
// file, self-contained — same convention every *.test.tsx here already uses).
// Language forced to pt-BR (stubbed /api/settings/ui.lang) so the assertions
// don't depend on the test runner's navigator.languages guess.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import { buildVitrineState } from './vitrine/vitrine';
import { VITRINE_ME, VITRINE_RESUMO, VITRINE_TOUCHES } from './vitrine/fixtures';
import type { VitrineOutput } from './vitrine/useVitrine';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLDivElement;

afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

function stubFetch() {
  return vi.fn((url: string) => {
    if (url === '/api/settings/ui.lang') return Promise.resolve({ ok: true, json: () => Promise.resolve({ value: 'pt-BR' }) });
    return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
  });
}

async function montar(query: string) {
  window.history.pushState({}, '', `/hud?${query}`);
  vi.stubGlobal('fetch', stubFetch());
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud />));
  await act(async () => {}); // flushes the ui.lang fetch → pt-BR strings below
}

/** Mounts via `preview` instead of `?vitrine=` — for scenarios the URL-based
 *  vitrine can't express, like an old server that never sends `isMe` at all
 *  (rule: "isMe absent = show nothing"). */
async function montarPreview(preview: VitrineOutput) {
  vi.stubGlobal('fetch', stubFetch());
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud preview={preview} />));
  await act(async () => {});
}

describe('Podium — Capa do jogo', () => {
  it('default (win, no record): hero shows the career-MVP ordinal, no foil, stinger/marquee/confetti present', async () => {
    await montar('vitrine=postgame');
    expect(document.querySelector('.podium-result.win')).not.toBeNull();
    const hero = document.querySelector('.pod-hero');
    expect(hero, 'MVP hero block did not render').not.toBeNull();
    expect(hero!.classList.contains('rare'), 'no broken record — should NOT be foil/rare').toBe(false);
    const rib = document.querySelector('.pod-hero-rib');
    expect(rib?.textContent).toBe('42º MVP da carreira');
    // win-only choreography, all present
    expect(document.querySelector('.gc-marquee')).not.toBeNull();
    expect(document.querySelector('.gc-slabs')).not.toBeNull();
    expect(document.querySelector('.gc-confetti')).not.toBeNull();
  });

  it('&v=record: foil hero + "RECORDE PESSOAL · Mais defesas" ribbon', async () => {
    await montar('vitrine=postgame&v=record');
    const hero = document.querySelector('.pod-hero');
    expect(hero!.classList.contains('rare')).toBe(true);
    expect(document.querySelector('.pod-hero-rib')?.textContent).toBe('Recorde pessoal · Mais defesas');
  });

  it('&v=tied: foil hero + "IGUALOU O RECORDE" own text (not the broken-record ribbon)', async () => {
    await montar('vitrine=postgame&v=tied');
    const hero = document.querySelector('.pod-hero');
    expect(hero!.classList.contains('rare')).toBe(true);
    expect(document.querySelector('.pod-hero-rib')?.textContent).toBe('Igualou o recorde · Mais gols numa partida');
  });

  // A BROKEN record beats a TIED one in the SAME match.
  it('&v=tied,record together: the ribbon shows the BROKEN record (saves), not the tied one (goals)', async () => {
    await montar('vitrine=postgame&v=tied,record');
    const hero = document.querySelector('.pod-hero');
    expect(hero!.classList.contains('rare')).toBe(true);
    expect(document.querySelector('.pod-hero-rib')?.textContent).toBe('Recorde pessoal · Mais defesas');
  });

  it('&v=loss: DERROTA, neutral plate, hero STAYS (mesma hierarquia) but NO stinger/marquee/confetti', async () => {
    await montar('vitrine=postgame&v=loss');
    expect(document.querySelector('.podium-result.loss')).not.toBeNull();
    expect(document.querySelector('.podium-result.win')).toBeNull();
    // hero is structure, not celebration — still there on a loss
    expect(document.querySelector('.pod-hero')).not.toBeNull();
    // no pico choreography on a loss
    expect(document.querySelector('.gc-marquee')).toBeNull();
    expect(document.querySelector('.gc-slabs')).toBeNull();
    expect(document.querySelector('.gc-confetti')).toBeNull();
  });

  // A record on a LOSS is information, not celebration — same ribbon text, NO
  // foil, NO breathing cup. The common `.gc-emb-burst` class carries
  // `gc-breathe infinite` in hud.css, so it must NOT render on a loss: a loss
  // gets the STATIC cup (`pod-cup-still`). The effective-animation proof lives
  // in the describe block below.
  it('&v=loss,record: the ribbon still shows the record (informative), but NO foil and the cup is STATIC (no breathing burst)', async () => {
    await montar('vitrine=postgame&v=loss,record');
    expect(document.querySelector('.podium-result.loss')).not.toBeNull();
    const hero = document.querySelector('.pod-hero');
    expect(hero, 'hero should still render on a loss').not.toBeNull();
    expect(hero!.classList.contains('rare'), 'a loss never celebrates, even with a record').toBe(false);
    expect(document.querySelector('.pod-hero-rib')?.textContent).toBe('Recorde pessoal · Mais defesas');
    const cup = document.querySelector('.pod-cup');
    expect(cup!.querySelector('.pod-cup-rare'), 'no rare/breathing cup on a loss').toBeNull();
    expect(cup!.querySelector('.gc-emb-burst'), 'the looping burst class must not be on a loss').toBeNull();
    expect(cup!.querySelector('.pod-cup-still'), 'the static burst still renders (structure)').not.toBeNull();
    expect(cup!.querySelector('.pod-cup-shine'), 'no foil glint on a loss').toBeNull();
  });

  // The record/ordinal are the USER's — they only
  // belong on the hero when the hero IS the user. `otherMvp` puts a teammate
  // in the hero seat: the crown card shows NO record/ordinal at all (it isn't
  // about HALCYON), and the record moves to the session strip instead.
  it('&v=otherMvp: hero (a teammate) shows NO record/ordinal ribbon at all', async () => {
    await montar('vitrine=postgame&v=otherMvp');
    const hero = document.querySelector('.pod-hero');
    expect(hero, 'hero should still render (someone is MVP)').not.toBeNull();
    expect(hero!.classList.contains('rare')).toBe(false);
    expect(document.querySelector('.pod-hero-rib'), 'no record/ordinal ribbon — the hero is not the user').toBeNull();
  });

  it('&v=otherMvp,record: the user broke a record without being MVP — the ribbon moves to the SESSION strip, not the (other player\'s) hero', async () => {
    await montar('vitrine=postgame&v=otherMvp,record');
    expect(document.querySelector('.pod-hero-rib'), 'still nothing on the hero').toBeNull();
    const sessionRecord = document.querySelector('.pod-session-record');
    expect(sessionRecord, 'session strip should carry the record banner').not.toBeNull();
    expect(sessionRecord!.querySelector('.cap')?.textContent).toBe('Recorde pessoal');
    expect(sessionRecord!.querySelector('.pod-session-v')?.textContent).toBe('Mais defesas');
  });

  it('&v=zero: 1st match ever — touch map disappears (no figure), session strip still shows the facts', async () => {
    await montar('vitrine=postgame&v=zero');
    expect(document.querySelector('.ph-canvas'), 'zero touches — the map should not render').toBeNull();
    expect(document.querySelector('.pod-session')).not.toBeNull();
    const rib = document.querySelector('.pod-hero-rib');
    expect(rib?.textContent).toBe('1º MVP da carreira'); // careerMvps: 1, no record
  });

  it('&v=t1: the winner-color stinger/marquee still show up with the team flipped (no crash, no silent no-op)', async () => {
    await montar('vitrine=postgame&v=t1');
    expect(document.querySelector('.podium-result.win')).not.toBeNull();
    expect(document.querySelector('.gc-slabs')).not.toBeNull();
    const hero = document.querySelector('.pod-hero');
    expect(hero).not.toBeNull();
  });

  it('session strip: the FIRST render shows the "before" values (4V·2D), not "after" — the count-up starts, it does not skip to the end', async () => {
    await montar('vitrine=postgame');
    const wl = document.querySelector('.pod-session-wl');
    expect(wl, 'session strip did not render').not.toBeNull();
    expect(wl!.querySelector('.w')?.textContent).toBe('4');
    expect(wl!.querySelector('.l')?.textContent).toBe('2');
  });

  it("session strip: the average rating does NOT count — it's the match's own value from the first render", async () => {
    await montar('vitrine=postgame');
    const blocks = [...document.querySelectorAll('.pod-session-blk')];
    const avgBlock = blocks.find((b) => b.querySelector('.cap')?.textContent === 'Statfeed Score méd.');
    expect(avgBlock, 'avg rating block not found').toBeDefined();
    expect(avgBlock!.querySelector('.pod-session-v')?.textContent).toBe('7.4');
  });

  it('reduced-motion: the session strip lands on the FINAL ("after") values immediately, no intermediate count', async () => {
    const media = vi.fn((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.stubGlobal('matchMedia', media);
    await montar('vitrine=postgame');
    const wl = document.querySelector('.pod-session-wl');
    expect(wl!.querySelector('.w')?.textContent).toBe('5');
    expect(wl!.querySelector('.l')?.textContent).toBe('2');
  });

  // Regression: a plural unit after a count of 1 ("1 assists", "1 saves" in pt-BR) — the default
  // fixture's MVP already has a natural mix (goals:2, assists:1, saves:1,
  // shots:5), so it alone proves both the singular (1 assist, 1 save)
  // and the plural (2 goals, 5 shots) render correctly in the SAME line.
  it('hero stat line: singular for 1, plural for >1 — never a plural unit after 1', async () => {
    await montar('vitrine=postgame');
    const line = document.querySelector('.pod-hero-line')?.textContent;
    expect(line).toBe('2 gols · 1 assistência · 1 defesa · 5 chutes');
  });

  // `&v=record` also covers the MVP's OWN saves matching the broken record's
  // value (4), so "defesas" flips to plural too.
  it('hero stat line with &v=record: saves goes plural (4) — matches the ribbon\'s record value', async () => {
    await montar('vitrine=postgame&v=record');
    const line = document.querySelector('.pod-hero-line')?.textContent;
    expect(line).toBe('2 gols · 1 assistência · 4 defesas · 5 chutes');
  });

  // The trophy emblem needs the ACTUAL 12-point
  // starburst geometry behind it (EMBLEM_OUTER/EMBLEM_INNER, GoalReplay.tsx),
  // not just the burst ANIMATION class with no shape to animate.
  it('trophy emblem: draws the 12-point starburst (gc-emb-b1/b2) behind the cup, not just the burst class with nothing in it', async () => {
    await montar('vitrine=postgame');
    const cup = document.querySelector('.pod-cup');
    expect(cup, 'trophy emblem svg not found').not.toBeNull();
    const b1 = cup!.querySelector('.gc-emb-b1');
    const b2 = cup!.querySelector('.gc-emb-b2');
    expect(b1, 'outer starburst polygon missing').not.toBeNull();
    expect(b2, 'inner starburst polygon missing').not.toBeNull();
    // real star geometry, not an empty/placeholder points list
    expect(b1!.getAttribute('points')?.split(' ').length).toBeGreaterThanOrEqual(24); // 12 points * 2 (star has 2n vertices)
    expect(b2!.getAttribute('points'), 'outer/inner should be DIFFERENT polygons').not.toBe(b1!.getAttribute('points'));
    // the cup body itself sits OUTSIDE the burst group (never animated) — same
    // grammar as GoalEmblem's ball (bb/rim/core), only the burst breathes.
    const burstGroup = cup!.querySelector('.gc-emb-burst, .pod-cup-rare');
    expect(burstGroup?.querySelector('.pod-cup-body'), 'the cup body should NOT be inside the burst group').toBeNull();
    expect(cup!.querySelector('.pod-cup-body'), 'the cup body should exist, just outside the burst group').not.toBeNull();
  });

  it('trophy emblem, RARE (broken record): the burst group is `.pod-cup-rare` (breathes THROUGH calm mode), not the common `.gc-emb-burst`', async () => {
    await montar('vitrine=postgame&v=record');
    const cup = document.querySelector('.pod-cup');
    expect(cup!.querySelector('.pod-cup-rare')).not.toBeNull();
    expect(cup!.querySelector('.gc-emb-burst'), 'rare should not use the common (calm-killed) burst class').toBeNull();
  });

  // "isMe absent = show nothing": an old server that never sends `isMe` at all —
  // coded against the OPTIONAL type. Built via `preview` (manual state), since the URL vitrine always sends
  // `isMe` now — this is exactly the case the URL vitrine CAN'T express.
  it('isMe absent on every row (old server): no record/ordinal ANYWHERE — never guesses who "the user" is', async () => {
    const state = buildVitrineState('postgame', Date.UTC(2026, 8, 27));
    const semIsMe = {
      ...state,
      lastResult: {
        ...state.lastResult!,
        scores: state.lastResult!.scores!.map(({ isMe: _isMe, ...rest }) => rest),
      },
    };
    await montarPreview({
      scene: 'postgame',
      state: semIsMe,
      mePrimaryId: VITRINE_ME.primaryId,
      meName: VITRINE_ME.name,
      resumo: VITRINE_RESUMO,
      touches: VITRINE_TOUCHES,
      isExample: true,
    });
    expect(document.querySelector('.pod-hero')).not.toBeNull(); // still structure
    expect(document.querySelector('.pod-hero-rib'), 'no isMe anywhere — hero record/ordinal must not guess').toBeNull();
    expect(document.querySelector('.pod-session-record'), 'no isMe anywhere — session fallback must not guess either').toBeNull();
  });

  // A loss's streak counts DOWN (e.g. 3→0),
  // which read as unwanted choreography for a defeat — it lands directly on
  // the final value instead, no count-up frame ever shown.
  it('&v=loss: the session streak lands DIRECTLY on the final value (no count-down choreography)', async () => {
    await montar('vitrine=postgame&v=loss');
    const streakBlock = document.querySelector('.pod-session-streak .pod-session-v');
    expect(streakBlock?.textContent).toBe('0'); // session.streak after a loss (vitrineSession's own fixture)
  });
});

// ---- record source, cup on a loss, session strip, career ordinal -------------
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// jsdom env: import.meta.url is not a file URL and `?raw` CSS imports come back
// empty — resolve from the cwd instead (repo root or web/, depending on who runs vitest).
const HUD_DIR = [join(process.cwd(), 'web', 'src', 'hud'), join(process.cwd(), 'src', 'hud')].find((d) => existsSync(join(d, 'hud.css')))!;
const ALL_CSS = readFileSync(join(HUD_DIR, 'hud.css'), 'utf8') + '\n' + readFileSync(join(HUD_DIR, 'podium.css'), 'utf8');

/** Classes (last compound of each selector) whose rules declare an INFINITE animation. */
function infiniteAnimationClasses(css: string): Set<string> {
  const out = new Set<string>();
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decl = m[2].match(/animation:\s*([^;]+);/);
    if (!decl || !/\binfinite\b/.test(decl[1])) continue;
    for (const sel of m[1].split(',')) {
      const last = sel.trim().split(/\s+/).pop() ?? '';
      for (const c of last.matchAll(/\.([\w-]+)/g)) out.add(c[1]);
    }
  }
  return out;
}

function previewWith(mutate: (state: ReturnType<typeof buildVitrineState>) => ReturnType<typeof buildVitrineState>, streak?: { current: number; best: number; isRecord: boolean }): VitrineOutput {
  return {
    scene: 'postgame',
    state: mutate(buildVitrineState('postgame', Date.UTC(2026, 8, 27), new Set(['record']))),
    mePrimaryId: VITRINE_ME.primaryId,
    meName: VITRINE_ME.name,
    resumo: streak ? { ...VITRINE_RESUMO, streak } : VITRINE_RESUMO,
    touches: VITRINE_TOUCHES,
    isExample: true,
  };
}

describe('Podium — one source for the record', () => {
  it('1st win after only losses (streak 1/1, isRecord) and NO brokenRecords: "Recorde pessoal" appears NOWHERE on the podium', async () => {
    await montarPreview(previewWith((s) => ({ ...s, lastResult: { ...s.lastResult!, brokenRecords: undefined } }), { current: 1, best: 1, isRecord: true }));
    expect(document.querySelector('.postgame')!.textContent).not.toMatch(/recorde pessoal/i);
    expect(document.querySelector('.streak-goal'), 'the streak chase itself still renders').not.toBeNull();
    expect(document.querySelector('.streak-goal.record')).toBeNull();
  });

  it('a record WITH a previous value, while the streak is also at its best: the announcement shows exactly ONCE', async () => {
    await montarPreview(previewWith((s) => s, { current: 6, best: 6, isRecord: true }));
    const text = document.querySelector('.postgame')!.textContent ?? '';
    expect(text.match(/recorde pessoal/gi) ?? []).toHaveLength(1);
  });
});

describe('Podium — the cup on a loss is STATIC by its effective animation', () => {
  const looping = infiniteAnimationClasses(ALL_CSS);

  it('sanity: the CSS reader does see the looping classes', () => {
    expect(looping.has('gc-emb-burst')).toBe(true);
    expect(looping.has('pod-cup-rare')).toBe(true);
  });

  for (const flags of ['loss', 'loss,record']) {
    it(`&v=${flags}: no element inside the cup carries a class that loops, and the burst is .pod-cup-still (animation: none)`, async () => {
      await montar(`vitrine=postgame&v=${flags}`);
      const cup = document.querySelector('.pod-cup')!;
      const classes = new Set<string>();
      for (const node of [cup, ...Array.from(cup.querySelectorAll('*'))]) node.classList.forEach((c) => classes.add(c));
      const loopers = [...classes].filter((c) => looping.has(c));
      expect(loopers, 'a class with an infinite animation reached the cup').toEqual([]);
      expect(ALL_CSS).toMatch(/\.pod-cup-still\s*\{[^}]*animation:\s*none/);
    });
  }

  it('a WIN keeps its burst loop (common = .gc-emb-burst, rare = .pod-cup-rare) — only the loss changed', async () => {
    await montar('vitrine=postgame');
    expect(document.querySelector('.pod-cup .gc-emb-burst')).not.toBeNull();
    act(() => root.unmount());
    el.remove();
    await montar('vitrine=postgame&v=record');
    expect(document.querySelector('.pod-cup .pod-cup-rare')).not.toBeNull();
  });
});

describe('Podium — the record goes to the session strip whenever the user is in the match and is not the MVP', () => {
  const noMvp = (s: ReturnType<typeof buildVitrineState>) => ({
    ...s,
    lastResult: { ...s.lastResult!, scores: s.lastResult!.scores!.map((sc) => ({ ...sc, mvp: false })) },
  });

  it('&v=noMvp,record (vitrine flag): same scenario through the URL the visual proof uses', async () => {
    await montar('vitrine=postgame&v=noMvp,record');
    expect(document.querySelector('.pod-hero')).toBeNull();
    expect(document.querySelector('.pod-session-record .pod-session-v')?.textContent).toBe('Mais defesas');
  });

  it('user in scores (isMe), NO mvp registered, brokenRecords filled: the session strip carries the record', async () => {
    await montarPreview(previewWith(noMvp));
    expect(document.querySelector('.pod-hero'), 'no MVP, no hero').toBeNull();
    const rec = document.querySelector('.pod-session-record');
    expect(rec, 'session strip should carry the record').not.toBeNull();
    expect(rec!.querySelector('.pod-session-v')?.textContent).toBe('Mais defesas');
  });

  it('user NOT in the match (no row with isMe) and no MVP: nothing is signalled', async () => {
    await montarPreview(previewWith((s) => noMvp({ ...s, lastResult: { ...s.lastResult!, scores: s.lastResult!.scores!.map((sc) => ({ ...sc, isMe: false })) } })));
    expect(document.querySelector('.pod-session-record')).toBeNull();
    expect(document.querySelector('.pod-hero-rib')).toBeNull();
  });

  it('user is the MVP: the record stays on the hero, NOT duplicated on the strip', async () => {
    await montar('vitrine=postgame&v=record');
    expect(document.querySelector('.pod-hero-rib')?.textContent).toContain('Mais defesas');
    expect(document.querySelector('.pod-session-record')).toBeNull();
  });

  it('estado zero: brokenRecords absent, no isMe anywhere, 1st match of the career — renders as before, no record anywhere', async () => {
    await montar('vitrine=postgame&v=zero');
    expect(document.querySelector('.pod-session-record')).toBeNull();
    expect(document.querySelector('.pod-session')).not.toBeNull();
  });
});

describe('Podium — career MVP ordinal', () => {
  it('careerMvps: 0 (Statfeed connected in the last minute; match does not count) never writes a "0th career MVP" ordinal', async () => {
    await montarPreview(previewWith((s) => ({ ...s, lastResult: { ...s.lastResult!, brokenRecords: undefined, careerMvps: 0 } })));
    expect(document.querySelector('.pod-hero'), 'hero still renders').not.toBeNull();
    expect(document.querySelector('.pod-hero-rib'), 'no ordinal for 0').toBeNull();
    expect(document.querySelector('.postgame')!.textContent).not.toMatch(/0º/);
  });
});
