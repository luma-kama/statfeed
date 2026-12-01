// web/src/portal/pages/Players.tsx
import { useState } from 'react';
import { useApi } from '../hooks';
import type { CatalogEntry } from '../api';
import { tCount, useT } from '../../i18n';
import { arenaLabel, Chip, RsBadge } from './dash/shared';

interface Dossier {
  primaryId: string; name: string; summary: CatalogEntry;
  matches: { matchId: number; startedAt: string; wasAlly: boolean; myScore: number; theirScore: number; outcome: 'win' | 'loss'; theirGoals: number; map: string | null; rating: number }[];
}

function DossierView({ id }: { id: string }) {
  const { lang, t } = useT();
  const { data, loading, error } = useApi<Dossier>(`/api/players/${encodeURIComponent(id)}`);
  if (loading) return <div className="muted">{t('carregando')}</div>;
  if (error || !data) return <div className="v3-panel loss">{t('jogadorNaoEncontrado')}</div>;
  const s = data.summary;
  return (
    <div>
      <a className="btn ghost" href="#/jogadores">{t('voltar')}</a>
      <h1 className="page-title" style={{ marginTop: 16 }}>{data.name}</h1>

      {/* headline reusing the "reencontro" (reunion) vocabulary the Estudio has already
          validated (v1-stories, dash/Estudio.tsx) — W/L stays only in the KPIs below,
          so the same number doesn't repeat twice on the same screen. */}
      <div className="story" style={{ marginBottom: 18 }}>
        <div className="eyebrow">{t('reencontroTitulo')}</div>
        <h4>{data.name} · {tCount(lang, 'partidasContagem', s.matchesTogether)}</h4>
        <p>{t('ultimaVez')}: {s.lastSeen.slice(0, 10)}</p>
      </div>

      {/* kpi-rec (purple) on the total = same semantics as the reunion above; kpi-me
          (green) on "as ally" = their side when they played WITH me. */}
      <div className="v3-kpis">
        <div className="v3-kpi kpi-rec"><span className="eyebrow">{t('partidasJuntos')}</span><b className="num">{s.matchesTogether}</b></div>
        <div className="v3-kpi kpi-me"><span className="eyebrow">{t('comoAliado')}</span><b className="num"><span className="win">{s.winsWith}{t('letraVitoria')}</span> · <span className="loss">{s.lossesWith}{t('letraDerrota')}</span></b></div>
        <div className="v3-kpi"><span className="eyebrow">{t('comoAdversario')}</span><b className="num"><span className="win">{s.winsAgainst}{t('letraVitoria')}</span> · <span className="loss">{s.lossesAgainst}{t('letraDerrota')}</span></b></div>
      </div>

      <table className="v3-table">
        <thead><tr><th>{t('quando')}</th><th>{t('arena')}</th><th>{t('lado')}</th><th>{t('placar')}</th><th className="r">{t('rsHeader')}</th><th className="r">{t('golsDele')}</th></tr></thead>
        <tbody>
          {data.matches.map((m) => {
            const a = arenaLabel(m.map);
            return (
              <tr key={m.matchId} className="clickable" onClick={() => { window.location.hash = `#/partidas/${m.matchId}`; }}>
                <td className="when num">{m.startedAt.slice(0, 10)}</td>
                <td className="arena">{a.name}{a.env && <i> · {a.env}</i>}</td>
                <td className="muted">{m.wasAlly ? t('aliado') : t('adversario')}</td>
                <td><Chip m={m} /></td>
                <td className="r"><RsBadge rs={m.rating} /></td>
                <td className="r num">{m.theirGoals}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The roster gets a name search + a "recurring" filter (from the Players spec):
 * 354 of 745 players have just 1 match — the house rule is `matchesTogether >= 2`
 * (the same cutoff that already separates "reunion" from "random who showed up once" in the Estudio).
 * Pure and client-side (745 rows is no weight) — testable with no component mounted.
 */
export function filterPlayers(data: CatalogEntry[], query: string, onlyRecurring: boolean): CatalogEntry[] {
  const q = query.trim().toLowerCase();
  return data.filter((e) => {
    if (onlyRecurring && e.matchesTogether < 2) return false;
    if (q && !e.name.toLowerCase().includes(q)) return false;
    return true;
  });
}

export default function Players({ param }: { param: string | null }) {
  const { lang, t } = useT();
  const { data, loading } = useApi<CatalogEntry[]>('/api/players?minMatches=1');
  const [query, setQuery] = useState('');
  const [onlyRecurring, setOnlyRecurring] = useState(true);
  if (param) return <DossierView id={param} />;

  const filtered = filterPlayers(data ?? [], query, onlyRecurring);

  return (
    <div>
      {/* header in the Matches.tsx pattern: title + summary on the left, controls on the right */}
      <div className="row-gap" style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 14 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>{t('navJogadores')}</h1>
          <div className="muted">{tCount(lang, 'todosOsJogadores', filtered.length)}</div>
        </div>
        <div className="row-gap">
          <input
            className="field" type="search" value={query}
            placeholder={t('buscarJogadorPlaceholder')} aria-label={t('buscarJogadorPlaceholder')}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className={`pill${onlyRecurring ? ' on' : ''}`} onClick={() => setOnlyRecurring((v) => !v)}>
            {t('recorrentesBtn')}
          </button>
        </div>
      </div>
      {loading && <div className="muted">{t('carregando')}</div>}
      <table className="v3-table">
        <thead><tr><th>{t('colunaJogador')}</th><th className="r">{t('colunaPartidas')}</th><th className="r">{t('colunaAliado')}</th><th className="r">{t('colunaAdversario')}</th><th className="r">{t('vdContra')}</th><th className="r">{t('ultimaVez')}</th></tr></thead>
        <tbody>
          {filtered.map((e) => (
            <tr key={e.primaryId} className="clickable" onClick={() => { window.location.hash = `#/jogadores/${encodeURIComponent(e.primaryId)}`; }}>
              <td className="arena">{e.name}</td>
              <td className="r num">{e.matchesTogether}</td><td className="r num">{e.asAlly}</td><td className="r num">{e.asOpponent}</td>
              <td className="r num"><span className="win">{e.winsAgainst}</span>/<span className="loss">{e.lossesAgainst}</span></td>
              <td className="r when num">{e.lastSeen.slice(0, 10)}</td>
            </tr>
          ))}
          {data && data.length === 0 && <tr><td colSpan={6} className="muted">{t('ainguemAinda')}</td></tr>}
          {data && data.length > 0 && filtered.length === 0 && <tr><td colSpan={6} className="muted">{t('nenhumJogadorFiltro')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
