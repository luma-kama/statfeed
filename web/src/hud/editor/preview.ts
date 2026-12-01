// web/src/hud/editor/preview.ts
// Scene source for the editor. Pure logic: given the last REAL match (already
// fetched by useEditorMatchData.ts, the only spot that touches fetch), builds
// the SAME output shape as showcase mode (VitrineOutput) — Hud.tsx consumes
// both through the identical `preview` prop path, no new branch. No real match
// → falls back to the showcase fixtures (vitrineScript), stamped "SAMPLE" (a
// product decision reused here, since the editor also needs a demo scene when
// there's nothing real to show).
//
// GUARDRAIL: this module is pure (function → data), zero fetch — only
// useEditorMatchData.ts (the hook) touches the network, and only when mounted
// on /hud/editor (the logged-in user's own-machine route, explicitly allowed to
// fetch — unlike the public `?vitrine=`, which never talks to production).
import type { MatchDetail } from '../../../../shared/dto.js';
import { initialHudState, reduce, type HudState, type PlayerScore, type ServerMsg } from '../state';
import type { TouchPoint } from '../heatmap';
import { buildVitrineState, type VitrineScene } from '../vitrine/vitrine';
import { VITRINE_RESUMO, VITRINE_TOUCHES } from '../vitrine/fixtures';
import type { VitrineOutput, VitrineResumo, VitrineTouches } from '../vitrine/useVitrine';

/** idle/postgame only: the only screens migrated to the addressable grid (v1 of
 *  the editor, product decision "edit idle and post-game"). */
export const EDITOR_SCENES = ['idle', 'postgame'] as const;
export type EditorScene = (typeof EDITOR_SCENES)[number];

export interface EditorTouches {
  matchId: number | null;
  myTeam: number | null;
  points: TouchPoint[];
}

export const EMPTY_EDITOR_TOUCHES: EditorTouches = { matchId: null, myTeam: null, points: [] };

/** MatchDetail (REST, historical) → ServerMsg 'match-ended' — same shape the
 *  recorder would emit live. `mvp` is left out on purpose: MatchPlayerRow
 *  doesn't carry that data (it's derived from stat_events type='MVP', not
 *  persisted in the detail query) — omitting it is honest (hasMvpColumn detects
 *  its absence and hides the column, postgameStats.ts), not fabricating an MVP
 *  the query doesn't know about. */
export function matchEndedMsgFromDetail(m: MatchDetail): ServerMsg {
  const scores: PlayerScore[] = m.players.map((p) => ({
    name: p.name,
    team: p.team,
    rating: p.rating,
    score: p.score,
    goals: p.goals,
    assists: p.assists,
    saves: p.saves,
    shots: p.shots,
    touches: p.touches,
    demos: p.demos,
  }));
  return { type: 'match-ended', result: m.result, team0: m.team0Score, team1: m.team1Score, scores };
}

/** Scene frozen from the real data (or SAMPLE fallback when `match` is null). */
export function buildEditorState(scene: EditorScene, match: MatchDetail | null, now: number): HudState {
  if (!match) return buildVitrineState(scene as VitrineScene, now); // 'idle'/'postgame' are 2 of the showcase's 4 scenes
  const script: ServerMsg[] = scene === 'idle' ? [{ type: 'phase', phase: 'idle' }] : [matchEndedMsgFromDetail(match)];
  return script.reduce(reduce, initialHudState);
}

export interface EditorMatchData {
  match: MatchDetail | null;
  touches: EditorTouches;
  resumo: VitrineResumo | null;
}

/**
 * Combines the fetched real data (or the SAMPLE fallback) into the SAME shape
 * useVitrine.ts produces — Hud.tsx injects this via `preview`, without knowing
 * whether it came from the public showcase or the editor. `isExample` (a HUD
 * skin rule): true when there's no real match — in that case we ALSO swap
 * resumo/touches for the fixtures (never mixes an empty real aggregate with a
 * fictional score: the SAMPLE scene is entirely fictional or entirely real,
 * never both).
 */
export function previewOutputFor(scene: EditorScene, data: EditorMatchData, now: number): VitrineOutput {
  const isExample = data.match === null;
  return {
    scene,
    state: buildEditorState(scene, data.match, now),
    mePrimaryId: null,
    meName: null,
    // real match with a failed /api/hud/summary ⇒ resumo null (widgets hide
    // themselves, Hud.tsx is null-safe) — NEVER VITRINE_RESUMO without a stamp
    // (a fictional number in a real scene would violate the HUD skin rules)
    resumo: isExample ? VITRINE_RESUMO : data.resumo,
    touches: (isExample ? VITRINE_TOUCHES : data.touches) as VitrineTouches,
    isExample,
  };
}

