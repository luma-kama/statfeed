// web/src/hud/phaseBridge.test.ts
// The HUD announces its phase to the page that frames it, to that page's own origin only (it used to be '*').
import { describe, expect, it, vi } from 'vitest';
import { announcePhase } from './phaseBridge';

function framedWindow(origin: string) {
  const postMessage = vi.fn();
  const win = { location: { origin }, parent: { postMessage } } as unknown as Window;
  return { win, postMessage };
}

describe('announcePhase', () => {
  it('posts the phase to the parent, addressed to the HUD\'s own origin — never "*"', () => {
    const { win, postMessage } = framedWindow('https://statfeed.gg');
    announcePhase('live', win);
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({ type: 'statfeed:phase', phase: 'live' }, 'https://statfeed.gg');
    expect(postMessage.mock.calls[0][1]).not.toBe('*');
  });

  it('a local origin keeps its port (the dev server, a QA instance)', () => {
    const { win, postMessage } = framedWindow('http://localhost:5185');
    announcePhase('idle', win);
    expect(postMessage).toHaveBeenCalledWith({ type: 'statfeed:phase', phase: 'idle' }, 'http://localhost:5185');
  });

  it('a top-level page (parent is the window itself) tells nobody', () => {
    const postMessage = vi.fn();
    const top = { location: { origin: 'http://localhost:8123' }, postMessage } as unknown as Window & { parent: unknown };
    (top as { parent: unknown }).parent = top;
    announcePhase('live', top);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('an opaque origin ("null", a sandboxed frame) neither posts nor throws', () => {
    const { win, postMessage } = framedWindow('null');
    expect(() => announcePhase('live', win)).not.toThrow();
    expect(postMessage).not.toHaveBeenCalled();
  });
});
