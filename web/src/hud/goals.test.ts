import { describe, expect, it } from 'vitest';
import { nextGoals } from './goals';

const best = (id: string, value: number) => ({ id, label: id.toUpperCase(), value });

describe('nextGoals', () => {
  it('chaseable records: the 2 with the lowest value, asking for value+1', () => {
    const gs = nextGoals(
      [best('goals', 6), best('assists', 3), best('saves', 4), best('demos', 5), best('score', 1069)],
      0,
    );
    // The label translates by id (recordLabel), no longer passes through the server's
    // raw label — 'ASSISTS'/'SAVES' used to become the pt-BR "most assists"/"most saves" texts.
    expect(gs.map((g) => g.label)).toEqual(['Mais assistências (3)', 'Mais defesas (4)']);
    expect(gs[0]).toEqual({ icon: 'assist', label: 'Mais assistências (3)', value: 'faça 4' });
    // score/rating/blowout are not single-match goals
    expect(gs.some((g) => g.label.includes('Pontuação') || g.label.includes('SCORE'))).toBe(false);
  });

  it('round match count: next multiple of 10, always ahead', () => {
    const ultima = (total: number) => nextGoals([], total).at(-1);
    expect(ultima(56)).toEqual({ icon: 'ball', label: 'PARTIDA Nº 60', value: 'em 4 jogos' });
    expect(ultima(59)?.value).toBe('é a próxima!');
    expect(ultima(60)?.label).toBe('PARTIDA Nº 70'); // 60 is already past
    expect(ultima(0)).toBeUndefined();
  });

  it('with no history at all, no goals (the panel disappears)', () => {
    expect(nextGoals([], 0)).toEqual([]);
  });

  it('lang="en": "value", the record label and the round-match label translate, without breaking the pt-BR default', () => {
    const gs = nextGoals([best('goals', 6), best('assists', 3)], 56, 'en');
    expect(gs[0]).toEqual({ icon: 'assist', label: 'Most assists (3)', value: 'reach 4' });
    expect(gs.at(-1)).toEqual({ icon: 'ball', label: 'Match #60', value: 'in 4 matches' });
    expect(nextGoals([], 59, 'en').at(-1)?.value).toBe("it's next!");
  });
});
