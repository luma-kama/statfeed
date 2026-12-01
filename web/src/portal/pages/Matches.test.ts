// web/src/portal/pages/Matches.test.ts
import { describe, expect, it } from 'vitest';
import { buildMatchRows, filterAndSortMatches, golPl, resumoDaJanela, reviverPorques, selectMatchWindow, sinopse, type Linha } from './Matches';
import { arenaLabel } from './dash/shared';
import type { MatchListRow } from '../api';

/** Minimal valid base; each test overrides only what matters for its case. */
function linha(over: Partial<Linha>): Linha {
  return {
    id: 1, guid: 'g', startedAt: '2026-07-22T18:16:10.418Z', endedAt: '2026-07-22T18:24:34.008Z',
    map: 'Salty Shores', team: 1, myScore: 4, theirScore: 5, outcome: 'win', minutes: 8,
    goals: 1, assists: 0, saves: 0, shots: 1, demos: 0, score: 100, rating: 6,
    otSeconds: null, endedReason: 'ended', maxDeficit: 0, bestGoalSpeed: null,
    arena: 'Salty Shores', env: null, virada: false, hatTrick: false,
    ...over,
  };
}

describe('golPl', () => {
  it('singular/plural of "gol" in pt-BR and "goal" in en', () => {
    expect(golPl('pt-BR', 1)).toBe('gol');
    expect(golPl('pt-BR', 2)).toBe('gols');
    expect(golPl('en', 1)).toBe('goal');
    expect(golPl('en', 2)).toBe('goals');
  });
});

describe('sinopse', () => {
  it('overtime: same rule in pt-BR and en, no plural (abbreviated seconds)', () => {
    const m = linha({ otSeconds: 61 });
    expect(sinopse('pt-BR', m)).toBe('Empatou no tempo normal e se decidiu com 61s de prorrogação.');
    expect(sinopse('en', m)).toBe('Tied in regulation, decided by 61s of overtime.');
  });

  it('comeback: pluralizes "gol(s)" / "goal(s)" by the deficit size via Intl.PluralRules', () => {
    const umGol = linha({ virada: true, maxDeficit: 1, myScore: 3, theirScore: 2 });
    expect(sinopse('pt-BR', umGol)).toBe('Esteve 1 gol atrás e venceu por 3–2.');
    expect(sinopse('en', umGol)).toBe('Was down by 1 goal and won 3–2.');

    const doisGols = linha({ virada: true, maxDeficit: 2, myScore: 3, theirScore: 2 });
    expect(sinopse('pt-BR', doisGols)).toBe('Esteve 2 gols atrás e venceu por 3–2.');
    expect(sinopse('en', doisGols)).toBe('Was down by 2 goals and won 3–2.');
  });

  it('never behind and still lost: fixed phrase, no count', () => {
    const m = linha({ outcome: 'loss', maxDeficit: 0, myScore: 2, theirScore: 3 });
    expect(sinopse('pt-BR', m)).toContain('Nunca esteve atrás');
    expect(sinopse('en', m)).toContain('never behind');
  });

  it('multiple goals: pluralizes goals and shots in both languages', () => {
    const m = linha({ goals: 3, shots: 5, maxDeficit: 0 });
    expect(sinopse('pt-BR', m)).toBe('Seus 3 gols em 5 finalizações.');
    expect(sinopse('en', m)).toBe('Your 3 goals in 5 shots.');
  });

  it('blowout: a cruise (win) or a rout (loss)', () => {
    const vitoria = linha({ outcome: 'win', myScore: 6, theirScore: 1, goals: 1, maxDeficit: 0 });
    expect(sinopse('pt-BR', vitoria)).toBe('Passeio de 6–1.');
    expect(sinopse('en', vitoria)).toBe('Cruised 6–1.');

    const derrota = linha({ outcome: 'loss', myScore: 1, theirScore: 6, goals: 1, maxDeficit: 1 });
    expect(sinopse('pt-BR', derrota)).toBe('Atropelo: 6–1 contra.');
    expect(sinopse('en', derrota)).toBe('Blown out 6–1.');
  });

  it('default case: total goals in the match and the difference', () => {
    const m = linha({ myScore: 3, theirScore: 2, goals: 1, maxDeficit: 1 });
    expect(sinopse('pt-BR', m)).toBe('5 gols na partida, decidida por 1.');
    expect(sinopse('en', m)).toBe('5 goals in the match, decided by 1.');
  });
});

