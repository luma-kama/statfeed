// web/src/portal/router.ts
import { useEffect, useState } from 'react';

export interface Route { page: string; param: string | null; query: Record<string, string> }

/**
 * `#/comparar?a=month:2026-08&b=all` → page 'comparar', param null, query {a,b}.
 * The query is split off BEFORE the path split — without this `page` would become
 * "comparar?a=…" and the route wouldn't match anything (the Seasons → Compare link).
 * `Record` and not `URLSearchParams` on purpose: vitest's `toEqual` compares
 * URLSearchParams by their internal slots and would pass with any content.
 */
export function parseHash(hash: string): Route {
  const [path, qs] = hash.replace(/^#\/?/, '').split('?');
  const query = Object.fromEntries(new URLSearchParams(qs));
  if (!path) return { page: 'dashboard', param: null, query };
  const [page, ...rest] = path.split('/');
  return { page, param: rest.length ? decodeURIComponent(rest.join('/')) : null, query };
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
