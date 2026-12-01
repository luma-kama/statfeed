// server/test/owner.test.ts
// The Owner rule (server/src/owner.ts): one Owner, several Profiles, ONE titular per match.
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import {
  OWNER_MATCH_CTE,
  addProfile,
  dismissCandidate,
  fillMissingResults,
  ownerCandidates,
  ownerInMatch,
  ownerMe,
  ownerProfiles,
  ownerResult,
  removeProfile,
  setSuggestions,
} from '../src/owner.js';

let seq = 0;

/** Test world: players by key; matches added with explicit rosters. */
class World {
  db: Db = openDb(':memory:');
  ids = new Map<string, number>();
  constructor() {
    this.db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  }
  player(key: string, opts: { name?: string; isMe?: boolean; previous?: string[]; lastSeen?: string } = {}): number {
    const r = this.db
      .prepare('INSERT INTO players (primary_id, name, previous_names, is_me, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?)')
      .run(`P|${key}|0`, opts.name ?? key, JSON.stringify(opts.previous ?? []), opts.isMe ? 1 : 0, 't', opts.lastSeen ?? `2026-10-01T00:00:${String(this.ids.size).padStart(2, '0')}Z`);
    this.ids.set(key, Number(r.lastInsertRowid));
    return Number(r.lastInsertRowid);
  }
  pid = (key: string): string => `P|${key}|0`;
  match(roster: Record<string, 0 | 1>, o: { t0?: number; t1?: number; result?: string | null; reason?: string | null; ended?: boolean; guid?: boolean; minutes?: number } = {}): number {
    seq += 1;
    const start = new Date(Date.UTC(2026, 9, 1, 0, 0, 0) + seq * 3600_000);
    const end = new Date(start.getTime() + (o.minutes ?? 5) * 60_000);
    const r = this.db
      .prepare('INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score, result, ended_reason) VALUES (?, 1, ?, ?, ?, ?, ?, ?)')
      .run(o.guid === false ? null : `g${seq}`, start.toISOString(), o.ended === false ? null : end.toISOString(), o.t0 ?? 3, o.t1 ?? 1, o.result ?? null, o.reason === undefined ? 'ended' : o.reason);
    const id = Number(r.lastInsertRowid);
    for (const [k, team] of Object.entries(roster)) {
      this.db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, ?)').run(id, this.ids.get(k), team);
    }
    return id;
  }
  result = (id: number): string | null => (this.db.prepare('SELECT result FROM matches WHERE id = ?').get(id) as { result: string | null }).result;
}

describe('ownerProfiles / ownerInMatch / OWNER_MATCH_CTE: the titular', () => {
  it('lists profiles oldest first and picks the SMALLEST id as the titular of a match', () => {
    const w = new World();
    w.player('b', { isMe: true }); // id 1
    w.player('a', { isMe: true }); // id 2
    w.player('x');
    expect(ownerProfiles(w.db).map((p) => p.primaryId)).toEqual([w.pid('b'), w.pid('a')]);
    const m = w.match({ a: 0, b: 1, x: 1 });
    const t = ownerInMatch(w.db, m)!;
    expect(t.primaryId).toBe(w.pid('b'));
    expect(t.team).toBe(1);
  });

  it('OWNER_MATCH_CTE gives ONE row per match with a confirmed profile (the titular) and none for orphans', () => {
    const w = new World();
    w.player('a', { isMe: true });
    w.player('b', { isMe: true });
    w.player('x');
    const both = w.match({ a: 0, b: 1 });
    const onlyB = w.match({ b: 0, x: 1 });
    const orphan = w.match({ x: 0 });
    const rows = w.db.prepare(`WITH ${OWNER_MATCH_CTE} SELECT match_id AS m, player_id AS p FROM owner_match ORDER BY match_id`).all() as { m: number; p: number }[];
    expect(rows).toEqual([
      { m: both, p: w.ids.get('a') },
      { m: onlyB, p: w.ids.get('b') },
    ]);
    expect(rows.find((r) => r.m === orphan)).toBeUndefined();
    expect(ownerInMatch(w.db, orphan)).toBeUndefined();
  });

  it('zero state: no profiles, nobody is the Owner anywhere', () => {
    const w = new World();
    w.player('x');
    const m = w.match({ x: 0 });
    expect(ownerProfiles(w.db)).toEqual([]);
    expect(ownerInMatch(w.db, m)).toBeUndefined();
    expect(ownerResult(w.db, m, 3, 1)).toBeNull();
  });
});

