// web/src/portal/pages/match/TimelineTape.tsx
// The match's tape: a time axis with one marker per recorded event, an overtime
// band, a time ruler, a playhead, and click-seek.
import type { RefObject } from 'react';
import { tCount, useT } from '../../../i18n';
import { Icon } from '../../../hud/icons';
import { clock, corDoTime, COR_TIER2 } from './shared';
import { AXIS, BASE, REGUA, TOPO, X0, X1, type MarcaLayout } from './timelineLayout';

export function TimelineTape({
  svgRef, lancesCount, total, otSeconds, x, marcas, pos, sel, onBuscar, onMarkClick,
}: {
  svgRef: RefObject<SVGSVGElement | null>;
  lancesCount: number;
  total: number;
  otSeconds: number;
  x: (el: number) => number;
  marcas: MarcaLayout[];
  pos: number;
  sel: number;
  onBuscar: (vx: number) => void;
  onMarkClick: (k: number) => void;
}) {
  const { lang, t } = useT();
  const otX = x(total - otSeconds);

  return (
    <>
      <div className="row-gap" style={{ justifyContent: 'space-between' }}>
        <span className="eyebrow">{t('croFitaTitulo')}</span>
        <span className="eyebrow">{tCount(lang, 'croLances', lancesCount)}</span>
      </div>
      <svg
        ref={svgRef}
        className="fita"
        viewBox="0 0 1000 300"
        onClick={(e) => {
          const r = svgRef.current!.getBoundingClientRect();
          const vx = ((e.clientX - r.left) / r.width) * 1000;
          onBuscar(vx);
        }}
      >
        {otSeconds > 0 && (
          <>
            <rect x={otX} y={TOPO} width={X1 - otX} height={BASE - TOPO} fill="rgba(192,132,252,0.09)" />
            <line x1={otX} y1={TOPO} x2={otX} y2={BASE} stroke="#c084fc" strokeWidth="1.5" strokeDasharray="3 3" opacity="0.75" />
            <text x={otX + 7} y={TOPO + 12} fill="#c084fc" fontSize="10" fontWeight="700" letterSpacing="2.5">{t('croProrrogacaoMaiusc')}</text>
          </>
        )}
        <line x1={X0} y1={AXIS} x2={X1} y2={AXIS} stroke="rgba(255,255,255,0.12)" />
        <text x={X0} y={AXIS - 8} fill="#4da3ff" fontSize="9" fontWeight="700" letterSpacing="2.5" opacity="0.6">{t('timeAzulMaiusc')}</text>
        <text x={X0} y={AXIS + 15} fill="#ffb066" fontSize="9" fontWeight="700" letterSpacing="2.5" opacity="0.6">{t('timeLaranjaMaiusc')}</text>

        <line x1={X0} y1={REGUA - 12} x2={X1} y2={REGUA - 12} stroke="rgba(255,255,255,0.14)" />
        {Array.from({ length: Math.floor((total - otSeconds) / 60) + 1 }, (_, i) => i * 60).map((s) => (
          <g key={s}>
            <line x1={x(s)} y1={REGUA - 17} x2={x(s)} y2={REGUA - 7} stroke="rgba(255,255,255,0.22)" />
            <text x={x(s)} y={REGUA + 7} fill="rgba(232,238,252,0.4)" fontSize="10.5" textAnchor="middle" fontWeight="600">
              {clock(total - otSeconds - s)}
            </text>
          </g>
        ))}

        {marcas.map(({ l, cx, cy, spec, dir }, k) => {
          const cor = corDoTime(l.team);
          const passou = l.elapsed <= pos + 0.001;
          return (
            <g
              key={k}
              className={`mk${passou ? ' past' : ' future'}${k === sel ? ' sel' : ''}`}
              onClick={(e) => { e.stopPropagation(); onMarkClick(k); }}
            >
              <line x1={cx} y1={AXIS} x2={cx} y2={cy} stroke={cor} strokeWidth="1" opacity="0.4" />
              <g className="body" style={{ transformOrigin: `${cx}px ${cy}px` }}>
                {l.type === 'Goal' ? (
                  <>
                    <circle cx={cx} cy={cy} r={spec.r + 4} fill="none" stroke="#ffd75e" strokeWidth="1.5" opacity="0.55" />
                    <circle cx={cx} cy={cy} r={spec.r} fill={cor} stroke="#070c16" strokeWidth="2" />
                    <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#070c16" pointerEvents="none">
                      {l.team === 0 ? l.s0 : l.s1}
                    </text>
                  </>
                ) : l.type === 'Save' || l.type === 'EpicSave' ? (
                  <path
                    d={`M${cx - spec.r} ${cy - spec.r} L${cx + spec.r} ${cy - spec.r} L${cx + spec.r} ${cy} Q${cx + spec.r} ${cy + spec.r + 2} ${cx} ${cy + spec.r + 2} Q${cx - spec.r} ${cy + spec.r + 2} ${cx - spec.r} ${cy} Z`}
                    fill={l.type === 'EpicSave' ? '#4ade80' : 'none'} stroke="#4ade80" strokeWidth="1.6"
                  />
                ) : l.type === 'Demolish' ? (
                  <path d={`M${cx} ${cy - spec.r} L${cx + spec.r} ${cy} L${cx} ${cy + spec.r} L${cx - spec.r} ${cy} Z`} fill="#f87171" />
                ) : l.type === 'CrossbarHit' || l.type === 'CenterBall' || l.type === 'ClearBall' ? (
                  <g transform={`translate(${cx - spec.r}, ${cy - spec.r})`}>
                    <Icon
                      name={l.type === 'CrossbarHit' ? 'crossbar' : l.type === 'CenterBall' ? 'center' : 'clear'}
                      style={{ width: spec.r * 2, height: spec.r * 2, color: COR_TIER2[l.type] }}
                    />
                  </g>
                ) : (
                  <circle cx={cx} cy={cy} r={spec.r} fill="none" stroke={cor} strokeWidth="1.6" />
                )}
              </g>
              <rect x={cx - 13} y={cy - 15} width="26" height="30" fill="transparent" />
              {dir === 0 && null}
            </g>
          );
        })}

        <line x1={x(pos)} y1={TOPO + 2} x2={x(pos)} y2={REGUA - 10} stroke="#ffd75e" strokeWidth="2" />
        <path d={`M-6 ${TOPO - 4} L6 ${TOPO - 4} L0 ${TOPO + 6} Z`} fill="#ffd75e" transform={`translate(${x(pos)},0)`} />
      </svg>
    </>
  );
}
