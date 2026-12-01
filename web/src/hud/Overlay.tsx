// web/src/hud/Overlay.tsx
// ADDITIVE overlay for the OBS browser source. Background is ALWAYS
// TRANSPARENT (native browser-source alpha — chroma key is buried). Driven
// by the SAME HUD phase machine via useHudSocket/state.ts (zero new reducer,
// zero new channel) — the game keeps the HUD running; only what it does NOT
// show goes here: live per-player Statfeed Score, session series/score,
// goal lower-third during the replay, "powered by STATFEED" mark. No scoreboard/
// boost/clock (the game already does that perfectly).
//
// No skin: skins paint backgrounds/ornaments meant for the opaque HUD — importing
// one here would break transparency. Only tokens.css (values) + overlay.css (its
// own layout, isolated from hud.css) come in.
import { useEffect } from 'react';
import { useHudSocket } from './useHudSocket';
import { useLang } from './useLang';
import { LangContext } from '../i18n';
import { useOverlayLayout, useOverlayWidgets } from './useOverlayWidgets';
import { useActiveArrangement } from './presets/useActiveArrangement';
import { resolveCalmoAoVivo } from './presets/arrangement';
import {
  ANCHORS,
  goalEligible,
  goalFlavorLabels,
  groupByAnchor,
  ratingsEligible,
  sessionEligible,
  sortByRating,
  widgetOn,
} from './overlayWidgets';
import { goalDelta, ratingAfterGoal, ratingBeforeGoal } from './goalChip';
import { fmtDecimal, fmtNota, kmh, ratingTier, teamColor } from './format';
import { shotHeightM } from './goalgeom';
import type { FeedItem, HudPlayer, LastGoal, SessionSummary, TeamInfo } from './state';
import { Icon } from './icons';
import { plural, useT } from '../i18n';
import './skins/tokens.css';
import './overlay.css';
import { isMe as isMeRow } from './ownerMe';

// At most 2 flavors on the overlay (3 chips at 2.6vh
// don't fit and don't get read in the ~5s of replay). The HUD keeps showing all
// of them — there's room there.
const MAX_OVERLAY_FLAVORS = 2;

const BLUE = '#1878e8';
const ORANGE = '#f2842c';

export default function Overlay() {
  const { state, mePrimaryId, meName } = useHudSocket();
  const lang = useLang(); // language bridge — no skin here, but lang/dir apply to the overlay too
  const enabled = useOverlayWidgets();
  const layout = useOverlayLayout();
  // "calm live" follows the SAME layout.active as Hud.tsx:
  // pure consumer, same hook
  // (useActiveArrangement with no `disabled` — /overlay is never the editor) and same
  // resolver. Only freezes the ENTRANCE choreography (overlay.css); bars/scoreboard
  // keep moving — same idiom as the calm sweep in hud.css.
  const arrangement = useActiveArrangement();

  useEffect(() => {
    document.documentElement.dataset.state = state.phase; // per-phase styling hook, same as Hud.tsx
  }, [state.phase]);
  useEffect(() => {
    document.documentElement.dataset.calmo = resolveCalmoAoVivo(arrangement) ? '1' : '';
  }, [arrangement]);

  const showRatings = widgetOn(enabled, 'ratings') && ratingsEligible(state.phase, state.players);
  const showSession = widgetOn(enabled, 'session') && sessionEligible(state.session);
  // The goal widget stays MOUNTED from the match's 1st goal onward — it
  // never unmounts (otherwise the exit has no way to transition, and React would
  // unmount it in one frame). `showGoal` only controls OPACITY (data-on in GoalWidget);
  // `goalMounted` controls whether the node exists in the DOM.
  const goalMounted = widgetOn(enabled, 'goal') && state.lastGoal !== null;
  const showGoal = goalMounted && goalEligible(state.phase, state.lastGoal);
  const showBrand = widgetOn(enabled, 'brand');

  // Position is USER config, never the skin's: each anchor of the
  // 3×3 grid becomes a CSS Grid cell in overlay.css; one wrapper per cell
  // stacks (flex-column) the widgets that landed there — never overlaps.
  const nodes = {
    ratings: showRatings ? (
      <RatingsWidget players={state.players} teams={state.teams} mePrimaryId={mePrimaryId} meName={meName} />
    ) : null,
    session: showSession ? <SessionWidget session={state.session} /> : null,
    goal: goalMounted ? (
      <GoalWidget
        goal={state.lastGoal as LastGoal}
        feed={state.feed}
        teams={state.teams}
        on={showGoal}
        ratingBefore={ratingBeforeGoal(state.goalRatingsBefore, (state.lastGoal as LastGoal).playerName)}
        ratingAfter={ratingAfterGoal(state.goalRatingsAfter, state.players, (state.lastGoal as LastGoal).playerName)}
      />
    ) : null,
    brand: showBrand ? <BrandSlot /> : null,
  };
  const grouped = groupByAnchor(layout, {
    ratings: showRatings,
    session: showSession,
    goal: goalMounted,
    brand: showBrand,
  });

  return (
    <LangContext.Provider value={{ lang, setLang: () => {} }}>
      <div className="overlay">
        {ANCHORS.map((anchor) => {
          const ids = grouped[anchor];
          if (!ids || ids.length === 0) return null;
          const [row, col] = anchor.split('-');
          return (
            <div key={anchor} className="ov-anchor" data-row={row} data-col={col} style={{ gridArea: anchor }}>
              {ids.map((id) => (
                <div key={id}>{nodes[id]}</div>
              ))}
            </div>
          );
        })}
      </div>
    </LangContext.Provider>
  );
}

