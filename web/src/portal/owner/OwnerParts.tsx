// web/src/portal/owner/OwnerParts.tsx
// Pieces shared by the Dashboard card and Settings › Your profiles: the candidate row (with the
// "That's me anyway" second confirmation), the answer footer and the notice strip ("joined" + "Undo").
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { tCount, useT } from '../../i18n';
import { fmtWhen } from '../format';
import { platformOf } from './model';
import { NO_OTHER_ACCOUNT_BUTTON } from './pendingWithOwner';
import type { OwnerCandidate } from './ownerApi';
import type { OwnerState } from './useOwnerMe';
import './owner.css';

export type RowKind = 'asked' | 'others' | 'dismissed' | 'blocked';

/** Fills `{name}`-style placeholders of a dictionary text. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function PlatformTag({ primaryId }: { primaryId: string }) {
  const p = platformOf(primaryId);
  return p ? <span className="owp-tag">{p}</span> : null;
}

/** "Settings › Your profiles [› Dismissed]": where the screen sends people back to (names come from the dictionary, per language). */
export function useWhere(): { profiles: string; dismissed: string } {
  const { t } = useT();
  const profiles = `${t('configuracoes')} › ${t('profilesTitle')}`;
  return { profiles, dismissed: `${profiles} › ${t('profilesDismissedTitle')}` };
}

/**
 * Inline confirmation. Takes the focus when it opens; `Escape` is "Cancelar". When it closes the focus goes back to the
 * button that opened it — and if that button is gone (the row was removed or added), to a defined place of the section
 * (the notice strip, else the section title), never to `body`.
 */
export function ConfirmDialog({ label, tone, onClose, children }: { label: string; tone: 'danger' | 'warn'; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const host = ref.current?.closest('.owp') ?? null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (before && before.isConnected && before !== document.body) { before.focus({ preventScroll: true }); return; }
      const fallback = host?.querySelector<HTMLElement>('.owp-strip') ?? host?.querySelector<HTMLElement>('[data-owp-title]');
      fallback?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div ref={ref} tabIndex={-1} className={`owp-confirm owp-confirm--${tone}`} role="alertdialog" aria-label={label}>
      {children}
    </div>
  );
}

export function CandidateRow({ c, kind, owner }: { c: OwnerCandidate; kind: RowKind; owner: OwnerState }) {
  const { lang, t } = useT();
  /** match count of the 409 (null = not asking) — the server's number, not the possibly stale `c.sharedMatches` */
  const [askSame, setAskSame] = useState<number | null>(null);
  const asBlocked = kind === 'blocked';
  const named = (label: string) => `${label} — ${c.name}`;

  const claim = async (confirm: boolean) => {
    const r = await owner.claim(c, confirm);
    if (r.kind === 'needs-confirm') setAskSame(r.sharedMatches); // the 409: it already shared matches with a profile of yours
    else setAskSame(null);
  };

  const meta = asBlocked
    ? tCount(lang, 'profilesSharedReason', c.sharedMatches)
    : tCount(lang, 'profilesPresence', c.matches);

  return (
    <li className={`owp-row owp-row--${kind}`} data-testid={`owp-row-${kind}`}>
      <div className="owp-who">
        <span className="owp-name">{c.name}</span>
        <PlatformTag primaryId={c.primaryId} />
        <small className="owp-meta">{meta}</small>
      </div>
      <div className="owp-actions">
        {asBlocked ? (
          <button type="button" className="owp-btn owp-btn--ghost" aria-label={named(t('profilesIsMineAnyway'))} disabled={owner.busy || owner.locked} onClick={() => setAskSame(c.sharedMatches)}>
            {t('profilesIsMineAnyway')}
          </button>
        ) : (
          // full green only for who the server SUGGESTED; adding someone nobody asked about is a step lower
          <button type="button" className={`owp-btn ${kind === 'asked' ? 'owp-btn--primary' : 'owp-btn--ghost'}`}
            aria-label={named(t('profilesIsMine'))} disabled={owner.busy || owner.locked} onClick={() => void claim(false)}>
            {t('profilesIsMine')}
          </button>
        )}
        {kind === 'asked' && (
          <button type="button" className="owp-btn owp-btn--ghost" aria-label={named(t('profilesNotMe'))} disabled={owner.busy || owner.locked}
            onClick={() => void owner.dismiss([c.primaryId])}>
            {t('profilesNotMe')}
          </button>
        )}
      </div>
      {askSame !== null && (
        <ConfirmDialog tone="warn" onClose={() => setAskSame(null)} label={fill(t('profilesAnywayTitle'), { name: c.name })}>
          <b>{fill(t('profilesAnywayTitle'), { name: c.name })}</b>
          <p>{tCount(lang, 'profilesSharedReason', askSame)} {t('profilesAnywayText')}</p>
          <div className="owp-actions">
            <button type="button" className="owp-btn owp-btn--danger" disabled={owner.busy} onClick={() => void claim(true)}>
              {t('profilesAnywayConfirm')}
            </button>
            <button type="button" className="owp-btn owp-btn--ghost" onClick={() => setAskSame(null)}>{t('profilesCancel')}</button>
          </div>
        </ConfirmDialog>
      )}
    </li>
  );
}

