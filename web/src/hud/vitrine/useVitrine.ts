// web/src/hud/vitrine/useVitrine.ts
// The only DOM/timer touchpoint of showcase mode — the rest of the module
// (vitrine.ts, fixtures.ts) is pure logic. `?vitrine=` is read ONCE on mount
// (same pattern as useSkin.ts/useDashboardView.ts: dev querystring precedence,
// stable for the page's lifetime — never changes mid-session). `null` = mode
// off; Hud.tsx falls back to the real useHudSocket()/useHudSummary().
import { useEffect, useState } from 'react';
import type { HudState } from '../state';
import type { CareerGoalMoments, PersonalBest } from '../../../../shared/dto.js';
import { VITRINE_ME, VITRINE_RESUMO, VITRINE_TEMPO, VITRINE_TOUCHES, VITRINE_TOUCHES_ZERO } from './fixtures';
import type { MatchTime } from '../matchTime';
import { buildVitrineState, parseVitrineFlags, parseVitrineQuery, sceneAtIndex, VITRINE_DWELL_MS, type VitrineScene } from './vitrine';
import type { TouchPoint } from '../heatmap';

// Same contract as HudSummary/LastTouches (Hud.tsx, GET /api/hud/summary and
// GET /api/hud/last-touches) — duplicated here on purpose: importing from
// Hud.tsx would create a cycle (Hud.tsx → useVitrine.ts → Hud.tsx). Structural,
// not nominal: VITRINE_RESUMO/VITRINE_TOUCHES (fixtures.ts) and the real data both match it.
export interface VitrineResumo {
  windows: { id: string; label: string; matches: number; wins: number; losses: number; goals: number; assists: number; saves: number; mvps: number; avgRating: number; series?: (number | null)[] }[];
  streak: { current: number; best: number; isRecord: boolean };
  bests: PersonalBest[];
  // Carta do lance's career ribbon, the optional field (shared/dto.ts) —
  // present in the showcase fixture (fixtures.ts#VITRINE_RESUMO) so
  // ?vitrine=goal_replay demonstrates the FULL "Nth <MOMENT> goal of the
  // career" line, not just the fallback (goalCard.ts#careerRibbon).
  career?: CareerGoalMoments;
}
export interface VitrineTouches {
  matchId: number | null;
  myTeam: number | null;
  points: TouchPoint[];
}

export interface VitrineOutput {
  scene: VitrineScene;
  state: HudState;
  /** Postgame time + possession. OPTIONAL on purpose: the editor
   *  preview (preview.ts) builds this same object and has nowhere to source
   *  this from; absent = the time block doesn't show up, which is exactly the
   *  production behavior while the new payload doesn't exist yet. */
  tempo?: MatchTime | null;
  // string|null (widened for the editor preview): the public showcase mode
  // always keeps a non-null string (VITRINE_ME); the consumers (Live/Intro, the
  // only ones who read this) already handled `string|null` all along (the real
  // production value is `string|null`).
  mePrimaryId: string | null;
  meName: string | null;
  // null only in the editor preview with a real match + a failed /api/hud/summary:
  // a real scene never gets a fictional, unstamped resumo; the
  // public showcase mode stays always non-null (VITRINE_RESUMO). Consumption is null-safe (Hud.tsx).
  resumo: VitrineResumo | null;
  touches: VitrineTouches;
  // true = data marked as FICTIONAL (shows the "EXAMPLE" stamp).
  // Public showcase mode (?vitrine=) is ALWAYS fictional; the editor preview uses
  // the same output shape but only marks this when there's no real match on file.
  isExample: boolean;
}

/**
 * `forcar`: enters LOOP even without `?vitrine=` in the URL. Exists because the
 * frame's URL contract is `/app/hud?fita=<url>&me=<nick>`,
 * WITHOUT `?vitrine=`. If the tape 404s (and it will 404 until the first real
 * one is recorded), without this the HUD would fall back to the local
 * WebSocket, which doesn't exist on Pages: it would keep trying to reconnect
 * forever and `.status-pill` would say "connected, waiting for a match" on a
 * page with no connection at all. The showcase with the EXAMPLE stamp is the
 * honest fallback.
 */
export function useVitrine(forcar = false): VitrineOutput | null {
  const [modeQuery] = useState(() => parseVitrineQuery(window.location.search));
  // `?v=t1,noassist,ground,common`: goal_replay/
  // goal_replay_act2 variant flags — read once, same lifetime as the scene itself.
  const [flags] = useState(() => parseVitrineFlags(window.location.search));
  const mode = modeQuery ?? (forcar ? 'loop' : null);
  const [index, setIndex] = useState(0);

  // only the loop (scene not pinned by querystring) needs a timer
  useEffect(() => {
    if (mode !== 'loop') return;
    const id = setInterval(() => setIndex((i) => i + 1), VITRINE_DWELL_MS);
    return () => clearInterval(id);
  }, [mode]);

  if (mode === null) return null;
  const scene = mode === 'loop' ? sceneAtIndex(index) : mode;
  return {
    scene,
    state: buildVitrineState(scene, undefined, flags),
    mePrimaryId: VITRINE_ME.primaryId,
    meName: VITRINE_ME.name,
    resumo: VITRINE_RESUMO,
    // Podium `&v=zero`: 1st match of the career, no touches recorded — the
    // ONLY flag that reaches past the postgame script into the touches fixture.
    touches: flags.has('zero') ? VITRINE_TOUCHES_ZERO : VITRINE_TOUCHES,
    tempo: VITRINE_TEMPO,
    isExample: true,
  };
}
