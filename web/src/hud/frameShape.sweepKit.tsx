// web/src/hud/frameShape.sweepKit.tsx
// A malformed frame must not blank the screen. The sweep starts from frames the SERVER really emitted (captured from a
// test instance playing the simulator fixtures into serverFrames.fixture.json) and, for EVERY message type and EVERY
// field of the frame (at any depth; the first item of each list), swaps the value for: absent, null, 5, "x", {}, [], [null]
// and a non-finite number (NaN cannot exist on the wire, JSON has no NaN: `1e999` parses to Infinity, the closest a socket
// can deliver), plus absurd sizes (1e15, -1e15, 1e308, a list of 100 thousand items, a 1 MB text, an object of 100 thousand
// keys) where they fit. Each variation is delivered to MOUNTED screens: the screens that DRAW the type of message, which are
//   - every type: the HUD (/hud), the HUD with synthetic names (/hud?names=synthetic) and the overlay (/overlay);
//   - the types the score dashboard draws (`live`, `phase`, `match-ended`, `sfs-ledger`): also /hud?view=score
//     (`sfs-ledger` is drawn ONLY there: the ledger lines are its whole content);
//   - `tournament-advance`, `reencontro`, `feed`, `goal`, `status`, `session-ended` are drawn by the three routes above.
// Required: (a) nothing throws in the draw and the tree stays up, (b) a valid frame delivered next shows on screen, (c) on
// ?names=synthetic no real nick is ever on screen, (d) for the absurd sizes only, one variation costs less than BUDGET_MS.
//
// A variation the frame check REFUSES never reaches the reducer, so where the screen is makes no difference to it: it is
// delivered once per route. A variation the check lets through is APPLIED, so it is delivered in every phase the frame
// can arrive in (idle, intro, live, goal replay, paused, postgame, free play) on every route.
//
// `SWEEP_SKIP_NON_FINITE=1` leaves out the non-finite variation: on a tree WITHOUT the frame check a non-finite clock sends
// the HUD into a loop until the page runs out of memory, which also takes the test worker down. `SWEEP_FULL_CROSS=1`
// delivers the refused variations in every phase too (a tree without the check applies them all); `SWEEP_SKIP_HUGE=1`
// leaves out the absurd-size variations (they would hang such a tree). All three exist to measure such a tree; the
// committed tests never set them.
// This file is the machinery; the `frameShape.sweep.*.test.tsx` files choose the subjects (so vitest runs them in parallel).
import fs from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import Overlay from './Overlay';
import { assertFrameShape, assertFrameSize } from './frameShape';
import { resetSkippedFrameLog } from './useHudSocket';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Frame = { [k: string]: Json };

const FIXTURE = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'serverFrames.fixture.json'), 'utf8')) as {
  frames: Record<string, Frame[]>;
};
const F = FIXTURE.frames;
const OWNER = { primaryId: 'Steam|10000000000000000|0', name: 'Zephyra' };

// The server never sent one in the captured session (a tournament run needs the owner to win the right series), so this
// one is built by hand from `TournamentAdvanceMsg` — the only hand-built frame of the sweep.
const TOURNAMENT_ADVANCE: Frame = { type: 'tournament-advance', round: 'R2', seriesScore: { mine: 1, theirs: 0 }, status: 'em_andamento', event: 'advance' };

const LIVE_EARLY = F.live[0];
const LIVE_GOAL = F.live[1]; // phase live, already carries lastGoal and matchGoals
const feedOf = (eventType: string): Frame => F.feed.find((f) => f.eventType === eventType) as Frame;

/** Every real nick of the captured match but the Owner's (the mask leaves the Owner's own nick as it is, by design):
 *  none of them may ever be on screen under ?names=synthetic. */
const REAL_NICKS = [
  ...new Set(
    [...F.live, ...F['match-ended'], ...F.goal]
      .flatMap((m) => [...((m.players as Frame[] | undefined) ?? []), ...((m.scores as Frame[] | undefined) ?? [])])
      .map((p) => String(p.name))
      .filter((n) => n !== OWNER.name),
  ),
];

