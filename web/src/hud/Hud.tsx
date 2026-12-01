// web/src/hud/Hud.tsx
import { useEffect, useState, type CSSProperties } from 'react';
import { useHudSocket } from './useHudSocket';
import { useSkin } from './useSkin';
import { useLang } from './useLang';
import { useVitrine, type VitrineOutput } from './vitrine/useVitrine';
import { useFita } from './fita/useFita';
import { parseFitaQuery } from './fita/fita';
import { Selo } from './fita/Selo';
import { LangContext, plural, tCount, useT } from '../i18n';
import { useDashboardView, DEFAULT_VIEW } from './useDashboardView';
import { useCenterClearView } from './useCenterClearView';
import { Dashboard } from './Dashboard';
import { sessionEligible } from './overlayWidgets';
import { KICKOFF_WINDOW_MS, kickoffEligible, kickoffGoalNumber } from './kickoff';
import { useActiveArrangement } from './presets/useActiveArrangement';
import { resolveCalmoAoVivo, type ArrangementDoc } from './presets/arrangement';
import { resolvedCell, slotStyle, widgetOn } from './widgetSlots';
import { SessionBoard, StreakGoal } from './SessionBoard';
import { useNow } from './useNow';
import type { HudState, SessionSummary, TeamInfo } from './state';
import type { HudSummary, HudWindow, WinStreak } from './hudSummary';
import { encontroPartes, fmtClock, fmtNota, fmtSessionClock, odometer, parseArena, ratingTier, teamColor, teamName } from './format';
import { PlayerCards } from './PlayerCards';
import { GoalReplay } from './GoalReplay';
import { MomentBoard } from './MomentBoard';
import { useFxLevelOff } from './anim';
import { TopScorers } from './TopScorers';
import { Timeline } from './TimelineBar';
import { Icon } from './icons';
import { nextGoals } from './goals';
import { recordDisplay, recordIcon, recordLabel } from './skins/recordColors';
import { TournamentAdvanceScene, TournamentLowerThirdBody, TournamentRoundBanner, useTournament } from './TournamentWidgets';
import type { TournamentView } from './tournament';
import './skins/tokens.css';
import './hud.css';
import './skins/reference/skin.css';
import './skins/broadcast/tokens.css';
import './skins/broadcast/skin.css';
// AFTER hud.css (kept for readability — Podium.tsx is HUD-specific, imported
// alongside the other screen components below). The import order used to break
// a specificity tie against hud.css's shared `.intro, .postgame`
// base rule; but Vite's dev server doesn't inject side-effect
// CSS in a stable order across runs (production bundling wasn't the risk —
// the dev server was), so the tie is now broken by specificity instead
// (podium.css's `.postgame.postgame`) — order here no longer matters for it.
import { Postgame } from './Podium';
import { isMe } from './ownerMe';
import { announcePhase } from './phaseBridge';
import { OwnerQuestion } from './OwnerQuestion';
import type { OwnerPromptApi } from './useHudSocket';

const TILT_THRESHOLD = 3; // ponytail: fixed; becomes configuration once the portal exists
const BLUE = '#1878e8';
const ORANGE = '#f2842c';

// widgetOn/slotStyle/resolvedCell live in widgetSlots.ts: Podium.tsx needs them too, and importing them from here would create a
// cycle (Hud.tsx imports Postgame from Podium.tsx). Re-exported so Hud.test.ts's
// existing `from './Hud'` import keeps working untouched.
export { resolvedCell, slotStyle, widgetOn } from './widgetSlots';

export interface HudProps {
  /** Injects the scene (`?vitrine=` OR the editor's frozen preview) — the
   *  same shape (VitrineOutput) for both cases, Hud() doesn't know where it
   *  came from. `undefined` (normal usage, `<Hud/>` with no props) preserves
   *  the usual `?vitrine=` query — outside
   *  /hud/editor, NO new prop is passed, and this branch doesn't even exist
   *  in the render (same behavior as before this prop existed). */
  preview?: VitrineOutput;
  /** Arrangement being edited (editor, in-memory draft — not saved yet).
   *  `undefined` (normal usage) fetches the persisted ACTIVE preset via
   *  useActiveArrangement — which, with no saved `layout.active` (every user
   *  today), is always OFFICIAL_DOC == the usual hardcoded layout
   *  (arrangement.test.ts proves byte-for-byte equality). */
  arrangementOverride?: ArrangementDoc;
}

