// web/src/portal/pages/match/useReplayController.ts
// State and navigation for the Transmissao replay: position on the tape, selection,
// autoplay, keyboard shortcuts, and click-seek. The markers' layout
// (collision) is pure geometry kept apart (timelineLayout.ts).
import { useEffect, useRef, useState } from 'react';
import type { Lance } from './shared';
import { VELOCIDADE, X0, X1 } from './timelineLayout';

export function useReplayController(lances: Lance[], total: number) {
  const [pos, setPos] = useState(0);
  const [sel, setSel] = useState(-1);
  const [tocando, setTocando] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const x = (el: number) => X0 + (el / total) * (X1 - X0);

  /* playback: sweeps the tape at sped-up game time */
  useEffect(() => {
    if (!tocando) return;
    let raf = 0;
    let t = performance.now();
    const passo = (agora: number) => {
      setPos((p) => {
        const novo = Math.min(total, p + ((agora - t) / 1000) * VELOCIDADE);
        t = agora;
        if (novo >= total) setTocando(false);
        return novo;
      });
      raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [tocando, total]);

  const irPara = (k: number) => {
    if (lances.length === 0) return; // no plays: nothing to select
    const i = Math.max(0, Math.min(lances.length - 1, k));
    setTocando(false); setSel(i); setPos(lances[i].elapsed);
  };
  const andar = (delta: number) => {
    if (lances.length === 0) return; // no plays: nothing to step through
    if (sel < 0) {
      const prox = lances.findIndex((l) => l.elapsed > pos);
      irPara(delta > 0 ? (prox < 0 ? lances.length - 1 : prox) : Math.max(0, (prox < 0 ? lances.length : prox) - 1));
    } else irPara(sel + delta);
  };
  /** toggles autoplay on/off, dropping any manual selection */
  const alternarPlay = () => {
    if (lances.length === 0) return; // no plays: nothing to play
    setTocando((v) => !v); setSel(-1);
  };
  /** returns the playhead to the start, without navigating by play */
  const reiniciar = () => { setTocando(false); setSel(-1); setPos(0); };
  /** click-seek on the tape: converts a viewBox coordinate (0-1000) into a game position */
  const buscar = (vx: number) => {
    setTocando(false); setSel(-1);
    setPos(Math.max(0, Math.min(total, ((vx - X0) / (X1 - X0)) * total)));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); andar(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); andar(-1); }
      else if (e.code === 'Space') { e.preventDefault(); alternarPlay(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const passados = lances.filter((l) => l.elapsed <= pos + 0.001);
  const ultimo = passados[passados.length - 1];
  const atual = sel >= 0 ? lances[sel] : ultimo;

  return { pos, sel, tocando, svgRef, x, irPara, andar, alternarPlay, reiniciar, buscar, ultimo, atual };
}
