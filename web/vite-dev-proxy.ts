// Resolves where the vite dev server proxy sends /api and /ws.
//
// Design choice: fail loud when STATFEED_PORT is unset, instead of
// falling back to the default production port (8123) behind an extra flag.
// One env var to remember beats two, and there's no flag to leave set by
// accident.

const DEFAULT_PRODUCTION_PORT = 8123;
const RANGE_ERROR = 'STATFEED_PORT must be an integer between 1 and 65535, got';

export function resolveDevApiPort(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.STATFEED_PORT?.trim();
  if (!raw) {
    throw new Error(
      'STATFEED_PORT is not set. The vite dev proxy no longer defaults to the default ' +
        "production port (8123), so a dev session can't accidentally read real data by " +
        "mistake. Set STATFEED_PORT to your isolated test server's port before running " +
        '`npm run dev:web` (developing against your own local server on 8123? set ' +
        'STATFEED_PORT=8123 on purpose).',
    );
  }
  // Number("0x10"), Number("8.123e3") and Number(" 99999 ") all parse "successfully" to
  // values that are not a plain decimal port — the strict digits-only regex catches those
  // before Number() ever sees them; the range check below catches out-of-range decimals.
  if (!/^\d+$/.test(raw)) {
    throw new Error(`${RANGE_ERROR} "${raw}".`);
  }
  const port = Number(raw);
  if (port < 1 || port > 65535) {
    throw new Error(`${RANGE_ERROR} "${raw}".`);
  }
  if (port === DEFAULT_PRODUCTION_PORT) {
    console.warn(
      `[vite] pointing the dev proxy at the default production port (${DEFAULT_PRODUCTION_PORT}).`,
    );
  }
  return port;
}

export function buildDevProxy(port: number) {
  return {
    '/api': `http://localhost:${port}`,
    '/ws': { target: `ws://localhost:${port}`, ws: true },
  };
}
