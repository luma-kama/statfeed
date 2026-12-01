// server/test/statfeed-score-live-parity.test.ts
// Regression for the bug confirmed in an internal 07/28 review of per-event LiveK, §5.1:
// the live accumulator (recorder.ts) reimplemented the per-event impact instead of
// reusing accumulateRaw/scoreMatchEvents (statfeed-score.ts) — Assist was worth ZERO
// live and the own-goal heuristic never ran. 52.1% of player-matches ended with the live
// bar diverging from the podium (19.5% in a different color tier). This test proves that
// the live path (via matchRawImpact) and the final path (via scoreMatchEvents) agree on
// WHO the event affects and in WHICH DIRECTION — which used to be true only at the
// podium. Damping (liveK) still makes the MAGNITUDE diverge by design (caveat §5.2 of the
// report, out of scope for this fix); that's why we compare ordering and sign, not
// numeric equality between the live score and the final score.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeRecorder } from './helpers.js';

const PLAYERS = [
  { PrimaryId: 'steam:scorer', Name: 'Scorer', TeamNum: 0 },
  { PrimaryId: 'steam:assist', Name: 'Assist', TeamNum: 0 },
  { PrimaryId: 'steam:bench', Name: 'Bench', TeamNum: 0 }, // baseline: no events
  { PrimaryId: 'steam:og', Name: 'OwnGoaler', TeamNum: 1 },
];

describe('Statfeed Score parity live × podium (Assist and own goal)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('Assist raises the live score (before: 0 impact, same as someone who did nothing)', () => {
    const start = Date.parse('2026-07-30T12:00:00.000Z');
    vi.setSystemTime(start);
    const { rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-PARITY-A' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-PARITY-A', Players: PLAYERS } });

    vi.setSystemTime(start + 3 * 60_000); // wall clock advances: minutes > 0, liveNota stops being pinned to the anchor

    rec.handle({
      event: 'GoalScored',
      data: {
        MatchGuid: 'G-PARITY-A',
        GoalSpeed: 90,
        Scorer: { Name: 'Scorer', TeamNum: 0 },
        BallLastTouch: { Player: { Name: 'Scorer', TeamNum: 0 } },
      },
    });
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'Assist', Player: { Name: 'Assist', TeamNum: 0 } } });

    const lives: { players: { name?: string; rating: number | null }[] }[] = [];
    rec.on('live', (l) => lives.push(l));
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-PARITY-A', Players: PLAYERS } });

    const byName = new Map(lives.at(-1)!.players.map((p) => [p.name, p.rating]));
    // regression: with the bug, byName.get('Assist') === byName.get('Bench') (both at the anchor)
    expect(byName.get('Assist')!).toBeGreaterThan(byName.get('Bench')!);
  });

  it('own goal punishes the last touch live (before: heuristic never ran)', () => {
    const start = Date.parse('2026-07-30T12:00:00.000Z');
    vi.setSystemTime(start);
    const { rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-PARITY-B' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-PARITY-B', Players: PLAYERS } });

    vi.setSystemTime(start + 3 * 60_000);

    // goal credited to team 0, but the LAST TOUCH was OwnGoaler's (team 1) — with no Shot
    // by team 0 nearby, it's the own-goal heuristic (spec §7.3) punishing the toucher.
    rec.handle({
      event: 'GoalScored',
      data: {
        MatchGuid: 'G-PARITY-B',
        GoalSpeed: 60,
        Scorer: { Name: 'Scorer', TeamNum: 0 },
        BallLastTouch: { Player: { Name: 'OwnGoaler', TeamNum: 1 } },
      },
    });

    const lives: { players: { name?: string; rating: number | null }[] }[] = [];
    rec.on('live', (l) => lives.push(l));
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-PARITY-B', Players: PLAYERS } });

    const byName = new Map(lives.at(-1)!.players.map((p) => [p.name, p.rating]));
    // regression: with the bug, byName.get('OwnGoaler') === byName.get('Bench') (heuristic didn't run)
    expect(byName.get('OwnGoaler')!).toBeLessThan(byName.get('Bench')!);
  });

  it('the same ordering (Assist > Bench > OwnGoaler) holds live and at the podium', () => {
    const start = Date.parse('2026-07-30T12:00:00.000Z');
    vi.setSystemTime(start);
    const { rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-PARITY-C' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-PARITY-C', Players: PLAYERS } });

    vi.setSystemTime(start + 3 * 60_000);

    rec.handle({
      event: 'GoalScored',
      data: {
        MatchGuid: 'G-PARITY-C',
        GoalSpeed: 90,
        Scorer: { Name: 'Scorer', TeamNum: 0 },
        BallLastTouch: { Player: { Name: 'OwnGoaler', TeamNum: 1 } }, // own goal on this goal too
      },
    });
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'Assist', Player: { Name: 'Assist', TeamNum: 0 } } });

    const lives: { players: { name?: string; rating: number | null }[] }[] = [];
    rec.on('live', (l) => lives.push(l));
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-PARITY-C', Players: PLAYERS } });
    const liveByName = new Map(lives.at(-1)!.players.map((p) => [p.name, p.rating!]));
    expect(liveByName.get('Assist')!).toBeGreaterThan(liveByName.get('Bench')!);
    expect(liveByName.get('Bench')!).toBeGreaterThan(liveByName.get('OwnGoaler')!);

    vi.setSystemTime(start + 6 * 60_000);
    const ended: { scores?: { name: string; rating: number | null }[] }[] = [];
    rec.on('match-ended', (e) => ended.push(e));
    rec.handle({ event: 'MatchEnded', data: {} });
    const podiumByName = new Map(ended.at(-1)!.scores!.map((s) => [s.name, s.rating!]));

    // same direction as live: the parity the bug broke was exactly this — before the
    // fix, Assist and OwnGoaler stayed STUCK to Bench live even when the podium
    // already separated them clearly.
    expect(podiumByName.get('Assist')!).toBeGreaterThan(podiumByName.get('Bench')!);
    expect(podiumByName.get('Bench')!).toBeGreaterThan(podiumByName.get('OwnGoaler')!);
  });
});
