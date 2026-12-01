// web/src/portal/pages/Compare.tsx
import { useEffect, useState } from 'react';
import { useApi } from '../hooks';
import { useT } from '../../i18n';
import { fmtNota, nf } from '../format';
import { useHashRoute } from '../router';
import PeriodPicker from '../components/PeriodPicker';
import DeltaV3 from '../components/DeltaV3';
import type { PeriodStats } from '../api';

interface Comparison { a: PeriodStats; b: PeriodStats; delta: { winRate: number; goals: number; assists: number; saves: number; shots: number; avgRating: number; perGameGoals: number } }

/** One row = one metric read from BOTH periods by the same accessor (they used to be
 * two identical `a`/`b` fields, an invitation to copy one and forget the other). `dec` is the
 * screen's precision — and also what DeltaV3 uses to decide whether there was a change. */
export const LINHAS: { labelKey: string; v: (s: PeriodStats) => number; dec: number; pp?: boolean; nota?: boolean }[] = [
  { labelKey: 'winRatePct', v: (s) => s.winRate, dec: 1, pp: true },
  { labelKey: 'cmpGolsPartida', v: (s) => s.perGame.goals, dec: 2 },
  { labelKey: 'cmpGolsTotal', v: (s) => s.goals, dec: 0 },
  { labelKey: 'assistencias', v: (s) => s.assists, dec: 0 },
  { labelKey: 'defesas', v: (s) => s.saves, dec: 0 },
  { labelKey: 'compChutes', v: (s) => s.shots, dec: 0 },
  // Statfeed Score: always with a dot, in any language (the SFS citation guide)
  { labelKey: 'compRatingMedio', v: (s) => s.avgRating, dec: 2, nota: true },
];

export default function Compare() {
  const { t } = useT();
  // `#/comparar?a=month:2026-08&b=all` — the link from Seasons' automatic months.
  // The effect covers comparar→comparar (the page doesn't remount and the
  // useState initializer doesn't run again); switching the selector by hand doesn't touch the
  // hash, so there's no back-and-forth between the two.
  const { query } = useHashRoute();
  const [a, setA] = useState(() => query.a || 'all');
  const [b, setB] = useState(() => query.b || 'all');
  useEffect(() => {
    if (query.a) setA(query.a);
    if (query.b) setB(query.b);
  }, [query.a, query.b]);

  const { data, loading, error } = useApi<Comparison>(`/api/stats/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`);
  return (
    <div>
      <h1 className="page-title">{t('cmpTitulo')}</h1>
      <div className="row-gap" style={{ marginBottom: 18 }}>
        <div><div className="eyebrow">{t('periodoA')}</div><PeriodPicker value={a} onChange={setA} /></div>
        <div className="muted" style={{ fontSize: 24 }}>×</div>
        <div><div className="eyebrow">{t('periodoB')}</div><PeriodPicker value={b} onChange={setB} /></div>
      </div>
      {error && <div className="v3-panel loss">{t('erroPrefixo')}{error}</div>}
      {loading && <div className="muted">{t('carregando')}</div>}
      {data && (
        <table className="v3-table">
          <thead>
            <tr>
              <th>{t('cmpMetrica')}</th>
              <th className="r">A</th><th className="r">B</th><th className="r">{t('cmpEvolucao')}</th>
            </tr>
          </thead>
          <tbody>
            {LINHAS.map((r) => (
              <tr key={r.labelKey}>
                <td>{t(r.labelKey)}</td>
                <td className="r num">{(r.nota ? fmtNota : nf)(r.v(data.a), r.dec)}</td>
                <td className="r num">{(r.nota ? fmtNota : nf)(r.v(data.b), r.dec)}</td>
                <td className="r"><DeltaV3 cur={r.v(data.b)} base={r.v(data.a)} dec={r.dec} pp={r.pp} nota={r.nota} /></td>
              </tr>
            ))}
            {/* Match volume has no arrow on purpose: green/red means
                improved/worsened (identidade-visual, rule 5) and playing more or less
                in a period is neither one nor the other. */}
            <tr>
              <td>{t('partidas')}</td>
              <td className="r num">{data.a.matches}</td>
              <td className="r num">{data.b.matches}</td>
              <td className="r muted">—</td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}
