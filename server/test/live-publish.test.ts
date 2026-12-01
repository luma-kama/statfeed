// server/test/live-publish.test.ts
// THE GATE. What this file protects is the public page's promise: nothing that leaves
// the Owner's machine through a pipe other than the local HUD carries a third party's
// nick, platform id, or free text.
//
// The end-to-end gate test (running `npm run sim` and asserting on what would actually
// go out, `blockedBy: T1`) lives in a separate file — this one is the engine, isolated
// and deterministic.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  criarPublisher,
  MATCH_ENDED_PRIVATE,
  MATCH_ENDED_PUBLIC,
  novoGate,
  passarPeloPortao,
  unclassifiedMatchEndedKeys,
  type Fita,
} from '../src/live-publish.js';
import { SYNTHETIC_NAMES } from '../../shared/mask-names.js';

const OWNER = { primaryId: 'Steam|10000000000000000|0', name: 'diegoplays' };

const jogador = (primaryId: string, name: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  primaryId,
  name,
  team: 0,
  score: 100,
  ...extra,
});

const live = (players: Record<string, unknown>[], extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  type: 'live',
  phase: 'live',
  score: [1, 0],
  players,
  teams: [
    { num: 0, name: 'Os Brabo da Vila Alta', colorPrimary: '#0af' },
    { num: 1, name: 'ORANGE', colorPrimary: '#fa0' },
  ],
  arena: 'EuroStadium_Night_P',
  session: { wins: 2, losses: 1, streak: 2 },
  possession: [0.6, 0.4],
  matchGoals: [],
  ...extra,
});

/** Fake tape: keeps the lines in memory. */
function fitaDeTeste(): Fita & { linhas: string[] } {
  const linhas: string[] = [];
  return { linhas, linha: (t) => linhas.push(t), fechar: () => {} };
}

const msgsDa = (f: { linhas: string[] }): Record<string, unknown>[] =>
  f.linhas.map((l) => (JSON.parse(l) as { msg: Record<string, unknown> }).msg);

const ledgerPlayer = (primaryId: string, name: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  primaryId,
  name,
  team: 0,
  nota: 6.5,
  linhas: [{ gameTime: 200, overtime: false, type: 'Goal', peso: 1.4, nota: 6.8 }],
  ...extra,
});

const ledger = (players: Record<string, unknown>[], extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  type: 'sfs-ledger',
  matchId: 42,
  players,
  ...extra,
});

