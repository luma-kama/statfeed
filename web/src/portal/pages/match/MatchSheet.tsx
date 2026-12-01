// web/src/portal/pages/match/MatchSheet.tsx
// Match sheet: final table with each player's stats.
import type { MatchDetail } from '../../api';
import { fmtNota } from '../../format';
import { useT } from '../../../i18n';
import { corDoTime, tierDe } from './shared';

export function MatchSheet({ players }: { players: MatchDetail['players'] }) {
  const { t } = useT();
  return (
    <div className="panel-2 ficha">
      <div className="eyebrow">{t('croFichaTitulo')}</div>
      <table className="v3-table">
        <thead><tr><th>{t('jogador')}</th><th className="r">{t('rsHeader')}</th><th className="r">{t('pts')}</th><th className="r">{t('sigGols')}</th><th className="r">{t('sigAssist')}</th><th className="r">{t('sigDefesas')}</th><th className="r">{t('sigChutes')}</th><th className="r">{t('sigDemos')}</th><th className="r">{t('toques')}</th></tr></thead>
        <tbody>
          {players.slice().sort((a, b) => b.rating - a.rating).map((p) => (
            <tr key={p.primaryId} className={p.isMe ? 'me' : ''}>
              <td><span className="tdot" style={{ background: corDoTime(p.team) }} />{p.isMe ? '★ ' : ''}{p.name}</td>
              <td className="r"><span className={`rs-badge num ${tierDe(p.rating)}`}>{fmtNota(p.rating)}</span></td>
              <td className="r num">{p.score}</td><td className="r num">{p.goals}</td><td className="r num">{p.assists}</td>
              <td className="r num">{p.saves}</td><td className="r num">{p.shots}</td><td className="r num">{p.demos}</td>
              <td className="r num">{p.touches}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
