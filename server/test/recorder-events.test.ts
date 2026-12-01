// server/test/recorder-events.test.ts
import { describe, expect, it, vi } from 'vitest';
import { makeRecorder } from './helpers.js';

describe('Recorder — stat_events', () => {
  it('GoalScored records the event with speed and emits feed', () => {
    const { db, rec } = makeRecorder();
    const feed: unknown[] = [];
    rec.on('feed', (f) => feed.push(f));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G' } });
    rec.handle({
      event: 'UpdateState',
      data: { Game: { TimeSeconds: 151 }, Players: [{ PrimaryId: 'epic:r3', Name: 'R3tro', TeamNum: 1 }] },
    });
    rec.handle({
      event: 'GoalScored',
      data: { Scorer: { PrimaryId: 'epic:r3', Name: 'R3tro' }, GoalSpeed: 142 },
    });
    const ev = db.prepare('SELECT type, game_time, metadata FROM stat_events').get() as {
      type: string;
      game_time: number;
      metadata: string;
    };
    expect(ev.type).toBe('Goal');
    expect(ev.game_time).toBe(151);
    expect(JSON.parse(ev.metadata).goalSpeed).toBe(142);
    expect(feed).toHaveLength(1);
  });

  it('a goal in a match with no guid (free training) does not record a stat_event or emit feed', () => {
    const { db, rec } = makeRecorder();
    const feed: unknown[] = [];
    rec.on('feed', (f) => feed.push(f));
    rec.handle({ event: 'MatchCreated', data: {} }); // no guid = freeplay/offline
    rec.handle({
      event: 'UpdateState',
      data: { Players: [{ PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0 }] },
    });
    rec.handle({ event: 'GoalScored', data: { Scorer: { Name: 'Diego' }, GoalSpeed: 142 } });
    expect(db.prepare('SELECT COUNT(*) AS n FROM stat_events').get()).toEqual({ n: 0 });
    expect(feed).toHaveLength(0);
  });

  it('a goal in a match with no guid still emits the goal event (the training screen uses it)', () => {
    const { rec } = makeRecorder();
    const goals: { goal: { speedKmh: number | null } }[] = [];
    rec.on('goal', (g) => goals.push(g));
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({
      event: 'UpdateState',
      data: { Players: [{ PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0 }] },
    });
    rec.handle({ event: 'GoalScored', data: { Scorer: { Name: 'Diego' }, GoalSpeed: 142 } });
    expect(goals).toHaveLength(1);
    expect(goals[0].goal.speedKmh).toBe(142);
  });

  it("StatfeedEvent records the event's type", () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G' } });
    rec.handle({
      event: 'StatfeedEvent',
      data: { EventName: 'EpicSave', Player: { PrimaryId: 'steam:me', Name: 'Diego' } },
    });
    const ev = db.prepare('SELECT type FROM stat_events').get() as { type: string };
    expect(ev.type).toBe('EpicSave');
  });

  it("CrossbarHit records a stat_event linked to the last touch's author", () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G' } });
    rec.handle({
      event: 'UpdateState',
      data: { Players: [{ PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0 }] },
    });
    rec.handle({
      event: 'CrossbarHit',
      data: {
        BallLocation: { X: 907.79, Y: -5024.37, Z: 536.49 },
        BallSpeed: 43.6,
        ImpactForce: 1491.06,
        BallLastTouch: { Player: { Name: 'Diego', Shortcut: 5, TeamNum: 0 }, Speed: 37.49 },
      },
    });
    const ev = db
      .prepare(
        `SELECT p.primary_id AS primaryId, se.metadata AS metadata FROM stat_events se
         JOIN players p ON p.id = se.player_id WHERE se.type = 'CrossbarHit'`,
      )
      .get() as { primaryId: string; metadata: string } | undefined;
    expect(ev?.primaryId).toBe('steam:me');
    // negative Y + team 0's touch = DEFENSIVE crossbar (team 0 defends Y-)
    const meta = JSON.parse(ev!.metadata);
    expect(meta).toMatchObject({ x: 907.79, y: -5024.37, z: 536.49, ballSpeed: 43.6, side: 'defensive' });
    expect(meta.ImpactForce).toBeUndefined(); // out of scope
  });

  it('CrossbarHit during a goal replay is ignored (same rule as other stat_events)', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G' } });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({
      event: 'CrossbarHit',
      data: { BallLastTouch: { Player: { Name: 'Diego', TeamNum: 0 } } },
    });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    expect(db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'CrossbarHit'").get()).toEqual({ n: 0 });
  });

  it("the feed carries the author's team (to color the timeline)", () => {
    const { rec } = makeRecorder();
    const feed: { team: number | null }[] = [];
    rec.on('feed', (f) => feed.push(f));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G' } });
    rec.handle({
      event: 'StatfeedEvent',
      data: { EventName: 'Demolish', MainTarget: { Name: 'Cinder', TeamNum: 1 } },
    });
    expect(feed.at(-1)!.team).toBe(1);
  });

  it('events during a goal replay are ignored', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G' } });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'Shot' } });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    expect(db.prepare('SELECT COUNT(*) AS n FROM stat_events').get()).toEqual({ n: 0 });
  });

  it('statfeed Goal is skipped (GoalScored is authoritative); AerialGoal passes', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G' } });
    rec.handle({ event: 'GoalScored', data: { Scorer: { Name: 'X' }, GoalSpeed: 100 } });
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'Goal', MainTarget: { Name: 'X' } } });
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'AerialGoal', MainTarget: { Name: 'X' } } });
    const rows = db.prepare('SELECT type FROM stat_events ORDER BY id').all();
    expect(rows).toEqual([{ type: 'Goal' }, { type: 'AerialGoal' }]);
  });

  // The recorder weights each hit by the wall clock (Date.now()). Two same-side hits in the same
  // millisecond give exactly 1; at some offsets (2 ms, for one) the decay weights differ and the
  // float result is 0.9999999999999999. The first test freezes the clock the recorder reads, so its
  // input is always the same and its exact `toBe(1)` stays exact.
  // The second test is the case that used to break the first one (2 ms between the hits, clock fixed)
  // and bounds the rounding error; it says nothing about the decay itself: with two hits at the same
  // Y the result is 1 for ANY decay factor, even with no decay or a recorder that ignores the clock.
  // Only the third test proves the decay, and that the recorder reads the clock at all.
  const BALL_HIT_AT = (y: number) => ({ event: 'BallHit', data: { Ball: { Location: { X: 0, Y: y, Z: 90 } } } });

  it("BallHit feeds live's territorial pressure", () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(1_700_000_000_000);
      const { rec } = makeRecorder();
      const lives: { pressure: number | null }[] = [];
      rec.on('live', (l) => lives.push(l));
      rec.handle({ event: 'MatchCreated', data: {} });
      rec.handle({ event: 'UpdateState', data: { Players: [] } });
      expect(lives[0].pressure).toBeNull();
      rec.handle({ event: 'BallHit', data: { Ball: { Location: { X: 0, Y: 4000, Z: 90 } } } });
      rec.handle({ event: 'BallHit', data: { Ball: { Location: { X: 0, Y: 4000, Z: 90 } } } });
      rec.handle({ event: 'UpdateState', data: { Players: [] } });
      expect(lives[1].pressure).toBe(1); // average 4000/4000 → blue pressuring
    } finally {
      vi.useRealTimers();
    }
  });

  it('territorial pressure stays within [-1, 1] and within 1e-12 of 1 when two same-side hits are 2 ms apart', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(1_700_000_000_000);
      const { rec } = makeRecorder();
      const lives: { pressure: number | null }[] = [];
      rec.on('live', (l) => lives.push(l));
      rec.handle({ event: 'MatchCreated', data: {} });
      rec.handle({ event: 'UpdateState', data: { Players: [] } });
      rec.handle(BALL_HIT_AT(4000));
      vi.setSystemTime(1_700_000_000_002);
      rec.handle(BALL_HIT_AT(4000));
      rec.handle({ event: 'UpdateState', data: { Players: [] } });
      const p = lives[1].pressure!;
      expect(p).toBeGreaterThanOrEqual(-1);
      expect(p).toBeLessThanOrEqual(1);
      expect(Math.abs(p - 1)).toBeLessThan(1e-12);
    } finally {
      vi.useRealTimers();
    }
  });

  it('territorial pressure decays by half-life: +4000 then -4000 one half-life (10 s) later is -1/3', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(1_700_000_000_000);
      const { rec } = makeRecorder();
      const lives: { pressure: number | null }[] = [];
      rec.on('live', (l) => lives.push(l));
      rec.handle({ event: 'MatchCreated', data: {} });
      rec.handle({ event: 'UpdateState', data: { Players: [] } });
      rec.handle(BALL_HIT_AT(4000));
      vi.setSystemTime(1_700_000_010_000);
      rec.handle(BALL_HIT_AT(-4000));
      rec.handle({ event: 'UpdateState', data: { Players: [] } });
      // sum = 4000 * 0.5 - 4000 = -2000; weight = 1 * 0.5 + 1 = 1.5; -2000 / 1.5 / 4000 = -1/3.
      // 0.5 is exact in floating point; the two divisions round, so the result is -1/3 only to within
      // a few ulps: 12 digits is ample and still far from what a broken half-life gives (no decay: 0;
      // total decay: -1; a 5 s half-life: -0.6; a 20 s one: about -0.17).
      expect(lives[1].pressure).toBeCloseTo(-1 / 3, 12);
    } finally {
      vi.useRealTimers();
    }
  });

  it('links a stat_event by name when the payload carries no PrimaryId (real format)', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G' } });
    rec.handle({
      event: 'UpdateState',
      data: { Players: [{ PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0 }] },
    });
    rec.handle({
      event: 'GoalScored',
      data: { Scorer: { Name: 'Diego', Shortcut: 1, TeamNum: 0 }, GoalSpeed: 90 },
    });
    const ev = db
      .prepare(
        `SELECT p.primary_id FROM stat_events se
         JOIN players p ON p.id = se.player_id WHERE se.type = 'Goal'`,
      )
      .get() as { primary_id: string };
    expect(ev.primary_id).toBe('steam:me');
  });

  it("a stat_event carries the pre-event score and overtime flag in its metadata", () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G' } });
    rec.handle({
      event: 'UpdateState',
      data: {
        Game: { TimeSeconds: 100, Teams: [{ Score: 2 }, { Score: 1 }] },
        Players: [{ PrimaryId: 'epic:r3', Name: 'R3tro', TeamNum: 1 }],
      },
    });
    rec.handle({
      event: 'StatfeedEvent',
      data: { EventName: 'Save', MainTarget: { Name: 'R3tro', TeamNum: 1 } },
    });
    const ev = db.prepare("SELECT metadata FROM stat_events WHERE type = 'Save'").get() as { metadata: string };
    const meta = JSON.parse(ev.metadata);
    expect(meta.t0).toBe(2);
    expect(meta.t1).toBe(1);
    expect(meta.ot).toBe(false);
  });

  it('Goal carries the last touch (name, team and resolved player_id)', () => {
    const { db, rec } = makeRecorder();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G' } });
    rec.handle({
      event: 'UpdateState',
      data: {
        Game: { TimeSeconds: 100, Teams: [{ Score: 0 }, { Score: 0 }] },
        Players: [
          { PrimaryId: 'epic:a', Name: 'A', TeamNum: 0 },
          { PrimaryId: 'epic:b', Name: 'B', TeamNum: 1 },
        ],
      },
    });
    rec.handle({
      event: 'GoalScored',
      data: {
        Scorer: { Name: 'A', TeamNum: 0 },
        GoalSpeed: 80,
        BallLastTouch: { Player: { Name: 'B', TeamNum: 1 }, Speed: 50 },
      },
    });
    const ev = db.prepare("SELECT metadata FROM stat_events WHERE type = 'Goal'").get() as { metadata: string };
    const meta = JSON.parse(ev.metadata);
    expect(meta.lastTouchTeam).toBe(1);
    expect(meta.lastTouchId).toBe(
      (db.prepare("SELECT id FROM players WHERE name = 'B'").get() as { id: number }).id,
    );
  });

  // PROMOTION: CenterBall LEFT the shadow — confirmed (the "CENTER BALL +10" popup
  // legible 19/19 times in the Owner's footage, zero aerial contamination), Block A
  // approved by the Owner. The two
  // tests below were recalibrated to a 1.1s attribution window (lag 11+1) — today the
  // verdict changes WHAT is expected, not the window: with shared/event-visibility.ts's
  // SHADOW_TYPES empty, CenterBall emits feed just like ClearBall. This isn't "a test
  // altered to pass" (house rule) — it's the approved promotion turning into a new
  // assertion, with the decision cited.
  describe('live CLEAR/CENTER detector — CenterBall promoted, empty shadow', () => {
    // The Score climbs silently (no StatfeedEvent/GoalScored matching the credit) until the
    // attribution window (1.1s = 11 ticks at the default rate; settle of lag+1=12,
    // confirmed: the exact settle finishes one tick sooner) closes after the jump — only
    // then does the residue decompose into ClearBall (unit of 20) or CenterBall (unit of
    // 10). A fixed clock (constant TimeSeconds) pins the rate at the 10Hz default — just
    // like a real raw, which always carries Game.TimeSeconds (a null clock is an edge
    // case out of scope here).
    const tick = (rec: ReturnType<typeof makeRecorder>['rec'], guid: string, name: string, score: number) =>
      rec.handle({
        event: 'UpdateState',
        data: {
          MatchGuid: guid,
          Game: { TimeSeconds: 300 },
          Players: [{ PrimaryId: name, Name: name, TeamNum: 0, Score: score }],
        },
      });

    it('CenterBall (delta 10) records the stat_event AND emits feed (promoted)', () => {
      const { db, rec } = makeRecorder();
      const feed: unknown[] = [];
      rec.on('feed', (f) => feed.push(f));
      rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-CENTER' } });
      tick(rec, 'G-CENTER', 'Ana', 0); // baseline
      tick(rec, 'G-CENTER', 'Ana', 10); // silent delta of 10 → 1 pending CenterBall
      for (let i = 0; i < 12; i++) tick(rec, 'G-CENTER', 'Ana', 10); // closes the attribution window (lag 11 + 1)

      const events = db.prepare("SELECT type FROM stat_events WHERE type = 'CenterBall'").all();
      expect(events).toHaveLength(1);
      expect(feed.some((f) => (f as { eventType?: string }).eventType === 'CenterBall')).toBe(true);
    });

    it('ClearBall (delta 20) records the stat_event AND emits feed', () => {
      const { db, rec } = makeRecorder();
      const feed: unknown[] = [];
      rec.on('feed', (f) => feed.push(f));
      rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-CLEAR' } });
      tick(rec, 'G-CLEAR', 'Bia', 0); // baseline
      tick(rec, 'G-CLEAR', 'Bia', 20); // silent delta of 20 → 1 pending ClearBall
      for (let i = 0; i < 12; i++) tick(rec, 'G-CLEAR', 'Bia', 20); // closes the attribution window (lag 11 + 1)

      const events = db.prepare("SELECT type FROM stat_events WHERE type = 'ClearBall'").all();
      expect(events).toHaveLength(1);
      expect(feed.some((f) => (f as { eventType?: string }).eventType === 'ClearBall')).toBe(true);
    });
  });
});
