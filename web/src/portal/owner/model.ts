// web/src/portal/owner/model.ts
// Pure helpers behind "Seus perfis": how the `candidates` of GET /api/me are grouped on screen.
import type { OwnerCandidate, OwnerMe } from './ownerApi';
import { candidatesToAsk } from './pendingWithOwner';

export interface CandidateGroups {
  /** the question: asked with "It's mine" / "Not me" */
  asked: OwnerCandidate[];
  /** already shared a match with a confirmed profile: dimmed, "That's me anyway" (the 409 flow) */
  blocked: OwnerCandidate[];
  /** answered "not me" (or removed): "It's mine" undoes it */
  dismissed: OwnerCandidate[];
  /** eligible but not suggested: can be added by hand */
  others: OwnerCandidate[];
}

export function groupCandidates(me: OwnerMe): CandidateGroups {
  const asked = candidatesToAsk(me);
  const askedIds = new Set(asked.map((c) => c.primaryId));
  const blocked: OwnerCandidate[] = [];
  const dismissed: OwnerCandidate[] = [];
  const others: OwnerCandidate[] = [];
  const seen = new Set<string>();
  for (const c of me.candidates) {
    if (askedIds.has(c.primaryId) || seen.has(c.primaryId)) continue;
    seen.add(c.primaryId);
    if (c.sharedMatches > 0) blocked.push(c);
    else if (c.dismissed) dismissed.push(c);
    else others.push(c);
  }
  return { asked, blocked, dismissed, others };
}

/** The platform prefix of a `primaryId` ("Steam|123|0" -> "Steam"); null when there is none. The rest of the id is never shown. */
export function platformOf(primaryId: string): string | null {
  const i = primaryId.indexOf('|');
  return i > 0 ? primaryId.slice(0, i) : null;
}

/** Passive notice (no nick, no question): the question is off, but real matches are still without a profile of the Owner. */
export function showOrphanNotice(me: OwnerMe): boolean {
  return me.suggestions === 'off' && me.orphanMatches > 0;
}
