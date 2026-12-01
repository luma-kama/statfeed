// site/tape-gate.mjs — the decision of the tape gate (site/_worker.js): may this address under /live/ be served right now?
// Pure, no I/O, no clock of its own (`now` is injected), no log. The age rule is NOT here: it is lock 6 in tape-locks.mjs
// (`tapeAge`, RETENTION_DAYS), asked as it is, so the build and the edge cannot disagree about when a recording is too old.
import { tapeAge } from './tape-locks.mjs';

const PREFIX = '/live/';

/**
 * true only for exactly `/live/latest.json` and for `/live/session-<epoch>.ndjson` while 0 <= age < 90 days at `now`.
 * Everything else is false: other entries under /live/, nested or doubled paths, another case, a name with no readable epoch,
 * an epoch in the future, a `now` that is not a number. The path is judged as it came (no decoding): a spelling the recorder
 * does not write is not a tape. When in doubt, refuse.
 */
export function liveGate(pathname, now) {
  if (typeof pathname !== 'string' || !pathname.startsWith(PREFIX)) return false;
  const name = pathname.slice(PREFIX.length);
  if (name === 'latest.json') return true;
  return tapeAge(name, now).ok;
}