describe('the gate: what leaves the machine', () => {
  it('a third-party nick becomes synthetic; the Owner\'s passes through whole', () => {
    const msg = live([
      jogador(OWNER.primaryId, OWNER.name),
      jogador('Epic|abc-123|0', 'wwaldrex'),
      jogador('PS4|999|0', 'Junior_Pinça'),
    ]);
    const { msg: out } = passarPeloPortao(msg, novoGate(), OWNER);
    const nomes = (out.players as { name: string }[]).map((p) => p.name);

    expect(nomes[0]).toBe(OWNER.name); // the Owner owns the screen, shows up as-is
    expect(nomes.slice(1)).not.toContain('wwaldrex');
    expect(nomes.slice(1)).not.toContain('Junior_Pinça');
    for (const n of nomes.slice(1)) expect(SYNTHETIC_NAMES).toContain(n);
    expect(new Set(nomes.slice(1)).size).toBe(2); // two third parties, two synthetics
  });

  it('the mask runs AFTER event linking: the goal keeps its scorer', () => {
    // the recorder already linked scorer/assist by NAME before this point; the gate
    // only rewrites the label, and the event's structure has to survive whole.
    // (infra 93: only CLASSIFIED fields cross, so the fixture uses the real `LastGoal` fields — `speedKmh`, not the
    // invented `goalSpeed`/`shotDist` this test used to spread through)
    const gol = { type: 'goal', goal: { playerName: 'wwaldrex', speedKmh: 92, wallClock: 86 } };
    const { msg: out } = passarPeloPortao(gol, novoGate(), OWNER);
    const g = out.goal as { playerName: string; speedKmh: number; wallClock: number };

    expect(g.playerName).not.toBe('wwaldrex');
    expect(SYNTHETIC_NAMES).toContain(g.playerName);
    expect(g.speedKmh).toBe(92); // the rest of the goal (classified fields) crosses over intact
    expect(g.wallClock).toBe(86);
  });

  it('momentum chip: leverage/diffAntes/esteveAtras from the Goal feed cross over intact (they are classified public in GATE_FIELDS)', () => {
    // spec 20260901-hud-chip-momento-spec.md §3.2: they're number/boolean, no name — the
    // gate only rewrites playerName on 'feed' (see maskNames#case 'feed'); the rest of the
    // object reaches the field table, which keeps these three because they are classified
    // public there (a field missing from the table would be dropped).
    const msg = {
      type: 'feed',
      eventType: 'Goal',
      playerName: 'wwaldrex',
      leverage: 1.54,
      diffAntes: -1,
      esteveAtras: true,
    };
    const { msg: out } = passarPeloPortao(msg, novoGate(), OWNER);
    const f = out as { leverage: number; diffAntes: number; esteveAtras: boolean };

    expect(f.leverage).toBe(1.54);
    expect(f.diffAntes).toBe(-1);
    expect(f.esteveAtras).toBe(true);
  });

  it('the SAME third party gets the SAME synthetic across different messages', () => {
    let gate = novoGate();
    const a = passarPeloPortao(live([jogador('Epic|abc-123|0', 'wwaldrex')]), gate, OWNER);
    gate = a.gate;
    const b = passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: 'wwaldrex' }, gate, OWNER);

    expect((b.msg as { playerName: string }).playerName).toBe((a.msg.players as { name: string }[])[0].name);
  });

  it('platform primaryId doesn\'t travel: it becomes a token, and the Owner\'s is <platform>|me|0', () => {
    const msg = live([jogador(OWNER.primaryId, OWNER.name), jogador('Epic|abc-123|0', 'wwaldrex')]);
    const { msg: out } = passarPeloPortao(msg, novoGate(), OWNER);
    const ids = (out.players as { primaryId: string }[]).map((p) => p.primaryId);

    expect(ids[0]).toBe('Steam|me|0');
    expect(ids[1]).toMatch(/^Epic\|s\d+\|0$/);
    expect(JSON.stringify(out)).not.toContain('10000000000000000');
    expect(JSON.stringify(out)).not.toContain('abc-123');
  });

  // Decision (30/08) about the literal example (`Steam|s3|0`): the platform alone
  // doesn't resolve to any profile, so the legal effect is the same — and it keeps the
  // platform icon on the card (PlayerCards.tsx:95) honest.
  it('the platform PREFIX survives the token; the rest of the id doesn\'t', () => {
    const msg = live([
      jogador(OWNER.primaryId, OWNER.name),
      jogador('Epic|abc-123|0', 'wwaldrex'),
      jogador('PS4|999888|0', 'Junior_Pinça'),
      jogador('semSeparador', 'estranho'),
    ]);
    const { msg: out } = passarPeloPortao(msg, novoGate(), OWNER);
    const ids = (out.players as { primaryId: string }[]).map((p) => p.primaryId);

    expect(ids[0]).toBe('Steam|me|0'); // the Owner also carries their platform
    expect(ids[1]).toMatch(/^Epic\|s\d+\|0$/);
    expect(ids[2]).toMatch(/^PS4\|s\d+\|0$/);
    // a malformed id doesn't become an echo: neutral label instead of repeating what came in
    expect(ids[3]).toMatch(/^Player\|s\d+\|0$/);
    expect(JSON.stringify(out)).not.toContain('semSeparador');
    // and the platform is the ONLY thing left of the real id
    expect(JSON.stringify(out)).not.toContain('abc-123');
    expect(JSON.stringify(out)).not.toContain('999888');
  });

  it('token stable WITHIN a session, new EVERY session', () => {
    const X = 'Epic|xxx|0';
    const Y = 'PS4|yyy|0';
    // session 1: X comes first
    let g1 = novoGate();
    const s1a = passarPeloPortao(live([jogador(X, 'wwaldrex'), jogador(Y, 'kelvon100')]), g1, OWNER);
    g1 = s1a.gate;
    const s1b = passarPeloPortao(live([jogador(X, 'wwaldrex')]), g1, OWNER);
    const tokenXs1 = (s1a.msg.players as { primaryId: string }[])[0].primaryId;
    expect((s1b.msg.players as { primaryId: string }[])[0].primaryId).toBe(tokenXs1); // stable

    // session 2 (fresh gate — new publisher): Y comes first, so X gets a DIFFERENT token.
    // This is exactly what keeps a persistent pseudonym from forming: nothing on disk,
    // nothing crosses sessions.
    const s2 = passarPeloPortao(live([jogador(Y, 'kelvon100'), jogador(X, 'wwaldrex')]), novoGate(), OWNER);
    expect((s2.msg.players as { primaryId: string }[])[1].primaryId).not.toBe(tokenXs1);
  });

  it('TeamInfo.name leaves the payload; the colors stay', () => {
    const { msg: out } = passarPeloPortao(live([jogador(OWNER.primaryId, OWNER.name)]), novoGate(), OWNER);
    const teams = out.teams as Record<string, unknown>[];

    expect(teams[0]).not.toHaveProperty('name');
    expect(JSON.stringify(out)).not.toContain('Os Brabo da Vila Alta'); // third-party free text
    expect(teams[0].colorPrimary).toBe('#0af'); // the color is what paints the screen, it stays
    expect(teams[0].num).toBe(0);
  });

  it('slimmed-down live frame: a repeated field doesn\'t travel, a field that changes comes back', () => {
    let gate = novoGate();
    const p = [jogador(OWNER.primaryId, OWNER.name)];
    const a = passarPeloPortao(live(p), gate, OWNER);
    gate = a.gate;

    // the FIRST frame goes out whole: the player starts from initialHudState
    for (const campo of ['teams', 'arena', 'session', 'possession', 'matchGoals']) expect(a.msg).toHaveProperty(campo);

    const b = passarPeloPortao(live(p), gate, OWNER); // nothing changed
    gate = b.gate;
    for (const campo of ['teams', 'arena', 'session', 'possession', 'matchGoals']) expect(b.msg).not.toHaveProperty(campo);
    expect(b.msg.score).toEqual([1, 0]); // what isn't a delta still travels on every frame
    expect(b.msg.players).toHaveLength(1);

    const c = passarPeloPortao(live(p, { possession: [0.7, 0.3] }), gate, OWNER);
    expect(c.msg.possession).toEqual([0.7, 0.3]); // changed, travels again
    expect(c.msg).not.toHaveProperty('arena'); // what didn't change stays out
  });
});

