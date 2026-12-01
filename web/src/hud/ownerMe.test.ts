// web/src/hud/ownerMe.test.ts
import { describe, expect, it } from 'vitest';
import { isMe, resolveMe } from './ownerMe';

const A = { primaryId: 'Steam|A', name: 'Vantage' };
const B = { primaryId: 'Epic|B', name: 'Vantage' };
const COMPAT = { primaryId: A.primaryId, name: A.name };

describe('resolveMe', () => {
  it('picks the profile that is on the field, even when it is not the compatibility one', () => {
    expect(resolveMe([A, B], COMPAT, [{ primaryId: 'Epic|B', name: 'Vantage' }])).toEqual({ primaryId: 'Epic|B', name: 'Vantage' });
  });
  it('first profile in server order wins when two are on the field', () => {
    const me = resolveMe([A, B], COMPAT, [{ primaryId: 'Epic|B', name: 'x' }, { primaryId: 'Steam|A', name: 'y' }]);
    expect(me.primaryId).toBe('Steam|A');
  });
  it('uses the nick the field shows now (a renamed profile)', () => {
    expect(resolveMe([A], COMPAT, [{ primaryId: 'Steam|A', name: 'NewNick' }]).name).toBe('NewNick');
  });
  it('outside a match (or with none of mine on the field) returns the compatibility pair', () => {
    expect(resolveMe([A, B], COMPAT, [])).toBe(COMPAT);
    expect(resolveMe([A, B], COMPAT, [{ primaryId: 'Steam|Z', name: 'Z' }])).toBe(COMPAT);
  });
});

describe('isMe', () => {
  const me = { primaryId: 'Epic|B', name: 'Vantage' };
  it('with an id, the id decides', () => {
    expect(isMe({ primaryId: 'Epic|B', name: 'whatever' }, me)).toBe(true);
  });
  it('a third party with the same nick and an id is NOT me', () => {
    expect(isMe({ primaryId: 'Steam|troll', name: 'Vantage' }, me)).toBe(false);
  });
  it('without an id, the nick of the profile on the field decides (goal, feed)', () => {
    expect(isMe({ name: 'Vantage' }, me)).toBe(true);
    expect(isMe({ primaryId: null, name: 'Vantage' }, me)).toBe(true);
    expect(isMe({ name: 'Other' }, me)).toBe(false);
  });
  it('nobody is me without an Owner', () => {
    expect(isMe({ primaryId: 'x', name: 'y' }, { primaryId: null, name: null })).toBe(false);
    expect(isMe({ name: 'y' }, { primaryId: null, name: null })).toBe(false);
  });
});
