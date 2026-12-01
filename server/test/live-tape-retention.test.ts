// server/test/live-tape-retention.test.ts
import { describe, expect, it } from 'vitest';
import { RETENCAO_DIAS } from '../src/live-tape.js';

describe('live tape retention window', () => {
  // The server only declares this number (nothing here deletes a tape). The site keeps its own copy in
  // site/tape-locks.mjs (RETENTION_DAYS), which refuses to publish a recording at or past this age, and
  // site/build.test.mjs compares the two copies by source text and asserts 90 itself; site/gate-fence.mjs
  // checks the refusal at 90 and 91 days. Pinning the value here means that changing the window on the
  // server alone fails the SERVER suite too (until now only the site tests noticed); changing it on
  // purpose means updating this number together with the site copy and the site tests above.
  it('is 90 days', () => {
    expect(RETENCAO_DIAS).toBe(90);
  });
});
