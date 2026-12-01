// web/src/hud/Podium.tsx
// Post-game podium screen — extracted from Hud.tsx, with its own
// CSS file (podium.css) instead of hud.css. Hud.tsx still owns the phase switch and
// passes the same props it always did.
import { useEffect, useRef, useState } from 'react';
import { plural, useT } from '../i18n';
import type { HudState, PlayerScore, SessionSummary } from './state';
import { fatia, fmtMinSec, PIE_R, pct, type MatchTime } from './matchTime';
import { Icon } from './icons';
import { Heatmap } from './HeatmapCanvas';
import type { TouchPoint } from './heatmap';
import { fmtElapsed, fmtNota, ratingTier, teamColor, teamName } from './format';
import { STAT_COLUMNS, hasMvpColumn, hasStatColumns, statLeaders } from './postgameStats';
import { TournamentResultWidget } from './TournamentWidgets';
import type { TournamentView } from './tournament';
import type { ArrangementDoc } from './presets/arrangement';
import { resolvedCell, slotStyle, widgetOn } from './widgetSlots';
import type { HudSummary, WinStreak } from './hudSummary';
import { StreakGoal } from './SessionBoard';
import { escalaOf, useFitLine, usePodiumFit } from './podiumFit';
import { useNow } from './useNow';
import { Confetti, EMBLEM_INNER, EMBLEM_OUTER, useGoalCountTick } from './GoalReplay';
import { useFxLevelOff } from './anim';
import { ordinalDaCarreira } from './goalCard';
import { recordLabel } from './skins/recordColors';
import type { BrokenRecord } from '../../../shared/dto.js';
import './podium.css';

// Default team colors — every screen duplicates this pair locally (Overlay.tsx,
// ScoreLive.tsx, PlayerCards.tsx, TimelineBar.tsx, MomentBoard.tsx, TopScorers.tsx,
// GoalReplay.tsx…), same rule here: cheaper than a shared import edge.
const BLUE = '#1878e8';
const ORANGE = '#f2842c';

/**
 * Value interpolated by `tick` (useGoalCountTick, reused from GoalReplay.tsx)
 * from `before` to `after`, one integer step per tick — the session strip's
 * "4 → 5" / "2 → 3" count-up (both "before" values come from the session the
 * HUD already receives during the game). `tick === Infinity` (reduced-motion) lands on
 * `after` immediately, same contract as `ratingAtTick` for the goal chip.
 * Direction-agnostic on purpose: a streak can go DOWN too (a loss resets it),
 * not just up.
 */
export function countAtTick(before: number, after: number, tick: number): number {
  if (tick === Infinity || before === after) return after;
  const dir = after > before ? 1 : -1;
  const stepped = before + dir * Math.min(Math.abs(after - before), tick);
  return dir > 0 ? Math.min(stepped, after) : Math.max(stepped, after);
}

/**
 * Which broken/tied record gets the ONE ribbon, when the match affects more
 * than one: a BROKEN record
 * (`tied: false`) always beats a TIED one; among several broken ones, the
 * server's own order (first) wins. `undefined` for an empty/absent list —
 * never invents a record out of nothing.
 *
 * "No previous record, no record" (a player's very FIRST win shouldn't read as
 * "personal record: 1") is enforced SERVER-SIDE
 * (server/src/stats.ts#matchBrokenRecords's `consider()`: a metric with no
 * earlier value to compare against is never pushed into `brokenRecords` at
 * all) — `BrokenRecord.previous` is a plain `number` (shared/dto.ts),
 * not `number | null` — nothing left to filter here.
 */
export function pickRecord(records: BrokenRecord[] | undefined): BrokenRecord | undefined {
  const list = records ?? [];
  return list.find((rec) => !rec.tied) ?? list[0];
}

