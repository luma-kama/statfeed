// @vitest-environment jsdom
// web/src/hud/Hud.podioEChipGol.test.tsx
// Covers two points the rest of the suite didn't exercise:
//
//  C. Podium rating column, one row per player: a bare NUMBER colored by tier
//     (`.pod-score-num`, reads `--tier-color` from the row's own `tier-*`
//     class), with or without the 7-stat/mvp columns. For THIS table the number
//     is NOT wrapped in the "STATFEED SCORE" chip: the chip+label look lives on
//     the MVP hero block only; the full roster table is plain numbers,
//     like the mock. The header (`.pgs-head .hd.nota`) still doesn't depend on
//     withStats/withMvp.
//  D. `?names=synthetic` end to end WITH the goal chip. The vitrine doesn't go
//     through maskNames.ts, so the only way to prove it is by feeding the Hud
//     mounted via WS — which is what this file does (same harness as
//     Hud.namesSynthetic.test.tsx).
//
// The third-party names here simulate "raw" nicks (with space/punctuation,
// no one-word call-sign) — the free-form format the Stats API actually sends,
// so we don't only test the easy one-word case. Fictional on purpose: real nicks
// from real matches must never ship in the public repo.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import { SYNTHETIC_NAMES } from './vitrine/fixtures';
import type { ServerMsg } from './state';
import { hud as en } from '../i18n/en/hud';
import { hud as ptBR } from '../i18n/pt-BR/hud';
import { hud as es } from '../i18n/es/hud';
import { hud as fr } from '../i18n/fr/hud';
import { hud as de } from '../i18n/de/hud';
import { hud as itIT } from '../i18n/it/hud';
import { hud as ja } from '../i18n/ja/hud';
import { hud as zh } from '../i18n/zh/hud';
import { hud as ru } from '../i18n/ru/hud';
import { hud as ar } from '../i18n/ar/hud';
import { hud as he } from '../i18n/he/hud';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

async function mount() {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud />));
}

const OWNER = { primaryId: 'steam:owner-real', name: 'Vantage' };
// fictional, "raw" format (space, no call-sign) — no longer the real nick from match 261
const RANDOM1 = { primaryId: 'epic:random-1', name: 'Sr.Ronin do Norte' };

function stubFetch() {
  return vi.fn((url: string) =>
    url === '/api/me'
      ? Promise.resolve({ ok: true, json: () => Promise.resolve({ primaryId: OWNER.primaryId, name: OWNER.name }) })
      : Promise.resolve({ ok: false, json: () => Promise.resolve(null) }),
  );
}

function stubWs() {
  const box: { instance?: { onmessage?: (ev: { data: string }) => void; close: () => void } } = {};
  vi.stubGlobal(
    'WebSocket',
    vi.fn(function (this: { close: () => void }) {
      this.close = vi.fn();
      box.instance = this as unknown as { onmessage?: (ev: { data: string }) => void; close: () => void };
    }),
  );
  return { deliver: (msg: ServerMsg) => act(async () => box.instance?.onmessage?.({ data: JSON.stringify(msg) })) };
}

const player = (p: { primaryId: string; name: string; team: number; rating?: number }) => ({
  rating: 6.5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0,
  carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
  ...p,
});

// the 'live' tick carries the PHASE (recorder.ts emits `phase: this.phase` on
// every live) — during the goal replay it keeps arriving with 'goal_replay'.
// Sending 'live' here would tear down the goal screen, the opposite of what
// happens on the real wire.
const live = (ratingDoAutor: number, phase: 'live' | 'goal_replay' = 'live'): ServerMsg => ({
  type: 'live', phase, score: [1, 0], clock: 120, overtime: false,
  players: [player({ ...OWNER, team: 0 }), player({ ...RANDOM1, team: 1, rating: ratingDoAutor })],
});

// ── C ────────────────────────────────────────────────────────────────────────
// OLD payload: scores with only name/team/rating — no 7 stats and no mvp.
const ENDED_PAYLOAD_VELHO: ServerMsg = {
  type: 'match-ended', result: 'win', team0: 3, team1: 1,
  scores: [
    { name: OWNER.name, team: 0, rating: 7.4 },
    { name: RANDOM1.name, team: 1, rating: 6.5 },
  ],
};

// NEW payload: with the 7 stats and mvp.
const ENDED_PAYLOAD_NOVO: ServerMsg = {
  type: 'match-ended', result: 'win', team0: 3, team1: 1,
  scores: [
    { name: OWNER.name, team: 0, rating: 7.4, score: 717, goals: 3, assists: 0, saves: 1, shots: 5, touches: 86, demos: 1, mvp: true },
    { name: RANDOM1.name, team: 1, rating: 6.5, score: 378, goals: 1, assists: 1, saves: 0, shots: 2, touches: 72, demos: 0, mvp: false },
  ],
} as ServerMsg;

