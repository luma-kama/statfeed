// server/test/mask-owners.test.ts
// The gate's privacy fix: a NAME alone never identifies the Owner. An
// event that only carries a name is the Owner's only if that profile was already seen BY ID in
// the session (`ownerSeen`). Plus: the list of profiles, the tape cut, the stale coalescing clock.
import { describe, expect, it } from 'vitest';
import { EMPTY_ROSTER, SYNTHETIC_NAMES, isOwner, maskNames, type MaskOwner } from '../../shared/mask-names.js';
import { criarPublisher, novoGate, passarPeloPortao, type Fita } from '../src/live-publish.js';

const STEAM: MaskOwner = { primaryId: 'Steam|y|0', name: 'N' };
const EPIC = { primaryId: 'Epic|x|0', name: 'N' };
const A: MaskOwner = { primaryId: 'Steam|a|0', name: 'A' };
const B: MaskOwner = { primaryId: 'Epic|b|0', name: 'B' };

const liveWith = (players: Record<string, unknown>[], extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  type: 'live', phase: 'live', score: [0, 0], players, matchGoals: [], ...extra,
});
const p = (primaryId: string, name: string): Record<string, unknown> => ({ primaryId, name, team: 0, score: 0 });

describe('isOwner: id decides when the event has one; a name alone needs the profile seen by id', () => {
  it('event with id: any profile of the list matches by id; same nick with another id does not', () => {
    expect(isOwner([A, B], 'Epic|b|0', 'whatever')).toBe(true);
    expect(isOwner([A, B], 'Steam|a|0', 'whatever')).toBe(true);
    expect(isOwner([A, B], 'Epic|troll|0', 'A')).toBe(false);
  });

  it('a single profile and a one-element list are the same', () => {
    expect(isOwner(A, 'Steam|a|0', 'A')).toBe(isOwner([A], 'Steam|a|0', 'A'));
  });

  it('`seen` omitted + Owner with an id + event without id -> false (fails closed)', () => {
    expect(isOwner(STEAM, null, 'N')).toBe(false);
    expect(isOwner(STEAM, undefined, 'N', [])).toBe(false);
    expect(isOwner([A, B], null, 'A')).toBe(false);
  });

  it('event without id: true only if the name is in `seen` AND still the name of a profile on the list', () => {
    expect(isOwner([A, B], null, 'B', ['B'])).toBe(true);
    expect(isOwner([A, B], null, 'A', ['B'])).toBe(false); // A was never seen by id
    expect(isOwner([A], null, 'B', ['B'])).toBe(false); // B left the list: `seen` alone is not enough
  });

  it('no id on the Owner side (the public page: ?me=<nick>): by name, as always; empty list: nobody', () => {
    expect(isOwner({ primaryId: null, name: 'N' }, 'Epic|x|0', 'N')).toBe(true);
    expect(isOwner({ primaryId: null, name: 'N' }, null, 'N')).toBe(true);
    expect(isOwner([], 'Steam|a|0', 'A', ['A'])).toBe(false);
  });
});

