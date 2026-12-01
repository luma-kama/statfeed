// web/src/portal/hooks.ts
import { useEffect, useRef, useState } from 'react';
import { get } from './api';

/**
 * `reloadKey`: bump it to refetch the SAME url without blanking the page (the data on screen stays until the new one
 * arrives) — used when something the user just did changed the numbers (e.g. adding a profile to the career).
 */
export function useApi<T>(url: string | null, reloadKey = 0): { data: T | null; error: string | null; loading: boolean } {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const lastUrl = useRef<string | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    if (lastUrl.current !== url) setState({ data: null, error: null, loading: true });
    lastUrl.current = url;
    get<T>(url).then(
      (data) => alive && setState({ data, error: null, loading: false }),
      (e) => alive && setState({ data: null, error: String(e), loading: false }),
    );
    return () => { alive = false; };
  }, [url, reloadKey]);
  return state;
}
