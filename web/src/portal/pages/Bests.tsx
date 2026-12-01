// web/src/portal/pages/Bests.tsx
// Broadcast redesign (same treatment as the Stats page):
// a vitrine hero with the 3 most recent records, a sheet as a GRID of cards with the
// record's color (the flat table died), and a heatmap in a snug panel. Sections with
// the est-head/est-sec rule debuted in Stats.tsx.
import { useState } from 'react';
import { useApi } from '../hooks';
import { dataCurta, desde } from '../format';
import { useT } from '../../i18n';
import PeriodPicker from '../components/PeriodPicker';
import { Heatmap } from '../../hud/HeatmapCanvas';
import { Icon } from '../../hud/icons';
import { recordColor, recordDisplay, recordIcon, recordLabel } from '../../records';
import { SecHead } from './Stats';

interface PersonalBest {
  id: string;
  label: string;
  value: number;
  display: string;
  at: string | null;
  matchId: number | null;
}

// heatmap v2: average touch signature for my profile, already oriented (team always 0 → flipY=false)
interface TouchProfile { points: { team: number; x: number; y: number }[] }

// my profile: me = signature green (same value as tokens.css --accent-me), rival = orange
const ME_COLORS: [string, string] = ['#34d399', '#ffb066'];

function ProfileHeatmap() {
  const { t } = useT();
  const [period, setPeriod] = useState('all');
  const { data, loading } = useApi<TouchProfile>(`/api/stats/heatmap?period=${encodeURIComponent(period)}`);
  return (
    <div className="v3-panel rec-heat">
      <div className="vit-panel-head">
        <h4>{t('meuPerfilToques')}</h4>
        <PeriodPicker value={period} onChange={setPeriod} />
      </div>
      {loading && <p className="muted">{t('carregando')}</p>}
      {data && data.points.length === 0 && <p className="muted">{t('semToquesPeriodo')}</p>}
      {data && data.points.length > 0 && (
        <div className="profile-heat">
          <Heatmap className="touch-canvas" points={data.points} teamColors={ME_COLORS} flipY={false} />
        </div>
      )}
    </div>
  );
}

/** Record badge: same visual vocabulary as the HUD (Dashboard.tsx#RecordProgress,
 * Hud.tsx#BestsTicker) — Icon (SVG, hud/icons.tsx) tinted by recordColor via
 * currentColor, no more the standalone emoji that didn't cover all 11 ids. */
function RecordIcon({ id }: { id: string }) {
  return <Icon name={recordIcon(id)} style={{ color: recordColor(id) }} />;
}

/** Showcase: the `n` most RECENT records (from the Records spec — "2-3 most
 * recent/dramatic"; recent is the objective criterion, no arbitrary "drama"
 * scoring). Only considers records with a date — bestOf/kickoffBest always fill
 * `at` when they exist, so the filter is defensive, not a real case today. */
export function pickVitrine(data: PersonalBest[], n = 3): PersonalBest[] {
  return data
    .filter((b) => b.at !== null)
    .slice()
    .sort((a, b) => Date.parse(b.at as string) - Date.parse(a.at as string))
    .slice(0, n);
}

function BestStory({ b, lang, t }: { b: PersonalBest; lang: string; t: (chave: string) => string }) {
  return (
    <div className="story" style={{ borderInlineStartColor: recordColor(b.id) }}>
      <div className="eyebrow">{recordLabel(t, b.id, b.label)}</div>
      <h4>{recordDisplay(t, lang, b.id, b.value, b.display)}</h4>
      <p>
        {b.at ? desde(b.at, Date.now(), lang) : ''}
        {b.matchId && <> · <a href={`#/partidas/${b.matchId}`}>#{b.matchId}</a></>}
      </p>
    </div>
  );
}

/** Sheet card: the record's color on the edge and on the mark, TODAY in amber, the
 * whole card links to the match (when there is one — a win streak is from "several"). */
function RecCard({ b, novo, lang, t }: { b: PersonalBest; novo: boolean; lang: string; t: (chave: string) => string }) {
  const cor = recordColor(b.id);
  const faz = desde(b.at, Date.now(), lang);
  const inner = (
    <>
      <span className="eyebrow">
        <span className="rec-ic"><RecordIcon id={b.id} /></span>
        {recordLabel(t, b.id, b.label)}
        {novo && <span className="best-tag">{t('hojeTag')}</span>}
      </span>
      <b style={{ color: cor }}>{recordDisplay(t, lang, b.id, b.value, b.display)}</b>
      <div className="d muted">
        {dataCurta(b.at)}
        {faz && <> · {faz}</>}
        {!b.matchId && <> · {t('varias')}</>}
      </div>
    </>
  );
  const cls = `est-cell rec-card${novo ? ' best-new' : ''}`;
  const edge = { borderInlineStartColor: cor };
  return b.matchId ? (
    <a className={`${cls} est-link`} href={`#/partidas/${b.matchId}`} style={edge}>{inner}</a>
  ) : (
    <div className={cls} style={edge}>{inner}</div>
  );
}

export default function Bests() {
  const { lang, t } = useT();
  const { data, loading, error } = useApi<PersonalBest[]>('/api/stats/bests');
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const vitrine = pickVitrine(data ?? []);

  return (
    <div>
      <h1 className="page-title">{t('recordesTitulo')}</h1>
      <p className="muted">{t('recordesIntro')}</p>
      {error && <div className="v3-panel loss">{t('erroPrefixo')}{error}</div>}
      {loading && <p className="muted">{t('carregando')}</p>}
      {data?.length === 0 && <p className="muted">{t('nenhumRecordeAinda')}</p>}

      {vitrine.length > 0 && (
        <section className="est-sec">
          <div className="v1-stories rec-vitrine">
            {vitrine.map((b) => <BestStory key={b.id} b={b} lang={lang} t={t} />)}
          </div>
        </section>
      )}

      {data && data.length > 0 && (
        <section className="est-sec">
          <SecHead l={t('fichaDeRecordes')} />
          <div className="rec-grade">
            {data.map((b) => (
              <RecCard
                key={b.id}
                b={b}
                novo={b.at !== null && Date.parse(b.at) >= hoje.getTime()}
                lang={lang}
                t={t}
              />
            ))}
          </div>
        </section>
      )}

      <section className="est-sec">
        <ProfileHeatmap />
      </section>
    </div>
  );
}
