// server/test/live-publish-plataforma.test.ts
// Three things about the publication gate that the main test file only touches in passing:
//  1. the token carries a platform ONLY from a closed list; anything else is `Player`;
//  2. the list of containers the mask walks and the one the gate cleans before masking are the same list;
//  3. what a recording that starts in the middle of a connection carries from before its first cut (measured,
//     pinned as it is today).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  criarPublisher,
  KNOWN_PLATFORMS,
  novoGate,
  OBJECT_LISTS,
  passarPeloPortao,
  type Fita,
} from '../src/live-publish.js';
import { EMPTY_ROSTER, MASKED_LISTS, maskNames, SYNTHETIC_NAMES, type MaskOwners } from '../../shared/mask-names.js';

const OWNER = [{ primaryId: 'Steam|10000000000000000|0', name: 'diegoplays' }];

const liveWith = (players: Record<string, unknown>[], extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  type: 'live',
  phase: 'live',
  score: [0, 0],
  players,
  teams: [],
  matchGoals: [],
  ...extra,
});
const player = (primaryId: unknown, name: string): Record<string, unknown> => ({ primaryId, name, team: 0, score: 1 });

/** The token the gate gives to a third party whose real id is `id` (a fresh gate each time). */
const thirdPartyToken = (id: string): string => {
  const { msg } = passarPeloPortao(liveWith([player(id, 'someone')]), novoGate(), OWNER);
  return (msg.players as { primaryId: string }[])[0].primaryId;
};
/** The token the gate gives to the Owner's profile whose real id is `id`. */
const ownerToken = (id: string): string => {
  const { msg } = passarPeloPortao(liveWith([player(id, 'diegoplays')]), novoGate(), [{ primaryId: id, name: 'diegoplays' }]);
  return (msg.players as { primaryId: string }[])[0].primaryId;
};

describe('the token carries a platform only from the closed list', () => {
  it('the closed list is exactly these six names (see KNOWN_PLATFORMS for where each comes from)', () => {
    expect([...KNOWN_PLATFORMS].sort()).toEqual(['Epic', 'PS4', 'PS5', 'Steam', 'Switch', 'XboxOne']);
  });

  it.each(KNOWN_PLATFORMS.map((p) => [p]))('%s survives, for a third party and for the Owner', (p) => {
    expect(thirdPartyToken(`${p}|123456|0`)).toBe(`${p}|s1|0`);
    expect(ownerToken(`${p}|123456|0`)).toBe(`${p}|me|0`);
  });

  const MALFORMED: [string, string][] = [
    ['a nick in the platform slot', 'Nick|1|0'],
    ['lower case', 'steam|1|0'],
    ['upper case', 'STEAM|1|0'],
    ['leading space', ' Steam|1|0'],
    ['trailing space', 'Steam |1|0'],
    ['empty platform', '|1|0'],
    ['empty id', ''],
    ['no separator', 'semSeparador'],
    ['a thousand characters', `${'A'.repeat(1000)}|1|0`],
    ['a line break inside', 'Ste\nam|1|0'],
    ['a platform that is a prefix of a known one', 'Ste|1|0'],
    ['a known platform with a suffix', 'SteamX|1|0'],
    ['a known platform with a suffix and no separator', 'SteamX'],
    ['a known platform alone, no separator', 'Steam'],
    ['a platform the repo has no evidence of', 'PsyNet|1|0'],
  ];
  it.each(MALFORMED)('%s becomes `Player`, for a third party and for the Owner', (_nome, id) => {
    expect(thirdPartyToken(id)).toBe('Player|s1|0');
    expect(ownerToken(id)).toBe('Player|me|0');
  });

  it('nothing of a malformed prefix reaches the output', () => {
    const { msg } = passarPeloPortao(liveWith([player('Nick|1|0', 'x'), player('Ste\nam|2|0', 'y')]), novoGate(), OWNER);
    const serialized = JSON.stringify(msg);
    expect(serialized).not.toContain('Nick');
    expect(serialized).not.toContain('Ste\\nam');
  });

  it('two different malformed ids never share a token (the counter keeps running for `Player`)', () => {
    const { msg } = passarPeloPortao(liveWith([player('Nick|1|0', 'a'), player('Other|2|0', 'b'), player('Nick|1|0', 'a')]), novoGate(), OWNER);
    const ids = (msg.players as { primaryId: string }[]).map((p) => p.primaryId);
    expect(ids).toEqual(['Player|s1|0', 'Player|s2|0', 'Player|s1|0']);
  });

  it('two Owner profiles that fall under `Player` get distinct tokens', () => {
    const owners = [
      { primaryId: 'Nick|1|0', name: 'a' },
      { primaryId: 'Other|2|0', name: 'b' },
    ];
    const { msg } = passarPeloPortao(liveWith([player('Nick|1|0', 'a'), player('Other|2|0', 'b')]), novoGate(), owners);
    expect((msg.players as { primaryId: string }[]).map((p) => p.primaryId)).toEqual(['Player|me|0', 'Player|me|1']);
  });
});

