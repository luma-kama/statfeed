// web/src/hud/maskNames.test.ts
// Name masking (third-party nicks never appear in public media):
// pure, no DOM/network — just the data. `useHudSocket.dom.test.tsx` proves the runtime
// guardrail (a genuinely mounted HUD doesn't leak the original name with the flag on).
import { describe, expect, it } from 'vitest';
import { EMPTY_ROSTER, maskNames, parseNamesQuery, type MaskRoster } from './maskNames';
import { SYNTHETIC_NAMES } from './vitrine/fixtures';
import type { ServerMsg } from './state';

const OWNER = { primaryId: 'steam:owner-real', name: 'VANTAGE' };

describe('parseNamesQuery', () => {
  it('no ?names= → false (production untouched)', () => {
    expect(parseNamesQuery('')).toBe(false);
    expect(parseNamesQuery('?skin=broadcast')).toBe(false);
  });

  it('?names=synthetic → true', () => {
    expect(parseNamesQuery('?names=synthetic')).toBe(true);
  });

  it('any other value → false (only the exact value turns the flag on)', () => {
    expect(parseNamesQuery('?names=1')).toBe(false);
    expect(parseNamesQuery('?names=')).toBe(false);
    expect(parseNamesQuery('?names=blur')).toBe(false);
  });

  it('coexists with other query params', () => {
    expect(parseNamesQuery('?skin=broadcast&names=synthetic')).toBe(true);
  });
});

describe('maskNames — live (roster + attacker)', () => {
  it('swaps the name of every player who isn\'t the Owner; the Owner stays untouched', () => {
    const msg: ServerMsg = {
      type: 'live',
      phase: 'live',
      score: [0, 0],
      clock: 120,
      overtime: false,
      players: [
        { primaryId: OWNER.primaryId, name: OWNER.name, team: 0, rating: 6, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {} },
        { primaryId: 'epic:random-1', name: 'PLAYER_A1', team: 1, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {} },
      ],
    };
    const { msg: masked } = maskNames(msg, EMPTY_ROSTER, OWNER);
    const live = masked as typeof msg;
    expect(live.players[0].name).toBe(OWNER.name);
    expect(live.players[1].name).not.toBe('PLAYER_A1');
    expect(SYNTHETIC_NAMES).toContain(live.players[1].name);
  });

  it('same primaryId → always the same synthetic name, across successive messages', () => {
    const player = (name: string) => ({
      primaryId: 'epic:random-1', name, team: 1, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
    });
    const msg1: ServerMsg = { type: 'live', phase: 'live', score: [0, 0], clock: 120, overtime: false, players: [player('Xeno_77')] };
    const msg2: ServerMsg = { type: 'live', phase: 'live', score: [1, 0], clock: 90, overtime: false, players: [player('Xeno_77')] };

    const r1 = maskNames(msg1, EMPTY_ROSTER, OWNER);
    const r2 = maskNames(msg2, r1.roster, OWNER);

    const name1 = (r1.msg as typeof msg1).players[0].name;
    const name2 = (r2.msg as typeof msg2).players[0].name;
    expect(name1).toBe(name2);
  });

  it('attacker (the name of whoever demoed them) is masked with the SAME synthetic name as the matching player', () => {
    const msg: ServerMsg = {
      type: 'live',
      phase: 'live',
      score: [0, 0],
      clock: 120,
      overtime: false,
      players: [
        { primaryId: OWNER.primaryId, name: OWNER.name, team: 0, rating: 6, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: true, attacker: 'PLAYER_A1', boostSpent: 0, eventCounts: {} },
        { primaryId: 'epic:random-1', name: 'PLAYER_A1', team: 1, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {} },
      ],
    };
    const { msg: masked } = maskNames(msg, EMPTY_ROSTER, OWNER);
    const live = masked as typeof msg;
    expect(live.players[0].attacker).toBe(live.players[1].name);
    expect(live.players[0].attacker).not.toBe('PLAYER_A1');
  });

  it('attacker is the Owner → keeps the real name', () => {
    const msg: ServerMsg = {
      type: 'live',
      phase: 'live',
      score: [0, 0],
      clock: 120,
      overtime: false,
      players: [
        { primaryId: 'epic:random-1', name: 'PLAYER_A1', team: 1, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: true, attacker: OWNER.name, boostSpent: 0, eventCounts: {} },
      ],
    };
    // the Owner was on the field: a `live` carrying their id came before
    const seen: ServerMsg = {
      type: 'live', phase: 'live', score: [0, 0], clock: 121, overtime: false,
      players: [{ primaryId: OWNER.primaryId, name: OWNER.name, team: 0, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {} }],
    };
    const { roster } = maskNames(seen, EMPTY_ROSTER, OWNER);
    const { msg: masked } = maskNames(msg, roster, OWNER);
    expect((masked as typeof msg).players[0].attacker).toBe(OWNER.name);
  });

  it('attacker carrying the Owner\'s name is MASKED when the Owner was never seen by id (a name alone is not the Owner)', () => {
    const msg: ServerMsg = {
      type: 'live', phase: 'live', score: [0, 0], clock: 120, overtime: false,
      players: [{ primaryId: 'epic:random-1', name: 'PLAYER_A1', team: 1, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, boostSpent: 0, eventCounts: {}, attacker: OWNER.name }],
    };
    const { msg: masked } = maskNames(msg, EMPTY_ROSTER, OWNER);
    expect((masked as typeof msg).players[0].attacker).not.toBe(OWNER.name);
  });
});

