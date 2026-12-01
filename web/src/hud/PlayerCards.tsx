// web/src/hud/PlayerCards.tsx
// Cards ranked by Score (FLIP). Layout in labeled columns: identity
// line (platform + name + highlight) + stat columns (caps label over the value
// with an icon, decreasing weights) + big POINTS on the right. Segmented boost only
// for my team; DEMOLISHED badge on opponents. Scales with card height via clamp().
import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import type { HudPlayer, TeamInfo } from './state';
import { platformOf, ratingTier, teamColor } from './format';
import { Icon } from './icons';
import { useTween, useFlipContainer } from './anim';
import { useT } from '../i18n';
import { isMe as isMeRow } from './ownerMe';

const BLUE = '#1878e8';
const ORANGE = '#f2842c';
const teamFallback = (team: number | undefined) => (team === 1 ? ORANGE : BLUE);

// stat columns, in decreasing visual-weight order (goals > assists/saves > the rest).
// `label` is an i18n KEY, not ready-made text — StatCol calls t(label).
const STATS: { key: keyof HudPlayer; label: string; icon: string; cls: string; weight: 'hi' | 'mid' | 'lo' }[] = [
  { key: 'goals', label: 'gols', icon: 'goal', cls: 'st-goals', weight: 'hi' },
  { key: 'assists', label: 'statAssist', icon: 'assist', cls: 'st-assists', weight: 'mid' },
  { key: 'saves', label: 'defesas', icon: 'save', cls: 'st-saves', weight: 'mid' },
  { key: 'shots', label: 'statChutes', icon: 'shot', cls: 'st-shots', weight: 'lo' },
  { key: 'touches', label: 'toques', icon: 'touch', cls: 'st-touches', weight: 'lo' },
  { key: 'demos', label: 'statDemol', icon: 'demo', cls: 'st-demos', weight: 'lo' },
];

function StatCol({ label, icon, value, cls, weight }: { label: string; icon: string; value: number; cls: string; weight: string }) {
  const { t } = useT();
  return (
    // data-zero: a stat that hasn't happened yet is context, not news — CSS demotes it
    <div className={`stat-col ${cls}`} data-stat={cls.replace('st-', '')} data-weight={weight} data-zero={value === 0 || undefined}>
      <span className="sc-label">{t(label)}</span>
      <span className="sc-val">
        <Icon name={icon} className="sc-icon" />
        <b>{value}</b>
      </span>
    </div>
  );
}

function BoostCell({ boost, boosting }: { boost: number; boosting: boolean }) {
  const { t } = useT();
  const shown = useTween(boost);
  const prev = useRef(boost);
  const cellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // "1UP": pulses green when full (crosses into 100)
    if (boost >= 100 && prev.current < 100 && cellRef.current) {
      cellRef.current.classList.remove('oneup');
      void cellRef.current.offsetWidth; // restarts the animation
      cellRef.current.classList.add('oneup');
    }
    prev.current = boost;
  }, [boost]);

  const rounded = Math.round(shown);
  const filled = Math.round(shown / 10); // 0..10 blocks
  return (
    <div ref={cellRef} className={`pcard-boost ${boosting ? 'ember' : ''}`}>
      <span className="boost-label">{t('boostLabel')}</span>
      <span className="boost-segs">
        {Array.from({ length: 10 }, (_, i) => (
          <i key={i} className={i < filled ? 'on' : ''} />
        ))}
      </span>
      <b>{rounded}</b>
    </div>
  );
}

// ── card density ──
// The card has three sizes and picks one from the height ONE card really gets (never from the player count: a 2v2 with the
// loss-streak banner and the kickoff widget is as short as a 3v3). `full` is the stylesheet as it always was and has NO
// attribute; `compact` and `strip` are `data-density` on .pcards, which hud.css scopes every rule to.
// These are the numbers hud.css shares: the screen-height ramp is the one `--pc-room` uses, the 8px is the column gap and
// the 351px is the estimate it falls back to (`100vh - 351px`) until a column height is measured. hudCss and the density
// tests read the stylesheet and fail if they drift apart.
export const CARD_LAYOUT = {
  rampStart: 720, // px of screen height where the ramp starts
  rampSlope: 0.075, // px of room per px of screen height above that
  rampMax: 35, // px: the ramp's ceiling
  columnGap: 8, // px between two cards
  estimateRest: 351, // px of the live screen that is not the card column
  fullBase: 79, // a card with the boost row needs 77px + the ramp, plus 2px of margin
  compactBase: 60, // the compact card holds while its body stays near 82% of the full one
  compactSlope: 0.8, // share of the ramp the compact threshold follows
} as const;

