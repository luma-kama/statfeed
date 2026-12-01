// web/src/hud/editor/HudEditor.tsx
// HUD editor v1 on its own route (`/hud/editor`). Canvas = the SAME production
// <Hud/> component (no second renderer) fed by the frozen preview
// (useEditorMatchData) plus the draft arrangement being edited
// (arrangementOverride) — only here, never on plain `/hud`, so outside this
// route the HUD renders identical to today.
import { useEffect, useMemo, useRef, useState } from 'react';
import { t as translate, LangContext } from '../../i18n';
import { useLang } from '../useLang';
import Hud from '../Hud';
import { Handles } from './Handles';
import { Catalog } from './Catalog';
import { useEditorMatchData } from './useEditorMatchData';
import { previewOutputFor, EDITOR_SCENES, type EditorScene } from './preview';
import { CURATED_PRESET_LABEL_KEY, CURATED_PRESETS, OFFICIAL_DOC, resolveArrangement, type ArrangementDoc, type Cell, type EscalaStep, type OpacidadeStep } from '../presets/arrangement';
import { groupsByCell, moveGroup, setCalmoAoVivo, setEscala, setOpacidade, slotContaining, toggleWidget } from './draft';
import { WIDGETS } from '../presets/registry';
import './editor.css';

interface LayoutSummary { id: number; name: string; updatedAt: string }
interface LayoutRow { id: number; name: string; doc: ArrangementDoc; updatedAt: string }

const SCENE_LABEL_KEY: Record<EditorScene, string> = { idle: 'editorAbaEspera', postgame: 'editorAbaPosJogo' };
const ESCALA_STEPS: EscalaStep[] = ['compacto', 'normal', 'grande'];
const OPACIDADE_STEPS: OpacidadeStep[] = ['normal', 'recuado'];
const ESCALA_KEY: Record<EscalaStep, string> = { compacto: 'editorEscalaCompacto', normal: 'editorEscalaNormal', grande: 'editorEscalaGrande' };
const OPACIDADE_KEY: Record<OpacidadeStep, string> = { normal: 'editorOpacidadeNormal', recuado: 'editorOpacidadeRecuado' };

function widgetFase(id: string): string {
  return id.split('.')[1];
}

