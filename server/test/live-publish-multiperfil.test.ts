// server/test/live-publish-multiperfil.test.ts
// The exit gate half of "one Owner, several Profiles": every confirmed profile is
// "the Owner" for the public mask and the `|me|` token; the publisher reads the list on EVERY message; a third party
// with the same nick (different id) is masked and never gets the reserved token.
import { describe, expect, it } from 'vitest';
import { SYNTHETIC_NAMES, type MaskOwner } from '../../shared/mask-names.js';
import { openDb } from '../src/db.js';
import { ownerProfiles, removeProfile } from '../src/owner.js';
import { criarPublisher, novoGate, passarPeloPortao, type Fita } from '../src/live-publish.js';

const A: MaskOwner = { primaryId: 'Steam|a|0', name: 'Alpha' };
const B: MaskOwner = { primaryId: 'Epic|b|0', name: 'Bravo' };
const B2: MaskOwner = { primaryId: 'Steam|b2|0', name: 'Bravo2' }; // a second STEAM profile
const T = { primaryId: 'PS4|t|0', name: 'Troll' };

const p = (primaryId: string, name: string): Record<string, unknown> => ({ primaryId, name, team: 0, score: 0, attacker: null });
const live = (players: Record<string, unknown>[], extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  type: 'live', phase: 'live', score: [0, 0], players, matchGoals: [], ...extra,
});
const names = (m: Record<string, unknown>): string[] => (m.players as { name: string }[]).map((x) => x.name);
const ids = (m: Record<string, unknown>): string[] => (m.players as { primaryId: string }[]).map((x) => x.primaryId);

function rig(initial: MaskOwner[]) {
  const lines: string[] = [];
  const fita: Fita = { linha: (x) => lines.push(x), fechar: () => {} };
  const state = { owners: initial, reads: 0, t: 1000 };
  const pub = criarPublisher({
    owner: () => {
      state.reads++;
      return state.owners;
    },
    fita,
    now: () => state.t,
  });
  const tape = () => lines.map((l) => (JSON.parse(l) as { msg: Record<string, unknown> }).msg);
  const send = (m: Record<string, unknown>) => {
    state.t += 300; // past the 250 ms live coalescing window
    pub.handle(m);
  };
  return { state, pub, tape, send };
}

describe('gate with two profiles', () => {
  it('10 — both profiles come out with the real name; a third with the same nick as one of them is masked, with no `|me|` token', () => {
    const impostor = { primaryId: 'PS4|imp|0', name: 'Alpha' };
    const owners = [A, B];
    const lv = passarPeloPortao(live([p(A.primaryId!, 'Alpha'), p(B.primaryId!, 'Bravo'), p(impostor.primaryId, 'Alpha')]), novoGate(), owners);
    expect(names(lv.msg).slice(0, 2)).toEqual(['Alpha', 'Bravo']);
    expect(names(lv.msg)[2]).not.toBe('Alpha');
    expect(SYNTHETIC_NAMES).toContain(names(lv.msg)[2]);
    expect(ids(lv.msg)[2]).not.toContain('|me|');
    expect(ids(lv.msg).slice(0, 2)).toEqual(['Steam|me|0', 'Epic|me|0']);

    const ledger = passarPeloPortao({ type: 'sfs-ledger', players: [p(B.primaryId!, 'Bravo'), p(impostor.primaryId, 'Alpha')] }, lv.gate, owners);
    expect(names(ledger.msg)[0]).toBe('Bravo');
    expect(names(ledger.msg)[1]).toBe(names(lv.msg)[2]); // same synthetic as in the live frame

    // 'count' = the REENCONTRO_ON_TAPE mode that publishes the card; the default ('none') drops the event and there is nothing to mask
    const reenc = passarPeloPortao({ type: 'reencontro', primaryId: impostor.primaryId, name: 'Alpha', encounters: 1, history: [] }, ledger.gate, owners, 'count');
    expect(reenc.msg.name).toBe(names(lv.msg)[2]);
    expect(String(reenc.msg.primaryId)).not.toContain('|me|');
    // and the second profile's reunion (a card for the Owner himself never happens, but the gate must not care)
    const own = passarPeloPortao({ type: 'reencontro', primaryId: B.primaryId, name: 'Bravo', encounters: 1, history: [] }, reenc.gate, owners, 'count');
    expect(own.msg.name).toBe('Bravo');
  });

  it('12 — empty list (zero state): everybody is masked and no `|me|` token exists', () => {
    const out = passarPeloPortao(live([p(A.primaryId!, 'Alpha'), p(B.primaryId!, 'Bravo')]), novoGate(), []).msg;
    expect(names(out).some((n) => n === 'Alpha' || n === 'Bravo')).toBe(false);
    expect(ids(out).some((i) => i.includes('|me|'))).toBe(false);
  });

  it('13 — two profiles of the SAME platform in the session: `Steam|me|0` and `Steam|me|1`, stable for the session', () => {
    let g = novoGate();
    const owners = [A, B2];
    const r1 = passarPeloPortao(live([p(A.primaryId!, 'Alpha')]), g, owners);
    g = r1.gate;
    expect(ids(r1.msg)).toEqual(['Steam|me|0']);
    const r2 = passarPeloPortao(live([p(B2.primaryId!, 'Bravo2'), p(A.primaryId!, 'Alpha')]), g, owners);
    expect(ids(r2.msg)).toEqual(['Steam|me|1', 'Steam|me|0']);
    const r3 = passarPeloPortao(live([p(B2.primaryId!, 'Bravo2')]), r2.gate, owners);
    expect(ids(r3.msg)).toEqual(['Steam|me|1']); // the token of a profile never changes mid-session
  });

  it('13 — a profile removed mid-session never keeps its `|me|` token: it becomes a third party with an `s` token', () => {
    let g = novoGate();
    g = passarPeloPortao(live([p(A.primaryId!, 'Alpha')]), g, [A, B2]).gate;
    const r = passarPeloPortao(live([p(A.primaryId!, 'Alpha')]), g, [B2]);
    expect(ids(r.msg)[0]).toMatch(/^Steam\|s\d+\|0$/);
    expect(names(r.msg)[0]).not.toBe('Alpha');
  });

  it('9 (addendum) — a synthetic name that equals the real name of an Owner profile is skipped (the site would relabel it as "You")', () => {
    const owner: MaskOwner = { primaryId: 'Steam|a|0', name: SYNTHETIC_NAMES[0] }; // the Owner is called "Halcyon"
    const out = passarPeloPortao(live([p('Epic|t1|0', 'T1'), p('Epic|t2|0', 'T2'), p(owner.primaryId!, owner.name!)]), novoGate(), owner).msg;
    expect(names(out)[0]).not.toBe(owner.name); // would have been the first synthetic
    expect(names(out)[2]).toBe(owner.name); // the Owner keeps his own
    expect(new Set(names(out)).size).toBe(3);
    // also the cycling fallback (a long tape: every free name taken) never hands out the Owner's nick
    let g = novoGate();
    const seen: string[] = [];
    for (let i = 0; i < 30; i++) {
      const r = passarPeloPortao(live([p(`Epic|n${i}|0`, `N${i}`)]), g, owner);
      g = r.gate;
      seen.push(names(r.msg)[0]);
    }
    expect(seen).not.toContain(owner.name);
  });
});