export default function Hud({ preview, arrangementOverride }: HudProps = {}) {
  // vitrine mode: ?vitrine= turns on a
  // "live" HUD with FAKE, FLAGGED data, fed by vitrine/fixtures.ts directly into
  // the reducer — zero WebSocket, zero fetch (guardrail: fake data never
  // touches the real pipeline). A non-null `vitrine` swaps the data SOURCE for
  // the rest of the render, never the screen tree (Idle/Live/... stay the
  // same — never a second renderer). `preview` (editor) TAKES PRECEDENCE
  // over the query: it's the same mechanism, just with a different route/hook
  // choosing the scene (useEditorMatchData instead of parseVitrineQuery).
  // SOURCE precedence: tape → vitrine. `?fita=` targets the
  // replay; if absent/404/empty, `useFita` returns null and the vitrine takes
  // over with the EXAMPLE stamp. There is never a "no broadcast" box — it
  // would kill the page on 100% of first visits from a cold link. All three
  // sources deliver the SAME shape, and none of them swaps the screen tree.
  const fita = useFita();
  // `?fita=` requested but `fita === null` only happens after it fails: while
  // it's loading, `useFita` already returns a source (with a null stamp). So
  // this literally means "the tape didn't come through" — and then the
  // vitrine takes over, even if the URL doesn't ask for it.
  const [fitaPedida] = useState(() => parseFitaQuery(window.location.search) !== null);
  const vitrineFromQuery = useVitrine(fitaPedida && fita === null);
  const fonte: VitrineOutput | ReturnType<typeof useFita> = preview !== undefined ? preview : (fita ?? vitrineFromQuery);
  const fonteOn = fonte !== null;
  const nomeFonte = fita ? 'fita' : fonteOn ? 'vitrine' : 'socket';
  // useHudSocket/useHudSummary keep being ALWAYS called (rules of hooks); only
  // the internal effects (fetch/WS) are skipped while the vitrine is active.
  const real = useHudSocket(fonteOn);
  const state = fonte ? fonte.state : real.state;
  const mePrimaryId = fonte ? fonte.mePrimaryId : real.mePrimaryId;
  const meName = fonte ? fonte.meName : real.meName;
  const chooseMe: (id: string) => void = fonteOn ? () => {} : real.chooseMe;
  // Vitrine/tape/editor preview never ask (and never wait for /api/me: they have their own identity)
  const meResolved = fonteOn ? true : real.meResolved;
  const ownerPrompt = fonteOn ? null : real.ownerPrompt;
  const { phase } = state;
  useSkin(); // applies data-theme to the root (skin swap without a remount)
  const lang = useLang(); // applies lang/dir/data-script to the root (same pattern as useSkin)
  const { view } = useDashboardView();
  // ACTIVE preset: `arrangementOverride` (editor, in-memory draft) wins;
  // otherwise fetches the persisted one. See useActiveArrangement.ts for why
  // the default is identical to today's hardcoded layout.
  const arrangementFetched = useActiveArrangement(arrangementOverride !== undefined);
  const arrangement = arrangementOverride ?? arrangementFetched;
  useEffect(() => {
    document.documentElement.dataset.state = phase; // per-phase styling hook
    // which source is live — the CSS uses this to pull the .status-pill out
    // from under the stamp (same corner), and it's a cheap hook for anyone
    // debugging the public page
    document.documentElement.dataset.fonte = nomeFonte;
    // Contract with the site's page: the phase strip under the
    // header is fed by this postMessage — the site does NOT read the iframe's
    // DOM. Event name: `statfeed:phase`. Only the
    // phase travels, and only to a parent of the SAME origin (the frame is
    // `same-origin` on Pages, `/app/hud`): see phaseBridge.ts.
    announcePhase(phase);
  }, [phase, nomeFonte]);
  useEffect(() => {
    // "calm live": freezes the ENTRANCE choreography
    // (cut-in and every non-infinite name animation — hud.css and, in the
    // default skin, skins/broadcast/skin.css) while the flag is on in the
    // active arrangement — same idiom as data-state above, never remounts
    // the tree.
    document.documentElement.dataset.calmo = resolveCalmoAoVivo(arrangement) ? '1' : '';
  }, [arrangement]);

  // aggregates fetched up here and passed down: the odometer appears on EVERY
  // screen, and redoing the fetch on every phase change keeps the count right within the session
  const resumoReal = useHudSummary(phase, fonteOn);
  const resumo = fonte ? fonte.resumo : resumoReal;
  const touchesOverride = fonte ? fonte.touches : undefined;
  // Postgame times: only the VITRINE injects a ready-made `tempo`
  // (fixture). Tape and socket load the real `match-ended`, and then the time
  // arrives via `reduce()` into `state.matchTime` — same path, same screen.
  // With no `tempo` in the payload (old match), it stays null and the block
  // doesn't render.
  const tempoOverride = fonte && 'tempo' in fonte && fonte.tempo ? fonte.tempo : state.matchTime;
  // Simulated Tournament: historical REST (like resumo above), redone on
  // every phase change — the vitrine never fetches (fake data doesn't
  // touch the real pipeline). No tournament fixture in the vitrine today:
  // out of scope for now (no tournament demo scenario requested yet).
  const tournament = useTournament(phase, fonteOn);

  // display mode is a WINDOW preference, orthogonal to the phase (state.ts) —
  // branch BEFORE the phase switch, same useHudSocket()/state, zero new
  // channel.
  // `resumo.bests` is the boot-time records snapshot (same GET
  // /api/hud/summary as Idle, already fetched above) — the Dashboard only
  // COMPARES against the live state, doesn't fetch anything on its own nor
  // touch the database during the match.
  // LangContext.Provider down here: screens/components below read it via
  // useT().
  if (view !== DEFAULT_VIEW)
    return (
      <LangContext.Provider value={{ lang, setLang: () => {} }}>
        <Dashboard view={view} state={state} mePrimaryId={mePrimaryId} meName={meName} bests={resumo?.bests ?? []} />
      </LangContext.Provider>
    );

  let screen;
  if (phase === 'idle') screen = <Idle state={state} resumo={resumo} tournament={tournament} arrangement={arrangement} ownerPrompt={ownerPrompt} />;
  else if (phase === 'freeplay') screen = <Training state={state} resumo={resumo} />;
  else if (phase === 'postgame') screen = <Postgame state={state} resumo={resumo} touchesOverride={touchesOverride} tempo={tempoOverride} tournament={tournament} arrangement={arrangement} />;
  else if (phase === 'intro' || phase === 'stinger')
    screen = <Intro state={state} stinger={phase === 'stinger'} mePrimaryId={mePrimaryId} meName={meName} tournament={tournament} />;
  else if (phase === 'goal_replay' && state.lastGoal)
    // in-game replay = the HUD turns into the GOAL frame. The Live screen
    // would be jittering: the replay's UpdateState re-broadcasts the
    // RECORDING's car boost/state (seen in the raw) — freezing here hides
    // it, it isn't real data.
    screen = (
      <GoalReplay
        goal={state.lastGoal}
        history={state.matchGoals}
        feed={state.feed}
        teams={state.teams}
        players={state.players}
        goalRatingsBefore={state.goalRatingsBefore}
        goalRatingsAfter={state.goalRatingsAfter}
        mePrimaryId={mePrimaryId}
        meName={meName}
        resumo={resumo}
      />
    );
  else screen = <Live state={state} mePrimaryId={mePrimaryId} meName={meName} chooseMe={chooseMe} meResolved={meResolved} arrangement={arrangement} streak={resumo?.streak} />;

  const jogadas = resumo?.windows.find((w) => w.id === 'all')?.matches;
  // outside the between-matches screens there's a match in progress: it
  // hasn't entered the count yet (only counts on ending), so ITS number is
  // the next one. Freeplay is NOT a match — the odometer holds the career
  // total.
  const emPartida = phase !== 'idle' && phase !== 'postgame' && phase !== 'freeplay';

  return (
    <LangContext.Provider value={{ lang, setLang: () => {} }}>
      {/* background ornament slot — empty in reference, the skin fills it via background */}
      <div className="hud-ornament" data-slot="bg" aria-hidden="true" />
      {jogadas !== undefined && <MatchOdometer numero={jogadas + (emPartida ? 1 : 0)} since={state.session.since} />}
      {fonteOn && fonte.isExample && <VitrinePill />}
      {/* broadcast stamp: only exists when the source is a tape (Phase 0 = replay) */}
      {fita && <Selo selo={fita.selo} />}
      {/* Simulated Tournament advance scene: CORE, always mounted,
          never gated by preset/skin/vitrine — the vitrine itself never feeds
          state.tournamentAdvance (the showcase doesn't fabricate WS messages), so it just stays silent. */}
      <TournamentAdvanceScene msg={state.tournamentAdvance} />
      {screen}
    </LangContext.Provider>
  );
}

/** Odometer-style match counter, one digit per slot. `since`
 *  adds the session clock as a SEGMENT of the same pill —
 *  `null` (before the 1st match) removes it entirely, same rule as `SessionBoard`. */
function MatchOdometer({ numero, casas = 6, since }: { numero: number; casas?: number; since: string | null }) {
  const { t } = useT();
  const { digitos, significativo } = odometer(numero, casas);
  return (
    <div className="odometer" aria-label={t('ariaPartidaNumero').replace('{n}', String(numero))}>
      <span className="odo-label">{t('partidaNumeroLabel')}</span>
      <span className="odo-digits">
        {digitos.map((d, i) => (
          <b key={i} className={significativo === -1 || i < significativo ? 'zero' : ''}>
            {d}
          </b>
        ))}
      </span>
      {since !== null && (
        <>
          <i className="odo-sep" aria-hidden="true" />
          <SessionTimer since={since} />
        </>
      )}
    </div>
  );
}

