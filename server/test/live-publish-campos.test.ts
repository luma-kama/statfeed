// server/test/live-publish-campos.test.ts
// Infra 93 — the field table of the public gate (`GATE_FIELDS` in live-publish.ts).
//
// What this file proves, by layer:
//  - the table is DERIVED-checked: every key the real recorder emits (real run, golden snapshot, source of the
//    emit literals) is classified; a new field in the recorder makes this file fail and say where to classify it;
//  - the gate FAILS CLOSED: an invented field, at any depth of any relayed type, never reaches the tape;
//  - `reencontro` leaves without history (and, by default, does not leave at all);
//  - the local HUD's path (the WebSocket) keeps receiving everything.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ALWAYS_UNPUBLISHED_TYPES,
  GATE_FIELDS,
  REENCONTRO_ON_TAPE,
  criarPublisher,
  keepPublicFields,
  novoGate,
  passarPeloPortao,
  unclassifiedPaths,
  unpublishedTypes,
  type Fita,
} from '../src/live-publish.js';
import { buildServer } from '../src/server.js';
import { openDb } from '../src/db.js';
import { makeRecorder } from './helpers.js';
import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';
import type { FastifyInstance } from 'fastify';

const OWNER = { primaryId: 'Steam|10000000000000001|0', name: 'diegoplays' };
const R3 = { PrimaryId: 'Epic|r3r3r3r3r3r3r3r3|0', Name: 'R3tro', TeamNum: 1, Score: 200, Goals: 2 };
const ME = { PrimaryId: OWNER.primaryId, Name: OWNER.name, TeamNum: 0, Score: 100 };

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');
const RELAYED: string[] = [...(/const RELAYED = \[([^\]]+)\]/.exec(read('../src/server.ts'))![1].matchAll(/'([^']+)'/g))].map((m) => m[1]);

/** Everything the REAL recorder emits over two matches (the second one meets a third party again), by type. */
function realRun(): { byType: Map<string, Record<string, unknown>[]>; matchGuids: string[] } {
  const { db, rec } = makeRecorder();
  const byType = new Map<string, Record<string, unknown>[]>();
  for (const ev of RELAYED) {
    rec.on(ev, (m: Record<string, unknown> | undefined) => {
      const list = byType.get(ev) ?? [];
      list.push(JSON.parse(JSON.stringify(m ?? { type: ev })));
      byType.set(ev, list);
    });
  }
  const players = [ME, R3];
  const state = (clock: number, t0: number, t1: number) => ({
    MatchGuid: 'REAL-GUID-AAAA',
    Game: { TimeSeconds: clock, Teams: [{ Score: t0, ColorPrimary: '#0af', Name: 'Os Brabo' }, { Score: t1, ColorPrimary: '#fa0', Name: 'ORANGE' }] },
    Players: players,
  });
  rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'REAL-GUID-AAAA' } });
  rec.handle({ event: 'UpdateState', data: state(300, 0, 0) });
  db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = ?").run(OWNER.primaryId);
  rec.handle({ event: 'UpdateState', data: state(280, 0, 0) });
  rec.handle({
    event: 'GoalScored',
    data: { MatchGuid: 'REAL-GUID-AAAA', GoalTime: 20, Scorer: { Name: R3.Name, TeamNum: 1 }, Assister: { Name: ME.Name, TeamNum: 0 }, Ball: { Location: { X: 0, Y: 5100, Z: 100 }, Speed: 4200 } },
  });
  rec.handle({ event: 'UpdateState', data: state(260, 0, 1) });
  rec.handle({ event: 'StatfeedEvent', data: { MatchGuid: 'REAL-GUID-AAAA', EventName: 'Save', MainTarget: { Name: ME.Name, TeamNum: 0 } } });
  rec.handle({ event: 'MatchEnded', data: { MatchGuid: 'REAL-GUID-AAAA' } });
  rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'REAL-GUID-BBBB' } });
  rec.handle({ event: 'UpdateState', data: { ...state(300, 0, 0), MatchGuid: 'REAL-GUID-BBBB' } });
  // a CrossbarHit (metadata x/y/z/side/ballSpeed) and a silent score credit that the detector turns into a CenterBall
  // (metadata source/detector/confidence/side/rate): the two producers that put `...metadata` in the feed
  rec.handle({
    event: 'CrossbarHit',
    data: { BallLocation: { X: 907.79, Y: -5024.37, Z: 536.49 }, BallSpeed: 43.6, BallLastTouch: { Player: { Name: ME.Name, TeamNum: 0 }, Speed: 37 } },
  });
  const credit = (score: number) => rec.handle({
    event: 'UpdateState',
    data: { ...state(300, 0, 0), MatchGuid: 'REAL-GUID-BBBB', Players: [{ ...ME, Score: score }, R3] },
  });
  credit(100);
  credit(110);
  for (let i = 0; i < 12; i++) credit(110);
  rec.sessionEnded();
  return { byType, matchGuids: ['REAL-GUID-AAAA', 'REAL-GUID-BBBB'] };
}