export default function HudEditor() {
  const lang = useLang();
  // NEVER useT() here: HudEditor is the one that DEFINES the LangContext.Provider
  // below — the function itself reads the AMBIENT context (the outer one, default
  // pt-BR), not the one it's about to provide to its children (found while running
  // HudEditor.test.tsx: toolbar in pt-BR with the canvas in another language).
  // `t(lang, key)` direct (the pure function, not the hook) is the correct way to
  // translate the OWN JSX of a component that declares the Provider.
  const t = (chave: string) => translate(lang, chave);
  const { status, data } = useEditorMatchData();
  const now = useMemo(() => Date.now(), [status]);

  const [scene, setScene] = useState<EditorScene>('idle');
  const [draft, setDraft] = useState<ArrangementDoc>(OFFICIAL_DOC);
  const [name, setName] = useState(OFFICIAL_DOC.name);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [savedLayouts, setSavedLayouts] = useState<LayoutSummary[]>([]);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [selectedCell, setSelectedCell] = useState<string | null>(null);
  const [eyeFar, setEyeFar] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'salvo' | 'erro'>('idle');
  const canvasRef = useRef<HTMLDivElement>(null);

  // loads the ACTIVE preset (same pointer production reads) as the starting
  // point — "never opens empty": with no saved pointer, falls back to Official
  // (the 1st curated one).
  useEffect(() => {
    let vivo = true;
    fetch('/api/settings/layout.active')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { value: string | null } | null) => {
        const id = d?.value ? Number(d.value) : null;
        if (!id) return;
        return fetch(`/api/layouts/${id}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((l: LayoutRow | null) => {
            if (vivo && l?.doc) {
              setDraft(l.doc);
              setName(l.name);
              setActiveId(l.id);
            }
          });
      })
      .catch(() => {});
    refreshSavedList();
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function refreshSavedList() {
    fetch('/api/layouts')
      .then((r) => (r.ok ? r.json() : []))
      .then((l: LayoutSummary[]) => setSavedLayouts(l))
      .catch(() => {});
  }

  const preview = useMemo(() => previewOutputFor(scene, data, now), [scene, data, now]);
  const groups = useMemo(() => groupsByCell(scene, draft), [scene, draft]);

  function loadCurated(preset: ArrangementDoc) {
    setDraft(preset);
    setName(preset.name);
    setActiveId(null);
    setSelectedCell(null);
    setSaveState('idle');
  }

  function loadSaved(row: LayoutSummary) {
    fetch(`/api/layouts/${row.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((l: LayoutRow | null) => {
        if (!l) return;
        setDraft(l.doc);
        setName(l.name);
        setActiveId(l.id);
        setSelectedCell(null);
        setSaveState('idle');
      });
  }

  function createFromScratch() {
    setDraft({ v: 1, name: '', skin: null, fases: {} });
    setName('');
    setActiveId(null);
    setSelectedCell(null);
    setSaveState('idle');
  }

  // resolveArrangement is already cheap (walks a small object) — no dedicated
  // memo, called directly by id in the catalog/panel. Covers BOTH grid widgets
  // (idle/postgame, groupsByCell) AND kickoff (the 'live' phase, no grid —
  // groupsByCell would return [] for it, resolveArrangement has no such limit).
  function isOn(id: string): boolean {
    return id in resolveArrangement(draft, widgetFase(id));
  }

  function toggle(id: string) {
    const fase = widgetFase(id);
    setDraft((d) => toggleWidget(d, fase, id, isOn(id)));
  }

  async function persist(asNew: boolean) {
    setSaveState('saving');
    const finalName = name.trim() || t('editorNomePresetPlaceholder');
    const body = { name: finalName, doc: { ...draft, name: finalName } };
    const useExisting = !asNew && activeId != null;
    try {
      const res = await fetch(useExisting ? `/api/layouts/${activeId}` : '/api/layouts', {
        method: useExisting ? 'PUT' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error('save failed');
      const savedId = useExisting ? activeId! : (await res.json()).id;
      if (!useExisting) setActiveId(savedId);
      setName(finalName);
      setDraft((d) => ({ ...d, name: finalName }));
      await fetch('/api/settings/layout.active', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ value: String(savedId) }),
      });
      refreshSavedList();
      setSaveState('salvo');
    } catch {
      setSaveState('erro');
    }
  }

  const selectedGroup = selectedCell ? groups.find((g) => g.cell === selectedCell) : undefined;
  const selectedSlot = selectedGroup ? slotContaining(scene, draft, selectedGroup.widgetIds[0]) : undefined;

  return (
    <LangContext.Provider value={{ lang, setLang: () => {} }}>
      <div className="hud-editor" data-app="hud-editor">
        <header className="editor-toolbar">
          <h1>{t('editorTitulo')}</h1>
          <div className="editor-scene-tabs" role="tablist">
            {EDITOR_SCENES.map((s) => (
              <button key={s} type="button" role="tab" aria-selected={scene === s} onClick={() => { setScene(s); setSelectedCell(null); }}>
                {t(SCENE_LABEL_KEY[s])}
              </button>
            ))}
          </div>
          <button type="button" className="editor-btn" data-action="open-catalog" onClick={() => setCatalogOpen(true)}>+ {t('editorAbrirCatalogo')}</button>
          <label className="editor-check">
            <input
              type="checkbox"
              checked={draft.calmoAoVivo === true}
              onChange={(e) => setDraft((d) => setCalmoAoVivo(d, e.target.checked))}
            />
            {t('editorCalmoAoVivo')}
          </label>
          <button type="button" className="editor-btn" aria-pressed={eyeFar} onClick={() => setEyeFar((v) => !v)}>
            {t('editorOlhoDeLonge')}
          </button>
          <input
            className="editor-name-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('editorNomePresetPlaceholder')}
          />
          <button type="button" className="editor-btn primary" onClick={() => persist(false)}>{t('editorSalvar')}</button>
          <button type="button" className="editor-btn" onClick={() => persist(true)}>{t('editorSalvarComoNovo')}</button>
          {saveState === 'salvo' && <span className="editor-save-status ok">{t('editorSalvo')}</span>}
          {saveState === 'erro' && <span className="editor-save-status err">{t('editorErroSalvar')}</span>}
          <a className="editor-btn" href="/hud">{t('editorVoltarAoHud')}</a>
        </header>

        <div className="editor-body">
          <aside className="editor-sidebar">
            <h2>{t('editorPresetsCurados')}</h2>
            <ul>
              {CURATED_PRESETS.map((p) => (
                <li key={p.name}>
                  {/* DISPLAY only — loadCurated still sets the editable name input from
                      p.name (pt), so saving without renaming keeps the persisted value
                      byte-identical regardless of UI language. */}
                  <button type="button" onClick={() => loadCurated(p)}>
                    {t(CURATED_PRESET_LABEL_KEY.get(p) ?? '') || p.name}
                  </button>
                </li>
              ))}
              {savedLayouts.map((l) => (
                <li key={l.id}>
                  <button type="button" aria-current={activeId === l.id} onClick={() => loadSaved(l)}>{l.name}</button>
                </li>
              ))}
            </ul>
            <button type="button" className="editor-btn subtle" onClick={createFromScratch}>{t('editorCriarDoZero')}</button>
          </aside>

          <div className={`editor-canvas-wrap${eyeFar ? ' eye-far' : ''}`}>
            <div className="editor-canvas" ref={canvasRef}>
              {status === 'loading' ? (
                <p className="editor-loading">{t('editorCarregando')}</p>
              ) : (
                <>
                  <Hud preview={preview} arrangementOverride={draft} />
                  <Handles
                    containerRef={canvasRef}
                    groups={groups}
                    selectedCell={selectedCell}
                    onSelect={(cell) => setSelectedCell((c) => (c === cell ? null : cell))}
                    deps={[draft, scene, preview.isExample]}
                  />
                </>
              )}
            </div>
          </div>

          {selectedGroup && selectedSlot && (
            <aside className="editor-side-panel">
              <h2>{selectedCell}</h2>
              <ul>
                {selectedGroup.widgetIds.map((id) => (
                  <li key={id}>
                    <span>{id.slice(`hud.${scene}.`.length)}</span>
                    {WIDGETS[id]?.obrigatorio ? (
                      <span className="editor-catalog-badge">{t('editorObrigatorioNota')}</span>
                    ) : (
                      <button type="button" className="editor-toggle" aria-pressed onClick={() => toggle(id)}>
                        {t('editorLigado')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {selectedSlot.columns.length > 1 && (
                <div className="editor-degree-row">
                  {selectedSlot.columns.map((cell: Cell, i: number) => (
                    <button
                      key={cell}
                      type="button"
                      aria-pressed={cell === selectedCell}
                      onClick={() => {
                        setDraft((d) => moveGroup(d, scene, selectedGroup.widgetIds, cell));
                        setSelectedCell(cell); // panel follows the group to the new cell
                      }}
                    >
                      {t('editorColunaLabel').replace('{n}', String(i + 1))}
                    </button>
                  ))}
                </div>
              )}
              <div className="editor-degree-group">
                <span>{t('editorEscalaLabel')}</span>
                <div className="editor-degree-row">
                  {ESCALA_STEPS.map((step) => (
                    <button
                      key={step}
                      type="button"
                      aria-pressed={draft.escala?.[scene]?.[selectedSlot.anchorId] === step || (!draft.escala?.[scene]?.[selectedSlot.anchorId] && step === 'normal')}
                      onClick={() => setDraft((d) => setEscala(d, scene, selectedSlot.anchorId, step))}
                    >
                      {t(ESCALA_KEY[step])}
                    </button>
                  ))}
                </div>
              </div>
              <div className="editor-degree-group">
                <span>{t('editorOpacidadeLabel')}</span>
                <div className="editor-degree-row">
                  {OPACIDADE_STEPS.map((step) => (
                    <button
                      key={step}
                      type="button"
                      aria-pressed={draft.opacidade?.[scene]?.[selectedSlot.anchorId] === step || (!draft.opacidade?.[scene]?.[selectedSlot.anchorId] && step === 'normal')}
                      onClick={() => setDraft((d) => setOpacidade(d, scene, selectedSlot.anchorId, step))}
                    >
                      {t(OPACIDADE_KEY[step])}
                    </button>
                  ))}
                </div>
              </div>
            </aside>
          )}
        </div>

        {catalogOpen && <Catalog scene={scene} isOn={isOn} onToggle={toggle} onClose={() => setCatalogOpen(false)} />}
      </div>
    </LangContext.Provider>
  );
}