describe('one list of containers for the mask and the gate', () => {
  const maskSource = readFileSync(fileURLToPath(new URL('../../shared/mask-names.ts', import.meta.url)), 'utf8');

  // TypeScript forces every `m.<key>` the mask reads to be a member of `MsgMascaravel`; its `ComNome[]` members are
  // the lists of objects the mask can walk, however it walks them (`.map`, `for...of`, a helper).
  it('the list members of the mask\'s message interface are exactly the lists in MASKED_LISTS', () => {
    const body = /interface MsgMascaravel[^{]*\{([\s\S]*?)\n\}/.exec(maskSource)![1];
    const members = [...body.matchAll(/^\s+(\w+)\?: ComNome\[\];/gm)].map((x) => x[1]);
    expect(members.sort()).toEqual([...new Set(Object.values(MASKED_LISTS).flat())].sort());
  });

  it('the exported lists cannot be extended by another module', () => {
    expect(Object.isFrozen(KNOWN_PLATFORMS)).toBe(true);
    expect(Object.isFrozen(OBJECT_LISTS)).toBe(true);
    expect(Object.isFrozen(MASKED_LISTS)).toBe(true);
    for (const l of Object.values(MASKED_LISTS)) expect(Object.isFrozen(l)).toBe(true);
  });

  it('the gate cleans every declared list before masking (OBJECT_LISTS is built from MASKED_LISTS)', () => {
    for (const k of Object.values(MASKED_LISTS).flat()) expect(OBJECT_LISTS).toContain(k);
  });

  const WITH_NAME = (k: string): Record<string, unknown> =>
    k === 'scores' ? { name: 'real-nick', score: 1 } : k === 'players' ? { primaryId: 'Epic|1|0', name: 'real-nick' } : { playerName: 'real-nick' };

  // spelled out here ON PURPOSE: a loop over MASKED_LISTS would stop covering a list the moment it left the table
  const WALKED: Record<string, string[]> = {
    live: ['players', 'matchGoals'],
    goal: ['history'],
    'match-ended': ['scores'],
    'sfs-ledger': ['players'],
  };
  for (const [kind, lists] of Object.entries(WALKED)) {
    for (const list of lists) {
      it(`a \`null\` item in \`${kind}.${list}\` does not make the message vanish, and the real name never leaves`, () => {
        const msg: Record<string, unknown> = { type: kind, [list]: [null, 7, WITH_NAME(list)] };
        if (kind === 'live') msg.phase = 'live';
        if (kind === 'sfs-ledger') msg.matchId = 1;
        const r = passarPeloPortao(msg, novoGate(), OWNER);
        expect(r.publish).toBe(true);
        expect(JSON.stringify(r.msg)).not.toContain('real-nick');
        // the legitimate item survived, masked: one item on the list, carrying a synthetic name
        const kept = r.msg[list] as Record<string, unknown>[];
        expect(kept).toHaveLength(1);
        expect(SYNTHETIC_NAMES).toContain((kept[0].name ?? kept[0].playerName) as string);
      });
    }
  }
});

describe('a recording that starts in the middle of a connection (what the gate carries from before the first cut)', () => {
  const makePublisher = () => {
    const lines: string[] = [];
    const tape: Fita = { linha: (x) => lines.push(x), fechar: () => {} };
    const t = { v: 1000 };
    const publisher = criarPublisher({ owner: OWNER, fita: tape, now: () => t.v });
    const send = (m: Record<string, unknown>): void => {
      t.v += 1000; // clear of the 250 ms live clock
      publisher.handle(m);
    };
    const recorded = (): Record<string, unknown>[] => lines.map((l) => (JSON.parse(l) as { msg: Record<string, unknown> }).msg);
    return { send, recorded };
  };
  const ids = (m: Record<string, unknown>): string[] => (m.players as { primaryId: string }[]).map((p) => p.primaryId);
  const names = (m: Record<string, unknown>): string[] => (m.players as { name: string }[]).map((p) => p.name);
  const ledger = (matchId: number, players: Record<string, unknown>[]): Record<string, unknown> => ({ type: 'sfs-ledger', matchId, players });

  it('tokens and synthetic names handed out before the cut CONTINUE; ledger ordinals restart', () => {
    const { send, recorded } = makePublisher();
    // before the cut: two third parties are seen (not recorded), and a ledger of row 900 (ordinal 1, not recorded)
    send(liveWith([player('Epic|a|0', 'A'), player('PS4|b|0', 'B')]));
    send(ledger(900, [{ primaryId: 'Epic|a|0', name: 'A' }]));
    // the cut, then a new third party C, plus A again
    send({ type: 'phase', phase: 'intro' });
    send(liveWith([player('Epic|a|0', 'A'), player('Xbox|c|0', 'C'), player('XboxOne|d|0', 'D')]));
    send(ledger(901, [{ primaryId: 'Epic|a|0', name: 'A' }]));
    const taped = recorded();
    const first = taped.find((m) => m.type === 'live')!;

    // numbering: A was already s1 and B s2 before the cut, so the first NEW face on the tape is s3
    expect(ids(first)).toEqual(['Epic|s1|0', 'Player|s3|0', 'XboxOne|s4|0']);
    // names: the roster went on from the third synthetic name, never from the first
    const [nA, nC, nD] = names(first);
    expect(new Set([nA, nC, nD]).size).toBe(3);
    for (const n of [nA, nC, nD]) expect(SYNTHETIC_NAMES).toContain(n);
    const { send: send2, recorded: recorded2 } = makePublisher();
    send2({ type: 'phase', phase: 'intro' });
    send2(liveWith([player('Epic|a|0', 'A'), player('Xbox|c|0', 'C'), player('XboxOne|d|0', 'D')]));
    const fresh = recorded2().find((m) => m.type === 'live')!;
    // same ids on a fresh gate: tokens start at s1 (no earlier faces), and the names start at the head of the list
    expect(ids(fresh)).toEqual(['Epic|s1|0', 'Player|s2|0', 'XboxOne|s3|0']);
    expect(names(fresh)[0]).toBe(SYNTHETIC_NAMES[0]);
    expect(names(fresh)[1]).toBe(SYNTHETIC_NAMES[1]);
    expect(nA).toBe(SYNTHETIC_NAMES[0]); // A was the first face seen
    expect(nC).toBe(SYNTHETIC_NAMES[2]); // C is the THIRD name handed out, not the second
    expect(nD).toBe(SYNTHETIC_NAMES[3]);
    // ordinals: the ledger of row 900 took ordinal 1 BEFORE the cut and was wiped by it, so row 901 is ordinal 1 on tape
    const ledgerOnTape = taped.find((m) => m.type === 'sfs-ledger')!;
    expect(ledgerOnTape.matchId).toBe(1);
  });

  it('two publishers (two connections) of the same process share nothing: the same ids get the same numbers again', () => {
    const recordRun = (): string[] => {
      const { send, recorded } = makePublisher();
      send({ type: 'phase', phase: 'intro' });
      send(liveWith([player('Epic|a|0', 'A'), player('PS4|b|0', 'B')]));
      return ids(recorded().find((m) => m.type === 'live')!);
    };
    expect(recordRun()).toEqual(recordRun());
    expect(recordRun()).toEqual(['Epic|s1|0', 'PS4|s2|0']);
  });
});

// A nick or an id that spells a key every object inherits must be a name like any other.
describe('names and ids that spell an inherited object key', () => {
  const INHERITED = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'];
  const emptyOwner: MaskOwners = [];

  describe.each(INHERITED)('%s', (word) => {
    it('as a nick: the mask hands out a synthetic name, in `live` and in a name-only `feed`', () => {
      const a = maskNames(liveWith([player('Epic|1|0', word)]) as { type: string }, EMPTY_ROSTER, emptyOwner);
      const synthetic = ((a.msg as unknown as { players: { name: string }[] }).players)[0].name;
      expect(SYNTHETIC_NAMES).toContain(synthetic);
      const b = maskNames({ type: 'feed', eventType: 'Goal', playerName: word }, a.roster, emptyOwner);
      expect((b.msg as { playerName: string }).playerName).toBe(synthetic); // the same person keeps the same name
    });

    it('as a nick: the gate gives a synthetic name and a token, and the real nick never leaves', () => {
      const r = passarPeloPortao(liveWith([player('Epic|1|0', word)]), novoGate(), OWNER);
      const p = (r.msg.players as { name: string; primaryId: string }[])[0];
      expect(SYNTHETIC_NAMES).toContain(p.name);
      expect(p.primaryId).toBe('Epic|s1|0');
      expect(JSON.stringify(r.msg)).not.toContain(word);
      const f = passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: word }, r.gate, OWNER);
      expect(f.publish).toBe(true);
      expect((f.msg as { playerName: string }).playerName).toBe(p.name);
    });

    it('as a WHOLE id with a null name: the player keeps a token (`Player`), never an inherited value', () => {
      const r = passarPeloPortao(liveWith([{ primaryId: word, name: null, team: 0 }]), novoGate(), OWNER);
      expect((r.msg.players as { primaryId: string }[])[0].primaryId).toBe('Player|s1|0');
      const m = maskNames(liveWith([{ primaryId: word, name: 'someone', team: 0 }]) as { type: string }, EMPTY_ROSTER, emptyOwner);
      expect(SYNTHETIC_NAMES).toContain((m.msg as unknown as { players: { name: string }[] }).players[0].name);
    });

    it('as the Owner\'s own nick: the real name stays, and the id becomes `<platform>|me|0`', () => {
      const dono = [{ primaryId: 'Steam|1|0', name: word }];
      const r = passarPeloPortao(liveWith([player('Steam|1|0', word), player('Epic|2|0', 'rival')]), novoGate(), dono);
      const ps = r.msg.players as { name: string; primaryId: string }[];
      expect(ps[0]).toMatchObject({ name: word, primaryId: 'Steam|me|0' });
      expect(SYNTHETIC_NAMES).toContain(ps[1].name);
    });

    it('as the WHOLE id of an Owner profile: the token is `Player|me|0`, never an inherited value', () => {
      const r = passarPeloPortao(liveWith([player(word, 'diegoplays')]), novoGate(), [{ primaryId: word, name: 'diegoplays' }]);
      expect((r.msg.players as { primaryId: string }[])[0].primaryId).toBe('Player|me|0');
    });

    it('in the publisher, all five `live` frames of a match with that nick reach the tape', () => {
      const lines: string[] = [];
      const t = { v: 1000 };
      const publisher = criarPublisher({ owner: OWNER, fita: { linha: (x) => lines.push(x), fechar: () => {} }, now: () => t.v });
      const frames = [{ type: 'phase', phase: 'intro' }, ...[0, 1, 2, 3, 4].map((i) => liveWith([player('Epic|1|0', word)], { score: [i, 0] }))];
      for (const m of frames) {
        t.v += 1000;
        publisher.handle(m);
      }
      const taped = lines.map((l) => (JSON.parse(l) as { msg: { type: string } }).msg);
      expect(taped.filter((m) => m.type === 'live')).toHaveLength(5);
    });
  });

  it('two players with different inherited names in one match get different names and tokens, stable across frames', () => {
    const g0 = novoGate();
    const a = passarPeloPortao(liveWith([player('Epic|1|0', 'constructor'), player('PS4|2|0', 'toString')]), g0, OWNER);
    const b = passarPeloPortao(liveWith([player('PS4|2|0', 'toString'), player('Epic|1|0', 'constructor')]), a.gate, OWNER);
    const first = a.msg.players as { name: string; primaryId: string }[];
    const second = b.msg.players as { name: string; primaryId: string }[];
    expect(first[0].name).not.toBe(first[1].name);
    expect(first.map((p) => p.primaryId)).toEqual(['Epic|s1|0', 'PS4|s2|0']);
    expect(second[0]).toEqual(first[1]);
    expect(second[1]).toEqual(first[0]);
  });

  it('the roster stores the name as an own key, so a later lookup does not depend on the prototype', () => {
    const r = maskNames(liveWith([player('Epic|1|0', '__proto__')]) as { type: string }, EMPTY_ROSTER, emptyOwner).roster;
    expect(Object.hasOwn(r.byName, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(r.byName)).toBe(Object.prototype);
  });
});

