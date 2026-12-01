// web/src/hud/OwnerQuestion.tsx
// "Is this profile also you?" — the between-matches question.
// Only the waiting screen (`Idle`) renders it, never the game, the goal replay or the podium. What to ask comes from `ownerPrompt.ts`; the answers are `useHudSocket`'s.
import type { OwnerCandidate } from '../../../shared/dto';
import { useT } from '../i18n';
import { useFxLevelOff } from './anim';
import { OFFER_NO_OTHER_ACCOUNT } from './ownerPrompt';
import type { OwnerPromptApi } from './useHudSocket';

/** "Epic|1234" -> "Epic" (the platform of a PrimaryId) */
export function platformOf(primaryId: string): string {
  const bar = primaryId.indexOf('|');
  return bar > 0 ? primaryId.slice(0, bar) : '';
}

function Meta({ c }: { c: OwnerCandidate }) {
  const { t } = useT();
  const plat = platformOf(c.primaryId);
  const n = t(c.matches === 1 ? 'ownerMatchesOne' : 'ownerMatchesMany').replace('{n}', String(c.matches));
  return <span className="oq-meta">{plat ? `${plat} · ${n}` : n}</span>;
}

export function OwnerQuestion({ api }: { api: OwnerPromptApi }) {
  const { t } = useT();
  const { prompt, confirmed } = api;
  const fxOff = useFxLevelOff();
  const noOtherAccount = OFFER_NO_OTHER_ACCOUNT && (
    <button type="button" className="oq-btn oq-quiet" data-act="no-other" onClick={() => void api.disableSuggestions()}>
      {t('ownerNoOtherAccount')}
    </button>
  );

  // DOM order IS the layout order (hud.css auto-places the rows): confirmation first, then the question that is still
  // pending (the answer can leave other suggestions), then the error line. Never two of them on the same row.
  return (
    <aside className={`owner-ask${fxOff ? ' fx-off' : ''}`} role="region" aria-label={t('ownerAskMany')} data-cell="b3c1" data-kind={prompt?.kind ?? 'confirmed'}>
      {confirmed && (
        <p className="oq-confirmed" data-testid="owner-confirmed">
          {t('ownerConfirmedUndo').replace('{name}', confirmed)}
        </p>
      )}
      {prompt?.kind === 'ask' && (
        <>
          <h2 className="oq-title">{t(prompt.candidates.length === 1 ? 'ownerAskOne' : 'ownerAskMany')}</h2>
          <ul className="oq-list">
            {prompt.candidates.map((c) => (
              <li key={c.primaryId} className="oq-row">
                <span className="oq-name">{c.name}</span>
                <Meta c={c} />
                <button type="button" className="oq-btn oq-yes" data-act="mine" onClick={() => void api.confirm(c.primaryId)}>
                  {t('ownerMine')}
                </button>
              </li>
            ))}
          </ul>
          <div className="oq-actions">
            <button
              type="button"
              className="oq-btn"
              data-act="not-me"
              onClick={() => void api.dismiss(prompt.candidates.map((c) => c.primaryId))}
            >
              {t(prompt.candidates.length === 1 ? 'ownerNotMe' : 'ownerNoneOfThese')}
            </button>
            {noOtherAccount}
          </div>
        </>
      )}
      {prompt?.kind === 'portal' && (
        <>
          {/* more than three suggested: not a single nick on the broadcast, and no dismiss is ever sent from here */}
          <p className="oq-portal" data-testid="owner-portal-line">
            {t('ownerPortalLine')}
          </p>
          <div className="oq-actions">
            <button type="button" className="oq-btn" data-act="not-now" onClick={() => api.snooze()}>
              {t('ownerNotNow')}
            </button>
            {noOtherAccount}
          </div>
        </>
      )}
      {api.error && (
        <p className="oq-error" role="alert" data-testid="owner-error">
          {t(api.error === 'portal' ? 'ownerErrPortal' : 'ownerErrFailed')}
        </p>
      )}
    </aside>
  );
}
