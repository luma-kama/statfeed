// server/src/derived.ts
// Pure derivation functions for the broadcast HUD. No I/O: the recorder keeps the
// state and the SQLite/WS; here it's just the math, so it can be tested in isolation.

/** >60min without a match = a new display session. Used by the HUD and the widgets. */
export const SESSION_GAP_MS = 60 * 60 * 1000;

// ---- "Was this a real match?" ----
// A SINGLE rule, shared by the recorder (classifies forfeit vs fragment) and the
// portal (stats.myMatches). myMatches's WHERE mirrors this as an index pre-filter;
// the final decision is always this function.
export const MIN_MATCH_MINUTES = 1;

export function countsAsMatch(m: {
  guid: string | null;
  startedAt: string;
  endedAt: string | null;
  t0: number;
  t1: number;
}): boolean {
  if (!m.guid || !m.endedAt) return false; // no guid = menu/freeplay; no end = still open
  if (m.t0 === m.t1) return false; // tied scoreline: the match was never decided
  const minutes = (Date.parse(m.endedAt) - Date.parse(m.startedAt)) / 60000;
  return Number.isFinite(minutes) && minutes >= MIN_MATCH_MINUTES; // restart fragment
}

// ---- Territorial pressure with exponential decay ----
// Time-weighted average of the ball's Y: each BallHit has weight 1 and earlier ones
// decay by half-life. Normalizes /4000 (±5120 field) and clamps to [-1, 1].
export interface Decay {
  sum: number;
  weight: number;
  lastMs: number | null;
}

export const emptyDecay = (): Decay => ({ sum: 0, weight: 0, lastMs: null });

export function decayAdd(s: Decay, y: number, nowMs: number, halfLifeMs: number): Decay {
  const decay = s.lastMs === null ? 1 : Math.pow(0.5, (nowMs - s.lastMs) / halfLifeMs);
  return { sum: s.sum * decay + y, weight: s.weight * decay + 1, lastMs: nowMs };
}

export function pressureOf(s: Decay): number | null {
  if (s.weight === 0) return null;
  return Math.max(-1, Math.min(1, s.sum / s.weight / 4000));
}

// ---- Ball possession ----
// Count of ticks where the ball "belongs" to each team (Ball.TeamNum).
// 255 (untouched) and absence are ignored; the packet rate cancels out in the fraction.
export interface Poss {
  t0: number;
  t1: number;
}

export const emptyPoss = (): Poss => ({ t0: 0, t1: 0 });

export function possAdd(p: Poss, ballTeam: number | undefined): Poss {
  if (ballTeam === 0) return { t0: p.t0 + 1, t1: p.t1 };
  if (ballTeam === 1) return { t0: p.t0, t1: p.t1 + 1 };
  return p; // 255 (untouched) or undefined
}

export function possOf(p: Poss): [number, number] {
  const total = p.t0 + p.t1;
  if (total === 0) return [0.5, 0.5];
  return [p.t0 / total, p.t1 / total];
}

// ---- Boost spent ----
// Only a drop in boost between ticks counts as consumption; a pickup/respawn refill
// (positive delta) is ignored. Missing boost (opponent without the key) = 0.
export function boostDelta(
  prev: number | null | undefined,
  cur: number | null | undefined,
): number {
  if (prev == null || cur == null) return 0;
  return cur < prev ? prev - cur : 0;
}

// ---- Display session ----
// Slices the current session's matches by inactivity window: walks from the
// most recent one backward and stops at the first gap larger than gapMs. Depends only
// on match timestamps, so socket drops/reconnects don't reset the session.
export function currentSessionSlice<T extends { startedAtMs: number }>(
  matchesDesc: T[],
  gapMs: number,
): T[] {
  if (matchesDesc.length === 0) return [];
  const out: T[] = [matchesDesc[0]];
  for (let i = 1; i < matchesDesc.length; i++) {
    if (matchesDesc[i - 1].startedAtMs - matchesDesc[i].startedAtMs > gapMs) break;
    out.push(matchesDesc[i]);
  }
  return out;
}
