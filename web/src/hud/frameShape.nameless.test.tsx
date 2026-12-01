// @vitest-environment jsdom
// web/src/hud/frameShape.nameless.test.tsx
// A player with an empty name: the recorder writes `boostSpent: ""` and `eventCounts: ""` for it (`(name && …) ?? 0`). The
// frame check ACCEPTS what the server emits only if the screen holds it: this draws that exact frame on /hud and /overlay.
// The publish gate drops `eventCounts` of such a player (it keeps only an object of numbers) and the HUD card throws on
// an absent one, so THAT frame is refused (and the tape skips it) instead of blanking the page.
import fs from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import Overlay from './Overlay';
import { assertFrameShape } from './frameShape';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Frame = Record<string, any>;
const LIVE = (JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'serverFrames.fixture.json'), 'utf8')) as { frames: Record<string, Frame[]> }).frames.live[1];
const NAMELESS = { primaryId: 'Epic|9|0', name: '', team: 1, rating: null, boostSpent: '', eventCounts: '' };

let root: Root | null = null;
let el: HTMLDivElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  el?.remove();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

async function draw(route: string, frame: Frame): Promise<number> {
  window.history.pushState({}, '', route);
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve(null) })));
  const box: { ws?: { onmessage?: (ev: { data: string }) => void; close: () => void } } = {};
  vi.stubGlobal(
    'WebSocket',
    vi.fn(function (this: { close: () => void }) {
      this.close = vi.fn();
      box.ws = this as unknown as { onmessage?: (ev: { data: string }) => void; close: () => void };
    }),
  );
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root!.render(route === '/overlay' ? <Overlay /> : <Hud />));
  await act(async () => box.ws?.onmessage?.({ data: JSON.stringify(frame) }));
  return el.querySelectorAll('.pcard').length;
}

describe('a player with an empty name', () => {
  const frame = { ...LIVE, players: [...LIVE.players, NAMELESS] };

  it('the frame the server emits is accepted', () => {
    expect(() => assertFrameShape(frame)).not.toThrow();
  });

  it.each(['/hud', '/overlay'])('%s draws it (the cards of the roster are on screen)', async (route) => {
    const cards = await draw(route, frame);
    expect(el!.innerHTML.length).toBeGreaterThan(100);
    if (route === '/hud') expect(cards).toBe(LIVE.players.length + 1);
  });

  it('the frame after the publish gate (no eventCounts) is refused, not drawn', () => {
    const { eventCounts: _gone, ...gated } = NAMELESS;
    expect(() => assertFrameShape({ ...LIVE, players: [...LIVE.players, gated] })).toThrow(/players\[\]\.eventCounts/);
  });
});
