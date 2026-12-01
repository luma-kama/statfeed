// web/src/hud/GoalReplay.tsx
// The GOL screen (GOAL_REPLAY phase): the "Carta do lance" (the "3b · luz" finish).
// ONE persistent card, not two screens: act 1
// (from the goal to the replay echo) is the card with the top-down shot map; act 2
// (echo arrived: `impact`/`via`) is the SAME card, its figure transitioning in place
// to the real trajectory + goal mouth (`--dur-act`/`--ease-broadcast`, reusing
// --dur-slower — no new token, see tokens.css). If the replay is skipped, the card
// simply stays at act 1 until kickoff — there is no 3rd state to build.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFxLevelOff } from './anim';
import { Icon } from './icons';
import { goalAssister, goalBadges } from './correlation';
import { careerRibbon, cellTipoChave, goalRarityContext, isRareGoal, nickFitScale, ordinalDaCarreira } from './goalCard';
import { fmtDecimal, fmtNota, kmh, ratingTier, teamColor } from './format';
import { goalDelta, ratingAfterGoal, ratingAtTick, ratingBeforeGoal } from './goalChip';
import { momentoDoGol } from './goalMoment';
import { useT } from '../i18n';
import type { FeedItem, HudPlayer, LastGoal, TeamInfo } from './state';
import type { HudSummary } from './hudSummary';
import {
  BALL_RADIUS,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  GOAL_HALF_WIDTH,
  GOAL_HEIGHT,
  goalMouthPoint,
  shotDistanceM,
  shotHeightM,
  shotMapPoint,
  shotPath,
} from './goalgeom';
import { isMe as isMeRow } from './ownerMe';

const BLUE = '#1878e8';
const ORANGE = '#f2842c';

