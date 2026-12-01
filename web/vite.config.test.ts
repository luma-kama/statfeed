// Guards the wiring in vite.config.ts itself: vite-dev-proxy.test.ts proves the resolver
// function is correct, but nothing there fails if vite.config.ts stops calling it (e.g. someone
// reverts to a hardcoded 8123). This calls the actual exported config function the way vite
// does, so that mutation is caught here.
import { afterEach, describe, expect, it, vi } from 'vitest';
import configFn from './vite.config';

type ConfigEnv = { command: 'build' | 'serve'; mode: string };

function resolve(env: ConfigEnv) {
  return (configFn as unknown as (env: ConfigEnv) => { server?: { proxy?: Record<string, unknown> } })(env);
}

describe('vite.config server.proxy wiring', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('throws for the real dev server without STATFEED_PORT', () => {
    vi.stubEnv('STATFEED_PORT', '');
    expect(() => resolve({ command: 'serve', mode: 'development' })).toThrow(/STATFEED_PORT/);
  });

  it('proxies /api and /ws to STATFEED_PORT for the real dev server', () => {
    vi.stubEnv('STATFEED_PORT', '49321');
    const config = resolve({ command: 'serve', mode: 'development' });
    expect(config.server?.proxy?.['/api']).toBe('http://localhost:49321');
    expect(config.server?.proxy?.['/ws']).toEqual({ target: 'ws://localhost:49321', ws: true });
  });

  it('never wires a proxy under vitest (mode "test"), regardless of STATFEED_PORT', () => {
    vi.stubEnv('STATFEED_PORT', '');
    expect(resolve({ command: 'serve', mode: 'test' }).server).toBeUndefined();
  });
});