/**
 * Trophy emblem for the MVP hero block — SAME grammar as the GOL card's emblem:
 * a 12-point starburst BEHIND a static shape, the burst
 * inside `.gc-emb-burst` (burst in once, then breathe), the shape itself outside
 * it (never animated). Reuses GoalReplay.tsx's own starburst geometry
 * (`EMBLEM_OUTER`/`EMBLEM_INNER`, `.gc-emb-b1`/`.gc-emb-b2` — already
 * `var(--team)`-colored in hud.css) instead of a 2nd copy — only the shape in
 * front (a cup, not a ball) is new. Common case reuses `.gc-emb-burst` as-is
 * (calm/reduced-motion already kill it there, hudCss.test.ts's own blanket
 * exception list — fx-off is covered separately in podium.css, scoped to
 * `.pod-hero`). The RARE case (a broken/tied personal record)
 * needs the breathing to SURVIVE calm mode ONLY — the rarity signal, same
 * grammar as `.rare .gc-front` (hud.css), which itself STILL dies under
 * `prefers-reduced-motion`/fx-off (the calm exception does not extend to
 * those two modes) — so it gets its
 * own class (`pod-cup-rare`) with a calm exemption but real reduce/fx-off kills.
 */
function TrophyEmblem({ rare, still }: { rare: boolean; still: boolean }) {
  // `still` (a loss — "information, not celebration"): the
  // burst is drawn but NEVER animated. Not `gc-emb-burst`: that class carries
  // `gc-breathe infinite` (hud.css), which no podium rule silences outside
  // fx-off/calm/reduced-motion — the cup would keep breathing on a loss.
  const burstClass = still ? 'pod-cup-still' : rare ? 'pod-cup-rare' : 'gc-emb-burst';
  return (
    <svg className="pod-cup" viewBox="-50 -50 100 100" aria-hidden="true">
      <g className={burstClass}>
        <polygon className="gc-emb-b1" points={EMBLEM_OUTER} />
        <polygon className="gc-emb-b2" points={EMBLEM_INNER} />
      </g>
      <path className="pod-cup-body" d="M-22 -32 H22 L18 -6 Q17 12 0 16 Q-17 12 -18 -6 Z" />
      <path className="pod-cup-handle" d="M-22 -27 Q-40 -27 -35 -7 Q-30 8 -17 6" />
      <path className="pod-cup-handle" d="M22 -27 Q40 -27 35 -7 Q30 8 17 6" />
      <rect className="pod-cup-stem" x="-4" y="16" width="8" height="13" />
      <path className="pod-cup-base" d="M-17 29 H17 L13 36 H-13 Z" />
      {rare && <circle className="pod-cup-shine" cx="-8" cy="-16" r="3.4" />}
    </svg>
  );
}

/**
 * Session strip: a horizontal band replacing
 * `SessionBoard`'s vertical card ONLY on the podium (Idle keeps SessionBoard
 * unchanged, still reads `state.session` there). Wins/losses count from
 * `before` (the LIVE session — state.sessionBefore) to `session` (the AFTER
 * value, already counting this match); the average rating does NOT count (a
 * match's own 8.2 has no "before" to count from — decoupled from the ticker on
 * purpose). `streak` (career WinStreak, resumo.streak) reuses StreakGoal as-is,
 * same career "vs personal record" chase as Idle's.
 *
 * `isWin`: on a LOSS the session's OWN streak counts DOWN (e.g. 3→0) — that
 * read as unwanted choreography for a defeat (the
 * number visibly ticking down while the plate is already neutral/faded), so a
 * loss lands the streak DIRECTLY on the final value, no count-up at all; wins/
 * losses still animate normally either way (a loss can still raise the loss
 * count from N to N+1, which nobody objected to).
 *
 * `record`: the SESSION's own record ribbon — only rendered here when the user broke a record WITHOUT
 * being this match's MVP (Podium.tsx's `sessionRecord`); plain text always,
 * matching the strip's own house style (no foil/breathing exists here to turn
 * off in the first place, unlike the hero block).
 */