export type CardDensity = 'full' | 'compact' | 'strip';

/** The screen-height ramp the cards' value fonts and breathing room already follow (px, 0..35). */
export const roomRamp = (viewportHeight: number): number =>
  Math.min(CARD_LAYOUT.rampMax, Math.max(0, (viewportHeight - CARD_LAYOUT.rampStart) * CARD_LAYOUT.rampSlope));

/** Height of ONE card for a column of this height holding `count` cards. */
export const cardHeight = (columnHeight: number, count: number): number => {
  const n = Math.max(1, count);
  return (columnHeight - CARD_LAYOUT.columnGap * (n - 1)) / n;
};

/** The column height the stylesheet assumes before it is measured (the default live screen). */
export const estimatedColumnHeight = (viewportHeight: number): number => viewportHeight - CARD_LAYOUT.estimateRest;

/** Pure rule: which size a card of height `cardH` takes on a screen `viewportHeight` tall. */
export function density(cardH: number, viewportHeight: number): CardDensity {
  const ramp = roomRamp(viewportHeight);
  if (cardH >= CARD_LAYOUT.fullBase + ramp) return 'full';
  if (cardH >= CARD_LAYOUT.compactBase + CARD_LAYOUT.compactSlope * ramp) return 'compact';
  return 'strip';
}

interface CardProps {
  p: HudPlayer;
  me: boolean;
  recurring: boolean;
  showBoost: boolean;
  color: string;
}

const PlayerCard = memo(function PlayerCard({ p, me, recurring, showBoost, color }: CardProps) {
  const { t } = useT();
  const score = useTween(p.score);
  return (
    <div
      data-flip-key={p.primaryId ?? p.name}
      data-team={p.team}
      data-me={me ? true : undefined}
      className={`pcard ${me ? 'me' : ''} ${p.bDemolished ? 'demolished' : ''}`}
      style={{ ['--team' as string]: color }}
    >
      <span className="pcard-edge" />
      <div className="pcard-id">
        {me && <span className="me-star">★</span>}
        {p.primaryId && <Icon name={platformOf(p.primaryId)} className="platform-icon" />}
        <span className="pcard-name">{p.name ?? '—'}</span>
        {recurring && !me && (
          <span className="recurring-icon" title={t('jaCruzouCaminho')}>
            <Icon name="eye" />
          </span>
        )}
        {p.bDemolished && (
          <span className="demo-badge">
            <Icon name="skull" /> <span className="demo-text">{t('demolido')}{p.attacker ? ` · ${p.attacker}` : ''}</span>
          </span>
        )}
      </div>
      <div className="pcard-main">
        <div className="pcard-cols">
          {STATS.map((s) => (
            <StatCol key={s.key} label={s.label} icon={s.icon} value={p[s.key] as number} cls={s.cls} weight={s.weight} />
          ))}
        </div>
        <div className="pcard-points">
          <span className="pcard-points-label">{t('pontosLabel')}</span>
          <span className="pcard-score">{Math.round(score)}</span>
        </div>
        {p.rating != null && (
          <div className={`pcard-rating tier-${ratingTier(p.rating)}`}>
            <span className="pcard-rating-label">{t('statfeedScoreLabel')}</span>
            <span className="pcard-rating-val">{p.rating.toFixed(1)}</span>
          </div>
        )}
      </div>
      {showBoost && p.boost !== null && <BoostCell boost={p.boost} boosting={p.bBoosting} />}
    </div>
  );
});