describe('sfs-ledger crosses the gate (dashboard ?view=score, 20260902)', () => {
  it('matchId becomes a per-session ordinal (a database row id would run across sessions); the linhas cross over', () => {
    const msg = ledger([ledgerPlayer(OWNER.primaryId, OWNER.name)]);
    const { msg: out } = passarPeloPortao(msg, novoGate(), OWNER);

    expect(out.type).toBe('sfs-ledger');
    expect(out.matchId).toBe(1); // the ledger's real matchId is 42 — never leaves
    const players = out.players as { nota: number; linhas: unknown[] }[];
    expect(players[0].nota).toBe(6.5);
    expect(players[0].linhas).toEqual([{ gameTime: 200, overtime: false, type: 'Goal', peso: 1.4, nota: 6.8 }]);
  });

  it('NAMES go through the mask gate like everything else: third party becomes synthetic, Owner passes through whole', () => {
    const msg = ledger([ledgerPlayer(OWNER.primaryId, OWNER.name), ledgerPlayer('Epic|abc-123|0', 'wwaldrex')]);
    const { msg: out } = passarPeloPortao(msg, novoGate(), OWNER);
    const players = out.players as { primaryId: string; name: string }[];

    expect(players[0].name).toBe(OWNER.name);
    expect(players[0].primaryId).toBe('Steam|me|0');
    expect(players[1].name).not.toBe('wwaldrex');
    expect(SYNTHETIC_NAMES).toContain(players[1].name);
    expect(players[1].primaryId).toMatch(/^Epic\|s\d+\|0$/);
    expect(JSON.stringify(out)).not.toContain('wwaldrex');
    expect(JSON.stringify(out)).not.toContain('abc-123');
  });

  it('the SAME third party gets the SAME synthetic in `live` and the `sfs-ledger` that follows (same gate roster)', () => {
    let gate = novoGate();
    const a = passarPeloPortao(live([jogador('Epic|abc-123|0', 'wwaldrex')]), gate, OWNER);
    gate = a.gate;
    const b = passarPeloPortao(ledger([ledgerPlayer('Epic|abc-123|0', 'wwaldrex')]), gate, OWNER);

    const nomeNoLive = (a.msg.players as { name: string }[])[0].name;
    const nomeNoLedger = (b.msg.players as { name: string }[])[0].name;
    expect(nomeNoLedger).toBe(nomeNoLive);
  });
});

