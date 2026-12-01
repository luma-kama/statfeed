// web/src/portal/pages/Bests.test.ts
import { describe, expect, it } from 'vitest';
import { pickVitrine } from './Bests';

interface PersonalBest {
  id: string; label: string; value: number; display: string; at: string | null; matchId: number | null;
}

function best(over: Partial<PersonalBest>): PersonalBest {
  return { id: 'goals', label: 'MAIS GOLS NUMA PARTIDA', value: 3, display: '3 gols', at: '2026-08-01T00:00:00Z', matchId: 1, ...over };
}

describe('pickVitrine (Records spec — "2-3 most recent")', () => {
  it('sorts from most recent to oldest and cuts at n (default 3)', () => {
    const antigo = best({ id: 'saves', at: '2026-01-01T00:00:00Z' });
    const recente = best({ id: 'demos', at: '2026-08-10T00:00:00Z' });
    const meio = best({ id: 'assists', at: '2026-05-01T00:00:00Z' });
    expect(pickVitrine([antigo, recente, meio]).map((b) => b.id)).toEqual(['demos', 'assists', 'saves']);
  });

  it('cuts at n even with more records than that', () => {
    const bests = ['a', 'b', 'c', 'd', 'e'].map((id, i) => best({ id, at: `2026-0${i + 1}-01T00:00:00Z` }));
    expect(pickVitrine(bests, 2)).toHaveLength(2);
    expect(pickVitrine(bests, 2).map((b) => b.id)).toEqual(['e', 'd']);
  });

  it('a record with no date (at: null) stays out of the showcase — never breaks the sort', () => {
    const semData = best({ id: 'rout', at: null });
    const comData = best({ id: 'goals', at: '2026-08-01T00:00:00Z' });
    expect(pickVitrine([semData, comData]).map((b) => b.id)).toEqual(['goals']);
  });

  it('an empty list returns an empty showcase', () => {
    expect(pickVitrine([])).toEqual([]);
  });
});
