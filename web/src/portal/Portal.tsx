// web/src/portal/Portal.tsx
import { useEffect, useState } from 'react';
import { useHashRoute } from './router';
import { useApi } from './hooks';
import type { Setting } from './api';
import { aplicarIdioma, LangContext, resolveInitialLang, t } from '../i18n';
import '../hud/skins/tokens.css'; // single source of the tokens — includes the per-script font stacks
import './portal.css';
import Dashboard from './pages/Dashboard';
import Matches from './pages/Matches';
import Stats from './pages/Stats';
import Players from './pages/Players';
import Compare from './pages/Compare';
import Periods from './pages/Periods';
import Ranks from './pages/Ranks';
import MonthlyReport from './pages/MonthlyReport';
import Bests from './pages/Bests';
import Config from './pages/Config';

const NAV = [
  { page: 'dashboard', key: 'navDashboard', icon: '📊' },
  { page: 'partidas', key: 'partidas', icon: '⚽' },
  // 🧮 not 📈: "monthly" is already the sidebar's chart item — Stats is counting, inventory
  { page: 'estatisticas', key: 'estNav', icon: '🧮' },
  { page: 'temporadas', key: 'navTemporadas', icon: '📅' },
  { page: 'comparar', key: 'navComparar', icon: '⚖️' },
  { page: 'jogadores', key: 'navJogadores', icon: '👥' },
  { page: 'recordes', key: 'navRecordes', icon: '🏆' },
  { page: 'rank', key: 'navRank', icon: '🏅' },
  { page: 'mensal', key: 'navMensal', icon: '📈' },
] as const;

export default function Portal() {
  const route = useHashRoute();
  // the chosen language applies from boot, not just after opening Settings —
  // fetched once here and propagated via LangContext (single source for the pages).
  // With no saved setting, the initial guess already matches the browser's
  // language (resolveInitialLang, web/src/i18n/index.ts) — without this the boot
  // would flash pt-BR before switching to the right language.
  const { data: langSetting } = useApi<Setting>('/api/settings/ui.lang');
  const [lang, setLangState] = useState(() => resolveInitialLang(null, navigator.languages));
  useEffect(() => {
    if (langSetting) setLangState(resolveInitialLang(langSetting.value, navigator.languages));
  }, [langSetting]);
  // applies to the document (lang/dir/data-script) every time the language
  // changes, whether from the initial guess, the loaded setting, or the manual switch below.
  useEffect(() => {
    aplicarIdioma(lang);
  }, [lang]);
  // immediate switch (UI); persisting to settings is the caller's responsibility
  // (today only Config.tsx, which already has the save-with-feedback helper).
  const setLang = (code: string) => setLangState(code);

  return (
    <LangContext.Provider value={{ lang, setLang }}>
      <div className="portal">
        <nav className="sidebar">
          <div className="brand">STAT<span>FEED</span></div>
          {NAV.map((n) => (
            <a key={n.page} href={`#/${n.page}`} className={`nav-item ${route.page === n.page ? 'on' : ''}`}>
              <span className="nav-icon">{n.icon}</span>{t(lang, n.key)}
            </a>
          ))}
          <a className="nav-item hud-link" href="/hud" target="_blank" rel="noreferrer">
            <span className="nav-icon">📡</span>{t(lang, 'navHud')} ↗
          </a>
          <div className="nav-spacer" />
          <a href="#/config" className={`nav-item ${route.page === 'config' ? 'on' : ''}`}>
            <span className="nav-icon">⚙️</span>{t(lang, 'configuracoes')}
          </a>
        </nav>
        <main className="content">
          {route.page === 'dashboard' && <Dashboard />}
          {route.page === 'partidas' && <Matches param={route.param} />}
          {route.page === 'estatisticas' && <Stats />}
          {route.page === 'temporadas' && <Periods />}
          {route.page === 'comparar' && <Compare />}
          {route.page === 'jogadores' && <Players param={route.param} />}
          {route.page === 'recordes' && <Bests />}
          {route.page === 'rank' && <Ranks />}
          {route.page === 'mensal' && <MonthlyReport />}
          {route.page === 'config' && <Config />}
        </main>
      </div>
    </LangContext.Provider>
  );
}