describe('tape and envelope', () => {
  const relogio = (): (() => number) => {
    let t = 1000;
    return () => (t += 250);
  };

  it('the tape only starts at the CUT — nothing mid-match lands on initialHudState', () => {
    const fita = fitaDeTeste();
    const pub = criarPublisher({ owner: OWNER, fita, now: relogio(), intervaloLiveMs: 0 });

    pub.handle(live([jogador('Epic|abc|0', 'wwaldrex')])); // before the cut: discarded
    pub.handle({ type: 'feed', eventType: 'Save', playerName: 'wwaldrex' }); // same
    expect(fita.linhas).toHaveLength(0);

    pub.handle({ type: 'phase', phase: 'intro' }); // THE CUT
    pub.handle(live([jogador('Epic|abc|0', 'wwaldrex')]));
    expect(msgsDa(fita).map((m) => m.type)).toEqual(['phase', 'live']);
  });

  it('the first live AFTER the cut comes in whole, even if there was live before', () => {
    const fita = fitaDeTeste();
    const pub = criarPublisher({ owner: OWNER, fita, now: relogio(), intervaloLiveMs: 0 });
    const p = [jogador(OWNER.primaryId, OWNER.name)];

    pub.handle(live(p)); // consumes the delta before the cut...
    pub.handle({ type: 'status', phase: 'match', newMatch: true }); // THE CUT
    pub.handle(live(p));

    const primeiroLive = msgsDa(fita).find((m) => m.type === 'live')!;
    for (const campo of ['teams', 'arena', 'session', 'possession']) expect(primeiroLive).toHaveProperty(campo);
  });

  it('records idle (D1) and stamps the dt between lines', () => {
    const fita = fitaDeTeste();
    const pub = criarPublisher({ owner: OWNER, fita, now: relogio(), intervaloLiveMs: 0 });

    pub.handle({ type: 'phase', phase: 'intro' });
    pub.handle({ type: 'phase', phase: 'idle' });

    const linhas = fita.linhas.map((l) => JSON.parse(l) as { dt: number; msg: { phase: string } });
    expect(linhas.map((l) => l.msg.phase)).toEqual(['intro', 'idle']); // idle is a legit phase
    expect(linhas[0].dt).toBe(0);
    expect(linhas[1].dt).toBe(250);
  });

  it('coalescing at 4 Hz: a burst of live becomes one line per window; discrete events pass right through', () => {
    const fita = fitaDeTeste();
    let t = 0;
    const pub = criarPublisher({ owner: OWNER, fita, now: () => t, intervaloLiveMs: 250 });
    const p = [jogador(OWNER.primaryId, OWNER.name)];

    pub.handle({ type: 'phase', phase: 'intro' });
    for (let i = 0; i < 10; i++) {
      t += 30; // ~33 Hz, the game's own cadence
      pub.handle(live(p));
      pub.handle({ type: 'feed', eventType: 'Shot', playerName: OWNER.name });
    }

    const tipos = msgsDa(fita).map((m) => m.type);
    expect(tipos.filter((x) => x === 'feed')).toHaveLength(10); // discrete is never dropped
    expect(tipos.filter((x) => x === 'live').length).toBeLessThanOrEqual(2); // 300ms / 250ms
    expect(tipos.filter((x) => x === 'live').length).toBeGreaterThan(0);
  });

  it('the edge is the {live,msg} envelope — never phase idle as a drop signal', () => {
    const vistos: { live: boolean; msg: Record<string, unknown> }[] = [];
    const pub = criarPublisher({ owner: OWNER, fita: null, aoVivo: (e) => vistos.push(e), now: relogio() });

    pub.handle({ type: 'phase', phase: 'idle' });
    expect(vistos).toHaveLength(1);
    expect(vistos[0].live).toBe(true); // the envelope is what says "this is arriving right now"
    expect(vistos[0].msg.phase).toBe('idle'); // and idle is still the PHASE, not a signal
  });

  it('fire-and-forget: a tape that blows up doesn\'t take the publisher down', () => {
    const explosiva: Fita = {
      linha: () => {
        throw new Error('disk full');
      },
      fechar: () => {
        throw new Error('same');
      },
    };
    const pub = criarPublisher({ owner: OWNER, fita: explosiva, now: relogio() });

    expect(() => pub.handle({ type: 'phase', phase: 'intro' })).not.toThrow();
    expect(() => pub.fechar()).not.toThrow();
  });
});

