// web/src/hud/vitrine/vitrine.ts
// Pure logic of showcase mode: querystring parsing + folding the event script
// over the SAME reducer the real WebSocket feeds (state.ts) — never a second
// state/renderer (the same principle the presets editor preview will inherit).
// Zero DOM, zero timer: directly testable.
import { initialHudState, reduce, type HudState, type ServerMsg } from '../state';
import { vitrineScript } from './fixtures';

/** The 4 canonical LOOP scenes — idle/live/goal_replay/postgame.
 * `intro` stays outside the LOOP on purpose: it isn't
 * one of the 4 card/gallery scenes, and the idle→live transition is already
 * natural without it. */
export const VITRINE_SCENES = ['idle', 'live', 'goal_replay', 'postgame'] as const;

/** Scenes reachable via `?vitrine=<scene>`. The intro is included HERE and not
 * in the loop above: it's the screen where the reunion storyline lives, and
 * without direct access, the only way to capture it (for review or media)
 * would be waiting for the game to hand out a reunion at the
 * right moment. `goal_replay_act2` is the same reasoning:
 * the loop's `goal_replay` scene deliberately freezes at act 1 (fixtures.ts's
 * own comment — the rating chip needs it there), so act 2 of the Carta do
 * lance (the figure's real trajectory + goal mouth) had NO showcase access at
 * all until this scene existed. */
export const VITRINE_DIRECT_SCENES = [...VITRINE_SCENES, 'intro', 'goal_replay_act2'] as const;
export type VitrineScene = (typeof VITRINE_DIRECT_SCENES)[number];

/** Reading cadence of the automatic loop ("~8-10s per scene"). */
export const VITRINE_DWELL_MS = 9_000;

const isScene = (v: string): v is VitrineScene => (VITRINE_DIRECT_SCENES as readonly string[]).includes(v);

/**
 * `?vitrine=` missing → `null` (mode off, the usual real HUD).
 * `?vitrine=<idle|live|goal_replay|postgame|intro>` → FIXED scene, directly
 * accessible ("?vitrine=goal_replay"). Any other value (`1`, empty,
 * garbage) → `'loop'`, the showcase cycles through the 4 loop scenes —
 * the intro doesn't join the rotation, only direct access reaches it.
 */
export function parseVitrineQuery(search: string): VitrineScene | 'loop' | null {
  const params = new URLSearchParams(search);
  if (!params.has('vitrine')) return null;
  const v = params.get('vitrine') ?? '';
  return isScene(v) ? v : 'loop';
}

/**
 * `?v=t1,noassist,ground,common` — combinable overrides for the goal_replay/
 * goal_replay_act2 scenes: the fixed scene only
 * ever produced ONE combination (blue, aerial, with assist, rare) — no direct
 * way to compare the mock's other cells (orange, no assist, grounded, a
 * common/team-frame goal) side by side. Unknown tokens are silently ignored
 * (a typo in the URL never crashes the showcase). Independent of `scene`
 * itself — the scene name and its variant flags are 2 separate query params.
 */
// `loss`/`record`/`tied`/`zero`: the podium's ("Capa do jogo")
// postgame variants — `t1` is shared with goal_replay (team perspective flip),
// not re-minted for the podium too.
// `otherMvp`: the
// crown goes to a TEAMMATE instead of the user — the vitrine used to always
// put the user as MVP, which is exactly what hid the "record shown on the
// wrong player's card" bug.
// `noMvp`: NO row carries the crown (no MVP event registered) while
// the user (isMe) is still in the match — the record must land on the session strip.
// `3v3`/`4v4`: 6 / 8 players in the final table (postgame only), to prove the column
// still fits the screen with a taller table.
// `zero`/`rare`: the flags that apply to the
// `live` scene — the mock's "estado zero" (0×0, no rating yet, empty roster,
// session's first match) and "momento raro (exemplo)" buttons. `zero` is SHARED:
// it also applies to `postgame` (1st match of the career). Every other flag stays
// goal_replay-only.
export const VITRINE_FLAGS = ['t1', 'noassist', 'ground', 'common', 'longnick', 'zero', 'rare', 'loss', 'record', 'tied', 'otherMvp', 'noMvp', '3v3', '4v4'] as const;
export type VitrineFlag = (typeof VITRINE_FLAGS)[number];
const isFlag = (v: string): v is VitrineFlag => (VITRINE_FLAGS as readonly string[]).includes(v);

export function parseVitrineFlags(search: string): Set<VitrineFlag> {
  const raw = new URLSearchParams(search).get('v') ?? '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(isFlag),
  );
}

/** The loop's scene at step N (advances by 1 per timer tick) — pure, with no
 * dependency on a wall clock: testable without faking any timer. */
export function sceneAtIndex(index: number): VitrineScene {
  const i = ((index % VITRINE_SCENES.length) + VITRINE_SCENES.length) % VITRINE_SCENES.length;
  return VITRINE_SCENES[i];
}

/** Folds the scene's script over `reduce()`, starting from the initial state —
 * pure and deterministic: same scene, same `now`, same `flags`, always the
 * same `HudState`. `flags` affects goal_replay/goal_replay_act2 (t1/noassist/
 * ground/common/longnick) AND postgame (t1/loss/record/tied/zero) —
 * every other scene ignores it. */
export function buildVitrineState(scene: VitrineScene, now = Date.now(), flags: Set<VitrineFlag> = new Set()): HudState {
  const script: ServerMsg[] = vitrineScript(scene, now, flags);
  return script.reduce(reduce, initialHudState);
}
