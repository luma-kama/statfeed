// server/test/sample-live-fixtures.test.ts
// The three "live" simulator fixtures reach the live screen, with 4, 6 and 8 players, and the
// files on disk are what the single generator produces (line endings aside).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { countsAsMatch } from '../src/derived.js';
import { ownerInMatch } from '../src/owner.js';
import {
  generateLive,
  generateLiveScript,
  generateWarmup,
  guidOf,
  LIVE_FIXTURES,
  ownerIdOf,
  rosterOf,
  WARMUP_FIXTURE,
  WARMUP_GUID,
} from '../fixtures/generate-sample-live.js';
import { playFixture, SIM_DEFAULT_DELAY_MS, type FixtureTrace } from './play-fixture.js';

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const MIN_LIVE_BEFORE_FIRST_GOAL_MS = 30_000;

/** Same text, ignoring CR at the end of a line (a Windows checkout turns the files into CRLF). */
const lf = (s: string): string => s.replace(/\r\n/g, '\n');

/** The journey every "live" fixture must make. Throws (via expect) at the first thing that is off. */
export function assertReachesLive(t: FixtureTrace, perTeam: number): void {
  const firstGoal = t.timeline.indexOf('goal');
  const firstLive = t.timeline.indexOf('phase:live');
  const firstReplay = t.timeline.indexOf('phase:goal_replay');
  // intro, then live BEFORE the first goal
  expect(t.phases[0], 'the match opens in the intro').toBe('intro');
  expect(firstLive, 'the live phase is reached').toBeGreaterThan(-1);
  expect(firstGoal, 'a goal was recorded').toBeGreaterThan(-1);
  expect(firstLive, 'live comes before the first goal').toBeLessThan(firstGoal);
  // and back to live AFTER a replay
  const liveAfterReplay = t.timeline.indexOf('phase:live', firstReplay + 1);
  expect(firstReplay, 'a goal replay was reached').toBeGreaterThan(-1);
  expect(liveAfterReplay, 'live is reached again after the replay').toBeGreaterThan(firstReplay);
  // the live screen sits still long enough to be looked at
  const liveTicksBeforeGoal = t.timeline.slice(0, firstGoal).filter((e) => e === 'live:live').length;
  expect(liveTicksBeforeGoal * SIM_DEFAULT_DELAY_MS, 'live ms before the first goal').toBeGreaterThanOrEqual(
    MIN_LIVE_BEFORE_FIRST_GOAL_MS,
  );
  // the snapshot carries the whole roster, two even teams
  const snap = t.firstLive.live;
  expect(snap.players).toHaveLength(perTeam * 2);
  expect(snap.players.filter((p) => p.team === 0)).toHaveLength(perTeam);
  expect(snap.players.filter((p) => p.team === 1)).toHaveLength(perTeam);
  // the match closes with a score and final stats
  expect(t.phases).toContain('postgame');
  expect(t.phases.at(-1)).toBe('idle');
}