// the phases a frame may arrive in: each one is a list of VALID frames that gets the screen there
const CONTEXTS: Record<string, Frame[]> = {
  idle: [],
  intro: [F.phase[0], LIVE_EARLY],
  live: [LIVE_GOAL],
  replay: [LIVE_GOAL, F.goal[1], { ...LIVE_GOAL, phase: 'goal_replay' }],
  paused: [LIVE_GOAL, { ...LIVE_GOAL, phase: 'paused' }],
  postgame: [F['match-ended'][0]],
  freeplay: [{ ...LIVE_EARLY, phase: 'freeplay' }],
};

// one representative of each message type (the live one twice: before and after the first goal)
export const SUBJECTS: Record<string, Frame> = {
  'live (no goal yet)': LIVE_EARLY,
  'live (with goal)': LIVE_GOAL,
  goal: F.goal[1],
  'feed (Goal)': feedOf('Goal'),
  'feed (Shot)': feedOf('Shot'),
  reencontro: F.reencontro[0],
  phase: F.phase[1],
  'match-ended': F['match-ended'][0],
  'session-ended': F['session-ended'][0],
  status: F.status[0],
  'tournament-advance': TOURNAMENT_ADVANCE,
  'sfs-ledger': F['sfs-ledger'][1],
};

const NON_FINITE = '__non_finite__';
/** What a variation puts at the path; `current` is the value the frame has there. */
const VARIANTS: { name: string; huge?: boolean; fits?: (current: Json | undefined) => boolean; value: (current: Json | undefined) => Json | undefined }[] = [
  { name: 'absent', value: () => undefined },
  { name: 'null', value: () => null },
  { name: '5', value: () => 5 },
  { name: '"x"', value: () => 'x' },
  { name: '{}', value: () => ({}) },
  { name: '[]', value: () => [] },
  { name: '[null]', value: () => [null] },
  { name: 'non-finite', value: () => NON_FINITE },
  // the absurd ones (a ceiling-less validator lets them through and the screens pay for them)
  // each one goes where it fits: a number where the frame has a number, a list where it has a list, and so on
  { name: '1e15', huge: true, fits: (c) => typeof c === 'number', value: () => 1e15 },
  { name: '-1e15', huge: true, fits: (c) => typeof c === 'number', value: () => -1e15 },
  { name: '1e308', huge: true, fits: (c) => typeof c === 'number', value: () => 1e308 },
  // a valid list of 100 thousand items: copies of the list's first item
  { name: 'list of 100k', huge: true, fits: (c) => Array.isArray(c) && c.length > 0, value: (cur) => Array.from({ length: 100_000 }, () => (cur as Json[])[0]) },
  { name: 'text of 1 MB', huge: true, fits: (c) => typeof c === 'string', value: () => 'a'.repeat(1_000_000) },
  { name: 'object of 100k keys', huge: true, fits: (c) => c !== null && typeof c === 'object' && !Array.isArray(c), value: () => Object.fromEntries(Array.from({ length: 100_000 }, (_, i) => [`k${i}`, 1])) },
];

function valueAt(frame: Frame, at: Path): Json | undefined {
  let cur: any = frame;
  for (const k of at) cur = cur?.[k];
  return cur;
}

/** What the screen may spend on ONE variation (the three deliveries): over this the test fails instead of hanging the suite. */
const BUDGET_MS = 3000;

type Path = (string | number)[];

/** Every path of the frame: each key of each object and the first item of each list, at any depth. */
function paths(v: Json, prefix: Path = []): Path[] {
  if (Array.isArray(v)) return v.length ? [[...prefix, 0], ...paths(v[0], [...prefix, 0])] : [];
  if (v !== null && typeof v === 'object') return Object.entries(v).flatMap(([k, c]) => [[...prefix, k], ...paths(c, [...prefix, k])]);
  return [];
}

function mutate(frame: Frame, at: Path, make: (current: Json | undefined) => Json | undefined): string {
  const copy = JSON.parse(JSON.stringify(frame)) as Frame;
  let parent: any = copy;
  for (const k of at.slice(0, -1)) parent = parent[k];
  const last = at[at.length - 1];
  const value = make(parent[last]);
  if (value === undefined) {
    if (Array.isArray(parent)) parent.splice(last as number, 1);
    else delete parent[last];
  } else parent[last] = value;
  return JSON.stringify(copy).replace(`"${NON_FINITE}"`, '1e999');
}

