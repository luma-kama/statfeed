// web/src/portal/owner/model.test.ts
import { describe, expect, it } from 'vitest';
import type { OwnerCandidate, OwnerMe } from './ownerApi';
import { groupCandidates, platformOf, showOrphanNotice } from './model';
import { candidatesToAsk } from './pendingWithOwner';

const cand = (id: string, over: Partial<OwnerCandidate> = {}): OwnerCandidate =>
  ({ primaryId: id, name: id, matches: 1, sameName: false, suggested: false, dismissed: false, sharedMatches: 0, ...over });
const me = (candidates: OwnerCandidate[], over: Partial<OwnerMe> = {}): OwnerMe =>
  ({ primaryId: 'Steam|1|0', name: 'Ana', profiles: [], candidates, suggestions: 'on', orphanMatches: 0, ...over });

describe('groupCandidates', () => {
  it('splits asked / blocked / dismissed / others and drops a duplicate', () => {
    const g = groupCandidates(me([
      cand('a', { suggested: true }), cand('b', { dismissed: true }), cand('c', { sharedMatches: 2 }),
      cand('d'), cand('d'), cand('e', { dismissed: true, sharedMatches: 1 }),
    ]));
    expect(g.asked.map((c) => c.primaryId)).toEqual(['a']);
    expect(g.dismissed.map((c) => c.primaryId)).toEqual(['b']);
    expect(g.blocked.map((c) => c.primaryId)).toEqual(['c', 'e']);
    expect(g.others.map((c) => c.primaryId)).toEqual(['d']);
  });

  it('a lot of dismissed candidates do not make a question: only `suggested` does', () => {
    const m = me([cand('a', { dismissed: true }), cand('b', { dismissed: true })]);
    expect(candidatesToAsk(m)).toEqual([]);
  });

  it('does not cap the asked list (5 suggested stay 5)', () => {
    const m = me(['a', 'b', 'c', 'd', 'e'].map((i) => cand(i, { suggested: true })));
    expect(groupCandidates(m).asked).toHaveLength(5);
  });

  it('with suggestions off nobody is asked (a stale `suggested` flag is not trusted)', () => {
    const m = me([cand('a', { suggested: true })], { suggestions: 'off' });
    expect(candidatesToAsk(m)).toEqual([]);
    expect(groupCandidates(m).others.map((c) => c.primaryId)).toEqual(['a']);
  });
});

describe('platformOf', () => {
  it('takes the prefix only', () => {
    expect(platformOf('Steam|76561100000000001|0')).toBe('Steam');
    expect(platformOf('Epic|abc|0')).toBe('Epic');
    expect(platformOf('semprefixo')).toBeNull();
    expect(platformOf('|x')).toBeNull();
  });
});

describe('showOrphanNotice', () => {
  it('only with the question off AND orphan matches', () => {
    expect(showOrphanNotice(me([], { suggestions: 'off', orphanMatches: 4 }))).toBe(true);
    expect(showOrphanNotice(me([], { suggestions: 'off', orphanMatches: 0 }))).toBe(false);
    expect(showOrphanNotice(me([], { suggestions: 'on', orphanMatches: 4 }))).toBe(false);
  });
});