describe('the field table classifies everything the recorder can emit', () => {
  it('has a row for exactly the types of RELAYED (server.ts)', () => {
    expect(Object.keys(GATE_FIELDS).sort()).toEqual([...RELAYED].sort());
  });

  it('the real recorder run covers the types that matter (so the check below is not empty)', () => {
    const { byType } = realRun();
    for (const t of ['live', 'feed', 'goal', 'match-ended', 'sfs-ledger', 'phase', 'status', 'reencontro', 'session-ended']) {
      expect(byType.get(t)?.length, `the real run produced no ${t}`).toBeGreaterThan(0);
    }
    // the feed producers that spread `...metadata` must be in the run, or the check below proves nothing about them
    const feedTypes = new Set(byType.get('feed')!.map((f) => f.eventType));
    for (const t of ['Goal', 'Save', 'CrossbarHit', 'CenterBall']) expect(feedTypes.has(t), `the real run produced no feed ${t}`).toBe(true);
    const keysOfFeed = new Set(byType.get('feed')!.flatMap((f) => Object.keys(f)));
    for (const k of ['source', 'detector', 'confidence', 'rate', 'ballSpeed', 'leverage']) expect(keysOfFeed.has(k), `no feed carried ${k}`).toBe(true);
    // the reencounter carries the history the gate must cut — if the recorder stops emitting it, this goes red first
    expect((byType.get('reencontro')![0].history as unknown[]).length).toBeGreaterThan(0);
  });

  it('every key path of every message the REAL recorder emits is classified (new field = this fails)', () => {
    const { byType } = realRun();
    const unclassified: string[] = [];
    for (const [type, msgs] of byType) {
      for (const m of msgs) for (const p of unclassifiedPaths(type, m)) unclassified.push(`${type}: ${p}`);
    }
    expect([...new Set(unclassified)], 'classify each one in GATE_FIELDS (server/src/live-publish.ts): true = public, false = private').toEqual([]);
  });

  /** The golden snapshot is pretty-format text; with the trailing commas gone it is JSON. */
  it('every key path of the golden snapshot is classified', () => {
    const snap = read('./__snapshots__/recorder-golden.test.ts.snap');
    const body = snap.slice(snap.indexOf('= `\n') + 3, snap.lastIndexOf('\n`;')).replace(/,(\s*[}\]])/g, '$1').replace(/\bundefined\b/g, 'null');
    const msgs = JSON.parse(body) as Record<string, unknown>[];
    expect(msgs.length).toBeGreaterThan(20);
    // `ev` is the harness tag of the golden test, not a field of the message
    const unclassified = msgs.flatMap(({ ev, ...m }) => unclassifiedPaths(String(ev), m).map((p) => `${String(ev)}: ${p}`));
    expect([...new Set(unclassified)]).toEqual([]);
  });

  /**
   * `...spread` entries of an emit literal are resolved from the PRODUCERS' source, never skipped: an unresolved spread
   * fails loudly (a new spread = a new way for a field to reach the tape that this file would not see).
   */
  const SPREADS: Record<string, () => string[]> = {
    // metadata of a feed = what each producer of `recordStatEvent` passes (score-delta literal in recorder.ts, the
    // interpreter's `metadata.<k> =` assignments and `metadata: {...}` literals), with lastTouchName swapped for lastTouchId
    'feed:...metadata': () => {
      const rec = read('../src/recorder.ts');
      const sd = /\{ (source: 'derived'[^}]*) \}/.exec(rec)?.[1] ?? '';
      const interp = read('../src/stat-event-interpreter.ts');
      const assigned = [...interp.matchAll(/metadata\.(\w+) =/g)].map((m) => m[1]);
      const goalMeta = [...interp.matchAll(/metadata: \{([^}]+)\}/g)].map((m) => m[1]).join(',');
      const keysOf = (txt: string) => [...txt.matchAll(/(?:^|[,\s])(\w+):/g)].map((m) => m[1]);
      return [...keysOf(sd), ...assigned, ...keysOf(goalMeta)].map((k) => (k === 'lastTouchName' ? 'lastTouchId' : k));
    },
    'feed:...goalFields': () => /goalFields = \{ ([^}]*) \}/.exec(read('../src/recorder.ts'))![1].split(',').map((k) => k.trim()),
    'tournament-advance:...advance': () => ['round', 'seriesScore', 'status', 'event'],
  };

  it('every top-level key of an `emit(<type>, {...})` literal in recorder.ts is classified, spreads resolved from their producers', () => {
    const src = read('../src/recorder.ts').split('\n');
    const found: string[] = [];
    src.forEach((line, i) => {
      const m = /emit\('([\w-]+)', \{(.*)$/.exec(line);
      if (!m || !RELAYED.includes(m[1])) return;
      const type = m[1];
      const take = (txt: string) => {
        for (const k of txt.matchAll(/(?:^|[,{]\s*)([A-Za-z_]\w*)\s*:/g)) found.push(`${type}:${k[1]}`);
        for (const sp of txt.matchAll(/\.\.\.(\w+)/g)) found.push(`${type}:...${sp[1]}`);
      };
      // the text after `{` on the opening line, without its leading space (which would hide the first key)
      const first = m[2].trimStart();
      // a literal that closes on its opening line ends in `});`; a `}` anywhere else on that line is a nested object, and
      // the literal goes on in the lines below (they must still be read)
      if (/\}\);?\s*(\/\/.*)?$/.test(first)) return take(first);
      take(first.replace(/\{[^{}]*\}/g, '{}')); // top-level keys only: the nested object's keys are not the message's
      const indent = (line.match(/^ */) as RegExpMatchArray)[0].length + 2;
      for (let j = i + 1; j < src.length; j++) {
        if (/^ *\}\);/.test(src[j]) && (src[j].match(/^ */) as RegExpMatchArray)[0].length === indent - 2) break;
        const k = new RegExp(`^ {${indent}}([A-Za-z_]\\w*)\\s*[,:]`).exec(src[j]);
        if (k) found.push(`${type}:${k[1]}`);
        const sp = new RegExp(`^ {${indent}}\\.\\.\\.(\\w+)`).exec(src[j]);
        if (sp) found.push(`${type}:...${sp[1]}`);
      }
    });
    expect(found.length).toBeGreaterThan(20);
    const spreads = found.filter((f) => f.split(':')[1].startsWith('...'));
    expect(spreads.length, 'the recorder has spreads in emit literals; this test must see them').toBeGreaterThan(0);
    const unresolved = spreads.filter((f) => !SPREADS[f]);
    expect(unresolved, 'an emit literal has a spread this test cannot resolve: add its producer to SPREADS').toEqual([]);
    const keys = found.flatMap((f) => {
      const [type, key] = f.split(':');
      return key.startsWith('...') ? SPREADS[f]().map((k) => `${type}:${k}`) : [f];
    });
    const missing = keys.filter((f) => {
      const [type, key] = f.split(':');
      return !Object.hasOwn(GATE_FIELDS[type], key);
    });
    expect([...new Set(missing)]).toEqual([]);
    // sanity: the resolution really produced the producers' keys
    expect(keys).toEqual(expect.arrayContaining(['feed:source', 'feed:detector', 'feed:confidence', 'feed:rate', 'feed:goalSpeed', 'feed:lastTouchId', 'feed:leverage']));
  });

  it("the `feed:...metadata` resolution matches the recorder's two `recordStatEvent` call sites and the metadata each one passes", () => {
    // SPREADS['feed:...metadata'] reads the keys from the score-delta literal and from the interpreter's metadata. It
    // assumes exactly these two producers passing exactly these metadata arguments: a third call site, or a different
    // third argument at either (`{ ...cmd.metadata, extra: 1 }`), would put keys on the feed that this file never sees.
    // When this fails, teach that resolution about the change first, then update the expectation.
    const src = read('../src/recorder.ts');
    expect(src.match(/this\.recordStatEvent\(/g) ?? []).toHaveLength(2);
    const bodies = [...src.matchAll(/this\.recordStatEvent\(([\s\S]*?)\n\s*\);/g)].map((m) => m[1].replace(/\s+/g, ' ').trim());
    expect(bodies).toHaveLength(2);
    expect(bodies[0].startsWith('cmd.type, cmd.player, cmd.metadata, ')).toBe(true);
    expect(
      bodies[1].startsWith(
        "c.type, { Name: c.playerKey, TeamNum: c.team }, { source: 'derived', detector: 'score-delta-v1', confidence: c.confidence, side: c.side, rate: c.rate }, ",
      ),
    ).toBe(true);
  });

  it('the fields of the tournament signal (advanceSignal) are classified', () => {
    const src = read('../src/tournament.ts');
    const ret = /return \{ (round: progress\.round[^}]*(?:\{[^}]*\}[^}]*)?) \};\n\}/.exec(src);
    expect(ret, 'advanceSignal changed shape — update this test').not.toBeNull();
    const keys = ['round', 'seriesScore', 'status', 'event'].filter((k) => new RegExp(`\\b${k}:`).test(ret![1]));
    expect(keys).toHaveLength(4);
    for (const k of keys) expect(Object.hasOwn(GATE_FIELDS['tournament-advance'], k), k).toBe(true);
    expect(unclassifiedPaths('tournament-advance', { type: 'tournament-advance', round: 'QF', seriesScore: { mine: 1, theirs: 0 }, status: 'em_andamento', event: 'advance' })).toEqual([]);
  });

  it('the checker itself sees an unclassified field (nested and in a list item)', () => {
    expect(unclassifiedPaths('live', { type: 'live', zz: 1, session: { wins: 1, zzNested: 2 }, players: [{ name: 'a', zzItem: 3 }] }).sort()).toEqual(
      ['players[].zzItem', 'session.zzNested', 'zz'],
    );
    expect(unclassifiedPaths('nope', {})).toEqual(['nope']);
  });
});