describe('ownerResult: W/L from the titular and the score', () => {
  it('derives win/loss by the titular, null on a draw, and for opposite teams the titular wins the argument', () => {
    const w = new World();
    w.player('a', { isMe: true });
    w.player('b', { isMe: true });
    w.player('x');
    const m = w.match({ a: 0, b: 1 }, { t0: 2, t1: 5 }); // titular a (team 0) lost
    expect(ownerResult(w.db, m, 2, 5)).toBe('loss');
    expect(ownerResult(w.db, m, 5, 2)).toBe('win');
    expect(ownerResult(w.db, m, 3, 3)).toBeNull();
    // with the titular removed, the other profile becomes the titular: the reading flips
    removeProfile(w.db, w.pid('a'));
    expect(ownerResult(w.db, m, 2, 5)).toBe('win');
  });
});

describe('fillMissingResults', () => {
  it('fills null result on ended/forfeit matches of THAT profile; draws, abandoned, open and legacy stay; never rewrites', () => {
    const w = new World();
    w.player('a', { isMe: true });
    w.player('e'); // the second account
    const win = w.match({ e: 0 }, { t0: 2, t1: 0 });
    const loss = w.match({ e: 1 }, { t0: 2, t1: 0 });
    const forfeit = w.match({ e: 0 }, { t0: 0, t1: 1, reason: 'forfeit' });
    const draw = w.match({ e: 0 }, { t0: 1, t1: 1 });
    const abandoned = w.match({ e: 0 }, { t0: 1, t1: 0, reason: 'abandoned' }); // decided score: only the reason keeps it out
    const open = w.match({ e: 0 }, { ended: false, reason: null });
    const legacy = w.match({ e: 0 }, { reason: null });
    const already = w.match({ e: 0 }, { t0: 0, t1: 4, result: 'win' }); // stored orientation is never touched
    const mine = w.match({ a: 0 }, { t0: 3, t1: 0 }); // another profile's null result: out of scope
    // the profile is added (marked) BY HAND here, to test the fill alone
    w.db.prepare('UPDATE players SET is_me = 1 WHERE id = ?').run(w.ids.get('e'));
    expect(fillMissingResults(w.db, w.ids.get('e')!)).toBe(3);
    expect(w.result(win)).toBe('win');
    expect(w.result(loss)).toBe('loss');
    expect(w.result(forfeit)).toBe('loss');
    for (const m of [draw, abandoned, open, legacy]) expect(w.result(m)).toBeNull();
    expect(w.result(already)).toBe('win');
    expect(w.result(mine)).toBeNull();
    expect(fillMissingResults(w.db, w.ids.get('e')!)).toBe(0); // idempotent
  });
});

describe('addProfile / removeProfile / dismissCandidate', () => {
  it('ADDS (never replaces), is idempotent, and fills results', () => {
    const w = new World();
    w.player('a', { isMe: true });
    w.player('e');
    const m = w.match({ e: 0 }, { t0: 2, t1: 0 });
    expect(addProfile(w.db, w.pid('e'))).toEqual({ status: 'ok', resultsFilled: 1 });
    expect(ownerProfiles(w.db).map((p) => p.primaryId)).toEqual([w.pid('a'), w.pid('e')]);
    expect(w.result(m)).toBe('win');
    const writes = (): number => (w.db.prepare('SELECT total_changes() AS n').get() as { n: number }).n;
    // a profile confirmed BEFORE the fill existed has a null result on an ended match: repeating the add fills it
    // (idempotent in STATE: the call after that fills 0 and writes nothing)
    const late = w.match({ e: 0 }, { t0: 5, t1: 0 });
    expect(addProfile(w.db, w.pid('e'))).toEqual({ status: 'ok', resultsFilled: 1 });
    expect(w.result(late)).toBe('win');
    const before = writes();
    expect(addProfile(w.db, w.pid('e'))).toEqual({ status: 'ok', resultsFilled: 0 });
    expect(writes()).toBe(before);
    expect(ownerProfiles(w.db)).toHaveLength(2);
    expect(addProfile(w.db, 'P|ghost|0')).toEqual({ status: 'not_found' });
  });

  it('a profile that shared a match with a confirmed one needs confirm; once added, repeating WITHOUT confirm is 200 (idempotency comes before the guard)', () => {
    const w = new World();
    w.player('a', { isMe: true });
    w.player('c');
    w.match({ a: 0, c: 1 });
    expect(addProfile(w.db, w.pid('c'))).toEqual({ status: 'shares_matches', matches: 1 });
    expect(ownerProfiles(w.db)).toHaveLength(1);
    expect(addProfile(w.db, w.pid('c'), true).status).toBe('ok');
    expect(addProfile(w.db, w.pid('c')).status).toBe('ok'); // c now shares with a confirmed profile BY DEFINITION
    expect(addProfile(w.db, w.pid('a')).status).toBe('ok');
  });

  it('removing rewrites no match, sends the profile to the dismissals, and the last one returns to the zero state', () => {
    const w = new World();
    w.player('a', { isMe: true });
    w.player('e');
    const m = w.match({ e: 0 }, { t0: 2, t1: 0 });
    addProfile(w.db, w.pid('e'));
    expect(dismissCandidate(w.db, w.pid('a'))).toBe('is_profile'); // a confirmed profile is removed, not dismissed
    expect(removeProfile(w.db, w.pid('e'))).toBe(true);
    expect(w.result(m)).toBe('win'); // does not regress
    expect(removeProfile(w.db, w.pid('e'))).toBe(false); // not confirmed any more
    expect(removeProfile(w.db, w.pid('a'))).toBe(true);
    const me = ownerMe(w.db);
    expect(me).toMatchObject({ primaryId: null, name: null, profiles: [], candidates: [] });
    // adding a dismissed profile takes it out of the dismissals
    addProfile(w.db, w.pid('e'));
    removeProfile(w.db, w.pid('e'));
    addProfile(w.db, w.pid('e'));
    expect(dismissCandidate(w.db, 'P|ghost|0')).toBe('not_found');
  });
});