// The roster table's rating cell is a plain number (`.pod-score-num`), no box, no
// repeated "STATFEED SCORE" label — the chip+label look lives ONLY on the MVP hero
// block (`.pod-hero-note`). The mock uses the bare number here; the rule "rating
// always in the chip" still holds for the LIVE screens, not for this table.
function notasDoPodio() {
  return [...el.querySelectorAll('.pgs-row .pod-score-num')].map((c) => c.textContent);
}

describe('C — podium rating column: plain number by tier, with or without the extra columns', () => {
  it('OLD payload (rating only, no stats and no mvp): each row has a bare number, no chip/label', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await ws.deliver(live(6.5));
    await ws.deliver(ENDED_PAYLOAD_VELHO);

    expect(notasDoPodio()).toEqual(['7.4', '6.5']);
    expect(el.querySelector('.pgs-row .pcard-rating'), 'the podium table should not carry the live card\'s chip anymore').toBeNull();
    // the header doesn't repeat the label either (never did)
    expect(el.querySelector('.pgs-head .hd.nota')).toBeNull();
    // guards the old case: no stat column was invented
    expect(el.querySelector('.pgs-row .pgs-stats')).toBeNull();
  });

  it('NEW payload (7 stats + mvp): same bare number, now with the columns', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await ws.deliver(live(6.5));
    await ws.deliver(ENDED_PAYLOAD_NOVO);

    expect(el.querySelector('.pgs-row .pgs-stats')).not.toBeNull();
    expect(notasDoPodio()).toEqual(['7.4', '6.5']);
  });

  it('the RL MVP column label is still invariant across the 11 languages (there is no "language with a longer string")', () => {
    const dicts = { en, ptBR, es, fr, de, it: itIT, ja, zh, ru, ar, he } as Record<string, { statfeedScoreLabel: string; rlMvpLabel: string }>;
    for (const [lang, d] of Object.entries(dicts)) {
      expect(d.statfeedScoreLabel, `statfeedScoreLabel translated in ${lang} — still used by the MVP hero block's note`).toBe('Statfeed Score');
      expect(d.rlMvpLabel, `rlMvpLabel translated in ${lang}`).toBe('RL MVP');
    }
  });
});

// ── D ────────────────────────────────────────────────────────────────────────
describe('D — ?names=synthetic end to end WITH the goal chip', () => {
  async function roteiroDoGol(ws: ReturnType<typeof stubWs>) {
    await ws.deliver(live(6.5)); // tick right before the goal: "before" = 6.5
    await ws.deliver({
      type: 'goal',
      goal: { playerName: RANDOM1.name, team: 1, speedKmh: 103, shotFrom: null, impact: null, wallClock: 1000 },
    });
    // 1st post-goal tick with a different rating: freezeGoalAfter stamps "after" = 6.9
    await ws.deliver(live(6.9, 'goal_replay'));
  }

  it('flag on: goal chip live, real nick out of the DOM, synthetic name in its place', async () => {
    window.history.pushState({}, '', '/hud?names=synthetic');
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await roteiroDoGol(ws);

    const html = el.innerHTML;
    expect(html, 'real third-party nick leaked on the goal screen').not.toContain(RANDOM1.name);
    // the goal screen is a takeover: it shows the SCORER, not the whole roster —
    // that's why Owner doesn't appear here (the flag-off pair below is what
    // proves the test bites).
    expect(el.querySelector('.gc-nick')?.textContent, 'scorer did not become a synthetic name').toBe(
      SYNTHETIC_NAMES[0],
    );

    // animated chip: starts at the frozen "before" (6.5) and carries the delta badge
    const chip = el.querySelector('.gr-rating-chip');
    expect(chip, 'rating chip did not render on the goal screen').not.toBeNull();
    expect(chip!.querySelector('.pcard-rating-val')?.textContent).toBe('6.5');
    expect(el.querySelector('.gr-delta')?.textContent, 'delta badge disappeared').toBe('+0.4');
  });

  it('flag off: real nick appears (proves the pair actually bites)', async () => {
    vi.stubGlobal('fetch', stubFetch());
    const ws = stubWs();
    await mount();
    await roteiroDoGol(ws);

    expect(el.innerHTML).toContain(RANDOM1.name);
    expect(el.querySelector('.gr-rating-chip')).not.toBeNull();
  });
});
