// server/test/hud-frame-contract.test.ts
// Contract between what the REAL recorder emits and what the HUD's frame check (web/src/hud/frameShape.ts) lets through.
// The HUD refuses a frame it cannot draw; if the check were stricter than the server, a perfectly valid frame would be
// refused in every real match and the HUD would stop, silently. The simulator fixtures cannot show it: by construction they
// never produce a derived CLEAR/CENTER with a touch before it (`side` is then a NUMBER), a crossbar hit, an overtime, a
// broken personal record or an abandoned match. This test plays all of those through the recorder and checks EVERY frame
// it emits, both as the HUD socket gets it (straight from the recorder) and as the public tape gets it (after the
// publish gate).
import { describe, expect, it } from 'vitest';
import { assertFrameShape, assertFrameSize } from '../../web/src/hud/frameShape.js';
import { novoGate, passarPeloPortao } from '../src/live-publish.js';
import { makeRecorder } from './helpers.js';

const RELAYED = ['live', 'feed', 'reencontro', 'match-ended', 'status', 'session-ended', 'phase', 'goal', 'tournament-advance', 'sfs-ledger'];
type Frame = Record<string, unknown>;

const ANA = { Name: 'Ana', PrimaryId: 'Steam|1|0', TeamNum: 0 };
const BIA = { Name: 'Bia', PrimaryId: 'Epic|2|0', TeamNum: 1 };

/** the same stretch the podium test uses: a match must last minutes to count as one (and to hold records) */
function stretchStartedAt(db: ReturnType<typeof makeRecorder>['db'], guid: string): void {
  const { startedAt } = db.prepare('SELECT started_at AS startedAt FROM matches WHERE match_guid = ?').get(guid) as { startedAt: string };
  db.prepare('UPDATE matches SET started_at = ? WHERE match_guid = ?').run(new Date(Date.parse(startedAt) - 6 * 60_000).toISOString(), guid);
}

function play() {
  const { db, rec } = makeRecorder();
  const frames: Frame[] = [];
  for (const event of RELAYED) rec.on(event, (payload: Frame | undefined) => frames.push(payload ?? { type: event })); // what server.ts relays

  const update = (guid: string, o: { clock?: number; ot?: boolean; teams?: [number, number]; players: Frame[] }) =>
    rec.handle({
      event: 'UpdateState',
      data: {
        MatchGuid: guid,
        Game: {
          TimeSeconds: o.clock ?? 300,
          bOvertime: o.ot ?? false,
          Arena: 'Stadium_P',
          Teams: [
            { Name: 'Blue', TeamNum: 0, Score: (o.teams ?? [0, 0])[0], ColorPrimary: '1873FF', ColorSecondary: '0B2E6B' },
            { Name: 'Orange', TeamNum: 1, Score: (o.teams ?? [0, 0])[1], ColorPrimary: 'E8730C', ColorSecondary: '6B3305' },
          ],
          Ball: { Speed: 40, TeamNum: 0 },
        },
        Players: o.players,
      },
    });
  const roster = (a: number, b: number, extra: Frame = {}): Frame[] => [
    { ...ANA, Score: a, Goals: 0, Assists: 0, Saves: 0, Shots: 0, Touches: 1, CarTouches: 1, Boost: 40, bBoosting: false, bDemolished: false, ...extra },
    { ...BIA, Score: b, Goals: 0, Assists: 0, Saves: 0, Shots: 0, Touches: 0, CarTouches: 0, Boost: 40, bBoosting: false, bDemolished: false },
  ];

  /** A whole match through the real recorder. `goalSpeed` is the owner's goal; the owner is confirmed after the first update. */
  const match = (guid: string, goalSpeed: number, opts: { finish: boolean }) => {
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: guid } });
    rec.handle({ event: 'MatchInitialized', data: { MatchGuid: guid } });
    update(guid, { players: roster(0, 0) });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'Steam|1|0'").run();
    rec.handle({ event: 'RoundStarted', data: { MatchGuid: guid } });
    // a touch BEFORE the credits: it gives the derived CLEAR/CENTER a numeric `side`
    rec.handle({ event: 'BallHit', data: { Ball: { Location: { X: 0, Y: -1100, Z: 90 } }, Players: [ANA] } });
    update(guid, { players: roster(0, 0) });
    update(guid, { players: roster(20, 0) }); // a silent +20: a CLEAR
    for (let i = 0; i < 12; i++) update(guid, { players: roster(20, 0) });
    rec.handle({ event: 'BallHit', data: { Ball: { Location: { X: 0, Y: 1500, Z: 90 } }, Players: [BIA] } });
    update(guid, { players: roster(20, 10) }); // a silent +10 for the other side: a CENTER with a touch
    for (let i = 0; i < 12; i++) update(guid, { players: roster(20, 10) });
    // a credit with no touch of its own player in the window: `side` null
    update(guid, { players: roster(30, 10) });
    for (let i = 0; i < 12; i++) update(guid, { players: roster(30, 10) });
    rec.handle({ event: 'CrossbarHit', data: { BallLocation: { X: 100, Y: 5000, Z: 200 }, BallSpeed: 80, BallLastTouch: { Player: ANA } } });
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'Save', Player: BIA } });
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'Demolish', Player: ANA, SecondaryTarget: BIA } });
    // the goal, with the replay and its echo
    rec.handle({
      event: 'GoalScored',
      data: { GoalSpeed: goalSpeed, Scorer: ANA, ImpactLocation: { X: 0, Y: 5200, Z: 300 }, BallLastTouch: { Player: ANA } },
    });
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'Goal', Player: ANA } });
    update(guid, { teams: [1, 0], players: roster(130, 10) });
    rec.handle({ event: 'GoalReplayStart', data: { MatchGuid: guid } });
    update(guid, { teams: [1, 0], players: roster(130, 10) });
    rec.handle({ event: 'GoalScored', data: { GoalSpeed: 0, Scorer: {}, ImpactLocation: { X: 0, Y: 5200, Z: 300 } } }); // the echo
    rec.handle({ event: 'GoalReplayEnd', data: { MatchGuid: guid } });
    rec.handle({ event: 'RoundStarted', data: { MatchGuid: guid } });
    // overtime
    update(guid, { clock: 0, ot: true, teams: [1, 0], players: roster(130, 10) });
    update(guid, { clock: 20, ot: true, teams: [1, 0], players: roster(130, 10) });
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'MVP', Player: ANA } });
    if (opts.finish) {
      stretchStartedAt(db, guid);
      rec.handle({ event: 'MatchEnded', data: { MatchGuid: guid } });
      rec.handle({ event: 'MatchDestroyed', data: { MatchGuid: guid } });
    }
  };

  // match 1 (a slow goal) closes; match 2 (a faster one) breaks the record; match 3 is abandoned with a nameless player on the field
  match('G-CONTRACT-1', 50, { finish: true });
  match('G-CONTRACT-2', 100, { finish: true });
  rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-CONTRACT-3' } });
  update('G-CONTRACT-3', { players: [...roster(0, 0), { Name: '', PrimaryId: 'Epic|3|0', TeamNum: 1, Score: 0 }] });
  rec.sessionEnded(); // abandons the open match and emits `session-ended` with no payload
  return { db, frames };
}