describe('ownerCandidates (spec §3e)', () => {
  const orphans = (w: World, n: number, roster: Record<string, 0 | 1>): void => {
    for (let i = 0; i < n; i++) w.match(roster);
  };
  const sug = (w: World): string[] => ownerCandidates(w.db).candidates.filter((c) => c.suggested).map((c) => c.primaryId);

  it('same nick: suggested with ONE orphan match, and alone (other eligibles of the same match stay unsuggested)', () => {
    const w = new World();
    w.player('a', { isMe: true, name: 'Nick' });
    w.player('e', { name: 'nick' }); // case-insensitive
    w.player('t1');
    w.match({ e: 0, t1: 1 });
    expect(sug(w)).toEqual([w.pid('e')]);
    const e = ownerCandidates(w.db).candidates.find((c) => c.primaryId === w.pid('e'))!;
    expect(e).toMatchObject({ matches: 1, sameName: true, dismissed: false, sharedMatches: 0 });
  });

  it('different nick needs 3 orphan matches; with 2 nothing is suggested', () => {
    const w = new World();
    w.player('a', { isMe: true });
    w.player('e');
    orphans(w, 2, { e: 0 });
    expect(sug(w)).toEqual([]);
    orphans(w, 1, { e: 0 });
    expect(sug(w)).toEqual([w.pid('e')]);
  });

  it('the partner who only played with the new account: (a) 3 of 4 -> only the account; (b) tie 3/3 -> both; (c) tie with the same nick -> only it; (d) other person with 5 first, then the account after the dismissal', () => {
    const a = new World();
    a.player('me', { isMe: true });
    a.player('e');
    a.player('p');
    orphans(a, 3, { e: 0, p: 1 });
    orphans(a, 1, { e: 0 });
    expect(sug(a)).toEqual([a.pid('e')]);

    const b = new World();
    b.player('me', { isMe: true });
    b.player('e');
    b.player('p');
    orphans(b, 3, { e: 0, p: 1 });
    expect(sug(b).sort()).toEqual([b.pid('e'), b.pid('p')].sort());

    const c = new World();
    c.player('me', { isMe: true, name: 'Same' });
    c.player('e', { name: 'Same' });
    c.player('p');
    orphans(c, 3, { e: 0, p: 1 });
    expect(sug(c)).toEqual([c.pid('e')]);

    const d = new World();
    d.player('me', { isMe: true });
    d.player('e');
    d.player('o');
    orphans(d, 5, { o: 0 });
    orphans(d, 3, { e: 0 });
    expect(sug(d)).toEqual([d.pid('o')]);
    dismissCandidate(d.db, d.pid('o'));
    expect(sug(d)).toEqual([d.pid('e')]);
    expect(ownerCandidates(d.db).candidates.find((x) => x.primaryId === d.pid('o'))).toMatchObject({ dismissed: true, suggested: false });
  });

  it('the nick only breaks ties: a stranger with the CURRENT nick in 1 orphan does not beat the real account in 10; previous_names do not count', () => {
    const w = new World();
    w.player('me', { isMe: true, name: 'Nick', previous: ['Old'] });
    w.player('alt', { name: 'Other' });
    w.player('stranger', { name: 'Nick' });
    w.player('oldnick', { name: 'Old' });
    orphans(w, 10, { alt: 0 });
    w.match({ stranger: 0 });
    w.match({ oldnick: 0 });
    expect(sug(w)).toEqual([w.pid('alt')]);
    const old = ownerCandidates(w.db).candidates.find((c) => c.primaryId === w.pid('oldnick'))!;
    expect(old.sameName).toBe(false);
    // g) the stranger gets added (confirm not needed: never shared) -> the alt now shares with a confirmed profile
    w.match({ stranger: 0, alt: 1 });
    expect(addProfile(w.db, w.pid('stranger')).status).toBe('ok');
    const alt = ownerCandidates(w.db).candidates.find((c) => c.primaryId === w.pid('alt'))!;
    expect(alt.sharedMatches).toBeGreaterThan(0);
    expect(alt.suggested).toBe(false);
    expect(addProfile(w.db, w.pid('alt')).status).toBe('shares_matches');
    expect(addProfile(w.db, w.pid('alt'), true).status).toBe('ok');
  });

  it('whoever shared a match with a confirmed profile is never suggested, but is listed (sharedMatches > 0)', () => {
    const w = new World();
    w.player('me', { isMe: true });
    w.player('friend');
    w.match({ me: 0, friend: 0 });
    orphans(w, 4, { friend: 0 });
    const c = ownerCandidates(w.db).candidates;
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ sharedMatches: 1, suggested: false, matches: 4 });
  });

  it('"I have no other account": nobody is suggested, candidates still come, orphanMatches counts, and it survives reopening', () => {
    const w = new World();
    w.player('me', { isMe: true });
    w.player('e');
    orphans(w, 3, { e: 0 });
    setSuggestions(w.db, false);
    const off = ownerCandidates(w.db);
    expect(off.suggestions).toBe('off');
    expect(off.candidates).toHaveLength(1);
    expect(off.candidates[0].suggested).toBe(false);
    expect(off.orphanMatches).toBe(3);
    setSuggestions(w.db, true);
    expect(ownerCandidates(w.db).candidates[0].suggested).toBe(true);
    expect(ownerCandidates(w.db).orphanMatches).toBe(3);
  });

  it('dismissing is per player: 5 tied at the top, 3 dismissed -> only those 3 are dismissed, the other 2 stay suggested', () => {
    const w = new World();
    w.player('me', { isMe: true });
    const keys = ['p1', 'p2', 'p3', 'p4', 'p5'];
    for (const k of keys) w.player(k);
    orphans(w, 3, Object.fromEntries(keys.map((k, i) => [k, (i % 2) as 0 | 1])));
    expect(sug(w)).toHaveLength(5);
    for (const k of ['p1', 'p2', 'p3']) dismissCandidate(w.db, w.pid(k));
    const c = ownerCandidates(w.db).candidates;
    expect(c.filter((x) => x.dismissed).map((x) => x.primaryId).sort()).toEqual(['p1', 'p2', 'p3'].map((k) => w.pid(k)));
    expect(c.filter((x) => x.suggested).map((x) => x.primaryId).sort()).toEqual(['p4', 'p5'].map((k) => w.pid(k)));
  });

  it('the shared-match slots come highest presence first; the eligible list is capped at 5 (+3)', () => {
    const w = new World();
    w.player('me', { isMe: true });
    w.player('s9');
    w.player('s1');
    w.match({ me: 0, s9: 0, s1: 1 });
    orphans(w, 9, { s9: 0 });
    orphans(w, 1, { s1: 0 });
    for (let i = 0; i < 7; i++) {
      w.player(`e${i}`);
      w.match({ [`e${i}`]: 0 });
    }
    const c = ownerCandidates(w.db).candidates;
    const shared = c.filter((x) => x.sharedMatches > 0).map((x) => x.primaryId);
    expect(shared).toEqual([w.pid('s9'), w.pid('s1')]);
    expect(c.filter((x) => x.sharedMatches === 0)).toHaveLength(5);
  });

  it('every suggested candidate is ALWAYS listed: 6 tied at the top (the oldest by last_seen included), no cap on suggestions', () => {
    const w = new World();
    w.player('me', { isMe: true });
    w.player('e'); // created BEFORE the others: the smallest last_seen, last in any "newest first" tie-break
    const keys = ['e', 'p1', 'p2', 'p3', 'p4', 'p5'];
    for (const k of keys.slice(1)) w.player(k);
    orphans(w, 3, Object.fromEntries(keys.map((k, i) => [k, (i % 2) as 0 | 1])));
    const c = ownerCandidates(w.db).candidates;
    expect(c.filter((x) => x.suggested).map((x) => x.primaryId).sort()).toEqual(keys.map((k) => w.pid(k)).sort());
    expect(c.map((x) => x.primaryId)).toContain(w.pid('e'));
  });

  it('8 tied (a 4v4 series for 3 matches): all 8 listed and all suggested', () => {
    const w = new World();
    w.player('me', { isMe: true });
    const keys = Array.from({ length: 8 }, (_, i) => `q${i}`);
    for (const k of keys) w.player(k);
    orphans(w, 3, Object.fromEntries(keys.map((k, i) => [k, (i % 2) as 0 | 1])));
    const c = ownerCandidates(w.db).candidates;
    expect(c).toHaveLength(8);
    expect(c.every((x) => x.suggested)).toBe(true);
  });

  it('dismissing one by one: the turn passes to the next and nobody disappears without having been shown', () => {
    const w = new World();
    w.player('me', { isMe: true });
    const keys = Array.from({ length: 8 }, (_, i) => `q${i}`);
    for (const k of keys) w.player(k);
    orphans(w, 3, Object.fromEntries(keys.map((k, i) => [k, (i % 2) as 0 | 1])));
    const shownEver = new Set<string>();
    for (let step = 0; step < 8; step++) {
      const c = ownerCandidates(w.db).candidates;
      for (const x of c) shownEver.add(x.primaryId);
      const next = c.filter((x) => x.suggested);
      expect(next.length).toBe(8 - step); // a dismissed one never keeps a "suggested" slot
      expect(c).toHaveLength(8); // a dismissed candidate stays listed (the portal's "undo" needs it)
      expect(c.filter((x) => x.dismissed)).toHaveLength(step);
      dismissCandidate(w.db, next[0].primaryId);
    }
    expect(shownEver.size).toBe(8);
    // everybody dismissed: nothing suggested, orphans still counted
    const end = ownerCandidates(w.db);
    expect(end.candidates.some((x) => x.suggested)).toBe(false);
    expect(end.orphanMatches).toBe(3);
  });

  it('a removed or dismissed profile STAYS in candidates (dismissed: true), whatever the number of other eligibles', () => {
    for (const how of ['remove', 'dismiss'] as const) {
      const w = new World();
      w.player('me', { isMe: true });
      w.player('e');
      const strangers = ['s1', 's2', 's3', 's4', 's5'];
      for (const k of strangers) w.player(k);
      for (const k of strangers) w.match({ e: 0, [k]: 1 }); // e: presence 5; each stranger: presence 1
      w.match({ e: 0 }); // e: presence 6
      if (how === 'remove') {
        addProfile(w.db, w.pid('e'));
        removeProfile(w.db, w.pid('e'));
      } else dismissCandidate(w.db, w.pid('e'));
      const c = ownerCandidates(w.db).candidates;
      const e = c.find((x) => x.primaryId === w.pid('e'));
      expect(e, how).toMatchObject({ dismissed: true, suggested: false });
      expect(c[0].primaryId).toBe(w.pid('e')); // highest presence first
      expect(c.filter((x) => !x.dismissed)).toHaveLength(5); // the cap still holds for the rest
    }
  });

  it('a dismissed player with presence 0 in the orphan matches is not listed (never was a candidate); POSTing it still works', () => {
    const w = new World();
    w.player('me', { isMe: true });
    w.player('ghost');
    w.match({ me: 0 });
    expect(dismissCandidate(w.db, w.pid('ghost'))).toBe('ok');
    expect(ownerCandidates(w.db).candidates).toEqual([]);
    expect(addProfile(w.db, w.pid('ghost')).status).toBe('ok');
  });

  it('adding a dismissed profile undoes the dismissal and confirms it', () => {
    const w = new World();
    w.player('me', { isMe: true });
    w.player('e');
    w.match({ e: 0 });
    dismissCandidate(w.db, w.pid('e'));
    expect(ownerCandidates(w.db).candidates[0]).toMatchObject({ dismissed: true });
    expect(addProfile(w.db, w.pid('e')).status).toBe('ok');
    expect(ownerProfiles(w.db).map((p) => p.primaryId)).toContain(w.pid('e'));
    expect(ownerCandidates(w.db).candidates.some((c) => c.primaryId === w.pid('e'))).toBe(false);
  });

  it('zero state and no orphans: []', () => {
    const w = new World();
    w.player('x');
    w.match({ x: 0 });
    expect(ownerCandidates(w.db)).toMatchObject({ candidates: [], orphanMatches: 0 }); // zero state: no Owner
    w.player('me', { isMe: true });
    w.match({ me: 0, x: 1 }); // the only other match has the Owner in it
    w.db.prepare('DELETE FROM match_players WHERE match_id = 1').run(); // ... and the first one is gone
    expect(ownerCandidates(w.db).candidates).toEqual([]);
  });

  it('only REAL matches make an orphan (fragment, draw, open, no guid do not)', () => {
    const w = new World();
    w.player('me', { isMe: true });
    w.player('e', { name: 'x' });
    w.match({ e: 0 }, { t0: 1, t1: 1 });
    w.match({ e: 0 }, { ended: false, reason: null });
    w.match({ e: 0 }, { guid: false });
    w.match({ e: 0 }, { minutes: 0.2 });
    expect(ownerCandidates(w.db)).toMatchObject({ candidates: [], orphanMatches: 0 });
  });
});