let root: Root | null = null;
let el: HTMLDivElement | null = null;
let deliverRaw: (data: string) => Promise<void> = async () => {};
let deliverMany: (frames: Frame[]) => Promise<void> = async () => {};

function stubFetch() {
  return vi.fn((url: string) => {
    if (url === '/api/me') return Promise.resolve({ ok: true, json: () => Promise.resolve({ primaryId: OWNER.primaryId, name: OWNER.name }) });
    if (url === '/api/settings/ui.lang') return Promise.resolve({ ok: true, json: () => Promise.resolve({ value: 'pt-BR' }) });
    return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
  });
}

async function mount(route: string): Promise<void> {
  const [pathname, search = ''] = route.split('?');
  window.history.pushState({}, '', `${pathname}${search ? `?${search}` : ''}`);
  vi.stubGlobal('fetch', stubFetch());
  const box: { ws?: { onmessage?: (ev: { data: string }) => void; close: () => void } } = {};
  vi.stubGlobal(
    'WebSocket',
    vi.fn(function (this: { close: () => void }) {
      this.close = vi.fn();
      box.ws = this as unknown as { onmessage?: (ev: { data: string }) => void; close: () => void };
    }),
  );
  deliverRaw = (data) => act(async () => box.ws?.onmessage?.({ data }));
  // several frames inside ONE act: React draws once at the end (the setup frames are valid, only the state they leave matters)
  deliverMany = (frames) =>
    act(async () => {
      for (const f of frames) box.ws?.onmessage?.({ data: JSON.stringify(f) });
    });
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root!.render(pathname === '/overlay' ? <Overlay /> : <Hud />));
  await act(async () => {}); // lets `GET /api/me` settle: the mask knows the Owner from the first frame on
}

async function unmount(): Promise<void> {
  try {
    await act(async () => root?.unmount());
  } catch {
    /* a tree that already crashed */
  }
  el?.remove();
  root = null;
  el = null;
}

afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
  delete document.documentElement.dataset.theme;
});

interface Failure {
  subject: string;
  route: string;
  context: string;
  path: string;
  variant: string;
  why: string;
}

const ROUTES = ['/hud', '/hud?names=synthetic', '/overlay'];
const SCORE_ROUTE = '/hud?view=score';
/** the types the score dashboard draws: they also run on its route */
const DRAWN_BY_SCORE = new Set(['live (no goal yet)', 'live (with goal)', 'phase', 'match-ended', 'sfs-ledger']);
const routesOf = (name: string): string[] => (DRAWN_BY_SCORE.has(name) ? [...ROUTES, SCORE_ROUTE] : ROUTES);

/** What the screen must show after a valid `live` frame: the roster (HUD), the ledger columns (score dashboard) or any
 *  content at all (overlay). */
function showsTheRoster(route: string): boolean {
  if (route === SCORE_ROUTE) return (el?.querySelectorAll('.sl-row').length ?? 0) > 0;
  if (route === '/overlay') return (el?.querySelector('[data-widget], .ov-ratings, .ov-session, .ov-goal') ?? null) !== null || (el?.innerHTML.length ?? 0) > 200;
  return (el?.querySelectorAll('.pcard').length ?? 0) > 0;
}

/** True when the frame check lets the text through (so the frame is APPLIED to the state). */
function accepted(text: string): boolean {
  try {
    assertFrameSize(text);
    assertFrameShape(JSON.parse(text));
    return true;
  } catch {
    return false;
  }
}