describe.each(Object.entries(LIVE_FIXTURES).map(([n, file]) => ({ perTeam: Number(n), file })))(
  '$perTeam-a-side live fixture ($file)',
  ({ perTeam, file }) => {
    it('walks intro -> live -> goal -> replay -> live -> postgame with the whole roster', async () => {
      const t = await playFixture(path.join(fixturesDir, file));
      assertReachesLive(t, perTeam);
      expect(t.phases).toEqual([
        'intro', 'live', 'goal_replay', 'live', 'goal_replay', 'live', 'goal_replay', 'live', 'postgame', 'idle',
      ]);
    });

    it('closes the match 2-1 with final stats and counts as a match at the default delay', async () => {
      const t = await playFixture(path.join(fixturesDir, file));
      const m = t.db.prepare('SELECT * FROM matches').get() as Record<string, unknown>;
      expect(m.match_guid).toBe(guidOf(perTeam));
      expect(m.team0_score).toBe(2);
      expect(m.team1_score).toBe(1);
      expect(m.ended_at).toBeTruthy();
      expect(m.ended_reason).toBe('ended');
      expect(
        countsAsMatch({
          guid: m.match_guid as string,
          startedAt: m.started_at as string,
          endedAt: m.ended_at as string,
          t0: m.team0_score as number,
          t1: m.team1_score as number,
        }),
      ).toBe(true);
      // duration by lines x delay, independent of the injected clock
      const minutes = ((t.matchEndedLine - t.matchCreatedLine) * SIM_DEFAULT_DELAY_MS) / 60000;
      expect(minutes).toBeGreaterThanOrEqual(1);

      const goals = t.db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'Goal'").get();
      expect(goals).toEqual({ n: 3 });
      const first = rosterOf(perTeam)[0];
      const row = t.db
        .prepare(
          `SELECT goals, assists FROM match_players mp JOIN players p ON p.id = mp.player_id WHERE p.primary_id = ?`,
        )
        .get(first.id);
      expect(row).toEqual({ goals: 1, assists: 1 });
      expect(t.db.prepare('SELECT COUNT(*) AS n FROM match_players').get()).toEqual({ n: perTeam * 2 });
    });

    it('the file on disk is what the generator produces (line endings aside)', () => {
      // toBe on the texts, so a failure prints the line that differs
      expect(lf(fs.readFileSync(path.join(fixturesDir, file), 'utf8'))).toBe(lf(generateLive(perTeam)));
    });

    it('stores exactly the plays the script played: no derived CenterBall/ClearBall', async () => {
      const t = await playFixture(path.join(fixturesDir, file));
      const rows = t.db.prepare('SELECT type, COUNT(*) AS n FROM stat_events GROUP BY type').all() as { type: string; n: number }[];
      const stored = Object.fromEntries(rows.map((r) => [r.type, r.n]));
      expect(stored).toEqual(generateLiveScript(perTeam).played);
      // a residue below 10 is only a console.warn, invisible in the table above
      expect(t.warnings.filter((w) => w.includes('undecomposed residue'))).toEqual([]);
      expect(stored.ClearBall).toBeUndefined();
      expect(stored.CenterBall).toBeUndefined();
      // the HUD's "DEMO" panel needs a demolition in the match; nothing else here would notice it gone
      expect(stored.Demolish, 'the example demolishes someone').toBeGreaterThan(0);
    });

    it('a car is shown demolished (bDemolished + Attacker) in at least one tick', () => {
      const demolished = fs
        .readFileSync(path.join(fixturesDir, file), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { event: string; data: any })
        .filter((m) => m.event === 'UpdateState')
        .flatMap((m) => m.data.Players as { bDemolished: boolean; Attacker?: { Name: string } }[])
        .filter((p) => p.bDemolished);
      expect(demolished.length).toBeGreaterThan(0);
      for (const p of demolished) expect(p.Attacker?.Name).toBeTruthy();
    });

    it('every speed is in km/h, in the game range, also in the live snapshot', async () => {
      const lines = fs.readFileSync(path.join(fixturesDir, file), 'utf8').split('\n').filter(Boolean);
      const speeds = { ball: [] as number[], goal: [] as number[], touch: [] as number[], hit: [] as number[] };
      for (const l of lines) {
        const d = (JSON.parse(l) as { data: any }).data;
        if (d.Game?.Ball?.Speed !== undefined) speeds.ball.push(d.Game.Ball.Speed);
        if (d.GoalSpeed !== undefined) speeds.goal.push(d.GoalSpeed);
        if (d.BallLastTouch?.Speed !== undefined) speeds.touch.push(d.BallLastTouch.Speed);
        if (d.Ball?.PreHitSpeed !== undefined) speeds.hit.push(d.Ball.PreHitSpeed, d.Ball.PostHitSpeed);
      }
      expect(Math.max(...speeds.ball)).toBeLessThanOrEqual(96);
      expect(Math.min(...speeds.ball)).toBeGreaterThanOrEqual(0);
      for (const v of [...speeds.goal, ...speeds.touch, ...speeds.hit]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(200);
      }
      const t = await playFixture(path.join(fixturesDir, file));
      expect(t.firstLive.live.ballSpeed).toBeGreaterThan(0);
      expect(t.firstLive.live.ballSpeed).toBeLessThanOrEqual(96);
      expect(t.maxBallSpeed).toBeLessThanOrEqual(96);
    });

    it('the replay echo stamped the impact of every goal', async () => {
      const t = await playFixture(path.join(fixturesDir, file));
      expect(t.goalImpacts).toHaveLength(3);
      for (const i of t.goalImpacts) expect(i).not.toBeNull();
    });

    it('only the first GoalScored has a zeroed ImpactLocation; the next ones carry the previous goal point', () => {
      const real = fs
        .readFileSync(path.join(fixturesDir, file), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { event: string; data: any })
        .filter((m) => m.event === 'GoalScored' && m.data.Scorer.Name !== '');
      const echoes = fs
        .readFileSync(path.join(fixturesDir, file), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { event: string; data: any })
        .filter((m) => m.event === 'GoalScored' && m.data.Scorer.Name === '');
      expect(real).toHaveLength(3);
      expect(real[0].data.ImpactLocation).toEqual({ X: 0, Y: 0, Z: 0 });
      expect(real[1].data.ImpactLocation).toEqual(echoes[0].data.ImpactLocation);
      expect(real[2].data.ImpactLocation).toEqual(echoes[1].data.ImpactLocation);
    });
  },
);