/** Adds the key `zzInvented` to every plain object of the structure, at every depth. */
function inject(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(inject);
  if (v !== null && typeof v === 'object') return { ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, inject(x)])), zzInvented: 'SECRET-ZZ' };
  return v;
}
const keysDeep = (v: unknown): string[] =>
  Array.isArray(v) ? v.flatMap(keysDeep) : v !== null && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...keysDeep(x)]) : [];
const deepFreeze = <T>(v: T): T => {
  if (v !== null && typeof v === 'object') {
    Object.values(v).forEach(deepFreeze);
    Object.freeze(v);
  }
  return v;
};

describe('the gate fails closed at runtime', () => {
  it('an invented field never leaves, at any depth, in any relayed type (including the ones that spread before)', () => {
    const { byType } = realRun();
    for (const mode of ['none', 'count'] as const) {
      for (const [type, msgs] of byType) {
        for (const m of msgs) {
          const { msg, publish } = passarPeloPortao(inject(m) as Record<string, unknown>, novoGate(), OWNER, mode);
          if (!publish) {
            expect(unpublishedTypes(mode)).toContain(type);
            continue;
          }
          expect(keysDeep(msg), `${type} (${mode})`).not.toContain('zzInvented');
          expect(JSON.stringify(msg)).not.toContain('SECRET-ZZ');
        }
      }
    }
  });

  it('a type that is not in the table does not leave at all', () => {
    expect(passarPeloPortao({ type: 'brand-new', playerName: 'x' }, novoGate(), OWNER).publish).toBe(false);
    expect(passarPeloPortao({ playerName: 'x' }, novoGate(), OWNER).publish).toBe(false);
    expect(keepPublicFields({ type: 42 })).toBeNull();
  });

  it('an object where a scalar is expected, and a scalar where an object is expected, do not leave', () => {
    const out = keepPublicFields({ type: 'phase', phase: { evil: 'x' }, session: 7 })!;
    expect(out).toEqual({ type: 'phase' });
    const lg = keepPublicFields({ type: 'live', players: [{ name: 'a', eventCounts: { Goal: 2, evil: 'x', nested: { a: 1 } } }, 'not-an-object'] })!;
    expect(lg.players).toEqual([{ name: 'a', eventCounts: { Goal: 2 } }]);
  });

  it('does not touch its input (the local HUD shares the payload by reference)', () => {
    const { byType } = realRun();
    for (const [, msgs] of byType) for (const m of msgs) {
      const frozen = deepFreeze(JSON.parse(JSON.stringify(m)) as Record<string, unknown>);
      expect(() => passarPeloPortao(frozen, novoGate(), OWNER, 'count')).not.toThrow();
      expect(frozen).toEqual(m);
    }
  });

  it('what is career data stays out: speed/distance PB flags of a goal, lastTouchId of a feed, brokenRecords/careerMvps', () => {
    const goal = { playerName: 'a', team: 0, speedKmh: 90, impact: null, speedRecord: true, distRecord: true, wallClock: 1 };
    const g = passarPeloPortao({ type: 'live', lastGoal: goal, matchGoals: [goal] }, novoGate(), OWNER).msg;
    expect(JSON.stringify(g)).not.toMatch(/speedRecord|distRecord/);
    const f = passarPeloPortao({ type: 'feed', eventType: 'Goal', lastTouchId: 4821, lastTouchTeam: 1, goalSpeed: 80 }, novoGate(), OWNER).msg;
    expect(f).toMatchObject({ lastTouchTeam: 1, goalSpeed: 80 });
    expect(f).not.toHaveProperty('lastTouchId');
    const m = passarPeloPortao({ type: 'match-ended', result: 'win', careerMvps: 7, brokenRecords: [{ id: 'goals' }] }, novoGate(), OWNER).msg;
    expect(m).toEqual({ type: 'match-ended', result: 'win' });
  });
});