export function GoalReplay({
  goal,
  history,
  feed,
  teams,
  players,
  goalRatingsBefore,
  goalRatingsAfter,
  mePrimaryId,
  meName,
  resumo,
}: {
  goal: LastGoal;
  history: LastGoal[];
  feed: FeedItem[];
  teams: TeamInfo[];
  // Animated rating chip next to the scorer's/assister's name, act 1 only (fix for
  // the contaminated buffer in the before/after goal chip). `players` is the CURRENT
  // LIVE rating, used only as a fallback BEFORE the "after" value freezes (ratingAfterGoal,
  // goalChip.ts). `goalRatingsBefore`/`goalRatingsAfter` are the two values frozen
  // in the reducer (state.ts) — never read directly here, always through ratingBeforeGoal/
  // ratingAfterGoal.
  players: HudPlayer[];
  goalRatingsBefore: Record<string, number>;
  goalRatingsAfter: Record<string, number>;
  // whose goal is this — the career ribbon's "carreira" vs "na partida" branch
  // (goalCard.ts#careerRibbon). LastGoal only carries a NAME, so isMe resolves
  // the scorer's CURRENT primaryId via `players` (below) and matches it
  // against `mePrimaryId` first, same precedence as Hud.tsx's own
  // `(mePrimaryId && p.primaryId === mePrimaryId) || (meName && p.name === meName)`
  // (Hud.tsx#myTeam) — meName-only broke after `chooseMe`:
  // `chooseMe` updates `mePrimaryId` right away, but `meName` can lag, so a
  // freshly-chosen "me" saw their own goals reported as "na partida".
  mePrimaryId: string | null;
  meName: string | null;
  // between-match aggregates (Hud.tsx#useHudSummary) — 'all'-window total +
  // the optional per-moment field (shared/dto.ts#CareerGoalMoments). `null`
  // before the 1st fetch: the ribbon falls back exactly like MatchOdometer does.
  resumo: HudSummary | null;
}) {
  const { lang, t } = useT();
  const color = teamColor(teams, goal.team ?? undefined, goal.team === 1 ? ORANGE : BLUE);
  const goalItem = feed.find((e) => e.eventType === 'Goal') ?? null;
  const badges = goalItem ? goalBadges(goalItem, feed) : [];
  const assister = goalItem ? goalAssister(goalItem, feed) : null;
  const speed = kmh(goal.speedKmh);
  const aerial = badges.includes('AerialGoal');
  const height = aerial && goal.shotFrom ? shotHeightM(goal.shotFrom) : null;
  const dist = goal.impact && goal.shotFrom ? shotDistanceM(goal.shotFrom, goal.impact) : null;

  // MOMENT chip: the situation names the goal, the clock weighs the goal
  // (goalMoment.ts, pure logic tested in isolation, now shared/goal-moment.ts —
  // the server's career count runs the SAME function). Optional in the feed (old/
  // resumed payloads don't carry it): absence already becomes `null` (the moment
  // stat cell falls back to "Nº na partida" — never "—", never a filler "×1.0").
  const momento = momentoDoGol({
    diffAntes: goalItem?.diffAntes,
    gameTime: goalItem?.gameTime ?? null,
    overtime: goalItem?.overtime,
    esteveAtras: goalItem?.esteveAtras,
    leverage: goalItem?.leverage,
  });
  // AUTHOR's goal number this match — by NAME, no impact filter (trap:
  // filtering by impact!==null would miss a goal whose replay was skipped).
  // `history` already includes the current goal as its last element. Reused
  // below both for the "Nº na partida" fallback stat AND (via
  // goalRarityContext, which recomputes the same count internally) rarity.
  const matchGoalCount = history.filter((g) => g.playerName === goal.playerName).length;
  // hatTrick/speedRecord/distRecord: shared with MomentBoard.tsx's live board
  // (goalCard.ts#goalRarityContext).
  const rare = isRareGoal({ momentChave: momento?.chave ?? null, ...goalRarityContext(goal, history, badges) });

  // Once we HAVE a primaryId for the
  // scorer, that's the ONLY signal that counts — an `||` with the name check
  // let an opponent who happens to share a name with "me" (or "the old me",
  // right after `chooseMe` switched identity) fall through and match by name
  // anyway, even though the primaryId comparison had ALREADY said no. The
  // name only decides when there's no primaryId to check at all (goal from a
  // player not currently in `players`, or a `players` entry with no
  // primaryId on the wire).
  const scorerPlayer = players.find((p) => p.name === goal.playerName);
  const isMe = isMeRow({ primaryId: scorerPlayer?.primaryId, name: goal.playerName }, { primaryId: mePrimaryId, name: meName });
  const ribbon = careerRibbon({
    isMe,
    momentChave: momento?.chave ?? null,
    history,
    feed,
    current: goal,
    careerTotalAll: resumo?.windows.find((w) => w.id === 'all')?.goals ?? null,
    career: resumo?.career,
  });
  const ribbonOrdinal = ordinalDaCarreira(lang, ribbon.n, t);
  const ribbonLinha1 = ribbon.tipoChave ? t(ribbon.tipoChave) : t('cartaGolGenerico');

  // rating-chip track — hooks ALWAYS called (rules of hooks). "before"/"after"
  // already come READY from the reducer — there's no more component-level
  // freezing, only pure reads.
  const goalKey = `${goal.playerName ?? ''}|${goal.wallClock}`;
  const before = (name: string | null) => ratingBeforeGoal(goalRatingsBefore, name);
  const after = (name: string | null) => ratingAfterGoal(goalRatingsAfter, players, name);
  const tick = useGoalCountTick(goalKey);
  const nick = useNickFit(goal.playerName || goalItem?.playerName || '—', goalKey);

  const act2 = goal.impact !== null;
  const hasFigure = goal.shotFrom !== null || goal.impact !== null;
  const fxOff = useFxLevelOff();

  return (
    <div
      className={`goal-card ${rare ? 'rare' : 'common'} ${act2 ? 'act2' : ''} ${fxOff ? 'fx-off' : ''}`}
      style={{ ['--team' as string]: color }}
      role="img"
      aria-label={ariaResumoDaCarta({ t, lang, nickText: nick.text, speed, height, dist, act2 })}
    >
      <div className="gc-marquee fx" aria-hidden="true">
        <div className="gc-row">{Array.from({ length: 12 }, () => t('evGoal')).join(' · ')}</div>
        <div className="gc-row">{Array.from({ length: 12 }, () => t('evGoal')).join(' · ')}</div>
      </div>
      <div className="gc-gol">
        <b>{t('evGoal')}</b>
      </div>
      <div className="gc-slabs fx" aria-hidden="true">
        <i style={{ ['--i' as string]: 0 }} />
        <i style={{ ['--i' as string]: 1 }} />
        <i style={{ ['--i' as string]: 2 }} />
      </div>
      <div className="gc-confetti fx" aria-hidden="true">
        <Confetti goalKey={goalKey} />
      </div>
      <div className="gc-cardwrap">
        <div className="gc-card">
          <div className="gc-face gc-back" aria-hidden="true">
            <GoalEmblem />
          </div>
          <div className="gc-face gc-front">
            <div className="gc-head">
              <div className="gc-rate">
                <GoalRatingChip before={before(goal.playerName)} after={after(goal.playerName)} tick={tick} />
              </div>
              <div className="gc-emblem">
                <GoalEmblem />
              </div>
            </div>
            {hasFigure && (
              <div className="gc-art">
                <CardFigure goal={goal} teams={teams} height={height} lang={lang} t={t} />
              </div>
            )}
            <div className="gc-name" ref={nick.wrapRef}>
              <b ref={nick.ref} className="gc-nick" style={{ ['--nick-scale' as string]: nick.scale }}>
                {nick.text}
              </b>
            </div>
            {assister && (
              <div className="gc-assist">
                <Icon name="assist" />
                <i>{t('statAssist')}</i>
                <b>{assister}</b>
              </div>
            )}
            {/* All 4 possible cells (speed/height/moment/distance) share ONE shape
                (.gc-stat > .gc-stat-num + i) regardless of content — the exact
                intent behind the old ".gr-feito on every flavor tag"
                (a live bug: a plain flavor rendered smaller than a
                multiplier/measurement tag next to it), just enforced by the
                card's stat-cell markup instead of a shared badge class, since
                the old .flavor-badge/.gr-feito strip doesn't exist here anymore
                (records/flavor badges folded into the rarity frame, see the
                return for the full list). */}
            <div className="gc-stats">
              {speed !== null && (
                <div className="gc-stat gc-stat--speed">
                  <span className="gc-stat-num">
                    <b>{speed}</b>
                    <small>km/h</small>
                  </span>
                  <i>{t('chuteLabel')}</i>
                </div>
              )}
              {height !== null && (
                <div className="gc-stat gc-stat--height">
                  <span className="gc-stat-num">
                    <b>{fmtDecimal(height, lang)}</b>
                    <small>m</small>
                  </span>
                  <i>{t('cartaAltura')}</i>
                </div>
              )}
              {momento ? (
                <div className={`gc-stat gc-stat--moment${rare ? ' rare' : ''}`}>
                  <span className="gc-stat-num">
                    <b>{momento.carimbo}</b>
                  </span>
                  <i>{t(cellTipoChave(momento.chave))}</i>
                </div>
              ) : (
                <div className="gc-stat gc-stat--moment">
                  <span className="gc-stat-num">
                    <b>{ordinalDaCarreira(lang, matchGoalCount, t)}</b>
                  </span>
                  <i>{t('cartaNaPartida')}</i>
                </div>
              )}
              {act2 && dist !== null && (
                <div className="gc-stat gc-stat--distance">
                  <span className="gc-stat-num">
                    <b>{fmtDecimal(dist, lang)}</b>
                    <small>m</small>
                  </span>
                  <i>{t('cartaDistancia')}</i>
                </div>
              )}
            </div>
            <div className="gc-ribbon">
              <span className="gc-ord">{ribbonOrdinal}</span>
              <span className="gc-ord-t">
                <span>{ribbonLinha1}</span>
                <span>{t(ribbon.linha2)}</span>
              </span>
            </div>
            <div className="gc-sheen fx" aria-hidden="true" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** ARIA summary for the card as a whole (`role="img"`, same discipline as
 *  goal-mouth/shot-map's own aria-label below): screen readers get one sentence
 *  instead of walking every decorative layer (marquee, confetti, emblem). */
function ariaResumoDaCarta({
  t,
  lang,
  nickText,
  speed,
  height,
  dist,
  act2,
}: {
  t: (chave: string) => string;
  lang: string;
  nickText: string;
  speed: number | null;
  height: number | null;
  dist: number | null;
  act2: boolean;
}): string {
  const partes = [t('evGoal'), nickText];
  if (speed !== null) partes.push(`${speed} km/h`);
  if (height !== null) partes.push(`${fmtDecimal(height, lang)} m`);
  if (act2 && dist !== null) partes.push(`${fmtDecimal(dist, lang)} m`);
  return partes.join(', ');
}

/* ── central figure: dado real ─────────────────────────────────────────────
   Act 1: top-down map, shotFrom + dashed aim line to the attacked goal (+ height
   halo if aerial). Act 2 (impact arrived): the real path (shotPath) fades in and
   an entry panel (goalMouthPoint) slides in — the SAME <svg> tree the whole time,
   CSS toggles it via the ancestor's `.act2` class (`--dur-act`, reusing
   --dur-slower) so the transition happens IN PLACE, never a remount. Geometry
   comes straight from goalgeom.ts (goal.shotFrom/impact/via/team, already real
   arena units) — nothing here recomputes what that module already does. No data
   at all (checked by the caller, `hasFigure`) — nothing to draw, no empty box. */
const FIG_X = (p: { x: number }) => p.x;
const FIG_Y = (p: { y: number }) => -p.y;

function CardFigure({
  goal,
  teams,
  height,
  lang,
  t,
}: {
  goal: LastGoal;
  teams: TeamInfo[];
  height: number | null;
  lang: string;
  t: (chave: string) => string;
}) {
  const team = goal.team;
  const origin = goal.shotFrom ? shotMapPoint(goal.shotFrom, team) : null;
  const path = goal.impact ? shotPath({ shotFrom: goal.shotFrom, via: goal.via, impact: goal.impact, team }) : [];
  const mouth = goal.impact ? goalMouthPoint(goal.impact, team) : null;
  const viaFill = (viaTeam: number | null) => (viaTeam === null ? undefined : { fill: teamColor(teams, viaTeam, viaTeam === 1 ? ORANGE : BLUE) });
  const onRight = origin ? origin.x > 0 : true;
  const halo = height === null ? null : 320 + height * 105;
  const net: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let x = -670; x <= 670; x += 223) net.push({ x1: x, y1: 0, x2: x, y2: -643 });
  for (let z = -160; z >= -560; z -= 160) net.push({ x1: -893, y1: z, x2: 893, y2: z });

  return (
    <svg className="gc-fig" viewBox="0 0 1750 1200" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <g className="gc-f-move">
        <svg x={138} y={0} width={1474} height={1200} viewBox="-4300 -6150 8600 7000">
          {/* pitch outline: FIELD_HALF_X/FIELD_HALF_Y are the real arena bounds; the
              -4000/-2950 corner cut is pure crop styling (goalgeom.ts has no such
              constant — it's not game data, just how the corner reads at this crop). */}
          <path className="gc-f-pitch" d={`M-${FIELD_HALF_X} 900 V-4000 L-2950 -${FIELD_HALF_Y} H2950 L${FIELD_HALF_X} -4000 V900`} />
          <path className="gc-f-line" d={`M-${FIELD_HALF_X} 0 H${FIELD_HALF_X} M1000 0 A1000 1000 0 0 0 -1000 0`} />
          <rect className="gc-f-goal" x={-GOAL_HALF_WIDTH} y={-6000} width={GOAL_HALF_WIDTH * 2} height={880} />
          <line className="gc-f-mouth" x1={-GOAL_HALF_WIDTH} y1={-FIELD_HALF_Y} x2={GOAL_HALF_WIDTH} y2={-FIELD_HALF_Y} />
          {origin && (
            <g className="gc-f-a1">
              <line className="gc-f-aim" x1={FIG_X(origin)} y1={FIG_Y(origin)} x2={0} y2={-FIELD_HALF_Y} />
            </g>
          )}
          {origin && halo !== null && <circle className="gc-f-halo" cx={FIG_X(origin)} cy={FIG_Y(origin)} r={halo} />}
          {path.length > 0 && (
            <g className="gc-f-a2">
              <polyline className="gc-f-path" points={path.map((p) => `${FIG_X(p)},${FIG_Y(p)}`).join(' ')} />
              {path.slice(1, -1).map((p, i) => (
                <circle key={i} className="gc-f-via" style={viaFill(p.team)} cx={FIG_X(p)} cy={FIG_Y(p)} r={190} />
              ))}
              <circle className="gc-f-imp" cx={FIG_X(path[path.length - 1])} cy={FIG_Y(path[path.length - 1])} r={190} />
            </g>
          )}
          {origin && <circle className="gc-f-ball" cx={FIG_X(origin)} cy={FIG_Y(origin)} r={230} />}
          {origin && height !== null && halo !== null && (
            <text className="gc-f-lbl" x={FIG_X(origin) + (onRight ? -1 : 1) * (halo + 180)} y={FIG_Y(origin) + 250} textAnchor={onRight ? 'end' : 'start'}>
              <tspan className="v">{fmtDecimal(height, lang)}</tspan>
              <tspan className="u" dx={60}>
                m
              </tspan>
              <tspan className="k" x={FIG_X(origin) + (onRight ? -1 : 1) * (halo + 180)} dy={-760}>
                {t('cartaAltura')}
              </tspan>
            </text>
          )}
        </svg>
      </g>
      {mouth && (
        <g className="gc-f-a2">
          <g className="gc-f-panel">
            <text className="gc-f-panel-k" x={1300} y={540}>
              {t('cartaEntradaLabel')}
            </text>
            <svg x={1290} y={570} width={450} height={200} viewBox="-1050 -820 2100 930">
              <rect className="gc-m-back" x={-GOAL_HALF_WIDTH} y={-GOAL_HEIGHT} width={GOAL_HALF_WIDTH * 2} height={GOAL_HEIGHT} />
              <g className="gc-m-net">
                {net.map((n, i) => (
                  <line key={i} x1={n.x1} y1={n.y1} x2={n.x2} y2={n.y2} />
                ))}
              </g>
              <line className="gc-m-ground" x1={-1050} y1={0} x2={1050} y2={0} />
              <path className="gc-m-post" d={`M-${GOAL_HALF_WIDTH} 0 V-${GOAL_HEIGHT} H${GOAL_HALF_WIDTH} V0`} />
              <circle className="gc-m-ball" cx={mouth.x} cy={-mouth.z} r={BALL_RADIUS} />
            </svg>
          </g>
        </g>
      )}
    </svg>
  );
}

/* ── emblem: paneled ball + 12-point burst, a single color ─────────────
   Geometry ported from the mock, computed ONCE at module
   scope (pure trig, doesn't depend on any prop): the shape never changes, only
   --team (CSS) does. Reused for the card's header AND its flip-side back. */
function polar(angle: number, r: number): [number, number] {
  return [Math.cos(angle) * r, Math.sin(angle) * r];
}
// exported: Podium.tsx's trophy emblem
// reuses the SAME 12-point starburst behind the cup — never a 2nd geometry.
export function pointsStr(pts: [number, number][]): string {
  return pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ');
}
export function starPoints(n: number, rOut: number, rIn: number, rot: number, jag: number): [number, number][] {
  return Array.from({ length: n * 2 }, (_, i) => polar(rot + (i * Math.PI) / n, i % 2 ? rIn : i % 4 === 0 ? rOut : rOut * jag));
}
function pentagon(cx: number, cy: number, r: number, rot: number): [number, number][] {
  return Array.from({ length: 5 }, (_, k) => {
    const [x, y] = polar(rot + (k * 2 * Math.PI) / 5, r);
    return [cx + x, cy + y] as [number, number];
  });
}
function nearestSeg(a: [number, number][], b: [number, number][]): [[number, number], [number, number]] {
  let best: [[number, number], [number, number]] = [a[0], b[0]];
  let bestDist = Infinity;
  for (const u of a) {
    for (const v of b) {
      const d = Math.hypot(u[0] - v[0], u[1] - v[1]);
      if (d < bestDist) {
        bestDist = d;
        best = [u, v];
      }
    }
  }
  return best;
}
function segPath([x1, y1]: [number, number], [x2, y2]: [number, number]): string {
  return `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

const EMBLEM_UP = -Math.PI / 2;
// Truncated-icosahedron-flavored ball: a rim pentagon sits straight out from
// each core vertex (short seam between them); the seams fill the core-edge
// directions, closed by the rim link.
// exported (same reason as starPoints/pointsStr above): the trophy's starburst
// is the IDENTICAL shape, not a re-derived one.
export const EMBLEM_OUTER = pointsStr(starPoints(12, 44, 28, EMBLEM_UP - 0.12, 0.86));
export const EMBLEM_INNER = pointsStr(starPoints(12, 36, 25, EMBLEM_UP + Math.PI / 12, 0.88));
const EMBLEM_CORE = pentagon(0, 0, 8.2, EMBLEM_UP);
const EMBLEM_RIM = Array.from({ length: 5 }, (_, k) => {
  const angle = EMBLEM_UP + (k * 2 * Math.PI) / 5;
  const [cx, cy] = polar(angle, 23);
  return pentagon(cx, cy, 8, angle + Math.PI);
});
const EMBLEM_SEAMS =
  EMBLEM_CORE.map((c, k) => segPath(c, polar(EMBLEM_UP + (k * 2 * Math.PI) / 5, 15))).join('') +
  EMBLEM_RIM.map((pg, k) => segPath(...nearestSeg(pg, EMBLEM_RIM[(k + 1) % 5]))).join('');
const EMBLEM_CORE_STR = pointsStr(EMBLEM_CORE);
const EMBLEM_RIM_STR = EMBLEM_RIM.map(pointsStr);

function GoalEmblem() {
  const id = useId();
  return (
    <svg className="gc-emb" viewBox="-50 -50 100 100" aria-hidden="true">
      <g className="gc-emb-burst">
        <polygon className="gc-emb-b1" points={EMBLEM_OUTER} />
        <polygon className="gc-emb-b2" points={EMBLEM_INNER} />
      </g>
      <defs>
        <clipPath id={id}>
          <circle r={23.5} />
        </clipPath>
      </defs>
      <circle className="gc-emb-bb" r={25} />
      <g clipPath={`url(#${id})`}>
        {EMBLEM_RIM_STR.map((pg, i) => (
          <polygon key={i} className="gc-emb-pt" points={pg} />
        ))}
        <path className="gc-emb-sm" d={EMBLEM_SEAMS} />
      </g>
      <polygon className="gc-emb-pt" points={EMBLEM_CORE_STR} />
      <path className="gc-emb-gl" d="M-17 -13 A 21 21 0 0 1 -4 -21" />
    </svg>
  );
}

/* ── confetti: fixed seed (every replay and screenshot shows the
   same confetti), memoized per goal so it doesn't reshuffle on every re-render. */
const CONFETTI_COUNT = 30;
function confettiSeed(goalKey: string): { x: number; w: number; c: number; du: number; de: number; sx: number; r: number }[] {
  // ponytail: a tiny LCG, not crypto — determinism is the requirement, not randomness quality.
  let seed = 555;
  for (let i = 0; i < goalKey.length; i++) seed = (seed + goalKey.charCodeAt(i)) % 4294967296;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: CONFETTI_COUNT }, (_, i) => ({
    x: 30 + rnd() * 70,
    w: 0.7 + rnd() * 1,
    c: i % 4,
    du: 1.6 + rnd() * 0.8,
    de: 0.95 + rnd() * 0.5,
    sx: rnd() * 16 - 8,
    r: rnd() * 900 - 450,
  }));
}
// exported: Podium.tsx reuses the SAME confetti
// (hud.css's .gc-confetti/.gc-confetti-c0..3 classes are generic, not
// goal-specific by name) instead of a 2nd hand-rolled particle field.
export function Confetti({ goalKey }: { goalKey: string }) {
  const particles = useMemo(() => confettiSeed(goalKey), [goalKey]);
  return (
    <>
      {particles.map((p, i) => (
        <i
          key={i}
          className={`gc-confetti-c${p.c}`}
          style={{
            ['--x' as string]: `${p.x}cqw`,
            ['--w' as string]: `${p.w}cqw`,
            ['--du' as string]: `${p.du}s`,
            ['--de' as string]: `${p.de}s`,
            ['--sx' as string]: `${p.sx}cqw`,
            ['--r' as string]: `${p.r}deg`,
          }}
        />
      ))}
    </>
  );
}

