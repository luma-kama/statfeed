// web/src/portal/pages/Config.tsx
// System settings: Dashboard preferences, the match page's default view,
// interface language, and the Simulated Tournament start button.
// New sections go in as new .v3-panel elements.
import { useContext, useEffect, useState } from 'react';
import { useApi } from '../hooks';
import { get, send } from '../api';
import type { Setting } from '../api';
import { DASH_VARIANTS } from './Dashboard';
import { MATCH_VARIANTS } from './Matches';
import { endonimo, idiomaDe, IDIOMAS, LangContext, t } from '../../i18n';
import { type RoundId, type TournamentView } from '../../hud/tournament';
import ProfilesSection from '../owner/ProfilesSection';
import { useOwnerMe } from '../owner/useOwnerMe';

const TOURNAMENT_ROUND_KEY: Record<RoundId, string> = {
  R1: 'torneioRodadaR1', R2: 'torneioRodadaR2', QF: 'torneioRodadaQF', SF: 'torneioRodadaSF', F: 'torneioRodadaF',
};

export default function Config() {
  const { data: sSet, loading: sLoading } = useApi<Setting>('/api/settings/dash.switcher');
  const { data: vSet, loading: vLoading } = useApi<Setting>('/api/settings/dash.variant');
  const { data: mSet, loading: mLoading } = useApi<Setting>('/api/settings/match.variant');
  const { lang, setLang } = useContext(LangContext); // single source: Portal.tsx fetches ui.lang
  const [switcherOn, setSwitcherOn] = useState(true);
  const [variant, setVariant] = useState('estudio');
  const [matchVariant, setMatchVariant] = useState('transmissao');
  // stores the KEY, not the translated string: translating here would freeze the
  // language at the moment of the save (closure) — an i18n review finding
  const [saved, setSaved] = useState<'salvo' | 'erroSalvar' | null>(null);

  useEffect(() => {
    if (sSet) setSwitcherOn(sSet.value !== 'off');
  }, [sSet]);
  useEffect(() => {
    if (vSet && DASH_VARIANTS.some((v) => v.id === vSet.value)) setVariant(vSet.value!);
  }, [vSet]);
  useEffect(() => {
    if (mSet && MATCH_VARIANTS.some((v) => v.id === mSet.value)) setMatchVariant(mSet.value!);
  }, [mSet]);

  // Simulated Tournament (T4, internal backlog item for the simulated tournament):
  // the explicit opt-in lives in the PORTAL, never the HUD (the HUD runs in
  // OBS and never prompts). A single button that calls T1's route; no polling —
  // reloads the state only after a click, same pattern as `save` above.
  const [tournament, setTournament] = useState<TournamentView | null>(null);
  const [tournamentBusy, setTournamentBusy] = useState(false);
  const [tournamentErr, setTournamentErr] = useState<string | null>(null);
  const loadTournament = () => {
    void get<TournamentView>('/api/tournament').then(setTournament, () => {});
  };
  useEffect(loadTournament, []);
  const startTournament = () => {
    setTournamentBusy(true);
    setTournamentErr(null);
    void send<TournamentView>('POST', '/api/tournament/start').then(
      (r) => { setTournament(r); setTournamentBusy(false); },
      (e) => { setTournamentErr(e instanceof Error ? e.message : String(e)); setTournamentBusy(false); },
    );
  };
  const abandonTournament = () => {
    setTournamentBusy(true);
    setTournamentErr(null);
    void send<TournamentView>('POST', '/api/tournament/abandon').then(
      (r) => { setTournament(r); setTournamentBusy(false); },
      (e) => { setTournamentErr(e instanceof Error ? e.message : String(e)); setTournamentBusy(false); },
    );
  };

  const save = (key: string, value: string) => {
    void send('PUT', `/api/settings/${key}`, { value }).then(
      () => setSaved('salvo'),
      () => setSaved('erroSalvar'),
    );
  };
  const idi = idiomaDe(lang);
  const owner = useOwnerMe(); // Settings › Your profiles

  return (
    <div>
      <h1 className="page-title">{t(lang, 'configuracoes')}</h1>

      <ProfilesSection owner={owner} />

      <div className="v3-panel config-block" style={{ marginTop: 14 }}>
        <h4>{t(lang, 'navDashboard')}</h4>
        <label className="config-row">
          <input
            type="checkbox"
            checked={switcherOn}
            disabled={sLoading}
            onChange={(e) => {
              setSwitcherOn(e.target.checked);
              save('dash.switcher', e.target.checked ? 'on' : 'off');
            }}
          />
          <span>
            {t(lang, 'mostrarSeletorDash')}
            <small>{t(lang, 'mostrarSeletorDashSub')}</small>
          </span>
        </label>
        <label className="config-row">
          <span>
            {t(lang, 'dashboardPadrao')}
            <small>{t(lang, 'dashboardPadraoSub')}</small>
          </span>
          <select
            className="field"
            value={variant}
            disabled={vLoading}
            onChange={(e) => {
              setVariant(e.target.value);
              save('dash.variant', e.target.value);
            }}
          >
            {DASH_VARIANTS.map((v) => (
              <option key={v.id} value={v.id}>{t(lang, v.labelKey)}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="v3-panel config-block" style={{ marginTop: 14 }}>
        <h4>{t(lang, 'partidas')}</h4>
        <label className="config-row">
          <span>
            {t(lang, 'leituraPadrao')}
            <small>{t(lang, 'leituraPadraoSub')}</small>
          </span>
          <select
            className="field"
            value={matchVariant}
            disabled={mLoading}
            onChange={(e) => {
              setMatchVariant(e.target.value);
              save('match.variant', e.target.value);
            }}
          >
            {MATCH_VARIANTS.map((v) => (
              <option key={v.id} value={v.id}>{t(lang, v.labelKey)}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="v3-panel config-block" style={{ marginTop: 14 }}>
        <h4>{t(lang, 'idioma')}</h4>
        <label className="config-row">
          <span>
            {t(lang, 'idiomaInterface')}
            <small>{t(lang, 'idiomaAjuda')}</small>
          </span>
          <select
            className="field"
            value={lang}
            onChange={(e) => {
              setLang(e.target.value);
              save('ui.lang', e.target.value);
            }}
          >
            {IDIOMAS.map((i) => (
              <option key={i.code} value={i.code}>
                {endonimo(i.code)}{i.traduzido ? '' : t(lang, 'emTraducao')}
              </option>
            ))}
          </select>
        </label>
        {!idi.traduzido && (
          <div className="muted config-nota">
            {t(lang, 'notaSemTraducaoPre')}<b>{t(lang, 'notaSemTraducaoBold')}</b>{t(lang, 'notaSemTraducaoPos')}
          </div>
        )}
        {!idi.rajdhani && (
          <div className="muted config-nota">
            {t(lang, 'notaSemGlifosPre')}<b>{t(lang, 'notaSemGlifosBold')}</b>{t(lang, 'notaSemGlifosPos')}
            {idi.script === 'arabic' && t(lang, 'notaArabe')}
          </div>
        )}
      </div>

      <div className="v3-panel config-block" style={{ marginTop: 14 }}>
        <h4>{t(lang, 'torneioConfigTitulo')}</h4>
        <p className="muted">{t(lang, 'torneioConfigDescricao')}</p>
        {tournament && tournament.status === 'em_andamento' ? (
          <div className="config-row">
            <span>
              {t(lang, 'torneioEmAndamento')}
              {tournament.round && <small>{t(lang, TOURNAMENT_ROUND_KEY[tournament.round])}</small>}
            </span>
            <button type="button" className="btn danger" disabled={tournamentBusy} onClick={abandonTournament}>
              {t(lang, 'torneioAbandonarBotao')}
            </button>
          </div>
        ) : (
          <div className="config-row">
            <button type="button" className="btn" disabled={tournamentBusy} onClick={startTournament}>
              {t(lang, 'torneioIniciarBotao')}
            </button>
          </div>
        )}
        {tournamentErr && <div className="muted config-nota">{tournamentErr}</div>}
      </div>

      {saved && <div className="muted config-saved">{t(lang, saved)}</div>}
    </div>
  );
}
