// web/src/portal/pages/match/cronica-model.ts
// Segmentation of the Cronica into acts (chapters cut by the score
// itself) and the titles derived from them — extracted from the component to have
// tabular tests with no DOM mounting.
// The titles come from dictionary templates (match.ts), not hand-written pt-BR
// strings, with plural via tCount — translating to another language
// translates the templates, not this code.
import { t, tCount } from '../../../i18n';
import type { Lance } from './shared';

export interface Ato { gols: Lance[]; lances: Lance[]; titulo: string; ot: boolean }

/**
 * Cuts the match into acts: an act closes when the lead CHANGES hands (includes
 * passing through a tie). Overtime is always its own act.
 */
export function montarAtos(lances: Lance[], myTeam: number | null, lang: string): Ato[] {
  const atos: Ato[] = [];
  let buf: Lance[] = [];
  /** last NON-null leader: passing through a tie can't erase who was ahead */
  let ultimoLider: number | null = null;

  const fechar = (ot: boolean) => {
    if (buf.length === 0) return;
    atos.push({ gols: buf.filter((l) => l.type === 'Goal'), lances: buf, titulo: '', ot });
    buf = [];
  };

  for (const l of lances) {
    if (l.metadata.ot && buf.some((b) => !b.metadata.ot)) fechar(false); // OT is always its own act
    buf.push(l);
    if (l.type !== 'Goal' || l.metadata.ot) continue;
    const novoLider = l.s0 === l.s1 ? null : l.s0 > l.s1 ? 0 : 1;
    // the chapter closes on a tie (natural end) or when the lead changes hands
    const empatou = novoLider === null;
    const trocou = ultimoLider !== null && novoLider !== null && novoLider !== ultimoLider;
    if (empatou || trocou) fechar(false);
    if (novoLider !== null) ultimoLider = novoLider;
  }
  fechar(lances.some((l) => l.metadata.ot));

  // a real comeback requires having BEEN behind at some point (QA: reclaiming your
  // own lead after a tie is not a comeback)
  const meuAtras = myTeam !== null
    && lances.some((l) => l.type === 'Goal' && (myTeam === 0 ? l.s0 < l.s1 : l.s1 < l.s0));

  // "last" for title purposes = last one in regulation (overtime has its own title)
  return atos.map((a, i) => ({ ...a, titulo: tituloDo(a, i, atos.length, myTeam, i === atos.length - 1 || !!atos[i + 1]?.ot, meuAtras, lang) }));
}

/** Title derived from what happened in the act, via dictionary templates — nothing hand-written. */
export function tituloDo(a: Ato, i: number, n: number, myTeam: number | null, ultimoNormal: boolean, meuAtras: boolean, lang: string): string {
  if (a.ot) return t(lang, 'croTituloProrrogacao');
  const g = a.gols;
  // a goalless stretch is pressure that didn't turn into a score — at the end of regulation it has its own name
  if (g.length === 0) return t(lang, ultimoNormal ? 'croTituloSegundosFinais' : 'croTituloSemGols');
  const ultimo = g[g.length - 1];
  const meu = myTeam === null ? null : (myTeam === 0 ? ultimo.s0 : ultimo.s1);
  const dele = myTeam === null ? null : (myTeam === 0 ? ultimo.s1 : ultimo.s0);
  if (i === 0) return g.length === 1 ? t(lang, 'croTituloAbertura') : tCount(lang, 'croTituloGolsParaComecar', g.length);
  if (i === n - 1 && meuAtras && meu !== null && dele !== null && meu > dele) return t(lang, 'croTituloViradaDecidiu');
  if (ultimo.s0 === ultimo.s1) return g.length === 1 ? t(lang, 'croTituloEmpate') : tCount(lang, 'croTituloGolsAteEmpate', g.length);
  if (g.length >= 3) {
    const span = (g[0].gameTime ?? 0) - (ultimo.gameTime ?? 0);
    return tCount(lang, 'croTituloGolsEmSegundos', g.length).replace('{s}', String(Math.round(Math.abs(span))));
  }
  return meu !== null && dele !== null && meu > dele ? t(lang, 'croTituloVirada') : t(lang, 'croTituloResposta');
}