/**
 * Session clock segment: live `h:mm:ss`, fixed digit slots
 * (fmtSessionClock in format.ts handles the constant width + dimmed hour
 * zero). `useNow(1000)` is LOCAL to this component on purpose — it's the only
 * point in the HUD that re-renders at 1Hz; `MatchOdometer`/`Live`/`Hud()`
 * never receive `now` (the per-second render is
 * confined, never propagated to the whole HUD).
 */
function SessionTimer({ since }: { since: string }) {
  const { t } = useT();
  const now = useNow(1000);
  const { text, hourZero } = fmtSessionClock(now - Date.parse(since));
  const [h, mm, ss] = text.split(':');
  return (
    <span className="odo-time">
      <span className="odo-label">{t('sessaoTitulo')}</span>
      {/* .odo-digits: same class as the match number — inherits its RTL fix
          (direction: ltr; unicode-bidi: isolate) for free, no duplicated rule. */}
      <span className="odo-digits">
        <b className={hourZero ? 'zero' : ''}>{h}</b>
        {/* the separator glued to the hour dims WITH it (otherwise the hour is
            dimmed and the ":" right after it stays bright) — the one
            between mm/ss never dims, minutes/seconds are always significant. */}
        <b className={hourZero ? 'zero' : ''}>:</b>
        <b>{mm}</b>
        <b>:</b>
        <b>{ss}</b>
      </span>
    </span>
  );
}

/**
 * Vitrine-mode stamp (never present fake data as real).
 * Calibrated for "visible but doesn't get in the way of judging the skin" —
 * same visual language as the status-pill/odometer, color
 * aside (--accent-recurring: not real chrome, it's an "this is staged" flag),
 * bottom-center so it never competes with the scoreboard/odometer/status-pill
 * (top) or with the screen's core (where each scene's data lives).
 */
function VitrinePill() {
  const { t } = useT();
  return (
    <div className="vitrine-pill" role="status">
      <i className="vitrine-dot" aria-hidden="true" />
      {t('vitrineExemploLabel')}
    </div>
  );
}

function Live({
  state,
  mePrimaryId,
  meName,
  chooseMe,
  meResolved = true,
  arrangement,
  streak,
}: {
  state: HudState;
  mePrimaryId: string | null;
  meName: string | null;
  chooseMe: (id: string) => void;
  /** false until the first `GET /api/me` settles: the zero-state banner must not flash before it */
  meResolved?: boolean;
  arrangement: ArrangementDoc;
  /** Streak record: `resumo.streak`, REST,
   *  fetched once per phase change in Hud(). Only `.best` travels down from
   *  here — the "live" `.current` is always derived from
   *  `state.session.streak` (WebSocket) inside SessionPanel, never from this
   *  prop (menu ceiling: using REST for the "current" leaves the bar one
   *  tick behind the scoreboard next to it). */
  streak?: WinStreak;
}) {
  const { t } = useT();
  const myTeam = state.players.find((p) => isMe(p, { primaryId: mePrimaryId, name: meName }))?.team;
  const lossStreak = state.session.streak < 0 ? -state.session.streak : 0;
  const recurring = new Set(state.reencontros.map((r) => r.primaryId));
  // VIEW toggle: CENTER+CLEAR together, tape + MomentBoard
  // tables — window preference (localStorage), never a data cut.
  const { visible: showCenterClear, toggle: toggleCenterClear } = useCenterClearView();
  // --fx-level:0 needs wiring on the live screen too (otherwise only the goal
  // card reads it) — .banner.tilt/.clock em's loops would never stop for it. One read at the root, same technique as
  // GoalReplay.tsx/MomentBoard.tsx (anim.ts#useFxLevelOff); hud.css's
  // `.fx-off .banner.tilt`/`.fx-off .clock em` do the rest.
  const fxOff = useFxLevelOff();

  return (
    <div className={`hud cut-in ${fxOff ? 'fx-off' : ''}`}>
      {meResolved && mePrimaryId === null && state.players.length > 0 && (
        <div className="banner choose-me">
          {t('qualJogadorVoce')}
          {state.players.map((p) => (
            <button key={p.primaryId} onClick={() => p.primaryId && chooseMe(p.primaryId)}>
              {p.name}
            </button>
          ))}
        </div>
      )}
      {lossStreak >= TILT_THRESHOLD && (
        <div className="banner tilt">
          <Icon name="fire" /> {t('tiltAviso').replace('{n}', String(lossStreak))}
        </div>
      )}
      {state.phase === 'paused' && <div className="pause-overlay">{t('pausaLabel')}</div>}

      <Scorebar state={state} />
      <PressurePossession state={state} />
      {/* KICKOFF_ENABLED is retired — becomes a user preference (registry.ts
          hud.live.kickoff), OFF by default (absent from the 'live' phase's
          OFFICIAL_ARRANGEMENT → resolveArrangement returns {} without it, the
          same result as before the constant existed). Turning it on is now
          a choice made in the editor. */}
      {widgetOn(arrangement, 'live', 'hud.live.kickoff') && <Kickoff state={state} />}

      <div className="live-mid">
        <div className="live-left">
          <PlayerCards players={state.players} teams={state.teams} mePrimaryId={mePrimaryId} meName={meName} recurring={recurring} />
        </div>
        <div className="live-right">
          <TopScorers players={state.players} timeline={state.timeline} teams={state.teams} />
          <MomentBoard
            feed={state.feed}
            players={state.players}
            phase={state.phase}
            possession={state.possession}
            ballSpeed={state.ballSpeed}
            teams={state.teams}
            myTeam={myTeam}
            matchGoals={state.matchGoals}
            showCenterClear={showCenterClear}
          />
        </div>
      </div>

      <div className="live-bottom">
        {/* in OT the playhead disappears: the clock counts up and the OT segment is already now */}
        <Timeline
          timeline={state.timeline}
          teams={state.teams}
          clockMax={state.clockMax}
          clock={state.overtime ? null : state.clock}
          viewCenterClear={showCenterClear}
          onToggleView={toggleCenterClear}
        />
        <SessionPanel session={state.session} streak={streak} />
      </div>
    </div>
  );
}

function Scorebar({ state }: { state: HudState }) {
  const { t } = useT();
  const c0 = teamColor(state.teams, 0, BLUE);
  const c1 = teamColor(state.teams, 1, ORANGE);
  return (
    <div className="scorebar">
      <div className="team-block" style={{ ['--team' as string]: c0 }}>
        <span className="tname">{teamName(state.teams, 0, t('timeAzul'))}</span>
        <span className="tscore" key={`b${state.score[0]}`}>
          {state.score[0]}
        </span>
      </div>
      <div className="center-block">
        <span className={`clock ${state.overtime ? 'ot' : ''}`}>
          {state.overtime && <em>{t('otLabel')}</em>}
          {fmtClock(state.clock)}
        </span>
        {/* zero state (myRating: null, the engine hasn't scored anything yet)
            must not make the WHOLE rating vanish — the mock always shows the
            star, with "—" in place of the number. The star/label is a fixed part of the
            scoreboard's read, not conditional on having a number yet. */}
        <span className="rating">★ {state.myRating !== null ? state.myRating.toFixed(1) : '—'}</span>
      </div>
      <div className="team-block right" style={{ ['--team' as string]: c1 }}>
        <span className="tscore" key={`o${state.score[1]}`}>
          {state.score[1]}
        </span>
        <span className="tname">{teamName(state.teams, 1, t('timeLaranja'))}</span>
      </div>
    </div>
  );
}