/** "None of these" (dismisses exactly the players on screen, one call each) and "I have no other account" — which says BEFORE what it does. */
export function AnswerFooter({ asked, owner }: { asked: OwnerCandidate[]; owner: OwnerState }) {
  const { t } = useT();
  const where = useWhere();
  return (
    <div className="owp-footer">
      {asked.length > 1 && (
        <div className="owp-actions">
          <button type="button" className="owp-btn owp-btn--ghost" disabled={owner.busy || owner.locked}
            onClick={() => void owner.dismiss(asked.map((c) => c.primaryId))}>
            {t('profilesNoneOfThese')}
          </button>
        </div>
      )}
      {NO_OTHER_ACCOUNT_BUTTON && (
        <div className="owp-off">
          <p className="owp-hint">{fill(t('profilesNoOtherAccountHint'), { where: where.profiles, action: t('profilesAskAgain') })}</p>
          <button type="button" className="owp-btn owp-btn--ghost" disabled={owner.busy || owner.locked} onClick={() => void owner.setSuggestions(false)}>
            {t('profilesNoOtherAccount')}
          </button>
        </div>
      )}
    </div>
  );
}

/** Where a profile removed by "desfazer" really is now: under the list the server put it in, or in none. */
function undoneText(n: { primaryId: string; name: string }, owner: OwnerState, where: { profiles: string; dismissed: string }, t: (k: string) => string): string {
  const c = owner.me?.candidates.find((x) => x.primaryId === n.primaryId);
  if (!c) return fill(t('profilesUndoneUnlisted'), { name: n.name });
  if (c.sharedMatches > 0) return fill(t('profilesUndoneShared'), { name: n.name, where: `${where.profiles} › ${t('profilesSharedTitle')}` });
  return fill(t('profilesUndone'), { name: n.name, where: where.dismissed });
}

/** What the last answer did: how many matches came in (with "desfazer"), that it was undone, or that the list was stale. */
export function NoticeStrip({ owner }: { owner: OwnerState }): ReactNode {
  const { lang, t } = useT();
  const where = useWhere();
  const n = owner.notice;
  if (!n) return null;
  return (
    <div className="owp-strip" role="status" tabIndex={-1}>
      <span>
        {n.kind === 'entered' && fill(tCount(lang, 'profilesEntered', n.entered), { name: n.name })}
        {n.kind === 'undone' && undoneText(n, owner, where, t)}
        {n.kind === 'dismissed' && fill(t('profilesDismissedNotice'), { where: where.dismissed })}
        {n.kind === 'stale' && t('profilesListRefreshed')}
      </span>
      {n.kind === 'entered' && (
        <button type="button" className="owp-btn owp-btn--ghost" disabled={owner.busy} onClick={() => void owner.undo()}>
          {t('profilesUndo')}
        </button>
      )}
      <button type="button" className="owp-x" aria-label={t('profilesClose')} onClick={owner.clearNotice}>×</button>
    </div>
  );
}

export function ActionError({ owner }: { owner: OwnerState }): ReactNode {
  const { t } = useT();
  return owner.actionError ? <div className="owp-error" role="alert">{t('erroPrefixo')}{owner.actionError}</div> : null;
}

/** The passive notice: no nick, no question — only that real matches are without a profile of yours. */
export function OrphanNotice({ n, children }: { n: number; children?: ReactNode }) {
  const { lang } = useT();
  return (
    <div className="owp-orphans" data-testid="owp-orphans">
      <span>{tCount(lang, 'profilesOrphans', n)}</span>
      {children}
    </div>
  );
}

export { fmtWhen };
