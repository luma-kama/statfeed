// web/src/App.tsx
import Hud from './hud/Hud';
import HudEditor from './hud/editor/HudEditor';
import Overlay from './hud/Overlay';
import Portal from './portal/Portal';

export type AppRoute = 'hud-editor' | 'hud' | 'overlay' | 'portal';

/**
 * Route decision, pure (testable without `window`). `/hud/editor` (E6) needs to come
 * BEFORE `/hud` — the two share a prefix, and the editor is a DIFFERENT page
 * (HudEditor.tsx), not a variant of plain <Hud/>. `/hud` still matches
 * ANY other future sub-route of `/hud/*` (same behavior as
 * always, preserved).
 *
 * The `/app` prefix is stripped before comparing: on Cloudflare Pages the same bundle
 * is served from `site/app/` (the live-preview contract — the frame points to
 * `/app/hud?fita=...`), and without this `/app/hud` matched nothing and fell through to
 * the PORTAL inside the iframe. Found in QA, proven with a screenshot: serving
 * the same bundle at the root, `/hud?fita=` mounts and plays the tape.
 */
export function resolveRoute(pathname: string): AppRoute {
  const rota = pathname.replace(/^\/app(?=\/|$)/, '') || '/';
  if (rota.startsWith('/hud/editor')) return 'hud-editor';
  if (rota.startsWith('/hud')) return 'hud';
  if (rota.startsWith('/overlay')) return 'overlay';
  return 'portal';
}

export default function App() {
  const route = resolveRoute(window.location.pathname);
  // hud.css/overlay.css only lock scrolling on the matching data-app — the portal
  // (same bundle) scrolls. 'hud-editor' is its OWN value (editor.css handles its
  // own layout/scroll) — never 'hud', so no body[data-app='hud'] rule
  // leaks into the editor by accident.
  document.body.dataset.app = route === 'overlay' ? 'overlay' : route === 'portal' ? 'portal' : route;
  if (route === 'hud-editor') return <HudEditor />;
  if (route === 'overlay') return <Overlay />;
  return route === 'hud' ? <Hud /> : <Portal />;
}