describe('reencontro: the history never leaves', () => {
  const real = (): Record<string, unknown> => realRun().byType.get('reencontro')![0];

  it('default decision: the event is not published at all (REENCONTRO_ON_TAPE = none)', () => {
    expect(REENCONTRO_ON_TAPE).toBe('none');
    expect(unpublishedTypes()).toContain('reencontro');
    const r = passarPeloPortao(real(), novoGate(), OWNER);
    expect(r.publish).toBe(false);
    expect(r.msg).toEqual({});
  });

  it("'count' mode: a count, a token, a synthetic name and an EMPTY history — nothing else", () => {
    const m = real();
    expect((m.history as unknown[]).length).toBe(1); // the real one has the match
    const { msg, publish } = passarPeloPortao(m, novoGate(), OWNER, 'count');
    expect(publish).toBe(true);
    expect(Object.keys(msg).sort()).toEqual(['encounters', 'history', 'name', 'primaryId', 'type']);
    expect(msg.history).toEqual([]); // present and empty: the HUD's reducer calls `.filter` on it
    expect(msg.encounters).toBe(1);
    expect(msg.name).not.toBe('R3tro');
    expect(String(msg.primaryId)).toMatch(/^Epic\|s1\|0$/);
    const text = JSON.stringify(msg);
    for (const secret of ['REAL-GUID-AAAA', 'startedAt', 'wasAlly', 'R3tro', 'r3r3r3r3']) expect(text).not.toContain(secret);
  });

  it("'count' mode with a history that has no `history` key still carries an empty list (the field must exist)", () => {
    const { msg } = passarPeloPortao({ type: 'reencontro', primaryId: R3.PrimaryId, name: 'R3tro', encounters: 3 }, novoGate(), OWNER, 'count');
    expect(msg.history).toEqual([]);
  });

  it('the publisher writes nothing for it in the default mode, and the relay (aoVivo) gets nothing either', () => {
    const linhas: string[] = [];
    const vivo: unknown[] = [];
    const fita: Fita = { linha: (t) => linhas.push(t), fechar: () => {} };
    const pub = criarPublisher({ owner: OWNER, fita, aoVivo: (e) => vivo.push(e), intervaloLiveMs: 0 });
    pub.handle({ type: 'status', phase: 'match', newMatch: true });
    pub.handle(real());
    pub.handle({ type: 'tournament-advance', round: 'QF', seriesScore: { mine: 1, theirs: 0 }, status: 'em_andamento', event: 'advance' });
    expect(linhas).toHaveLength(1);
    expect(vivo).toHaveLength(1);
    expect(linhas.join('')).not.toMatch(/REAL-GUID|encounters|reencontro|tournament|seriesScore/);
  });
});

