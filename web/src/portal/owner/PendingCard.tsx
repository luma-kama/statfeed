// web/src/portal/owner/PendingCard.tsx
// Dashboard: the "is this another account of yours?" card — the same question as the HUD between matches, the same
// answers, and ALL the suggested players on screen (the portal is where the HUD sends people when they do not fit there).
// With the question turned off it shows only the passive notice ("N partidas reais sem perfil seu"), never a nick.
import { tCount, useT } from '../../i18n';
import { groupCandidates, showOrphanNotice } from './model';
import { ActionError, AnswerFooter, CandidateRow, NoticeStrip, OrphanNotice } from './OwnerParts';
import type { OwnerState } from './useOwnerMe';

export default function PendingCard({ owner }: { owner: OwnerState }) {
  const { lang, t } = useT();
  const me = owner.me;
  if (!me) return null; // loading, or GET /api/me failed: the Dashboard stays exactly as it always was
  const { asked } = groupCandidates(me);
  const orphan = showOrphanNotice(me);
  if (!owner.notice && asked.length === 0 && !orphan && !owner.actionError) return null;

  return (
    <div className="owp owp-dash">
      <NoticeStrip owner={owner} />
      {asked.length > 0 && (
        <section className="owp-card" aria-label={tCount(lang, 'profilesQuestion', asked.length)}>
          <h3 className="owp-title" tabIndex={-1} data-owp-title>{tCount(lang, 'profilesQuestion', asked.length)}</h3>
          <ul className="owp-list">
            {asked.map((c) => <CandidateRow key={c.primaryId} c={c} kind="asked" owner={owner} />)}
          </ul>
          <AnswerFooter asked={asked} owner={owner} />
        </section>
      )}
      {orphan && (
        <OrphanNotice n={me.orphanMatches}>
          <a className="owp-link" href="#/config">{t('profilesOpen')}</a>
        </OrphanNotice>
      )}
      <ActionError owner={owner} />
    </div>
  );
}