/* ── nick: one line, always. Shrinks to fit by exact measured ratio
   (goalCard.ts#nickFitScale), floors at 50%, CSS's ellipsis takes over below
   that. Re-measures at scale 1 first (a stale smaller scale from the PREVIOUS
   nick would otherwise pollute the measurement) — same reset-then-measure the
   mock does. jsdom has no real layout (clientWidth/scrollWidth are
   both 0), so tests see scale 1 — nickFitScale's own guard covers that. */
export function useNickFit(
  text: string,
  goalKey: string,
): { ref: React.RefObject<HTMLElement | null>; wrapRef: React.RefObject<HTMLDivElement | null>; scale: number; text: string } {
  const ref = useRef<HTMLElement | null>(null);
  // Observes the WRAPPER (.gc-name — a stable
  // width, driven by the card's own cqw layout), never the nick <b> itself.
  // The nick's OWN box changes every time measure() runs (that's the whole
  // point of --nick-scale) — a self-observing ResizeObserver would refire on
  // its own output.
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--nick-scale', '1');
    const s = nickFitScale(el.clientWidth, el.scrollWidth);
    // Write the DOM var directly, don't rely solely on
    // the `setScale` re-render. `ResizeObserver.observe()` fires its callback
    // once immediately (every real implementation), and `document.fonts.ready`
    // is usually already resolved by the time this runs — so THIS remeasure
    // recomputes the SAME `s` the state already holds. React's `Object.is`
    // bail-out then skips the render, and the line above (reset to '1', to get
    // an accurate baseline width) is the last thing that ever touched the
    // DOM — every long nick got stuck at scale 1 with ellipsis, live, 100% of
    // the time (confirmed: jsdom has no ResizeObserver, so no test caught it).
    el.style.setProperty('--nick-scale', String(s));
    setScale(s);
  }, []);
  useLayoutEffect(() => {
    measure();
  }, [text, goalKey, measure]);
  // The first measurement can land BEFORE the embedded
  // Rajdhani finishes loading (fallback font's glyph widths differ) — and the
  // card scales entirely via container query units (cqw), so a source resize
  // in OBS (or the browser window) changes the real box without any `text`/
  // `goalKey` change to re-trigger the effect above. Re-measure on both.
  useEffect(() => {
    document.fonts?.ready?.then(measure).catch(() => {});
    const node = wrapRef.current;
    if (typeof ResizeObserver === 'undefined' || !node) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(node);
    return () => ro.disconnect();
  }, [measure]);
  return { ref, wrapRef, scale, text };
}

