// shared/event-visibility.ts
// Shadow contract: the final word on "is this stat_event type a shadow" lives HERE,
// not duplicated on each side. Follows the shared-module precedent set by
// shared/dto.ts (relative import with the .js extension — NodeNext requires it on
// the server, "bundler" on web accepts the same way of writing it).
//
// Consumers:
// - server/src/recorder.ts (processScoreDelta): a type in SHADOW_TYPES doesn't emit
//   a live `feed` (but the stat_event still records normally — shadow means "no
//   surface", not "no data").
// - server/src/stats.ts (matchDetail): a type in SHADOW_TYPES doesn't show up in the
//   API payload's `timeline` — no consumer of /api/matches/:id (Portal or future)
//   sees the type.
// - server/src/sfs-ledger.ts (ledgerOf): a type in SHADOW_TYPES doesn't become a row
//   in the `sfs-ledger` statement (dashboard ?view=score) — but it DOES enter the
//   accumulated raw total (accumulateRaw runs over the whole event set, unfiltered):
//   shadow takes it off the SCREEN, never off the rating credit.
//
// Initial state: EMPTY. CenterBall LEFT the shadow — verdict (19/19 "CENTER BALL
// +10" popups legible in the Owner's footage, zero aerial contamination), Block A
// approved by the Owner. The mechanism stays
// ready for the NEXT type born in shadow — new types are born shadowed by rule — without
// duplicating the decision in recorder.ts and stats.ts all over again.
export const SHADOW_TYPES: ReadonlySet<string> = new Set([]);