describe('an event that is not published leaves no trace in what IS published (side channel)', () => {
  const P = (n: string, id: string, team: number) => ({ primaryId: id, name: n, team, score: 0 });
  const players = [P(OWNER.name, OWNER.primaryId, 0), P('Alice', 'Epic|aaaa|0', 0), P('Bob', 'PS4|bbbb|0', 1), P('Carol_Veterana', 'Steam|10000000000000009|0', 1)];
  const tapeOf = (events: Record<string, unknown>[], mode: 'none' | 'count' = 'none'): string[] => {
    const linhas: string[] = [];
    let t = 0;
    const pub = criarPublisher({ owner: OWNER, fita: { linha: (x) => linhas.push(x), fechar: () => {} }, intervaloLiveMs: 0, now: () => (t += 10), reencontro: mode });
    for (const e of events) pub.handle(e);
    return linhas;
  };
  const base = [
    { type: 'status', phase: 'match', newMatch: true },
    { type: 'live', phase: 'intro', score: [0, 0], players },
    { type: 'sfs-ledger', matchId: 7, players: players.map((p) => ({ ...p, nota: 6, linhas: [] })) },
  ];
  const reenc = { type: 'reencontro', primaryId: 'Steam|10000000000000009|0', name: 'Carol_Veterana', encounters: 3, history: [] };

  it('reencontro before the live frame of the same tick: the tape is byte-identical to the one WITHOUT it', () => {
    const com = tapeOf([base[0], reenc, ...base.slice(1)]);
    const sem = tapeOf(base);
    expect(com).toEqual(sem);
  });

  it('same for tournament-advance and for a type nobody knows (they must not consume tokens or synthetic names)', () => {
    const sem = tapeOf(base);
    // The dropped event lists the players in the REVERSE of the order the live frame lists them: if it did hand out tokens,
    // they would be assigned in the opposite order and the tape would differ (same order = the tokens coincide by chance).
    const reversed = [...players].reverse();
    expect(tapeOf([base[0], { type: 'tournament-advance', round: 'QF', players: reversed }, { type: 'mystery', name: 'Carol_Veterana', primaryId: 'Steam|10000000000000009|0', players: reversed }, ...base.slice(1)])).toEqual(sem);
  });

  it('a dropped event does not even hand the gate back altered', () => {
    const g = novoGate();
    const r = passarPeloPortao({ ...reenc }, g, OWNER);
    expect(r.publish).toBe(false);
    expect(r.gate).toBe(g);
  });

  it('the same for tournament-advance and for a type nobody knows (the gate comes back as the very same object)', () => {
    for (const dropped of [{ type: 'tournament-advance', round: 'QF', players }, { type: 'mystery', name: 'Carol_Veterana', primaryId: 'Steam|10000000000000009|0', players }]) {
      const g = novoGate();
      const r = passarPeloPortao({ ...dropped }, g, OWNER);
      expect(r.publish, String(dropped.type)).toBe(false);
      expect(r.gate, String(dropped.type)).toBe(g);
    }
  });

  it("in 'count' mode the reencounter IS published and takes its token in order (the card shows it anyway)", () => {
    const linhas = tapeOf([base[0], reenc, ...base.slice(1)], 'count');
    expect(linhas.map((l) => JSON.parse(l).msg.type)).toEqual(['status', 'reencontro', 'live', 'sfs-ledger']);
  });
});