export function defineSweep(title: string, names: string[]): void {
  const failures: Failure[] = [];
  const counts: Record<string, { variations: number; applied: number; deliveries: number }> = {};

  describe(title, () => {
    // not a vi.spyOn: a spy keeps every call (thousands of React error reports) alive
    const realError = console.error;
    console.error = () => {};
    // a user listener on window `error` keeps vitest from recording every uncaught render error as an unhandled one
    // (each keeps a whole React tree alive); the failures are counted by the try/catch around the delivery instead
    const swallow = (e: Event) => e.preventDefault();
    window.addEventListener('error', swallow);
    afterAll(() => {
      console.error = realError;
      window.removeEventListener('error', swallow);
      const rows = Object.entries(counts).map(([k, c]) => {
        const bad = failures.filter((f) => f.subject === k);
        const blanking = new Set(bad.map((f) => `${f.path} ${f.variant}`)).size;
        return `  ${k}: ${c.variations} variations (${c.applied} applied, ${c.variations - c.applied} refused), ${c.deliveries} deliveries, ${bad.length} failed deliveries, ${blanking} distinct variations failed somewhere`;
      });
      // eslint-disable-next-line no-console
      console.info(`[sweep] ${Object.values(counts).reduce((a, c) => a + c.variations, 0)} variations\n${rows.join('\n')}`);
    });

    it.each(names)('%s: every field, every swap, three routes', async (name) => {
      const frame = SUBJECTS[name];
      const original = JSON.stringify(frame);
      // the texts are built on demand: a frame with a list of 100 thousand players is tens of megabytes
      const variations = paths(frame as Json)
        .flatMap((p) => VARIANTS.map((v) => ({ p, v, text: () => mutate(frame, p, v.value), current: valueAt(frame, p) })))
        .filter((x) => !(process.env.SWEEP_SKIP_NON_FINITE && x.v.name === 'non-finite'))
        .filter((x) => !(process.env.SWEEP_SKIP_HUGE && x.v.huge))
        .filter((x) => !x.v.huge || x.v.fits?.(x.current))
        .map((x) => {
          const text = x.text();
          return { ...x, same: text === original, applied: accepted(text) };
        })
        .filter((x) => !x.same);
      const count = (counts[name] = { variations: variations.length, applied: variations.filter((x) => x.applied).length, deliveries: 0 });

      for (const route of routesOf(name)) {
        for (const [ctxName, ctx] of Object.entries(CONTEXTS)) {
          const mine = ctxName === 'live' || process.env.SWEEP_FULL_CROSS ? variations : variations.filter((x) => x.applied);
          if (!mine.length) continue;
          resetSkippedFrameLog();
          await mount(route);
          let up = true;
          for (const x of mine) {
            if (!up) {
              await unmount();
              await mount(route);
              up = true;
            }
            count.deliveries++;
            try {
              await deliverMany([F['session-ended'][0], ...ctx]);
              const text = x.text();
              const started = performance.now();
              await deliverRaw(text);
              if (!el || el.innerHTML.length === 0) throw new Error('the screen is empty after the frame');
              if (route.includes('names=synthetic')) {
                const leaked = REAL_NICKS.find((n) => el!.textContent!.includes(n));
                if (leaked) throw new Error('a real nick is on screen under ?names=synthetic');
              }
              await deliverMany(route === SCORE_ROUTE ? [LIVE_GOAL, F['sfs-ledger'][1]] : [LIVE_GOAL]);
              if (!showsTheRoster(route)) throw new Error('the next valid frame did not bring the screen back');
              if (x.v.huge && performance.now() - started > BUDGET_MS) throw new Error(`the screen spent more than ${BUDGET_MS} ms on the frame`);
              if (route.includes('names=synthetic')) {
                const leaked = REAL_NICKS.find((n) => el!.textContent!.includes(n));
                if (leaked) throw new Error('a real nick is on screen under ?names=synthetic (after the valid frame)');
              }
            } catch (e) {
              up = false;
              failures.push({ subject: name, route, context: ctxName, path: x.p.join('.'), variant: x.v.name, why: String((e as Error).message).slice(0, 120) });
            }
          }
          await unmount();
        }
      }
      const failed = failures.filter((f) => f.subject === name);
      const sample = failed.slice(0, 6).map((f) => `${f.route} [${f.context}] ${f.path} -> ${f.variant}: ${f.why}`);
      expect(failed.length, `${failed.length} of ${count.deliveries} deliveries failed, e.g.\n${sample.join('\n')}`).toBe(0);
      expect(count.variations, 'the subject must produce variations').toBeGreaterThan(0);
      // eslint-disable-next-line no-console
      console.info(`[sweep] ${name}: ${count.variations} variations (${count.applied} applied, ${count.variations - count.applied} refused), ${count.deliveries} deliveries, 0 failed`);
    }, 600_000);
  });
}