describe('a synthetic already handed out is withdrawn when it becomes the nick of an Owner profile', () => {
  it('third party got "Halcyon"; a profile called "Halcyon" is confirmed mid-session: from then on the third party wears another synthetic', () => {
    let g = novoGate();
    const first = passarPeloPortao(live([p(A.primaryId!, 'Alpha'), p(T.primaryId, T.name)]), g, [A]);
    g = first.gate;
    const given = names(first.msg)[1];
    expect(given).toBe(SYNTHETIC_NAMES[0]);
    const halcyon: MaskOwner = { primaryId: 'Epic|h|0', name: given };
    const owners = [A, halcyon];
    const second = passarPeloPortao(live([p(A.primaryId!, 'Alpha'), p(halcyon.primaryId!, given), p(T.primaryId, T.name)]), g, owners);
    g = second.gate;
    expect(names(second.msg)[1]).toBe(given); // the Owner's profile keeps its own nick
    expect(names(second.msg)[2]).not.toBe(given); // the third party does not
    expect(SYNTHETIC_NAMES).toContain(names(second.msg)[2]);
    // name-only events and later frames agree with the new synthetic, and it is stable
    const feed = passarPeloPortao({ type: 'feed', eventType: 'Goal', playerName: T.name }, g, owners);
    expect(feed.msg.playerName).toBe(names(second.msg)[2]);
    const third = passarPeloPortao(live([p(T.primaryId, T.name)]), feed.gate, owners);
    expect(names(third.msg)[0]).toBe(names(second.msg)[2]);
  });
});

