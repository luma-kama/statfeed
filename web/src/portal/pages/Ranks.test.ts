// web/src/portal/pages/Ranks.test.ts
import { describe, expect, it } from 'vitest';
import { rankValue, rankY } from './Ranks';

const RANKS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Champion', 'Grand Champion', 'Supersonic Legend'];

describe('rankValue (ordinal division index, tier×4 + (division-1))', () => {
  it('Bronze div 1 is the floor (0)', () => {
    expect(rankValue(RANKS, 'Bronze', 1)).toBe(0);
  });

  it('Supersonic Legend div 4 is the ceiling (7*4 + 3 = 31)', () => {
    expect(rankValue(RANKS, 'Supersonic Legend', 4)).toBe(31);
  });

  it('a null division falls back to 1 (same default as the rest of the app)', () => {
    expect(rankValue(RANKS, 'Diamond', null)).toBe(rankValue(RANKS, 'Diamond', 1));
  });

  it('each tier is worth 4 divisions — Diamond 1 is 4 tiers above Bronze 1', () => {
    expect(rankValue(RANKS, 'Diamond', 1) - rankValue(RANKS, 'Bronze', 1)).toBe(4 * 4);
  });

  it('a rank outside the vocab falls into tier 0, doesn\'t break', () => {
    expect(rankValue(RANKS, 'Rank Inventado', 2)).toBe(1);
  });
});

describe('rankY (axis position, FIXED scale — never rescales by the real points)', () => {
  it('value 0 sits at the base (y = h)', () => {
    expect(rankY(0, 32, 100)).toBe(100);
  });

  it('a value at the scale\'s ceiling sits at the top (y = 0)', () => {
    expect(rankY(32, 32, 100)).toBe(0);
  });

  it('the middle of the scale sits at the middle of the axis', () => {
    expect(rankY(16, 32, 100)).toBe(50);
  });

  it('same value, different scales (bigger maxV) → y closer to the base', () => {
    const y1 = rankY(8, 32, 100);
    const y2 = rankY(8, 64, 100);
    expect(y2).toBeGreaterThan(y1);
  });
});
