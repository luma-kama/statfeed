// web/src/hud/TopScorers.tsx
// "GOALS" top-scorers panel: at the top of the right column, above the moment
// board. One row per player with a goal — edge in the team color, rank, name, minute
// of the last goal and a chip with the count. Sorted by count desc. Derived on the
// client: count from players[].goals + minute of the last Goal in state.timeline.
import type { FeedItem, HudPlayer, TeamInfo } from './state';
import { fmtClock, teamColor } from './format';
import { useT } from '../i18n';

const BLUE = '#1878e8';
const ORANGE = '#f2842c';
const fallbackColor = (t: number | undefined) => (t === 1 ? ORANGE : BLUE);

export interface Scorer {
  name: string;
  team: number | undefined;
  goals: number;
  lastGoalTime: number | null; // TimeSeconds of the last goal (null if there's no timeline event)
}

/** Top scorers sorted by goals desc; minute of the last goal comes from the timeline. */
export function topScorers(players: HudPlayer[], timeline: FeedItem[]): Scorer[] {
  const lastGoal = new Map<string, number | null>();
  for (const f of timeline) {
    if (f.eventType === 'Goal' && f.playerName) lastGoal.set(f.playerName, f.gameTime); // chronological → the last one wins
  }
  return players
    .filter((p) => p.goals > 0)
    .map((p) => ({
      name: p.name ?? '—',
      team: p.team,
      goals: p.goals,
      lastGoalTime: p.name != null ? lastGoal.get(p.name) ?? null : null,
    }))
    .sort((a, b) => b.goals - a.goals);
}

export function TopScorers({ players, timeline, teams }: { players: HudPlayer[]; timeline: FeedItem[]; teams: TeamInfo[] }) {
  const { t } = useT();
  const scorers = topScorers(players, timeline);
  if (scorers.length === 0) return null; // no goals → panel disappears, the moment board fills in

  return (
    <div className="topscorers">
      <div className="label">{t('gols')}</div>
      <ol className="ts-rows">
        {scorers.map((s, i) => (
          <li key={s.name} style={{ ['--team' as string]: teamColor(teams, s.team, fallbackColor(s.team)) }}>
            <span className="ts-pos">{i + 1}</span>
            <span className="ts-name">{s.name}</span>
            {s.lastGoalTime != null && <span className="ts-min">{fmtClock(s.lastGoalTime)}</span>}
            <span className="ts-count">{s.goals}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
