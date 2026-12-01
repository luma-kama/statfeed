// web/src/hud/SessionBoard.tsx
// Session panel shared by the idle and postgame (v1) screens — moved out of
// Hud.tsx so Podium.tsx can reuse it
// without importing from Hud.tsx (would create a cycle — Hud.tsx imports Postgame
// from Podium.tsx). Behavior unchanged.
import { plural, useT } from '../i18n';
import type { SessionSummary } from './state';
import type { WinStreak } from './hudSummary';
import { fmtElapsed, ratingTier } from './format';
import { Icon } from './icons';
import { useNow } from './useNow';

/**
 * Session panel on the BETWEEN-matches screens (idle and postgame): W/L at
 * scoreboard size, how long the session has been running, and the form of
 * the last matches. Disappears entirely before the first match — with no
 * match, there's no session to summarize.
 */
export function SessionBoard({ session, streak }: { session: SessionSummary; streak?: WinStreak }) {
  const { lang, t } = useT();
  const elapsed = fmtElapsed(session.since, useNow(), lang);
  if (!session.since) return null;
  return (
    <div className="session-board">
      <div className="sb-title">
        {t('sessaoTitulo')}
        {elapsed ? t('desdeSufixo').replace('{e}', elapsed) : ''}
      </div>
      <div className="sb-vd">
        <span className="sb-side sb-w">
          <b>{session.wins}</b>
          <i>{plural(lang, session.wins, { one: t('vitoriaLabel_one'), other: t('vitoriaLabel_other') })}</i>
        </span>
        <span className="sb-sep" aria-hidden="true" />
        <span className="sb-side sb-l">
          <b>{session.losses}</b>
          <i>{plural(lang, session.losses, { one: t('derrotaLabel_one'), other: t('derrotaLabel_other') })}</i>
        </span>
      </div>
      <div className="sb-meta">
        {session.avgRating > 0 && (
          <span className={`sb-rating tier-${ratingTier(session.avgRating)}`}>
            <b>{session.avgRating.toFixed(1)}</b> {t('statfeedScoreMed')}
          </span>
        )}
        {session.mvps > 0 && (
          <span className="sb-mvp">
            <Icon name="mvp" /> {session.mvps} {t('mvpLabel')}
          </span>
        )}
      </div>
      {session.form.length > 0 && (
        <div className="sb-form">
          <span className="sb-form-label">
            {t('ultimasLabel')} {session.form.length}
          </span>
          <span className="form">
            {/* form guide convention: oldest → most recent, left → right (the
                data arrives most-recent-first); the underline marks the most recent */}
            {[...session.form].reverse().map((r, i, arr) => (
              <b key={i} className={`${r === 'V' ? 'v' : 'd'}${i === arr.length - 1 ? ' now' : ''}`}>
                {r === 'V' ? t('letraVitoria') : t('letraDerrota')}
              </b>
            ))}
          </span>
        </div>
      )}
      {streak && <StreakGoal streak={streak} />}
    </div>
  );
}

/**
 * Goal: current win streak against the personal record. Appears on the idle
 * screen and postgame. When the current streak reaches the record, the
 * target stops being the old record and becomes "don't lose" — hence the
 * `record` state. `announceRecord={false}` turns that announcement off (podium).
 * `career` (podium only): the strip above already says "Streak" (the session's), so this one says it is the career's;
 * elsewhere the short label stands alone (a long one collapses the bar on the match screen).
 */
export function StreakGoal({ streak, announceRecord = true, career = false }: { streak: WinStreak; announceRecord?: boolean; career?: boolean }) {
  const { t } = useT();
  if (streak.best === 0) return null; // no win yet at all: nothing to chase
  const pct = Math.min(100, (streak.current / streak.best) * 100);
  // `announceRecord: false` (the podium): the record has a single source there
  // (the server's brokenRecords) — this bar then only shows the chase.
  const isRecord = announceRecord && streak.isRecord;
  return (
    <div className={`streak-goal ${isRecord ? 'record' : ''}`}>
      <span className="sg-label">
        {isRecord ? (
          <>
            <Icon name="fire" /> {t('recordePessoal')}
          </>
        ) : (
          t(career ? 'sequenciaCarreiraLabel' : 'sequenciaLabel')
        )}
      </span>
      <span className="sg-now">{streak.current}</span>
      <div className="sg-track">
        <i className="sg-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="sg-best">
        <Icon name="win" /> {streak.best}
      </span>
    </div>
  );
}
