// web/src/hud/maskNames.ts
// The BODY of the mask moved sides: it now lives in `shared/mask-names.ts`
// and is applied at the publisher's OUTPUT (`server/src/live-publish.ts`), because
// the mask used to run only here, in the browser, so any other pipe leaving the
// user's machine (relay, tape) carried the real nick.
//
// This file keeps existing for two reasons, both deliberate:
//  1. **Defense in depth**: `?names=synthetic` keeps masking on the client, now
//     over a wire that already arrives clean. If the publisher ever regresses, the
//     public screen doesn't leak along with it.
//  2. **Stable entry point**: `useHudSocket.ts` and the HUD tests import
//     from here; the re-export keeps the path and avoids import churn in `web/`.
//
// `parseNamesQuery` stays here: it's browser URL reading, nothing for it to do in the
// shared module.
export { EMPTY_ROSTER, maskNames, ownValue, SYNTHETIC_NAMES, type MaskRoster } from '../../../shared/mask-names.js';

/** `key` is an OWN key of `map`. Spelled with `Object.prototype.hasOwnProperty.call` on purpose: the product declares no
 *  minimum OBS version, and `Object.hasOwn` (Chromium 93+) called on an older embedded browser blanks the whole screen. */
export const hasOwnKey = (map: object, key: string): boolean => Object.prototype.hasOwnProperty.call(map, key);

/** `?names=` absent or with a value != 'synthetic' → false (production untouched,
 *  same precedence as ?skin=/?vitrine= — parseVitrineQuery is the model). */
export function parseNamesQuery(search: string): boolean {
  return new URLSearchParams(search).get('names') === 'synthetic';
}