function PressurePossession({ state }: { state: HudState }) {
  const v = state.pressure ?? 0;
  const pct = Math.min(50, Math.abs(v) * 50);
  const c0 = teamColor(state.teams, 0, BLUE);
  const c1 = teamColor(state.teams, 1, ORANGE);
  const [p0, p1] = state.possession;
  return (
    <div className="pp">
      <span className="poss-end" style={{ color: c0 }}>
        {Math.round(p0 * 100)}%
      </span>
      <div className="pressure-track">
        <i className="pressure-fill" style={{ width: `${v > 0 ? pct : 0}%`, left: `${50 - (v > 0 ? pct : 0)}%`, background: c0 }} />
        <i className="pressure-fill" style={{ width: `${v < 0 ? pct : 0}%`, left: '50%', background: c1 }} />
        <i className="pressure-center" />
        <i className="pressure-ball" style={{ left: `calc(${50 + v * 48}% - 8px)` }}>
          <Icon name="ball" />
        </i>
      </div>
      <span className="poss-end" style={{ color: c1 }}>
        {Math.round(p1 * 100)}%
      </span>
    </div>
  );
}

/**
 * Kickoff widget: recaps the shot that just happened
 * in the first ~4s of loose ball — the only guaranteed glance-window on the
 * second monitor (see kickoff.ts for why the window is "right after", not
 * "during" the countdown: CountdownBegin doesn't reach the frontend today).
 * Mounts from scratch every time the Live screen is born — Hud() only
 * switches to <Live> when the phase CHANGES to 'live' (never reuses an
 * instance coming from <GoalReplay>/<Intro>), so the mount itself IS the real
 * signal for "a kickoff just happened" (same self-dismiss idiom as
 * MomentBoard: setTimeout, no clock polling).
 */
function Kickoff({ state }: { state: HudState }) {
  const { t } = useT();
  const [msSinceLive, setMsSinceLive] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setMsSinceLive(KICKOFF_WINDOW_MS), KICKOFF_WINDOW_MS);
    return () => clearTimeout(id);
  }, []);

  if (!kickoffEligible(state.phase, msSinceLive)) return null;

  const { session, myRating, score, teams, matchGoals } = state;
  const golNumero = kickoffGoalNumber(matchGoals);
  const c0 = teamColor(teams, 0, BLUE);
  const c1 = teamColor(teams, 1, ORANGE);

  return (
    <div className="kickoff cut-in">
      <span className="label">{t('kickoffLabel')}</span>
      <span className="kickoff-score">
        <b style={{ color: c0 }}>{score[0]}</b>
        <i>–</i>
        <b style={{ color: c1 }}>{score[1]}</b>
      </span>
      {sessionEligible(session) && (
        <span className="kickoff-vd">
          <i>{t('vdCurto')}</i>
          {session.wins}
          {t('letraVitoria')}–{session.losses}
          {t('letraDerrota')}
        </span>
      )}
      {myRating !== null && <span className="kickoff-rating">★ {myRating.toFixed(1)}</span>}
      {golNumero !== null && <span className="kickoff-goaln">{t('kickoffGolContagem').replace('{n}', String(golNumero))}</span>}
    </div>
  );
}

/**
 * A3 Chase: the
 * previously-empty vertical strip becomes the full-width `StreakGoal` (the bar
 * that already exists in idle and postgame), and the session average chip
 * fills the 295px empty on the W/L row. BALANCE/MVP move down to the footer,
 * next to the form strip.
 *
 * Menu ceiling (mandatory, not opinion): the bar's "current" is ALWAYS
 * `session.streak` (WebSocket, every tick) — never `streak.current` (REST,
 * only updates on phase change) — or the bar ends up one tick behind the
 * scoreboard next to it. Only `.best` comes from REST.
 *
 * Empty state (`streak.best === 0`, nobody has won yet this career): there's
 * no goal to chase — the average rises to the center at hero size and the
 * strip never goes back to being empty.
 */
function SessionPanel({ session, streak }: { session: SessionSummary; streak?: WinStreak }) {
  const { lang, t } = useT();
  const atual = session.streak > 0 ? session.streak : 0;
  const perseguindo: WinStreak | null =
    streak && streak.best > 0 ? { current: atual, best: streak.best, isRecord: atual > 0 && atual >= streak.best } : null;
  // Estado zero: "primeira partida" replaces "0V·0D" when
  // the session has no DECISIVE match yet — the count/streak/average below
  // are all zero anyway, showing them reads as broken, not empty.
  // `session.since === null` would be the WRONG gate here: recorder.ts sets `since` from the very
  // match currently being recorded (beginMatch INSERTs the row, THEN calls
  // computeSessionSummary() — see recorder.ts's own beginMatch/
  // computeSessionSummary) — `since` is populated from the FIRST tick of the
  // FIRST match of a session, never null in real play. The vitrine's old
  // `EMPTY_SESSION` fixture (since: null) masked this — a real server never
  // sends that shape. `wins + losses === 0` is the real contract: the same
  // quantity the non-zero branch below already keys "0 partidas" off of.
  const primeiraPartida = session.wins === 0 && session.losses === 0;
  const mediaChip = (hero: boolean) => (
    <div className={`pcard-rating tier-${ratingTier(session.avgRating)}${hero ? ' session-hero' : ''}`}>
      <span className="pcard-rating-label">{t('statfeedScoreMed')}</span>
      <span className="pcard-rating-val">{fmtNota(session.avgRating)}</span>
    </div>
  );
  if (primeiraPartida) {
    return (
      <div className="panel session-panel">
        <div className="label">{t('sessaoAtualLabel')}</div>
        <div className="session-grid">
          <div className="session-vd placar-first-match">{t('placarPrimeiraPartida')}</div>
        </div>
        <div className="session-foot">
          <span className="trend">{t('saldoLabel')} +0</span>
        </div>
      </div>
    );
  }
  return (
    <div className="panel session-panel">
      <div className="label">{t('sessaoAtualLabel')}</div>
      <div className="session-grid">
        <div className="session-vd">
          <span className="w">
            {session.wins}
            <i>{t('letraVitoria')}</i>
          </span>
          <span className="sep">·</span>
          <span className="l">
            {session.losses}
            <i>{t('letraDerrota')}</i>
          </span>
        </div>
        {/* chasing a goal: the average chip fills the 295px empty next to the
            W/L. No goal (empty state): the average already goes to the center
            as hero — here the match count disappears, so the same rating
            isn't repeated twice. */}
        {perseguindo && session.avgRating > 0 ? (
          mediaChip(false)
        ) : (
          <div className="session-extra">
            <span>{tCount(lang, 'partidasContagem', session.wins + session.losses)}</span>
          </div>
        )}
      </div>
      <div className="session-chase">
        {perseguindo ? <StreakGoal streak={perseguindo} /> : session.avgRating > 0 ? mediaChip(true) : null}
      </div>
      <div className="session-foot">
        {session.form.length > 0 && (
          <span className="form">
            {/* form guide: oldest → most recent, left → right (the data
                arrives most-recent-first) — SAME convention as the
                podium/intro/overlay, so it needs the reverse too */}
            {[...session.form].reverse().map((r, i, arr) => (
              <b key={i} className={`${r === 'V' ? 'v' : 'd'}${i === arr.length - 1 ? ' now' : ''}`}>
                {r === 'V' ? t('letraVitoria') : t('letraDerrota')}
              </b>
            ))}
          </span>
        )}
        <span className="trend">
          {t('saldoLabel')} {session.goalDiff >= 0 ? `+${session.goalDiff}` : session.goalDiff}
          {session.mvps > 0 && (
            <>
              {' · '}
              <Icon name="mvp" /> {session.mvps} {t('mvpLabel')}
            </>
          )}
        </span>
      </div>
    </div>
  );
}