describe('the gate: the reproduction of the Owner nick leaking on an unknown account', () => {
  it('the Owner plays on an account the gate does not know (same nick): live masks it, and so does every name-only event after', () => {
    const synth = (m: Record<string, unknown>): unknown => m;
    let g = novoGate();
    const r1 = passarPeloPortao(liveWith([p(EPIC.primaryId, 'N')]), g, STEAM);
    g = r1.gate;
    const synthetic = (r1.msg.players as { name: string }[])[0].name;
    expect(synthetic).not.toBe('N');
    expect(SYNTHETIC_NAMES).toContain(synthetic);

    const feed = passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: 'N' }, g, STEAM);
    expect(feed.msg.playerName).toBe(synthetic);
    g = feed.gate;
    const goal = passarPeloPortao({ type: 'goal', goal: { playerName: 'N' }, history: [{ playerName: 'N' }] }, g, STEAM);
    expect((goal.msg.goal as { playerName: string }).playerName).toBe(synthetic);
    expect((goal.msg.history as { playerName: string }[])[0].playerName).toBe(synthetic);
    const ended = passarPeloPortao({ type: 'match-ended', scores: [{ name: 'N', team: 0 }] }, g, STEAM);
    expect((ended.msg.scores as { name: string }[])[0].name).toBe(synthetic);
    const l2 = passarPeloPortao(liveWith([p(EPIC.primaryId, 'N')], { lastGoal: { playerName: 'N' }, matchGoals: [{ playerName: 'N' }] }), g, STEAM);
    expect((l2.msg.lastGoal as { playerName: string }).playerName).toBe(synthetic);
    expect((l2.msg.matchGoals as { playerName: string }[])[0].playerName).toBe(synthetic);
    expect(JSON.stringify(synth(l2.msg))).not.toContain('"N"');
  });

  it('the positive pair: with the Owner seen by id in a live, the same name-only events come out as "N"', () => {
    let g = novoGate();
    g = passarPeloPortao(liveWith([p(STEAM.primaryId!, 'N')]), g, STEAM).gate;
    expect(passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: 'N' }, g, STEAM).msg.playerName).toBe('N');
    expect((passarPeloPortao({ type: 'goal', goal: { playerName: 'N' } }, g, STEAM).msg.goal as { playerName: string }).playerName).toBe('N');
    expect((passarPeloPortao({ type: 'match-ended', scores: [{ name: 'N', team: 0 }] }, g, STEAM).msg.scores as { name: string }[])[0].name).toBe('N');
  });

  it('two profiles, only B seen by id: a feed with "A" is masked', () => {
    let g = novoGate();
    g = passarPeloPortao(liveWith([p(B.primaryId!, 'B')]), g, [A, B]).gate;
    const out = passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: 'A' }, g, [A, B]).msg;
    expect(out.playerName).not.toBe('A');
    expect(passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: 'B' }, g, [A, B]).msg.playerName).toBe('B');
  });

  it('same frame: the first live carries the Owner by id and, together, lastGoal/matchGoals/attacker with his name -> all in the clear', () => {
    const msg = liveWith(
      [{ ...p(STEAM.primaryId!, 'N'), attacker: null }, { ...p('Epic|t|0', 'T'), attacker: 'N' }],
      { lastGoal: { playerName: 'N' }, matchGoals: [{ playerName: 'N' }] },
    );
    const out = passarPeloPortao(msg, novoGate(), STEAM).msg;
    expect((out.lastGoal as { playerName: string }).playerName).toBe('N');
    expect((out.matchGoals as { playerName: string }[])[0].playerName).toBe('N');
    expect((out.players as { attacker: string | null }[])[1].attacker).toBe('N');
  });

  it('removing a profile: the name leaves the list, so name-only events are masked at once even though `ownerSeen` still has it', () => {
    let g = novoGate();
    g = passarPeloPortao(liveWith([p(B.primaryId!, 'B')]), g, [A, B]).gate;
    expect(passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: 'B' }, g, [A, B]).msg.playerName).toBe('B');
    expect(passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: 'B' }, g, [A]).msg.playerName).not.toBe('B');
  });

  it('state zero (empty list): everybody is masked', () => {
    const out = passarPeloPortao(liveWith([p('Steam|a|0', 'A')]), novoGate(), []).msg;
    expect((out.players as { name: string }[])[0].name).not.toBe('A');
  });

  it('sfs-ledger carries ids and also feeds the memory', () => {
    const r = maskNames({ type: 'sfs-ledger', players: [{ primaryId: STEAM.primaryId, name: 'N' }] }, EMPTY_ROSTER, STEAM);
    expect(r.roster.ownerSeen).toEqual(['N']);
    const f = maskNames({ type: 'feed', playerName: 'N' }, r.roster, STEAM);
    expect((f.msg as { playerName: string }).playerName).toBe('N');
  });

  it('`previous_names` never enter: an old nick (not the profile\'s current name) is a third party', () => {
    let g = novoGate();
    g = passarPeloPortao(liveWith([p(A.primaryId!, 'A')]), g, [A]).gate;
    expect(passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: 'OldNick' }, g, [A]).msg.playerName).not.toBe('OldNick');
  });
});

