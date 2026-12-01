import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_MAX_PENDING, JsonStreamFramer } from '../src/framer.js';

describe('JsonStreamFramer', () => {
  it('returns a complete object', () => {
    const f = new JsonStreamFramer();
    expect(f.push('{"event":"MatchCreated","data":{}}')).toEqual([
      { event: 'MatchCreated', data: {} },
    ]);
  });

  it('splits two concatenated JSONs', () => {
    const f = new JsonStreamFramer();
    expect(f.push('{"a":1}{"b":2}')).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it('accumulates JSON split across chunks', () => {
    const f = new JsonStreamFramer();
    expect(f.push('{"event":"Goal')).toEqual([]);
    expect(f.push('Scored","data":{"GoalSpeed":142}}')).toEqual([
      { event: 'GoalScored', data: { GoalSpeed: 142 } },
    ]);
  });

  it('is not confused by braces and quotes inside strings', () => {
    const f = new JsonStreamFramer();
    expect(f.push('{"name":"kb\\"ça{}"}')).toEqual([{ name: 'kb"ça{}' }]);
  });

  it('discards garbage before the first object', () => {
    const f = new JsonStreamFramer();
    expect(f.push('garbage{"ok":true}')).toEqual([{ ok: true }]);
  });

  it('discards an invalid segment and continues', () => {
    const f = new JsonStreamFramer();
    expect(f.push('{invalid}{"ok":1}')).toEqual([{ ok: 1 }]);
  });
});

// A peer that opens an object and never closes it used to make the buffer grow
// without limit. The cap applies to what is LEFT after every complete object has been taken out — never to the
// size of a chunk — and what overflows is thrown away, with one warning, and the stream resynchronises.
describe('JsonStreamFramer — a stream that never closes the brace', () => {
  const CAP = 1000;

  it('the buffer stays bounded: past the cap the unterminated object is discarded and the framer says so', () => {
    const discarded: number[] = [];
    const f = new JsonStreamFramer({ maxPending: CAP, onOverflow: (n) => discarded.push(n) });
    expect(f.push('{"event":"Never","data":"')).toEqual([]);
    let pushes = 0;
    while (discarded.length === 0 && pushes < 100) {
      f.push('x'.repeat(100));
      pushes += 1;
      expect(f.pending, `after ${pushes} chunks`).toBeLessThanOrEqual(CAP);
    }
    expect(discarded).toHaveLength(1);
    expect(discarded[0]).toBeGreaterThan(CAP); // what was thrown away is what had outgrown the cap
    expect(f.pending).toBe(0);
  });

  it('keeps being bounded under a stream that never stops (10x the cap, in small chunks)', () => {
    const discarded: number[] = [];
    const f = new JsonStreamFramer({ maxPending: CAP, onOverflow: (n) => discarded.push(n) });
    f.push('{"a":"');
    for (let i = 0; i < 1000; i++) {
      f.push('y'.repeat(10));
      expect(f.pending).toBeLessThanOrEqual(CAP);
    }
    expect(discarded.length).toBeGreaterThan(0);
  });

  it('resynchronises: the next valid object after the junk is read, whether it comes alone or glued to the tail of the junk', () => {
    const f = new JsonStreamFramer({ maxPending: CAP, onOverflow: () => {} });
    f.push('{"event":"Never","data":"' + 'x'.repeat(CAP + 50)); // overflows in this very push
    expect(f.pending).toBe(0);
    expect(f.push('{"event":"Next","data":{"n":1}}')).toEqual([{ event: 'Next', data: { n: 1 } }]);

    f.push('{"event":"Never","data":"' + 'x'.repeat(CAP + 50));
    // the junk's own ending, then a real object, in one chunk
    expect(f.push('zzz"}}{"event":"After","data":{"n":2}}')).toEqual([{ event: 'After', data: { n: 2 } }]);
  });

  it('warns once per overflow, through the default logger, without ever printing what was in the buffer', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const f = new JsonStreamFramer({ maxPending: CAP });
      f.push('{"event":"SECRET-NICK-IN-THE-JUNK","data":"' + 'x'.repeat(CAP + 50));
      expect(warn).toHaveBeenCalledTimes(1);
      const text = warn.mock.calls.flat().join(' ');
      expect(text).toContain('framer');
      expect(text).not.toContain('SECRET-NICK-IN-THE-JUNK');
    } finally {
      warn.mockRestore();
    }
  });

  it('the cap is on what is LEFT, not on the chunk: a chunk far bigger than the cap full of complete objects comes out whole', () => {
    const f = new JsonStreamFramer({ maxPending: CAP, onOverflow: () => { throw new Error('must not overflow'); } });
    const objects = Array.from({ length: 500 }, (_, i) => ({ i, pad: 'p'.repeat(20) }));
    const chunk = objects.map((o) => JSON.stringify(o)).join('') + '{"partial":"tail';
    expect(chunk.length).toBeGreaterThan(CAP * 10);
    expect(f.push(chunk)).toEqual(objects);
    expect(f.push('"}')).toEqual([{ partial: 'tail' }]);
  });

  it('a real object a bit under the cap, split across many chunks, still comes out (the cap is not too eager)', () => {
    const f = new JsonStreamFramer({ maxPending: CAP, onOverflow: () => { throw new Error('must not overflow'); } });
    const big = { data: 'd'.repeat(CAP - 100) };
    const text = JSON.stringify(big);
    expect(text.length).toBeLessThan(CAP);
    const out: unknown[] = [];
    for (let i = 0; i < text.length; i += 37) out.push(...f.push(text.slice(i, i + 37)));
    expect(out).toEqual([big]);
  });

  // `>` is the whole contract of the ceiling: a tail of EXACTLY the cap is kept (the object can still close), one character
  // more is thrown away. With `>=` a real object that happens to be exactly the cap long would be dropped, and no other test
  // here sits on the edge — they all pick sizes clearly under or over it.
  it('the cap is exact: an unclosed tail of exactly the cap is kept and can still close; one character more is thrown away whole', () => {
    const OPEN = '{"event":"Edge","data":"';
    const body = 'x'.repeat(CAP - OPEN.length);
    const atCap = OPEN + body; // an unclosed object of exactly CAP characters
    expect(atCap).toHaveLength(CAP);

    const kept = new JsonStreamFramer({ maxPending: CAP, onOverflow: () => { throw new Error('must not overflow at the cap'); } });
    expect(kept.push(atCap)).toEqual([]);
    expect(kept.pending).toBe(CAP);
    expect(kept.push('"}')).toEqual([{ event: 'Edge', data: body }]); // it was not thrown away: it closes

    const discarded: number[] = [];
    const over = new JsonStreamFramer({ maxPending: CAP, onOverflow: (n) => discarded.push(n) });
    expect(over.push(atCap + 'x')).toEqual([]);
    expect(discarded).toEqual([CAP + 1]); // one over: gone, and the count of what was thrown away is exact
    expect(over.pending).toBe(0);
  });

  it('...and the same edge when the tail is built across several pushes', () => {
    const discarded: number[] = [];
    const f = new JsonStreamFramer({ maxPending: CAP, onOverflow: (n) => discarded.push(n) });
    f.push('{"a":"'); // 6 characters pending
    f.push('x'.repeat(CAP - 6 - 100));
    expect(f.pending).toBe(CAP - 100);
    f.push('y'.repeat(100)); // exactly the cap
    expect(f.pending).toBe(CAP);
    expect(discarded).toEqual([]);
    f.push('z'); // the cap plus one
    expect(discarded).toEqual([CAP + 1]);
    expect(f.pending).toBe(0);
  });

  it('normal operation never warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const f = new JsonStreamFramer();
      f.push('{"a":1}{"b":');
      f.push('2}garbage{"c":3}');
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('the default cap is 1 Mi characters — hundreds of times a real frame, which is a few KB', () => {
    expect(DEFAULT_MAX_PENDING).toBe(1024 * 1024);
  });
});
