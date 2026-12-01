// web/src/hud/ownerPrompt.test.ts
import { describe, expect, it } from 'vitest';
import type { OwnerCandidate } from '../../../shared/dto';
import { decidePrompt, MAX_LISTED_SUGGESTIONS, suggestedCandidates } from './ownerPrompt';

const cand = (n: number, over: Partial<OwnerCandidate> = {}): OwnerCandidate => ({
  primaryId: `Epic|${n}`, name: `P${n}`, matches: 3, sameName: true, suggested: true, dismissed: false, sharedMatches: 0, ...over,
});

describe('decidePrompt', () => {
  it('nothing when no candidate is suggested, whatever the list length', () => {
    const many = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => cand(n, { suggested: false }));
    expect(decidePrompt({ candidates: many, suggestions: 'on' }, false)).toBeNull();
  });
  it('counts `suggested`, ignoring dismissed rows that the list carries along', () => {
    const list = [cand(1), cand(2, { suggested: false, dismissed: true }), cand(3, { suggested: false })];
    expect(decidePrompt({ candidates: list, suggestions: 'on' }, false)).toEqual({ kind: 'ask', candidates: [list[0]] });
  });
  it('1 to 3 suggested: asks, listing every one of them', () => {
    const list = [cand(1), cand(2), cand(3)];
    const p = decidePrompt({ candidates: list, suggestions: 'on' }, false);
    expect(p).toEqual({ kind: 'ask', candidates: list });
  });
  it('more than three: the portal line, no candidate in the prompt', () => {
    const list = [1, 2, 3, 4, 5].map((n) => cand(n));
    const p = decidePrompt({ candidates: list, suggestions: 'on' }, false);
    expect(p).toEqual({ kind: 'portal' });
    expect(MAX_LISTED_SUGGESTIONS).toBe(3);
  });
  it('"not now" silences the portal line for the session', () => {
    const list = [1, 2, 3, 4].map((n) => cand(n));
    expect(decidePrompt({ candidates: list, suggestions: 'on' }, true)).toBeNull();
  });
  it('suggestions off: nothing, even with suggested rows', () => {
    expect(decidePrompt({ candidates: [cand(1)], suggestions: 'off' }, false)).toBeNull();
    expect(suggestedCandidates({ candidates: [cand(1)], suggestions: 'off' })).toEqual([]);
  });
});