describe('the tape cut zeroes the memory of the Owner seen by id and the live coalescing clock', () => {
  const mk = (): { fita: Fita & { lines: string[] }; t: { v: number } } => {
    const lines: string[] = [];
    return { fita: { lines, linha: (x) => lines.push(x), fechar: () => {} }, t: { v: 1000 } };
  };
  const msgs = (f: { lines: string[] }): Record<string, unknown>[] => f.lines.map((l) => (JSON.parse(l) as { msg: Record<string, unknown> }).msg);

  it('Owner seen by id BEFORE the cut and absent after: a name-only event right after the cut is masked on the tape', () => {
    const { fita, t } = mk();
    const pub = criarPublisher({ owner: STEAM, fita, now: () => t.v });
    pub.handle(liveWith([p(STEAM.primaryId!, 'N')])); // before the cut: not recorded, but the gate learns it
    t.v += 10;
    pub.handle({ type: 'phase', phase: 'intro' }); // the cut
    t.v += 10;
    pub.handle({ type: 'feed', eventType: 'Goal', playerName: 'N' });
    const out = msgs(fita);
    const feed = out.find((m) => m.type === 'feed')!;
    expect(feed.playerName).not.toBe('N');
  });

  it('after the cut a `live` is NOT dropped by the 250 ms clock of the pre-cut live, so the Owner is seen again before his name-only events', () => {
    const { fita, t } = mk();
    const pub = criarPublisher({ owner: STEAM, fita, now: () => t.v });
    pub.handle(liveWith([p(STEAM.primaryId!, 'N')])); // ultimoLive = 1000
    t.v += 50; // 50 ms later: inside the coalescing window
    pub.handle({ type: 'phase', phase: 'intro' }); // the cut
    t.v += 20;
    pub.handle(liveWith([p(STEAM.primaryId!, 'N')])); // 70 ms after the pre-cut live: used to be dropped
    pub.handle({ type: 'feed', eventType: 'Goal', playerName: 'N' });
    const out = msgs(fita);
    expect(out.some((m) => m.type === 'live')).toBe(true);
    expect(out.find((m) => m.type === 'feed')!.playerName).toBe('N');
  });
});

describe('adendo 1 — an intro frame that carries the Owner by NAME ONLY, right after the tape cut', () => {
  // The lobby/intro frames can list players with a Name and no PrimaryId (recorder.ts: "lobby/intro sends an
  // object with just a Name"). Cost of the rule, declared: until the frame that carries the Owner's id arrives, he
  // comes out as a synthetic name; from that frame on, in the clear. Measured on the corpus (654 cuts, 219 raws):
  // the Owner is never name-only in an intro frame, and his id shows up after a median of 7 UpdateStates (p90 15,
  // max 38; ~30 Hz) — and no name-only event of his can exist before the first kickoff.
  it('masked while he is name-only, in the clear as soon as a live frame carries his id; the same name in the feed follows', () => {
    const { fita, t } = (() => {
      const lines: string[] = [];
      return { fita: { lines, linha: (x: string) => lines.push(x), fechar: () => {} } as Fita & { lines: string[] }, t: { v: 1000 } };
    })();
    const pub = criarPublisher({ owner: STEAM, fita, now: () => t.v });
    pub.handle({ type: 'phase', phase: 'intro' }); // the cut
    t.v += 300;
    pub.handle(liveWith([{ name: 'N', team: 0, score: 0 }])); // name only, no id
    t.v += 300;
    pub.handle({ type: 'feed', eventType: 'Goal', playerName: 'N' }); // still not seen by id
    t.v += 300;
    pub.handle(liveWith([p(STEAM.primaryId!, 'N')])); // his id arrives
    t.v += 10;
    pub.handle({ type: 'feed', eventType: 'Goal', playerName: 'N' });
    const out = fita.lines.map((l) => (JSON.parse(l) as { msg: Record<string, unknown> }).msg);
    const lives = out.filter((m) => m.type === 'live');
    const feeds = out.filter((m) => m.type === 'feed');
    expect((lives[0].players as { name: string }[])[0].name).not.toBe('N');
    expect(SYNTHETIC_NAMES).toContain((lives[0].players as { name: string }[])[0].name);
    expect(feeds[0].playerName).not.toBe('N');
    expect((lives[1].players as { name: string }[])[0].name).toBe('N');
    expect(feeds[1].playerName).toBe('N');
  });
});
