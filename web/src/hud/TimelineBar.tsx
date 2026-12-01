// web/src/hud/TimelineBar.tsx
// Timeline as a positional RULER in TWO LANES per team: blue above the axis,
// orange below — readable from a distance, no hover dependency (the HUD lives on a TV).
// Goal = expanded pin with the RUNNING SCORE ("2–1"; the progression is the narrative)
// + name; other events = compact pin; the tooltip is a bonus for whoever has a mouse.
// The amber playhead marks the current time and the elapsed stretch lights up the axis.
// Overtime becomes a segment appended on the right.
import type { FeedItem, TeamInfo } from './state';
import {
  clusterTimeline,
  filterCenterClearView,
  placeMarks,
  minuteTicks,
  scoreProgression,
  clockPos,
  type Mark,
  type PlacedMark,
} from './timeline';
import { metaFor } from './events';
import { Icon } from './icons';
import { fmtClock, kmh, teamColor } from './format';
import { useT } from '../i18n';

const BLUE = '#1878e8';
const ORANGE = '#f2842c';
const fallbackColor = (t: number | null) => (t === 1 ? ORANGE : BLUE);

export function Timeline({
  timeline,
  teams,
  clockMax,
  clock,
  viewCenterClear = true,
  onToggleView,
}: {
  timeline: FeedItem[];
  teams: TeamInfo[];
  clockMax: number | null;
  clock: number | null;
  // VIEW toggle: CENTER+CLEAR disappear from the ruler when false —
  // `timeline` (state.timeline) doesn't change, only what enters the clustering.
  // A missing `onToggleView` (e.g. GoalReplay, which doesn't use <Timeline>) hides the
  // pill — offering a toggle with no state owner doesn't make sense.
  viewCenterClear?: boolean;
  onToggleView?: () => void;
}) {
  const { t } = useT();
  const marks = clusterTimeline(filterCenterClearView(timeline, viewCenterClear));
  const scores = scoreProgression(marks);
  // one lane per team (team null falls into the top one, same as the color fallback):
  // collision lanes are computed PER lane — opposing teams never overlap
  const top = placeMarks(marks.filter((m) => m.team !== 1), clockMax);
  const bottom = placeMarks(marks.filter((m) => m.team === 1), clockMax);
  const ot = [...top.ot, ...bottom.ot].sort((a, b) => a.wallClock - b.wallClock);
  const ticks = minuteTicks(clockMax);
  const now = clockPos(clock, clockMax);
  const empty = top.reg.length === 0 && bottom.reg.length === 0 && ot.length === 0;

  return (
    <div className="timeline">
      <span className="label tl-label">{t('linhaDoTempo')}</span>
      {onToggleView && (
        <button
          type="button"
          className={`tl-view-toggle ${viewCenterClear ? 'active' : ''}`}
          onClick={onToggleView}
          aria-pressed={viewCenterClear}
          title={t('viewCenterClearLabel')}
        >
          <i className="tl-view-dot" aria-hidden="true" />
          {t('viewCenterClearLabel')}
        </button>
      )}
      <div className="tl-reg">
        <i className="tl-zone top" style={{ ['--team' as string]: teamColor(teams, 0, BLUE) }} />
        <i className="tl-zone bottom" style={{ ['--team' as string]: teamColor(teams, 1, ORANGE) }} />
        <div className="tl-axis" />
        {now !== null && <div className="tl-elapsed" style={{ width: `${now}%` }} />}
        {now !== null && <div className="tl-now" style={{ left: `${now}%` }} />}
        {ticks.map((tk) => (
          <span key={tk.label} className="tl-tick" style={{ left: `${tk.pos}%` }}>
            {tk.label}
          </span>
        ))}
        {empty && <div className="tl-empty">{t('timelineVazia')}</div>}
        {top.reg.map((m, i) => (
          <TimelinePin key={`t${m.wallClock}-${i}`} m={m} teams={teams} pos={m.pos} lane={m.lane} side="top" score={scores.get(m.wallClock)} />
        ))}
        {bottom.reg.map((m, i) => (
          <TimelinePin key={`b${m.wallClock}-${i}`} m={m} teams={teams} pos={m.pos} lane={m.lane} side="bottom" score={scores.get(m.wallClock)} />
        ))}
      </div>
      {ot.length > 0 && (
        <div className="tl-ot">
          <span className="tl-ot-label">{t('otLabel')}</span>
          {ot.map((m, i) => (
            <TimelinePin key={`ot-${m.wallClock}-${i}`} m={m} teams={teams} pos={null} lane={0} side="bottom" score={scores.get(m.wallClock)} />
          ))}
        </div>
      )}
    </div>
  );
}

function TimelinePin({
  m,
  teams,
  pos,
  lane,
  side,
  score,
}: {
  m: Mark | PlacedMark;
  teams: TeamInfo[];
  pos: number | null;
  lane: 0 | 1;
  side: 'top' | 'bottom';
  score: [number, number] | undefined;
}) {
  const { t } = useT();
  const meta = metaFor(m.eventType);
  const color = teamColor(teams, m.team ?? undefined, fallbackColor(m.team));
  const goal = m.eventType === 'Goal';
  const speed = kmh(m.goalSpeed);
  const style: Record<string, string> = { ['--team']: color };
  if (pos !== null) style.left = `${pos}%`;

  return (
    <div className={`tl-pin ${goal ? 'goal' : ''}`} data-side={side} data-lane={lane} style={style}>
      <span className="tl-dot">
        <Icon name={meta.icon} className="tl-ic" />
        {m.badges.length > 0 && (
          <span className="tl-flavor">
            <Icon name={metaFor(m.badges[0]).icon} />
          </span>
        )}
      </span>
      {goal && (
        <span className="tl-goalinfo">
          {score && (
            <em className="tl-gscore">
              {score[0]}–{score[1]}
            </em>
          )}
          <b>{m.playerName ?? '—'}</b>
        </span>
      )}
      <span className="tl-tip" role="tooltip">
        <b>{t(meta.label)}</b>
        <span>{m.playerName ?? '—'}</span>
        <span>
          {fmtClock(m.gameTime)}
          {goal && speed !== null ? ` · ${speed} km/h` : ''}
        </span>
      </span>
    </div>
  );
}