function RatingsWidget({
  players,
  teams,
  mePrimaryId,
  meName,
}: {
  players: HudPlayer[];
  teams: TeamInfo[];
  mePrimaryId: string | null;
  meName: string | null;
}) {
  const { t } = useT();
  const ranked = sortByRating(players).filter((p) => p.rating !== null);
  return (
    <div className="ov-panel ov-ratings" data-slot="ratings">
      <div className="ov-label">
        <Icon name="star" /> {t('statfeedScoreLabel')}
      </div>
      <ol className="ov-ratings-list">
        {ranked.map((p) => {
          // "me" row: same test Hud.tsx already uses — free
          // data from useHudSocket, zero new channel. With no mePrimaryId/meName resolved,
          // no row gets marked: it degrades silently, same as the HUD already does.
          const isMe = isMeRow(p, { primaryId: mePrimaryId, name: meName });
          return (
            <li
              key={p.primaryId ?? p.name}
              className={`tier-${ratingTier(p.rating)}${isMe ? ' me' : ''}`}
              style={{ ['--team' as string]: teamColor(teams, p.team, p.team === 1 ? ORANGE : BLUE) }}
            >
              <span className="ov-r-name">{p.name ?? '—'}</span>
              <b className="ov-r-val">{p.rating!.toFixed(1)}</b>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function SessionWidget({ session }: { session: SessionSummary }) {
  const { lang, t } = useT();
  return (
    <div className="ov-panel ov-session" data-slot="session">
      <div className="ov-label">{t('sessaoLabel')}</div>
      <div className="ov-session-vd">
        <b className="w">
          {session.wins}
          {t('letraVitoria')}
        </b>
        <b className="l">
          {session.losses}
          {t('letraDerrota')}
        </b>
        {session.streak !== 0 && (
          <span className="ov-streak">
            {Math.abs(session.streak)} {plural(lang, Math.abs(session.streak), { one: t('seguidaSing'), other: t('seguidaPlural') })}
          </span>
        )}
      </div>
      {session.form.length > 0 && (
        <span className="ov-form">
          {[...session.form].reverse().map((r, i) => (
            <b key={i} className={r === 'V' ? 'v' : 'd'}>
              {r === 'V' ? t('letraVitoria') : t('letraDerrota')}
            </b>
          ))}
        </span>
      )}
    </div>
  );
}

function GoalWidget({
  goal,
  feed,
  teams,
  on,
  ratingBefore,
  ratingAfter,
}: {
  goal: LastGoal;
  feed: FeedItem[];
  teams: TeamInfo[];
  on: boolean; // eligible phase RIGHT NOW (controls only opacity — the node stays mounted)
  ratingBefore: number | null;
  ratingAfter: number | null;
}) {
  const { lang, t } = useT();
  const color = teamColor(teams, goal.team ?? undefined, goal.team === 1 ? ORANGE : BLUE);
  const speed = kmh(goal.speedKmh);
  const height = goal.shotFrom ? shotHeightM(goal.shotFrom) : null;
  const goalItem = feed.find((e) => e.eventType === 'Goal');
  const flavors = goalFlavorLabels(goalItem, feed).slice(0, MAX_OVERLAY_FLAVORS);
  const delta = ratingAfter !== null ? goalDelta(ratingBefore, ratingAfter) : null;
  return (
    <div className="ov-panel ov-goal" data-slot="goal" data-on={on ? '1' : '0'} style={{ ['--team' as string]: color }}>
      {/* key={goal.wallClock}: remounts (and re-animates the entrance) on every new goal,
          without unmounting the parent `.ov-goal` — it's the one holding the exit transition. */}
      <div key={goal.wallClock} className="ov-goal-in">
        <div className="ov-goal-line1">
          <span className="ov-goal-name">{goal.playerName ?? '—'}</span>
          {ratingAfter !== null && (
            <span className="ov-goal-rating">
              {fmtNota(ratingAfter)}
              {delta !== null && <b className="ov-goal-delta">+{fmtNota(delta)}</b>}
            </span>
          )}
        </div>
        <div className="ov-goal-line2">
          {speed !== null && <span className="ov-goal-stat">{speed} km/h</span>}
          {height !== null && <span className="ov-goal-stat">{fmtDecimal(height, lang)} m</span>}
          {flavors.map((f) => (
            <span key={f} className="ov-goal-flavor">
              {t(f)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function BrandSlot() {
  const { t } = useT();
  return (
    <div className="ov-brand" data-slot="brand">
      {t('poweredBy')} <b>STATFEED</b>
    </div>
  );
}
