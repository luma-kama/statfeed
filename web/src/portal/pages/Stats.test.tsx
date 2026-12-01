// @vitest-environment jsdom
// web/src/portal/pages/Stats.test.tsx
// Stats page.
// Two halves: the pure logic (what goes into the Plays grid, the Output table,
// and the splits) and the whole page mounted with a contract FIXTURE —
// the contract is what both sides already have.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PeriodStats, SplitLine, StatExtreme, StatTotals } from '../api';
import Stats, { lancesExtras, linhasProducao, linhasSplit } from './Stats';

const ex = (value: number, matchId = 42): StatExtreme => ({ value, matchId, startedAt: '2026-08-29T20:10:00.000Z' });
const split = (matches: number): SplitLine => ({ matches, wins: matches, losses: 0, winRate: 100, avgRating: 7 });

const PS: PeriodStats = {
  matches: 3, wins: 2, losses: 1, winRate: 66.7,
  goals: 5, assists: 2, saves: 4, shots: 12, demos: 3, mvps: 1,
  perGame: { goals: 1.67, assists: 0.67, saves: 1.33, shots: 4, score: 320 },
  shotAccuracy: 41.7, avgRating: 6.8, kickoffsWon: 7,
};

function totals(over: Partial<StatTotals> = {}): StatTotals {
  return {
    range: { from: null, to: null },
    base: PS,
    score: 960,
    time: { minutes: 18.5, avgMinutes: 6.2, longest: ex(7.4), overtimeMatches: 1, overtimeSeconds: 95, longestOvertime: ex(95) },
    results: {
      comebacks: 1, hatTricks: 1, forfeits: 0, walkovers: 1, abandoned: 2,
      best: {
        goals: ex(3), assists: ex(2, 43), saves: ex(4), shots: ex(7, 43),
        demos: ex(2), score: ex(520), rating: ex(8.4), rout: ex(4),
      },
      worst: { rating: ex(4.1, 43), rout: ex(-3, 43) },
      winStreakBest: 2, winStreakCurrent: 1, lossStreakWorst: 1,
      // the trio is the TEAM's (scoreboard), not my own goals — base.goals stays mine
      goalsFor: 6, goalsAgainst: 4, goalDiff: 2, cleanSheets: 1, goalsAgainstLastMinute: 1,
      overtimeRecord: { wins: 1, losses: 0 }, oneGoalRecord: { wins: 2, losses: 1 },
    },
    splits: { byMode: { '2v2': split(1), '3v3': split(2) }, byArena: { Stadium_P: split(3) } },
    events: {
      Goal: 5, Shot: 12, Save: 4, Assist: 2, Demolish: 3, MVP: 1, Win: 2,
      CenterBall: 9, ClearBall: 6, EpicSave: 1,
      CrossbarHit: 3, CrossbarHitOffensive: 2, CrossbarHitDefensive: 1,
      HatTrick: 2, FlipReset: 0, LanceQueOJogoInventou: 4,
    },
    goals: {
      withSpeed: 4, withDist: 4, withHeight: 3, avgSpeed: 88.2, avgDist: 32.5, avgHeight: 3.1,
      fastest: ex(112), slowest: ex(41, 43), farthest: ex(74.2), closest: ex(2.1, 43),
      highest: ex(9.8), earliest: ex(21), latest: ex(322, 43),
      overtimeGoals: 1, assisted: 2,
    },
    // 2 of 3 matches have `aggregates` — the case that makes the denominator show up
    possession: { avg: 0.53, matches: 2 },
    boost: { total: 4210, avgPerMatch: 1403, matches: 2 },
    touches: { total: 210, perMatch: 70 },
    ...over,
  };
}

/** Period with no match: everything zeroed and every extreme absent (what the server returns). */
function vazio(): StatTotals {
  const d = totals();
  return {
    ...d,
    base: { ...PS, matches: 0, wins: 0, losses: 0, winRate: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, mvps: 0, shotAccuracy: 0, avgRating: 0, perGame: { goals: 0, assists: 0, saves: 0, shots: 0, score: 0 } },
    score: 0,
    time: { minutes: 0, avgMinutes: null, longest: null, overtimeMatches: 0, overtimeSeconds: 0, longestOvertime: null },
    results: { ...d.results, best: { goals: null, assists: null, saves: null, shots: null, demos: null, score: null, rating: null, rout: null }, worst: { rating: null, rout: null } },
    splits: { byMode: {}, byArena: {} },
    events: {},
    goals: { withSpeed: 0, withDist: 0, withHeight: 0, avgSpeed: null, avgDist: null, avgHeight: null, fastest: null, slowest: null, farthest: null, closest: null, highest: null, earliest: null, latest: null, overtimeGoals: 0, assisted: 0 },
    possession: { avg: null, matches: 0 },
    boost: { total: 0, avgPerMatch: null, matches: 0 },
    touches: { total: 0, perMatch: null },
  };
}