describe.each(Object.entries(LIVE_FIXTURES).map(([n, file]) => ({ perTeam: Number(n), file })))(
  '$perTeam-a-side live fixture ($file) with a warm-up pass and the profile confirmed',
  ({ perTeam, file }) => {
    const warmup = { file: path.join(fixturesDir, WARMUP_FIXTURE), ownerId: ownerIdOf() };
    const matchOf = (t: FixtureTrace, guid: string) =>
      t.db.prepare('SELECT * FROM matches WHERE match_guid = ?').get(guid) as Record<string, any> | undefined;

    it('the first live snapshot of the real match already has the Owner', async () => {
      const t = await playFixture(path.join(fixturesDir, file), SIM_DEFAULT_DELAY_MS, warmup);
      const snap = t.first!;
      expect(snap, 'a live snapshot was emitted').not.toBeNull();
      expect(snap.myRating, 'myRating is not null').not.toBeNull();
      // the Owner is the first car of team 0, and he is on the field of the snapshot
      const me = snap.players.find((p) => p.primaryId === ownerIdOf());
      expect(me?.team).toBe(0);
      expect(ownerInMatch(t.db, matchOf(t, guidOf(perTeam))!.id)?.primaryId).toBe(ownerIdOf());
      // every `live` snapshot of the match has it, from the very first one
      expect(t.timeline[0]).toBe('phase:intro');
      expect(t.firstLive.live.myRating).not.toBeNull();
      // boost of the Owner's team is on the wire (the HUD draws the bar only there)
      expect(snap.players.filter((p) => p.team === 0).every((p) => typeof p.boost === 'number')).toBe(true);
    });

    it('closes 2-1 with the numbers of ONE pass: the warm-up adds no goal, play or player to the real match', async () => {
      const t = await playFixture(path.join(fixturesDir, file), SIM_DEFAULT_DELAY_MS, warmup);
      const real = matchOf(t, guidOf(perTeam))!;
      expect([real.team0_score, real.team1_score, real.ended_reason]).toEqual([2, 1, 'ended']);
      const goals = t.db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'Goal'").get();
      expect(goals).toEqual({ n: 3 });
      const rows = t.db.prepare('SELECT type, COUNT(*) AS n FROM stat_events GROUP BY type').all() as { type: string; n: number }[];
      expect(Object.fromEntries(rows.map((r) => [r.type, r.n]))).toEqual(generateLiveScript(perTeam).played);
      // the Owner's own row: the same goals and assists as without the warm-up
      const mine = t.db
        .prepare('SELECT goals, assists FROM match_players mp JOIN players p ON p.id = mp.player_id WHERE p.primary_id = ? AND mp.match_id = ?')
        .get(ownerIdOf(), real.id);
      expect(mine).toEqual({ goals: 1, assists: 1 });
      expect(t.db.prepare('SELECT COUNT(*) AS n FROM match_players WHERE match_id = ?').get(real.id)).toEqual({ n: perTeam * 2 });
      expect(t.warnings.filter((w) => w.includes('undecomposed residue'))).toEqual([]);
    });

    it('the warm-up does not count as a match, has no plays and starts no reunion', async () => {
      const t = await playFixture(path.join(fixturesDir, file), SIM_DEFAULT_DELAY_MS, warmup);
      const w = matchOf(t, WARMUP_GUID)!;
      expect(w, 'the warm-up reached the database (that is how the player got introduced)').toBeDefined();
      const asCounted = (m: Record<string, any>) =>
        countsAsMatch({ guid: m.match_guid, startedAt: m.started_at, endedAt: m.ended_at, t0: m.team0_score, t1: m.team1_score });
      expect(asCounted(w)).toBe(false);
      expect(asCounted(matchOf(t, guidOf(perTeam))!)).toBe(true);
      const all = t.db.prepare('SELECT * FROM matches').all() as Record<string, any>[];
      expect(all.filter(asCounted)).toHaveLength(1);
      expect(t.db.prepare('SELECT COUNT(*) AS n FROM stat_events WHERE match_id = ?').get(w.id)).toEqual({ n: 0 });
      // nobody of the real match is a "reunion": the Owner is excluded by the recorder, the rest never met the warm-up
      expect(t.reencontros).toEqual([]);
    });

    it('the warm-up leaves a trace: a 0-0 match closed as abandoned that does not count', async () => {
      const t = await playFixture(path.join(fixturesDir, file), SIM_DEFAULT_DELAY_MS, warmup);
      const w = matchOf(t, WARMUP_GUID)!;
      expect(w, 'the warm-up match exists').toBeDefined();
      expect([w.team0_score, w.team1_score, w.ended_reason]).toEqual([0, 0, 'abandoned']);
      expect(t.db.prepare("SELECT COUNT(*) AS n FROM matches WHERE ended_reason = 'abandoned'").get()).toEqual({ n: 1 });
      expect(t.db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 2 });
      expect(
        countsAsMatch({ guid: w.match_guid, startedAt: w.started_at, endedAt: w.ended_at, t0: w.team0_score, t1: w.team1_score }),
      ).toBe(false);
    });

    it('WITHOUT the warm-up there is no Owner: myRating is null and no profile is confirmed', async () => {
      const t = await playFixture(path.join(fixturesDir, file));
      expect(t.first!.myRating).toBeNull();
      expect(t.firstLive.live.myRating).toBeNull();
      expect(t.db.prepare('SELECT COUNT(*) AS n FROM players WHERE is_me = 1').get()).toEqual({ n: 0 });
      expect(t.db.prepare('SELECT COUNT(*) AS n FROM matches').get()).toEqual({ n: 1 });
    });
  },
);

