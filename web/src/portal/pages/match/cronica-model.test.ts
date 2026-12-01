// web/src/portal/pages/match/cronica-model.test.ts
// montarAtos/tituloDo extracted from the component — a scenario table
// that covers the segmentation into acts and the titles derived from it.
// The titles come from dictionary templates (match.ts) — the same
// scenario table runs for pt-BR AND en, proving that the generator translates via
// template (not via code rewritten per language).
import { describe, expect, it } from 'vitest';
import { montarAtos } from './cronica-model';
import type { Lance } from './shared';

function golLance(s0: number, s1: number, gameTime: number, ot = false): Lance {
  return {
    type: 'Goal', playerName: 'X', gameTime, metadata: ot ? { ot: true } : {}, leverage: 1,
    lastTouchName: null, elapsed: 0, team: null, s0, s1, seals: [], assist: null,
  };
}

function semGol(type: string, gameTime: number, s0: number, s1: number): Lance {
  return {
    type, playerName: 'X', gameTime, metadata: {}, lastTouchName: null,
    elapsed: 0, team: null, s0, s1, seals: [], assist: null,
  };
}

const LANGS = ['pt-BR', 'en'] as const;

describe.each(LANGS)('montarAtos — tabular scenarios (%s)', (lang) => {
  const esperado = {
    abertura: { 'pt-BR': ['A abertura do placar'], en: ['Opening the Scoring'] },
    empate: { 'pt-BR': ['2 gols para começar', '2 gols até o empate'], en: ['2 Goals to Open', '2 Goals to Tie It'] },
    retomada: { 'pt-BR': 'A virada', en: 'The Comeback' },
    virada: { 'pt-BR': ['2 gols para começar', 'A virada que decidiu'], en: ['2 Goals to Open', 'The Comeback That Sealed It'] },
    multiplos: { 'pt-BR': '3 gols em 40 segundos', en: '3 Goals in 40 Seconds' },
    semGol: { 'pt-BR': 'Os segundos finais', en: 'The Final Seconds' },
    ot: { 'pt-BR': 'A prorrogação', en: 'Overtime' },
  };

  it('opening: a single goal becomes the opening act', () => {
    const atos = montarAtos([golLance(1, 0, 250)], 0, lang);
    expect(atos.map((a) => a.titulo)).toEqual(esperado.abertura[lang]);
  });

  it('tie: an act after the 1st (index > 0) that ends tied', () => {
    // act0: opens 1-0 and ties 1-1 (closes on the tie, it's the 1st act: opening title)
    // act1: the same team reclaims its own lead (2-1, no close — not a comeback)
    // and ties again (2-2), closing the 2nd act as a real tie
    const atos = montarAtos([
      golLance(1, 0, 280), golLance(1, 1, 260), golLance(2, 1, 240), golLance(2, 2, 220),
    ], 0, lang);
    expect(atos.map((a) => a.titulo)).toEqual(esperado.empate[lang]);
  });

  it('reclaim: reclaiming your own lead after a tie doesn\'t open a new act', () => {
    const atos = montarAtos([
      golLance(1, 0, 280), golLance(1, 1, 260), golLance(2, 1, 240), semGol('Save', 230, 2, 1),
    ], 0, lang);
    // if the reclaim opened its own act, we'd have 3 acts (the lone Save would form the 3rd)
    expect(atos.length).toBe(2);
    expect(atos[1].lances.length).toBe(2);
    expect(atos[1].titulo).toBe(esperado.retomada[lang]);
  });

  it('comeback: team was behind and ends the final act ahead', () => {
    const atos = montarAtos([golLance(0, 1, 280), golLance(1, 1, 260), golLance(2, 1, 240)], 0, lang);
    expect(atos.map((a) => a.titulo)).toEqual(esperado.virada[lang]);
  });

  it('multiple goals: 3+ goals by the same team in a row, no tie/change of lead', () => {
    const atos = montarAtos([
      golLance(1, 0, 280), golLance(1, 1, 260), golLance(1, 2, 240),
      golLance(1, 3, 220), golLance(1, 4, 200), golLance(1, 5, 180),
    ], 0, lang);
    expect(atos.length).toBe(3);
    expect(atos[2].gols.length).toBe(3);
    expect(atos[2].titulo).toBe(esperado.multiplos[lang]);
  });

  it('goalless stretch: leftover goalless plays at the end of regulation', () => {
    const atos = montarAtos([
      golLance(1, 0, 280), golLance(1, 1, 260), semGol('Save', 240, 1, 1), semGol('Shot', 220, 1, 1),
    ], 0, lang);
    expect(atos.length).toBe(2);
    expect(atos[1].gols.length).toBe(0);
    expect(atos[1].titulo).toBe(esperado.semGol[lang]);
  });

  it('OT: overtime always closes as its own act, with a fixed title', () => {
    const atos = montarAtos([golLance(1, 0, 280), golLance(1, 1, 260), golLance(1, 2, 20, true)], 0, lang);
    expect(atos.length).toBe(2);
    expect(atos[1].ot).toBe(true);
    expect(atos[1].gols.length).toBe(1);
    expect(atos[1].titulo).toBe(esperado.ot[lang]);
  });
});