describe('lancesExtras', () => {
  it('drops the 7 Output already shows and sorts by count', () => {
    const linhas = lancesExtras(totals().events);
    expect(linhas.map((l) => l.type)).toEqual(['CenterBall', 'ClearBall', 'LanceQueOJogoInventou', 'CrossbarHit', 'HatTrick', 'EpicSave']);
  });

  it('a type with 0 is left out', () => {
    expect(lancesExtras({ FlipReset: 0, EpicSave: 2 }).map((l) => l.type)).toEqual(['EpicSave']);
  });

  it('CrossbarHit\'s two buckets become the row\'s side, not their own row', () => {
    const cb = lancesExtras(totals().events).find((l) => l.type === 'CrossbarHit')!;
    expect(cb).toMatchObject({ n: 3, off: 2, def: 1 });
    expect(lancesExtras(totals().events).some((l) => l.type.startsWith('CrossbarHitO'))).toBe(false);
  });

  it('a type the game starts emitting shows up with no fixed list', () => {
    expect(lancesExtras({ TipoNovoDoJogo: 1 })).toEqual([{ type: 'TipoNovoDoJogo', n: 1, off: null, def: null }]);
  });

  it('what\'s already in Summary doesn\'t repeat in the grid (KickoffWon)', () => {
    // a screenshot finding: "KICKOFFWON 2.570" in the grid was the same number as Summary's KPI
    expect(lancesExtras({ KickoffWon: 9, EpicSave: 1 }, ['KickoffWon']).map((l) => l.type)).toEqual(['EpicSave']);
    // without the KPI (kickoffsWon is optional in the contract), the number shows up here instead of disappearing
    expect(lancesExtras({ KickoffWon: 9 }).map((l) => l.type)).toEqual(['KickoffWon']);
  });

  it('a tie in the count has a stable order (by type)', () => {
    expect(lancesExtras({ Zulu: 2, Alfa: 2 }).map((l) => l.type)).toEqual(['Alfa', 'Zulu']);
  });
});

describe('linhasProducao', () => {
  it('demos per match comes from division (the contract doesn\'t carry perGame.demos)', () => {
    const l = linhasProducao(totals()).find((x) => x.key === 'demolicoes')!;
    expect(l.per).toBeCloseTo(1, 5);
  });

  it('possession with no measured match is null — never an invented 0%', () => {
    const l = linhasProducao(vazio()).find((x) => x.key === 'posse')!;
    expect(l.total).toBeNull();
  });

  it('the count is an integer in the total and fractional per match', () => {
    const g = linhasProducao(totals()).find((x) => x.key === 'gols')!;
    expect(g).toMatchObject({ dec: 0, decPer: 2 }); // "5" goals · "1.67" per match
  });

  it('possession and boost declare their own denominator when it\'s smaller', () => {
    const p = linhasProducao(totals());
    expect(p.find((x) => x.key === 'posse')!.de).toBe(2);
    expect(p.find((x) => x.key === 'estBoost')!.de).toBe(2);
    // a metric that applies to every match doesn't repeat the denominator (it would be noise)
    expect(p.find((x) => x.key === 'gols')!.de).toBeUndefined();
  });

  it('possession comes in percentage points and conversion carries the %', () => {
    const p = linhasProducao(totals());
    expect(p.find((x) => x.key === 'posse')!.total).toBeCloseTo(53, 5);
    expect(p.find((x) => x.key === 'estConversao')).toMatchObject({ total: 41.7, suffix: '%', per: null });
  });
});

