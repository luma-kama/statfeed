// @vitest-environment jsdom
// web/src/hud/fita/useFita.malformedFrame.test.tsx
// The public tape player runs the reducer inside a `setInterval` with no boundary of its own. A frame in the
// middle of the tape that the reducer cannot take used to throw on EVERY tick (the cursor never moved) and the recording
// stopped at that frame. Now it is skipped and logged, the cursor moves past it and the rest of the tape plays.
// The tape is made of frames the server really emitted (serverFrames.fixture.json, see frameShape.sweepKit.tsx).
import fs from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSkippedFrameLog } from '../frameShape';
import { useFita, type FitaOutput } from './useFita';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const F = (JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'serverFrames.fixture.json'), 'utf8')) as { frames: Record<string, Record<string, unknown>[]> }).frames;

const line = (dt: number, msg: unknown) => JSON.stringify({ dt, msg });
const LIVE = F.live[1]; // phase live, with a goal
const BAD_LIVES: [string, unknown][] = [
  ['without players', { ...LIVE, players: undefined }],
  ['players null', { ...LIVE, players: null }],
  ['players not a list', { ...LIVE, players: 'x' }],
  ['a null player', { ...LIVE, players: [null] }],
  ['score missing', { ...LIVE, score: undefined }],
  ['a non-finite clock (1e999)', '__non_finite_clock__'],
];

let seen: FitaOutput | null = null;
function Harness() {
  seen = useFita();
  return null;
}

let root: Root;
let el: HTMLDivElement;
let now = 0;
const tick = (ms: number) =>
  act(async () => {
    now += ms;
    vi.advanceTimersByTime(100);
  });

async function play(tape: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, text: () => Promise.resolve(tape) })),
  );
  window.history.pushState({}, '', '/hud?fita=/live/x.ndjson');
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Harness />));
  await act(async () => {});
}

beforeEach(() => {
  seen = null;
  now = 0;
  resetSkippedFrameLog();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
});

afterEach(() => {
  act(() => root?.unmount());
  el?.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.pushState({}, '', '/');
});

describe('a malformed frame in the middle of the tape', () => {
  it.each(BAD_LIVES)('%s: skipped and logged once, the cursor moves on, the frames after it play', async (_name, bad) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const badText = bad === '__non_finite_clock__' ? line(250, { ...LIVE, clock: '__INF__' }).replace('"__INF__"', '1e999') : line(250, bad);
    // the tape: intro, a good live, THE BAD ONE, the same bad one again, a goal replay phase, postgame
    const tape = [line(0, F.phase[0]), line(250, LIVE), badText, badText, line(250, { type: 'phase', phase: 'goal_replay' }), line(250, F['match-ended'][0])].join('\n');
    await play(tape);
    expect(seen?.state.phase).toBe('intro');

    await tick(250);
    expect(seen?.state.phase).toBe('live');
    const playersBefore = seen?.state.players.length;
    expect(playersBefore).toBeGreaterThan(0);

    await tick(500); // both bad frames are due: skipped, the state is as it was
    expect(seen?.state.phase).toBe('live');
    expect(seen?.state.players).toHaveLength(playersBefore ?? -1);

    await tick(250); // the frame AFTER the bad ones is applied: the tape did not stop at them
    expect(seen?.state.phase).toBe('goal_replay');
    await tick(250);
    expect(seen?.state.phase).toBe('postgame');

    const logged = error.mock.calls.map((c) => String(c[0])).filter((m) => m.startsWith('[HUD] frame skipped:'));
    expect(logged).toHaveLength(1); // once per kind, though the frame came twice
    expect(logged[0]).toMatch(/MalformedFrameError/);
  });

  it('a frame that is not even an object is skipped too', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const tape = [line(0, F.phase[0]), line(250, [1, 2]), line(250, { type: 'phase', phase: 'live' })].join('\n');
    await play(tape);
    await tick(500);
    expect(seen?.state.phase).toBe('live');
  });
});
