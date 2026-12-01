// web/src/portal/pages/dash/Cockpit.tsx
// V3 · Cockpit — the analyst's desk: 7d vs all-time deltas, activity per day,
// per-match comparisons, and the full table (with each match's best goal).
import type { Overview } from '../../api';
import { dayTitle, fmtNota, fmtWhen, movingAverage, nf } from '../../format';
import { tCount, useT } from '../../../i18n';
import { arenaLabel, Chip, Flags, groupByDay, RsBadge } from './shared';

// `nota`: Statfeed Score delta — always with a dot, like the number it accompanies
// (the SFS citation guide applies to the portal too).
function Delta({ cur, base, dec = 1, pp = false, nota = false }: { cur: number; base: number; dec?: number; pp?: boolean; nota?: boolean }) {
  const { t } = useT();
  const d = cur - base;
  return (
    <>
      <span className={`num ${d >= 0 ? 'up' : 'down'}`}>{d >= 0 ? '▲' : '▼'} {(nota ? fmtNota : nf)(Math.abs(d), dec)}{pp ? ' pp' : ''}</span>{' '}
      <span>{t('vsSempre')}</span>
    </>
  );
}

export default function Cockpit({ data }: { data: Overview }) {
  const { lang, t } = useT();
  const { stats: ST, stats7: ST7, series: S, recent: R } = data;

  /* trend: moving average(7) as an area + a line */
  const W = 620, H = 190, PL = 26, PB = 18;
  const iw = W - PL - 8, ih = H - 10 - PB;
  const x = (i: number) => PL + (i / Math.max(1, S.length - 1)) * iw;
  const y = (v: number) => 10 + (1 - v / 10) * ih;
  const ma = movingAverage(S.map((p) => p.rating), 7);
  const line = ma.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const area = S.length > 0 ? `${line} L${x(S.length - 1).toFixed(1)} ${y(0)} L${x(0).toFixed(1)} ${y(0)} Z` : '';

  /* local activity per day */
  const days = groupByDay(S);
  const DW = 620, dbw = days.length > 0 ? Math.min(54, DW / days.length) : 54;
  const maxN = Math.max(1, ...days.map(([, v]) => v.length));

  /* per match: 7 days vs all time */
  const cats = [
    { l: t('catGols'), a: ST7.perGame.goals, b: ST.perGame.goals },
    { l: t('catAssist'), a: ST7.perGame.assists, b: ST.perGame.assists },
    { l: t('catDefesas'), a: ST7.perGame.saves, b: ST.perGame.saves },
    { l: t('catChutes'), a: ST7.perGame.shots, b: ST.perGame.shots },
  ];
  const max = Math.max(0.01, ...cats.flatMap((c) => [c.a, c.b])) * 1.15;
  const GW = 620, gw = GW / cats.length;

  return (
    <div className="dash">
      <div className="v3-kpis">
        <div className="v3-kpi"><span className="eyebrow">{t('rs7dias')}</span><b className="num">{fmtNota(ST7.avgRating, 2)}</b><div className="d"><Delta cur={ST7.avgRating} base={ST.avgRating} dec={2} nota /></div></div>
        <div className="v3-kpi"><span className="eyebrow">{t('winrate7dias')}</span><b className="num">{nf(ST7.winRate)}%</b><div className="d"><Delta cur={ST7.winRate} base={ST.winRate} pp /></div></div>
        <div className="v3-kpi"><span className="eyebrow">{t('golsPartida7')}</span><b className="num">{nf(ST7.perGame.goals, 2)}</b><div className="d"><Delta cur={ST7.perGame.goals} base={ST.perGame.goals} dec={2} /></div></div>
        <div className="v3-kpi"><span className="eyebrow">{t('defesasPartida7')}</span><b className="num">{nf(ST7.perGame.saves, 2)}</b><div className="d"><Delta cur={ST7.perGame.saves} base={ST.perGame.saves} dec={2} /></div></div>
        <div className="v3-kpi"><span className="eyebrow">{t('precisao7')}</span><b className="num">{nf(ST7.shotAccuracy)}%</b><div className="d"><Delta cur={ST7.shotAccuracy} base={ST.shotAccuracy} pp /></div></div>
        <div className="v3-kpi"><span className="eyebrow">{t('partidas7')}</span><b className="num">{ST7.matches}</b><div className="d"><span>{ST.matches} {t('desdeSempreSufixo')}</span></div></div>
      </div>

      <div className="v3-mid">
        <div className="v3-panel">
          <h4>{t('rsTendencia')}</h4>
          {S.length > 0 && (
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }}>
              {[0, 5, 10].map((v) => (
                <g key={v}>
                  <line x1={PL} y1={y(v)} x2={W - 8} y2={y(v)} stroke="rgba(255,255,255,0.07)" />
                  <text x={PL - 5} y={y(v) + 4} fontSize="10" textAnchor="end" fill="rgba(232,238,252,0.35)" className="num">{v}</text>
                </g>
              ))}
              <path d={area} fill="rgba(245,185,61,0.12)" />
              <path d={line} fill="none" stroke="var(--amber-chip)" strokeWidth="2" />
              <circle cx={x(S.length - 1)} cy={y(ma[ma.length - 1])} r="4.5" fill="var(--amber)" />
              <text x={x(S.length - 1) - 8} y={y(ma[ma.length - 1]) - 9} fontSize="12" fontWeight="700" textAnchor="end" fill="var(--amber)" className="num">
                {fmtNota(ma[ma.length - 1], 2)}
              </text>
            </svg>
          )}
          {S.length === 0 && <div className="chart-empty muted">{t('semPartidas')}</div>}
        </div>

        <div className="v3-panel">
          <h4>{t('atividadePorDia')}</h4>
          {days.length > 0 && (
            <svg viewBox={`0 0 ${DW} 190`} style={{ width: '100%', display: 'block' }}>
              <line x1="4" y1="150" x2={DW - 4} y2="150" stroke="rgba(255,255,255,0.12)" />
              {days.map(([k, pts], i) => {
                const w = pts.filter((p) => p.outcome === 'win').length;
                const n = pts.length;
                const hAll = (n / maxN) * 130;
                const hW = (w / n) * hAll;
                const cx = 8 + i * dbw;
                const tip = `<span class="tt-title">${dayTitle(k, Date.now(), lang)}</span><br>${tCount(lang, 'partidasContagem', n)} — <span class="up">${w}${t('letraVitoria')}</span> · <span class="down">${n - w}${t('letraDerrota')}</span>`;
                return (
                  <g key={k} data-tip={tip}>
                    <rect x={cx} y="10" width={dbw - 6} height="150" fill="transparent" />
                    <rect x={cx} y={150 - hAll} width={dbw - 6} height={hAll - hW} rx="3" fill="var(--loss-c)" opacity="0.55" />
                    <rect x={cx} y={150 - hW} width={dbw - 6} height={hW} rx="3" fill="var(--win-c)" opacity="0.8" />
                    <text x={cx + (dbw - 6) / 2} y="172" fontSize="10.5" textAnchor="middle" fill="rgba(232,238,252,0.45)" className="num">
                      {k.slice(8)}/{k.slice(5, 7)}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
          <div className="legend">
            <span><span className="sw" style={{ background: 'var(--win-c)' }} />{t('vitoriasBtn')}</span>
            <span><span className="sw" style={{ background: 'var(--loss-c)' }} />{t('derrotasBtn')}</span>
          </div>
        </div>

        <div className="v3-panel">
          <h4>{t('porPartida7vsSempre')}</h4>
          <svg viewBox={`0 0 ${GW} 190`} style={{ width: '100%', display: 'block' }}>
            <line x1="0" y1="160" x2={GW} y2="160" stroke="rgba(255,255,255,0.12)" />
            {cats.map((c, i) => {
              const x0 = i * gw + gw / 2;
              const ha = (c.a / max) * 140;
              const hb = (c.b / max) * 140;
              return (
                <g key={c.l} data-tip={`<span class="tt-title">${c.l} ${t('porPartida')}</span><br>${t('dias7')}: <b>${nf(c.a, 2)}</b> · ${t('desdeSempreSufixo')}: ${nf(c.b, 2)}`}>
                  <rect x={x0 - 34} y="10" width="68" height="150" fill="transparent" />
                  <rect x={x0 - 30} y={160 - ha} width="26" height={ha} rx="3" fill="var(--amber-chip)" />
                  <rect x={x0 + 4} y={160 - hb} width="26" height={hb} rx="3" fill="rgba(232,238,252,0.35)" />
                  <text x={x0 - 17} y={160 - ha - 6} fontSize="12" fontWeight="700" textAnchor="middle" fill="var(--amber)" className="num">{nf(c.a, 1)}</text>
                  <text x={x0} y="180" fontSize="11.5" textAnchor="middle" fill="rgba(232,238,252,0.5)">{c.l}</text>
                </g>
              );
            })}
          </svg>
          <div className="legend">
            <span><span className="sw" style={{ background: 'var(--amber-chip)' }} />{t('ultimos7DiasLegenda')}</span>
            <span><span className="sw" style={{ background: 'rgba(232,238,252,0.35)' }} />{t('periodoSempre')}</span>
          </div>
        </div>
      </div>

      <table className="v3-table">
        <thead>
          <tr>
            <th>{t('quando')}</th><th>{t('arena')}</th><th>{t('placar')}</th><th>{t('linhaColuna')}</th>
            <th className="r">{t('pts')}</th><th className="r">{t('minColuna')}</th><th className="r">{t('melhorGol')}</th><th className="r">{t('rsHeader')}</th>
          </tr>
        </thead>
        <tbody>
          {R.map((m) => {
            const a = arenaLabel(m.map);
            const bg = m.bestGoal.speed != null
              ? `${Math.round(m.bestGoal.speed)} km/h${m.bestGoal.dist != null ? ` · ${nf(m.bestGoal.dist)} m` : ''}`
              : '—';
            return (
              <tr key={m.id} className="clickable" onClick={() => { window.location.hash = `#/partidas/${m.id}`; }}>
                <td className="when num">{fmtWhen(m.startedAt, Date.now(), lang)}</td>
                <td className="arena">{a.name}</td>
                <td><Chip m={m} /><Flags m={m} /></td>
                <td className="stat-strip num">
                  <b>{m.goals}</b>{t('sigGols')} <b>{m.assists}</b>{t('sigAssist')} <b>{m.saves}</b>{t('sigDefesas')} <b>{m.demos}</b>{t('sigDemos')} <b>{m.shots}</b>{t('sigChutes')}
                </td>
                <td className="r num">{m.score}</td>
                <td className="r num" style={{ color: 'var(--muted-c)' }}>{nf(m.minutes)}</td>
                <td className="r num" style={{ color: 'var(--muted-c)' }}>{bg}</td>
                <td className="r"><RsBadge rs={m.rating} /></td>
              </tr>
            );
          })}
          {R.length === 0 && <tr><td colSpan={8} className="muted">{t('nenhumaPartidaAinda')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
