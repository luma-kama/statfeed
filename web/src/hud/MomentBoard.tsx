// web/src/hud/MomentBoard.tsx
import { useEffect, useRef, useState } from 'react';
import type { FeedItem, HudPhase, HudPlayer, LastGoal, TeamInfo } from './state';
import { metaFor } from './events';
import { Icon } from './icons';
import { goalAssister, goalBadges } from './correlation';
import { goalRarityContext, isRareGoal } from './goalCard';
import { momentoDoGol } from './goalMoment';
import { eligibleTables, POOL, type TableView } from './tables';
import { kmh, teamColor } from './format';
import { useFxLevelOff } from './anim';
import { t, useT } from '../i18n';

const BLUE = '#1878e8';
const ORANGE = '#f2842c';
const fallbackColor = (t: number | undefined) => (t === 1 ? ORANGE : BLUE);

// Only the identity of the current moment + when it opened — `badges`/
// `assister`/`rare`/`dur` are NEVER stored:
// they're derived fresh on every render from the LATEST
// `feed`/`matchGoals` props, below. A companion flavor event (e.g. "HatTrick")
// correlates to a Goal within a short window but can arrive a few hundred ms
// AFTER it (events.ts's own `card: false` on HatTrick means it never opens
// its OWN moment) — storing `rare` at creation time froze it at whatever the
// board knew in that first instant, so a hat-trick's badge landing slightly
// late never promoted the already-open Goal moment to rare, and its 5s timer
// never grew into the rare 8s. Deriving on every render fixes both: the
// glow/foil appears the moment `badges` includes it, and the expiry effect
// (below) recomputes its target from the SAME `moment.at` anchor with the
// freshly-derived `dur`.
interface Moment {
  item: FeedItem;
  at: number;
}

/**
 * Rarity of a GOAL moment on the LIVE board — the SAME rule/source as the
 * Carta do lance (`isRareGoal`/`goalRarityContext`, goalCard.ts), never a
 * criterion of its own. `matchGoals` (`state.matchGoals`, `LastGoal[]`) is the
 * FULL, uncapped match history: counting goals from `feed`, which state.ts
 * caps at 12 items, would turn a 4th goal into a false hat-trick in a match
 * long enough to drop the scorer's 1st goal off the feed (and could cost the
 * 3rd one its own). `speedRecord`/`distRecord` live on `LastGoal`, never on
 * `FeedItem`, and arrive on the goal's FIRST event (server/src/recorder.ts),
 * not with the echo.
 */
export function isRareGoalMoment(item: FeedItem, matchGoals: LastGoal[], badges: string[]): boolean {
  const momento = momentoDoGol({ diffAntes: item.diffAntes, gameTime: item.gameTime, overtime: item.overtime, esteveAtras: item.esteveAtras, leverage: item.leverage });
  return isRareGoal({ momentChave: momento?.chave ?? null, ...goalRarityContext({ playerName: item.playerName, wallClock: item.wallClock }, matchGoals, badges) });
}

