import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { buildDevProxy, resolveDevApiPort } from './vite-dev-proxy.ts';

export default defineConfig(({ command, mode }) => {
  // Only the actual dev server needs a proxy target; skip it for `vite build`
  // and for vitest (mode 'test'), so `npm test -w web` never needs STATFEED_PORT.
  const needsProxy = command === 'serve' && mode !== 'test';

  return {
    plugins: [react()],
    server: needsProxy ? { proxy: buildDevProxy(resolveDevApiPort()) } : undefined,
  };
});
