// web/src/portal/pages/Ranks.tsx
import { useState } from 'react';
import { useApi } from '../hooks';
import { send } from '../api';
import { plural, useT } from '../../i18n';
import { Tips, esc } from './dash/shared';

interface RankEntry { id: number; playlist: string; rank: string; division: number | null; recordedAt: string }
interface RanksResp { latest: RankEntry[]; history: Record<string, RankEntry[]>; vocab: { playlists: string[]; ranks: string[] } }

const COR = '#c084fc'; // "rare/special" purple (--accent-recurring) — the same tone already used on this page and the rest of the portal for OT/rank

/**
 * Ordinal division index (0 = Bronze I): tier×4 + (division-1), 4 real divisions
 * per tier (Bronze..SSL from the vocab). An HONEST scale — it used to be tier×10+division, an
 * arbitrary spacing just to draw the old line; now the SAME function serves as
 * the Y-axis position and as the "divisions risen/dropped" count (from the
 * Competitive Rank spec: an axis with rank names).
 */
export function rankValue(ranks: string[], rank: string, division: number | null): number {
  const i = ranks.indexOf(rank);
  return (i < 0 ? 0 : i) * 4 + ((division ?? 1) - 1);
}

/** Y position (SVG, 0 at the top) of a rankValue value on a fixed 0..maxV scale — NEVER
 * rescales by the real points, otherwise the rank axis would lose its meaning (2 points would
 * always occupy the top/bottom, regardless of the real rank). */
export function rankY(value: number, maxV: number, h: number): number {
  return Math.round((h - (value / maxV) * h) * 10) / 10;
}

/** Tooltip HTML for one point. <Tips/> assigns it to `innerHTML`, so EVERY value that comes from the API goes
 * through `esc` — the type says string/number, but what a stored row really holds is not the client's to assume. */
export function tipRank(e: RankEntry, t: (k: string) => string): string {
  const div = e.division ? ` ${esc(t('divN').replace('{n}', String(e.division)))}` : '';
  return `<span class="tt-title">${esc(e.rank)}${div}</span><br><span class="tt-muted">${esc(e.recordedAt)}</span>`;
}

/** Progression chart with an axis annotated by rank name (no longer a raw line between
 * 2 points). Local to this file for now — Charts.tsx (LineChart) is also used by
 * MonthlyReport.tsx, and extracting a shared annotated component is
 * future work (Compare/Monthly Report, the same component for both). */
