// web/src/hud/anim.ts
// Animation without a library: rAF interpolation for smooth counters
// (independent of packet rate) and FLIP for card reordering. Only transform/opacity.
// ponytail: no external store/useSyncExternalStore — at 30Hz re-rendering a
// memoized tree is cheap; the tween already gives a smooth counter. Switch to an external store if future profiling shows jank.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** `--fx-level: 0` ("no decorative effects", tokens.css) — read once. Loops/
 *  confetti can't branch on a numeric custom property from pure CSS (no
 *  style-query dependency for a browser source), so the caller sets `.fx-off`
 *  on the relevant root and CSS does the rest (hud.css's `.fx-off .fx {
 *  display: none; }` for decorative one-shots, `.moment.rare.fx-off {
 *  animation: none; }` for the live board's rare pulse) — the one-shot
 *  decorative durations elsewhere in the HUD (bc-sweep) keep using
 *  calc(var(--fx-level) * dur), unrelated to this. Shared by GoalReplay.tsx
 *  (the carta) and MomentBoard.tsx (the live board's rare card) — same read,
 *  one hook, not two copies (without it, --fx-level:0 would not
 *  reach the live board at all). */
export function useFxLevelOff(): boolean {
  const [off, setOff] = useState(false);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const level = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fx-level'));
    setOff(Number.isFinite(level) && level <= 0);
  }, []);
  return off;
}

/** Value interpolated by rAF toward the target (easeOutCubic). Only re-renders whoever uses it. */
export function useTween(target: number, ms = 220): number {
  const [, force] = useState(0);
  const cur = useRef(target);
  const from = useRef(target);
  const to = useRef(target);
  const t0 = useRef(0);
  const raf = useRef(0);

  useEffect(() => {
    if (to.current === target) return; // stable target: nothing to animate
    from.current = cur.current;
    to.current = target;
    t0.current = performance.now();
    cancelAnimationFrame(raf.current);
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0.current) / ms);
      const e = 1 - Math.pow(1 - t, 3);
      cur.current = from.current + (to.current - from.current) * e;
      force((n) => n + 1);
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target, ms]);

  return cur.current;
}

/** translateY currently in effect on the element — what's left to run of an in-flight animation. */
function residualY(el: Element): number {
  const t = getComputedStyle(el).transform;
  if (!t || t === 'none') return 0;
  const n = t.slice(t.indexOf('(') + 1, -1).split(',').map(Number);
  return (n.length === 6 ? n[5] : n.length === 16 ? n[13] : 0) || 0;
}

/**
 * FLIP: measures offsetTop of children (with data-flip-key) on every render and animates
 * position changes via transform — the card slides, never teleports.
 */
export function useFlipContainer<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  const prev = useRef<Map<string, number>>(new Map());
  const running = useRef<WeakMap<Element, Animation>>(new WeakMap());

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const next = new Map<string, number>();
    for (const child of Array.from(el.children) as HTMLElement[]) {
      const key = child.dataset.flipKey;
      if (!key) continue;
      const top = child.offsetTop;
      const old = prev.current.get(key);
      const anim = running.current.get(child);
      if (old != null && old !== top) {
        // offsetTop is pure layout and ignores transform: without adding the residual, a
        // reorder that arrives within the previous animation's 340ms makes the card JUMP
        // by the size of the residual.
        const dy = old - top + (anim ? residualY(child) : 0);
        anim?.cancel(); // WAAPI: cancels only ours, not the card's CSS animations
        running.current.set(
          child,
          child.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], {
            duration: 340,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          }),
        );
      }
      next.set(key, top);
    }
    prev.current = next; // prune: whoever left the list doesn't leave a stale position
  });

  return ref;
}