/**
 * "Studio" idle screen: hero on the left (wordmark + session), form tower on
 * the right, today's records as a lower-third in the footer. It's the
 * product's business card — the first screen a new user sees.
 */
function Idle({
  state,
  resumo,
  tournament,
  arrangement,
  ownerPrompt = null,
}: {
  state: HudState;
  resumo: HudSummary | null;
  tournament: TournamentView | null;
  arrangement: ArrangementDoc;
  /** "Is this profile also you?" — only this waiting screen asks (null = nothing to ask) */
  ownerPrompt?: OwnerPromptApi | null;
}) {
  const { t } = useT();
  // Presence/position/scale/opacity come from the ACTIVE arrangement
  // (resolveArrangement) — with no saved preset (every user today), it
  // resolves to OFFICIAL_ARRANGEMENT, byte for byte identical to the
  // hardcoded values below (acceptance criterion: today's DOM doesn't change).
  const heroOn = widgetOn(arrangement, 'idle', 'hud.idle.brand') || widgetOn(arrangement, 'idle', 'hud.idle.session-board');
  return (
    <div className="idle cut-in">
      <div className="status-pill">
        <i className="status-dot" aria-hidden="true" />
        {t('statusConectado')}
      </div>
      <PortalLink />
      {/* band b2 (middle/reading), its own 2-column grid — full map in hud.css */}
      <div className="idle-band" data-band="meio">
        {heroOn && (
          <div className="idle-hero" data-cell={resolvedCell(arrangement, 'idle', 'hud.idle.brand', 'b2c1')} style={slotStyle(arrangement, 'idle', 'hud.idle.brand', 'b2c1')}>
            {/* hero ornament slot — empty in reference; a themed skin puts an emblem/pattern here */}
            <div className="hud-ornament" data-slot="idle-emblem" aria-hidden="true" />
            {widgetOn(arrangement, 'idle', 'hud.idle.brand') && (
              <div className="idle-brand">
                <h1 className="logo">
                  STAT<span>FEED</span>
                </h1>
                <p className="logo-sub">{t('logoTagline')}</p>
              </div>
            )}
            {widgetOn(arrangement, 'idle', 'hud.idle.session-board') && (
              <SessionBoard session={state.session} streak={resumo?.streak} />
            )}
          </div>
        )}
        {widgetOn(arrangement, 'idle', 'hud.idle.form-tower') && (
          <FormTower
            janelas={resumo?.windows}
            style={slotStyle(arrangement, 'idle', 'hud.idle.form-tower', 'b2c2')}
            dataCell={resolvedCell(arrangement, 'idle', 'hud.idle.form-tower', 'b2c2')}
          />
        )}
      </div>
      {/* band b3 (footer/lower-third), its own single-column grid. While the owner question is pending it IS the
          footer strip, in the place of the goals ticker (as a third row it used to cover the session panel);
          the ticker comes back when the question leaves. */}
      <div className="idle-band" data-band="rodape">
        {ownerPrompt ? (
          <OwnerQuestion api={ownerPrompt} />
        ) : (
          widgetOn(arrangement, 'idle', 'hud.idle.bests-ticker') && (
            <BestsTicker resumo={resumo} tournament={tournament} style={slotStyle(arrangement, 'idle', 'hud.idle.bests-ticker', 'b3c1')} />
          )
        )}
      </div>
    </div>
  );
}

/**
 * Shortcut to the stats portal: idle screen only —
 * it's the one left open in standby the most between matches. Same origin
 * (`:8123`), opens in a new tab so it never pulls the HUD out of full screen
 * on the 2nd monitor. `hud.chrome.*` (registry.ts): chrome, not a content
 * widget — that's why it lives outside the addressable cell grid, alongside
 * `.status-pill`/`.odometer` (note the missing `data-cell`).
 */
function PortalLink() {
  const { t } = useT();
  return (
    <a className="portal-link" href="/#/dashboard" target="_blank" rel="noopener">
      {t('portalLinkLabel')} <span aria-hidden="true">↗</span>
    </a>
  );
}

/**
 * Freeplay (`freeplay` phase): the game opens a guid-less "match" with the
 * user alone — typically while the queue is searching for opponents. None of
 * this counts: the recorder doesn't record stat_events and the odometer
 * holds. The screen only shows freeplay's ephemera (goals/touches still
 * arrive live as normal) + the record to chase.
 */
function Training({ state, resumo }: { state: HudState; resumo: HudSummary | null }) {
  const { lang, t } = useT();
  const me = state.players[0];
  const gols = state.matchGoals;
  const ultimo = gols.length ? gols[gols.length - 1].speedKmh : null;
  const melhor = gols.reduce((m, g) => Math.max(m, g.speedKmh ?? 0), 0);
  const alvo = resumo?.bests.find((b) => b.id === 'goalSpeed');
  const arena = parseArena(state.arena, lang);
  return (
    <div className="training cut-in">
      <div className="status-pill">
        <i className="status-dot" aria-hidden="true" />
        {t('treinoStatusPill')}
      </div>
      <div className="tr-kicker">{t('treinoLivreKicker')}</div>
      <div className="tr-arena">
        {arena.name}
        {arena.environment && <em> · {arena.environment}</em>}
      </div>
      <div className="tr-stats">
        <div className="tr-stat">
          <b>{ultimo !== null ? Math.round(ultimo) : '—'}</b>
          <i>{t('ultimoGolKmh')}</i>
        </div>
        <div className="tr-stat">
          <b>{melhor > 0 ? Math.round(melhor) : '—'}</b>
          <i>{t('melhorTreinoKmh')}</i>
        </div>
        <div className="tr-stat">
          <b>{gols.length}</b>
          <i>{plural(lang, gols.length, { one: t('golNoTreino_one'), other: t('golNoTreino_other') })}</i>
        </div>
        <div className="tr-stat">
          <b>{me?.touches ?? 0}</b>
          <i>{t('toques')}</i>
        </div>
      </div>
      {alvo && (
        <div className="tr-target">
          <Icon name={recordIcon(alvo.id)} /> {t('golMaisForteCarreira')} <b>{recordDisplay(t, lang, alvo.id, alvo.value, alvo.display)}</b>
        </div>
      )}
    </div>
  );
}