describe('every frame the real recorder emits passes the HUD frame check', () => {
  const { frames } = play();
  const feed = frames.filter((f) => f.type === 'feed') as Frame[];

  it('the match produced what the simulator fixtures never do (so the contract below is not vacuous)', () => {
    const kinds = new Set(feed.map((f) => String(f.eventType)));
    for (const k of ['ClearBall', 'CenterBall', 'CrossbarHit', 'Goal', 'KickoffWon', 'Save', 'Demolish']) expect(kinds, k).toContain(k);
    // the derived events carry `side` as a NUMBER when a touch came first, null when none did
    const derived = feed.filter((f) => f.eventType === 'ClearBall' || f.eventType === 'CenterBall');
    expect(derived.some((f) => typeof f.side === 'number'), 'a derived event with a numeric side').toBe(true);
    expect(feed.find((f) => f.eventType === 'CrossbarHit')?.side).toMatch(/offensive|defensive/);
    expect(frames.some((f) => f.type === 'live' && f.overtime === true), 'an overtime tick').toBe(true);
    const ended = frames.filter((f) => f.type === 'match-ended') as Frame[];
    expect(ended).toHaveLength(2);
    expect((ended[1].brokenRecords as unknown[] | undefined)?.length, 'a broken personal record').toBeGreaterThan(0);
    expect(frames.some((f) => f.type === 'live' && (f.players as Frame[]).some((p) => p.name === '' && p.boostSpent === '' && p.eventCounts === '')), 'a nameless player').toBe(true);
    expect(frames.some((f) => f.type === 'session-ended')).toBe(true);
    const types = new Set(frames.map((f) => String(f.type)));
    for (const t of ['live', 'feed', 'goal', 'phase', 'match-ended', 'sfs-ledger', 'status', 'session-ended']) expect(types, t).toContain(t);
  });

  it('straight from the recorder (what the HUD socket receives)', () => {
    const refused: string[] = [];
    for (const f of frames) {
      try {
        assertFrameSize(JSON.stringify(f));
        assertFrameShape(f);
      } catch (e) {
        refused.push(`${String(f.type)}: ${(e as Error).message}`);
      }
    }
    expect(refused).toEqual([]);
  });

  const nameless = (f: Frame): boolean => f.type === 'live' && (f.players as Frame[]).some((p) => p.name === '');
  const gated = (list: Frame[]): { published: Frame[] } => {
    let gate = novoGate();
    const published: Frame[] = [];
    for (const f of list) {
      const passed = passarPeloPortao(JSON.parse(JSON.stringify(f)) as Frame, gate, [{ primaryId: 'Steam|1|0', name: 'Ana' }], 'count');
      gate = passed.gate;
      if (passed.publish) published.push(passed.msg);
    }
    return { published };
  };

  it('after the publish gate (what the public tape receives)', () => {
    const { published } = gated(frames.filter((f) => !nameless(f)));
    expect(published.length).toBeGreaterThan(50);
    const refused: string[] = [];
    for (const f of published) {
      try {
        assertFrameShape(f);
      } catch (e) {
        refused.push(`${String(f.type)}: ${(e as Error).message}`);
      }
    }
    expect(refused).toEqual([]);
  });

  // A server defect, recorded here so nobody takes it for the HUD's: the recorder writes `eventCounts: ""` for a player with
  // an empty name (`(name && …) ?? 0`), the socket HUD draws that fine, but the publish gate DROPS the field (it keeps only
  // an object of numbers), and a card with no `eventCounts` makes the screen throw. The check refuses such a frame (the
  // tape skips it) rather than let the screen blank. Nobody has evidence that the game sends an empty name.
  it('known gap (server): the gate drops `eventCounts` of a nameless player, and the HUD skips that frame instead of drawing it', () => {
    const { published } = gated(frames.filter(nameless));
    expect(published.length).toBeGreaterThan(0);
    for (const f of published) expect(() => assertFrameShape(f)).toThrow(/players\[\]\.eventCounts/);
  });
});
