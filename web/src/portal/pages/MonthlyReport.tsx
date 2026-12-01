// web/src/portal/pages/MonthlyReport.tsx
import { useApi } from '../hooks';
import { tCount, useT } from '../../i18n';
import { fmtNota, nf } from '../format';
import DeltaV3 from '../components/DeltaV3';
import { Tips } from './dash/shared';

interface MonthStats {
  month: string; matches: number; wins: number; losses: number; winRate: number;
  goals: number; assists: number; saves: number; shots: number;
  perGame: { goals: number; assists: number; saves: number; shots: number; score: number };
  shotAccuracy: number; avgRating: number;
}

/** Each bar's height normalized by the tallest one (0 becomes 0, an empty list doesn't
 * divide by zero). Inherited from `barHeights` in components/Charts.tsx, which leaves along with the
 * distorted `BarChart` — the scale was right, the drawing was what was wrong. */
export function alturas(values: number[], h: number): number[] {
  const max = Math.max(...values, 1);
  return values.map((v) => Math.round((v / max) * h * 10) / 10);
}

/** Months from most recent to oldest, each one already paired with the PREVIOUS month
 * (null on the first month in the history) — this is the "vs previous month" column.
 * Pairs before reversing: the old code's `arr[i + 1]` over the already-reversed list is
 * the same math written the way that only works by accident. */
export function linhasMes<T>(chrono: T[]): { m: T; prev: T | null }[] {
  return chrono.map((m, i) => ({ m, prev: chrono[i - 1] ?? null })).reverse();
}

/** "2026-08" → "08/26": short month and year, with no language dependency. */
const rotuloMes = (month: string): string => `${month.slice(5)}/${month.slice(2, 4)}`;

const W = 620, BASE = 150, ALTURA = 130; // same box as the Cockpit's "activity per day"

export default function MonthlyReport() {
  const { lang, t } = useT();
  const { data, loading } = useApi<MonthStats[]>('/api/stats/monthly');
  if (loading) return <div className="muted">{t('carregando')}</div>;
  const chrono = data ?? []; // already comes in ascending order
  const bw = chrono.length > 0 ? Math.min(54, W / chrono.length) : 54;
  const hPartidas = alturas(chrono.map((m) => m.matches), ALTURA);
  const hGols = alturas(chrono.map((m) => m.perGame.goals), ALTURA);

  return (
    <div>
      <h1 className="page-title">{t('navMensal')}</h1>
      {chrono.length === 0 && <div className="muted">{t('semPartidasAindaMin')}.</div>}

      {chrono.length > 0 && (
        <div className="vit-cols">
          <div className="v3-panel">
            <h4>{t('vitoriasPorMes')}</h4>
            <svg viewBox={`0 0 ${W} 190`} style={{ width: '100%', display: 'block' }}>
              <line x1="4" y1={BASE} x2={W - 4} y2={BASE} stroke="rgba(255,255,255,0.12)" />
              {chrono.map((m, i) => {
                const hAll = hPartidas[i];
                const hW = m.matches > 0 ? (m.wins / m.matches) * hAll : 0;
                const cx = 8 + i * bw;
                const tip = `<span class="tt-title">${m.month}</span><br>${tCount(lang, 'partidasContagem', m.matches)} — <span class="up">${m.wins}${t('letraVitoria')}</span> · <span class="down">${m.losses}${t('letraDerrota')}</span>`;
                return (
                  <g key={m.month} data-tip={tip}>
                    <rect x={cx} y="10" width={bw - 6} height={BASE - 10} fill="transparent" />
                    <rect x={cx} y={BASE - hAll} width={bw - 6} height={hAll - hW} rx="3" fill="var(--loss-c)" opacity="0.55" />
                    <rect x={cx} y={BASE - hW} width={bw - 6} height={hW} rx="3" fill="var(--win-c)" opacity="0.8" />
                    <text x={cx + (bw - 6) / 2} y="172" fontSize="10.5" textAnchor="middle" fill="rgba(232,238,252,0.45)" className="num">{rotuloMes(m.month)}</text>
                  </g>
                );
              })}
            </svg>
            <div className="legend">
              <span><span className="sw" style={{ background: 'var(--win-c)' }} />{t('vitoriasBtn')}</span>
              <span><span className="sw" style={{ background: 'var(--loss-c)' }} />{t('derrotasBtn')}</span>
            </div>
          </div>

          <div className="v3-panel">
            <h4>{t('golsPartidaPorMes')}</h4>
            <svg viewBox={`0 0 ${W} 190`} style={{ width: '100%', display: 'block' }}>
              <line x1="4" y1={BASE} x2={W - 4} y2={BASE} stroke="rgba(255,255,255,0.12)" />
              {chrono.map((m, i) => {
                const h = hGols[i];
                const cx = 8 + i * bw;
                const tip = `<span class="tt-title">${m.month}</span><br><b>${nf(m.perGame.goals, 2)}</b> ${t('catGols')} ${t('porPartida')}`;
                return (
                  <g key={m.month} data-tip={tip}>
                    <rect x={cx} y="10" width={bw - 6} height={BASE - 10} fill="transparent" />
                    <rect x={cx} y={BASE - h} width={bw - 6} height={h} rx="3" fill="var(--amber-chip)" />
                    {/* value only when it fits: with many months the bar gets too
                        narrow and the numbers would touch each other */}
                    {bw >= 34 && <text x={cx + (bw - 6) / 2} y={BASE - h - 6} fontSize="11" fontWeight="700" textAnchor="middle" fill="var(--amber)" className="num">{nf(m.perGame.goals, 2)}</text>}
                    <text x={cx + (bw - 6) / 2} y="172" fontSize="10.5" textAnchor="middle" fill="rgba(232,238,252,0.45)" className="num">{rotuloMes(m.month)}</text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      <table className="v3-table" style={{ marginTop: 18 }}>
        <thead>
          <tr>
            <th>{t('mesHeader')}</th>
            <th className="r">{t('vdBarra')}</th>
            <th className="r">{t('winRateHeader')}</th>
            <th className="r">{t('golsPtHeader')}</th>
            <th className="r">{t('ratingHeader')}</th>
            <th className="r">{t('vsMesAnterior')}</th>
          </tr>
        </thead>
        <tbody>
          {linhasMes(chrono).map(({ m, prev }) => (
            <tr key={m.month}>
              <td className="num">{m.month}</td>
              <td className="r num"><span className="up">{m.wins}</span> · <span className="down">{m.losses}</span></td>
              <td className="r num">{nf(m.winRate)}%</td>
              <td className="r num">{nf(m.perGame.goals, 2)}</td>
              <td className="r num">{fmtNota(m.avgRating, 2)}</td>
              <td className="r">{prev ? <DeltaV3 cur={m.winRate} base={prev.winRate} pp /> : <span className="muted">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Tips />
    </div>
  );
}