describe('values of the wrong type fail closed (infra 93 r1 P1, P2)', () => {
  it('a primaryId that is not a string/null/undefined does not leave as it came, in a list or at the top level', () => {
    const out = passarPeloPortao({ type: 'live', players: [{ primaryId: 12345, name: 'x' }, { primaryId: { real: 'Steam|1|0' } }, { primaryId: null, name: 'y' }] }, novoGate(), OWNER).msg;
    const ps = out.players as Record<string, unknown>[];
    expect(ps[0]).not.toHaveProperty('primaryId');
    expect(ps[1]).not.toHaveProperty('primaryId');
    expect(ps[2].primaryId).toBeNull();
    expect(JSON.stringify(out)).not.toMatch(/12345|Steam\|1/);
    const re = passarPeloPortao({ type: 'reencontro', primaryId: 98765, name: 'z', encounters: 1 }, novoGate(), OWNER, 'count').msg;
    expect(re).not.toHaveProperty('primaryId');
  });

  it('a ledger id that is not a number is cut instead of handed over intact', () => {
    const out = passarPeloPortao({ type: 'sfs-ledger', matchId: '48213', players: [{ primaryId: null, name: 'a', team: 0, nota: 1, linhas: [{ id: 'row-9', type: 'Goal' }, { id: 5, type: 'Save' }] }] }, novoGate(), OWNER).msg;
    expect(out).not.toHaveProperty('matchId');
    const linhas = (out.players as { linhas: Record<string, unknown>[] }[])[0].linhas;
    expect(linhas[0]).not.toHaveProperty('id');
    expect(linhas[1].id).toBe(1);
    expect(JSON.stringify(out)).not.toMatch(/48213|row-9/);
  });

  it('a null (or any non-object) item in a list of objects is dropped, so the gate never writes [null]', () => {
    const out = passarPeloPortao({ type: 'live', players: [null, { name: 'a', primaryId: null }, 7, 'x'], matchGoals: [null], teams: [null] }, novoGate(), OWNER).msg;
    expect(out.players).toEqual([{ name: expect.any(String), primaryId: null }]);
    expect(out.matchGoals).toEqual([]);
    expect(out.teams).toEqual([]);
  });
});

describe('the ledger ordinals restart at the tape cut (infra 93 r1 P3)', () => {
  it('a match resumed in the middle: the tape starts at matchId 1 and its line ids at 1, and the site lock agrees', async () => {
    const linhas: string[] = [];
    const pub = criarPublisher({ owner: OWNER, fita: { linha: (t) => linhas.push(t), fechar: () => {} }, intervaloLiveMs: 0 });
    const ledger = (matchId: number, ids: number[]) => ({ type: 'sfs-ledger', matchId, players: [{ primaryId: OWNER.primaryId, name: OWNER.name, team: 0, nota: 6, linhas: ids.map((id) => ({ id, gameTime: 1, overtime: false, type: 'Goal', peso: 1, nota: 6 })) }] });
    pub.handle(ledger(48213, [900001, 900002])); // before the cut: relayed, not recorded, and it used to spend ordinals
    pub.handle({ type: 'status', phase: 'match', newMatch: true }); // the cut
    pub.handle(ledger(48214, [900050, 900051]));
    const msgs = linhas.map((l) => JSON.parse(l).msg);
    const l = msgs.find((m) => m.type === 'sfs-ledger');
    expect(l.matchId).toBe(1);
    expect(l.players[0].linhas.map((x: { id: number }) => x.id)).toEqual([1, 2]);
    const locks = (await import('../../site/tape-locks.mjs')) as { lockUnknownShape(f: string, t: string): string | null };
    expect(locks.lockUnknownShape('t.ndjson', linhas.join('\n'))).toBeNull();
  });
});