describe('the publisher reads the Owner on every message', () => {
  it('11 — a profile removed between two messages: the second already masks it (live and name-only events)', () => {
    const { state, send, tape, pub } = rig([A, B]);
    send({ type: 'phase', phase: 'intro' }); // the cut
    send(live([p(A.primaryId!, 'Alpha'), p(B.primaryId!, 'Bravo')]));
    send({ type: 'feed', eventType: 'Goal', playerName: 'Bravo' });
    state.owners = [A]; // B removed
    send(live([p(A.primaryId!, 'Alpha'), p(B.primaryId!, 'Bravo')]));
    send({ type: 'feed', eventType: 'Goal', playerName: 'Bravo' });
    pub.fechar();
    const t = tape();
    expect(names(t[1])).toEqual(['Alpha', 'Bravo']);
    expect(t[2].playerName).toBe('Bravo');
    expect(names(t[3])[0]).toBe('Alpha');
    expect(names(t[3])[1]).not.toBe('Bravo');
    expect(ids(t[3])[1]).not.toContain('|me|');
    expect(t[4].playerName).not.toBe('Bravo');
    expect(t[4].playerName).toBe(names(t[3])[1]);
  });

  it('a profile ADDED mid-session is the Owner from the next message on', () => {
    const { state, send, tape } = rig([A]);
    send({ type: 'phase', phase: 'intro' });
    send(live([p(B.primaryId!, 'Bravo')]));
    state.owners = [A, B];
    send(live([p(B.primaryId!, 'Bravo')]));
    const t = tape();
    expect(names(t[1])[0]).not.toBe('Bravo');
    expect(names(t[2])[0]).toBe('Bravo');
    expect(ids(t[2])[0]).toBe('Epic|me|0');
  });

  it('a throw while reading the list fails closed: everybody masked, the message still flows', () => {
    const lines: string[] = [];
    const pub = criarPublisher({
      owner: () => {
        throw new Error('db busy');
      },
      fita: { linha: (x) => lines.push(x), fechar: () => {} },
    });
    pub.handle({ type: 'phase', phase: 'intro' });
    pub.handle(live([p(A.primaryId!, 'Alpha')]));
    const last = (JSON.parse(lines.at(-1)!) as { msg: Record<string, unknown> }).msg;
    expect(names(last)[0]).not.toBe('Alpha');
    expect(ids(last)[0]).not.toContain('|me|');
  });

  it('the list is read once per message that passes (coalesced `live` frames do not read it)', () => {
    const { state, pub } = rig([A]);
    state.t = 1000;
    pub.handle(live([p(A.primaryId!, 'Alpha')]));
    const r0 = state.reads;
    pub.handle(live([p(A.primaryId!, 'Alpha')])); // same instant: coalesced before the gate
    expect(state.reads).toBe(r0);
    pub.handle({ type: 'feed', eventType: 'Goal', playerName: 'Alpha' });
    expect(state.reads).toBe(r0 + 1);
  });

  it('15 — Owner profiles A (Steam) and B (Epic), session played with B: a third party called A scoring is masked; when A shows up by id, A passes', () => {
    const { send, tape } = rig([A, B]);
    send({ type: 'phase', phase: 'intro' });
    send(live([p(B.primaryId!, 'Bravo'), p('PS4|t|0', 'Alpha')])); // the third party is called "Alpha"
    send({ type: 'feed', eventType: 'Goal', playerName: 'Alpha' }); // name-only: A was NOT seen by id
    send({ type: 'goal', goal: { playerName: 'Alpha' }, history: [{ playerName: 'Alpha' }] });
    send(live([p(A.primaryId!, 'Alpha'), p(B.primaryId!, 'Bravo')])); // the Owner switched account: A seen by id now
    send({ type: 'feed', eventType: 'Goal', playerName: 'Alpha' });
    const t = tape();
    expect(names(t[1])[0]).toBe('Bravo');
    expect(names(t[1])[1]).not.toBe('Alpha');
    expect(t[2].playerName).toBe(names(t[1])[1]);
    expect((t[3].goal as { playerName: string }).playerName).toBe(names(t[1])[1]);
    expect(names(t[4])[0]).toBe('Alpha');
    expect(t[5].playerName).toBe('Alpha');
  });
});

describe('the wiring of index.ts: `() => ownerProfiles(db)` against a real database', () => {
  it('a profile removed through the owner API between two messages is masked on the tape from the next one', () => {
    const db = openDb(':memory:');
    for (const o of [A, B]) {
      db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES (?, ?, 1, 't', 't')").run(o.primaryId, o.name);
    }
    const lines: string[] = [];
    let t = 1000;
    const pub = criarPublisher({ owner: () => ownerProfiles(db), fita: { linha: (x) => lines.push(x), fechar: () => {} }, now: () => (t += 300) });
    pub.handle({ type: 'phase', phase: 'intro' });
    pub.handle(live([p(A.primaryId!, 'Alpha'), p(B.primaryId!, 'Bravo')]));
    expect(removeProfile(db, B.primaryId!)).toBe(true);
    pub.handle(live([p(A.primaryId!, 'Alpha'), p(B.primaryId!, 'Bravo')]));
    pub.handle({ type: 'feed', eventType: 'Goal', playerName: 'Bravo' });
    const tape = lines.map((l) => (JSON.parse(l) as { msg: Record<string, unknown> }).msg);
    expect(names(tape[1])).toEqual(['Alpha', 'Bravo']);
    expect(names(tape[2])[0]).toBe('Alpha');
    expect(names(tape[2])[1]).not.toBe('Bravo');
    expect(ids(tape[2])).toEqual(['Steam|me|0', expect.stringMatching(/^Epic\|s\d+\|0$/)]);
    expect(tape[3].playerName).toBe(names(tape[2])[1]);
    expect(JSON.stringify(tape.slice(2))).not.toContain('Bravo');
  });
});
