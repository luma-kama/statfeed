// web/src/event-visibility.contract.test.ts
// Contract test (a review finding): "shadow ⇒ no surface",
// web side. Unlike the server, EVENT_META (hud/events.ts) and EV_KEY
// (portal/pages/match/shared.tsx) are STATIC maps — neither imports
// SHADOW_TYPES at runtime (the real cut happens earlier, on the server:
// stats.ts filters the timeline, so no shadow type ever reaches here). This
// test is the STATIC safety net: it guarantees nobody gives its own identity
// (label/icon/tier) to a type marked as shadow — the easiest mistake to make
// without noticing (that's exactly what leaked in the Portal, finding 5).
//
// The real SHADOW_TYPES is empty today — checking only the real list gives zero
// iterations, which doesn't prove the check actually BITES. That's why the 2nd
// assertion of each map injects a type that DOES have an entry today (a realistic
// sentinel, one per map — ClearBall only has a badge in the HUD, "Goal" is the
// only type guaranteed present in both forever) into a hypothetical shadow set
// and proves the scan flags the collision — no module mocking: it's a comparison
// of static maps, not a dynamic import.
import { describe, expect, it } from 'vitest';
import { SHADOW_TYPES } from '../../shared/event-visibility.js';
import { EVENT_META } from './hud/events';
import { EV_KEY } from './portal/pages/match/shared';

describe('shadow contract — EVENT_META/EV_KEY never give identity to a shadow type', () => {
  it('no type in the real SHADOW_TYPES has an entry in EVENT_META (HUD)', () => {
    for (const type of SHADOW_TYPES) expect(EVENT_META).not.toHaveProperty(type);
  });

  it('no type in the real SHADOW_TYPES has an entry in EV_KEY (Portal)', () => {
    for (const type of SHADOW_TYPES) expect(EV_KEY).not.toHaveProperty(type);
  });

  it('the check really bites (HUD): ClearBall (has a tier-2 badge today) disappears if put in a hypothetical shadow', () => {
    // ClearBall has an entry in EVENT_META TODAY (approved) — this proves that if it
    // were promoted TO shadow, the check above would catch the violation before
    // any merge. An empty real list isn't the same as an empty test.
    const hypotheticalShadow = new Set([...SHADOW_TYPES, 'ClearBall']);
    const leakingInHud = [...hypotheticalShadow].filter((t) => t in EVENT_META);
    expect(leakingInHud).toEqual(['ClearBall']);
  });

  it('the check really bites (Portal): Goal (always present) disappears if put in a hypothetical shadow', () => {
    // ClearBall does NOT have an entry in EV_KEY today (a known coverage gap,
    // out of scope here). "Goal" is the sentinel: guaranteed present,
    // it proves the same thing without depending on a type the Portal hasn't
    // handled yet.
    const hypotheticalShadow = new Set([...SHADOW_TYPES, 'Goal']);
    const leakingInPortal = [...hypotheticalShadow].filter((t) => t in EV_KEY);
    expect(leakingInPortal).toEqual(['Goal']);
  });
});
