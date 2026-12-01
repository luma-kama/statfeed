// web/src/hud/useNow.ts
// Moved out of Hud.tsx: used by
// Hud.tsx's own SessionTimer AND by SessionBoard.tsx — a shared standalone hook
// avoids Podium.tsx/SessionBoard.tsx importing from Hud.tsx (would create a cycle).
import { useEffect, useState } from 'react';

/** Wall clock that re-renders every half minute (session duration). */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
