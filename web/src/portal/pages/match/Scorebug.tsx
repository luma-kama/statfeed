// web/src/portal/pages/match/Scorebug.tsx
// Fixed scoreboard at the top of the Transmissao: per-team score, cast names, and
// the current phase's clock (regulation or overtime).
import type { MatchDetail } from '../../api';
import { useT } from '../../../i18n';
import { clock, type Lance } from './shared';

export function Scorebug({ players, ultimo, tocando, pos, total, otSeconds }: {
  players: MatchDetail['players'];
  ultimo: Lance | undefined;
  tocando: boolean;
  pos: number;
  total: number;
  otSeconds: number;
}) {
  const { t } = useT();
  const roster = (team: number) => players.filter((p) => p.team === team);
  const s0 = ultimo ? ultimo.s0 : 0;
  const s1 = ultimo ? ultimo.s1 : 0;
  const noOt = pos > (total - otSeconds);

  return (
    <div className="scorebug">
      <div className="sb-team t0">
        <div className={`sb-goals num${ultimo?.type === 'Goal' && ultimo.team === 0 ? ' bump' : ''}`}>{s0}</div>
        <div className="sb-names">
          <span className="lbl">{t('mTimeAzul')}</span>
          <span className="who">{roster(0).map((p) => (p.isMe ? `★ ${p.name}` : p.name)).join(' · ')}</span>
        </div>
      </div>
      <div className="sb-mid">
        <div className={`sb-live${tocando ? ' on' : ''}`}><i />{t('croReprise')}</div>
        <div className="sb-clock num">{noOt ? `+${clock(pos - (total - otSeconds))}` : clock(total - otSeconds - pos)}</div>
        <div className={`sb-phase${noOt ? ' ot' : ''}`}>{noOt ? t('croOtSuddenDeath') : t('croTempoNormal')}</div>
      </div>
      <div className="sb-team t1">
        <div className={`sb-goals num${ultimo?.type === 'Goal' && ultimo.team === 1 ? ' bump' : ''}`}>{s1}</div>
        <div className="sb-names">
          <span className="lbl">{t('mTimeLaranja')}</span>
          <span className="who">{roster(1).map((p) => (p.isMe ? `★ ${p.name}` : p.name)).join(' · ')}</span>
        </div>
      </div>
    </div>
  );
}
