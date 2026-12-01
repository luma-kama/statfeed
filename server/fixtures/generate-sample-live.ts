// server/fixtures/generate-sample-live.ts
//
// The ONE source of the three "live" simulator fixtures (`sample-live.ndjson` 2v2,
// `sample-live-3v3.ndjson`, `sample-live-4v4.ndjson`). Nothing in those files is written by
// hand: `server/test/sample-live-fixtures.test.ts` fails if a file on disk differs from what
// `generateLive()` returns, so editing a fixture means editing this file and re-running
//
//   npm run fixtures:live -w server
//
// Why they exist: `sample-session.ndjson` has no `RoundStarted`, so the HUD never leaves the
// intro/replay/podium screens with it and the live screen (player cards, bands) is never shown.
// These matches walk the whole phase machine: intro -> live -> goal -> replay -> live -> ... ->
// postgame -> idle.
//
// Everything here is synthetic: invented nicknames, invented ids in the real
// `<Platform>|<id>|0` shape, and a `SIM-` match guid (the production collector quarantines
// that prefix, so a stray simulator never becomes a recorded match).
//
// Shape of the game, on purpose:
// - Speeds are km/h, like the real API (`Game.Ball.Speed` 0..96, `GoalSpeed`, `PreHitSpeed`...).
// - Every `Score` increment is the value of the award the game announced in a `StatfeedEvent`,
//   with the values read from the score-delta table in `src/score-delta.ts` (never copied by hand).
//   A leftover would be decomposed by the recorder into plays nobody played (CenterBall, ClearBall).
//   `generateLiveScript().played` is the exact count of recorded plays, and a test compares it to
//   what the recorder stored.
// - `StatfeedEvent.Type` is a display label distinct from `EventName` (Demolish -> "Demolition").
// - Only the first `GoalScored` of the process has a zeroed `ImpactLocation`; the next ones carry
//   the previous goal's point (a stale plugin variable), and the replay echo carries the real one.
// - Boost is sent for BOTH teams: the shape of a spectator (a player's own client never receives the
//   opponent's boost). The HUD draws the boost bar only on the cards of the OWNER's team, and only
//   once a profile is confirmed. So the player card with a bar - the tallest one - exists only with an
//   owner, and an example played with no confirmed profile shows no boost bar at all.
//
// How to see the "me" card and the boost bar on the FIRST pass (clean data dir, explicit ports):
//   1. play `sample-live-warmup.ndjson` (generated here too, at `SIM_DELAY_MS=50`) and wait for the
//      simulator's `[sim] fixture finished` line (the collector reconnects every 3 s, so stopping earlier
//      can leave step 2 with a 404): a few ticks of a match with another guid and only the owner on the
//      field. It introduces the player to the database. It is stored as a 0-0 match closed as
//      `abandoned`: it does not count as a match (0-0, under a minute), stores no play, and no player of
//      the real example is a "reunion" (nobody else is in it). On a QA instance it DOES leave a trace: the
//      HUD session clock counts from its start, `GET /api/matches` lists it as abandoned, the abandoned
//      counter of the totals is 1, and there are two sessions and two raw files;
//   2. stop that simulator, confirm the profile with `POST /api/me` and `{"primaryId": "<ownerIdOf()>"}`
//      on the isolated instance's port, NEVER 8123 (the first car of team 0 in every example:
//      `Steam|10000000000000000|0`);
//   3. open - or reload - `/hud` NOW, after step 2: the HUD asks the server who the owner is only when the
//      page loads and when the phase goes back to `idle`, and `POST /api/me` tells nobody. A HUD opened
//      before step 2 plays the whole example with no "me" card, no boost bar and the profile question;
//   4. play the example. The very first `live` snapshot already carries the owner.
// The full command sequence is in the header of `src/simulator.ts`.
//
// Event shapes follow `server/src/fields.ts` (the only module that knows the Stats API):
// `Game.Teams` / `Game.TimeSeconds` / `Game.Ball`, `StatfeedEvent.MainTarget`, `GoalScored`
// with `Scorer` + `BallLastTouch.Player`, and the replay echo (empty Scorer, speed 0, filled-in
// `ImpactLocation`).
//
// The game clock does not run in real time here: a simulator line is one message every
// `SIM_DELAY_MS`, and the clock advances once per live tick so the match goes 5:00 -> 0:00.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Award values, read from the score-delta table so the fixtures can never drift from it. */
function awardValues(): Record<string, number> {
  const src = fs.readFileSync(path.join(here, '..', 'src', 'score-delta.ts'), 'utf8');
  const block = /const VALOR[^{]*\{([^}]*)\}/.exec(src)?.[1];
  if (!block) throw new Error('score-delta.ts: award table (VALOR) not found');
  const out: Record<string, number> = {};
  for (const m of block.matchAll(/(\w+):\s*(\d+)/g)) out[m[1]] = Number(m[2]);
  return out;
}
const VALUE = awardValues();
for (const k of ['Shot', 'Save', 'Goal', 'Assist']) {
  if (!(k in VALUE)) throw new Error(`score-delta.ts: no value for ${k}`);
}

