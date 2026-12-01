// server/test/score-delta-parity.test.ts
// The same parity golden as stat-event-parity.test.ts, but
// for the CLEAR/CENTER detector: the SAME fixture runs live (Recorder) and via rebuild
// (rebuildEvents), and the resulting stat_events sequence has to match — proof that
// score-delta.ts is called the same way from both sides (never two counts).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { Recorder } from '../src/recorder.js';
import { rebuildEvents } from '../src/events-rebuild.js';
import { accumulateRaw, impactoDe, type SfsRow } from '../src/statfeed-score.js';
import { SFS } from '../src/statfeed-score-config.js';

const GUID = 'G-N3';

const state = (scoreA: number, scoreB: number, t0: number, t1: number, time: number) => ({
  MatchGuid: GUID,
  Playlist: 'Ranked Doubles',
  Players: [
    { PrimaryId: 'Steam|1|0', Name: 'Vantage', TeamNum: 0, Score: scoreA },
    { PrimaryId: 'PS4|2|0', Name: 'rival', TeamNum: 1, Score: scoreB },
  ],
  Game: {
    Arena: 'EuroStadium_Night_P',
    TimeSeconds: time,
    bOvertime: false,
    Ball: { Speed: 0, TeamNum: 0 },
    Teams: [
      { TeamNum: 0, Name: 'BLUE', Score: t0 },
      { TeamNum: 1, Name: 'ORANGE', Score: t1 },
    ],
  },
});

const hit = (name: string, team: number, x: number, y: number, z: number) => ({
  event: 'BallHit',
  data: { MatchGuid: GUID, Players: [{ Name: name, TeamNum: team }], Ball: { Location: { X: x, Y: y, Z: z } } },
});

/** N neutral UpdateState messages (same Score, clock still ticking) — lets the credit's window close. */
function settle(scoreA: number, scoreB: number, fromTime: number, n: number): { event: string; data: Record<string, unknown> }[] {
  return Array.from({ length: n }, (_, i) => ({ event: 'UpdateState', data: state(scoreA, scoreB, 0, 0, fromTime - i) }));
}

/**
 * Vantage: silent CLEAR (+20, touch in their own area). rival: silent CENTER (+10, touch
 * in the opponent's area). Vantage again: credit EXPLAINED by the API (Shot=10 + touch=2)
 * — can't turn into any CLEAR/CENTER, proof the engine doesn't confuse a normal play
 * with residue. The clock changes on EVERY UpdateState here (clock drops 1/tick), which
 * pins the rate to the floor (5, MIN_RATE) — hence the final `settle`: 5 ticks are enough
 * to close the window on the 3 credits, using 6 for slack.
 */
const FIXTURE: { event: string; data: Record<string, unknown> }[] = [
  { event: 'MatchCreated', data: { MatchGuid: GUID } },
  { event: 'UpdateState', data: state(0, 0, 0, 0, 300) }, // baseline for both
  { event: 'RoundStarted', data: {} },

  hit('Vantage', 0, -100, -3500, 100), // own area → Yo=-3500 (CLEAR confidence: alta)
  { event: 'UpdateState', data: state(20, 0, 0, 0, 299) }, // Vantage +20 silent

  hit('rival', 1, 100, -2000, 100), // Yo = -2000*(-1) = +2000, opponent's area (CENTER confidence: media)
  { event: 'UpdateState', data: state(20, 10, 0, 0, 298) }, // rival +10 silent

  { event: 'StatfeedEvent', data: { MatchGuid: GUID, EventName: 'Shot', MainTarget: { Name: 'Vantage', TeamNum: 0 } } },
  { event: 'UpdateState', data: state(32, 10, 0, 0, 297) }, // Vantage +12 (10 from the Shot + 2 from the touch) — explained, no leftover

  ...settle(32, 10, 296, 6),

  { event: 'MatchEnded', data: { MatchGuid: GUID } },
];

interface Row {
  type: string;
  player: string | null;
  gameTime: number | null;
  metadata: unknown;
}

function dump(db: Db): Row[] {
  return (
    db
      .prepare(
        `SELECT se.type AS type, p.name AS player, se.game_time AS gameTime, se.metadata AS metadata
         FROM stat_events se LEFT JOIN players p ON p.id = se.player_id ORDER BY se.id`,
      )
      .all() as { type: string; player: string | null; gameTime: number | null; metadata: string }[]
  ).map((r) => ({ ...r, metadata: JSON.parse(r.metadata) }));
}

function run(fixture = FIXTURE): { live: Row[]; rebuilt: Row[] } {
  const db = openDb(':memory:');
  const rec = new Recorder(db, () => '2026-08-14T20:00:00.000Z');
  rec.sessionStarted('session-1.raw.json');
  for (const m of fixture) rec.handle(m);
  const live = dump(db);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-n3-parity-'));
  fs.writeFileSync(
    path.join(dir, 'session-1.raw.json'),
    fixture.map((m) => JSON.stringify({ Event: m.event, Data: JSON.stringify(m.data) })).join(''),
  );
  rebuildEvents(db, dir);
  return { live, rebuilt: dump(db) };
}

