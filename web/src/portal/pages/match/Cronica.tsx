// web/src/portal/pages/match/Cronica.tsx
// C · A Cronica — the match as a news story: chapters cut by the score ITSELF
// (each act ends when the lead changes or the game ties), with the spine of
// plays from that stretch. No fixed text: the titles come from the numbers.
// All the prose (headline, deck, acts, cast) comes from dictionary
// templates (match.ts) via t/tCount/fmt — no pt-BR string written here.
import type { MatchDetail } from '../../api';
import { ownValue } from '../../../../../shared/mask-names.js';
import { fmtNota, nf } from '../../format';
import { tCount, useT } from '../../../i18n';
import { montarAtos } from './cronica-model';
import { findMe } from './me';
import {
  clock, contagemPorTipo, fmt, golsDe, labelDe, maiorAtraso, meuPlacar, montarLances,
  NAO_NARRADOS, origemDoGol, tierDe, totalJogo, venci, type Lance,
} from './shared';

/** Play type → verb key in the narration (past tense, 3rd person). No entry = the event's label. */
const VERBO_KEY: Record<string, string> = {
  Goal: 'verboGoal', Shot: 'verboShot', Save: 'verboSave', EpicSave: 'verboEpicSave',
  Demolish: 'verboDemolish', CrossbarHit: 'verboCrossbarHit',
};
/** Own entry only: an event type is text from outside, never an inherited `Object.prototype` member. */
const verbKey = (type: string): string | undefined => ownValue(VERBO_KEY, type);
const ROMANOS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export default function Cronica({ d }: { d: MatchDetail }) {
  const { lang, t } = useT();
  const lances = montarLances(d);
  // CENTER/CLEAR count (in the cast) but don't become their own row in the spine —
  // 76+57 in one session is just noise louder than signal. `lances` (full) keeps
  // feeding goals/deficit/counts; only the narration uses the filtered one.
  const narrados = lances.filter((l) => !NAO_NARRADOS.has(l.type));
  const gols = golsDe(lances);
  const atos = montarAtos(narrados, d.myTeam, lang);
  const [meu, dele] = meuPlacar(d);
  const total = totalJogo(d);
  const eu = findMe(d);
  const atraso = maiorAtraso(d, lances);
  const decisivo = gols[gols.length - 1];
  const rapido = gols.filter((g) => g.metadata.goalSpeed != null).sort((a, b) => b.metadata.goalSpeed! - a.metadata.goalSpeed!)[0];
  const hatTricks = d.players.filter((p) => p.goals >= 3);
  const centers = contagemPorTipo(lances, 'CenterBall');
  const clears = contagemPorTipo(lances, 'ClearBall');

  const manchete = d.overtime
    ? fmt(t('croMancheteOt'), { meu, dele })
    : atraso >= 2 && venci(d) ? fmt(t('croMancheteVirada'), { meu, dele })
    : Math.abs(meu - dele) >= 4 ? fmt(t('croMancheteFolgada'), { meu, dele })
    : fmt(t('croManchetePadrao'), { meu, dele });

  // The deck (cr-deck) is built from up to 4 conditional
  // fragments; with no comeback (deficit === 0) the 1st one to render stops being
  // `croEsteve` ('Was ') and becomes `croTerminouComPre` ('ended with '), which was
  // born to CONTINUE a sentence, not open one — the paragraph came out lowercase.
  // `abre` capitalizes only the fragment that's actually the first one in the
  // ASSEMBLED paragraph, whatever the combination of conditions — holds for all 11
  // languages, not just today's pt/en pair.
  let primeiroFragmento = true;
  const abre = (s: string): string => {
    if (!primeiroFragmento || !s) return s;
    primeiroFragmento = false;
    return s.charAt(0).toUpperCase() + s.slice(1);
  };

  return (
    <div className="mt-c">
      <div className="cr-hero">
        <div className="eyebrow">
          {new Date(d.startedAt).toLocaleDateString(lang, { day: '2-digit', month: 'long', year: 'numeric' })}
          {' · '}{new Date(d.startedAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}
          {' · '}{fmt(t('croFormatoEquipes'), { n: d.players.length / 2 })}
        </div>
        <h2 className="cr-headline"><em>{manchete}</em></h2>
        <p className="cr-deck">
          {atraso > 0 && <>{abre(t('croEsteve'))}<b>{tCount(lang, 'croGolAtras', atraso)}</b>{t('croE')}</>}
          {gols.length > 0 && <>{abre(t('croTerminouComPre'))}<b>{tCount(lang, 'croGolsTotal', gols.length)}</b>{fmt(t('croEmClockDeRelogio'), { clock: clock(total) })}</>}
          {hatTricks.length > 0 && <>{abre(t('croComHatTrick'))}<b>{hatTricks.map((p) => p.name).join(t('croE'))}</b></>}
          {decisivo && <>{abre(t('croUltimoSaiuDe'))}<b>{decisivo.playerName}</b>{decisivo.metadata.ot
            ? fmt(t('croComProrrogacao'), { clock: clock(decisivo.gameTime) })
            : fmt(t('croAosClock'), { clock: clock(decisivo.gameTime) })}</>}.
        </p>
        <div className="cr-band">
          <div className="lead"><b className="num">{meu}–{dele}</b><i>{t('croPlacarFinal')}</i></div>
          <div><b className="num">{gols.length}</b><i>{t('gols')}</i></div>
          {eu && <div><b className="num">{fmtNota(eu.rating)}</b><i>{t('croMeuStatfeedScore')}</i></div>}
          {d.possession && d.myTeam !== null && <div><b className="num">{nf(d.possession[d.myTeam] * 100)}%</b><i>{t('posse')}</i></div>}
          {(d.otSeconds ?? 0) > 0 && <div><b className="num">{clock(d.otSeconds!)}</b><i>{t('prorrogacao')}</i></div>}
          {rapido && <div><b className="num">{Math.round(rapido.metadata.goalSpeed!)}</b><i>{t('croKmhMaisForte')}</i></div>}
        </div>
      </div>

      {atos.map((a, i) => {
        // last goal of ANY previous act — the act right before may not have had a goal
        const anterior = atos.slice(0, i).flatMap((x) => x.gols).slice(-1)[0];
        const antes = anterior ? `${anterior.s0}–${anterior.s1}` : '0–0';
        const depois = a.gols.length ? `${a.gols.slice(-1)[0].s0}–${a.gols.slice(-1)[0].s1}` : antes;
        const lado = a.ot ? 'ot' : a.gols.length ? `t${a.gols.slice(-1)[0].team}` : 't0';
        // W.O. closes the final act with its own badge instead of the organic
        // title (the decisive-goal reading doesn't apply to an abandoned match).
        // The count doesn't change at all (Owner's decision) — it's only the closing prose.
        const titulo = d.walkover === 1 && i === atos.length - 1
          ? fmt(t('croTituloFimPor'), { o: t('walkover') })
          : a.titulo;
        return (
          <section key={i} className={`ato ${lado}`}>
            <div className="ato-rom">
              <div className="rom num">{ROMANOS[i] ?? i + 1}</div>
              <span className="quando">
                {a.ot ? `${t('prorrogacao')} · ${clock(d.otSeconds ?? 0)}` : `${clock(a.lances[0]?.gameTime)} → ${clock(a.lances[a.lances.length - 1]?.gameTime)}`}
              </span>
            </div>
            <div>
              <h3>{titulo}</h3>
              <div className="ato-placar">
                <span className="muted">{antes}</span> <span className="seta">→</span> <b className="num">{depois}</b>
              </div>
              <ul className="espinha">
                {a.lances.map((l, k) => (
                  <li key={k} className={`t${l.team}${l.type === 'Goal' ? ' gol' : ''}${l.type.includes('Save') ? ' save' : ''}`}>
                    <span className="t num">{l.metadata.ot ? '+' : ''}{clock(l.gameTime)}</span>
                    <span className="m" />
                    <span className="dsc">
                      <b className={d.players.find((p) => p.name === l.playerName)?.isMe ? 'me' : ''}>{l.playerName}</b>{' '}
                      {verbKey(l.type) ? t(verbKey(l.type)!) : labelDe(lang, l.type).toLowerCase()}
                      {l.seals.map((s) => <span key={s} className="style-badge selo">{labelDe(lang, s)}</span>)}
                      {l.type === 'Goal' && <span className="sc num">{l.s0}–{l.s1}</span>}
                      {l.type === 'Goal' && (
                        <div className="meta">
                          {[
                            l.metadata.goalSpeed != null ? `${Math.round(l.metadata.goalSpeed)} ${t('unidadeKmh')}` : null,
                            l.metadata.shotDist != null ? `${nf(l.metadata.shotDist)} m` : null,
                            l.metadata.height != null && l.seals.includes('AerialGoal') ? `${nf(l.metadata.height)} m ${t('unidadeAltura')}` : null,
                            l.leverage != null ? `${t('unidadePesoRs')} ${nf(l.leverage, 2)}` : null,
                            origemDoGol(l, lang),
                          ].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        );
      })}

      <h3 className="cr-sec">{t('croElenco')}</h3>
      <div className="cr-cast">
        {d.players.slice().sort((a, b) => b.rating - a.rating).map((p) => (
          <div key={p.primaryId} className={`cr-card t${p.team}${p.isMe ? ' me' : ''}`}>
            <div>
              <div className="papel">{papelDe(p, d, gols, t)}</div>
              <h4>{p.isMe ? '★ ' : ''}{p.name}</h4>
              <div className="linha num">
                {p.goals}{t('sigGols')} · {p.assists}{t('sigAssist')} · {p.saves}{t('sigDefesas')} · {p.shots}{t('sigChutes')} · {p.demos}{t('sigDemos')}
                {' · '}{centers.get(p.name) ?? 0}{t('sigCenter')} · {clears.get(p.name) ?? 0}{t('sigClear')}
                {' · '}{p.score} {t('pts').toLowerCase()} · {p.touches} {t('toques').toLowerCase()}
              </div>
            </div>
            <div className="rs">
              <b className={`num ${tierDe(p.rating)}`}>{fmtNota(p.rating)}</b>
              <i>{t('mStatfeedScoreLabel')}</i>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Player's role in the match, derived from their numbers. */
function papelDe(p: MatchDetail['players'][number], d: MatchDetail, gols: Lance[], t: (chave: string) => string): string {
  const melhor = d.players.slice().sort((a, b) => b.rating - a.rating)[0];
  const perdeu = (p.team === d.myTeam) !== venci(d);
  const decisivo = gols[gols.length - 1];
  if (decisivo?.playerName === p.name && decisivo.metadata.ot) return t('papelDecisivoOt');
  if (p.name === melhor.name) return perdeu ? t('papelMelhorPerdeu') : t('papelMelhor');
  if (p.goals >= 3) return t('papelHatTrick');
  if (p.saves >= 5) return t('papelMuralha');
  if (p.assists >= 2) return t('papelGarcom');
  if (p.touches === Math.min(...d.players.map((q) => q.touches))) return t('papelDiscreto');
  return t('papelCoadjuvante');
}