export function MomentBoard({
  feed,
  players,
  phase,
  possession,
  ballSpeed,
  teams,
  myTeam,
  matchGoals,
  showCenterClear = true,
}: {
  feed: FeedItem[];
  players: HudPlayer[];
  phase: HudPhase;
  possession: [number, number];
  ballSpeed: number | null;
  teams: TeamInfo[];
  myTeam: number | undefined;
  // FULL match goal history (state.matchGoals) — the rarity source-of-truth,
  // see isRareGoalMoment's own comment (never the capped `feed`).
  matchGoals: LastGoal[];
  // VIEW toggle: pulls 'clears'/'centers' out of the table rotation
  // without touching eventCounts — default true preserves the usual behavior.
  showCenterClear?: boolean;
}) {
  const [moment, setMoment] = useState<Moment | null>(null);
  const [table, setTable] = useState<TableView | null>(null);
  const lastWall = useRef(0);
  const playersRef = useRef(players);
  playersRef.current = players;
  const myTeamRef = useRef(myTeam);
  myTeamRef.current = myTeam;
  // ref (same idiom as playersRef/myTeamRef above): the toggle must not
  // reset the 8s rotation timer when state changes mid-table.
  const showCenterClearRef = useRef(showCenterClear);
  showCenterClearRef.current = showCenterClear;
  const prevKey = useRef<string | null>(null);

  // new event with a card → opens/swaps the moment card (hard cut). Only the
  // IDENTITY is stored — badges/assister/rare/dur are derived below, fresh,
  // on every render (see the `Moment` interface's own comment).
  useEffect(() => {
    const f = feed[0];
    if (!f || f.wallClock === lastWall.current) return;
    lastWall.current = f.wallClock;
    const meta = metaFor(f.eventType);
    if (!meta.card) return;
    setMoment({ item: f, at: Date.now() });
  }, [feed]);

  // Derived EVERY render from the LATEST feed/matchGoals — a companion badge (HatTrick) or the goal's own history entry can
  // change AFTER the moment was created; recomputing here (not storing at
  // creation) is what lets the card promote to rare, and its expiry effect
  // (right below) extend its countdown, once that data lands.
  const isGoalMoment = moment?.item.eventType === 'Goal';
  // Ratchet: `feed` is capped at 12 entries, so the companion
  // events can scroll OUT while the card is still open. What was already seen
  // for THIS goal is remembered (union, never shrinks) so the rarity and the
  // assist line don't fall back mid-card. Reset whenever the goal changes.
  const seen = useRef<{ key: number; badges: string[]; assister: string | null }>({ key: -1, badges: [], assister: null });
  let badges: string[] = [];
  let assister: string | null = null;
  if (moment && isGoalMoment) {
    if (seen.current.key !== moment.item.wallClock) seen.current = { key: moment.item.wallClock, badges: [], assister: null };
    seen.current.badges = [...new Set([...seen.current.badges, ...goalBadges(moment.item, feed)])];
    seen.current.assister = goalAssister(moment.item, feed) ?? seen.current.assister;
    badges = seen.current.badges;
    assister = seen.current.assister;
  }
  const rare = moment ? (isGoalMoment ? isRareGoalMoment(moment.item, matchGoals, badges) : !!metaFor(moment.item.eventType).rare) : false;
  const dur = rare ? 8000 : 5000;

  // expires the card (holds the goal card while the replay is running).
  // Depends on `dur`: if rarity flips true after creation, this effect
  // re-runs and recomputes the target from the SAME `moment.at` anchor with
  // the NEW (longer) duration — the countdown genuinely extends, not just
  // the visual class.
  useEffect(() => {
    if (!moment) return;
    if (phase === 'goal_replay' && moment.item.eventType === 'Goal') return;
    const t = setTimeout(() => setMoment(null), Math.max(0, moment.at + dur - Date.now()));
    return () => clearTimeout(t);
  }, [moment, phase, dur]);

  // table rotation when there's no moment (reads players/myTeam via ref so it doesn't reset the timer)
  useEffect(() => {
    if (moment) {
      setTable(null);
      return;
    }
    const pick = () => {
      const opts = eligibleTables(playersRef.current, POOL, prevKey.current, myTeamRef.current, showCenterClearRef.current);
      if (!opts.length) {
        setTable(null);
        return;
      }
      const choice = opts[Math.floor(Math.random() * opts.length)];
      prevKey.current = choice.key;
      setTable(choice);
    };
    pick();
    const iv = setInterval(pick, 8000);
    return () => clearInterval(iv);
  }, [moment]);

  if (moment) return <MomentCard item={moment.item} badges={badges} assister={assister} rare={rare} players={players} teams={teams} />;
  if (table) return <RotatingTable table={table} teams={teams} />;
  return <FallbackPanel possession={possession} ballSpeed={ballSpeed} teams={teams} />;
}