describe('CLEAR/CENTER parity between live capture and rebuild', () => {
  it('the same stat_events sequence comes out of both paths', () => {
    const { live, rebuilt } = run();
    expect(live).toEqual(rebuilt);

    // Shot is recorded on the spot (a normal StatfeedEvent); ClearBall/CenterBall only on
    // the window's finalization, `lag` ticks later — that's why it enters LATER in
    // insertion order, even though it happened earlier in the game. What matters (and
    // would be different without the fix): 4 events, not 5 — the explained credit
    // (Shot+touch) does NOT turn into a 3rd ClearBall/CenterBall.
    // KickoffWon: the fixture's 1st BallHit (Vantage, right after RoundStarted) also
    // wins the kickoff — a real, expected event, born from the same interpreter that
    // feeds score-delta. It DOES count toward the rating: flat base SFS.base.kickoffWon (3 since
    // SFS-2.2; server/test/kickoffs.test.ts checks the positive weight).
    const types = live.map((r) => r.type);
    expect(types.sort()).toEqual(['CenterBall', 'ClearBall', 'KickoffWon', 'Shot'].sort());

    // the FULL §3.6 metadata contract (not partial): source/detector/confidence/side/rate
    // + t0/t1/ot injected by the same path as every stat_event (recordStatEvent/events-rebuild)
    const clear = live.find((r) => r.type === 'ClearBall')!;
    expect(clear.player).toBe('Vantage');
    expect(clear.gameTime).toBe(299); // the clock from WHEN the credit was observed, not when it decomposed (297-6)
    expect(clear.metadata).toEqual({
      source: 'derived', detector: 'score-delta-v1', confidence: 'alta', side: -3500,
      rate: expect.any(Number), t0: 0, t1: 0, ot: false,
    });

    const center = live.find((r) => r.type === 'CenterBall')!;
    expect(center.player).toBe('rival');
    expect(center.gameTime).toBe(298);
    expect(center.metadata).toEqual({
      source: 'derived', detector: 'score-delta-v1', confidence: 'media', side: 2000,
      rate: expect.any(Number), t0: 0, t1: 0, ot: false,
    });
  });

  // SFS-2.2 SUPERSEDES this test (decided): ClearBall/CenterBall enter the score
  // at bare base (6/12), with no leverage.
  it('SFS-2.2: ClearBall/CenterBall enter the score at bare base (6/12), with no leverage', () => {
    const base: SfsRow = { type: 'Shot', playerId: 1, team: 0, gameTime: 100, overtime: false, t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null };
    expect(impactoDe({ ...base, type: 'ClearBall' })).toBe(SFS.base.clearBall);
    expect(impactoDe({ ...base, type: 'CenterBall' })).toBe(SFS.base.centerBall);

    const semDerivados = accumulateRaw([base]);
    const comDerivados = accumulateRaw([base, { ...base, type: 'ClearBall' }, { ...base, type: 'CenterBall' }]);
    expect(comDerivados.get(1)!).toBeCloseTo((semDerivados.get(1) ?? 0) + SFS.base.clearBall + SFS.base.centerBall, 9);
  });
});

describe('drain at the final whistle: the pending credit comes out, and comes out the same on both sides', () => {
  // THE SAME setup as the test above, but WITHOUT the settle: the match ends with the
  // credit still pending (the window would need 6 ticks at the rate floor; only 2 pass).
  // Before the fix the queue died at MatchEnded — the observed play never became a
  // stat_event on either side.
  const FIXTURE_APITO: { event: string; data: Record<string, unknown> }[] = [
    { event: 'MatchCreated', data: { MatchGuid: GUID } },
    { event: 'UpdateState', data: state(0, 0, 0, 0, 300) }, // baseline
    { event: 'RoundStarted', data: {} },
    hit('Vantage', 0, -100, -3500, 100), // own area → CLEAR with high confidence
    { event: 'UpdateState', data: state(20, 0, 0, 0, 299) }, // +20 silent, pending
    { event: 'UpdateState', data: state(20, 0, 0, 0, 298) }, // the window hasn't even started closing
    { event: 'MatchEnded', data: { MatchGuid: GUID } },
  ];

  it('the pending ClearBall becomes a stat_event at the final whistle — live and in rebuild, same order', () => {
    const { live, rebuilt } = run(FIXTURE_APITO);
    expect(live).toEqual(rebuilt); // parity: both sides drain at the SAME point in the sequence

    const clear = live.find((r) => r.type === 'ClearBall');
    expect(clear).toBeDefined(); // without the drain: undefined on both sides
    expect(clear!.player).toBe('Vantage');
    expect(clear!.gameTime).toBe(299); // the clock from WHEN the credit was observed, not from the whistle
    expect(clear!.metadata).toEqual({
      source: 'derived', detector: 'score-delta-v1', confidence: 'alta', side: -3500,
      rate: expect.any(Number), t0: 0, t1: 0, ot: false,
    });
    // and the drain doesn't invent anything beyond what was pending
    expect(live.filter((r) => r.type === 'ClearBall' || r.type === 'CenterBall')).toHaveLength(1);
  });
});

