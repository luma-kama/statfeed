// web/src/hud/ownerPrompt.ts
// The "is this profile also you?" question of the between-matches screen.
//
// THREE points of this behavior are still open product decisions. Each one lives in exactly one
// named place below, so changing it is cheap:
//   1. WHO is suggested          -> `suggestedCandidates` (today: the server's `suggested` flag, nothing else)
//   2. the "no other account"    -> `OFFER_NO_OTHER_ACCOUNT` (today: offered on every variant of the question)
//      button
//   3. MORE THAN THREE suggested -> `MAX_LISTED_SUGGESTIONS` + `decidePrompt` (today: list nobody, point to the portal)
import type { OwnerCandidate } from '../../../shared/dto';

/** Open decision (point 2): whether the screen offers "I have no other account". */
export const OFFER_NO_OTHER_ACCOUNT = true;

/** Open decision (point 3): above this many suggested, the HUD lists no nick at all. */
export const MAX_LISTED_SUGGESTIONS = 3;

export interface OwnerSnapshot {
  candidates: readonly OwnerCandidate[];
  suggestions: 'on' | 'off';
}

export type OwnerPrompt =
  /** 1..MAX_LISTED_SUGGESTIONS candidates, each one shown on screen */
  | { kind: 'ask'; candidates: OwnerCandidate[] }
  /** more than MAX_LISTED_SUGGESTIONS: no nick on the broadcast, a line that points to the portal */
  | { kind: 'portal' };

/**
 * Open decision (point 1): who counts as "a question to ask". The server decides who is
 * `suggested`; the HUD never second-guesses it. Count `suggested`, NEVER the list length: `candidates`
 * also carries every dismissed profile and up to 8 non-suggested ones.
 */
export function suggestedCandidates(owner: OwnerSnapshot): OwnerCandidate[] {
  if (owner.suggestions === 'off') return [];
  return owner.candidates.filter((c) => c.suggested && !c.dismissed);
}

/**
 * What the between-matches screen asks, or `null` for nothing. `snoozed` is the "not now" of this
 * session (it silences only the portal line: it is the variant with no neutral exit).
 */
export function decidePrompt(owner: OwnerSnapshot, snoozed: boolean): OwnerPrompt | null {
  const sug = suggestedCandidates(owner);
  if (sug.length === 0) return null;
  if (sug.length > MAX_LISTED_SUGGESTIONS) return snoozed ? null : { kind: 'portal' };
  return { kind: 'ask', candidates: sug };
}