export function PlayerCards({
  players,
  teams,
  mePrimaryId,
  meName,
  recurring,
}: {
  players: HudPlayer[];
  teams: TeamInfo[];
  mePrimaryId: string | null;
  meName: string | null;
  recurring: Set<string>;
}) {
  const flipRef = useFlipContainer<HTMLDivElement>();
  // The CSS sizes the cards' breathing room from the column's height, which is NOT a constant: the tilt banner, the
  // "which player are you" banner, the kickoff widget and the session-panel hero all shrink it. So the real height is
  // measured and handed to the CSS as --pcards-h (px); hud.css falls back to its 100vh - 351px estimate until this runs
  // (first frame) and where there is no layout. The write goes straight to the element (no React state) so it lands in the
  // same frame as the resize, and only when the HEIGHT changed: the observer also fires on width-only changes, and a
  // repeated write could make Chromium report "ResizeObserver loop completed with undelivered notifications". The HEIGHT
  // of the column never depends on the cards' contents (they are min-height: 0 and clip), so writing it cannot loop.
  // Without ResizeObserver (old CEF) it measures once, at mount.
  // The same measurement also picks the card size (density()): the height of ONE card is the column minus its gaps over the
  // player count, so the attribute is re-evaluated when the column resizes, when the screen does and when the count changes
  // (a second effect, below, so the observer is not rebuilt on every count). It is written only when it changes, and straight
  // to the element like --pcards-h. The `100vh - 351px` estimate is only a RESERVE for when there is no measure (height 0:
  // a host without layout). A browser measures in this layout phase, before the first paint, so there the estimate branch does
  // not run; and the estimate is the DEFAULT live screen's column only: with the profile question, a banner or the kickoff
  // widget on screen it can give another size than the measure (2v2 at 720p, 3v3 and 4v4 at 1080p with the question), which
  // is why the measure always wins.
  // A size change cannot loop (the column's HEIGHT does not depend on the cards), but it can change the column's WIDTH, which is
  // content-driven: when the nicks are so wide that the column's width follows the card layout (measured: a roster of 32-letter
  // nicks, full <-> compact at 720p), Chromium reports "ResizeObserver loop completed with undelivered notifications" once per
  // crossing. It is the browser telling that the width notification was delivered a frame later; the second run finds nothing to
  // write, and nothing on screen is late. Real-length nicks do not produce it (measured at 720p and 1080p).
  const count = Math.max(1, players.length);
  const countRef = useRef(count);
  const evaluateRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const el = flipRef.current;
    if (!el) return;
    let last = 0;
    const apply = () => {
      const h = el.offsetHeight;
      if (h > 0 && h !== last) {
        last = h;
        el.style.setProperty('--pcards-h', `${h}px`);
      }
      const vh = window.innerHeight;
      const next = density(cardHeight(h > 0 ? h : estimatedColumnHeight(vh), countRef.current), vh);
      const current = el.getAttribute('data-density') ?? 'full';
      if (next !== current) {
        if (next === 'full') el.removeAttribute('data-density');
        else el.setAttribute('data-density', next);
      }
    };
    evaluateRef.current = apply;
    apply();
    window.addEventListener('resize', apply);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', apply);
    };
  }, [flipRef]);
  useLayoutEffect(() => {
    // a new count is handed to the evaluation here, not during render (a render may be discarded)
    countRef.current = count;
    evaluateRef.current();
  }, [count]);
  const ranked = [...players].sort((a, b) => b.score - a.score);
  const myTeam = players.find((p) => isMeRow(p, { primaryId: mePrimaryId, name: meName }))?.team;

  return (
    <div className="pcards" ref={flipRef} style={{ ['--pc-n' as string]: Math.max(1, players.length) }}>
      {ranked.map((p) => (
        <PlayerCard
          key={p.primaryId ?? p.name}
          p={p}
          me={isMeRow(p, { primaryId: mePrimaryId, name: meName })}
          recurring={p.primaryId != null && recurring.has(p.primaryId)}
          showBoost={p.team === myTeam}
          color={teamColor(teams, p.team, teamFallback(p.team))}
        />
      ))}
    </div>
  );
}

