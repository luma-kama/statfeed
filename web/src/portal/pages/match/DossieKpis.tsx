// web/src/portal/pages/match/DossieKpis.tsx
// Dossie summary cards: score, my Statfeed Score, possession, and goal extremes.
import type { MatchDetail } from '../../api';
import { fmtNota, nf, notaPercentilLinha } from '../../format';
import { useT } from '../../../i18n';
import { clock, fmt, venci } from './shared';
import type { DossieModel } from './dossieModel';

export function DossieKpis({ d, m }: { d: MatchDetail; m: DossieModel }) {
  const { lang, t } = useT();
  return (
    <div className="v3-kpis">
      <Kpi cls="me" v={`${m.meu}–${m.dele}`} l={t('croPlacarFinal')} s={d.overtime ? t('croDecididoNaProrrogacao') : venci(d) ? t('vitoria').toLowerCase() : t('derrota').toLowerCase()} />
      {m.eu && (
        <Kpi
          cls="me"
          v={fmtNota(m.eu.rating)}
          l={t('croMeuStatfeedScore')}
          s={`${m.eu.goals}${t('sigGols')} · ${m.eu.assists}${t('sigAssist')} · ${m.eu.saves}${t('sigDefesas')}`}
          // percentile of MY rating, alongside the "that's me" card — disappears when absent
          extra={d.notaPercentil ? notaPercentilLinha(lang, d.notaPercentil) : undefined}
        />
      )}
      {d.possession && d.myTeam !== null && (
        <Kpi cls="hi" v={`${nf(d.possession[d.myTeam] * 100)}%`} l={t('croPossePartida')} s={fmt(t('croPctAdversario'), { pct: nf(d.possession[d.myTeam === 0 ? 1 : 0] * 100) })} />
      )}
      <Kpi v={String(m.totGols)} l={t('croGolsNaPartida')} s={fmt(t('croEmClockDeRelogio'), { clock: clock(m.total) })} />
      {m.rapido && <Kpi cls="hi" v={`${Math.round(m.rapido.metadata.goalSpeed!)} km/h`} l={t('croGolMaisForte')} s={`${m.rapido.playerName} · ${clock(m.rapido.gameTime)}`} />}
      {m.longe && <Kpi cls="rec" v={`${nf(m.longe.metadata.shotDist!)} m`} l={t('croGolMaisDistante')} s={`${m.longe.playerName} · ${clock(m.longe.gameTime)}`} />}
    </div>
  );
}

function Kpi({ cls = '', v, l, s, extra }: { cls?: string; v: string; l: string; s: string; extra?: string }) {
  return (
    <div className={`v3-kpi kpi-${cls}`}>
      <span className="eyebrow">{l}</span>
      <b className="num">{v}</b>
      <div className="d"><span className="muted">{s}</span></div>
      {extra && <div className="d"><span className="muted">{extra}</span></div>}
    </div>
  );
}