describe('maskNames — feed/goal (playerName with no primaryId) consistent with the roster already seen', () => {
  it('feed.playerName of a player already seen in `live` matches the card\'s same synthetic name', () => {
    const liveMsg: ServerMsg = {
      type: 'live', phase: 'live', score: [0, 0], clock: 120, overtime: false,
      players: [{ primaryId: 'epic:random-1', name: 'Xeno_77', team: 1, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {} }],
    };
    const feedMsg: ServerMsg = { type: 'feed', eventType: 'Goal', playerName: 'Xeno_77', team: 1, gameTime: 100, wallClock: 1000 };

    const r1 = maskNames(liveMsg, EMPTY_ROSTER, OWNER);
    const r2 = maskNames(feedMsg, r1.roster, OWNER);

    const cardName = (r1.msg as typeof liveMsg).players[0].name;
    const feedName = (r2.msg as typeof feedMsg).playerName;
    expect(feedName).toBe(cardName);
    expect(feedName).not.toBe('Xeno_77');
  });

  it('feed.playerName arrives BEFORE the card (same consistency, reversed order)', () => {
    const feedMsg: ServerMsg = { type: 'feed', eventType: 'Goal', playerName: 'Xeno_77', team: 1, gameTime: 100, wallClock: 1000 };
    const liveMsg: ServerMsg = {
      type: 'live', phase: 'live', score: [0, 0], clock: 120, overtime: false,
      players: [{ primaryId: 'epic:random-1', name: 'Xeno_77', team: 1, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {} }],
    };

    const r1 = maskNames(feedMsg, EMPTY_ROSTER, OWNER);
    const r2 = maskNames(liveMsg, r1.roster, OWNER);

    const feedName = (r1.msg as typeof feedMsg).playerName;
    const cardName = (r2.msg as typeof liveMsg).players[0].name;
    expect(cardName).toBe(feedName);
  });

  it('owner.playerName in the feed stays untouched', () => {
    const feedMsg: ServerMsg = { type: 'feed', eventType: 'Goal', playerName: OWNER.name, team: 0, gameTime: 100, wallClock: 1000 };
    // the Owner was on the field: a `live` carrying their id came before
    const seen: ServerMsg = {
      type: 'live', phase: 'live', score: [0, 0], clock: 121, overtime: false,
      players: [{ primaryId: OWNER.primaryId, name: OWNER.name, team: 0, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, boostSpent: 0, eventCounts: {}, attacker: null }],
    };
    const { roster } = maskNames(seen, EMPTY_ROSTER, OWNER);
    const { msg } = maskNames(feedMsg, roster, OWNER);
    expect((msg as typeof feedMsg).playerName).toBe(OWNER.name);
  });

  it('the Owner\'s name in the feed is MASKED when no profile of theirs was seen by id (empty roster)', () => {
    const feedMsg: ServerMsg = { type: 'feed', eventType: 'Goal', playerName: OWNER.name, team: 0, gameTime: 100, wallClock: 1000 };
    const { msg } = maskNames(feedMsg, EMPTY_ROSTER, OWNER);
    expect((msg as typeof feedMsg).playerName).not.toBe(OWNER.name);
    expect(SYNTHETIC_NAMES).toContain((msg as typeof feedMsg).playerName);
  });

  it('goal.goal.playerName and goal.history[].playerName are masked', () => {
    const goalMsg: ServerMsg = {
      type: 'goal',
      goal: { playerName: 'Xeno_77', team: 1, speedKmh: 90, shotFrom: null, impact: null, wallClock: 1000 },
      history: [{ playerName: 'Xeno_77', team: 1, speedKmh: 90, shotFrom: null, impact: null, wallClock: 1000 }],
    };
    const { msg } = maskNames(goalMsg, EMPTY_ROSTER, OWNER);
    const g = msg as typeof goalMsg;
    expect(g.goal.playerName).not.toBe('Xeno_77');
    expect(g.history?.[0].playerName).toBe(g.goal.playerName);
  });
});

