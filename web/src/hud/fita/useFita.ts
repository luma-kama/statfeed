// web/src/hud/fita/useFita.ts
// The tape player's only DOM/network/timer touchpoint —
// `fita.ts` next to it is pure. Same design as `useVitrine.ts`: the hook SWAPS
// THE SOURCE of the state and returns the same shape `Hud.tsx` already consumes,
// never a second screen tree. Tape messages go through the usual `reduce()`
// (`state.ts`).
//
// Source of the tape: `?fita=` is accepted only on the page's own origin and under `/live/`
// (`parseFitaQuery`, fita.ts); any other value is ignored as if absent.
//
// Precedence: `?fita=` present and loaded → plays. Missing, 404, empty
// or unreadable → this hook returns `null` and `Hud.tsx` falls back to
// `?vitrine=` with the EXAMPLE stamp. There is never a "no broadcast" box.
import { useEffect, useRef, useState } from 'react';
import { initialHudState, reduce, type HudState } from '../state';
import { assertFrameShape, reportSkippedFrame } from '../frameShape';
import { ateQuadro, duracaoFita, parseFita, parseFitaQuery, parseMeQuery, type QuadroFita, type Selo } from './fita';
import type { VitrineResumo, VitrineTouches } from '../vitrine/useVitrine';

/** Driver step. Smaller than the tape's 250ms (recorder's 4 Hz), large enough to
 *  stay cheap: what guarantees time fidelity is the absolute `t`, not the tick
 *  frequency (see `ateQuadro`). */
const TICK_MS = 100;

/** Breathing room at the end of the tape before cutting back to the start (item
 *  22): the last frame needs to stay readable on screen before the broadcast
 *  "goes back to tape". */
const PAUSA_FIM_MS = 2_000;

/** Same shape `Hud.tsx` already consumes from vitrine mode, plus the badge.
 *  `resumo` and `touches` are `null` on purpose: the tape only carries
 *  `ServerMsg`, and the public page has no `/api/*` to fill in the rest (no
 *  made-up numbers). */
export interface FitaOutput {
  state: HudState;
  mePrimaryId: string | null;
  meName: string | null;
  resumo: VitrineResumo | null;
  touches: VitrineTouches | null;
  /** always `false`: the tape is a REAL match, the EXAMPLE stamp belongs to the vitrine. */
  isExample: boolean;
  /** `null` until the first frame — the badge doesn't paint before it knows what
   *  it is (a green flash is forbidden). */
  selo: Selo | null;
}

type Fase = 'sem-fita' | 'carregando' | 'tocando' | 'falhou';

export function useFita(): FitaOutput | null {
  const [url] = useState(() => parseFitaQuery(window.location.search));
  const [meNome] = useState(() => parseMeQuery(window.location.search));
  const [fase, setFase] = useState<Fase>(() => (parseFitaQuery(window.location.search) ? 'carregando' : 'sem-fita'));
  const [quadros, setQuadros] = useState<QuadroFita[]>([]);
  const [gravadaEm, setGravadaEm] = useState<Date | null>(null);
  const [state, setState] = useState<HudState>(initialHudState);
  const [tocou, setTocou] = useState(false); // has the first frame gone on air yet?

  useEffect(() => {
    if (!url) return;
    let vivo = true;
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        // No date field in the NDJSON contract: the replay's date comes from the
        // static file's `Last-Modified`. Missing → badge with no date (still
        // honest: it says REPLAY, just doesn't say when).
        const lm = r.headers.get('last-modified');
        return r.text().then((texto) => ({ texto, lm }));
      })
      .then(({ texto, lm }) => {
        if (!vivo) return;
        const q = parseFita(texto);
        if (q.length === 0) throw new Error('empty tape');
        const d = lm ? new Date(lm) : null;
        setGravadaEm(d && !Number.isNaN(d.getTime()) ? d : null);
        setQuadros(q);
        setFase('tocando');
      })
      .catch(() => {
        // 404/network/garbage: falls back to the vitrine. Never an error screen.
        if (vivo) setFase('falhou');
      });
    return () => {
      vivo = false;
    };
  }, [url]);

  // driver: ABSOLUTE `t` + batch catch-up. A `setTimeout` chain per `dt` would
  // drift by minutes in a background tab (browsers clamp an inactive timer to
  // ~1/s) — which is why the time is
  // recomputed from scratch on every tick instead of summed.
  const acumulado = useRef<HudState>(initialHudState);
  const proximo = useRef(0);
  const t0 = useRef(0);
  useEffect(() => {
    if (fase !== 'tocando' || quadros.length === 0) return;
    const total = duracaoFita(quadros);
    t0.current = performance.now();
    acumulado.current = initialHudState;
    proximo.current = 0;

    const tick = () => {
      const t = performance.now() - t0.current;
      if (t > total + PAUSA_FIM_MS) {
        // end of tape: cut and back to the start. The state resets, the phase
        // changes and the screens remount with `.cut-in` — the same transition as
        // always, no error screen and no new component.
        t0.current = performance.now();
        proximo.current = 0;
        acumulado.current = initialHudState;
        setState(initialHudState);
        return;
      }
      const ate = ateQuadro(quadros, t, proximo.current);
      if (ate === proximo.current) return;
      let s = acumulado.current;
      // A frame the screens cannot draw is SKIPPED and logged (the same rule as the live socket) and the cursor still
      // moves past it: without this the reducer threw again on every tick and the recording stopped at that frame.
      // What this path checks: the SHAPE of each frame (`assertFrameShape`). The size of the text is not checked here:
      // `assertFrameSize` guards the live socket, where the text arrives unparsed; a recording line is already read.
      for (let i = proximo.current; i < ate; i++) {
        try {
          assertFrameShape(quadros[i].msg);
          s = reduce(s, quadros[i].msg);
        } catch (err) {
          reportSkippedFrame(err);
        }
      }
      proximo.current = ate;
      acumulado.current = s;
      setState(s);
      setTocou(true);
    };

    tick(); // doesn't wait for a whole tick before the first frame lands
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, [fase, quadros]);

  if (fase === 'sem-fita' || fase === 'falhou') return null;

  // `?me=<nick>`: with no `/api/me` on Pages, "who is the Owner" resolves by
  // NAME, and the primaryId (synthetic, coming from the gate) comes from the
  // roster itself — it's what all three uses in PlayerCards.tsx read (reencontro,
  // platform icon, flip-key).
  const mePrimaryId = meNome ? (state.players.find((p) => p.name === meNome)?.primaryId ?? null) : null;

  return {
    state,
    mePrimaryId,
    meName: meNome,
    resumo: null,
    touches: null,
    isExample: false,
    // Phase 0 only knows REPLAY: there is no live publisher in this phase, so
    // 'ao-vivo'/'atraso' (live/delayed, which the Selo knows how to render) are never reached from here.
    selo: tocou ? { estado: 'reprise', ...(gravadaEm ? { gravadaEm } : {}) } : null,
  };
}