/**
 * Idle screen's footer lower-third, in two modes:
 *  - a record was broken TODAY → celebrate it (the full archive, with dates,
 *    lives in the portal under Records);
 *  - no record today → "next goals": whoever's in queue is building intent
 *    for the next match, and a recap with no news left the footer always
 *    empty.
 * The streak goal stays OUT of here — the hero bar (StreakGoal) already is it.
 *
 * Declared priority: a real TODAY record > active
 * simulated tournament > next goals. The tournament never competes with a
 * real record — it only shows up when the day hasn't given anything to
 * celebrate yet.
 */
function BestsTicker({ resumo, tournament, style }: { resumo: HudSummary | null; tournament: TournamentView | null; style?: CSSProperties }) {
  const { lang, t } = useT();
  if (!resumo) return null;
  const inicioDoDia = new Date();
  inicioDoDia.setHours(0, 0, 0, 0);
  const hoje = resumo.bests.filter((b) => b.at !== null && Date.parse(b.at) >= inicioDoDia.getTime());

  if (hoje.length > 0) {
    return (
      <div className="bests-ticker" data-cell="b3c1" style={style}>
        <span className="ticker-tag">
          <Icon name="fire" />{' '}
          {plural(lang, hoje.length, { one: t('recordeBatidoHoje_one'), other: t('recordeBatidoHoje_other') })}
        </span>
        {hoje.map((b) => (
          <span className="ticker-item" key={b.id}>
            <Icon name={recordIcon(b.id)} className="ticker-icon" />
            <span className="ticker-label">{recordLabel(t, b.id, b.label)}</span>
            <b>{recordDisplay(t, lang, b.id, b.value, b.display)}</b>
          </span>
        ))}
      </div>
    );
  }

  if (tournament && tournament.status === 'em_andamento') {
    return (
      <div className="bests-ticker" data-cell="b3c1" style={style}>
        <TournamentLowerThirdBody view={tournament} />
      </div>
    );
  }

  const total = resumo.windows.find((w) => w.id === 'all')?.matches ?? 0;
  const metas = nextGoals(resumo.bests, total, lang);
  if (metas.length === 0) return null;
  return (
    <div className="bests-ticker" data-cell="b3c1" style={style}>
      <span className="ticker-tag">
        <Icon name="shot" /> {t('proximasMetas')}
      </span>
      {metas.map((g) => (
        <span className="ticker-item" key={g.label}>
          <Icon name={g.icon} className="ticker-icon" />
          <span className="ticker-label">{g.label}</span>
          <b>{g.value}</b>
        </span>
      ))}
    </div>
  );
}

export type { HudSummary, HudWindow, WinStreak } from './hudSummary';

/**
 * Aggregates for the between-matches screens. Comes from REST, not the
 * WebSocket, on purpose: it's history, not live state. Each screen calls it
 * once on mount — since Idle and Postgame only exist for as long as that
 * phase lasts, leaving and coming back already redoes the fetch (the match
 * that just ended enters the count).
 *
 * `disabled` (vitrine mode): skips the fetch entirely — Hud() swaps
 * `resumo` for vitrine/fixtures.ts's frozen data outside of this hook.
 */
function useHudSummary(phase: HudState['phase'], disabled = false): HudSummary | null {
  const [resumo, setResumo] = useState<HudSummary | null>(null);
  useEffect(() => {
    if (disabled) return;
    let vivo = true;
    fetch('/api/hud/summary')
      .then((r) => r.json())
      .then((d: HudSummary) => vivo && setResumo(d))
      .catch(() => {}); // no aggregates is better than a broken HUD
    return () => {
      vivo = false;
    };
  }, [phase, disabled]); // redone on every phase change: the match that just ended already enters the count
  return resumo;
}


// HudWindow.label is born ready in Portuguese (server/src/stats.ts#hudSummary);
// the id is stable ('today'/'week'/'month'/'all'), the only consumer is the form
// tower below, so the map stays local (RECORD_LABEL_KEY in recordColors.ts is
// the same design, but for PersonalBest, with 3 consumers — that's why it
// lives in a separate file).
export const WINDOW_LABEL_KEY: Record<string, string> = {
  today: 'janelaHoje',
  week: 'janelaSemana',
  month: 'janelaMes',
  all: 'janelaSempre',
};

export function windowLabel(t: (chave: string) => string, w: Pick<HudWindow, 'id' | 'label'>): string {
  const key = WINDOW_LABEL_KEY[w.id];
  if (!key) return w.label;
  const traduzido = t(key);
  return traduzido === key ? w.label : traduzido;
}

/**
 * Form tower (right side of the idle screen): a single panel in the
 * broadcast timing-tower style, one row per window (today / 7 days / 30 days
 * / all-time). Columns in fixed grid fractions — they align across rows
 * without depending on content. A window with no matches stays entirely
 * muted (first run still composites).
 */
function FormTower({ janelas, style, dataCell }: { janelas: HudWindow[] | undefined; style?: CSSProperties; dataCell: string }) {
  const { lang, t } = useT();
  if (!janelas) return null;
  // the HUD is dynamic and short-term: ALL-TIME always stays out of the tower
  // (the cumulative total lives in the portal; here it would just repeat 30
  // DAYS with near-identical numbers).
  const visiveis = janelas.filter((j) => j.id !== 'all');
  return (
    <aside className="form-tower panel" data-cell={dataCell} style={style}>
      <div className="tower-title">{t('formaLabel')}</div>
      <div className="tower-head" aria-hidden="true">
        <span />
        <span>{t('vdCurto')}</span>
        <span>{t('winPercentLabel')}</span>
        <span className="th-ic"><Icon name="goal" /></span>
        <span className="th-ic"><Icon name="assist" /></span>
        <span className="th-ic"><Icon name="save" /></span>
        <span className="th-ic"><Icon name="mvp" /></span>
      </div>
      {visiveis.map((j) => {
        const decididas = j.wins + j.losses;
        const wr = decididas > 0 ? j.wins / decididas : null;
        return (
          <div className={`tower-row ${j.matches === 0 ? 'empty' : ''}`} data-window={j.id} key={j.id}>
            <span className="tw-window">
              <b>{windowLabel(t, j)}</b>
              <i>{tCount(lang, 'partidasContagem', j.matches)}</i>
            </span>
            <span className="tw-vd">
              <b className="w">{j.wins}</b>
              <em>–</em>
              <b className="l">{j.losses}</b>
            </span>
            <span className="tw-wr">{wr !== null ? `${Math.round(wr * 100)}%` : '—'}</span>
            <span className="tw-stat">{j.goals}</span>
            <span className="tw-stat">{j.assists}</span>
            <span className="tw-stat">{j.saves}</span>
            <span className="tw-stat">{j.mvps}</span>
            {j.matches > 0 && (
              <div className="tw-chart">
                <ScoreChart points={j.series ?? []} media={j.avgRating} />
                <span className={`pcard-rating tw-rs tier-${ratingTier(j.avgRating)}`}>
                  <span className="pcard-rating-label">{t('statfeedScoreLabel')}</span>
                  <b className="pcard-rating-val">{j.avgRating.toFixed(1)}</b>
                </span>
              </div>
            )}
          </div>
        );
      })}
    </aside>
  );
}