describe('maskNames — reencontro (reunion)', () => {
  it('reencontro.name is masked, stable by primaryId', () => {
    const msg: ServerMsg = { type: 'reencontro', primaryId: 'epic:random-1', name: 'Xeno_77', encounters: 3, history: [] };
    const { msg: masked } = maskNames(msg, EMPTY_ROSTER, OWNER);
    expect((masked as typeof msg).name).not.toBe('Xeno_77');
  });
});

describe('maskNames — match-ended (scores[].name, no primaryId in the payload)', () => {
  it('masks every score that isn\'t the Owner; matches the name already seen in the roster', () => {
    const liveMsg: ServerMsg = {
      type: 'live', phase: 'live', score: [0, 0], clock: 120, overtime: false,
      // the Owner is on the field too, BY ID: that is what lets the scoreboard row (name only) be recognized as theirs
      players: [
        { primaryId: 'epic:random-1', name: 'Xeno_77', team: 1, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {} },
        { primaryId: OWNER.primaryId, name: OWNER.name, team: 0, rating: 7, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {} },
      ],
    };
    const endedMsg: ServerMsg = {
      type: 'match-ended', result: 'win', team0: 3, team1: 1,
      scores: [
        { name: OWNER.name, team: 0, rating: 7 },
        { name: 'Xeno_77', team: 1, rating: 5 },
      ],
    };
    const r1 = maskNames(liveMsg, EMPTY_ROSTER, OWNER);
    const r2 = maskNames(endedMsg, r1.roster, OWNER);
    const scores = (r2.msg as typeof endedMsg).scores!;
    expect(scores[0].name).toBe(OWNER.name);
    expect(scores[1].name).toBe((r1.msg as typeof liveMsg).players[0].name);
  });

  it('a scoreboard row with the Owner\'s name is MASKED when the Owner was not seen by id in the roster', () => {
    const endedMsg: ServerMsg = {
      type: 'match-ended', result: 'win', team0: 3, team1: 1,
      scores: [{ name: OWNER.name, team: 0, rating: 7 }],
    };
    const { msg } = maskNames(endedMsg, EMPTY_ROSTER, OWNER);
    expect((msg as typeof endedMsg).scores![0].name).not.toBe(OWNER.name);
  });
});

describe('maskNames — messages with no name don\'t touch anything (phase/status/session-ended/tournament-advance)', () => {
  it('returns the message as it came, and the same roster (by value)', () => {
    const msg: ServerMsg = { type: 'phase', phase: 'idle' };
    const roster: MaskRoster = EMPTY_ROSTER;
    const { msg: masked, roster: rosterOut } = maskNames(msg, roster, OWNER);
    expect(masked).toEqual(msg);
    expect(rosterOut).toEqual(roster);
  });
});

describe('maskNames — roster exhausted (more people than synthetic names)', () => {
  it('cycles the roster instead of breaking (a documented ceiling, not a crash)', () => {
    let roster: MaskRoster = EMPTY_ROSTER;
    const names: (string | null | undefined)[] = [];
    for (let i = 0; i < SYNTHETIC_NAMES.length + 2; i++) {
      const msg: ServerMsg = { type: 'feed', eventType: 'Shot', playerName: `p${i}`, team: 0, gameTime: 0, wallClock: 0 };
      const r = maskNames(msg, roster, OWNER);
      roster = r.roster;
      names.push((r.msg as typeof msg).playerName);
    }
    expect(names[0]).toBe(names[SYNTHETIC_NAMES.length]); // it wrapped around
    expect(new Set(names.slice(0, SYNTHETIC_NAMES.length)).size).toBe(SYNTHETIC_NAMES.length); // no repeats before wrapping
  });
});

