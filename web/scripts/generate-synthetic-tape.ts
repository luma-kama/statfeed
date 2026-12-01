// web/scripts/generate-synthetic-tape.ts
// Generates a SYNTHETIC tape in the contract format (NDJSON `{"dt","msg"}`) from
// the showcase fixtures, to develop and validate the player while no real tape
// exists yet — a review finding ("there is no archive": the first real tape is only
// born after the maintainer plays with the recorder turned on).
//
//   npx tsx web/scripts/generate-synthetic-tape.ts <output.ndjson>
//
// ⚠️ The result must NOT be published on the page. A tape's badge says
// "REPRISE — partida real" (replay — real match); serving fabricated data under it is exactly the
// deceptive claim our publishing rules exist to prevent. The page's honest fallback
// while there is no real tape is `?vitrine=`, which already carries the EXEMPLO (sample) stamp.
import { writeFileSync } from 'node:fs';
import { vitrineScript } from '../src/hud/vitrine/fixtures';
import { VITRINE_SCENES } from '../src/hud/vitrine/vitrine';

/** Recorder cadence (the publisher writes at 4 Hz). */
const STEP_MS = 250;
/** Breather between scenes — in the real game it is RL's screen transition. */
const BETWEEN_SCENES_MS = 2_000;
/** Long wait at the end, in `idle`: it exists to EXERCISE the player's 15 s cap
 *  (the playback rule). In a real tape this is the menu between matches. */
const IDLE_WAIT_MS = 90_000;

// Narrative order of a session: joins, plays, scores, ends, back to the menu.
// `VITRINE_SCENES` is the source of the scene list — if someone adds one, it
// shows up here without editing.
const ORDER = ['intro', 'live', 'goal_replay', 'postgame', 'idle'] as const;
const known = new Set<string>([...VITRINE_SCENES, 'intro']);
for (const scene of ORDER) if (!known.has(scene)) throw new Error(`unknown scene: ${scene}`);

const outFile = process.argv[2];
if (!outFile) throw new Error('usage: npx tsx web/scripts/generate-synthetic-tape.ts <output.ndjson>');

// fixed `now`: deterministic tape (same command, same file). The fixtures' dates
// are relative to it, as in the showcase.
const NOW = Date.UTC(2026, 7, 28, 21, 47);

const lines: string[] = [];
let first = true;
for (const scene of ORDER) {
  const msgs = vitrineScript(scene, NOW);
  msgs.forEach((msg, i) => {
    const dt = first ? 0 : i === 0 ? BETWEEN_SCENES_MS : STEP_MS;
    first = false;
    lines.push(JSON.stringify({ dt, msg }));
  });
}
// the menu wait goes on the LAST line: the player cuts that wait at the 15 s cap
lines.push(JSON.stringify({ dt: IDLE_WAIT_MS, msg: { type: 'phase', phase: 'idle' } }));

writeFileSync(outFile, lines.join('\n') + '\n');
console.log(`${lines.length} lines in ${outFile}`);
