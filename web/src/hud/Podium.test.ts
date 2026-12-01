// web/src/hud/Podium.test.ts
// Pure logic of the podium's "Capa do jogo":
// countAtTick, the session strip's before→after stepper. No DOM here — the
// rendered acceptance (hero/stinger/marquee/confetti presence per flag) lives
// in Podium.capaDoJogo.test.tsx.
import { describe, expect, it } from 'vitest';
import { countAtTick, pickRecord } from './Podium';
import type { BrokenRecord } from '../../../shared/dto.js';

describe('countAtTick', () => {
  it('reduced-motion (tick === Infinity) lands on "after" immediately, same contract as ratingAtTick', () => {
    expect(countAtTick(4, 5, Infinity)).toBe(5);
    expect(countAtTick(2, 0, Infinity)).toBe(0);
  });

  it('tick 0 is exactly "before" — the count-up has not started yet', () => {
    expect(countAtTick(4, 5, 0)).toBe(4);
    expect(countAtTick(2, 0, 0)).toBe(2);
  });

  it('steps by 1 per tick toward "after", never overshooting', () => {
    expect(countAtTick(4, 5, 1)).toBe(5);
    expect(countAtTick(4, 5, 2)).toBe(5); // already arrived — stays at "after", doesn't wrap
    expect(countAtTick(4, 5, 99)).toBe(5);
  });

  it('direction-agnostic: a streak can count DOWN too (a loss resets it)', () => {
    expect(countAtTick(3, 0, 0)).toBe(3);
    expect(countAtTick(3, 0, 1)).toBe(2);
    expect(countAtTick(3, 0, 3)).toBe(0);
    expect(countAtTick(3, 0, 99)).toBe(0);
  });

  it('before === after: no counting, "after" on every tick (avgRating-style, decoupled on purpose)', () => {
    expect(countAtTick(5, 5, 0)).toBe(5);
    expect(countAtTick(5, 5, 3)).toBe(5);
  });
});

// A broken record
// beats a tied one when a match affects more than one.
describe('pickRecord', () => {
  const broken: BrokenRecord = { id: 'saves', label: 'Mais defesas numa partida', previous: 3, value: 4, tied: false };
  const tied: BrokenRecord = { id: 'goals', label: 'Mais gols numa partida', previous: 2, value: 2, tied: true };
  const brokenSecond: BrokenRecord = { id: 'demos', label: 'Mais demolições numa partida', previous: 1, value: 2, tied: false };

  it('undefined/empty list → undefined (never invents a record)', () => {
    expect(pickRecord(undefined)).toBeUndefined();
    expect(pickRecord([])).toBeUndefined();
  });

  it('a single record, broken or tied, is returned as-is', () => {
    expect(pickRecord([broken])).toBe(broken);
    expect(pickRecord([tied])).toBe(tied);
  });

  it('broken beats tied, regardless of array order', () => {
    expect(pickRecord([tied, broken])).toBe(broken);
    expect(pickRecord([broken, tied])).toBe(broken);
  });

  it('two broken records: the server\'s own order (first) wins', () => {
    expect(pickRecord([broken, brokenSecond])).toBe(broken);
    expect(pickRecord([brokenSecond, broken])).toBe(brokenSecond);
  });
});