describe('the rule table cannot be loosened at runtime (infra 93 r1 P4)', () => {
  it('GATE_FIELDS is frozen at every depth', () => {
    const frozen = (v: unknown): boolean => v === null || typeof v !== 'object' || (Object.isFrozen(v) && Object.values(v).every(frozen));
    expect(frozen(GATE_FIELDS)).toBe(true);
    expect(() => { (GATE_FIELDS.feed as Record<string, unknown>).source = true; }).toThrow();
    expect(() => { ((GATE_FIELDS.live.players as unknown as Record<string, unknown>[])[0]).hidden = true; }).toThrow();
    expect(() => { (GATE_FIELDS as Record<string, unknown>).newType = {}; }).toThrow();
  });
});

describe('zero state', () => {
  it('first message of the session, null/absent fields, empty session, no tournament: nothing throws, nothing invented', () => {
    const owner = () => [] as { primaryId: string | null; name: string | null }[];
    const linhas: string[] = [];
    const pub = criarPublisher({ owner, fita: { linha: (t) => linhas.push(t), fechar: () => {} }, intervaloLiveMs: 0 });
    pub.handle({ type: 'live' }); // not a cut: not recorded
    pub.handle({ type: 'phase', phase: 'intro', session: { wins: 0, losses: 0, streak: 0, form: [], goalDiff: 0, mvps: 0, avgRating: 0, since: null } });
    pub.handle({ type: 'live', phase: 'intro', lastGoal: null, matchGoals: [], teams: null, session: null, players: [], arena: null, score: [0, 0] });
    pub.handle({ type: 'live', players: null, teams: undefined, matchGoals: undefined });
    pub.handle({ type: 'tournament-advance' }); // no tournament: advanceSignal returns null and the recorder never emits; a bare one still must not leave
    pub.handle({ type: 'session-ended' });
    pub.handle({ type: 'phase', phase: 'idle', session: undefined });
    const msgs = linhas.map((l) => JSON.parse(l).msg);
    expect(msgs.map((m) => m.type)).toEqual(['phase', 'live', 'live', 'session-ended', 'phase']);
    expect(msgs[0].session).toEqual({ wins: 0, losses: 0, streak: 0, form: [], goalDiff: 0, mvps: 0, avgRating: 0, since: null });
    expect(msgs[1]).toMatchObject({ lastGoal: null, teams: null, session: null, matchGoals: [], players: [] });
  });

  it('an Owner profile confirmed in the MIDDLE of the session: the allowlist keeps working and the id becomes the |me| token', () => {
    let owners: { primaryId: string | null; name: string | null }[] = [];
    const linhas: string[] = [];
    const pub = criarPublisher({ owner: () => owners, fita: { linha: (t) => linhas.push(t), fechar: () => {} }, intervaloLiveMs: 0 });
    const frame = (extra: Record<string, unknown> = {}) => ({
      type: 'live', score: [0, 0], players: [{ primaryId: OWNER.primaryId, name: OWNER.name, team: 0, score: 1, hidden: 'x' }], ...extra,
    });
    pub.handle({ type: 'status', phase: 'match', newMatch: true });
    pub.handle(frame());
    owners = [OWNER];
    pub.handle(frame({ score: [1, 0] }));
    const [, a, b] = linhas.map((l) => JSON.parse(l).msg);
    expect(a.players[0].name).not.toBe(OWNER.name);
    expect(b.players[0]).toEqual({ primaryId: 'Steam|me|0', name: OWNER.name, team: 0, score: 1 });
  });
});

describe('the delta of `live` ignores cut fields', () => {
  it('a field that is cut and changes does not make the heavy field travel again', () => {
    let gate = novoGate();
    const goal = (rec: boolean) => ({ playerName: OWNER.name, team: 0, speedKmh: 90, impact: null, speedRecord: rec, distRecord: rec, wallClock: 5 });
    const frame = (rec: boolean, teamName: string) => ({
      type: 'live', score: [0, 0], teams: [{ num: 0, colorPrimary: '#0af', name: teamName }], matchGoals: [goal(rec)], players: [],
    });
    const a = passarPeloPortao(frame(false, 'Os Brabo'), gate, OWNER);
    gate = a.gate;
    expect(a.msg).toHaveProperty('teams');
    expect(a.msg).toHaveProperty('matchGoals');
    const b = passarPeloPortao(frame(true, 'Outro Nome'), gate, OWNER); // only cut fields changed
    expect(b.msg).not.toHaveProperty('teams');
    expect(b.msg).not.toHaveProperty('matchGoals');
  });
});