describe('Owner identity: id rules, nick doesn\'t buy it (found during adversarial review of the gate)', () => {
  // A common RL troll: joining with someone else's nick. Under the OLD criterion
  // (id OR name), the third party would leave with the REAL nick preserved and still
  // get the Owner's reserved token — two leaks at once, and the HUD links events by NAME.
  it('a third party with the SAME nick as the Owner gets masked; only the id\'s owner comes out as me', () => {
    const msg = live([
      jogador(OWNER.primaryId, OWNER.name), // the real Owner
      jogador('Epic|trolls-r-us|0', OWNER.name), // the impostor, same nick
    ]);
    const { msg: out } = passarPeloPortao(msg, novoGate(), OWNER);
    const players = out.players as { primaryId: string; name: string }[];

    expect(players[0].name).toBe(OWNER.name);
    expect(players[0].primaryId).toBe('Steam|me|0');

    expect(players[1].name).not.toBe(OWNER.name); // the impostor's real nick doesn't pass through
    expect(SYNTHETIC_NAMES).toContain(players[1].name);
    expect(players[1].primaryId).not.toBe('Steam|me|0'); // nor the reserved token
    expect(players[1].primaryId).toMatch(/^Epic\|s\d+\|0$/);
  });

  it('with no Owner id (public page, identity via ?me=<nick>), the name still decides', () => {
    const semId = { primaryId: null, name: OWNER.name };
    const { msg: out } = passarPeloPortao(live([jogador(OWNER.primaryId, OWNER.name), jogador('Epic|x|0', 'wwaldrex')]), novoGate(), semId);
    const players = out.players as { primaryId: string; name: string }[];

    expect(players[0].name).toBe(OWNER.name); // it's the only way to tell who they are here
    expect(players[1].name).not.toBe('wwaldrex');
  });

  it('an event with NO id (feed/goal only carry a name) still recognizes the Owner by name, once the Owner was seen by id', () => {
    // the real sequence: whoever scores / is on the scoreboard was on the field, so a `live` with their id came before
    const visto = passarPeloPortao(live([jogador(OWNER.primaryId, OWNER.name)]), novoGate(), OWNER).gate;
    const { msg: out } = passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: OWNER.name }, visto, OWNER);
    expect((out as { playerName: string }).playerName).toBe(OWNER.name);
  });

  it('the same name-only event is MASKED when the Owner was never seen by id in the session (a name alone is not the Owner)', () => {
    const { msg: out } = passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: OWNER.name }, novoGate(), OWNER);
    expect(SYNTHETIC_NAMES).toContain((out as { playerName: string }).playerName);
  });
});