describe('network blip mid-match: the Score catch-up does not become CLEAR', () => {
  // The game emits `MatchDestroyed` + `MatchCreated` with the SAME guid mid-game (network
  // blip: msgs 11430/11438 from session-1783268078626, match 40). In the gap — which
  // belongs to no one in particular — the player DROPS OUT of Players[], and comes
  // back with the Score reset to zero, catching up on the backlog all at once. This is the
  // exact case from score-delta.ts's header comment, from this same match: 64 → drops out
  // → 0 → +200. Without the resume preserving `everSeen`, the comeback looks like a
  // genuine hot-join and the +200 decomposes into 10 ghost CLEAR — on BOTH paths (live
  // measured 20 against the rebuild's 10 back when only the rebuild had the fix).
  const tick = (score: number | null, clock: number): { event: string; data: Record<string, unknown> } => ({
    event: 'UpdateState',
    data: {
      MatchGuid: GUID,
      Playlist: 'Ranked Doubles',
      Game: { Arena: 'EuroStadium_Night_P', TimeSeconds: clock, bOvertime: false, Ball: { Speed: 0, TeamNum: 0 }, Teams: [{ TeamNum: 0, Name: 'BLUE', Score: 0 }, { TeamNum: 1, Name: 'ORANGE', Score: 0 }] },
      Players: score === null ? [] : [{ PrimaryId: 'Steam|1|0', Name: 'Vantage', TeamNum: 0, Score: score }],
    },
  });

  const FIXTURE_BLIP: { event: string; data: Record<string, unknown> }[] = [
    { event: 'MatchCreated', data: { MatchGuid: GUID } },
    tick(64, 300), // baseline
    tick(64, 299),
    { event: 'MatchDestroyed', data: { MatchGuid: GUID } }, // the blip begins
    tick(null, 298), // in the gap, the player drops out of Players[]
    tick(null, 297),
    { event: 'MatchCreated', data: { MatchGuid: GUID } }, // the SAME match comes back
    tick(0, 296), // the game hands back a zeroed Score...
    tick(200, 295), // ...and catches up on the backlog all at once
    tick(200, 294),
    { event: 'MatchEnded', data: { MatchGuid: GUID } }, // the drain releases whatever's left
  ];

  it('neither path invents a CLEAR, and both stay identical', () => {
    const { live, rebuilt } = run(FIXTURE_BLIP);
    expect(live).toEqual(rebuilt); // parity: the resume is the SAME function on both sides
    // without the resume: 10 (200 / 20) on each side
    expect(live.filter((r) => r.type === 'ClearBall' || r.type === 'CenterBall')).toEqual([]);
  });
});

describe('reopening an `ended` match is a RE-RUN, not a resume (finding 4 from an earlier QA)', () => {
  // The resume preserves `everSeen` on purpose: that's what stops the ghost CLEAR when
  // the SAME match comes back from a blip. But an `ended` guid coming back isn't a
  // reconnect — it's the simulator's `--loop` (browser QA §4.4, media recapture pipeline)
  // running the fixture again. Inheriting `everSeen` there makes each player's 1st
  // positive reading fall into `justReset` and the new run's first credit vanish.
  const tick = (score: number, clock: number): { event: string; data: Record<string, unknown> } => ({
    event: 'UpdateState',
    data: {
      MatchGuid: GUID,
      Playlist: 'Ranked Doubles',
      Game: { Arena: 'EuroStadium_Night_P', TimeSeconds: clock, bOvertime: false, Ball: { Speed: 0, TeamNum: 0 }, Teams: [{ TeamNum: 0, Name: 'BLUE', Score: 0 }, { TeamNum: 1, Name: 'ORANGE', Score: 0 }] },
      Players: [{ PrimaryId: 'Steam|1|0', Name: 'Vantage', TeamNum: 0, Score: score }],
    },
  });

  /** One full run of the fixture: opens, gives a silent CLEAR of +20, blows the whistle. */
  const passada = (clockIni: number): { event: string; data: Record<string, unknown> }[] => [
    { event: 'MatchCreated', data: { MatchGuid: GUID } },
    tick(0, clockIni),
    tick(20, clockIni - 1),
    { event: 'MatchEnded', data: { MatchGuid: GUID } }, // the drain releases the credit
  ];

  it("the NEW run's first credit gets in (without inheriting the previous everSeen)", () => {
    const db = openDb(':memory:');
    const rec = new Recorder(db, () => '2026-08-30T02:00:00.000Z');
    rec.sessionStarted('session-1.raw.json');
    for (const m of [...passada(300), ...passada(280)]) rec.handle(m);

    const n = db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'ClearBall'").get() as { n: number };
    expect(n.n).toBe(2); // with unconditional resume=true: 1 (the 2nd pass gets swallowed)
  });
});


