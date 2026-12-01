// web/src/portal/pages/match/Transmissao.tsx
// A · A Transmissao — the match as a controllable replay: a fixed scorebug, a tape with
// every play, and a playhead that moves by keyboard, click, or playback.
// Composition: state/navigation in useReplayController, the tape's geometry in
// timelineLayout, presentation in the Scorebug/TimelineTape/
// ReplayControls/GoalLadder/MatchSheet components below.
import type { MatchDetail } from '../../api';
import { nf } from '../../format';
import { useT } from '../../../i18n';
import { clock, fmt, golsDe, labelDe, montarLances, origemDoGol, pesoDoGol, totalJogo, type Lance } from './shared';
import { GoalLadder } from './GoalLadder';
import { MatchSheet } from './MatchSheet';
import { ReplayControls } from './ReplayControls';
import { Scorebug } from './Scorebug';
import { TimelineTape } from './TimelineTape';
import { layoutTimelineMarkers } from './timelineLayout';
import { useReplayController } from './useReplayController';

export default function Transmissao({ d }: { d: MatchDetail }) {
  const { t } = useT();
  const lances = montarLances(d);
  const total = totalJogo(d);
  const gols = golsDe(lances);
  const ultimoGol = gols[gols.length - 1];
  const otSeconds = d.otSeconds ?? 0;

  const { pos, sel, tocando, svgRef, x, irPara, andar, alternarPlay, reiniciar, buscar, ultimo, atual } =
    useReplayController(lances, total);

  const marcas = layoutTimelineMarkers(lances, x);

  return (
    <div className="mt-a">
      <Scorebug players={d.players} ultimo={ultimo} tocando={tocando} pos={pos} total={total} otSeconds={otSeconds} />

      <div className="fita-wrap">
        <TimelineTape
          svgRef={svgRef}
          lancesCount={lances.length}
          total={total}
          otSeconds={otSeconds}
          x={x}
          marcas={marcas}
          pos={pos}
          sel={sel}
          onBuscar={buscar}
          onMarkClick={irPara}
        />
        <ReplayControls
          lancesCount={lances.length}
          tocando={tocando}
          onAnterior={() => andar(-1)}
          onProximo={() => andar(1)}
          onTogglePlay={alternarPlay}
          onInicio={reiniciar}
        />
      </div>

      <div className="mt-cols">
        <div className="panel-2 no-ar">
          <div className="eyebrow">{t('croNoAr')}</div>
          {atual ? <NoAr l={atual} ultimoGol={ultimoGol} /> : (
            <div className="oa-vazio">
              <div className="oa-when">{t('croAntesDoSaque')}</div>
              <div className="oa-sub">{t('croAjudaPre')}<b>{t('verboReproduzir')}</b>{t('croAjudaTexto')}</div>
            </div>
          )}
        </div>
        <GoalLadder lances={lances} gols={gols} sel={sel} onSelect={irPara} />
      </div>

      <MatchSheet players={d.players} />
    </div>
  );
}

function NoAr({ l, ultimoGol }: { l: Lance; ultimoGol: Lance | undefined }) {
  const { lang, t } = useT();
  const gol = l.type === 'Goal';
  const kind = gol ? 'goal' : l.type === 'Save' || l.type === 'EpicSave' ? 'save' : 'style';
  const quando = l.metadata.ot
    ? fmt(t('croOtQuando'), { clock: clock(l.gameTime) })
    : fmt(t('croRestantes'), { clock: clock(l.gameTime) });
  const origem = gol ? origemDoGol(l, lang) : null;
  const sub = gol
    ? [origem ? `${origem[0].toUpperCase()}${origem.slice(1)}.` : null, pesoDoGol(l, ultimoGol, lang)].filter(Boolean).join(' ')
    : l.type === 'Demolish' ? t('subDemolido')
    : l.type === 'CrossbarHit' ? t('subTravessao')
    : l.type === 'Shot' ? t('subFinalizacao')
    : fmt(t('croTimeGenerico'), { cor: (l.team === 0 ? t('mTimeAzul') : t('mTimeLaranja')).toLowerCase() });

  return (
    <div className="oa" key={`${l.elapsed}-${l.type}-${l.playerName}`}>
      <div className="oa-kind">
        <span className={`oa-tag ${kind}`}>{labelDe(lang, l.type)}</span>
        <span className="oa-when">{quando}</span>
      </div>
      <div className="oa-who">{l.playerName ?? '—'}</div>
      <div className="oa-sub">{sub}</div>
      {l.seals.length > 0 && (
        <div className="oa-seals">{l.seals.map((s) => <span key={s} className="style-badge selo">{labelDe(lang, s)}</span>)}</div>
      )}
      <div className="oa-metrics">
        {l.metadata.goalSpeed != null && <div className="oa-metric"><b className="num">{Math.round(l.metadata.goalSpeed)}</b><i>{t('unidadeKmh')}</i></div>}
        {l.metadata.shotDist != null && <div className="oa-metric"><b className="num">{nf(l.metadata.shotDist)}</b><i>{t('unidadeMetros')}</i></div>}
        {l.metadata.height != null && l.seals.includes('AerialGoal') && <div className="oa-metric"><b className="num">{nf(l.metadata.height)}</b><i>{t('unidadeAltura')}</i></div>}
        {gol && <div className="oa-metric"><b className="num">{l.s0}–{l.s1}</b><i>{t('unidadePlacar')}</i></div>}
        {gol && l.leverage != null && <div className="oa-metric"><b className="num">{nf(l.leverage, 2)}</b><i>{t('unidadePesoRs')}</i></div>}
      </div>
    </div>
  );
}
