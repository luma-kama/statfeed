// web/src/hud/fita/fita.ts
// Pure logic of the tape player (live-preview Phase 0). Zero DOM,
// zero timer: the hook (useFita.ts) is what plays it; only the time arithmetic
// lives here.
//
// Tape format (URL contract): NDJSON, one line per
// message, `{"dt":<ms since the previous one>,"msg":<already-masked ServerMsg>}` —
// exactly what the socket delivers to the HUD, plus one number. `msg` is folded by
// the SAME `reduce()` as the socket: the tape swaps the SOURCE, never the
// renderer.
import type { HudPhase, ServerMsg } from '../state';

/**
 * Cap on `dt` in phases WITHOUT PLAY. This is the ONLY point in the player where
 * the tape's time gets edited — and the replay badge declares it.
 *
 * Originally the plan was to compress `idle` to ~15s, but the first real tape showed
 * the wait doesn't live in `idle`: of the 11.2 min recorded, `idle` had 0.0 min (3
 * frames) and the dead time was in `postgame` (one 23.6s `dt`). So the cap
 * applies to phases without play — the original
 * spirit, without editing the match's PACE, which is what would happen if it
 * caught `live`/`goal_replay`.
 */
export const IDLE_TETO_MS = 15_000;

/**
 * Where the cap applies. `menu` is NOT here, and that's not an oversight: it isn't
 * a `HudPhase` — it only arrives in `status` messages, which `reduce()` ignores
 * for phase (`state.ts`) and which `faseDe` below ignores too, on purpose.
 * Including it here would be dead code as long as the parser tracks the same
 * phase the reducer produces.
 */
const FASES_SEM_JOGO: ReadonlySet<HudPhase> = new Set<HudPhase>(['idle', 'postgame']);

/** One tape line, already with the ABSOLUTE time since the start (absolute
 *  `t`, never a chain of `setTimeout` per `dt` — see `ateQuadro`). */
export interface QuadroFita {
  /** ms since the first frame, with the `idle` cap already applied. */
  t: number;
  msg: ServerMsg;
}

/** The only folder a tape may be fetched from. */
export const FITA_PREFIXO = '/live/';

/**
 * `?fita=<url>` — read once, like `?vitrine=`/`?skin=`.
 *
 * ONLY the page's own origin and ONLY under `/live/` are accepted; anything else (another origin,
 * another folder, a protocol-relative or backslash trick, a `..` that climbs out of `/live/`) is
 * ignored as if the parameter were absent: the HUD then shows its marked EXAMPLE showcase instead of
 * a made-up "real match" under the official domain. The value is judged AFTER the URL parser has
 * normalized it (dot segments resolved, backslashes turned into slashes), and only the normalized
 * path is returned (no query, no fragment).
 *
 * `origin` is injected so the rule is a pure function; it defaults to the page's own.
 */
export function parseFitaQuery(
  search: string,
  origin: string = typeof window !== 'undefined' ? window.location.origin : 'http://localhost',
): string | null {
  const v = new URLSearchParams(search).get('fita');
  if (!v) return null;
  let u: URL;
  let self: URL;
  try {
    self = new URL(origin);
    u = new URL(v, self);
  } catch {
    return null;
  }
  if (u.origin !== self.origin) return null;
  if (!u.pathname.startsWith(FITA_PREFIXO) || u.pathname.length === FITA_PREFIXO.length) return null;
  return u.pathname;
}

/** `?me=<nick>` — who the Owner is without `/api/me` (doesn't exist on Pages). */
export function parseMeQuery(search: string): string | null {
  const v = new URLSearchParams(search).get('me');
  return v ? v : null;
}

/** The phase the message ESTABLISHES, or `null` if it doesn't touch the phase. */
function faseDe(msg: ServerMsg): HudPhase | null {
  if (msg.type === 'phase') return msg.phase;
  if (msg.type === 'live') return msg.phase ?? 'live';
  return null;
}

/**
 * NDJSON → frames with absolute `t`. An empty or truncated line (file cut off
 * mid-write) is SKIPPED, it doesn't bring the tape down: the player would rather
 * replay less than show an error screen.
 */
export function parseFita(texto: string): QuadroFita[] {
  const quadros: QuadroFita[] = [];
  let t = 0;
  let fase: HudPhase | null = null; // the phase IN EFFECT when this frame arrives
  for (const linha of texto.split('\n')) {
    const s = linha.trim();
    if (!s) continue;
    let l: { dt?: unknown; msg?: ServerMsg } | null = null;
    try {
      l = JSON.parse(s) as { dt?: unknown; msg?: ServerMsg };
    } catch {
      continue; // truncated line: skip and move on
    }
    if (!l?.msg || typeof l.msg !== 'object') continue;
    const dt = typeof l.dt === 'number' && Number.isFinite(l.dt) ? Math.max(0, l.dt) : 0;
    t += fase && FASES_SEM_JOGO.has(fase) ? Math.min(dt, IDLE_TETO_MS) : dt;
    quadros.push({ t, msg: l.msg });
    fase = faseDe(l.msg) ?? fase;
  }
  return quadros;
}

/**
 * Batch catch-up: index of the first frame not yet dispatched after advancing the
 * clock to `t`. Returns the cut point, not the frames — the hook is what folds
 * them, one `reduce()` per frame.
 *
 * This fix addresses a bug in the naive design: browsers
 * clamp a background tab's timer to ~1/s, so a chain of `setTimeout(dt)` calls
 * drifts by MINUTES in a minimized tab. With absolute `t`, waking up late just
 * means dispatching several frames at once — the tape never drifts.
 */
export function ateQuadro(quadros: QuadroFita[], t: number, desde = 0): number {
  let i = Math.max(0, desde);
  while (i < quadros.length && quadros[i].t <= t) i++;
  return i;
}

/** Total duration (ms). Empty tape = 0. */
export function duracaoFita(quadros: QuadroFita[]): number {
  return quadros.length === 0 ? 0 : quadros[quadros.length - 1].t;
}

export type EstadoSelo = 'ao-vivo' | 'atraso' | 'reprise';

/**
 * Badge state. In Phase 0 only `reprise` (replay) happens — `ao-vivo`
 * (live) and `atraso` (delayed) exist in the code because the design has three
 * states and Phase 1 lights up the other two without touching this. `null` = we
 * don't know yet: the badge paints NOTHING before the first frame (a
 * green flash is forbidden, the skeleton stays `--neutral`).
 */
export interface Selo {
  estado: EstadoSelo;
  /** only in `atraso` (delayed): minutes, rounded — never a running counter. */
  atrasoMin?: number;
  /** only in `reprise` (replay): when the tape was recorded, if the server said so. */
  gravadaEm?: Date;
}