describe('the warm-up fixture', () => {
  it('the file on disk is what the generator produces (line endings aside)', () => {
    expect(lf(fs.readFileSync(path.join(fixturesDir, WARMUP_FIXTURE), 'utf8'))).toBe(lf(generateWarmup()));
  });

  it('is synthetic, quarantined by its guid prefix, and has only the Owner on the field', () => {
    expect(WARMUP_GUID).toMatch(/^SIM-/);
    expect(WARMUP_GUID).not.toBe(guidOf(2));
    const msgs = generateWarmup().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { event: string; data: any });
    const players = msgs.filter((m) => m.event === 'UpdateState').flatMap((m) => m.data.Players as { PrimaryId: string; Name: string }[]);
    expect(players.length).toBeGreaterThan(0);
    for (const p of players) expect(p.PrimaryId).toBe(ownerIdOf());
    // no award, no goal, no end: nothing that becomes a play, a score or a finished match
    for (const m of msgs) expect(['StatfeedEvent', 'GoalScored', 'BallHit', 'MatchEnded', 'RoundStarted']).not.toContain(m.event);
  });

  it('introduces the SAME player (id and nickname) that every live example puts first in team 0', () => {
    const [first] = rosterOf(1);
    for (const perTeam of Object.keys(LIVE_FIXTURES).map(Number)) expect(rosterOf(perTeam)[0]).toEqual(first);
    expect(ownerIdOf()).toBe(first.id);
    const msgs = generateWarmup().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { event: string; data: any });
    const names = msgs.filter((m) => m.event === 'UpdateState').flatMap((m) => m.data.Players.map((p: { Name: string }) => p.Name));
    expect(new Set(names)).toEqual(new Set([first.name]));
  });
});

