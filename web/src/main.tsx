import { createRoot } from 'react-dom/client';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import App from './App';
import { applyBrowserLanguage } from './i18n';

// lang / dir / data-script before the first render: index.html ships only a neutral lang="en", and Portal, HUD and Overlay
// re-apply the saved `ui.lang` once it arrives (main.test.tsx holds the order)
applyBrowserLanguage(navigator.languages);

createRoot(document.getElementById('root')!).render(<App />);
