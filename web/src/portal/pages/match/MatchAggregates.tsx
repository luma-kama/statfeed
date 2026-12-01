// web/src/portal/pages/match/MatchAggregates.tsx
// Match aggregates: ball possession, my team's boost, and the clock (regulation
// / overtime).
import type { MatchDetail } from '../../api';
import { ownValue } from '../../../../../shared/mask-names.js';
import { nf } from '../../format';
import { tCount, useT } from '../../../i18n';
import { clock, venci } from './shared';
import type { DossieModel } from './dossieModel';

export function MatchAggregates({ d, m }: { d: MatchDetail; m: DossieModel }) {
  const { lang, t } = useT();
  const otSeconds = d.otSeconds ?? 0;
  return (
    <div className="panel-2 agregados">
      <div className="eyebrow">{t('croAgregadosTitulo')}</div>
      <div className="agg-grid">
        {d.possession && (
          <div>
            <div className="eyebrow">{t('posse')}</div>
            <div className="poss">
              <i style={{ width: `${d.possession[0] * 100}%`, background: '#1878e8' }} />
              <i style={{ width: `${d.possession[1] * 100}%`, background: '#f2842c' }} />
            </div>
            <div className="row-gap" style={{ marginTop: 8, gap: 22 }}>
              <div><b className="num">{nf(d.possession[0] * 100)}%</b> <i className="muted">{t('mTimeAzul').toLowerCase()}</i></div>
              <div><b className="num">{nf(d.possession[1] * 100)}%</b> <i className="muted">{t('mTimeLaranja').toLowerCase()}</i></div>
            </div>
          </div>
        )}
        <BoostMeuTime d={d} />
        <div>
          <div className="eyebrow">{t('colRelogio')}</div>
          <div className="row-gap" style={{ marginTop: 8, gap: 22 }}>
            <div><b className="num">{clock(m.total - otSeconds)}</b> <i className="muted">{t('croTempoNormal').toLowerCase()}</i></div>
            {otSeconds > 0 && <div><b className="num" style={{ color: '#c084fc' }}>{clock(otSeconds)}</b> <i className="muted">{t('prorrogacao').toLowerCase()}</i></div>}
            <div><b className="num">{nf(d.minutes)} min</b> <i className="muted">{t('croDoSaqueAoFim')}</i></div>
          </div>
          {m.atraso > 0 && venci(d) && <div className="nota-rodape">{t('croViradaNotaPre')}<b>{tCount(lang, 'croGolAtras', m.atraso)}</b>.</div>}
          {d.walkover === 1 && <div className="nota-rodape">{t('avisoWalkover')}</div>}
        </div>
      </div>
    </div>
  );
}

/** Boost for my team only: the Stats API never sends the opponent's (the bench's is an artifact). */
function BoostMeuTime({ d }: { d: MatchDetail }) {
  const { t } = useT();
  const meus = d.players.filter((p) => p.team === d.myTeam);
  // keyed by the raw nick: only an OWN entry counts (a nick like `constructor` must not read an inherited member)
  const spent = (name: string): number => ownValue(d.boostSpent, name) ?? 0;
  const max = Math.max(1, ...meus.map((p) => spent(p.name)));
  if (meus.every((p) => !spent(p.name))) return null;
  return (
    <div>
      <div className="eyebrow">{t('croBoostGasto')}</div>
      {meus.map((p) => (
        <div key={p.primaryId} className="barra small">
          <span className={`who${p.isMe ? ' me' : ''}`}>{p.isMe ? '★ ' : ''}{p.name}</span>
          <span className="trilho"><i style={{ width: `${(spent(p.name) / max) * 100}%`, background: '#ffd75e' }} /></span>
          <span className="val num">{spent(p.name)}</span>
        </div>
      ))}
      <div className="nota-rodape">{t('aggBoostNotaPre')}<b>{t('aggBoostNotaBold')}</b>{t('aggBoostNotaPos')}</div>
    </div>
  );
}
