// server/test/postgame-tempo.test.ts
// The Owner's seed idea — the final result's TIME payload. Three of the four numbers
// were already in the database and just needed to be sent; the STOPPED time is the
// only new measurement.
//
// The field names come from the mockup (`web/src/hud/matchTime.ts`, branch
// `feat/hud-postgame-tempo-design`), not invented on this side: wallSeconds, pausedSeconds,
// otSeconds, possession.
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { Recorder } from '../src/recorder.js';

const GUID = 'G-TEMPO';

interface Tempo {
  wallSeconds: number;
  pausedSeconds: number;
  otSeconds: number | null;
  possession: [number, number] | null;
}

/** A Recorder with a clock that ADVANCES — without this every duration measures zero. */
function comRelogio(): {
  db: Db;
  rec: Recorder;
  avancar: (segundos: number) => void;
  fim: () => Tempo;
} {
  let agora = Date.parse('2026-08-30T20:00:00.000Z');
  const db = openDb(':memory:');
  const rec = new Recorder(db, () => new Date(agora).toISOString());
  const eventos: { tempo?: Tempo }[] = [];
  rec.on('match-ended', (m: { tempo?: Tempo }) => eventos.push(m));
  rec.sessionStarted('raw.json');
  return {
    db,
    rec,
    avancar: (s) => {
      agora += s * 1000;
    },
    fim: () => {
      const t = eventos.at(-1)?.tempo;
      if (t === undefined) throw new Error('match-ended has no tempo field');
      return t;
    },
  };
}

const tick = (rec: Recorder, clock: number, ballTeam?: number): void =>
  rec.handle({
    event: 'UpdateState',
    data: {
      MatchGuid: GUID,
      Game: { TimeSeconds: clock, Teams: [{ Score: 0 }, { Score: 0 }], ...(ballTeam === undefined ? {} : { Ball: { TeamNum: ballTeam } }) },
      Players: [],
    },
  });

describe("the final result's time payload", () => {
  it('WALL is ended_at − started_at, and NOT `duration_seconds` (which is the raw clock)', () => {
    const { db, rec, avancar, fim } = comRelogio();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    rec.handle({ event: 'RoundStarted', data: {} });
    tick(rec, 300);
    avancar(7 * 60 + 3); // seven minutes of wall-clock play
    tick(rec, 12); // ...and the game clock stopped at 12
    rec.handle({ event: 'MatchEnded', data: {} });

    expect(fim().wallSeconds).toBe(423);
    // the one-line trap: the column that LOOKS like duration is worth 12 here.
    // Swapping one for the other would put "0:12" on screen for a seven-minute match.
    const m = db.prepare('SELECT duration_seconds AS d FROM matches').get() as { d: number };
    expect(m.d).toBe(12);
  });

  it('STOPPED sums the replay and pause windows', () => {
    const { rec, avancar, fim } = comRelogio();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    rec.handle({ event: 'RoundStarted', data: {} });
    tick(rec, 300);

    avancar(60);
    rec.handle({ event: 'GoalReplayStart', data: {} });
    avancar(8); // goal replay
    rec.handle({ event: 'GoalReplayEnd', data: {} });

    avancar(30);
    rec.handle({ event: 'MatchPaused', data: {} });
    avancar(45); // someone paused it
    rec.handle({ event: 'MatchUnpaused', data: {} });

    avancar(20);
    tick(rec, 100);
    rec.handle({ event: 'MatchEnded', data: {} });

    expect(fim().pausedSeconds).toBe(53); // 8 + 45, and none of the running time
    expect(fim().wallSeconds).toBe(163); // the wall counts everything, including the stopped time
  });

  it('a match that ENDS inside the replay closes the window at the final whistle', () => {
    // this is the normal case, not the exception: in overtime the game ALWAYS ends inside
    // the golden goal's replay. Without closing it here, exactly the replay that decided
    // the match wouldn't count.
    const { rec, avancar, fim } = comRelogio();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    rec.handle({ event: 'RoundStarted', data: {} });
    tick(rec, 300);
    avancar(100);
    rec.handle({ event: 'GoalReplayStart', data: {} });
    avancar(6);
    rec.handle({ event: 'MatchEnded', data: {} }); // no GoalReplayEnd

    expect(fim().pausedSeconds).toBe(6);
  });

  it('a replay end with no start (the collector connected mid-match) does not become a negative duration', () => {
    const { rec, avancar, fim } = comRelogio();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    rec.handle({ event: 'GoalReplayEnd', data: {} }); // we never saw the Start
    avancar(50);
    rec.handle({ event: 'MatchEnded', data: {} });

    expect(fim().pausedSeconds).toBe(0);
  });

  it("OVERTIME is null when there wasn't one — the field disappears from the screen, doesn't become 0:00", () => {
    const { rec, fim } = comRelogio();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    tick(rec, 200);
    rec.handle({ event: 'MatchEnded', data: {} });

    expect(fim().otSeconds).toBeNull();
  });

  it("OVERTIME carries the OT clock's peak when there was one", () => {
    const { rec, fim } = comRelogio();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    // in OT the clock counts UP; the recorder keeps the highest value seen
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: GUID, Game: { TimeSeconds: 68, bOvertime: true, Teams: [{ Score: 1 }, { Score: 1 }] }, Players: [] },
    });
    rec.handle({ event: 'MatchEnded', data: {} });

    expect(fim().otSeconds).toBe(68);
  });

  it('POSSESSION is null when nobody ever had the ball — a measured 50/50 differs from unmeasured', () => {
    const { rec, fim } = comRelogio();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    rec.handle({ event: 'RoundStarted', data: {} });
    tick(rec, 300, 255); // the ball is loose the whole time: `possAdd` ignores 255
    tick(rec, 299, 255);
    rec.handle({ event: 'MatchEnded', data: {} });

    // `possOf` would return [0.5, 0.5] here — which is the HUD state's DEFAULT and would be
    // indistinguishable from a genuinely balanced match. Hence null.
    expect(fim().possession).toBeNull();
  });

  it('POSSESSION comes as a fraction of ticks WITH AN OWNER when it was measured', () => {
    const { rec, fim } = comRelogio();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    rec.handle({ event: 'RoundStarted', data: {} });
    tick(rec, 300, 0);
    tick(rec, 299, 0);
    tick(rec, 298, 0);
    tick(rec, 297, 1);
    tick(rec, 296, 255); // loose: doesn't enter the denominator
    rec.handle({ event: 'MatchEnded', data: {} });

    expect(fim().possession).toEqual([0.75, 0.25]);
  });

  it('the stopped time gets PERSISTED in the aggregate that already exists (zero new schema)', () => {
    const { db, rec, avancar } = comRelogio();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    rec.handle({ event: 'RoundStarted', data: {} });
    tick(rec, 300);
    rec.handle({ event: 'GoalReplayStart', data: {} });
    avancar(9);
    rec.handle({ event: 'GoalReplayEnd', data: {} });
    rec.handle({ event: 'MatchEnded', data: {} });

    const m = db.prepare('SELECT aggregates FROM matches').get() as { aggregates: string };
    const agg = JSON.parse(m.aggregates) as { pausedMs: number; possession: [number, number] };
    expect(agg.pausedMs).toBe(9000);
    expect(agg.possession).toBeDefined(); // what already lived there stays there
  });
});
