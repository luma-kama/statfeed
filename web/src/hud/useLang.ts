// web/src/hud/useLang.ts
// Language bridge for the HUD/Overlay. Same precedence pattern as useSkin.ts
// (persisted setting → fallback), except the fallback here isn't a fixed id:
// with no `ui.lang` saved, it matches the browser's language
// (resolveInitialLang, web/src/i18n/index.ts). NO HUD string is translated
// here — that's a separate concern; this hook only resolves WHICH language is
// active and applies lang/dir/data-script on the document, so Hud.tsx and
// Overlay.tsx can provide LangContext with `useT()` already working.
import { useEffect, useState } from 'react';
import { aplicarIdioma, resolveInitialLang } from '../i18n';

const SETTING_KEY = 'ui.lang';

export function useLang(): string {
  const [lang, setLang] = useState(() => resolveInitialLang(null, navigator.languages));

  useEffect(() => {
    let vivo = true;
    fetch(`/api/settings/${SETTING_KEY}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (vivo) setLang(resolveInitialLang(d?.value ?? null, navigator.languages));
      })
      .catch(() => {
        /* no settings server → falls back to the browser's guess */
      });
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    aplicarIdioma(lang);
  }, [lang]);

  return lang;
}