// ---- match-ended: career numbers never reach the public edge (podium v2 privacy lock) ----
describe('match-ended: career data stays off the public edge', () => {
  // What the server sent BEFORE the podium v2 (today's payload).
  const base = (): Record<string, unknown> => ({
    type: 'match-ended',
    result: 'win',
    team0: 3,
    team1: 1,
    scores: [
      { name: OWNER.name, team: 0, rating: 7.1, score: 500, goals: 2, mvp: true },
      { name: 'wwaldrex', team: 1, rating: 5.2, score: 300, goals: 1, mvp: false },
    ],
    session: { wins: 2, losses: 1, streak: 2 },
    tempo: { wallSeconds: 300, otSeconds: null, pausedSeconds: 0, possession: [0.6, 0.4] },
  });
  const career = { careerMvps: 7, brokenRecords: [{ id: 'goals', label: 'Goals', previous: 3, value: 4, tied: false }] };
  const pass = (m: Record<string, unknown>, owner = OWNER) => passarPeloPortao(m, novoGate(), owner).msg;

  it('drops careerMvps and brokenRecords; the rest is identical to the new gate fed the same event without them', () => {
    // NOTE: new gate vs new gate (the old gate is gone), so this proves "the career fields change nothing else".
    const withoutCareer = pass(base());
    const withCareer = pass({ ...base(), ...career });
    expect('careerMvps' in withCareer).toBe(false);
    expect('brokenRecords' in withCareer).toBe(false);
    expect(JSON.stringify(withCareer)).toBe(JSON.stringify(withoutCareer));
  });

  it('zero state: an old-server payload keeps all seven public keys; empty/zero career values vanish (absent, not empty)', () => {
    const old = pass(base());
    expect(Object.keys(old).sort()).toEqual([...MATCH_ENDED_PUBLIC].sort());
    const empty = pass({ ...base(), careerMvps: 0, brokenRecords: [] });
    expect('careerMvps' in empty).toBe(false);
    expect('brokenRecords' in empty).toBe(false);
    expect(JSON.stringify(empty)).toBe(JSON.stringify(old));
  });

  it('runtime allowlist: an invented, unclassified top-level key does not reach the output', () => {
    const out = pass({ ...base(), someNewCareerStat: 99, nested: { a: 1 } });
    expect('someNewCareerStat' in out).toBe(false);
    expect('nested' in out).toBe(false);
    expect(Object.keys(out).sort()).toEqual([...MATCH_ENDED_PUBLIC].sort());
  });

  it('the allowlist covers EVERY type now (infra 93): an unclassified key of any type does not leave', () => {
    // was: "allowlist is scoped to match-ended: other message types keep every key" — the output contract changed
    const out = pass({ type: 'phase', phase: 'idle', extraKey: 1 });
    expect(out.extraKey).toBeUndefined();
    expect(out.phase).toBe('idle');
  });

  it('isMe on score rows stays (not career data); rows with and without it pass as they are', () => {
    const m = base();
    (m.scores as Record<string, unknown>[])[0].isMe = true;
    // the Owner was on the field: a `live` with their id came before the podium
    const visto = passarPeloPortao(live([jogador(OWNER.primaryId, OWNER.name)]), novoGate(), OWNER).gate;
    const out = passarPeloPortao({ ...m, ...career }, visto, OWNER).msg;
    const rows = out.scores as Record<string, unknown>[];
    expect(rows[0].isMe).toBe(true);
    expect('isMe' in rows[1]).toBe(false);
    expect(rows[0].name).toBe(OWNER.name);
  });

  it('isMe on a score row does not buy the real name: without the Owner seen by id the row is masked', () => {
    const m = base();
    (m.scores as Record<string, unknown>[])[0].isMe = true;
    const rows = pass({ ...m, ...career }).scores as Record<string, unknown>[];
    expect(rows[0].isMe).toBe(true);
    expect(rows[0].name).not.toBe(OWNER.name);
    expect(SYNTHETIC_NAMES).toContain(rows[0].name);
  });

  it('unknown owner (primaryId null) changes nothing about the filter', () => {
    const out = pass({ ...base(), ...career }, { primaryId: null, name: OWNER.name });
    expect('careerMvps' in out).toBe(false);
    expect('brokenRecords' in out).toBe(false);
  });

  it('does not mutate the input (the local HUD still gets the career fields)', () => {
    const input = { ...base(), ...career };
    pass(input);
    expect(input.careerMvps).toBe(7);
    expect(input.brokenRecords).toHaveLength(1);
  });

  it('the tape line carries no career data either', () => {
    const tape = fitaDeTeste();
    const pub = criarPublisher({ owner: OWNER, fita: tape });
    pub.handle({ type: 'phase', phase: 'intro' });
    pub.handle({ ...base(), ...career });
    const last = tape.linhas[tape.linhas.length - 1];
    // `handle` swallows exceptions: prove the last line really is the match-ended one, not the phase line.
    expect((JSON.parse(last) as { msg: { type: string } }).msg.type).toBe('match-ended');
    expect(last).not.toContain('careerMvps');
    expect(last).not.toContain('brokenRecords');
  });
});

