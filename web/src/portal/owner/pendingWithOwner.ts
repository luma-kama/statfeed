// web/src/portal/owner/pendingWithOwner.ts
// The two product choices of this feature most likely to change. Each lives in exactly one named place, so
// changing one is a one-spot edit:
//
//   1. the "I have no other account" button  -> NO_OTHER_ACCOUNT_BUTTON
//   2. who gets asked ("is this you?")       -> candidatesToAsk()
//
// Implemented as the feature is specified today.
import type { OwnerCandidate, OwnerMe } from './ownerApi';

/** The button that turns the question off for good (`POST /api/me/suggestions { enabled: false }`). Turn the flag off to hide it everywhere. */
export const NO_OTHER_ACCOUNT_BUTTON = true;

/**
 * The players the screen ASKS about: the server's `suggested` ones, all of them (no cap — the portal is where the HUD sends
 * people when they do not fit there), minus any that is blocked (shared a match with a confirmed profile: it is never asked,
 * only offered with the second confirmation). Whether there is a question to ask is decided here — never by the length
 * of `candidates` (it also carries dismissed and merely eligible players).
 */
export function candidatesToAsk(me: OwnerMe): OwnerCandidate[] {
  if (me.suggestions === 'off') return [];
  return me.candidates.filter((c) => c.suggested && c.sharedMatches === 0 && !c.dismissed);
}