function PodiumSessionStrip({
  session,
  before,
  streak,
  isWin,
  record,
}: {
  session: SessionSummary;
  before: SessionSummary | null;
  streak?: WinStreak;
  isWin: boolean;
  record?: BrokenRecord;
}) {
  const { lang, t } = useT();
  const elapsed = fmtElapsed(session.since, useNow(), lang);
  // The shared tick generator's `setInterval`
  // used to run until UNMOUNT — fine for the goal screen (gone in seconds),
  // wasteful for the podium (can sit on screen for minutes). Passing the REAL
  // max delta this strip needs lets the interval clear itself once reached,
  // instead of ticking at ~500ms forever. Streak's own delta only counts
  // toward this when it's actually going to animate (`isWin` — see above).
  const beforeWins = before?.wins ?? session.wins;
  const beforeLosses = before?.losses ?? session.losses;
  const beforeStreak = before?.streak ?? session.streak;
  const maxDelta = Math.max(Math.abs(session.wins - beforeWins), Math.abs(session.losses - beforeLosses), isWin ? Math.abs(session.streak - beforeStreak) : 0);
  const tick = useGoalCountTick('pod-session', maxDelta);
  if (!session.since) return null;
  const wins = countAtTick(beforeWins, session.wins, tick);
  const losses = countAtTick(beforeLosses, session.losses, tick);
  const streakSess = isWin ? countAtTick(beforeStreak, session.streak, tick) : session.streak;
  return (
    <div className="pod-session">
      <div className="pod-session-blk">
        <span className="cap">
          {t('sessaoTitulo')}
          {elapsed ? t('desdeSufixo').replace('{e}', elapsed) : ''}
        </span>
        <span className="pod-session-wl">
          <b className="w">{wins}</b>
          <i>{plural(lang, session.wins, { one: t('vitoriaLabel_one'), other: t('vitoriaLabel_other') })}</i>
          <i className="pod-session-sep">·</i>
          <b className="l">{losses}</b>
          <i>{plural(lang, session.losses, { one: t('derrotaLabel_one'), other: t('derrotaLabel_other') })}</i>
        </span>
      </div>
      {session.avgRating > 0 && (
        <div className="pod-session-blk">
          <span className="cap">{t('statfeedScoreMed')}</span>
          <b className={`pod-session-v tier-${ratingTier(session.avgRating)}`}>{session.avgRating.toFixed(1)}</b>
        </div>
      )}
      {session.mvps > 0 && (
        <div className="pod-session-blk">
          <span className="cap">{t('mvpLabel')}</span>
          <span className="pod-session-v">
            <Icon name="mvp" /> {session.mvps}
          </span>
        </div>
      )}
      {session.form.length > 0 && (
        <div className="pod-session-blk">
          <span className="cap">
            {t('ultimasLabel')} {session.form.length}
          </span>
          <span className="form">
            {[...session.form].reverse().map((r, i, arr) => (
              <b key={i} className={`${r === 'V' ? 'v' : 'd'}${i === arr.length - 1 ? ' now' : ''}`}>
                {r === 'V' ? t('letraVitoria') : t('letraDerrota')}
              </b>
            ))}
          </span>
        </div>
      )}
      <div className="pod-session-blk pod-session-streak">
        <span className="cap">{t('sequenciaLabel')}</span>
        <b className="pod-session-v">{streakSess}</b>
      </div>
      {record && (
        <div className="pod-session-blk pod-session-record">
          <span className="cap">{record.tied ? t('podioRecordeIgualado') : t('recordePessoal')}</span>
          <b className="pod-session-v">{recordLabel(t, record.id, record.label)}</b>
        </div>
      )}
      {/* the record has ONE source on the podium — the server's brokenRecords (the
          `record` block above). StreakGoal's own `isRecord` includes the current win
          (1st win after only losses = 1/1 = "record") and would announce what the
          server rightly suppresses or double the announcement. */}
      {streak && <StreakGoal streak={streak} announceRecord={false} career />}
    </div>
  );
}

export interface LastTouches {
  matchId: number | null;
  myTeam: number | null;
  points: TouchPoint[];
}