// The guard: the NEXT match-ended field must fail here (telling the dev to classify it).
// The runtime allowlist already keeps it off the tape; this is what makes the omission loud.
describe('match-ended: every key is classified public or private', () => {
  // the podium adds brokenRecords/careerMvps to match-ended (already in MATCH_ENDED_PRIVATE).
  const EXPECTED_TODAY = ['brokenRecords', 'careerMvps', 'result', 'scores', 'session', 'team0', 'team1', 'tempo', 'type'];

  /**
   * Top-level keys of the object literal in `this.emit('match-ended', {...})`, from recorder.ts text.
   * Does NOT catch: spreads (`...x`), computed keys (`[k]:`), quoted keys (`'k':`), a key at a
   * different indentation, or a key added to the event after the emit. A second emit('match-ended'
   * call fails loudly instead.
   */
  function recorderKeys(source: string): string[] {
    const lines = source.split('\n');
    const starts = lines.flatMap((l, i) => (l.includes("emit('match-ended', {") ? [i] : []));
    expect(starts, 'recorder.ts must have exactly ONE emit(\'match-ended\', {...}); the guard reads only one').toHaveLength(1);
    const start = starts[0];
    const indent = (lines[start].match(/^ */) as RegExpMatchArray)[0].length + 2;
    const keys: string[] = [];
    for (let i = start + 1; i < lines.length; i++) {
      const l = lines[i];
      if (/^ *\}\);/.test(l) && (l.match(/^ */) as RegExpMatchArray)[0].length === indent - 2) break;
      const m = new RegExp(`^ {${indent}}([A-Za-z_]\\w*)\\s*[,:]`).exec(l);
      if (m) keys.push(m[1]);
    }
    return keys;
  }

  /**
   * Top-level keys of the match-ended entry in the golden snapshot text. The snapshot sorts keys
   * alphabetically, so keys before `ev` sit ABOVE the `"ev"` line: the cut starts at the entry's
   * opening brace. Does NOT catch: a key whose value is not at 4-space indent, or a second match-ended entry
   * (fails loudly instead).
   */
  function goldenKeys(snap: string): string[] {
    const hits = [...snap.matchAll(/"ev": "match-ended"/g)];
    expect(hits, 'the golden snapshot must have exactly ONE match-ended entry').toHaveLength(1);
    const at = hits[0].index as number;
    const from = snap.lastIndexOf('\n  {', at);
    const to = snap.indexOf('\n  },', at);
    expect(from).toBeGreaterThanOrEqual(0);
    expect(to).toBeGreaterThan(at);
    return [...snap.slice(from, to).matchAll(/^ {4}"(\w+)":/gm)].map((m) => m[1]).filter((k) => k !== 'ev'); // `ev` is the harness tag
  }

  const explain = (unclassified: string[]): string =>
    `match-ended has unclassified key(s): ${unclassified.join(', ')}. Add each one to MATCH_ENDED_PUBLIC (match/session data, ` +
    'safe on the public tape) or MATCH_ENDED_PRIVATE (career/personal data) in server/src/live-publish.ts. ' +
    'Until then the gate DROPS it from the public tape.';

  const recorderSource = readFileSync(new URL('../src/recorder.ts', import.meta.url), 'utf8');
  const goldenSnap = readFileSync(new URL('./__snapshots__/recorder-golden.test.ts.snap', import.meta.url), 'utf8');

  it('both extractors return the COMPLETE expected set today, and agree with each other', () => {
    expect([...new Set(recorderKeys(recorderSource))].sort()).toEqual(EXPECTED_TODAY);
    expect([...new Set(goldenKeys(goldenSnap))].sort()).toEqual(EXPECTED_TODAY);
  });

  it('every key the recorder emits (source) and the golden event carries is classified', () => {
    const keys = [...new Set([...recorderKeys(recorderSource), ...goldenKeys(goldenSnap)])];
    const unclassified = unclassifiedMatchEndedKeys(keys);
    expect(unclassified, explain(unclassified)).toEqual([]);
  });

  it('recorder extractor sees a new key in a real-format literal, and rejects a second emit', () => {
    const src = [
      '    this.emit(\'match-ended\', {',
      "      type: 'match-ended',",
      '      result,',
      '      // a comment: notAKey,',
      '      someNewCareerStat,',
      '      tempo: {',
      '        inner: 1,',
      '      },',
      '    });',
    ].join('\n');
    expect(recorderKeys(src)).toEqual(['type', 'result', 'someNewCareerStat', 'tempo']);
    expect(() => recorderKeys(`${src}\n${src}`)).toThrow(/exactly ONE/);
  });

  it('golden extractor sees a new key, including one that sorts BEFORE `ev`, and rejects a second entry', () => {
    const snap = [
      '[',
      '  {',
      '    "ev": "phase",',
      '  },',
      '  {',
      '    "brokenRecords": [',
      '      {',
      '        "id": "goals",',
      '      },',
      '    ],',
      '    "careerMvps": 7,',
      '    "ev": "match-ended",',
      '    "result": "win",',
      '    "zzNewKey": 1,',
      '    "type": "match-ended",',
      '  },',
      ']',
    ].join('\n');
    expect(goldenKeys(snap)).toEqual(['brokenRecords', 'careerMvps', 'result', 'zzNewKey', 'type']);
    expect(() => goldenKeys(`${snap}\n${snap}`)).toThrow(/exactly ONE/);
  });

  it('an unclassified key is reported with a message that says what to do', () => {
    const unclassified = unclassifiedMatchEndedKeys(['type', 'careerMvps', 'someNewCareerStat']);
    expect(unclassified).toEqual(['someNewCareerStat']);
    expect(explain(unclassified)).toMatch(/MATCH_ENDED_PUBLIC .* MATCH_ENDED_PRIVATE/);
  });

  it('public and private lists do not overlap, and the gate keeps exactly PUBLIC', () => {
    expect(MATCH_ENDED_PUBLIC.filter((k) => MATCH_ENDED_PRIVATE.includes(k))).toEqual([]);
    const full: Record<string, unknown> = {};
    // (infra 93: `session`/`tempo` have sub-rules now, so the placeholder for them is an object, not the number 1)
    for (const k of [...MATCH_ENDED_PUBLIC, ...MATCH_ENDED_PRIVATE]) full[k] = k === 'scores' ? [] : k === 'session' || k === 'tempo' ? {} : 1;
    full.type = 'match-ended';
    const out = passarPeloPortao(full, novoGate(), OWNER).msg;
    expect(Object.keys(out).sort()).toEqual([...MATCH_ENDED_PUBLIC].sort());
  });
});
