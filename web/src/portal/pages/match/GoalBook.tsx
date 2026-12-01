// web/src/portal/pages/match/GoalBook.tsx
// Goal book: origin, physics, and weight (leverage) of each goal in the match.
import type { MatchDetail } from '../../api';
import { nf } from '../../format';
import { useT } from '../../../i18n';
import { clock, corDoTime, fmt, labelDe, origemDoGol } from './shared';
import type { DossieModel } from './dossieModel';

export function GoalBook({ d, m }: { d: MatchDetail; m: DossieModel }) {
  const { lang, t } = useT();
  return (
    <div className="panel-2">
      <div className="eyebrow">{fmt(t('croLivroGols'), { n: m.totGols })}</div>
      <table className="v3-table">
        <thead><tr><th>{t('colRelogio')}</th><th>{t('colAutor')}</th><th>{t('colOrigem')}</th><th className="r">{t('unidadeKmh')}</th><th className="r">{t('colDistancia')}</th><th className="r">{t('placar')}</th><th className="r">{t('colPesoRS')}</th></tr></thead>
        <tbody>
          {m.gols.map((g, i) => {
            const p = d.players.find((q) => q.name === g.playerName);
            const origem = origemDoGol(g, lang);
            return (
              <tr key={i} className={p?.isMe ? 'me' : ''}>
                <td className="num">{clock(g.gameTime)}{g.metadata.ot && <span className="flag ot">OT</span>}</td>
                <td>
                  <span className="tdot" style={{ background: corDoTime(g.team) }} />{p?.isMe ? '★ ' : ''}{g.playerName}
                  {g.seals.map((s) => (
                    <span key={s} className="flag hat">
                      {labelDe(lang, s)}
                      {s === 'AerialGoal' && g.metadata.height != null && ` (${nf(g.metadata.height)} m)`}
                    </span>
                  ))}
                </td>
                <td className="muted">{origem ?? t('origemIndividual')}</td>
                <td className="r num">{g.metadata.goalSpeed != null ? Math.round(g.metadata.goalSpeed) : '—'}</td>
                <td className="r num">{g.metadata.shotDist != null ? `${nf(g.metadata.shotDist)} m` : '—'}</td>
                <td className="r num" style={{ fontWeight: 700 }}>{g.s0}–{g.s1}</td>
                <td className="r">
                  <span className="lev">
                    <span className="lt"><i style={{ width: `${((g.leverage ?? 0) / 3) * 100}%` }} /></span>
                    <b className="num">{g.leverage != null ? nf(g.leverage, 2) : '—'}</b>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="nota-rodape">
        <b>{t('colPesoRS')}</b>{t('notaPesoRsTexto')}
      </div>
    </div>
  );
}