/** The label the game puts in `StatfeedEvent.Type` (distinct from `EventName`). */
const TYPE_LABEL: Record<string, string> = {
  Shot: 'Shot on Goal',
  Goal: 'Goal',
  Assist: 'Assist',
  Save: 'Save',
  Demolish: 'Demolition',
};

/** Live ticks before each goal, and after the last one (the match is 2-1 for team 0). */
export const LIVE_STEPS = { beforeGoal1: 60, beforeGoal2: 40, beforeGoal3: 40, afterGoal3: 30 } as const;
const INTRO_TICKS = 8;
const REPLAY_TICKS = 5;
const PODIUM_TICKS = 20;

/** Output files: players per team -> file name. */
export const LIVE_FIXTURES: Record<number, string> = {
  2: 'sample-live.ndjson',
  3: 'sample-live-3v3.ndjson',
  4: 'sample-live-4v4.ndjson',
};

const PLATFORMS = ['Steam', 'Epic', 'PS4', 'XboxOne'] as const;
// A long nickname sits at index 1 of each team, so both are on screen in every size.
const NAMES: [string[], string[]] = [
  ['Zephyra', 'Sir Reginald Fluffington III', 'Lumo', 'Quokka'],
  ['Mochi', 'Dame Rosalind Featherstonehaugh', 'Tangerine', 'Pixel Bolt'],
];
const TEAM_COLORS = [
  { Name: 'Blue', ColorPrimary: '1873FF', ColorSecondary: '0B2E6B' },
  { Name: 'Orange', ColorPrimary: 'E8730C', ColorSecondary: '6B3305' },
];

interface Ref { Name: string; Shortcut: number; TeamNum: number }
interface P {
  id: string;
  name: string;
  team: number;
  score: number;
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  demos: number;
  touches: number;
  carTouches: number;
  boost: number;
  boosting: boolean;
  demolishedBy: Ref | null;
}

/** The roster of a `perTeam`v`perTeam` match: [team 0..., team 1...] (the game's `Players[]` order). */
export function rosterOf(perTeam: number): { id: string; name: string; team: number }[] {
  if (perTeam < 1 || perTeam > 4) throw new Error(`perTeam must be 1..4, got ${perTeam}`);
  const out: { id: string; name: string; team: number }[] = [];
  for (const team of [0, 1]) {
    for (let i = 0; i < perTeam; i++) {
      out.push({ id: `${PLATFORMS[i]}|100000000000000${team}${i}|0`, name: NAMES[team][i], team });
    }
  }
  return out;
}

export function guidOf(perTeam: number): string {
  return `SIM-LIVE-${perTeam}V${perTeam}`;
}

/** The warm-up pass: file name and match guid (`SIM-` like the examples, so the production collector quarantines it too). */
export const WARMUP_FIXTURE = 'sample-live-warmup.ndjson';
export const WARMUP_GUID = 'SIM-LIVE-WARMUP';
const WARMUP_TICKS = 6;

/** The player to confirm as the owner: first car of team 0, the same id and nickname in every example. */
export function ownerIdOf(): string {
  return rosterOf(1)[0].id;
}

/**
 * The warm-up as NDJSON text: a match with another guid and ONLY the owner on the field, a few ticks, then
 * `MatchDestroyed`. It has no `StatfeedEvent`, `GoalScored`, `BallHit` or `MatchEnded`: no play is stored and the
 * score stays 0-0. The recorder closes it as `abandoned`, and a tied scoreline never counts as a match. Pure and
 * deterministic.
 */
export function generateWarmup(): string {
  const [owner] = rosterOf(1);
  const lines: string[] = [];
  const push = (event: string, data: Record<string, unknown>): void => {
    lines.push(JSON.stringify({ event, data }));
  };
  push('MatchCreated', { MatchGuid: WARMUP_GUID });
  push('MatchInitialized', { MatchGuid: WARMUP_GUID });
  for (let i = 0; i < WARMUP_TICKS; i++) {
    push('UpdateState', {
      MatchGuid: WARMUP_GUID,
      Game: {
        TimeSeconds: 300,
        bOvertime: false,
        Arena: 'Stadium_P',
        Teams: [
          { ...TEAM_COLORS[0], TeamNum: 0, Score: 0 },
          { ...TEAM_COLORS[1], TeamNum: 1, Score: 0 },
        ],
        Ball: { Speed: 0, TeamNum: 255 }, // an untouched ball has no team in the game
      },
      Players: [
        {
          PrimaryId: owner.id, Name: owner.name, TeamNum: owner.team, Score: 0, Goals: 0, Assists: 0, Saves: 0, Shots: 0,
          Demos: 0, Touches: 0, CarTouches: 0, Boost: 33, bBoosting: false, bDemolished: false,
        },
      ],
    });
  }
  push('MatchDestroyed', {});
  return lines.join('\n') + '\n';
}

