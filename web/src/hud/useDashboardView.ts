// web/src/hud/useDashboardView.ts
// HUD WINDOW display mode: compact overlay (default, production) or one of the
// full-screen dashboards (not yet built; for now just the placeholder shell in
// Dashboard.tsx). Sibling of useSkin.ts, SAME precedence: ?view=<id>
// (dev override) > persisted setting (GET/PUT /api/settings/dashboardView) >
// 'overlay'. Display mode is orthogonal to the match PHASE (state.ts) — doesn't
// touch it, a deliberate product decision.
// No fixed id registry (like isSkin()): dashboard ids don't exist yet — for now
// any value != 'overlay' is enough to light up the generic shell.
import { useEffect, useState } from 'react';

const SETTING_KEY = 'dashboardView';
export const DEFAULT_VIEW = 'overlay';

function queryOverride(): string | null {
  return new URLSearchParams(window.location.search).get('view');
}

export function useDashboardView() {
  const [view, setViewState] = useState<string>(() => queryOverride() ?? DEFAULT_VIEW);

  // loads the persisted preference (the dev query-param override wins)
  useEffect(() => {
    if (queryOverride()) return;
    fetch(`/api/settings/${SETTING_KEY}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.value === 'string' && d.value) setViewState(d.value);
      })
      .catch(() => {
        /* no settings server → stays at the default */
      });
  }, []);

  const setView = (id: string) => {
    if (!id || id === view) return;
    setViewState(id);
    fetch(`/api/settings/${SETTING_KEY}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: id }),
    }).catch(() => {
      /* best effort: the switch already applied locally */
    });
  };

  return { view, setView };
}