/**
 * Tower's Statfeed Score chart: X = match (today) or day (7/30 days), Y =
 * rating. Reading guides: a vertical gridline per position, horizontal lines
 * at the EXTREMES with the score annotated at the highest and lowest point,
 * and the period's dashed AVERAGE — the chart line is the variation against
 * it. Y scale is local to the period (minimum span of 0.4, including the
 * average). A day with no match (null) breaks the solid stroke; the faint
 * dashed trail stitches over it (a bridge, not data). Labels in overlaid
 * HTML: text inside the stretched SVG (preserveAspectRatio none) would
 * distort.
 */
function ScoreChart({ points, media }: { points: (number | null)[]; media: number }) {
  const nums = points.filter((v): v is number => v !== null);
  if (nums.length === 0) return <div className="tw-spark" />;
  const vMin = Math.min(...nums);
  const vMax = Math.max(...nums);
  const span = Math.max(Math.max(...nums, media) - Math.min(...nums, media), 0.4);
  const centro = (Math.max(...nums, media) + Math.min(...nums, media)) / 2;
  const W = 100;
  const H = 100;
  const PADY = 16; // breathing room for the extreme labels
  const x = (i: number) => (points.length === 1 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v: number) => H - PADY - ((v - (centro - span / 2)) / span) * (H - 2 * PADY);
  const reais = points
    .map((v, i) => (v === null ? null : { i, px: x(i), py: y(v) }))
    .filter((p): p is { i: number; px: number; py: number } => p !== null);
  // solid only between CONSECUTIVE days; the dashed trail covers the gaps
  const segs: { px: number; py: number }[][] = [];
  let atual: { px: number; py: number }[] = [];
  reais.forEach((p, k) => {
    if (k > 0 && reais[k - 1].i !== p.i - 1) {
      if (atual.length > 1) segs.push(atual);
      atual = [];
    }
    atual.push(p);
  });
  if (atual.length > 1) segs.push(atual);
  const temBuraco = points.some((v) => v === null);
  const coords = (s: { px: number; py: number }[]) => s.map((p) => `${p.px.toFixed(1)},${p.py.toFixed(1)}`).join(' ');
  // dots as ~zero-length paths + non-scaling-stroke: with the SVG stretched
  // (preserveAspectRatio none), a <circle> would turn into a squashed ellipse
  const dot = (px: number, py: number, cls: string, key: string) => (
    <path key={key} className={cls} vectorEffect="non-scaling-stroke" d={`M ${px.toFixed(1)} ${py.toFixed(1)} h 0.01`} />
  );
  const fim = reais[reais.length - 1];
  const iMax = points.findIndex((v) => v === vMax);
  const iMin = points.findIndex((v) => v === vMin);
  return (
    <div className="tw-spark">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {/* vertical guides: one day/match per position */}
        {points.map((_, i) => (
          <line key={`v${i}`} className="gv" vectorEffect="non-scaling-stroke" x1={x(i)} y1={0} x2={x(i)} y2={H} />
        ))}
        {/* annotated extremes + the period's dashed average */}
        <line className="gh" vectorEffect="non-scaling-stroke" x1={0} y1={y(vMax)} x2={W} y2={y(vMax)} />
        {vMin !== vMax && <line className="gh" vectorEffect="non-scaling-stroke" x1={0} y1={y(vMin)} x2={W} y2={y(vMin)} />}
        <line className="gm" vectorEffect="non-scaling-stroke" x1={0} y1={y(media)} x2={W} y2={y(media)} />
        {temBuraco && reais.length > 1 && <polyline className="trail" vectorEffect="non-scaling-stroke" points={coords(reais)} />}
        {segs.map((s, i) => (
          <polyline key={i} vectorEffect="non-scaling-stroke" points={coords(s)} />
        ))}
        {reais.map((p) => dot(p.px, p.py, 'pt', `p${p.i}`))}
        {dot(fim.px, fim.py, 'now', 'now')}
      </svg>
      <i className="chart-lbl hi" style={{ left: `${x(iMax)}%`, top: `${y(vMax)}%` }}>
        {vMax.toFixed(1)}
      </i>
      {vMin !== vMax && (
        <i className="chart-lbl lo" style={{ left: `${x(iMin)}%`, top: `${y(vMin)}%` }}>
          {vMin.toFixed(1)}
        </i>
      )}
    </div>
  );
}

export { SessionBoard } from './SessionBoard';

/**
 * Match found (and returning from a replay, `stinger`). The headline is the
 * MATCHUP — the team panels dominate the screen in the scorebar's language
 * (skew + team-color gradient); the arena is context (compact line) and the
 * session is the footer. In the stinger there's no matchup to announce: big
 * arena + score, like a return vignette.
 * Reencounters match the roster by NAME: in the intro the lobby may still
 * lack a PrimaryId (that's exactly why the server matches by name in this
 * phase).
 */
function Intro({
  state,
  stinger,
  mePrimaryId,
  meName,
  tournament,
}: {
  state: HudState;
  stinger: boolean;
  mePrimaryId: string | null;
  meName: string | null;
  tournament: TournamentView | null;
}) {
  const { lang, t } = useT();
  const arena = parseArena(state.arena, lang);
  const blue = state.players.filter((p) => p.team === 0);
  const orange = state.players.filter((p) => p.team === 1);
  const recorrentes = new Set(state.reencontros.map((r) => r.name));
  return (
    <div className="intro cut-in">
      {!stinger && <div className="intro-kicker">{t('partidaEncontrada')}</div>}
      {/* Round banner: locked window, intro only —
          NEVER on the stinger (resuming a replay isn't a new "arrival"). */}
      {!stinger && <TournamentRoundBanner view={tournament} />}
      <div className={stinger ? 'intro-arena' : 'intro-arena compact'}>
        <Icon name="arena" className="arena-badge" />
        <h2>{arena.name}</h2>
        {arena.environment && <span className="arena-env">{arena.environment}</span>}
        {stinger && (
          <div className="stinger-score">
            {state.score[0]} <em>×</em> {state.score[1]} · {fmtClock(state.clock)}
          </div>
        )}
      </div>
      {!stinger && (
        <>
          <div className="intro-matchup">
            <TeamPanel players={blue} teams={state.teams} num={0} mePrimaryId={mePrimaryId} meName={meName} recorrentes={recorrentes} />
            <span className="vs">{t('vsLabel')}</span>
            <TeamPanel players={orange} teams={state.teams} num={1} mePrimaryId={mePrimaryId} meName={meName} recorrentes={recorrentes} />
          </div>
          {state.reencontros.length > 0 && <IntroReencontros reencontros={state.reencontros} />}
          <SessionSummaryLine session={state.session} />
        </>
      )}
    </div>
  );
}