describe('ledger lines that are not objects', () => {
  it('a `null` or scalar in `players[].linhas[]` is dropped: the ledger still leaves and no line becomes `{}`', () => {
    const msg = {
      type: 'sfs-ledger',
      matchId: 42,
      players: [{ primaryId: 'Epic|1|0', name: 'x', team: 0, nota: 6, linhas: [null, 7, 'x', { gameTime: 200, overtime: false, type: 'Goal', peso: 1.4, nota: 6.8, id: 900 }] }],
    };
    const r = passarPeloPortao(msg, novoGate(), OWNER);
    expect(r.publish).toBe(true);
    const lines = (r.msg.players as { linhas: Record<string, unknown>[] }[])[0].linhas;
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ type: 'Goal', id: 1 });
  });
});

describe('a second cut inside a recording', () => {
  it('does not renumber anyone: the same name and token from start to finish', () => {
    const lines: string[] = [];
    const t = { v: 1000 };
    const publisher = criarPublisher({ owner: OWNER, fita: { linha: (x) => lines.push(x), fechar: () => {} }, now: () => t.v });
    const send = (m: Record<string, unknown>): void => {
      t.v += 1000;
      publisher.handle(m);
    };
    send({ type: 'phase', phase: 'intro' });
    send(liveWith([player('Epic|a|0', 'A'), player('PS4|b|0', 'B')]));
    send({ type: 'phase', phase: 'intro' }); // the next match of the same recording
    send(liveWith([player('PS4|b|0', 'B'), player('Epic|a|0', 'A')]));
    const taped = lines.map((l) => (JSON.parse(l) as { msg: Record<string, unknown> }).msg).filter((m) => m.type === 'live');
    const [one, two] = taped.map((m) => m.players as { name: string; primaryId: string }[]);
    expect(two[0]).toEqual(one[1]);
    expect(two[1]).toEqual(one[0]);
  });
});
