// web/src/portal/pages/match/ReplayControls.tsx
// Replay transport: previous/next, play-pause, and playhead restart.
import { useT } from '../../../i18n';

export function ReplayControls({ lancesCount, tocando, onAnterior, onProximo, onTogglePlay, onInicio }: {
  lancesCount: number;
  tocando: boolean;
  onAnterior: () => void;
  onProximo: () => void;
  onTogglePlay: () => void;
  onInicio: () => void;
}) {
  const { t } = useT();
  return (
    <div className="row-gap transporte">
      <button className="btn ghost" disabled={lancesCount === 0} onClick={onAnterior}>{t('replayAnterior')}</button>
      <button className="btn play" disabled={lancesCount === 0} onClick={onTogglePlay}>
        {tocando ? t('replayPausar') : t('replayReproduzir')}
      </button>
      <button className="btn ghost" disabled={lancesCount === 0} onClick={onProximo}>{t('replayProximo')}</button>
      <button className="btn ghost" onClick={onInicio}>{t('replayInicio')}</button>
      <span className="muted dica">{t('replayDica')}</span>
    </div>
  );
}
