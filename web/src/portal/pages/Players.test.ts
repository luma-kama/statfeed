// web/src/portal/pages/Players.test.ts
import { describe, expect, it } from 'vitest';
import { filterPlayers } from './Players';
import type { CatalogEntry } from '../api';

function entry(over: Partial<CatalogEntry>): CatalogEntry {
  return {
    primaryId: 'p1', name: 'Rival', matchesTogether: 1, asAlly: 0, asOpponent: 1,
    winsWith: 0, lossesWith: 0, winsAgainst: 1, lossesAgainst: 0, lastSeen: '2026-08-01T00:00:00Z',
    ...over,
  };
}

describe('filterPlayers (Players spec — search + "recurring")', () => {
  it('onlyRecurring hides anyone with just 1 match (the cutoff is matchesTogether >= 2)', () => {
    const umaSo = entry({ primaryId: 'a', matchesTogether: 1 });
    const duas = entry({ primaryId: 'b', matchesTogether: 2 });
    expect(filterPlayers([umaSo, duas], '', true).map((e) => e.primaryId)).toEqual(['b']);
    expect(filterPlayers([umaSo, duas], '', false).map((e) => e.primaryId)).toEqual(['a', 'b']);
  });

  it('the name search is case-insensitive and by substring', () => {
    const rival = entry({ primaryId: 'a', name: 'RivalDoMal', matchesTogether: 3 });
    const outro = entry({ primaryId: 'b', name: 'Fulano', matchesTogether: 3 });
    expect(filterPlayers([rival, outro], 'rival', false).map((e) => e.primaryId)).toEqual(['a']);
    expect(filterPlayers([rival, outro], 'DOMAL', false).map((e) => e.primaryId)).toEqual(['a']);
  });

  it('search and the recurring filter combine (AND, not OR)', () => {
    const rivalUmaSo = entry({ primaryId: 'a', name: 'Rival', matchesTogether: 1 });
    const rivalRecorrente = entry({ primaryId: 'b', name: 'Rival', matchesTogether: 5 });
    expect(filterPlayers([rivalUmaSo, rivalRecorrente], 'rival', true).map((e) => e.primaryId)).toEqual(['b']);
  });

  it('a blank query (just spaces) filters nothing by name', () => {
    const e = entry({ matchesTogether: 5 });
    expect(filterPlayers([e], '   ', false)).toEqual([e]);
  });

  it('an empty list returns an empty list', () => {
    expect(filterPlayers([], '', true)).toEqual([]);
  });
});
