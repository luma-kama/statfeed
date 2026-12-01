// web/src/hud/skins/external.ts
// Pure logic for the EXTERNAL skin loader: useSkin.ts only does the fetch and the
// DOM effect (link/data-theme); "which id is valid" and "which ones enter the
// catalog" live here — testable without DOM or fetch. Mirrors the shape of
// GET /api/skins (server/src/skins.ts) on the client side.
export interface ExternalSkin {
  id: string;
  name: string;
  author: string | null;
  apiVersion: string | null;
  /** CSS files to load, in order (tokens.css always first). */
  css: string[];
  valid: boolean;
  reason?: string;
}

/** Only the valid ones enter the selectable catalog — the rejection with a reason
 * (`reason`) already ran on the server (a clear warning for whoever inspects
 * /api/skins; not end-user UI, which doesn't exist at this stage — a skin is
 * picked via ?skin=/settings, same pattern as useDashboardView.ts). */
export function catalogExternalSkins(list: ExternalSkin[]): Record<string, ExternalSkin> {
  // no prototype: an id spelled `constructor` or `__proto__` is an ordinary key, never an inherited one
  const out: Record<string, ExternalSkin> = Object.create(null);
  for (const s of list) if (s.valid) out[s.id] = s;
  return out;
}

/** Selection precedence (the usual rule): ?skin=<id> (dev override) > saved
 * preference > default — but only accepts an id that actually exists (internal OR
 * loaded external); an unknown id never sticks, falls back to the default. */
export function resolveSkin(
  queryId: string | null,
  savedId: string | null,
  isKnown: (id: string) => boolean,
  defaultId: string,
): string {
  if (queryId) return isKnown(queryId) ? queryId : defaultId;
  if (savedId) return isKnown(savedId) ? savedId : defaultId;
  return defaultId;
}

/** Hrefs to inject as `<link>`, in the folder served by Fastify (server/src/skins.ts,
 * prefix /skins/). `nonce` is the cache-bust for "reload": changing the number
 * forces the browser to redo the GET instead of serving from the HTTP cache — the
 * skin changes live without restarting the server or the page. */
export function externalSkinHrefs(skin: ExternalSkin, nonce: number): string[] {
  return skin.css.map((file) => `/skins/${skin.id}/${file}?v=${nonce}`);
}
