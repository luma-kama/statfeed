// web/src/hud/frameShape.test.ts
// The shape rules and their ceilings, on frames the server really emitted (serverFrames.fixture.json).
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertFrameShape, assertFrameSize, MalformedFrameError, reportSkippedFrame, resetSkippedFrameLog } from './frameShape';

type Frame = Record<string, any>;
const FIX = (JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'serverFrames.fixture.json'), 'utf8')) as { frames: Record<string, Frame[]> }).frames;
const LIVE: Frame = FIX.live[1];
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const refused = (msg: unknown): string | null => {
  try {
    assertFrameShape(msg);
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(MalformedFrameError);
    return (e as Error).message;
  }
};

describe('frames the server emitted', () => {
  it('every captured frame of every type is accepted (a valid frame is never refused)', () => {
    const all = Object.values(FIX).flat();
    expect(all.length).toBeGreaterThanOrEqual(30);
    expect(new Set(all.map((f) => f.type)).size).toBeGreaterThanOrEqual(9);
    for (const f of all) expect(refused(f), JSON.stringify(f).slice(0, 80)).toBeNull();
  });

  it('a message type nobody here knows is let through (the reducer ignores it, as it always did)', () => {
    expect(refused({ type: 'something-new', players: 5 })).toBeNull();
    expect(refused({})).toBeNull();
  });

  it('what is not an object is refused', () => {
    for (const v of [null, undefined, 5, 'x', [], [{ type: 'live' }]]) expect(refused(v)).toBe('frame has a malformed field: frame');
  });
});

describe('numbers', () => {
  it('NaN and the infinities are refused wherever a number is read (JSON cannot carry NaN; 1e999 parses to Infinity)', () => {
    for (const bad of [NaN, Infinity, -Infinity, JSON.parse('1e999')]) {
      for (const key of ['clock', 'myRating', 'pressure', 'ballSpeed']) expect(refused({ ...clone(LIVE), [key]: bad }), key).not.toBeNull();
      expect(refused({ ...clone(LIVE), score: [bad, 0] })).not.toBeNull();
    }
  });
});

describe('ceilings: the largest value a real frame can have is accepted, one step past the ceiling is refused', () => {
  const live = (patch: Frame): Frame => ({ ...clone(LIVE), ...patch });
  const player = (patch: Frame): Frame => ({ ...clone(LIVE.players[0]), ...patch });
  const copies = (n: number, item: unknown) => Array.from({ length: n }, () => clone(item));
  const goal = LIVE.lastGoal as Frame;

  const lg = FIX['sfs-ledger'][1];
  const CASES: [string, (over: boolean) => Frame][] = [
    ['clock 100000 s', (o) => live({ clock: o ? 100_001 : 100_000 })],
    ['myRating 1000', (o) => live({ myRating: o ? 1001 : 1000 })],
    ['player rating -1000', (o) => live({ players: [player({ rating: o ? -1001 : -1000 })] })],
    ['64 players', (o) => live({ players: copies(o ? 65 : 64, LIVE.players[0]) })],
    ['64 teams', (o) => live({ teams: copies(o ? 65 : 64, LIVE.teams[0]) })],
    ['5000 match goals', (o) => live({ matchGoals: copies(o ? 5001 : 5000, goal) })],
    ['1000 deflections', (o) => live({ lastGoal: { ...clone(goal), via: copies(o ? 1001 : 1000, goal.via[0]) } })],
    ['session form 1000', (o) => live({ session: { ...clone(LIVE.session), form: copies(o ? 1001 : 1000, 'V') } })],
    ['5000 event kinds', (o) => live({ players: [player({ eventCounts: Object.fromEntries(Array.from({ length: o ? 5001 : 5000 }, (_, i) => [`e${i}`, 1])) })] })],
    ['goal history 5000', (o) => ({ ...clone(FIX.goal[1]), history: copies(o ? 5001 : 5000, goal) })],
    ['match-ended 128 scores', (o) => ({ ...clone(FIX['match-ended'][0]), scores: copies(o ? 129 : 128, FIX['match-ended'][0].scores[0]) })],
    ['match-ended 1000 broken records', (o) => ({ ...clone(FIX['match-ended'][0]), brokenRecords: copies(o ? 1001 : 1000, { id: 'a', label: 'b', previous: 1, value: 2, tied: false }) })],
    ['reencontro 5000 encounters', (o) => ({ ...clone(FIX.reencontro[0]), history: copies(o ? 5001 : 5000, FIX.reencontro[0].history[0]) })],
    ['ledger 50000 lines', (o) => ({ ...clone(lg), players: [{ ...clone(lg.players[0]), linhas: copies(o ? 50_001 : 50_000, lg.players[0].linhas[0]) }] })],
    ['ledger 64 players', (o) => ({ ...clone(lg), players: copies(o ? 65 : 64, lg.players[0]) })],
  ];

  it.each(CASES)('%s', (_name, make) => {
    expect(refused(make(false))).toBeNull();
    expect(refused(make(true))).not.toBeNull();
  });

  it('the length of a list is checked before its items are visited (a 100k-item list costs one comparison)', () => {
    let touched = 0;
    const items = new Proxy(copies(100_000, LIVE.players[0]), {
      get(target, key, recv) {
        if (typeof key === 'string' && /^\d+$/.test(key)) touched++;
        return Reflect.get(target, key, recv);
      },
    });
    expect(refused({ ...clone(LIVE), players: items })).not.toBeNull();
    expect(touched).toBe(0);
  });

  it('an object with a million keys is not walked to the end', () => {
    let keys = 0;
    const counts = new Proxy({} as Record<string, number>, {
      ownKeys: () => Array.from({ length: 1_000_000 }, (_, i) => `k${i}`),
      getOwnPropertyDescriptor: () => {
        keys++;
        return { enumerable: true, configurable: true, value: 1 };
      },
    });
    expect(refused({ ...clone(LIVE), players: [{ ...clone(LIVE.players[0]), eventCounts: counts }] })).not.toBeNull();
    expect(keys).toBeLessThan(20_000); // the ceiling is 5000 keys; the other 995 000 are never visited
  });

  it('the size of the text is checked before JSON.parse: 4 million characters pass, one more does not', () => {
    expect(() => assertFrameSize('a'.repeat(4_000_000))).not.toThrow();
    expect(() => assertFrameSize('a'.repeat(4_000_001))).toThrow(MalformedFrameError);
  });
});