function RankProgress({ playlist, entries, ranksVocab }: { playlist: string; entries: RankEntry[]; ranksVocab: string[] }) {
  const { lang, t } = useT();
  const W = 320, H = 130, PAD_L = 70, PAD = 6;
  const maxV = ranksVocab.length * 4;
  const xs = entries.map((_, i) => (entries.length > 1 ? PAD_L + (i * (W - PAD_L - PAD)) / (entries.length - 1) : PAD_L));
  const ys = entries.map((e) => rankY(rankValue(ranksVocab, e.rank, e.division), maxV, H - 10) + 5);
  const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x},${ys[i]}`).join(' ');

  const delta = rankValue(ranksVocab, entries[entries.length - 1].rank, entries[entries.length - 1].division)
    - rankValue(ranksVocab, entries[0].rank, entries[0].division);
  const resumo = delta === 0
    ? t('progressaoEstavel')
    : delta > 0
      ? plural(lang, delta, { one: t('progressaoSubiuDivisoes_one'), other: t('progressaoSubiuDivisoes_other') }).replace('{n}', String(delta))
      : plural(lang, -delta, { one: t('progressaoCaiuDivisoes_one'), other: t('progressaoCaiuDivisoes_other') }).replace('{n}', String(-delta));

  return (
    <div className="v3-panel" style={{ marginBottom: 14 }}>
      <h4>{t('progressaoLabel').replace('{pl}', playlist)}</h4>
      <p className="muted" style={{ margin: '0 0 8px' }}>{resumo}</p>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 520, height: 'auto' }}>
        {ranksVocab.map((name, i) => {
          const y = rankY(i * 4, maxV, H - 10) + 5;
          return (
            <g key={name}>
              <line x1={PAD_L} y1={y} x2={W} y2={y} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" />
              <text x={0} y={y + 3} fontSize="9" fill="rgba(232,238,252,0.45)">{name}</text>
            </g>
          );
        })}
        <path d={d} fill="none" stroke={COR} strokeWidth="2" />
        {entries.map((e, i) => (
          <circle key={e.id} cx={xs[i]} cy={ys[i]} r={i === entries.length - 1 ? 4.5 : 3.5} fill={COR} data-tip={tipRank(e, t)} />
        ))}
      </svg>
    </div>
  );
}

export default function Ranks() {
  const { t } = useT();
  const [reloadKey, setReloadKey] = useState(0);
  const { data } = useApi<RanksResp>(`/api/ranks?_=${reloadKey}`);
  const [playlist, setPlaylist] = useState('2v2');
  const [rank, setRank] = useState('Diamond');
  const [division, setDivision] = useState('2');
  const [recordedAt, setRecordedAt] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const add = async () => {
    try {
      await send('POST', '/api/ranks', { playlist, rank, division: Number(division), recordedAt: recordedAt || new Date().toISOString().slice(0, 10) });
      setErr(null);
      setReloadKey((k) => k + 1);
    } catch (e) { setErr(String(e)); }
  };

  return (
    <div>
      <h1 className="page-title" style={{ marginBottom: 4 }}>{t('navRank')}</h1>
      <p className="muted" style={{ marginTop: 0 }}>{t('ranksIntro')}</p>
      {err && <div className="v3-panel loss" style={{ marginBottom: 12 }}>{t('erroPrefixo')}{err}</div>}

      <div className="v3-kpis cad-ranks">
        {data?.latest.map((r) => (
          <div key={r.playlist} className="v3-kpi kpi-rec cad-rank">
            <span className="eyebrow">{r.playlist}</span>
            <b style={{ color: COR }}>{r.rank}</b>
            <div className="d">
              {r.division ? `${t('divN').replace('{n}', String(r.division))} · ` : ''}<span className="num">{r.recordedAt}</span>
            </div>
          </div>
        ))}
        {data && data.latest.length === 0 && <div className="muted">{t('nenhumRankAinda')}</div>}
      </div>

      <div className="v3-panel" style={{ margin: '4px 0 14px' }}>
        <h4>{t('registrarRankAtual')}</h4>
        <div className="row-gap">
          <select className="field" value={playlist} onChange={(e) => setPlaylist(e.target.value)}>
            {data?.vocab.playlists.map((p) => <option key={p}>{p}</option>)}
          </select>
          <select className="field" value={rank} onChange={(e) => setRank(e.target.value)}>
            {data?.vocab.ranks.map((r) => <option key={r}>{r}</option>)}
          </select>
          <select className="field" value={division} onChange={(e) => setDivision(e.target.value)}>
            {[1, 2, 3, 4].map((d) => <option key={d} value={d}>{t('divN').replace('{n}', String(d))}</option>)}
          </select>
          <input className="field" type="date" value={recordedAt} onChange={(e) => setRecordedAt(e.target.value)} />
          <button className="btn" onClick={add}>{t('registrarBtn')}</button>
        </div>
      </div>

      {data && Object.entries(data.history).map(([pl, h]) => {
        if (h.length === 0) return null;
        if (h.length === 1) {
          return (
            <div key={pl} className="v3-panel muted" style={{ marginBottom: 14 }}>
              {t('progressaoUmRegistro').replace('{pl}', pl)}
            </div>
          );
        }
        return <RankProgress key={pl} playlist={pl} entries={h} ranksVocab={data.vocab.ranks} />;
      })}
      <Tips />
    </div>
  );
}
