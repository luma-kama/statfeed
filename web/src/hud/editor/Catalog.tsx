// web/src/hud/editor/Catalog.tsx
// Widget catalog modal for the editor: grouped by reading WEIGHT (registry.ts,
// literal class — hero > panel > band > pill), with the "impossible shelf"
// (MMR/minimap/continuous position don't exist in the Stats API, stated ON
// SCREEN) and the kickoff widget as a separate preference — it belongs to the
// 'live' phase, which the v1 preview doesn't show (idle/postgame only, product
// decision), but the catalog still needs to expose it.
import { useT } from '../../i18n';
import { WIDGETS, type PesoLeitura } from '../presets/registry';
import type { EditorScene } from './preview';

const PESO_ORDER: PesoLeitura[] = ['heroi', 'painel', 'faixa', 'pill'];
const PESO_KEY: Record<PesoLeitura, string> = {
  heroi: 'editorPesoHeroi',
  painel: 'editorPesoPainel',
  faixa: 'editorPesoFaixa',
  pill: 'editorPesoPill',
};

export function Catalog({
  scene,
  isOn,
  onToggle,
  onClose,
}: {
  scene: EditorScene;
  /** widgetId → present in the resolved arrangement (on). */
  isOn: (widgetId: string) => boolean;
  onToggle: (widgetId: string) => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const prefix = `hud.${scene}.`;
  const widgetsDaFase = Object.entries(WIDGETS).filter(([id]) => id.startsWith(prefix));

  return (
    <div className="editor-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="editor-modal" role="dialog" aria-modal="true" aria-label={t('editorCatalogoTitulo')} onClick={(e) => e.stopPropagation()}>
        <div className="editor-modal-head">
          <h2>{t('editorCatalogoTitulo')}</h2>
          <button type="button" className="editor-btn" onClick={onClose}>{t('editorFechar')}</button>
        </div>

        {PESO_ORDER.map((peso) => {
          const widgets = widgetsDaFase.filter(([, def]) => def.peso === peso);
          if (widgets.length === 0) return null;
          return (
            <section key={peso} className="editor-catalog-group">
              <h3>{t(PESO_KEY[peso])}</h3>
              <ul>
                {widgets.map(([id, def]) => (
                  <li key={id} className="editor-catalog-item" data-widget-id={id}>
                    <span className="editor-catalog-id">{id.slice(prefix.length)}</span>
                    {def.obrigatorio ? (
                      <span className="editor-catalog-badge">{t('editorObrigatorioNota')}</span>
                    ) : (
                      <button
                        type="button"
                        className="editor-toggle"
                        aria-pressed={isOn(id)}
                        onClick={() => onToggle(id)}
                      >
                        {isOn(id) ? t('editorLigado') : t('editorDesligado')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        {/* kickoff belongs to the 'live' phase (outside the v1 preview) but lives in
            the same catalog — OFF by default (absent from the official arrangement). */}
        <section className="editor-catalog-group">
          <h3>{t('editorPesoFaixa')}</h3>
          <ul>
            <li className="editor-catalog-item" data-widget-id="hud.live.kickoff">
              <span className="editor-catalog-id">{t('kickoffLabel')}</span>
              <button
                type="button"
                className="editor-toggle"
                aria-pressed={isOn('hud.live.kickoff')}
                onClick={() => onToggle('hud.live.kickoff')}
              >
                {isOn('hud.live.kickoff') ? t('editorLigado') : t('editorDesligado')}
              </button>
            </li>
          </ul>
        </section>

        <section className="editor-catalog-impossivel">
          <h3>{t('editorImpossivelTitulo')}</h3>
          <p>{t('editorImpossivelTexto')}</p>
          <p>{t('editorRankDigitado')}</p>
        </section>
      </div>
    </div>
  );
}