describe('linhasSplit', () => {
  it('most played to least, and an empty split doesn\'t get in', () => {
    const { linhas, outras } = linhasSplit({ '2v2': split(1), '3v3': split(4), '1v1': split(0) });
    expect(linhas.map((x) => x.key)).toEqual(['3v3', '2v2']);
    expect(outras).toBeNull();
  });

  it('past the limit, the tail becomes ONE summed row (36 arenas isn\'t a reading)', () => {
    const rec: Record<string, SplitLine> = {};
    for (let i = 0; i < 14; i++) rec[`Arena${String(i).padStart(2, '0')}`] = split(20 - i);
    const { linhas, outras } = linhasSplit(rec, 10);
    expect(linhas).toHaveLength(10);
    expect(outras!.n).toBe(4);
    // the tail's 4: 10+9+8+7 matches, all wins in the fixture
    expect(outras!.line).toMatchObject({ matches: 34, wins: 34, losses: 0, winRate: 100 });
  });

  it('the summed row\'s rating is weighted by matches, not an average of averages', () => {
    const { outras } = linhasSplit(
      { a: split(100), b: { matches: 90, wins: 45, losses: 45, winRate: 50, avgRating: 4 }, c: { matches: 10, wins: 5, losses: 5, winRate: 50, avgRating: 9 } },
      1,
    );
    expect(outras!.line.avgRating).toBeCloseTo((4 * 90 + 9 * 10) / 100, 5); // 4.5 — not 6.5
  });
});

/* ── the mounted page (Dashboard.test.tsx pattern: only fetch is mocked) ── */

function mockFetch(payload: StatTotals): void {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const body = url.startsWith('/api/stats/totals') ? payload : { auto: [], custom: [] };
    return { ok: true, status: 200, url, json: async () => body } as Response;
  }));
}

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLDivElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  el?.remove();
  root = null; el = null;
  vi.unstubAllGlobals();
});

async function montar(payload: StatTotals): Promise<HTMLDivElement> {
  mockFetch(payload);
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root!.render(<Stats />); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  return el;
}

describe('Stats (page)', () => {
  it('empty period: just one line, no NaN, and no fabricated extreme', async () => {
    const c = await montar(vazio());
    expect(c.textContent).toContain('Sem partidas neste período.');
    expect(c.textContent).not.toContain('NaN');
    expect(c.querySelectorAll('a.est-link')).toHaveLength(0);
  });

  it('with matches: the six sections, an unknown play by its raw name, and the crossbar split by side', async () => {
    const c = await montar(totals());
    for (const secao of ['Resumo', 'Produção', 'Por modo', 'Por arena', 'Lances', 'Os gols', 'Extremos de partida', 'Resultados']) {
      expect(c.textContent).toContain(secao);
    }
    expect(c.textContent).toContain('LanceQueOJogoInventou'); // no i18n key: raw name, never disappears
    expect(c.textContent).toContain('2 ofensiva · 1 defensiva');
    expect(c.textContent).not.toContain('NaN');
  });

  it('the two hat-tricks have distinct labels and the raw "Win" doesn\'t become a play', async () => {
    const c = await montar(totals());
    expect(c.textContent).toContain('Partidas com 3+ gols'); // results.hatTricks (match)
    expect(c.textContent).toContain('marcados'); // events.HatTrick (play), in the grid
    // events.Win only exists in part of the history — W/L comes from base.wins/losses and the
    // type can't show up in the grid as if it were a counted play
    const rotulos = [...c.querySelectorAll('.est-grade .eyebrow')].map((e) => e.textContent);
    expect(rotulos).not.toContain('Vitória');
    expect(c.textContent).toContain('2–1'); // W–L from base, not from events
  });

  it('possession and boost show how many matches they come from', async () => {
    const c = await montar(totals());
    expect(c.textContent).toContain('de 2 partidas');
  });

  it('an extreme links to the match where it happened', async () => {
    const c = await montar(totals());
    const links = [...c.querySelectorAll('a.est-link')].map((a) => a.getAttribute('href'));
    expect(links).toContain('#/partidas/42');
    expect(links).toContain('#/partidas/43'); // extremes from different matches don\'t mix
  });

  it('a goal with no measured metadata shows no average (the denominator is what decides)', async () => {
    const d = totals();
    const c = await montar({ ...d, goals: { ...d.goals, avgSpeed: null, withSpeed: 0 } });
    expect(c.textContent).not.toContain('Velocidade média');
    expect(c.textContent).toContain('Distância média');
  });
});