describe('reviverPorques (I18N-068 — the "worth reliving" whys, dictionary-driven, no per-language branch)', () => {
  it('pt-BR and en are byte-identical to the pre-I18N-068 hardcoded text', () => {
    const ot = linha({ id: 1, otSeconds: 61 });
    const virada = linha({ id: 2, virada: true, maxDeficit: 3, myScore: 4, theirScore: 3 });
    const golUnico = linha({ id: 3, myScore: 3, theirScore: 2 });
    const janela = [ot, virada, golUnico];

    expect(reviverPorques(janela, 'pt-BR').map((r) => r.porque)).toEqual([
      'prorrogação', 'virada no tempo normal', 'decidida por um gol',
    ]);
    expect(reviverPorques(janela, 'en').map((r) => r.porque)).toEqual([
      'overtime', 'comeback in regulation', 'decided by one goal',
    ]);
  });

  it('"virada de N": the catch-all loop picks it up once rule 2 already claimed the top comeback; text is byte-identical to before (no unit noun to pluralize)', () => {
    // topComeback wins rule 2 ("virada no tempo normal") for having the higher weight;
    // segundaVirada — a comeback too, but already-lower priority — falls through to the loop.
    const topComeback = linha({ id: 1, virada: true, maxDeficit: 1, myScore: 100, theirScore: 99 });
    const segundaVirada = linha({ id: 2, virada: true, maxDeficit: 5, myScore: 6, theirScore: 1 });
    const janela = [topComeback, segundaVirada];

    expect(reviverPorques(janela, 'pt-BR').map((r) => r.porque)).toEqual(['virada no tempo normal', 'virada de 5']);
    expect(reviverPorques(janela, 'en').map((r) => r.porque)).toEqual(['comeback in regulation', '5-goal comeback']);
  });

  it('jogo aberto: the catch-all for a close, non-comeback match with weight >= 50', () => {
    const aberto = linha({ myScore: 5, theirScore: 2, maxDeficit: 5, virada: false, otSeconds: null });
    expect(reviverPorques([aberto], 'pt-BR')[0].porque).toBe('jogo aberto');
    expect(reviverPorques([aberto], 'en')[0].porque).toBe('open game');
  });

  it('de and ja: no leftover pt-BR text, and the plural engine picks a real singular/plural form in de', () => {
    // dominant always wins rule 2 ("virada no tempo normal") by weight, so the paired
    // match falls through to the loop's viradaDe — same trick as the test above.
    const dominant = linha({ id: 1, virada: true, maxDeficit: 1, myScore: 100, theirScore: 99, otSeconds: null });
    const umGol = linha({ id: 2, virada: true, maxDeficit: 1, myScore: 2, theirScore: 1, otSeconds: null });
    const tresGols = linha({ id: 3, virada: true, maxDeficit: 3, myScore: 4, theirScore: 1, otSeconds: null });

    const porqueUm = reviverPorques([dominant, umGol], 'de')[1].porque;
    expect(porqueUm).toBe('Comeback von 1 Tor');
    const porqueTres = reviverPorques([dominant, tresGols], 'de')[1].porque;
    expect(porqueTres).toBe('Comeback von 3 Toren');
    for (const porque of [porqueUm, porqueTres]) expect(porque).not.toMatch(/virada|\bgol\b/i);

    const ot = linha({ otSeconds: 90 });
    expect(reviverPorques([ot], 'ja')[0].porque).toBe('オーバータイム');
  });

  it('empty window (estado zero): no candidates, no crash', () => {
    expect(reviverPorques([], 'pt-BR')).toEqual([]);
  });
});

/** Minimal valid MatchListRow base — raw payload, before buildMatchRows derives arena/comeback/hat-trick. */
function raw(over: Partial<MatchListRow>): MatchListRow {
  return {
    id: 1, guid: 'g', startedAt: '2026-07-22T18:16:10.418Z', endedAt: '2026-07-22T18:24:34.008Z',
    map: 'Salty Shores', team: 1, myScore: 4, theirScore: 5, outcome: 'win', minutes: 8,
    goals: 1, assists: 0, saves: 0, shots: 1, demos: 0, score: 100, rating: 6,
    otSeconds: null, endedReason: 'ended', maxDeficit: 0, bestGoalSpeed: null,
    ...over,
  };
}

