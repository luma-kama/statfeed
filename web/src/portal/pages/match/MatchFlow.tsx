// web/src/portal/pages/match/MatchFlow.tsx
// Match flow: my team's lead as stepped blocks, per-player lanes with marks for
// each play, on the same time axis.
import type { MatchDetail } from '../../api';
import { fmtNota } from '../../format';
import { useT } from '../../../i18n';
import { Icon } from '../../../hud/icons';
import { clock, contagemPorTipo, corDoTime, COR_TIER2, labelDe } from './shared';
import type { DossieModel } from './dossieModel';

const GX0 = 158, GX1 = 984, ZERO = 78, UNIT = 26, LANE0 = 152, LH = 54;

export function MatchFlow({ d, m }: { d: MatchDetail; m: DossieModel }) {
  const { lang, t } = useT();
  const otSeconds = d.otSeconds ?? 0;
  const otX = GX0 + ((m.total - otSeconds) / m.total) * (GX1 - GX0);
  const x = (el: number) => GX0 + (el / m.total) * (GX1 - GX0);
  const faixaDe = (nome: string | null) => LANE0 + m.ordem.findIndex((p) => p.name === nome) * LH + LH / 2;
  // per-player counter (tier 2, not narrated — same as the Cronica's
  // cast card), next to the G/A/Sv/Ch already shown per lane below.
  const centers = contagemPorTipo(m.lances, 'CenterBall');
  const clears = contagemPorTipo(m.lances, 'ClearBall');

  return (
    <div className="panel-2 fluxo">
      <div className="eyebrow">{t('croFluxoTitulo')}</div>
      <svg className="fluxo-svg" viewBox="0 0 1000 430">
        {otSeconds > 0 && (
          <>
            <rect x={otX} y={14} width={GX1 - otX} height={376} fill="rgba(192,132,252,0.09)" />
            <line x1={otX} y1={14} x2={otX} y2={390} stroke="#c084fc" strokeWidth="1.5" strokeDasharray="3 3" opacity="0.7" />
            <text x={otX + 7} y={26} fill="#c084fc" fontSize="10" fontWeight="700" letterSpacing="2.5">{t('croProrrogacaoMaiusc')}</text>
          </>
        )}

        {m.degraus.filter(([, , v]) => v !== 0).map(([a, b, v], i) => (
          <rect
            key={i} x={x(a)} y={v > 0 ? ZERO - v * UNIT : ZERO}
            width={Math.max(1, x(b) - x(a))} height={Math.abs(v) * UNIT}
            fill={v > 0 ? 'rgba(242,132,44,0.78)' : 'rgba(24,120,232,0.72)'}
          />
        ))}
        {[-2, -1, 0, 1, 2].map((v) => (
          <g key={v}>
            <line x1={GX0} y1={ZERO - v * UNIT} x2={GX1} y2={ZERO - v * UNIT} stroke={v === 0 ? 'rgba(255,255,255,0.26)' : 'rgba(255,255,255,0.07)'} strokeWidth={v === 0 ? 1.2 : 1} />
            <text x={GX0 - 8} y={ZERO - v * UNIT + 4} textAnchor="end" fontSize="10.5" fontWeight="600" fill="rgba(232,238,252,0.38)">
              {v === 0 ? t('croEmpateEixo') : v > 0 ? `+${v}` : v}
            </text>
          </g>
        ))}
        <text x={16} y={ZERO - 2 * UNIT - 10} fontSize="10" fontWeight="700" letterSpacing="2.5" fill="rgba(232,238,252,0.55)">{t('croVantagemL1')}</text>
        <text x={16} y={ZERO - 2 * UNIT + 4} fontSize="10" fontWeight="700" letterSpacing="2.5" fill="#ffb066">{t('croVantagemL2')}</text>

        {m.ordem.map((p, i) => {
          const cy = LANE0 + i * LH + LH / 2;
          return (
            <g key={p.primaryId}>
              <rect x={GX0} y={LANE0 + i * LH + 4} width={GX1 - GX0} height={LH - 8} rx="3" fill="rgba(255,255,255,0.025)" />
              <line x1={GX0} y1={cy} x2={GX1} y2={cy} stroke="rgba(255,255,255,0.07)" />
              <rect x={16} y={LANE0 + i * LH + 4} width="3" height={LH - 8} rx="2" fill={corDoTime(p.team)} />
              <text x={28} y={cy - 2} fontSize="13.5" fontWeight={p.isMe ? 700 : 600} style={{ fill: p.isMe ? 'var(--me-c)' : '#e8eefc' }}>
                {p.isMe ? '★ ' : ''}{p.name}
              </text>
              <text x={28} y={cy + 13} fontSize="11" fontWeight="600" fill="rgba(232,238,252,0.55)">
                {p.goals}G · {p.assists}A · {p.saves}Df · {p.shots}Ch
                {' · '}{centers.get(p.name) ?? 0}{t('sigCenter')} · {clears.get(p.name) ?? 0}{t('sigClear')}
                {' · '}SFS {fmtNota(p.rating)}
              </text>
            </g>
          );
        })}

        {m.lances.map((l, k) => {
          const cx = x(l.elapsed);
          const cy = faixaDe(l.playerName);
          if (!Number.isFinite(cy)) return null;
          const dica = [
            `${labelDe(lang, l.type)}${l.seals.length ? ` · ${l.seals.map((s) => labelDe(lang, s)).join(' · ')}` : ''}`,
            `${l.playerName} — ${l.metadata.ot ? `${t('prorrogacao').toLowerCase()} ` : ''}${clock(l.gameTime)}`,
            l.metadata.goalSpeed != null ? `${Math.round(l.metadata.goalSpeed)} km/h` : '',
          ].filter(Boolean).join(' · ');
          return (
            <g key={k} className="mk">
              <title>{dica}</title>
              {l.type === 'Goal' ? (
                <>
                  <circle cx={cx} cy={cy} r="11" fill={corDoTime(l.team)} stroke="#ffd75e" strokeWidth="2" />
                  <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#070c16" pointerEvents="none">
                    {l.team === 0 ? l.s0 : l.s1}
                  </text>
                </>
              ) : l.type === 'EpicSave' ? <circle cx={cx} cy={cy} r="7" fill="#4ade80" />
                : l.type === 'Save' ? <circle cx={cx} cy={cy} r="6" fill="none" stroke="#4ade80" strokeWidth="2" />
                : l.type === 'Demolish' ? <path d={`M${cx} ${cy - 6} L${cx + 6} ${cy} L${cx} ${cy + 6} L${cx - 6} ${cy} Z`} fill="#c084fc" />
                : l.type === 'CrossbarHit' || l.type === 'CenterBall' || l.type === 'ClearBall' ? (
                  <g transform={`translate(${cx - 6}, ${cy - 6})`}>
                    <Icon
                      name={l.type === 'CrossbarHit' ? 'crossbar' : l.type === 'CenterBall' ? 'center' : 'clear'}
                      style={{ width: 12, height: 12, color: COR_TIER2[l.type] }}
                    />
                  </g>
                ) : <circle cx={cx} cy={cy} r="4" fill="none" stroke="rgba(232,238,252,0.45)" strokeWidth="1.5" />}
            </g>
          );
        })}

        <line x1={GX0} y1={396} x2={GX1} y2={396} stroke="rgba(255,255,255,0.14)" />
        {Array.from({ length: Math.floor((m.total - otSeconds) / 60) + 1 }, (_, i) => i * 60).map((s) => (
          <g key={s}>
            <line x1={x(s)} y1={396} x2={x(s)} y2={403} stroke="rgba(255,255,255,0.2)" />
            <text x={x(s)} y={417} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="rgba(232,238,252,0.38)">
              {clock(m.total - otSeconds - s)}
            </text>
          </g>
        ))}
      </svg>
      <div className="legend">
        <span><span className="sw" style={{ background: '#1878e8' }} />{t('legendaAzul')}</span>
        <span><span className="sw" style={{ background: '#f2842c' }} />{t('legendaLaranja')}</span>
        <span><span className="sw" style={{ background: '#ffd75e', borderRadius: '50%' }} />{t('mevGoal')}</span>
        <span><span className="sw" style={{ background: '#4ade80' }} />{t('mevSave')}</span>
        <span><span className="sw" style={{ background: '#c084fc' }} />{t('mevDemolish')}</span>
        {/* crossbar/center/clear move off the generic diamond shared
            with demolish and get their own badge — reuses mev* already translated in
            all 11 languages (mevDemolish/mevCrossbarHit) instead of a new legend key. */}
        <span><span className="sw" style={{ background: COR_TIER2.CrossbarHit }} />{t('mevCrossbarHit')}</span>
        <span><span className="sw" style={{ background: COR_TIER2.CenterBall }} />{t('mevCenterBall')}</span>
        <span><span className="sw" style={{ background: COR_TIER2.ClearBall }} />{t('mevClearBall')}</span>
      </div>
    </div>
  );
}
