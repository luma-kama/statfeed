import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The temp folder of the whole run is one folder of its own, removed when the run ends (test/global-tmp.ts): a test that
    // fails or forgets to clean up cannot leave anything behind in the machine's temp folder.
    globalSetup: ['./test/global-tmp.ts'],
  },
});
