// web/src/hud/useCenterClearView.ts
// VIEW toggle: hides CENTER+CLEAR TOGETHER ("one toggle for the two cousin
// events, not two" — a deliberate product decision) from the timeline tape +
// MomentBoard tables. It's a WINDOW preference, not a data cut —
// eventCounts/feed stay intact, only the display filters (see
// timeline.ts#filterCenterClearView and tables.ts#eligibleTables). Persists
// across matches via localStorage (no need to hit the server for this —
// unlike useSkin.ts/useDashboardView.ts, which sync via /api/settings).
// Default ON (visible): same behavior as today for anyone who never touched
// the toggle.
import { useState } from 'react';

const STORAGE_KEY = 'hud.viewCenterClear';

function readInitial(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true; // no localStorage (private mode, etc.) → falls back to the default on
  }
}

export function useCenterClearView(): { visible: boolean; toggle: () => void } {
  const [visible, setVisible] = useState(readInitial);
  const toggle = () => {
    setVisible((v) => {
      const next = !v;
      try {
        localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch {
        /* no localStorage: the switch still applies for this window session */
      }
      return next;
    });
  };
  return { visible, toggle };
}
