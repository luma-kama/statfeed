// web/src/hud/Dashboard.tsx
// Fullscreen shell for the live dashboards. Routes by `view`: 'records' renders
// "progress to the record" (?view=records or a persisted setting; a third monitor is
// just another OBS source pointed at /hud?view=records), 'score' renders ScoreLive
// (the per-player rating dashboard), and any other `view` falls back to the generic
// shell (an empty grid with a title). Built on fluid tokens, useDashboardView and
// recordColors.ts.
//
// Current record = SNAPSHOT at boot: comes from `bests` (prop), which Hud.tsx already
// fetches from GET /api/hud/summary (useHudSummary, same call as the IDLE screen) — zero
// new route, zero second aggregation ruler. From there it's all CLIENT-side
// reading: compares against `state`, which already arrives over the live socket — no
// database query during the match.
import type { HudPlayer, HudState } from './state';
import type { PersonalBest } from '../../../shared/dto.js';
import { recordColor, recordDisplay, recordIcon, recordLabel } from './skins/recordColors';
import { fmtClock } from './format';
import { Icon } from './icons';
import { useT } from '../i18n';
import { ScoreLive } from './ScoreLive';
import { isMe } from './ownerMe';

export function Dashboard({
  view,
  state,
  mePrimaryId,
  meName,
  bests,
}: {
  view: string;
  state: HudState;
  mePrimaryId: string | null;
  meName: string | null;
  bests: PersonalBest[];
}) {
  const { t } = useT();
  if (view === 'records') {
    return <RecordProgress state={state} mePrimaryId={mePrimaryId} meName={meName} bests={bests} />;
  }
  if (view === 'score') {
    return <ScoreLive state={state} mePrimaryId={mePrimaryId} meName={meName} />;
  }
  return (
    <div className="dash-shell" data-view={view}>
      <div className="dash-grid">
        <div className="dash-title">{t('dashboardLabel')}</div>
        {/* dashboard 1 (live rating) plugs in here once the per-player payload arrives */}
        <div className="dash-sub">{view}</div>
      </div>
    </div>
  );
}

/**
 * Value of the metric IN THE CURRENT MATCH, in the same unit as this id's `PersonalBest.value`
 * (server/src/stats.ts#personalBests). `rating` uses the damped live rating —
 * the same number already shown in the scorebar (`state.myRating`), not the final podium
 * rating (that granularity comparison is dashboard 1's scope, not this one's).
 */
export function currentValueFor(id: string, state: HudState, me: HudPlayer | undefined, meName: string | null): number {
  switch (id) {
    case 'goals':
      return me?.goals ?? 0;
    case 'assists':
      return me?.assists ?? 0;
    case 'saves':
      return me?.saves ?? 0;
    case 'demos':
      return me?.demos ?? 0;
    case 'score':
      return me?.score ?? 0;
    case 'rating':
      return state.myRating ?? 0;
    case 'rout': {
      if (me?.team === undefined) return 0;
      const mine = state.score[me.team] ?? 0;
      const theirs = state.score[me.team === 0 ? 1 : 0] ?? 0;
      return Math.max(0, mine - theirs);
    }
    case 'overtime':
      return state.overtime ? (state.clock ?? 0) : 0;
    case 'goalSpeed': {
      // matchGoals only has playerName (no primaryId) — same name-based identification
      // the rest of the HUD uses to find "me" outside the players array (e.g. the feed).
      let melhor = 0;
      for (const g of state.matchGoals) {
        if (g.speedKmh != null && isMe({ name: g.playerName }, { primaryId: null, name: meName })) melhor = Math.max(melhor, g.speedKmh);
      }
      return melhor;
    }
    case 'winStreak':
      return Math.max(0, state.session.streak);
    default:
      return 0;
  }
}

/** Numerator formatted in the same place/unit as the record's `display` (denominator). */
export function fmtCurrent(id: string, v: number): string {
  if (id === 'overtime') return fmtClock(v);
  if (id === 'rating') return v.toFixed(1);
  if (id === 'rout') return v > 0 ? `+${v}` : '0';
  return String(Math.round(v));
}

function RecordProgress({
  state,
  mePrimaryId,
  meName,
  bests,
}: {
  state: HudState;
  mePrimaryId: string | null;
  meName: string | null;
  bests: PersonalBest[];
}) {
  const { lang, t } = useT();
  const me = state.players.find((p) => isMe(p, { primaryId: mePrimaryId, name: meName }));

  return (
    <div className="dash-shell dash-records" data-view="records">
      <div className="dash-records-head">
        <span className="dash-title">{t('progressoRecorde')}</span>
        <span className="dash-sub">{t('partidaAtual')}</span>
      </div>
      {bests.length === 0 ? (
        <div className="dash-sub">{t('semRecordesAindaJogueAPrimeira')}</div>
      ) : (
        <div className="dash-records-grid">
          {bests.map((b) => {
            const cur = currentValueFor(b.id, state, me, meName);
            const pct = b.value > 0 ? Math.min(100, (cur / b.value) * 100) : 0;
            const broke = b.value > 0 && cur >= b.value;
            return (
              <div className={`dash-record ${broke ? 'record' : ''}`} key={b.id}>
                <div className="dr-head">
                  <Icon name={recordIcon(b.id)} className="dr-icon" />
                  <span className="dr-label">{recordLabel(t, b.id, b.label)}</span>
                  {broke && <Icon name="fire" className="dr-fire" />}
                </div>
                <div className="dr-track" style={{ ['--record-fill' as string]: recordColor(b.id) }}>
                  <i className="dr-fill" style={{ width: `${pct}%` }} />
                </div>
                <div className="dr-values">
                  <b>{fmtCurrent(b.id, cur)}</b>
                  <span>{recordDisplay(t, lang, b.id, b.value, b.display)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