/**
 * "Already crossed paths" storyline (the information is
 * interesting, but hard to read as a single sentence). The intro lasts seconds,
 * so each person is ONE row with four fixed slices, in the order the eye
 * needs them — WHO (name) · RELATIONSHIP (ally/opponent × times) · BALANCE
 * (your W/L with them) · LAST (when, score, date). With 2-3 names in the
 * lobby the slices fall into aligned columns: the eye scans down a column
 * instead of re-reading three sentences.
 *
 * What changed from the old card, and why:
 * - the relationship became a colored chip (ally in --accent-me, opponent
 *   neutral): the role was the headline and it was gray text in the middle
 *   of the sentence;
 * - the balance moved out of the same sentence and became its own column,
 *   W/L in the house color (--positive/--negative, same formula as the
 *   session panel);
 * - the history line stopped stitching together UP TO THREE encounters
 *   ("A / B / C", the worst part of the old layout): it now shows
 *   only the LAST one, in separate pieces (encontroPartes). How many there
 *   were is already in the chip; the last encounter's role only shows up
 *   when the history is MIXED (sometimes ally, sometimes opponent) — with a
 *   one-sided history it would just repeat the chip.
 *
 * DOSSIER layout: one plate per person, two rows.
 */
function IntroReencontros({ reencontros }: { reencontros: HudState['reencontros'] }) {
  const { lang, t } = useT();
  // the same human can arrive as TWO identities (matched by name in the
  // lobby and by PrimaryId in the upsert) and the server emits both — on
  // screen, one row per name.
  // An empty/whitespace-only name doesn't become a plate: with no name there's no way to identify WHO the reencounter is,
  // so the plate carries no information — filtered OUT BEFORE the
  // dedup/truncation, so as not to spend one of the 4 slots on a blank one.
  const unicos = [...new Map(reencontros.filter((r) => r.name.trim() !== '').map((r) => [r.name, r])).values()];
  // Derived zero state: if ALL received reencounters were blank-name only,
  // the caller's guard (`state.reencontros.length > 0`) doesn't catch it —
  // it's the filter above that empties the list. Without this, the screen
  // would show the "already crossed paths" label over an empty list, the
  // SAME ghost plate the name filter exists to prevent, just on the
  // container instead of the row.
  if (unicos.length === 0) return null;
  const agora = Date.now();
  // 4-item cutoff: a 4v4 lobby can have up to 7 unique
  // reencounters, more than fits on screen without competing with the
  // matchup. Product decision: keep the cutoff — no new "+N" UI without
  // a design review — and this slice (together with the test that covers it) is what
  // keeps it from being silent.
  return (
    <div className="intro-reencontros">
      <div className="storyline-label">
        <Icon name="eye" /> {t('jaCruzouCaminho')}
      </div>
      <ul className="re-lista">
        {unicos.slice(0, 4).map((r) => {
          const wins = r.history.filter((h) => h.result === 'win').length;
          const losses = r.history.filter((h) => h.result === 'loss').length;
          const contra = r.history.filter((h) => h.wasAlly === false).length;
          const junto = r.history.filter((h) => h.wasAlly === true).length;
          const misto = contra > 0 && junto > 0;
          const ultimo = r.history[0] ? encontroPartes(r.history[0], agora, lang) : null;
          return (
            <li key={r.primaryId} className="re-linha">
              <b className="re-nome">{r.name}</b>
              <span className="re-relacao">
                {junto > 0 && <span className="re-papel aliado">{t('xNoSeuTime').replace('{n}', String(junto))}</span>}
                {contra > 0 && <span className="re-papel adversario">{t('xContra').replace('{n}', String(contra))}</span>}
                {contra === 0 && junto === 0 && (
                  <span className="re-papel">{t('xEncontros').replace('{n}', String(r.encounters))}</span>
                )}
              </span>
              {/* each plate is its own grid (explicit grid-area): with no
                  balance or no history, the cell just doesn't exist and the
                  plate shrinks on its own */}
              {wins + losses > 0 && (
                <span className="re-saldo">
                  <span className="re-voce">{t('voceLabel')}</span>
                  <b className="w">
                    {wins}
                    {t('letraVitoria')}
                  </b>
                  <b className="l">
                    {losses}
                    {t('letraDerrota')}
                  </b>
                </span>
              )}
              {ultimo && (
                <span className="re-ultimo">
                  {ultimo.desde && <span className="re-quando">{ultimo.desde}</span>}
                  {ultimo.placar && <b className="re-placar">{ultimo.placar}</b>}
                  {misto && ultimo.papel && <span className="re-papel-ultimo">{ultimo.papel}</span>}
                  {ultimo.data && <span className="re-data">{ultimo.data}</span>}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Panel for one team in the intro matchup: scorebar's visual language. */
function TeamPanel({
  players,
  teams,
  num,
  mePrimaryId,
  meName,
  recorrentes,
}: {
  players: HudState['players'];
  teams: TeamInfo[];
  num: number;
  mePrimaryId: string | null;
  meName: string | null;
  recorrentes: Set<string>;
}) {
  const { t } = useT();
  const color = teamColor(teams, num, num === 1 ? ORANGE : BLUE);
  return (
    <div className={`team-panel ${num === 1 ? 'right' : ''}`} style={{ ['--team' as string]: color }}>
      <div className="tp-team">{teamName(teams, num, num === 1 ? t('timeLaranja') : t('timeAzul'))}</div>
      {players.map((p, i) => {
        const me = isMe(p, { primaryId: mePrimaryId, name: meName });
        return (
          <div
            key={p.primaryId ?? p.name}
            className={`tp-player ${me ? 'me' : ''}`}
            style={{ animationDelay: `calc(var(--delay-3) + ${i * 90}ms)` }}
          >
            {me && <span className="me-star">★</span>}
            {p.name ?? '—'}
            {p.name && recorrentes.has(p.name) && <Icon name="eye" className="recurring-icon" />}
          </div>
        );
      })}
    </div>
  );
}


function SessionSummaryLine({ session }: { session: SessionSummary }) {
  const { t } = useT();
  return (
    <p className="session-line">
      {t('sessaoDoisPontos')} <b>{session.wins}{t('letraVitoria')}</b> · <b>{session.losses}{t('letraDerrota')}</b>
      {session.form.length > 0 && (
        <span className="form inline">
          {[...session.form].reverse().map((r, i, arr) => (
            <b key={i} className={`${r === 'V' ? 'v' : 'd'}${i === arr.length - 1 ? ' now' : ''}`}>
              {r === 'V' ? t('letraVitoria') : t('letraDerrota')}
            </b>
          ))}
        </span>
      )}
    </p>
  );
}
