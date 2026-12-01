// web/src/hud/ownerMe.ts
// ONE place that answers "is this me, in this frame?" for the whole HUD.
// It replaces eight hand-written copies that disagreed: five matched by name even when the event
// carried an id (a third party sharing the Owner's nick got the "me" highlight), two were strict,
// one was name-only.
//
// This is NOT the mask's `isOwner` (shared/mask-names.ts): that one guards what leaves the machine
// and uses the "seen by id" memory. The local HUD highlight keeps working on goals and feed from
// the very first message, so it resolves the Owner's profile that is ON THE FIELD in this frame.

/** The profile the screens treat as "me" in a frame. */
export interface MeRef {
  primaryId: string | null;
  name: string | null;
}

/** A confirmed profile of the Owner, as the HUD needs it (a slice of `OwnerProfileDto`). */
export interface ProfileRef {
  primaryId: string;
  name: string;
}

interface FieldPlayer {
  primaryId?: string | null;
  name?: string | null;
}

/**
 * Who am I IN THIS FRAME: the first profile (server order) that is among `players`; outside a match
 * (or when none of my profiles is on the field) the compatibility pair `/api/me` returns.
 * The name comes from the player on the field when there is one: it is the nick the name-only
 * events (goal, feed) carry right now.
 */
export function resolveMe(profiles: readonly ProfileRef[], compat: MeRef, players: readonly FieldPlayer[]): MeRef {
  for (const prof of profiles) {
    const onField = players.find((p) => p.primaryId != null && p.primaryId === prof.primaryId);
    if (onField) return { primaryId: prof.primaryId, name: onField.name ?? prof.name };
  }
  return compat;
}

/**
 * "Is `p` me?" With an id, the id alone decides (a homonym never matches). Without an id (goal and
 * feed events only carry a nick), the nick of the profile that is on the field decides.
 */
export function isMe(p: FieldPlayer, me: MeRef): boolean {
  if (p.primaryId != null) return me.primaryId != null && p.primaryId === me.primaryId;
  return !!me.name && p.name === me.name;
}