/**
 * Touches from the last finished match, for the postgame heatmap (REST, like
 * resumo). `override` (vitrine mode) skips the fetch entirely and
 * returns the frozen data directly — `undefined` (normal usage) preserves
 * the usual REST.
 */
function useLastTouches(override?: LastTouches | null): LastTouches | null {
  const [t, setT] = useState<LastTouches | null>(null);
  useEffect(() => {
    if (override !== undefined) return;
    let vivo = true;
    fetch('/api/hud/last-touches')
      .then((r) => r.json())
      .then((d: LastTouches) => vivo && setT(d))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [override]);
  return override !== undefined ? override : t;
}

export function Postgame({
  state,
  resumo,
  touchesOverride,
  tempo,
  tournament,
  arrangement,
}: {
  state: HudState;
  resumo: HudSummary | null;
  touchesOverride?: LastTouches | null;
  tempo?: MatchTime | null;
  tournament: TournamentView | null;
  arrangement: ArrangementDoc;
}) {
  const { lang, t } = useT();
  // The preset's scale step, capped (any step, not only "grande") so the column never covers the match chip.
  const mainRef = useRef<HTMLDivElement>(null);
  const mainSlot = slotStyle(arrangement, 'postgame', 'hud.postgame.podium', 'b2c1');
  const mainK = escalaOf(mainSlot?.transform as string | undefined);
  const titleRef = useRef<HTMLDivElement>(null);
  const nickRef = useRef<HTMLElement>(null);
  // MVP stat line ("2 goals · 1 assist · 1 save · 5 shots", in the UI language): these are COUNTS, not column headers — `gols`/`assistencias`/
  // `defesas`/`finalizacoes` (portal.ts, reused invariant labels) are ALWAYS
  // plural nouns and read wrong at n=1 ("1 assists"). Reuses the SAME
  // `_one`/`_other` unit words the personal-records ticker already has
  // (`recordDisplay`, records.ts) instead of a duplicate translation —
  // `recordeUnidadeShots_*` is the one the records ticker doesn't have (shots isn't a
  // tracked record category), so it exists in all 11 languages for this line.
  const contaStat = (n: number, umKey: string, muitosKey: string) => plural(lang, n, { one: t(umKey), other: t(muitosKey) }).replace('{n}', String(n));
  const r = state.lastResult;
  const result = r?.result;
  const titleText = result === 'win' ? t('vitoria') : result === 'loss' ? t('derrota') : t('fimDeJogo');
  const touches = useLastTouches(touchesOverride);
  const c0 = teamColor(state.teams, 0, BLUE);
  const c1 = teamColor(state.teams, 1, ORANGE);
  // individual stats: only turn on once the new payload
  // arrived whole — an old payload falls back to the usual format (rating
  // only), no gap.
  const withStats = hasStatColumns(r?.scores ?? []);
  const lead = withStats ? statLeaders(r!.scores!) : {};
  // "RL MVP" column: independent of withStats — a payload can have the 7 stats
  // without yet having `mvp` (an older recorded payload).
  const withMvp = hasMvpColumn(r?.scores ?? []);
  // The map and the time block share the SAME column (the time block fills
  // the empty space under the map), but they're
  // independent widgets: each has its own registry id and its own
  // condition. Without this, turning off the map in the editor took the
  // time block down with it, and a match with no recorded touches showed
  // neither.
  const mostraMapa = !!touches && touches.points.length > 0 && widgetOn(arrangement, 'postgame', 'hud.postgame.heatmap');
  const mostraTempo = !!tempo && widgetOn(arrangement, 'postgame', 'hud.postgame.time-stats');

  // ── "Capa do jogo": pico is a celebration,
  // and nobody celebrates a loss — stinger/slam/marquee/confetti are WIN-only.
  // A loss keeps the same hierarchy (title/score/hero/table/session), just
  // without the choreography: `.postgame`'s own `.cut-in` already fades
  // everything in gently, so a neutral plate that fades in needs no extra
  // code, only the absence of the win-only pieces below.
  const isWin = result === 'win';
  // the team that actually WON (numeric) — independent of whose perspective
  // "win"/"loss" is: the stinger/marquee are in THAT team's color, not
  // necessarily team 0's.
  const winnerTeam = r && r.team1 > r.team0 ? 1 : 0;
  const winnerColor = winnerTeam === 0 ? c0 : c1;
  const mvpRow: PlayerScore | undefined = withMvp ? r?.scores?.find((sc) => sc.mvp) : undefined;
  // the hero is STRUCTURE ("mesma hierarquia" on a loss too), not celebration —
  // only the win-only pieces above (stinger/marquee/confetti) and the title's
  // own slam (podium.css) are gated on isWin. A record can break in a loss
  // just as well (matchBrokenRecords doesn't care about the result).
  const showHero = !!mvpRow;
  // ORDER MATTERS: the one-line texts (title, MVP nick) shrink first, THEN the column is measured (same layout-effect
  // pass, so no frame with a scale computed from a not-yet-shrunk line).
  useFitLine(titleRef, titleText);
  useFitLine(nickRef, `${showHero ? 1 : 0}|${mvpRow?.name ?? ''}`, 0.4); // the nick is the longer, user-chosen text: a lower floor than the title's 50%
  const mainFit = usePodiumFit(mainRef, mainK);
  const mainStyle = mainFit < mainK - 0.001 ? { ...mainSlot, transform: `scale(${mainFit})` } : mainSlot;
  const heroColor = mvpRow ? teamColor(state.teams, mvpRow.team, mvpRow.team === 1 ? ORANGE : BLUE) : winnerColor;
  // one banner, same as the mock ("RECORDE PESSOAL · mais defesas · exemplo")
  // — a match breaking several records at once still gets ONE ribbon (priority
  // in pickRecord: broken beats tied).
  const record: BrokenRecord | undefined = pickRecord(r?.brokenRecords);
  // brokenRecords/
  // careerMvps are ALWAYS about the HUD's own user (the server only computes
  // them for is_me) — showing them on the hero only makes sense when the row
  // IS that user. `isMe` absent (old server — CODE AGAINST THE OPTIONAL TYPE) → strictly `=== true`,
  // never shown, never guessed.
  const mvpIsMe = mvpRow?.isMe === true;
  // the user is IN this match: a row flagged isMe (server only flags the HUD's own user).
  const meInMatch = !!r?.scores?.some((sc) => sc.isMe === true);
  const heroRecord = mvpIsMe ? record : undefined;
  // the user broke a record WITHOUT being MVP: the record is still theirs, but
  // it has nowhere to live in someone else's hero card — it moves to the
  // session strip instead. The signal is "the user has a row in this
  // match and is not the MVP" — NOT "another MVP exists" (no MVP event
  // registered at all still leaves the record the user's). Still never guessed:
  // no isMe row (old server / user didn't play) → nothing; never on another
  // player's block.
  const sessionRecord = meInMatch && !mvpIsMe ? record : undefined;
  // pico is celebration; a loss shows the SAME record text but plain — no
  // foil, no breathing cup ("information, not celebration").
  const heroRecordCelebrates = isWin && !!heroRecord;
  const fxOff = useFxLevelOff();

  return (
    // this screen's only real band: b2 (middle/reading) — full map in hud.css.
    // `--team` = the WINNER's color: the stinger/marquee (reused .gc-slabs/
    // .gc-marquee, hud.css) read it from the nearest ancestor that sets it,
    // same rule as .goal-card's own --team.
    <div className={`postgame cut-in ${fxOff ? 'fx-off' : ''}`} data-band="meio" style={r ? { ['--team' as string]: winnerColor } : undefined}>
      {isWin && (
        <>
          <div className="gc-marquee fx" aria-hidden="true">
            <div className="gc-row">{Array.from({ length: 12 }, () => t('vitoria')).join(' · ')}</div>
            <div className="gc-row">{Array.from({ length: 12 }, () => t('vitoria')).join(' · ')}</div>
          </div>
          <div className="gc-slabs fx" aria-hidden="true">
            <i style={{ ['--i' as string]: 0 }} />
            <i style={{ ['--i' as string]: 1 }} />
            <i style={{ ['--i' as string]: 2 }} />
          </div>
        </>
      )}
      <div ref={mainRef} className="postgame-main" data-cell={resolvedCell(arrangement, 'postgame', 'hud.postgame.podium', 'b2c1')} style={mainStyle}>
        <div ref={titleRef} className={`podium-result ${result ?? ''}`}>
          {titleText}
        </div>
        {r && (
          <div className="podium-score">
            <span style={{ color: c0 }}>{r.team0}</span>
            <span className="x">×</span>
            <span style={{ color: c1 }}>{r.team1}</span>
          </div>
        )}
        {/* MVP hero: the match's protagonist — breathing
            trophy emblem, nick with extrusion in the team's band, note in
            amber. Old payload (no `mvp` column) or a loss: no hero, the
            table below is still the full record — same incremental-
            enhancement discipline as withStats/withMvp above. */}
        {showHero && mvpRow && (
          <div className={`pod-hero ${heroRecordCelebrates ? 'rare' : ''}`} style={{ ['--team' as string]: heroColor }}>
            <div className="pod-hero-emb">
              <TrophyEmblem rare={heroRecordCelebrates} still={!isWin} />
            </div>
            <div className="pod-hero-info">
              <div className="pod-hero-lbl">
                <Icon name="mvp" /> <span className="cap">{t('mvpLabel')}</span>
              </div>
              <div className="pod-hero-name">
                <b ref={nickRef} className="pod-hero-nick">{mvpRow.name}</b>
              </div>
              <div className="pod-hero-line">
                {contaStat(mvpRow.goals ?? 0, 'recordeUnidadeGols_one', 'recordeUnidadeGols_other')} ·{' '}
                {contaStat(mvpRow.assists ?? 0, 'recordeUnidadeAssists_one', 'recordeUnidadeAssists_other')} ·{' '}
                {contaStat(mvpRow.saves ?? 0, 'recordeUnidadeSaves_one', 'recordeUnidadeSaves_other')} ·{' '}
                {contaStat(mvpRow.shots ?? 0, 'recordeUnidadeShots_one', 'recordeUnidadeShots_other')}
              </div>
            </div>
            {mvpRow.rating != null && (
              <div className="pod-hero-note">
                <span className="cap">{t('statfeedScoreLabel')}</span>
                <b>{fmtNota(mvpRow.rating)}</b>
              </div>
            )}
            {/* record, only when the MVP IS the user:
                foil + "PERSONAL RECORD · <label>" on a win, plain text (no
                .rare) on a loss — "TIED THE RECORD" when
                tied. With no record of mine (or the record belongs to someone
                else, `sessionRecord` below), "Nth CAREER MVP" (careerMvps,
                optional contract; absent = old server, disappears entirely;
                0 = the match did not count toward the career — also hidden). */}
            {heroRecord ? (
              <span className="pod-hero-rib">
                {heroRecord.tied ? t('podioRecordeIgualado') : t('recordePessoal')} · {recordLabel(t, heroRecord.id, heroRecord.label)}
              </span>
            ) : (
              mvpIsMe && r && (r.careerMvps ?? 0) > 0 && <span className="pod-hero-rib">{ordinalDaCarreira(lang, r.careerMvps!, t)} {t('podioMvpDaCarreira')}</span>
            )}
          </div>
        )}
        {r?.scores && r.scores.length > 0 && widgetOn(arrangement, 'postgame', 'hud.postgame.scoreboard') && (
          <div className={`postgame-scores${withMvp ? ' has-mvp' : ''}`}>
            {/* header ALWAYS present (even on the old payload, rating only): the
                rating cell stays EMPTY (no header label; each row shows the rating
                as a plain number). MVP/stat icons remain
                conditional on their own flags. */}
            <div className="pgs-head">
              <span />
              {/* "RL MVP" column: BEFORE the
                  score track. RL/MVP is a universal term — an invariant key across
                  the 11 languages (same pattern as statfeedScoreLabel), doesn't
                  reuse mvpLabel (different context: that one is "N MVPs this
                  session", this one is a column label). */}
              {withMvp && <span className="hd mvp">{t('rlMvpLabel')}</span>}
              <span />
              {withStats && (
                <span className="pgs-stats">
                  {STAT_COLUMNS.map((col) => (
                    <span
                      key={col.key}
                      className={`hd ${col.cls ?? ''}`}
                      role="img"
                      aria-label={t(col.labelKey)}
                      title={t(col.labelKey)}
                    >
                      <Icon name={col.icon} />
                    </span>
                  ))}
                </span>
              )}
            </div>
            <div className="pgs-list">
              {r.scores.map((sc, i) => (
                <div
                  key={i}
                  className={`pgs-row tier-${ratingTier(sc.rating)}`}
                  style={{ ['--team' as string]: teamColor(state.teams, sc.team, sc.team === 1 ? ORANGE : BLUE) }}
                >
                  <span className="pgs-name">{sc.name}</span>
                  {/* crown ONLY on the row of the real RL MVP (statfeed); empty on
                      the others — the cell always exists (with withMvp) to keep
                      the grid track aligned with the header. */}
                  {withMvp && <span className="pgs-mvp">{sc.mvp && <Icon name="mvp" />}</span>}
                  {/* the mock's table is a plain
                      NUMBER colored by tier — no `.pcard-rating` box, no
                      "STATFEED SCORE" label repeated on every row (that chip
                      style is the live card's; the "always inside the chip"
                      rule does not apply to THIS TABLE —
                      `.pgs-row` already carries the `tier-*` class, so
                      `.pod-score-num` just reads `--tier-color` from it). With
                      no rating, empty cell: NEVER "—". */}
                  {sc.rating != null ? <b className="pod-score-num">{fmtNota(sc.rating)}</b> : <span />}
                  {withStats && (
                    <span className="pgs-stats">
                      {STAT_COLUMNS.map((col) => {
                        const v = sc[col.key] ?? 0;
                        const zero = v === 0;
                        const isLead = lead[col.key] === v && v > 0;
                        // just the number — the icon lives ONLY in the header;
                        // title keeps the identification on hover
                        return (
                          <span
                            key={col.key}
                            className={`st ${col.cls ?? ''}${zero ? ' zero' : ''}${isLead ? ' lead' : ''}`}
                            title={t(col.labelKey)}
                          >
                            <b>{v}</b>
                          </span>
                        );
                      })}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        {widgetOn(arrangement, 'postgame', 'hud.postgame.session-board') && (
          <PodiumSessionStrip session={state.session} before={state.sessionBefore} streak={resumo?.streak} isWin={isWin} record={sessionRecord} />
        )}
        {/* Tournament record (hud.postgame.tournament-result): preset widget, same b2c1 cell as the
            narrative (podium/scoreboard/session) — disappears on its own
            with no active run. */}
        {widgetOn(arrangement, 'postgame', 'hud.postgame.tournament-result') && (
          <TournamentResultWidget view={tournament} />
        )}
      </div>
      {(mostraMapa || mostraTempo) && (
        <div className="postgame-heat" data-cell={resolvedCell(arrangement, 'postgame', 'hud.postgame.heatmap', 'b2c2')} style={slotStyle(arrangement, 'postgame', 'hud.postgame.heatmap', 'b2c2')}>
          {mostraMapa && (
            <>
              <div className="ph-label">{t('mapaDeToques')}</div>
              <Heatmap
                className="ph-canvas"
                points={touches.points}
                teamColors={[c0, c1]}
                flipY={touches.myTeam === 1}
              />
              <div className="ph-legend">
                <span style={{ color: c0 }}>■ {teamName(state.teams, 0, t('timeAzul'))}</span>
                <span style={{ color: c1 }}>■ {teamName(state.teams, 1, t('timeLaranja'))}</span>
              </div>
            </>
          )}
          {mostraTempo && <PostgameTempo tempo={tempo} c0={c0} c1={c1} soZinho={!mostraMapa} />}
        </div>
      )}
      {isWin && (
        <div className="gc-confetti fx" aria-hidden="true">
          <Confetti goalKey={`podium-${winnerTeam}-${mvpRow?.name ?? ''}`} />
        </div>
      )}
    </div>
  );
}

/**
 * Postgame TIME block: total
 * time from kickoff to the end counting pauses, paused game time (replays),
 * overtime time (if any), ball possession time for each team with a pie
 * chart. Lives in the touch-map column, below it ("touch map on
 * top, time below").
 *
 * Decisions the screenshot doesn't show by itself:
 * - **with no overtime the field DISAPPEARS** (it doesn't become "0:00"):
 *   measured zero and "didn't happen" are different pieces of news, and
 *   "0:00 of overtime" would read as if there had been one. "We don't know"
 *   (abandoned match, old payload) is `fmtMinSec`'s dash — the label stays,
 *   the number doesn't lie.
 * - **the pie only appears with measured possession**: `possession: null`
 *   hides the whole chart instead of drawing 50/50, which is the state's
 *   DEFAULT value and would be indistinguishable from a truly balanced
 *   match.
 * - hand-built SVG, no library (house rule): radius 15.9155 makes the
 *   circumference equal 100, so each slice IS the percentage (see
 *   matchTime.ts).
 * - `tempo` absent (production, today) → the whole block doesn't render: the
 *   screen stays identical to today's until the new payload exists.
 */
function PostgameTempo({ tempo, c0, c1, soZinho }: { tempo?: MatchTime | null; c0: string; c1: string; soZinho?: boolean }) {
  const { t } = useT();
  if (!tempo) return null;
  const poss = tempo.possession;
  const p0 = poss ? fatia(poss[0], 0) : null;
  const p1 = poss ? fatia(poss[1], poss[0]) : null;
  return (
    <div className="pg-tempo" data-sozinho={soZinho ? '1' : undefined}>
      <div className="pgt-tiles">
        <div className="pgt-tile">
          <span className="pgt-k">{t('duracao')}</span>
          <b className="pgt-v">{fmtMinSec(tempo.wallSeconds)}</b>
        </div>
        <div className="pgt-tile">
          <span className="pgt-k">{t('pausaLabel')}</span>
          <b className="pgt-v">{fmtMinSec(tempo.pausedSeconds)}</b>
        </div>
        {tempo.otSeconds !== null && (
          <div className="pgt-tile">
            <span className="pgt-k">{t('prorrogacao')}</span>
            <b className="pgt-v">{fmtMinSec(tempo.otSeconds)}</b>
          </div>
        )}
      </div>
      {poss && p0 && p1 && (
        <div className="pgt-posse">
          <svg
            className="pgt-pizza"
            viewBox="0 0 64 64"
            role="img"
            aria-label={`${t('posseDeBola')}: ${pct(poss[0])}% / ${pct(poss[1])}%`}
          >
            {/* full pie: a stroke 2r thick fills in the core — no donut hole, no
                hand-computed arc, no library */}
            <circle cx="32" cy="32" r={PIE_R} fill="none" stroke={c0} strokeWidth={PIE_R * 2} strokeDasharray={p0.dash} strokeDashoffset={p0.offset} />
            <circle cx="32" cy="32" r={PIE_R} fill="none" stroke={c1} strokeWidth={PIE_R * 2} strokeDasharray={p1.dash} strokeDashoffset={p1.offset} />
          </svg>
          <div className="pgt-posse-txt">
            <span className="pgt-k">{t('posseDeBola')}</span>
            <span className="pgt-pcts">
              <b style={{ color: c0 }}>{pct(poss[0])}%</b>
              <b style={{ color: c1 }}>{pct(poss[1])}%</b>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
