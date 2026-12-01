// web/src/portal/owner/ProfilesSection.tsx
// Settings › "Your profiles": the confirmed profiles (with "Remove", which says BEFORE what changes), the question
// ("It's mine" / "Not me" / "None of these" / "I have no other account"), the blocked ones ("That's me anyway"),
// the dismissed ones ("It's mine" undoes a "not me") and, with the question off, "Ask again".
// Nothing here is a raw id: only the platform prefix ever shows.
import { useState } from 'react';
import { tCount, useT } from '../../i18n';
import { groupCandidates, showOrphanNotice } from './model';
import { ActionError, AnswerFooter, CandidateRow, ConfirmDialog, NoticeStrip, OrphanNotice, PlatformTag, fill, fmtWhen } from './OwnerParts';
import type { OwnerProfileDto } from './ownerApi';
import type { OwnerState } from './useOwnerMe';

function ProfileRow({ p, last, otherProfiles, owner }: { p: OwnerProfileDto; last: boolean; otherProfiles: boolean; owner: OwnerState }) {
  const { lang, t } = useT();
  const [asking, setAsking] = useState(false);
  return (
    <li className="owp-row owp-row--profile" data-testid="owp-profile">
      <div className="owp-who">
        <span className="owp-name">{p.name}</span>
        <PlatformTag primaryId={p.primaryId} />
        <small className="owp-meta">
          {tCount(lang, 'profilesMatchCount', p.matches)} · {fill(t('profilesLastSeen'), { when: fmtWhen(p.lastSeen, Date.now(), lang) })}
        </small>
      </div>
      <div className="owp-actions">
        <button type="button" className="owp-btn owp-btn--ghost" aria-label={`${t('profilesRemove')} — ${p.name}`} disabled={owner.busy} onClick={() => setAsking(true)}>
          {t('profilesRemove')}
        </button>
      </div>
      {asking && (
        <ConfirmDialog tone="danger" onClose={() => setAsking(false)} label={fill(t('profilesRemoveTitle'), { name: p.name })}>
          <b>{fill(t('profilesRemoveTitle'), { name: p.name })}</b>
          <p>
            {tCount(lang, 'profilesRemoveLeaves', p.matches)}
            {otherProfiles ? ` ${t('profilesRemoveShared')}` : ''}
          </p>
          <p>{last ? t('profilesRemoveNothingDeletedLast') : fill(t('profilesRemoveNothingDeleted'), { dismissed: t('profilesDismissedTitle'), shared: t('profilesSharedTitle') })}</p>
          {last && <p className="owp-warn">{t('profilesRemoveLast')}</p>}
          <div className="owp-actions">
            <button type="button" className="owp-btn owp-btn--danger" disabled={owner.busy}
              onClick={() => { void owner.remove(p).then(() => setAsking(false)); }}>
              {t('profilesRemoveConfirm')}
            </button>
            <button type="button" className="owp-btn owp-btn--ghost" onClick={() => setAsking(false)}>{t('profilesCancel')}</button>
          </div>
        </ConfirmDialog>
      )}
    </li>
  );
}

export default function ProfilesSection({ owner }: { owner: OwnerState }) {
  const { lang, t } = useT();
  const me = owner.me;

  let body;
  if (owner.loading) {
    body = <p className="muted owp-state" data-testid="owp-loading">{t('profilesLoading')}</p>;
  } else if (!me) {
    body = (
      <div className="owp-state">
        <p className="muted">{t('profilesLoadError')}</p>
        <button type="button" className="owp-btn owp-btn--ghost" onClick={() => void owner.reload()}>{t('profilesRetry')}</button>
      </div>
    );
  } else {
    const g = groupCandidates(me);
    const orphan = showOrphanNotice(me);
    body = (
      <>
        <NoticeStrip owner={owner} />
        {me.profiles.length === 0 ? (
          <div className="owp-empty" data-testid="owp-empty">
            <b>{t('profilesEmptyTitle')}</b>
            <p className="muted">{t('profilesEmptyHint')}</p>
          </div>
        ) : (
          <ul className="owp-list" data-testid="owp-profiles">
            {me.profiles.map((p) => (
              <ProfileRow key={p.primaryId} p={p} last={me.profiles.length === 1} otherProfiles={me.profiles.length > 1} owner={owner} />
            ))}
          </ul>
        )}

        {g.asked.length > 0 && (
          <section className="owp-block owp-block--ask">
            <h5 className="owp-sub">{tCount(lang, 'profilesQuestion', g.asked.length)}</h5>
            <ul className="owp-list">{g.asked.map((c) => <CandidateRow key={c.primaryId} c={c} kind="asked" owner={owner} />)}</ul>
            <AnswerFooter asked={g.asked} owner={owner} />
          </section>
        )}

        {me.suggestions === 'off' && (
          <section className="owp-block" data-testid="owp-off">
            <p className="muted">{t('profilesQuestionOff')}</p>
            {orphan && <OrphanNotice n={me.orphanMatches} />}
            <div className="owp-actions">
              <button type="button" className="owp-btn owp-btn--primary" disabled={owner.busy} onClick={() => void owner.setSuggestions(true)}>
                {t('profilesAskAgain')}
              </button>
            </div>
          </section>
        )}

        {g.others.length > 0 && (
          <section className="owp-block">
            <h5 className="owp-sub">{t('profilesOthersTitle')}</h5>
            <ul className="owp-list">{g.others.map((c) => <CandidateRow key={c.primaryId} c={c} kind="others" owner={owner} />)}</ul>
          </section>
        )}

        {g.blocked.length > 0 && (
          <section className="owp-block">
            <h5 className="owp-sub">{t('profilesSharedTitle')}</h5>
            <ul className="owp-list">{g.blocked.map((c) => <CandidateRow key={c.primaryId} c={c} kind="blocked" owner={owner} />)}</ul>
          </section>
        )}

        {g.dismissed.length > 0 && (
          <section className="owp-block" data-testid="owp-dismissed">
            <h5 className="owp-sub">{t('profilesDismissedTitle')}</h5>
            <p className="muted owp-hint">{t('profilesDismissedHint')}</p>
            <ul className="owp-list owp-list--scroll">{g.dismissed.map((c) => <CandidateRow key={c.primaryId} c={c} kind="dismissed" owner={owner} />)}</ul>
          </section>
        )}
        <ActionError owner={owner} />
      </>
    );
  }

  return (
    <div className="v3-panel config-block owp owp-config" style={{ marginTop: 14 }} data-testid="profiles-section">
      <h4 tabIndex={-1} data-owp-title>{t('profilesTitle')}</h4>
      <p className="muted owp-intro">{t('profilesIntro')}</p>
      {body}
    </div>
  );
}