describe('sfs-ledger: database row ids do not cross', () => {
  const ledger = (matchId: number, ids: number[]) => ({
    type: 'sfs-ledger', matchId,
    players: [{ primaryId: OWNER.primaryId, name: OWNER.name, team: 0, nota: 6, linhas: ids.map((id) => ({ id, gameTime: 1, overtime: false, type: 'Goal', peso: 1, nota: 6 })) }],
  });
  const ids = (m: Record<string, unknown>) => (m.players as { linhas: { id: number }[] }[])[0].linhas.map((l) => l.id);

  it('matchId and line ids become small per-session ordinals, stable between messages', () => {
    let g = novoGate();
    const a = passarPeloPortao(ledger(48213, [900001, 900002]), g, OWNER);
    g = a.gate;
    const b = passarPeloPortao(ledger(48213, [900001, 900002, 900003]), g, OWNER);
    g = b.gate;
    const c = passarPeloPortao(ledger(48214, [900050]), g, OWNER);
    expect([a.msg.matchId, b.msg.matchId, c.msg.matchId]).toEqual([1, 1, 2]);
    expect(ids(a.msg)).toEqual([1, 2]);
    expect(ids(b.msg)).toEqual([1, 2, 3]); // the same real line keeps its number: the React key does not jump
    expect(ids(c.msg)).toEqual([4]);
    expect(JSON.stringify([a.msg, b.msg, c.msg])).not.toMatch(/48213|48214|9000\d\d/);
  });

  it('a ledger with no ids at all (zero state) crosses without inventing any', () => {
    const { msg } = passarPeloPortao({ type: 'sfs-ledger', players: [] }, novoGate(), OWNER);
    expect(msg).toEqual({ type: 'sfs-ledger', players: [] });
  });
});

describe('the local HUD path keeps receiving everything (the gate is not on the WebSocket)', () => {
  let app: FastifyInstance;
  afterEach(async () => app?.close());

  it('the same reencontro: the WebSocket has the whole history, the publisher got none of it', async () => {
    const db = openDb(':memory:');
    const recorder = new EventEmitter();
    const linhas: string[] = [];
    const publisher = criarPublisher({ owner: OWNER, fita: { linha: (t) => linhas.push(t), fechar: () => {} }, intervaloLiveMs: 0 });
    app = await buildServer({ db, recorder, webDist: null, skinsDir: tmpdir(), onRelay: (_e, p) => publisher.handle(p) });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const port = (app.server.address() as { port: number }).port;

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const got: Record<string, unknown>[] = [];
    ws.onmessage = (ev) => got.push(JSON.parse(String(ev.data)));
    await new Promise((r) => (ws.onopen = r));

    const history = [{ matchGuid: 'REAL-GUID-AAAA', startedAt: '2026-09-01T20:00:00Z', team0: 2, team1: 4, result: 'loss', wasAlly: false, goals: 2, assists: 0, saves: 0, shots: 3 }];
    publisher.handle({ type: 'status', phase: 'match', newMatch: true }); // the cut: from here the tape records
    recorder.emit('status', { type: 'status', phase: 'match', newMatch: true });
    recorder.emit('reencontro', { type: 'reencontro', primaryId: R3.PrimaryId, name: 'R3tro', encounters: 1, history });
    recorder.emit('tournament-advance', { type: 'tournament-advance', round: 'QF', seriesScore: { mine: 1, theirs: 0 }, status: 'em_andamento', event: 'advance' });
    recorder.emit('goal', { type: 'goal', goal: { playerName: 'R3tro', speedRecord: true, wallClock: 1 }, history: [] });
    await new Promise<void>((ok, err) => {
      const t0 = Date.now();
      const iv = setInterval(() => {
        if (got.length >= 4) { clearInterval(iv); ok(); }
        else if (Date.now() - t0 > 3000) { clearInterval(iv); err(new Error(`only ${got.length} messages`)); }
      }, 10);
    });
    ws.close();

    // local: everything, untouched
    expect(got.find((m) => m.type === 'reencontro')).toEqual({ type: 'reencontro', primaryId: R3.PrimaryId, name: 'R3tro', encounters: 1, history });
    expect(got.find((m) => m.type === 'tournament-advance')).toMatchObject({ round: 'QF' });
    expect((got.find((m) => m.type === 'goal') as { goal: { speedRecord: boolean; playerName: string } }).goal).toMatchObject({ speedRecord: true, playerName: 'R3tro' });
    // public: no history, no real name, no tournament; the goal without the career flag
    const tape = linhas.join('\n');
    expect(tape).not.toMatch(/REAL-GUID|R3tro|r3r3r3|reencontro|tournament|speedRecord/);
    expect(linhas.map((l) => JSON.parse(l).msg.type)).toEqual(['status', 'status', 'goal']);
  });
});

describe('what the table says', () => {
  it('ALWAYS_UNPUBLISHED_TYPES are real types of the table with every payload field private', () => {
    for (const t of ALWAYS_UNPUBLISHED_TYPES) {
      const row = GATE_FIELDS[t];
      expect(row).toBeDefined();
      expect(Object.entries(row).filter(([k, r]) => k !== 'type' && r !== false)).toEqual([]);
    }
  });
});