function MomentCard({
  item,
  badges,
  assister,
  rare,
  players,
  teams,
}: {
  item: FeedItem;
  badges: string[];
  assister: string | null;
  rare: boolean;
  players: HudPlayer[];
  teams: TeamInfo[];
}) {
  const { lang, t: tt } = useT();
  const meta = metaFor(item.eventType);
  const color = teamColor(teams, item.team ?? undefined, fallbackColor(item.team ?? undefined));
  const isGoal = item.eventType === 'Goal';
  const isCrossbar = item.eventType === 'CrossbarHit';
  const ctx = contextLine(item, players, lang);
  const speed = kmh(isCrossbar ? item.ballSpeed : item.goalSpeed);
  // side is a shadow stat: it doesn't weigh the rating, just context for the card —
  // offensive is easy credit (a real chance hitting the opponent's post).
  const sideLabel = isCrossbar && item.side ? tt(item.side === 'offensive' ? 'traveOfensiva' : 'traveDefensiva') : null;
  // --fx-level: 0 kills the rare pulse too — hud.css's `.moment.rare.fx-off { animation: none; }`.
  const fxOff = useFxLevelOff();
  return (
    <div className={`moment ${rare ? 'rare' : ''} ${fxOff ? 'fx-off' : ''}`} key={item.wallClock} style={{ ['--team' as string]: color }}>
      <div className="moment-title">{tt(meta.label)}</div>
      <Icon name={meta.icon} className="moment-icon" />
      <div className="moment-who">{item.playerName ?? '—'}</div>
      {(isGoal || isCrossbar) && speed !== null && <div className="moment-speed">{speed} km/h</div>}
      {sideLabel && <div className="moment-ctx">{sideLabel}</div>}
      {isGoal && assister && <div className="moment-assist">{tt('assistMin')} · {assister}</div>}
      {badges.length > 0 && (
        <div className="moment-badges">
          {badges.map((b) => (
            <span key={b} className="flavor-badge">
              {tt(metaFor(b).label)}
            </span>
          ))}
        </div>
      )}
      {ctx && <div className="moment-ctx">{ctx}</div>}
    </div>
  );
}

// e.g. "save #2 of the match (TOP 1)"
function contextLine(item: FeedItem, players: HudPlayer[], lang: string): string | null {
  const me = players.find((p) => p.name === item.playerName);
  const n = me?.eventCounts[item.eventType];
  if (!n || n < 1) return null;
  const rank = players.filter((p) => (p.eventCounts[item.eventType] ?? 0) > n).length + 1;
  const rotulo = t(lang, metaFor(item.eventType).label).toLowerCase();
  const nth = t(lang, 'momentoContagem').replace('{n}', String(n)).replace('{rotulo}', rotulo);
  return players.length > 1 ? `${nth} ${t(lang, 'momentoTop').replace('{rank}', String(rank))}` : nth;
}

function RotatingTable({ table, teams }: { table: TableView; teams: TeamInfo[] }) {
  const { t: tt } = useT();
  // bar proportional to the leader: chart language fills the panel and reads
  // from a distance (the number alone doesn't scale on a TV)
  const max = Math.max(...table.rows.map((r) => r.value), 1);
  return (
    <div className="rtable" key={table.key}>
      <div className="rtable-title">{tt(table.label)}</div>
      <ol className="rtable-rows">
        {table.rows.slice(0, 5).map((r, i) => (
          <li
            key={r.name}
            style={{
              ['--team' as string]: teamColor(teams, r.team, fallbackColor(r.team)),
              ['--fill' as string]: `${(r.value / max) * 100}%`,
            }}
          >
            <span className="rt-pos">{i + 1}</span>
            <span className="rt-name">{r.name}</span>
            <span className="rt-val">{r.value}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function FallbackPanel({
  possession,
  ballSpeed,
  teams,
}: {
  possession: [number, number];
  ballSpeed: number | null;
  teams: TeamInfo[];
}) {
  const { t: tt } = useT();
  const speed = kmh(ballSpeed);
  const c0 = teamColor(teams, 0, BLUE);
  const c1 = teamColor(teams, 1, ORANGE);
  return (
    <div className="mfallback">
      <div className="mfallback-title">{tt('posseDeBola')}</div>
      <div className="poss-split">
        <span style={{ color: c0 }}>{Math.round(possession[0] * 100)}%</span>
        <span style={{ color: c1 }}>{Math.round(possession[1] * 100)}%</span>
      </div>
      <div className="poss-bar">
        <i style={{ width: `${possession[0] * 100}%`, background: c0 }} />
        <i style={{ width: `${possession[1] * 100}%`, background: c1 }} />
      </div>
      {speed !== null && <div className="mfallback-speed">{tt('bolaMin')} · {speed} km/h</div>}
    </div>
  );
}