/* ── animated rating chip ───────────────────────────────────────
   Freezes the "before" once per goal and counts up in 0.1 steps to the "after"
   (goalChip.ts, pure logic tested in isolation). Scorer and assister share the
   SAME track (useGoalCountTick returns a single, shared `tick` — requirement:
   "synchronized motion", never two loose timers). UNCHANGED from the pre-carta
   screen on purpose: this chip is fully tested (GoalReplay.momento.test.tsx) and
   the card only repositions it, never re-implements it. */

/** `prefers-reduced-motion`: read once (it's not a preference that changes mid
 *  goal screen) — "no counting and no fade" is a JS-side decision
 *  here because the count itself is step-by-step (setInterval), not pure CSS
 *  like the rest of the HUD; --dur-continuous alone (which collapses under the
 *  media query) wouldn't be enough to cut the intermediate frames entirely. */
function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** Duration of each 0.1 step — read from --dur-continuous ("no new magic
 *  number"). The 500ms fallback is the token's own default value
 *  (tokens.css), only for environments with no CSSOM (SSR/tests). */
function continuousStepMs(): number {
  if (typeof document === 'undefined') return 500;
  const sec = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur-continuous'));
  return Number.isFinite(sec) && sec > 0 ? sec * 1000 : 500;
}

// useFxLevelOff lives in anim.ts — MomentBoard.tsx's rare card
// needs the SAME read, not a second copy.

/** `tick` for the shared track: 0 at the moment of the goal, +1 each step until
 *  the timer shuts itself off on unmount/goal change (no need to stop it
 *  before that — ratingAtTick locks itself at the final value, see goalChip.ts).
 *  Reduced-motion starts (and stays) at Infinity: no intermediate tick ever runs.
 *  `maxTick` (default `Infinity`, i.e. "never stop early" — GoalReplay's own
 *  usage doesn't pass it, so its behavior is byte-for-byte unchanged): the goal
 *  screen is always short-lived (a few seconds before the next phase replaces
 *  it), so an interval that outlives the count never mattered there. The podium
 *  can sit on screen for MINUTES — its own caller
 *  (Podium.tsx's session strip) passes the real max delta it needs, and the
 *  interval clears itself the instant it's reached, instead of ticking forever
 *  at ~500ms for no one. */
// exported: Podium.tsx's session strip reuses the
// SAME tick generator (reduced-motion → stays at Infinity, else +1 per
// --dur-continuous step) for its before→after count-up — one counting
// mechanism, not two.
export function useGoalCountTick(goalKey: string, maxTick = Infinity): number {
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [tick, setTick] = useState(() => (reduced ? Infinity : 0));
  useEffect(() => {
    if (reduced) return;
    setTick(0);
    if (maxTick <= 0) return;
    const stepMs = continuousStepMs();
    const id = setInterval(() => {
      setTick((n) => {
        const next = n + 1;
        if (next >= maxTick) clearInterval(id);
        return next;
      });
    }, stepMs);
    return () => clearInterval(id);
  }, [goalKey, reduced, maxTick]);
  return tick;
}

function GoalRatingChip({ before, after, tick }: { before: number | null; after: number | null; tick: number }) {
  const { t } = useT();
  if (after === null) return null; // no rating, no chip — NEVER "—"
  const value = ratingAtTick(before, after, tick);
  const delta = goalDelta(before, after);
  const counting = value !== after;
  // .gr-nota-stack (top of the card's weight hierarchy):
  // ONE wrapper in a column — chip on top, delta below.
  return (
    <div className="gr-nota-stack">
      <span className={`pcard-rating gr-rating-chip tier-${ratingTier(value)}${counting ? ' glow' : ''}`}>
        <span className="pcard-rating-label">{t('statfeedScoreLabel')}</span>
        <b className="pcard-rating-val">{fmtNota(value)}</b>
      </span>
      {/* golden "+0.5" (only with delta > 0 — no badge on an own goal or a goal
          that doesn't move the rating). Rating and delta use a DOT in any
          language (fmtNota) — a comma was seen here once, the bug this guards against. */}
      {delta !== null && <span className="gr-delta">+{fmtNota(delta)}</span>}
    </div>
  );
}
