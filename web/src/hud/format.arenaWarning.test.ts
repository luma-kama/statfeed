// web/src/hud/format.arenaWarning.test.ts - the "Unknown arena" warning quotes at most 120 characters of the name.
//
// The arena asset comes off the wire. The frame sweep (frameShape.sweep.*) sends a text of a megabyte in its place, and the warning
// quoted all of it: two lines of 1,000,058 characters in the log of every full run of the web suite, the CI runner's included.
// Only the text of the warning is cut; what parseArena returns is exactly what it returned.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clipForLog, parseArena } from './format';

afterEach(() => {
  vi.restoreAllMocks();
});

// parseArena warns once per arena (a module-level set), so every case below uses a name of its own
const quiet = () => vi.spyOn(console, 'warn').mockImplementation(() => {});

describe('the warning for an arena that is not in ARENAS', () => {
  it('a name of a megabyte makes a warning of less than 200 characters - and parseArena still returns the whole name', () => {
    const warn = quiet();
    const huge = 'H'.repeat(1_000_000);
    const arena = parseArena(huge);
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0][0]);
    expect(line.length).toBeLessThan(200);
    expect(line).toBe(`[HUD] Unknown arena: ${'H'.repeat(120)}… (add it to ARENAS)`);
    expect(arena.name.length).toBe(1_000_000); // the behavior is the same: only the text of the warning changed
    expect(arena.environment).toBeNull();
  });

  it('a name of 120 characters is quoted whole; one of 121 is cut at 120 and the ellipsis', () => {
    const warn = quiet();
    parseArena('B'.repeat(120));
    parseArena('C'.repeat(121));
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([
      `[HUD] Unknown arena: ${'B'.repeat(120)} (add it to ARENAS)`,
      `[HUD] Unknown arena: ${'C'.repeat(120)}… (add it to ARENAS)`,
    ]);
  });

  it('a short name keeps the text it always had, and still warns once', () => {
    const warn = quiet();
    parseArena('WeirdMapZ_Rainy_P');
    parseArena('WeirdMapZ_Rainy_P');
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual(['[HUD] Unknown arena: WeirdMapZ_Rainy_P (add it to ARENAS)']);
  });

  it('the cut never leaves half of a surrogate pair behind', () => {
    const warn = quiet();
    // the pair sits at positions 119 and 120: cutting at 120 would end the quoted text on its first half
    parseArena('D'.repeat(119) + String.fromCodePoint(0x1f3df) + 'E'.repeat(50));
    const line = String(warn.mock.calls[0][0]);
    expect(line).not.toMatch(/[\u{D800}-\u{DFFF}]/u); // with the u flag only an UNPAIRED surrogate matches
    expect(line).toBe(`[HUD] Unknown arena: ${'D'.repeat(119)}… (add it to ARENAS)`);
  });
});

describe('clipForLog', () => {
  it('leaves what fits and cuts what does not, with the ellipsis counted outside the limit', () => {
    expect(clipForLog('')).toBe('');
    expect(clipForLog('abc', 5)).toBe('abc');
    expect(clipForLog('abcde', 5)).toBe('abcde');
    expect(clipForLog('abcdef', 5)).toBe('abcde…');
    expect(clipForLog('x'.repeat(121))).toBe(`${'x'.repeat(120)}…`);
  });
});
