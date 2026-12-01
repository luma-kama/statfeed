// web/src/hud/tables.ts
// TV-style rotating tables. Pure, testable eligibility; the
// random pick (never repeating the previous one) lives in the component.
//
// `label` is an i18n KEY, not ready-made text — RotatingTable
// (MomentBoard.tsx) calls `t(table.label)` when it's time to display it.
import type { HudPlayer } from './state';

export interface TableDef {
  key: string;
  label: string; // i18n key (see web/src/i18n/{pt-BR,en}/hud.ts)
  stat: (p: HudPlayer) => number;
  myTeamOnly?: boolean; // BOOST SPENT: the API only gives boost for my team
  // HUD VIEW toggle: CENTER+CLEAR leave the rotation when the
  // toggle is off — without touching eventCounts (only the table disappears).
  hideable?: boolean;
}

export interface TableRow {
  name: string;
  value: number;
  team: number | undefined;
}
export interface TableView {
  key: string;
  label: string; // i18n key
  rows: TableRow[];
}

const count = (p: HudPlayer, ev: string) => p.eventCounts[ev] ?? 0;

export const POOL: TableDef[] = [
  { key: 'goals', label: 'gols', stat: (p) => p.goals },
  { key: 'assists', label: 'tblAssists', stat: (p) => p.assists },
  { key: 'saves', label: 'tblSaves', stat: (p) => p.saves },
  { key: 'shots', label: 'tblChutes', stat: (p) => p.shots },
  { key: 'demos', label: 'tblDemos', stat: (p) => p.demos },
  { key: 'touches', label: 'toques', stat: (p) => p.touches },
  { key: 'bumps', label: 'tblBatidas', stat: (p) => p.carTouches },
  { key: 'epicSaves', label: 'tblSavesEpicos', stat: (p) => count(p, 'EpicSave') },
  { key: 'aerials', label: 'tblGolsAereos', stat: (p) => count(p, 'AerialGoal') },
  { key: 'bicycles', label: 'tblBicicletas', stat: (p) => count(p, 'BicycleHit') },
  // Derived CLEAR BALL: reuses the 'evClearBall' key (same text as the
  // card/timeline) instead of minting 'tblClears' — a label invariant across the 11
  // languages (see events.ts), it doesn't need its own "spelled out" form like
  // tblGolsAereos/tblBicicletas. Counts all confidence levels, no cutoff.
  { key: 'clears', label: 'evClearBall', stat: (p) => count(p, 'ClearBall'), hideable: true },
  // CENTER BALL: same design as clears above — reuses the
  // 'evCenterBall' key (the event's verbatim label), counts all
  // confidence levels, no cutoff. hideable: enters/leaves together with CLEAR on the
  // VIEW toggle (one toggle for both).
  { key: 'centers', label: 'evCenterBall', stat: (p) => count(p, 'CenterBall'), hideable: true },
  { key: 'boostSpent', label: 'tblBoostGasto', stat: (p) => p.boostSpent, myTeamOnly: true },
];

export function buildTable(def: TableDef, players: HudPlayer[], myTeam?: number): TableView {
  const pool = def.myTeamOnly && myTeam != null ? players.filter((p) => p.team === myTeam) : players;
  const rows = pool
    .map((p) => ({ name: p.name ?? '—', value: def.stat(p), team: p.team }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
  return { key: def.key, label: def.label, rows };
}

/** Tables with ≥2 eligible players, except the one shown immediately before. `showCenterClear`
 * (the VIEW toggle) removes `hideable` tables from the rotation — default
 * `true` (on) preserves the usual behavior. */
export function eligibleTables(
  players: HudPlayer[],
  defs: TableDef[],
  previousKey: string | null,
  myTeam?: number,
  showCenterClear = true,
): TableView[] {
  return defs
    .filter((d) => d.key !== previousKey)
    .filter((d) => showCenterClear || !d.hideable)
    .map((d) => buildTable(d, players, myTeam))
    .filter((v) => v.rows.length >= 2);
}
