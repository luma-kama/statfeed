// web/src/hud/useSkin.ts
// Skin selection: applies `data-theme` on the root (swaps just one DOM
// attribute — zero remount, the HUD store stays intact). Precedence order:
// ?skin=<id> (dev override) > persisted setting (GET /api/settings/skin) >
// DEFAULT_SKIN.
//
// Community skins extend the SAME mechanism to EXTERNAL skins — a folder
// outside the install directory, served by Fastify at /skins/<id>/ (see
// server/src/skins.ts). They don't ship in the bundle (internal skins come in
// via `import './skins/.../tokens.css'` in Hud.tsx), so their CSS enters as a
// `<link>` to a file on the same origin — CSP-compatible, without injecting
// third-party text into the DOM. The catalog (GET /api/skins) is read from
// disk on every server-side call; here it's only fetched again when someone
// calls `reloadSkin()` (the "skin F5 without restarting the server" — a UX
// decision: Alt+R shortcut, no chrome on screen during a live broadcast).
import { useEffect, useState } from 'react';
import { DEFAULT_SKIN, SKINS, isSkin } from './skins/registry';
import { hasOwnKey, ownValue } from './maskNames';
import { catalogExternalSkins, externalSkinHrefs, resolveSkin, type ExternalSkin } from './skins/external';

const SETTING_KEY = 'skin';
const LINK_ATTR = 'data-skin-external';

function queryParam(): string | null {
  const params = new URLSearchParams(window.location.search);
  // `?skin=` is a DEV override. On the public page (`?fita=`) the URL is
  // guessable, and a community skin is third-party work served under our
  // brand — plus a roadmap leak. Only house skins allowed there.
  if (params.has('fita')) return null;
  return params.get('skin');
}

function fetchExternalCatalog(): Promise<Record<string, ExternalSkin>> {
  return fetch('/api/skins')
    .then((r) => (r.ok ? r.json() : { skins: [] }))
    .catch(() => ({ skins: [] }))
    .then((d) => catalogExternalSkins(d?.skins ?? []));
}

/** Swaps the active external skin's `<link>`s. `nonce` in the cache-bust is
 * what makes "reload" work without restarting anything — the browser redoes
 * the GET instead of serving from the HTTP cache. */
function applyExternalLinks(skin: ExternalSkin | undefined, nonce: number): void {
  document.head.querySelectorAll(`link[${LINK_ATTR}]`).forEach((el) => el.remove());
  if (!skin) return;
  for (const href of externalSkinHrefs(skin, nonce)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.setAttribute(LINK_ATTR, skin.id);
    link.href = href;
    document.head.appendChild(link);
  }
}

export function useSkin() {
  const [external, setExternal] = useState<Record<string, ExternalSkin>>({});
  const [skin, setSkinState] = useState<string>(() => queryParam() ?? DEFAULT_SKIN);
  const [nonce, setNonce] = useState(0);

  // external skin catalog + initial choice (same precedence as always, except
  // an external id now also "counts" for isKnown)
  useEffect(() => {
    let vivo = true;
    fetchExternalCatalog().then((catalog) => {
      if (!vivo) return;
      setExternal(catalog);
      const isKnown = (id: string) => isSkin(id) || hasOwnKey(catalog, id);
      const q = queryParam();
      if (q) {
        setSkinState(resolveSkin(q, null, isKnown, DEFAULT_SKIN));
        return;
      }
      fetch(`/api/settings/${SETTING_KEY}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (vivo) setSkinState(resolveSkin(null, d?.value ?? null, isKnown, DEFAULT_SKIN));
        })
        .catch(() => {
          /* no settings server → stays at the default */
        });
    });
    return () => {
      vivo = false;
    };
  }, []);

  // applies on the root — the swap doesn't touch the React tree, only the
  // attribute — and swaps the active external skin's <link>s, if the current
  // selection is external
  useEffect(() => {
    document.documentElement.dataset.theme = skin;
    applyExternalLinks(ownValue(external, skin), nonce);
  }, [skin, external, nonce]);

  const setSkin = (id: string) => {
    const isKnown = (x: string) => isSkin(x) || hasOwnKey(external, x);
    if (!isKnown(id) || id === skin) return;
    setSkinState(id);
    fetch(`/api/settings/${SETTING_KEY}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: id }),
    }).catch(() => {
      /* best effort: the visual swap already applied locally */
    });
  };

  // "reload": redoes the catalog (picks up a new skin dropped in the folder /
  // an edited manifest) and forces the <link>s to ignore the HTTP cache — the
  // skin-authoring cycle without restarting the server. Alt+R shortcut:
  // invisible on the broadcast, doesn't compete for space with any HUD screen.
  const reloadSkin = () => {
    setNonce((n) => n + 1);
    fetchExternalCatalog().then(setExternal);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'r') reloadSkin();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // registers once: reloadSkin only does a functional setState + fetch, it
    // doesn't close over any value that could go stale between renders
  }, []);

  return { skin, setSkin, skins: SKINS, externalSkins: external, reloadSkin };
}