describe('what the error says', () => {
  afterEach(() => {
    resetSkippedFrameLog();
    vi.restoreAllMocks();
  });

  it('names the field and never a value: a real nick in the bad field does not reach the message', () => {
    const msg = refused({ ...clone(LIVE), players: [{ ...clone(LIVE.players[0]), name: 'RealNick', rating: 'RealNick' }] });
    expect(msg).toBe('frame has a malformed field: live.players[].rating');
    expect(refused({ ...clone(LIVE), players: [{ ...clone(LIVE.players[0]), name: { RealNick: 1 } }] })).toBe('frame has a malformed field: live.players[].name');
  });

  it('an error of the engine whose message has a quote (a property name, which may be a nick) prints only its class and a fixed text', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    // the nick itself carries quote characters: nothing of it may be left
    for (const nick of ["Real'Nick", 'Real"Nick', 'Real`Nick', "a'b'RealNick", "'RealNick"]) {
      reportSkippedFrame(new TypeError(`Cannot read properties of undefined (reading '${nick}')`));
      reportSkippedFrame(new TypeError(`Cannot read properties of undefined (reading "${nick}")`));
    }
    reportSkippedFrame('RealNick thrown as a string');
    const logged = error.mock.calls.map((c) => String(c[0]));
    expect(logged.join('\n')).not.toMatch(/Nick/);
    expect(logged).toEqual(['[HUD] frame skipped: TypeError: the frame could not be handled', '[HUD] frame skipped: a thrown value that is not an Error']);
  });

  it('an error with no quote in its message is printed as it is (the text is our own code)', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    reportSkippedFrame(new TypeError('players is not iterable'));
    expect(error.mock.calls.map((c) => String(c[0]))).toEqual(['[HUD] frame skipped: TypeError: players is not iterable']);
  });
});

describe('what the SERVER emits is accepted (the schema follows the code that builds each field)', () => {
  const feed = (patch: Frame): Frame => ({ ...clone(FIX.feed[0]), ...patch });
  it.each([
    ['a crossbar hit: side is a text', { eventType: 'CrossbarHit', side: 'offensive', x: 1, y: 2, z: 3, ballSpeed: 55 }],
    ['a derived clear/center: side is a NUMBER (score-delta.ts)', { eventType: 'ClearBall', source: 'derived', detector: 'score-delta-v1', confidence: 'alta', side: -1200.5, rate: 120 }],
    ['a derived clear/center with no touch before: side null', { eventType: 'CenterBall', source: 'derived', detector: 'score-delta-v1', confidence: 'baixa', side: null, rate: 120 }],
    ['a goal: lastTouch fields and the goal moment', { eventType: 'Goal', goalSpeed: 88, lastTouchTeam: 1, lastTouchId: null, leverage: 1.4, diffAntes: -1, esteveAtras: true, overtime: true }],
    ['a feed event with no author', { eventType: 'KickoffWon', playerName: null, team: null, gameTime: null }],
  ])('feed: %s', (_n, patch) => {
    expect(refused(feed(patch as Frame))).toBeNull();
  });

  it('a player with an empty name: boostSpent and eventCounts are empty texts', () => {
    const live = clone(LIVE);
    live.players[0] = { ...live.players[0], name: '', boostSpent: '', eventCounts: '' };
    expect(refused(live)).toBeNull();
    expect(refused({ ...live, players: [{ ...live.players[0], boostSpent: 'x' }] })).not.toBeNull();
    expect(refused({ ...live, players: [{ ...live.players[0], eventCounts: 'x' }] })).not.toBeNull();
  });

  it('a ledger line has `peso` as a number or null, never absent', () => {
    const base = clone(FIX['sfs-ledger'][1]);
    const line = base.players[0].linhas[0];
    for (const peso of [null, 0, 1.4]) expect(refused({ ...base, players: [{ ...base.players[0], linhas: [{ ...line, peso }] }] }), String(peso)).toBeNull();
    const { peso: _peso, ...without } = line;
    expect(refused({ ...base, players: [{ ...base.players[0], linhas: [without] }] })).not.toBeNull();
  });

  it('values that are only shown are not a reason to refuse a frame: an enormous count, a long nick, a negative score', () => {
    const live = clone(LIVE);
    live.players[0] = { ...live.players[0], goals: 1e12, name: 'a'.repeat(5000), score: -5 };
    expect(refused(live)).toBeNull();
  });
});
