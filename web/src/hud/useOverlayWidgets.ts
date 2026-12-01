// web/src/hud/useOverlayWidgets.ts
// Widgets enabled on /overlay: same precedence pattern as useSkin.ts/
// useDashboardView.ts — ?widgets=<list> (dev/streamer override) > persisted
// setting (GET /api/settings/overlay.widgets, using the already-existing
// `settings` table, zero new route) > default (everything on). NO visual
// editor at this stage (YAGNI): the switch is via querystring or
// `PUT /api/settings/overlay.widgets` directly on the API; the choice not to
// add it to the portal's Config.tsx for now is deliberate.
//
// `useOverlayLayout` follows the SAME pattern for position:
// ?layout=<preset[,widget=anchor...]> > `overlay.layout` in settings > default.
import { useEffect, useState } from 'react';
import { resolveLayout, resolveWidgets, type Layout, type WidgetId } from './overlayWidgets';

const WIDGETS_KEY = 'overlay.widgets';
const LAYOUT_KEY = 'overlay.layout';

function queryParam(key: string): string | null {
  return new URLSearchParams(window.location.search).get(key);
}

export function useOverlayWidgets(): WidgetId[] {
  const [enabled, setEnabled] = useState<WidgetId[]>(() => resolveWidgets(queryParam('widgets'), null));

  useEffect(() => {
    if (queryParam('widgets') !== null) return; // dev override wins, doesn't even fetch the setting
    fetch(`/api/settings/${WIDGETS_KEY}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setEnabled(resolveWidgets(null, d?.value ?? null)))
      .catch(() => {
        /* no settings server → stays at the default (everything on) */
      });
  }, []);

  return enabled;
}

export function useOverlayLayout(): Layout {
  const [layout, setLayout] = useState<Layout>(() => resolveLayout(queryParam('layout'), null));

  useEffect(() => {
    if (queryParam('layout') !== null) return;
    fetch(`/api/settings/${LAYOUT_KEY}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setLayout(resolveLayout(null, d?.value ?? null)))
      .catch(() => {
        /* no settings server → stays at the default preset */
      });
  }, []);

  return layout;
}
