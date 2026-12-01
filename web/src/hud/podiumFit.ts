// web/src/hud/podiumFit.ts
// Keeps the podium inside the screen without changing what it is.
//  1. `usePodiumFit`: the column (title + hero + table + session strip, one width) is CAPPED in scale so it stays
//     inside the band the match chip leaves free. The cap applies to EVERY scale step (a 3v3/4v4 table makes the
//     column taller even at "normal"; "grande" makes it taller by 15%); it only ever shrinks, never grows.
//  2. `useFitLine`: a long title word or MVP nick ("ПОРАЖЕНИЕ", ru) shrinks just enough to fit the plate. It reuses the house
//     mechanism of the goal card's nick (goalCard.ts#nickFitScale: floor at 50%, remeasure on `document.fonts.ready`
//     and on width changes with a ResizeObserver) instead of a second, weaker one.
import { useLayoutEffect, useState, type RefObject } from 'react';
import { nickFitScale } from './goalCard';

/** Fallback when there is no chip to measure (overlay without the odometer): the chip normally ends at ~5.8% of the
 *  viewport height (hud.css `.odometer`: top 2vh + its own height), so 6.5% clears it. */
export const PODIUM_SAFE_FRACTION = 0.065;
/** Breathing room kept between the chip's bottom edge and the column, as a fraction of the viewport height. */
export const PODIUM_CHIP_GAP = 0.006;
/** The cap never shrinks the column below this (or below the requested scale, if that is smaller already). */
export const PODIUM_MIN_SCALE = 0.6;

/** Top/bottom margin (px) the column must keep clear: below the chip when there is one, else the fallback fraction.
 *  The column is centered vertically, so the same margin applies at the bottom. */
export function podiumMargin(viewH: number, chipBottom: number | null | undefined): number {
  return chipBottom && chipBottom > 0 ? chipBottom + viewH * PODIUM_CHIP_GAP : viewH * PODIUM_SAFE_FRACTION;
}

/** Requested scale `k`, the column's UNSCALED height and the free height → the scale to apply (<= k, >= the floor). */
export function fitColumnScale(k: number, contentH: number, viewH: number, margin: number): number {
  if (!(contentH > 0) || !(viewH > 0)) return k;
  const maxK = (viewH - 2 * margin) / contentH;
  return Math.max(Math.min(k, PODIUM_MIN_SCALE), Math.min(k, maxK));
}

/** Reads `scale(k)` from the slot's inline transform; 1 when absent. */
export function escalaOf(transform: string | undefined | null): number {
  const m = /scale\(([\d.]+)\)/.exec(transform ?? '');
  return m ? Number(m[1]) : 1;
}

/** The scale to apply to the column in `ref`: the preset's `k`, capped to fit (re-measured on resize, font load and content changes). */
export function usePodiumFit(ref: RefObject<HTMLElement | null>, k: number): number {
  const [fit, setFit] = useState(k);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const viewH = window.innerHeight;
      const chip = document.querySelector('.odometer')?.getBoundingClientRect();
      // offsetHeight ignores transforms: this is the UNSCALED height, so the result never feeds back into itself.
      setFit(fitColumnScale(k, el.offsetHeight, viewH, podiumMargin(viewH, chip?.bottom)));
    };
    measure();
    window.addEventListener('resize', measure);
    document.fonts?.ready?.then(measure).catch(() => {});
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => {
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [ref, k]);
  return fit;
}

/** (title plate, MVP nick) Shrinks THIS element's inline font-size only when its single line does not fit: a word that fits gets NO inline
 *  size (the CSS size stands). Reset-then-measure, same as the nick. The tracking token is em-relative, so the letter
 *  spacing keeps its proportion. */
export function useFitLine(ref: RefObject<HTMLElement | null>, key: string, floor = 0.5): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = '';
      const cs = getComputedStyle(el);
      const fontPx = parseFloat(cs.fontSize);
      const avail = el.clientWidth;
      // an overflowing line starts at the left padding and runs past the box: scrollWidth then lacks the right
      // padding the text also needs; a line that fits reports scrollWidth == clientWidth (nothing to add).
      const asked = el.scrollWidth > avail ? el.scrollWidth + parseFloat(cs.paddingRight || '0') : el.scrollWidth;
      const s = nickFitScale(avail, asked, floor);
      if (s < 1 && fontPx > 0) el.style.fontSize = `${Math.floor(fontPx * s * 100) / 100}px`;
    };
    fit();
    document.fonts?.ready?.then(fit).catch(() => {});
    const host = el.parentElement;
    let lastW = host?.clientWidth ?? 0;
    const ro =
      typeof ResizeObserver !== 'undefined' && host
        ? new ResizeObserver(() => {
            // watch the column's WIDTH only: the font-size we write changes the plate's height, never this width
            if (host.clientWidth !== lastW) {
              lastW = host.clientWidth;
              fit();
            }
          })
        : null;
    ro?.observe(host as Element);
    window.addEventListener('resize', fit);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [ref, key, floor]);
}
