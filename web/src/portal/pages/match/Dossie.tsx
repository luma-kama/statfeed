// web/src/portal/pages/match/Dossie.tsx
// B · The Dossie — an analyst's X-ray: everything visible at once. Score lead and
// per-player bands on the SAME time axis, touch maps, conversion, and the book
// of goals with each one's weight.
import type { MatchDetail } from '../../api';
import { useT } from '../../../i18n';
import { Heatmap } from '../../../hud/HeatmapCanvas';
import { buildDossieModel } from './dossieModel';
import { DossieKpis } from './DossieKpis';
import { MatchFlow } from './MatchFlow';
import { PlayerAnalysis } from './PlayerAnalysis';
import { GoalBook } from './GoalBook';
import { MatchAggregates } from './MatchAggregates';

const TEAM_COLORS: [string, string] = ['#4da3ff', '#ffb066'];

export default function Dossie({ d, touches }: { d: MatchDetail; touches: TouchesPorJogador }) {
  const { t } = useT();
  const m = buildDossieModel(d);

  return (
    <div className="mt-b">
      <DossieKpis d={d} m={m} />
      <MatchFlow d={d} m={m} />
      <PlayerAnalysis d={d} m={m} />

      {touches.length > 0 && (
        <div className="panel-2">
          <div className="eyebrow">{t('croMapaToques')}</div>
          <div className="dirbar">{t('croDirbar')}</div>
          <div className="touch-grid">
            {touches.map((p) => (
              <div key={p.primaryId} className="touch-cell">
                <Heatmap
                  className="touch-canvas"
                  points={p.points.map((pt) => ({ team: p.team, x: pt.x, y: pt.y }))}
                  teamColors={TEAM_COLORS}
                  flipY={d.myTeam === 1}
                />
                <div className="muted" style={{ fontSize: 12 }}>
                  {p.isMe ? '★ ' : ''}{p.name} · <span className="num">{p.points.length}</span> {t('toques').toLowerCase()}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <GoalBook d={d} m={m} />
      <MatchAggregates d={d} m={m} />
    </div>
  );
}

export interface TouchesPorJogador extends Array<{ primaryId: string; name: string; isMe: boolean; team: number; points: { x: number; y: number }[] }> {}
