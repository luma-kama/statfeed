import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDevProxy, resolveDevApiPort } from './vite-dev-proxy';

describe('resolveDevApiPort', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('throws when STATFEED_PORT is not set (never default to production)', () => {
    expect(() => resolveDevApiPort({})).toThrow(/STATFEED_PORT/);
  });

  it('uses STATFEED_PORT when set', () => {
    expect(resolveDevApiPort({ STATFEED_PORT: '49200' })).toBe(49200);
  });

  it('trims surrounding whitespace', () => {
    expect(resolveDevApiPort({ STATFEED_PORT: '  49200  ' })).toBe(49200);
  });

  it('rejects a non-numeric STATFEED_PORT', () => {
    expect(() => resolveDevApiPort({ STATFEED_PORT: 'nope' })).toThrow(/between 1 and 65535/);
  });

  it('rejects a zero or negative STATFEED_PORT', () => {
    expect(() => resolveDevApiPort({ STATFEED_PORT: '0' })).toThrow(/between 1 and 65535/);
    expect(() => resolveDevApiPort({ STATFEED_PORT: '-1' })).toThrow(/between 1 and 65535/);
  });

  it('rejects hex, octal-looking-with-prefix and scientific notation (Number() would silently accept these)', () => {
    expect(() => resolveDevApiPort({ STATFEED_PORT: '0x10' })).toThrow(/between 1 and 65535/);
    expect(() => resolveDevApiPort({ STATFEED_PORT: '0o10' })).toThrow(/between 1 and 65535/);
    expect(() => resolveDevApiPort({ STATFEED_PORT: '8.123e3' })).toThrow(/between 1 and 65535/);
  });

  it('rejects a port above 65535', () => {
    expect(() => resolveDevApiPort({ STATFEED_PORT: '99999' })).toThrow(/between 1 and 65535/);
    expect(() => resolveDevApiPort({ STATFEED_PORT: '65536' })).toThrow(/between 1 and 65535/);
  });

  it('accepts the boundary ports 1 and 65535', () => {
    expect(resolveDevApiPort({ STATFEED_PORT: '1' })).toBe(1);
    expect(resolveDevApiPort({ STATFEED_PORT: '65535' })).toBe(65535);
  });

  it('warns (but still resolves) when STATFEED_PORT points at the default production port', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(resolveDevApiPort({ STATFEED_PORT: '8123' })).toBe(8123);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/default production port/i));
  });

  it('does not warn for a non-production port', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    resolveDevApiPort({ STATFEED_PORT: '49200' });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('buildDevProxy', () => {
  it('never points at 8123 unless STATFEED_PORT says so', () => {
    const proxy = buildDevProxy(49200);
    expect(proxy['/api']).toBe('http://localhost:49200');
    expect(proxy['/ws']).toEqual({ target: 'ws://localhost:49200', ws: true });
  });
});