describe('ownerMe (the GET /api/me payload)', () => {
  it('profiles[].matches are the matches each profile is the TITULAR of; compat nickname = the confirmed profile seen last', () => {
    const w = new World();
    w.player('a', { isMe: true, lastSeen: '2026-10-01T10:00:00Z' });
    w.player('e', { isMe: true, lastSeen: '2026-10-01T20:00:00Z' });
    w.match({ a: 0 });
    w.match({ a: 0 });
    w.match({ e: 0 });
    w.match({ a: 0, e: 1 }); // counts once, for the titular a
    const me = ownerMe(w.db);
    expect(me.profiles.map((p) => [p.primaryId, p.matches])).toEqual([[w.pid('a'), 3], [w.pid('e'), 1]]);
    expect(me.primaryId).toBe(w.pid('e'));
    expect(me.profiles.every((p) => p.isMe === true)).toBe(true);
  });

  it('zero state: null/null, empty lists, orphanMatches 0, suggestions on', () => {
    const w = new World();
    expect(ownerMe(w.db)).toEqual({ primaryId: null, name: null, profiles: [], candidates: [], suggestions: 'on', orphanMatches: 0 });
  });

  it('a corrupted owner.dismissed in settings does not break the payload (read as no dismissals)', () => {
    const w = new World();
    w.player('a', { isMe: true });
    w.player('e');
    w.match({ e: 0 });
    w.db.prepare("INSERT INTO settings (key, value) VALUES ('owner.dismissed', '{not json')").run();
    const me = ownerMe(w.db);
    expect(me.candidates[0]).toMatchObject({ dismissed: false });
    w.db.prepare("UPDATE settings SET value = '{\"a\":1}' WHERE key = 'owner.dismissed'").run();
    expect(() => ownerMe(w.db)).not.toThrow();
  });

  it('B: nothing lives in memory — reopening the same file gives the same profiles, candidates and dismissals', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'statfeed-owner-'));
    try {
      const file = join(dir, 't.db');
      const db1 = openDb(file);
      db1.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
      for (const [i, k] of ['a', 'e'].entries()) {
        db1.prepare('INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES (?, ?, ?, ?, ?)').run(`P|${k}|0`, k, i === 0 ? 1 : 0, 't', 't');
      }
      db1.prepare("INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason) VALUES (1, 'g', 1, '2026-10-01T00:00:00Z', '2026-10-01T00:05:00Z', 3, 1, 'ended')").run();
      db1.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 2, 0)').run();
      dismissCandidate(db1, 'P|e|0');
      setSuggestions(db1, false);
      const before = ownerMe(db1);
      db1.close();
      const db2 = openDb(file);
      expect(ownerMe(db2)).toEqual(before);
      expect(before.candidates[0]).toMatchObject({ dismissed: true });
      expect(before.suggestions).toBe('off');
      db2.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