export interface LiveScript {
  /** The NDJSON text: one `{event, data}` per line, trailing newline. */
  text: string;
  /** How many of each play the script made the recorder store in `stat_events` (type -> count). */
  played: Record<string, number>;
}

/** The match as NDJSON text. Pure and deterministic. */
export function generateLive(perTeam: number): string {
  return generateLiveScript(perTeam).text;
}

export function generateLiveScript(perTeam: number): LiveScript {
  const played: Record<string, number> = {};
  const note = (type: string): void => {
    played[type] = (played[type] ?? 0) + 1;
  };
  let awaitingKickoff = false; // the 1st BallHit after a RoundStarted is recorded as KickoffWon
  const guid = guidOf(perTeam);
  const ps: P[] = rosterOf(perTeam).map((r) => ({
    ...r,
    score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0,
    boost: 33, boosting: false, demolishedBy: null,
  }));
  const lines: string[] = [];
  const score: [number, number] = [0, 0];
  let clock = 300;
  let step = 0; // global live-tick counter: drives every "variety" pattern deterministically
  const totalLive = Object.values(LIVE_STEPS).reduce((a, b) => a + b, 0);
  let liveDone = 0;

  const push = (event: string, data: Record<string, unknown>): void => {
    lines.push(JSON.stringify({ event, data }));
  };
  const ref = (p: P): Ref => ({ Name: p.name, Shortcut: 1 + ps.indexOf(p), TeamNum: p.team });
  const guidOnly = { MatchGuid: guid };

  const tick = (): void => {
    push('UpdateState', {
      MatchGuid: guid,
      Game: {
        TimeSeconds: clock,
        bOvertime: false,
        Arena: 'Stadium_P',
        Teams: [
          { ...TEAM_COLORS[0], TeamNum: 0, Score: score[0] },
          { ...TEAM_COLORS[1], TeamNum: 1, Score: score[1] },
        ],
        Ball: { Speed: 20 + ((step * 17) % 70), TeamNum: step % 2 }, // km/h, 20..89
      },
      Players: ps.map((p) => ({
        PrimaryId: p.id,
        Name: p.name,
        TeamNum: p.team,
        Score: p.score,
        Goals: p.goals,
        Assists: p.assists,
        Saves: p.saves,
        Shots: p.shots,
        Demos: p.demos,
        Touches: p.touches,
        CarTouches: p.carTouches,
        Boost: p.boost,
        bBoosting: p.boosting,
        bDemolished: p.demolishedBy !== null,
        ...(p.demolishedBy ? { Attacker: p.demolishedBy } : {}),
      })),
    });
  };

  const statfeed = (type: string, p: P): void => {
    push('StatfeedEvent', { MatchGuid: guid, EventName: type, Type: TYPE_LABEL[type], MainTarget: ref(p) });
    note(type);
  };

  /** One live tick: the clock moves, the cars move, and now and then something happens. */
  const liveStep = (): void => {
    step++;
    liveDone++;
    clock = liveDone >= totalLive ? 0 : Math.max(1, 300 - Math.round((300 * liveDone) / totalLive));
    ps.forEach((p, i) => {
      p.boost = (p.boost + 7 * (i + 1) + 11) % 101;
      p.boosting = (step + i) % 3 === 0;
      p.demolishedBy = null;
    });
    // a demolition now and then: the first car of team 1 is hit by the first car of team 0
    if (step % 23 === 0) {
      const victim = ps.find((p) => p.team === 1)!;
      const attacker = ps.find((p) => p.team === 0)!;
      victim.demolishedBy = ref(attacker);
      attacker.demos++;
      // the game announces it (and pays 0 Score): the recorder stores a Demolish
      push('StatfeedEvent', {
        MatchGuid: guid, EventName: 'Demolish', Type: TYPE_LABEL.Demolish, MainTarget: ref(attacker), SecondaryTarget: ref(victim),
      });
      note('Demolish');
    }
    const actor = ps[step % ps.length];
    if (step % 5 === 0) {
      actor.touches++;
      actor.carTouches++;
      if (awaitingKickoff) {
        awaitingKickoff = false;
        note('KickoffWon');
      }
      push('BallHit', {
        MatchGuid: guid,
        Players: [ref(actor)],
        Ball: {
          PreHitSpeed: 25, // km/h
          PostHitSpeed: 70,
          // alternates between the two halves so the pressure bar moves
          Location: { X: ((step * 211) % 3000) - 1500, Y: (step / 5) % 2 === 0 ? 2500 : -2500, Z: 93 },
        },
      });
    }
    if (step % 11 === 0) {
      actor.shots++;
      actor.score += VALUE.Shot;
      statfeed('Shot', actor);
    }
    if (step % 17 === 0) {
      const keeper = ps.filter((p) => p.team !== actor.team)[0];
      keeper.saves++;
      keeper.score += VALUE.Save;
      statfeed('Save', keeper);
    }
    tick();
  };

  const live = (n: number): void => {
    for (let i = 0; i < n; i++) liveStep();
  };

  const kickoff = (): void => {
    push('CountdownBegin', guidOnly);
    tick();
    push('RoundStarted', {});
    awaitingKickoff = true;
  };

  type Point = { X: number; Y: number; Z: number };
  // what the plugin's stale `ImpactLocation` holds at the next goal: the previous goal's point (zero before the 1st)
  let staleImpact: Point = { X: 0, Y: 0, Z: 0 };
  const goal = (team: number, scorerIdx: number, assisterIdx: number | null, speed: number, impact: Point): void => {
    const mates = ps.filter((p) => p.team === team);
    const scorer = mates[scorerIdx];
    const assister = assisterIdx === null ? null : mates[assisterIdx];
    scorer.shots++;
    scorer.score += VALUE.Shot;
    statfeed('Shot', scorer);
    push('GoalScored', {
      MatchGuid: guid,
      GoalSpeed: speed,
      GoalTime: clock,
      ImpactLocation: staleImpact,
      Scorer: ref(scorer),
      ...(assister ? { Assister: ref(assister) } : {}),
      BallLastTouch: { Player: ref(scorer), Speed: speed },
    });
    scorer.goals++;
    scorer.score += VALUE.Goal;
    score[team]++;
    // the game's own statfeed Goal: the recorder ignores it and stores the Goal from GoalScored,
    // so either way exactly one Goal per goal ends up in `played`
    statfeed('Goal', scorer);
    if (assister) {
      assister.assists++;
      assister.score += VALUE.Assist;
      statfeed('Assist', assister);
    }
    tick();
    push('GoalReplayStart', {});
    for (let i = 0; i < REPLAY_TICKS; i++) tick();
    // the echo: empty Scorer, speed 0, and the point the ball really crossed the line
    push('GoalScored', {
      MatchGuid: guid,
      GoalSpeed: 0,
      GoalTime: clock,
      ImpactLocation: impact,
      Scorer: { Name: '', Shortcut: 0, TeamNum: 0 },
      BallLastTouch: { Player: ref(scorer), Speed: 0 },
    });
    tick();
    push('GoalReplayEnd', {});
    staleImpact = impact;
  };

  push('MatchCreated', guidOnly);
  push('MatchInitialized', guidOnly);
  for (let i = 0; i < INTRO_TICKS; i++) tick();
  kickoff();

  live(LIVE_STEPS.beforeGoal1);
  goal(0, 0, 1, 112, { X: 300, Y: 5120, Z: 240 });
  kickoff();

  live(LIVE_STEPS.beforeGoal2);
  goal(1, 0, null, 87, { X: -400, Y: -5120, Z: 120 });
  kickoff();

  live(LIVE_STEPS.beforeGoal3);
  goal(0, 1, 0, 134, { X: 150, Y: 5120, Z: 310 });
  kickoff();

  live(LIVE_STEPS.afterGoal3);
  push('MatchEnded', { MatchGuid: guid, WinnerTeamNum: 0 });
  push('PodiumStart', {});
  for (let i = 0; i < PODIUM_TICKS; i++) tick();
  push('MatchDestroyed', {});

  return { text: lines.join('\n') + '\n', played };
}

/** Writes the three examples and the warm-up next to this module. */
export function writeAll(dir = here): void {
  for (const [perTeam, file] of Object.entries(LIVE_FIXTURES)) {
    fs.writeFileSync(path.join(dir, file), generateLive(Number(perTeam)));
  }
  fs.writeFileSync(path.join(dir, WARMUP_FIXTURE), generateWarmup());
}

// run directly (`npm run fixtures:live -w server`), not imported by a test
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeAll();
  console.log(`wrote ${[...Object.values(LIVE_FIXTURES), WARMUP_FIXTURE].join(', ')} in ${here}`);
}
