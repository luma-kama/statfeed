import { describe, expect, it } from 'vitest';
import {
  tournamentClosure,
  tournamentIntensity,
  tournamentLetreiro,
  tournamentPath,
  tournamentVisible,
  type TournamentView,
} from './tournament';

const BASE: TournamentView = {
  status: 'em_andamento',
  round: 'QF',
  seriesScore: { mine: 0, theirs: 0 },
  gamesPlayed: 3,
  usedSecondChance: false,
  startedAt: '2026-08-14T10:00:00.000Z',
  closedAt: null,
  finalOpponent: null,
  lastEvent: 'none',
};

describe('tournamentVisible — golden rule: no run OR an expired run, HUD stays quiet', () => {
  it('null (fetch hasn\'t arrived yet) → invisible', () => {
    expect(tournamentVisible(null)).toBe(false);
  });
  it("status 'nenhuma' → invisible", () => {
    expect(tournamentVisible({ ...BASE, status: 'nenhuma' })).toBe(false);
  });
  it("status 'expirada' → invisible (dies quietly)", () => {
    expect(tournamentVisible({ ...BASE, status: 'expirada' })).toBe(false);
  });
  it('em_andamento/campeao/eliminado/abandonada → visible', () => {
    for (const status of ['em_andamento', 'campeao', 'eliminado', 'abandonada'] as const) {
      expect(tournamentVisible({ ...BASE, status })).toBe(true);
    }
  });
});

describe('tournamentPath — title path', () => {
  it('a closed run (round null) has no path — uses tournamentClosure', () => {
    expect(tournamentPath({ ...BASE, round: null })).toEqual([]);
  });

  it('QF active: R1/R2 passed, QF current, SF/F hollow (future)', () => {
    const slots = tournamentPath({ ...BASE, round: 'QF' });
    expect(slots).toEqual([
      { round: 'R1', state: 'passed' },
      { round: 'R2', state: 'passed' },
      { round: 'QF', state: 'current' },
      { round: 'SF', state: 'hollow' },
      { round: 'F', state: 'hollow' },
    ]);
  });

  it('R1 active: nothing passed yet, the rest hollow', () => {
    const slots = tournamentPath({ ...BASE, round: 'R1' });
    expect(slots[0]).toEqual({ round: 'R1', state: 'current' });
    expect(slots.slice(1).every((s) => s.state === 'hollow')).toBe(true);
  });
});

describe('tournamentClosure — closure record', () => {
  it('em_andamento/nenhuma/expirada → null (nothing has closed yet)', () => {
    expect(tournamentClosure({ ...BASE, status: 'em_andamento' })).toBeNull();
    expect(tournamentClosure({ ...BASE, status: 'nenhuma' })).toBeNull();
    expect(tournamentClosure({ ...BASE, status: 'expirada' })).toBeNull();
  });

  it('closed campeao returns status+gamesPlayed+finalOpponent', () => {
    const view: TournamentView = {
      ...BASE, status: 'campeao', round: null, seriesScore: null, gamesPlayed: 8,
      closedAt: '2026-08-14T12:00:00.000Z', finalOpponent: ['Rival1', 'Rival2'],
    };
    expect(tournamentClosure(view)).toEqual({ status: 'campeao', gamesPlayed: 8, finalOpponent: ['Rival1', 'Rival2'] });
  });

  it('abandonada is also a closure (its own label, not "eliminado")', () => {
    expect(tournamentClosure({ ...BASE, status: 'abandonada', round: null, seriesScore: null, gamesPlayed: 2 }))
      .toEqual({ status: 'abandonada', gamesPlayed: 2, finalOpponent: null });
  });
});

describe('tournamentLetreiro — intro round marquee', () => {
  it('inactive run (closed/none) → no marquee', () => {
    expect(tournamentLetreiro({ ...BASE, status: 'campeao', round: null, seriesScore: null })).toBeNull();
    expect(tournamentLetreiro({ ...BASE, status: 'nenhuma' })).toBeNull();
  });

  it('single-game round (R1/R2/QF) has no game number — it\'s always game 1', () => {
    expect(tournamentLetreiro({ ...BASE, round: 'QF', seriesScore: { mine: 0, theirs: 0 } }))
      .toEqual({ round: 'QF', gameNumber: null });
  });

  it('MD3 round (SF/F): game number = mine+theirs+1', () => {
    expect(tournamentLetreiro({ ...BASE, round: 'SF', seriesScore: { mine: 1, theirs: 0 } }))
      .toEqual({ round: 'SF', gameNumber: 2 });
    expect(tournamentLetreiro({ ...BASE, round: 'F', seriesScore: { mine: 0, theirs: 0 } }))
      .toEqual({ round: 'F', gameNumber: 1 });
  });
});

describe('tournamentIntensity — the 3 intensities of the advance scene', () => {
  it("'advance'/'segunda_chance' → faixa (regular advance)", () => {
    expect(tournamentIntensity({ round: 'R1', seriesScore: { mine: 0, theirs: 0 }, status: 'em_andamento', event: 'advance' })).toBe('faixa');
    expect(tournamentIntensity({ round: 'R1', seriesScore: { mine: 0, theirs: 0 }, status: 'em_andamento', event: 'segunda_chance' })).toBe('faixa');
  });
  it("'eliminado' → eliminado (plain)", () => {
    expect(tournamentIntensity({ round: 'QF', seriesScore: { mine: 0, theirs: 0 }, status: 'eliminado', event: 'eliminado' })).toBe('eliminado');
  });
  it("'campeao' → campeao (golden take-over)", () => {
    expect(tournamentIntensity({ round: 'F', seriesScore: { mine: 2, theirs: 0 }, status: 'campeao', event: 'campeao' })).toBe('campeao');
  });
  it("'none' should never arrive (advanceSignal already filters it), but the frontend doesn't trust it blindly → null", () => {
    expect(tournamentIntensity({ round: 'R1', seriesScore: { mine: 0, theirs: 0 }, status: 'em_andamento', event: 'none' })).toBeNull();
  });
});
