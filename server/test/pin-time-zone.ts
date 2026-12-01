// server/test/pin-time-zone.ts
// Makes the process time zone a PRECONDITION of the tests it is called from, not an accident of the machine that runs
// them. Some tests are about "local midnight" or "the local day" and only prove something when the host zone is a known
// one: with the zone left to the machine, the same test passed on the maintainer's laptop and failed on CI (UTC) or
// under another zone (a test written for 6pm in UTC-3, run in Tokyo, is already the next day).
//
// Call it inside a `describe` (or at the top of a file). The previous zone is restored afterwards, and no assertion of
// the tests that use it is loosened: the zone is just set instead of assumed.
//
// It needs one process per test file (Vitest's default pool, `forks`): a worker thread cannot change the zone of the
// process, and then the check below fails loudly instead of letting the tests pass or fail for the wrong reason.
import { afterAll, beforeAll, expect } from 'vitest';

/**
 * @param zone IANA name, e.g. 'America/Sao_Paulo'
 * @param expectedOffsetMinutes what `Date#getTimezoneOffset()` must answer in July 2026 for that zone (UTC-3 → 180). Checked
 *        right after the switch: a runtime without time-zone data would silently stay on UTC and the tests below would
 *        pass or fail for the wrong reason.
 */
export function pinTimeZone(zone: string, expectedOffsetMinutes: number): void {
  let previous: string | undefined;
  beforeAll(() => {
    previous = process.env.TZ;
    process.env.TZ = zone;
    expect(new Date(2026, 6, 28, 12).getTimezoneOffset(), `process.env.TZ = ${zone} did not take effect`).toBe(expectedOffsetMinutes);
  });
  afterAll(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });
}