it('control: a warm-up that is a whole match with the same players DOES start reunions (the trace sees them)', async () => {
  // a full 2v2 as the first pass, then the 3v3 (same ids for the first two of each team): not a warm-up, a rematch
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-live-fixture-control-'));
  try {
    const earlier = path.join(dir, 'earlier.ndjson');
    fs.writeFileSync(earlier, generateLive(2));
    const t = await playFixture(path.join(fixturesDir, LIVE_FIXTURES[3]), SIM_DEFAULT_DELAY_MS, { file: earlier, ownerId: ownerIdOf() });
    const ids = t.reencontros.map((r) => r.primaryId);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).not.toContain(ownerIdOf()); // the Owner never gets a card about himself
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('source-of-truth comparison and line endings', () => {
  const generated = generateLive(2);
  it('passes when the file was checked out with CRLF', () => {
    expect(lf(generated.replace(/\n/g, '\r\n'))).toBe(lf(generated));
  });
  it('fails when a name differs from the generator', () => {
    expect(lf(generated.replaceAll('Zephyra', 'Zephyrb'))).not.toBe(lf(generated));
  });
  it('fails on a hand edit of the file, CRLF or not', () => {
    const edited = generated.replace('"Score":0', '"Score":1');
    expect(lf(edited)).not.toBe(lf(generated));
    expect(lf(edited.replace(/\n/g, '\r\n'))).not.toBe(lf(generated));
  });
});

describe('the fixtures are synthetic', () => {
  it('uses the real id shape and a long nickname', () => {
    const roster = rosterOf(4);
    for (const r of roster) expect(r.id).toMatch(/^(Steam|Epic|PS4|XboxOne)\|\d+\|0$/);
    for (const team of [0, 1]) expect(roster.some((r) => r.team === team && r.name.length >= 25)).toBe(true);
    // the long nickname of each team is one of the first two, so it shows up in 2v2 too
    for (const team of [0, 1]) expect(rosterOf(2).some((r) => r.team === team && r.name.length >= 25)).toBe(true);
    expect(new Set(roster.map((r) => r.id)).size).toBe(8);
  });
});

it('sample-session.ndjson never reaches the live phase (no RoundStarted): the reason the live fixtures exist', async () => {
  const t = await playFixture(path.join(fixturesDir, 'sample-session.ndjson'));
  expect(t.phases).not.toContain('live');
  // proves the warning spy sees a real residue: the old fixture's scores do not add up
  expect(t.warnings.some((w) => w.includes('undecomposed residue'))).toBe(true);
  expect(() => assertReachesLive(t, 2)).toThrow();
});