describe('buildMatchRows', () => {
  it('derives arena/env from arenaLabel(map)', () => {
    const [row] = buildMatchRows([raw({ map: 'Salty Shores' })]);
    const esperado = arenaLabel('Salty Shores');
    expect(row.arena).toBe(esperado.name);
    expect(row.env).toBe(esperado.env);
  });

  it('comeback: only when it won with a max deficit >= 2', () => {
    expect(buildMatchRows([raw({ outcome: 'win', maxDeficit: 2 })])[0].virada).toBe(true);
    expect(buildMatchRows([raw({ outcome: 'win', maxDeficit: 1 })])[0].virada).toBe(false);
    expect(buildMatchRows([raw({ outcome: 'loss', maxDeficit: 2 })])[0].virada).toBe(false);
  });

  it('hat-trick: goals >= 3', () => {
    expect(buildMatchRows([raw({ goals: 3 })])[0].hatTrick).toBe(true);
    expect(buildMatchRows([raw({ goals: 2 })])[0].hatTrick).toBe(false);
  });

  it('missing or empty data becomes an empty list', () => {
    expect(buildMatchRows(null)).toEqual([]);
    expect(buildMatchRows(undefined)).toEqual([]);
    expect(buildMatchRows([])).toEqual([]);
  });

  // `carried` already comes computed from the server (matchesForList) — buildMatchRows
  // only spreads (...m), it must not alter or drop the field.
  it('carried: passes straight through from the payload, no recalculation', () => {
    expect(buildMatchRows([raw({ carried: true })])[0].carried).toBe(true);
    expect(buildMatchRows([raw({ carried: false })])[0].carried).toBe(false);
    expect(buildMatchRows([raw({})])[0].carried).toBeUndefined();
  });
});

// post-outage resume: the abandoned match shows up in the table and is out of EVERY number.
describe('resumoDaJanela', () => {
  it('the invented loss: 1 win + 1 abandoned is 1W–0L, never 1W–1L', () => {
    const r = resumoDaJanela([linha({ id: 1, outcome: 'win' }), linha({ id: 2, outcome: 'abandoned' })]);
    expect([r.vitorias, r.derrotas]).toEqual([1, 0]);
    expect(r.contam.map((m) => m.id)).toEqual([1]);
    expect(r.abandonadas).toBe(1);
  });

  it('out of the SFS average and the goal sum', () => {
    const r = resumoDaJanela([
      linha({ id: 1, outcome: 'win', rating: 8, goals: 2 }),
      linha({ id: 2, outcome: 'abandoned', rating: 0, goals: 1 }),
    ]);
    expect(r.rsMedio).toBe(8); // not 4 — a missing rating isn't a zero rating
    expect(r.gols).toBe(2); // not 3 — the fragment's goal doesn't count toward the period total
  });

  it('a window of only abandoned matches: no aggregate, but the count exists (no division by zero)', () => {
    const r = resumoDaJanela([linha({ id: 1, outcome: 'abandoned' })]);
    expect(r.contam).toEqual([]);
    expect(r.rsMedio).toBe(0);
    expect(r.gols).toBe(0);
    expect(r.abandonadas).toBe(1);
  });

  it('with no abandoned matches at all, the numbers are exactly what they were before', () => {
    const r = resumoDaJanela([
      linha({ id: 1, outcome: 'win', rating: 7, goals: 1 }),
      linha({ id: 2, outcome: 'loss', rating: 5, goals: 0 }),
    ]);
    expect([r.vitorias, r.derrotas, r.abandonadas]).toEqual([1, 1, 0]);
    expect(r.rsMedio).toBe(6);
    expect(r.gols).toBe(1);
  });
});

describe('selectMatchWindow', () => {
  const now = Date.parse('2026-08-10T00:00:00.000Z');
  const diaMs = 864e5;

  it('dias === 0 returns everything, no date filtering', () => {
    const antiga = linha({ id: 1, startedAt: new Date(now - 9999 * diaMs).toISOString() });
    expect(selectMatchWindow([antiga], 0, now)).toEqual([antiga]);
  });

  it('the day limit is exclusive (>): exactly at the cutoff is out, 1ms later is in', () => {
    const noLimite = linha({ id: 1, startedAt: new Date(now - 7 * diaMs).toISOString() });
    const depoisDoLimite = linha({ id: 2, startedAt: new Date(now - 7 * diaMs + 1).toISOString() });
    const antesDoLimite = linha({ id: 3, startedAt: new Date(now - 7 * diaMs - 1).toISOString() });

    const janela = selectMatchWindow([noLimite, depoisDoLimite, antesDoLimite], 7, now);
    expect(janela.map((m) => m.id)).toEqual([2]);
  });
});

