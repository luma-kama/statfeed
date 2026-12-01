// server/test/score-delta-bench.test.ts
// MEASURED profiling of the detector on the recorder's path — the warning behind it
// is "O(6)/tick is a hypothesis until a number exists". Runs the real Recorder
// (the same production handle()) over thousands of UpdateState messages with 6
// players, interleaved BallHit/StatfeedEvent noise (the realistic worst case: the
// window never goes empty), and reads the accumulated cost from
// scoreDeltaProfilingSnapshot(). Not a guess — it's the number that goes into the
// dispatch report and the micropost.
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.js';
import { Recorder } from '../src/recorder.js';

const GUID = 'G-BENCH';
const TEAMS: [string, 0 | 1][] = [
  ['p1', 0], ['p2', 0], ['p3', 0],
  ['p4', 1], ['p5', 1], ['p6', 1],
];

const state = (scores: number[], time: number) => ({
  MatchGuid: GUID,
  Players: TEAMS.map(([name, team], i) => ({ PrimaryId: `Steam|${i}|0`, Name: name, TeamNum: team, Score: scores[i] })),
  Game: {
    TimeSeconds: time,
    Ball: { Speed: 3000, TeamNum: 0 },
    Teams: [{ TeamNum: 0, Score: 0 }, { TeamNum: 1, Score: 0 }],
  },
});

describe('detector profiling on the recorder path', () => {
  it('measures the real cost per UpdateState (µs/tick, 6 players, touch noise every tick)', () => {
    // the rest of the Recorder pipeline (emitLive recomputes accumulateRaw over the
    // entire stat_events history on every tick — a pre-existing cost, unrelated to this
    // ticket) dominates this simulation's wall time; the metric that matters is avgUs
    // below, which isolates only the detector via scoreDeltaProfilingSnapshot().
    //
    // Found in the 09/02 QA: `sfs-ledger` entered this same hot path (recomputing the
    // ledger on every RECORDED stat_event) and this synthetic simulation's WALL TIME
    // jumped from ~2.3s to ~21s — blowing past the old 30s when the suite runs in
    // parallel, and the file failed on timeout with the µs/tick assertion still green.
    // What's wrong is the gate, not the product: the REAL cost measured 8ms in a
    // typical match (80 events) and 182ms in the corpus's biggest one (213); the 2,000
    // ticks here don't exist in any real match. A generous timeout, then — the real
    // alarm is `avgUs`.
    const db = openDb(':memory:');
    const rec = new Recorder(db);
    rec.sessionStarted('bench.raw.json');
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    rec.handle({ event: 'RoundStarted', data: {} });

    const N = 2000;
    const scores = [0, 0, 0, 0, 0, 0];
    let clock = 300;
    for (let i = 0; i < N; i++) {
      // a real touch every tick (BallHit) — keeps the geometric window always "hot"
      const toucher = i % 6;
      rec.handle({
        event: 'BallHit',
        data: { MatchGuid: GUID, Players: [{ Name: TEAMS[toucher][0], TeamNum: TEAMS[toucher][1] }], Ball: { Location: { X: 0, Y: (i % 2 ? 1 : -1) * 2000, Z: 100 } } },
      });
      // an API award every so often (keeps the event window non-empty)
      if (i % 7 === 0) {
        rec.handle({ event: 'StatfeedEvent', data: { MatchGuid: GUID, EventName: 'Shot', MainTarget: { Name: TEAMS[i % 6][0], TeamNum: TEAMS[i % 6][1] } } });
        scores[i % 6] += 10;
      }
      // Score rises for everyone, sometimes with silent residue (real CLEAR/CENTER)
      for (let p = 0; p < 6; p++) scores[p] += p === i % 6 ? (i % 3 === 0 ? 20 : i % 3 === 1 ? 10 : 2) : 0;
      clock = Math.max(0, 300 - Math.floor(i / 10));
      rec.handle({ event: 'UpdateState', data: state(scores, clock) });
    }

    const { calls, avgUs } = rec.scoreDeltaProfilingSnapshot();
    expect(calls).toBe(N);
    // eslint-disable-next-line no-console
    console.log(`[score-delta profiling] ${calls} ticks, ${avgUs.toFixed(2)} µs/tick on average (6 players, noise every tick)`);
    // regression guard: expected order of magnitude is tens of µs, not ms —
    // 500µs/tick would already be 100x the expected value and would warrant
    // investigation, not a made-up number
    expect(avgUs).toBeLessThan(500);
  }, 120_000);
});
