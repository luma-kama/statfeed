// web/src/portal/pages/match/dossieModel.ts
// Pure model of the Dossie: lead-advantage steps, lanes (order by team), extremes
// (strongest/farthest goal), and aggregates — separated from the JSX tree to have
// its own tests with no DOM mounting.
import type { MatchDetail } from '../../api';
import { findMe } from './me';
import { golsDe, maiorAtraso, meuPlacar, montarLances, totalJogo, type Lance } from './shared';

export interface DossieModel {
  lances: Lance[];
  gols: Lance[];
  total: number;
  meu: number;
  dele: number;
  eu: MatchDetail['players'][number] | undefined;
  melhor: MatchDetail['players'][number];
  atraso: number;
  /** order of the bands in the flow: team 0 on top, team 1 on the bottom */
  ordem: MatchDetail['players'];
  /** stepped blocks of my team's lead: [from, to, lead] */
  degraus: [number, number, number][];
  maxCh: number;
  totCh: number;
  totGols: number;
  rapido: Lance;
  longe: Lance;
}

export function buildDossieModel(d: MatchDetail): DossieModel {
  const lances = montarLances(d);
  const gols = golsDe(lances);
  const total = totalJogo(d);
  const [meu, dele] = meuPlacar(d);
  const eu = findMe(d);
  const melhor = d.players.slice().sort((a, b) => b.rating - a.rating)[0];
  const atraso = maiorAtraso(d, lances);

  const ordem = [...d.players.filter((p) => p.team === 0), ...d.players.filter((p) => p.team === 1)];

  const degraus: [number, number, number][] = [];
  let adv = 0, cursor = 0;
  for (const g of gols) { degraus.push([cursor, g.elapsed, adv]); adv += g.team === d.myTeam ? 1 : -1; cursor = g.elapsed; }
  degraus.push([cursor, total, adv]);

  const maxCh = Math.max(1, ...d.players.map((p) => p.shots));
  const totCh = d.players.reduce((a, p) => a + p.shots, 0);
  const totGols = gols.length;
  const rapido = gols.filter((g) => g.metadata.goalSpeed != null).sort((a, b) => b.metadata.goalSpeed! - a.metadata.goalSpeed!)[0];
  const longe = gols.filter((g) => g.metadata.shotDist != null).sort((a, b) => b.metadata.shotDist! - a.metadata.shotDist!)[0];

  return { lances, gols, total, meu, dele, eu, melhor, atraso, ordem, degraus, maxCh, totCh, totGols, rapido, longe };
}