describe('filterAndSortMatches', () => {
  const semFiltro = { res: null as 'win' | 'loss' | null, flags: new Set<'ot' | 'virada' | 'hat' | 'wo'>(), arena: '' };
  const ordPadrao = { campo: 'startedAt' as const, dir: -1 as const };

  it('filters by result', () => {
    const vitoria = linha({ id: 1, outcome: 'win' });
    const derrota = linha({ id: 2, outcome: 'loss' });
    const r = filterAndSortMatches([vitoria, derrota], 'win', semFiltro.flags, '', ordPadrao);
    expect(r.map((m) => m.id)).toEqual([1]);
  });

  it('filters by the OT flag', () => {
    const comOt = linha({ id: 1, otSeconds: 61 });
    const semOt = linha({ id: 2, otSeconds: null });
    const flags = new Set<'ot' | 'virada' | 'hat' | 'wo'>(['ot']);
    const r = filterAndSortMatches([comOt, semOt], null, flags, '', ordPadrao);
    expect(r.map((m) => m.id)).toEqual([1]);
  });

  it('filters by the comeback flag', () => {
    const comVirada = linha({ id: 1, virada: true });
    const semVirada = linha({ id: 2, virada: false });
    const flags = new Set<'ot' | 'virada' | 'hat' | 'wo'>(['virada']);
    const r = filterAndSortMatches([comVirada, semVirada], null, flags, '', ordPadrao);
    expect(r.map((m) => m.id)).toEqual([1]);
  });

  it('filters by the hat-trick flag', () => {
    const comHat = linha({ id: 1, hatTrick: true });
    const semHat = linha({ id: 2, hatTrick: false });
    const flags = new Set<'ot' | 'virada' | 'hat' | 'wo'>(['hat']);
    const r = filterAndSortMatches([comHat, semHat], null, flags, '', ordPadrao);
    expect(r.map((m) => m.id)).toEqual([1]);
  });

  it('filters by the WO flag (forfeit)', () => {
    const comWo = linha({ id: 1, endedReason: 'forfeit' });
    const semWo = linha({ id: 2, endedReason: 'ended' });
    const flags = new Set<'ot' | 'virada' | 'hat' | 'wo'>(['wo']);
    const r = filterAndSortMatches([comWo, semWo], null, flags, '', ordPadrao);
    expect(r.map((m) => m.id)).toEqual([1]);
  });

  // post-outage resume: an abandoned match isn't a loss, so the "Losses"
  // filter can't catch it — the same mistake as the counter, just in the interaction.
  it('the loss filter ignores the abandoned match', () => {
    const derrota = linha({ id: 1, outcome: 'loss' });
    const abandonada = linha({ id: 2, outcome: 'abandoned' });
    const r = filterAndSortMatches([derrota, abandonada], 'loss', semFiltro.flags, '', ordPadrao);
    expect(r.map((m) => m.id)).toEqual([1]);
  });

  it('filters by arena', () => {
    const salty = linha({ id: 1, arena: 'Salty Shores' });
    const dfh = linha({ id: 2, arena: 'DFH Stadium' });
    const r = filterAndSortMatches([salty, dfh], null, semFiltro.flags, 'DFH Stadium', ordPadrao);
    expect(r.map((m) => m.id)).toEqual([2]);
  });

  const linhasOrdenaveis = [
    linha({ id: 1, startedAt: '2026-07-01T00:00:00.000Z', rating: 5, goals: 1, myScore: 1, theirScore: 5 }), // diff -4
    linha({ id: 2, startedAt: '2026-07-03T00:00:00.000Z', rating: 9, goals: 3, myScore: 5, theirScore: 1 }), // diff +4
    linha({ id: 3, startedAt: '2026-07-02T00:00:00.000Z', rating: 7, goals: 2, myScore: 3, theirScore: 3 }), // diff 0
  ];

  it.each([
    ['startedAt', 1, [1, 3, 2]],
    ['startedAt', -1, [2, 3, 1]],
    ['rating', 1, [1, 3, 2]],
    ['rating', -1, [2, 3, 1]],
    ['goals', 1, [1, 3, 2]],
    ['goals', -1, [2, 3, 1]],
    ['diff', 1, [1, 3, 2]],
    ['diff', -1, [2, 3, 1]],
  ] as const)('sorts by %s, direction %i', (campo, dir, esperado) => {
    const r = filterAndSortMatches(linhasOrdenaveis, null, semFiltro.flags, '', { campo, dir });
    expect(r.map((m) => m.id)).toEqual(esperado);
  });
});
