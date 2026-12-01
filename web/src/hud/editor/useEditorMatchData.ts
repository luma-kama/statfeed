// web/src/hud/editor/useEditorMatchData.ts
// Only spot that touches fetch in the editor — same design as useVitrine.ts
// (zero DOM/network in preview.ts, all of it here). CAN fetch: `/hud/editor` is
// the logged-in user's own-machine route (not the public `?vitrine=`), a
// deliberate product decision. Fetches ONCE on mount — the resulting scene is
// STATIC (never reconnects on top of a podium match: `lastLive` resets on
// idle/postgame in server.ts — the editor doesn't depend on that because it
// doesn't talk to the socket).
import { useEffect, useState } from 'react';
import type { MatchDetail } from '../../../../shared/dto.js';
import { EMPTY_EDITOR_TOUCHES, type EditorMatchData, type EditorTouches } from './preview';

interface MatchListEntry { id: number }

export function useEditorMatchData(): { status: 'loading' | 'ready'; data: EditorMatchData } {
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [data, setData] = useState<EditorMatchData>({ match: null, touches: EMPTY_EDITOR_TOUCHES, resumo: null });

  useEffect(() => {
    let vivo = true;
    const get = <T,>(url: string): Promise<T | null> => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);

    (async () => {
      const [matches, resumo, touches] = await Promise.all([
        get<MatchListEntry[]>('/api/matches'), // no period= → 'all' (server/src/api.ts#range default)
        get<EditorMatchData['resumo']>('/api/hud/summary'),
        get<EditorTouches>('/api/hud/last-touches'),
      ]);
      const lastId = matches && matches.length > 0 ? matches[0].id : null; // matchList: most recent first
      const match = lastId !== null ? await get<MatchDetail>(`/api/matches/${lastId}`) : null;
      if (!vivo) return;
      setData({
        match,
        // the last-touches heatmap is for the last match WITH a recorded touch —
        // it can diverge from the last match in the listing (e.g. a forfeit with
        // no touches at all); only used if it matches the real id, else stays
        // empty (honest beats inconsistent)
        touches: match && touches && touches.matchId === match.id ? touches : EMPTY_EDITOR_TOUCHES,
        resumo,
      });
      setStatus('ready');
    })();

    return () => {
      vivo = false;
    };
  }, []);

  return { status, data };
}
