// web/src/portal/pages/match/me.test.ts
// "eu" in a match with several Owner profiles = the titular's row (`myPrimaryId`), not "the first isMe".
import { describe, expect, it } from 'vitest';
import { findMe } from './me';

const row = (primaryId: string, isMe: boolean) => ({ primaryId, name: primaryId, isMe });

describe('findMe', () => {
  it('two Owner profiles in the same match: the titular wins even when it comes second', () => {
    const d = { myPrimaryId: 'Epic|2', players: [row('Steam|1', true), row('Epic|2', true), row('x', false)] };
    expect(findMe(d)?.primaryId).toBe('Epic|2');
  });

  it('no myPrimaryId (older server / no titular): falls back to the first isMe, as before', () => {
    const d = { players: [row('x', false), row('Steam|1', true), row('Epic|2', true)] };
    expect(findMe(d)?.primaryId).toBe('Steam|1');
  });

  it('myPrimaryId that is not in the players: falls back to isMe', () => {
    const d = { myPrimaryId: 'gone', players: [row('Steam|1', true)] };
    expect(findMe(d)?.primaryId).toBe('Steam|1');
  });

  it('nobody is the Owner: undefined', () => {
    expect(findMe({ myPrimaryId: null, players: [row('x', false)] })).toBeUndefined();
  });
});
