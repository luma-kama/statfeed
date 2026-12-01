// web/src/hud/events.warning.test.ts - the "Unknown EventName" warning quotes at most 120 characters of the name.
//
// The event name comes off the wire, and the frame sweep (frameShape.sweep.*) sends a text of a megabyte in its place: the warning
// quoted all of it, a line of 1,000,058 characters in the log of the run. Only the text of the warning is cut; metaFor returns
// exactly what it returned (the generic fallback, labelled with the whole name).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { metaFor } from './events';

afterEach(() => {
  vi.restoreAllMocks();
});

// metaFor warns once per name (a module-level set), so every case below uses a name of its own
const quiet = () => vi.spyOn(console, 'warn').mockImplementation(() => {});

describe('the warning for an event that is not in EVENT_META', () => {
  it('a name of a megabyte makes a warning of less than 200 characters - and metaFor still returns the generic fallback for the whole name', () => {
    const warn = quiet();
    const huge = 'E'.repeat(1_000_000);
    const meta = metaFor(huge);
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0][0]);
    expect(line.length).toBeLessThan(200);
    expect(line).toBe(`[HUD] Unknown EventName: ${'E'.repeat(120)}… (add it to EVENT_META)`);
    expect(meta.label.length).toBe(1_000_000); // the behavior is the same: only the text of the warning changed
    expect(meta.icon).toBe('dot');
    expect(meta.tier).toBe(3);
    expect(meta.card).toBe(false);
  });

  it('a short name keeps the text it always had, and still warns once', () => {
    const warn = quiet();
    metaFor('SomeNewEventZ');
    metaFor('SomeNewEventZ');
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual(['[HUD] Unknown EventName: SomeNewEventZ (add it to EVENT_META)']);
  });
});
