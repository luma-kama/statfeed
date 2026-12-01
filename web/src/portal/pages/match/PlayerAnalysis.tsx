// web/src/portal/pages/match/PlayerAnalysis.tsx
// Two per-player readings side by side: rating (Statfeed Score) and shot-to-goal
// conversion.
import type { MatchDetail } from '../../api';
import { fmtNota } from '../../format';
import { useT } from '../../../i18n';
import { corDoTime, fmt, venci } from './shared';
import type { DossieModel } from './dossieModel';

export function PlayerAnalysis({ d, m }: { d: MatchDetail; m: DossieModel }) {
  const { t } = useT();
  return (
    <div className="mt-cols">
      <div className="panel-2">
        <div className="eyebrow">{t('croStatfeedScoreTitulo')}</div>
        {d.players.slice().sort((a, b) => b.rating - a.rating).map((p) => (
          <div key={p.primaryId} className="barra">
            <span className={`who${p.isMe ? ' me' : ''}`}>{p.isMe ? '★ ' : ''}{p.name}</span>
            <span className="trilho"><i style={{ width: `${p.rating * 10}%`, background: p.rating === m.melhor.rating ? '#ffd75e' : corDoTime(p.team) }} /></span>
            <span className="val num" style={{ color: p.rating === m.melhor.rating ? '#ffd75e' : undefined }}>{fmtNota(p.rating)}</span>
          </div>
        ))}
        <div className="nota-rodape">
          {t('croNotaNeutraPre')}<b>{t('croNotaNeutraBold')}</b>{t('croNotaNeutraPos')}
          {m.melhor && !m.melhor.isMe && venci(d) && <>{t('croNotaExcecaoPre')}<b>{m.melhor.name}</b> ({fmtNota(m.melhor.rating)}){t('croNotaExcecaoPos')}</>}
        </div>
      </div>

      <div className="panel-2">
        <div className="eyebrow">{t('croConversaoTitulo')}</div>
        {d.players.slice().sort((a, b) => b.shots - a.shots).map((p) => (
          <div key={p.primaryId} className="barra">
            <span className={`who${p.isMe ? ' me' : ''}`}>{p.isMe ? '★ ' : ''}{p.name}</span>
            <span className="trilho">
              <i style={{ width: `${(p.shots / m.maxCh) * 100}%`, background: 'rgba(232,238,252,0.16)' }} />
              <i className="over" style={{ width: `${(p.goals / m.maxCh) * 100}%`, background: '#ffd75e' }} />
              <span className="cnt num">{p.goals}/{p.shots}</span>
            </span>
            <span className="val num">{p.shots ? Math.round((p.goals / p.shots) * 100) : 0}%</span>
          </div>
        ))}
        <div className="nota-rodape">
          {t('croBarraLegenda')}<b>{fmt(t('croGolsEmFinalizacoes'), { n: m.totGols, m: m.totCh })}</b>
          {m.totCh > 0 && fmt(t('croAproveitamentoPartida'), { pct: Math.round((m.totGols / m.totCh) * 100) })}
        </div>
      </div>
    </div>
  );
}