describe('maskNames — picking a new name skips whoever\'s already on the field', () => {
  // The index comes from order of first appearance in the SESSION, not the match, and whoever
  // already appeared keeps theirs. Without skipping occupied ones, a legitimate 4v4 match with a
  // player who RETURNS mixes the old index with new ones and two land on the same remainder:
  //   match 1: t1..t7       -> indices 0..6
  //   match 2: t1 + t8..t13 -> t1 stays at 0, t8 gets 7 (remainder 0) => two "Halcyon"
  // Measured on the corpus before the fix: 3 matches out of 365. After: 0.
  const jogador = (id: string, nome: string) => ({
    primaryId: id, name: nome, team: 1 as const, rating: 5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0,
    demos: 0, touches: 0, carTouches: 0, boost: null, bBoosting: false, bDemolished: false, attacker: null,
    boostSpent: 0, eventCounts: {},
  });
  const partida = (nomes: string[]): ServerMsg =>
    ({
      type: 'live', phase: 'live', score: [0, 0], clock: 120, overtime: false,
      players: [jogador(OWNER.primaryId!, OWNER.name!), ...nomes.map((n) => jogador(`epic:${n}`, n))],
    }) as ServerMsg;

  const nomesDe = (m: ServerMsg): string[] => ((m as { players: { name: string }[] }).players).slice(1).map((x) => x.name);

  it('a player who RETURNS doesn\'t lend their name to a newcomer in the same match', () => {
    let roster = EMPTY_ROSTER;
    const p1 = maskNames(partida(['t1', 't2', 't3', 't4', 't5', 't6', 't7']), roster, OWNER);
    roster = p1.roster;
    const p2 = maskNames(partida(['t1', 't8', 't9', 't10', 't11', 't12', 't13']), roster, OWNER);

    const na2 = nomesDe(p2.msg);
    expect(new Set(na2).size).toBe(na2.length); // without the fix: two "Halcyon"
    expect(na2[0]).toBe(nomesDe(p1.msg)[0]); // ...and t1 still has their name
  });

  it('a name already assigned NEVER changes within the session, even as the lobby changes', () => {
    let roster = EMPTY_ROSTER;
    const p1 = maskNames(partida(['t1', 't2']), roster, OWNER);
    roster = p1.roster;
    const nomeDeT1 = nomesDe(p1.msg)[0];

    // three matches later, with different people in between
    for (const mesa of [['t3', 't4', 't5'], ['t6', 't7', 't8'], ['t9', 't1']]) {
      const r = maskNames(partida(mesa), roster, OWNER);
      roster = r.roster;
      const i = mesa.indexOf('t1');
      if (i >= 0) expect(nomesDe(r.msg)[i]).toBe(nomeDeT1);
    }
  });

  it('a lobby bigger than the list: repeats instead of breaking (documented ceiling)', () => {
    const oito = Array.from({ length: SYNTHETIC_NAMES.length + 1 }, (_, i) => `x${i}`);
    const r = maskNames(partida(oito), EMPTY_ROSTER, OWNER);
    const nomes = nomesDe(r.msg);
    expect(nomes).toHaveLength(SYNTHETIC_NAMES.length + 1);
    for (const n of nomes) expect(SYNTHETIC_NAMES).toContain(n); // never "Player N"
  });
});

describe('SYNTHETIC_NAMES — the list', () => {
  it('12 names, all unique, all a single word, and Vantage excluded', () => {
    expect(SYNTHETIC_NAMES).toHaveLength(12);
    expect(new Set(SYNTHETIC_NAMES).size).toBe(SYNTHETIC_NAMES.length);
    for (const n of SYNTHETIC_NAMES) expect(n).toMatch(/^[A-Z][a-z]+$/);
    // 'Vantage' is VITRINE_ME (the showcase's Owner): a THIRD person with that name
    // would confuse the two things on the same screen.
    expect(SYNTHETIC_NAMES).not.toContain('Vantage');
  });
});
