// web/src/hud/presets/useActiveArrangement.ts
// ACTIVE preset for the real HUD: reads the `layout.active` pointer (KV) → fetches
// the doc from GET /api/layouts/:id → returns the resolved ArrangementDoc
// (OFFICIAL_DOC by default). Same pattern as useSkin.ts/useDashboardView.ts: one
// fetch on mount, never a WebSocket. `disabled` (editor v1): when the editor's
// CANVAS is showing a DRAFT held in memory (not saved yet), the fetch is skipped
// entirely — the draft rules, not the persisted preset (same idiom as `disabled`
// in useHudSocket.ts/useHudSummary).
//
// Effect in production (`/hud`, without `disabled`): while nobody has saved/
// activated a preset (no user today — `layout.active` doesn't exist in any
// database yet), the hook stays on OFFICIAL_DOC the whole time, and
// `resolveArrangement(OFFICIAL_DOC, fase)` is BYTE FOR BYTE
// `OFFICIAL_ARRANGEMENT[fase]` (arrangement.test.ts already proves this) — today's
// DOM doesn't change (the acceptance criterion for this hook). Only once someone
// saves AND activates a custom preset does the `/hud` layout start to diverge.
import { useEffect, useState } from 'react';
import { OFFICIAL_DOC, type ArrangementDoc } from './arrangement';

// A single fetch (mount only) would never reach an /overlay that was ALREADY OPEN
// in OBS when the streamer toggled "calm on live" in the editor mid-stream (the
// toggle must work off/on without a reload).
//
// ponytail: the server emits NOTHING when `PUT /api/settings/:key` or
// `PUT /api/layouts/:id` change (verified in server.ts — `RELAYED` only covers
// MATCH events coming from the `recorder`, never settings). Opening a new WS
// relay for this would be server code, outside the HUD. The smallest reliable
// fix is to re-poll the SAME
// pointer at a short interval: no new route, no new server state, and the hook is
// SHARED (Hud.tsx and Overlay.tsx call the same hook), so the HUD gets the same
// live-reload for free, without touching the editor's behavior (`disabled` still
// exits before scheduling any timer). Upgrade path if this ever gets heavy: a
// settings relay on the existing `/ws` (same pattern as `RELAYED`), once someone
// measures that 4s is too eager for the CPU/quota budget.
export const ARRANGEMENT_POLL_MS = 4000;

// Two failure modes of the poll:
//
// 1. Non-ok response: `r.ok ? r.json() : null` turned a non-ok response (e.g. transient
// 503) into the SAME `null` that a valid "no pointer saved" response's id
// resolves to, so both hit the `!id` branch and reset to OFFICIAL_DOC — a
// blip on the settings endpoint mid-live discarded the streamer's custom
// arrangement and re-lit the calm-mode animations. So `d === null`
// means "the fetch/JSON itself failed", and that branch does nothing (keeps
// whatever `doc` already is — OFFICIAL_DOC on the very first load, since
// that's the initial state, or the last valid document after that). Only a
// genuinely successful response with `value: null` (no pointer saved) still
// resets to OFFICIAL_DOC.
//
// 2. Overlapping cycles: `setInterval` would fire `load()` again even if the
// previous call's fetch chain hadn't settled yet, so two cycles could race and
// an older response could land after a newer one. Solved with a plain
// in-flight guard — `load()` is a no-op while a previous
// call is still pending, so there is never more than one request in flight
// and therefore nothing for a "newer" response to lose a race against.
//
// The `emVoo` guard above has its own failure mode —
// `fetch` has no timeout. A hung request (server paused, half-open
// connection) would never settle, `emVoo` would never go back to false, and
// the overlay would stop following calm-mode for the rest of the live. Both
// fetches now carry `AbortSignal.timeout(ARRANGEMENT_POLL_MS * 2)`: an abort
// lands on the exact same error path as any other failed fetch (keeps the
// current doc, `.finally()` still releases the guard), so the poll always
// recovers within about two cycles worst case.
//
// `AbortSignal.timeout` does not exist on CEF < 103, which OBS 28/29
// ship — the product declares no minimum OBS version. Calling it
// unconditionally throws synchronously inside the
// effect (no ErrorBoundary around the HUD/overlay) and unmounts everything
// blank. So it is feature-detected below: no timeout signal on older CEF —
// the `emVoo` guard alone still protects against a hung request, just without the faster
// recovery.
const FETCH_TIMEOUT_MS = ARRANGEMENT_POLL_MS * 2;

function timeoutOpts(): { signal: AbortSignal } | undefined {
  return typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) } : undefined;
}

export function useActiveArrangement(disabled = false): ArrangementDoc {
  const [doc, setDoc] = useState<ArrangementDoc>(OFFICIAL_DOC);

  useEffect(() => {
    if (disabled) return;
    let vivo = true;
    let emVoo = false; // in-flight guard (see failure mode 2 above)
    const load = () => {
      if (emVoo) return; // previous cycle still pending → skip this tick
      emVoo = true;
      fetch('/api/settings/layout.active', timeoutOpts())
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { value: string | null } | null) => {
          if (d === null) return; // non-ok response → keep current doc, next poll retries
          const id = d.value ? Number(d.value) : null;
          if (!id || !Number.isFinite(id)) {
            if (vivo) setDoc(OFFICIAL_DOC); // no pointer (never existed or was deactivated) → OFFICIAL_DOC
            return;
          }
          return fetch(`/api/layouts/${id}`, timeoutOpts())
            .then((r) => (r.ok ? r.json() : null))
            .then((l: { doc: unknown } | null) => {
              if (vivo && l?.doc && typeof l.doc === 'object') setDoc(l.doc as ArrangementDoc);
            });
        })
        .catch(() => {
          /* no settings/layouts server right now → stays on the current doc; the next poll retries */
        })
        .finally(() => {
          emVoo = false;
        });
    };
    load(); // 1st fetch immediately — same timing as before (critical for today's DOM, arrangement.test.ts)
    const timer = setInterval(load, ARRANGEMENT_POLL_MS);
    return () => {
      vivo = false;
      clearInterval(timer);
    };
  }, [disabled]);

  return doc;
}
