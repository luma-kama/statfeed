// Calibrated against real Stats API payloads on 2026-07-04.
// Real format observed: {"Event":"UpdateState","Data":"{...escaped json...}"}
// — Data is a STRING with double-encoded JSON; Teams lives inside Game;
// MatchGuid comes as "" outside online matches; the Scorer/MainTarget of events
// only carry Name/Shortcut/TeamNum (no PrimaryId — the recorder links by name).
// This file remains the ONLY one that knows the API's names/formats.

function pick<T>(obj: unknown, keys: string[]): T | undefined {
  if (typeof obj !== 'object' || obj === null) return undefined;
  const rec = obj as Record<string, unknown>;
  for (const k of keys) if (rec[k] !== undefined) return rec[k] as T;
  return undefined;
}

/** The real Data comes as a double-encoded JSON string; also accepts an object. */
function decode(d: unknown): unknown {
  if (typeof d !== 'string') return d;
  try {
    return JSON.parse(d);
  } catch {
    return {};
  }
}

function gameOf(d: unknown): unknown {
  return pick<unknown>(d, ['Game', 'game']) ?? d;
}

const STAT_KEYS: Record<string, string[]> = {
  score: ['Score', 'score'],
  goals: ['Goals', 'goals'],
  assists: ['Assists', 'assists'],
  saves: ['Saves', 'saves'],
  shots: ['Shots', 'shots'],
  demos: ['Demos', 'Demolishes', 'demos'],
  touches: ['Touches', 'touches'],
  carTouches: ['CarTouches', 'carTouches'],
  boost: ['Boost', 'boost'],
  mvp: ['MVP', 'bMVP', 'mvp'],
};

export const F = {
  eventName: (m: unknown) => pick<string>(m, ['event', 'Event', 'EventName']),
  eventData: (m: unknown) => decode(pick<unknown>(m, ['data', 'Data']) ?? m),
  matchGuid: (d: unknown): string | undefined => {
    const g = pick<string>(d, ['MatchGuid', 'MatchGUID', 'Guid']);
    return g ? g : undefined; // "" (freeplay/offline) counts as absent
  },
  players: (d: unknown) => pick<unknown[]>(d, ['Players', 'players']) ?? [],
  gameTime: (d: unknown): number | undefined =>
    pick<number>(gameOf(d), ['TimeSeconds', 'Time', 'ClockSeconds', 'Seconds']),
  isOvertime: (d: unknown): boolean =>
    pick<boolean>(gameOf(d), ['bOvertime', 'IsOvertime', 'Overtime', 'bOverTime']) === true,
  teamScores: (d: unknown): [number, number] => {
    const teams =
      pick<unknown[]>(gameOf(d), ['Teams', 'teams']) ?? pick<unknown[]>(d, ['Teams', 'teams']);
    if (Array.isArray(teams) && teams.length >= 2) {
      return [
        pick<number>(teams[0], ['Score', 'score']) ?? 0,
        pick<number>(teams[1], ['Score', 'score']) ?? 0,
      ];
    }
    return [pick<number>(d, ['Team0Score']) ?? 0, pick<number>(d, ['Team1Score']) ?? 0];
  },
  playerId: (p: unknown): string | undefined => {
    const v = pick<string | number>(p, ['PrimaryId', 'PrimaryID', 'UniqueId', 'PlayerID', 'Id']);
    return v == null ? undefined : String(v);
  },
  playerName: (p: unknown) => pick<string>(p, ['Name', 'PlayerName', 'name']),
  playerTeam: (p: unknown) => pick<number>(p, ['TeamNum', 'Team', 'team']),
  playerStat: (p: unknown, stat: keyof typeof STAT_KEYS): number | undefined =>
    pick<number>(p, STAT_KEYS[stat]),
  // flags for the player's own team/spectating (bBoosting) and for any player (bDemolished)
  bBoosting: (p: unknown): boolean => pick<boolean>(p, ['bBoosting']) === true,
  bDemolished: (p: unknown): boolean => pick<boolean>(p, ['bDemolished']) === true,
  // who demolished them: nested { Name, TeamNum } object, conditional (can be absent even with bDemolished)
  attacker: (p: unknown): unknown => pick<unknown>(p, ['Attacker']),
  // Ball.Speed in km/h (the API already converts; 0..~100); Ball.TeamNum = last team to touch it (255 = untouched) — inside Game
  ballSpeed: (d: unknown): number | undefined => {
    const ball = pick<unknown>(gameOf(d), ['Ball', 'ball']);
    return pick<number>(ball, ['Speed', 'speed']);
  },
  ballTeam: (d: unknown): number | undefined => {
    const ball = pick<unknown>(gameOf(d), ['Ball', 'ball']);
    return pick<number>(ball, ['TeamNum', 'Team', 'team']);
  },
  // hex colors without # from the API; empirically come back gray (959595) outside real
  // matches, so the frontend decides the fallback — here we return the raw per-team data.
  teamColors: (d: unknown): { num: number; name?: string; colorPrimary?: string; colorSecondary?: string }[] => {
    const teams = pick<unknown[]>(gameOf(d), ['Teams', 'teams']) ?? pick<unknown[]>(d, ['Teams', 'teams']);
    if (!Array.isArray(teams)) return [];
    return teams.map((t, i) => ({
      num: pick<number>(t, ['TeamNum', 'Team', 'team']) ?? i,
      name: pick<string>(t, ['Name', 'name']),
      colorPrimary: pick<string>(t, ['ColorPrimary', 'colorPrimary']),
      colorSecondary: pick<string>(t, ['ColorSecondary', 'colorSecondary']),
    }));
  },
  goalScorer: (d: unknown): unknown => pick<unknown>(d, ['Scorer', 'scorer']) ?? d,
  goalSpeed: (d: unknown) => pick<number>(d, ['GoalSpeed', 'Speed']),
  /**
   * BallLastTouch.Player — object {Name, Shortcut, TeamNum} (found 2026-07-23).
   * Present in GoalScored and also in CrossbarHit (same format, same field).
   */
  goalLastTouch(data: unknown): unknown {
    const d = data as { BallLastTouch?: { Player?: unknown } } | null | undefined;
    return d?.BallLastTouch?.Player;
  },
  /**
   * GoalScored.ImpactLocation — 3D point where the ball crossed the line (found
   * 2026-07-23): on the REAL GoalScored it comes zeroed {0,0,0}; the game re-fires an
   * echo GoalScored at the end of the replay (empty Scorer, speed 0) with the point FILLED IN.
   * Zeroed = absent (0,0,0 isn't a physically possible goal: Z=0 is underground).
   */
  impactLocation(data: unknown): { x: number; y: number; z: number } | undefined {
    const loc = pick<unknown>(data, ['ImpactLocation']);
    const x = pick<number>(loc, ['X', 'x']);
    const y = pick<number>(loc, ['Y', 'y']);
    const z = pick<number>(loc, ['Z', 'z']);
    if (x === undefined || y === undefined || z === undefined) return undefined;
    if (x === 0 && y === 0 && z === 0) return undefined;
    return { x, y, z };
  },
  /**
   * CrossbarHit.BallLocation.X/Y/Z — point where the ball hit the crossbar. FLAT
   * format (no "Ball" wrapper, unlike BallHit.Ball.Location) confirmed in a
   * real raw (found 2026-08-13, the goal's `via[]` ticket). Unlike GoalScored's
   * ImpactLocation, here {0,0,0} has never been observed as stale —
   * there's no CrossbarHit echo — so we don't treat it as absent.
   */
  crossbarLocation(data: unknown): { x: number; y: number; z: number } | undefined {
    const loc = pick<unknown>(data, ['BallLocation']);
    const x = pick<number>(loc, ['X', 'x']);
    const y = pick<number>(loc, ['Y', 'y']);
    const z = pick<number>(loc, ['Z', 'z']);
    if (x === undefined || y === undefined || z === undefined) return undefined;
    return { x, y, z };
  },
  /**
   * CrossbarHit.BallSpeed — FLAT field (sibling of BallLocation, not the UpdateState's
   * Game.Ball.Speed): already in km/h, same convention as GoalSpeed — the values sit in the tens
   * (the fixtures' 43.6 and 91.4), where the same ball in uu/s would read in the thousands
   * (Game.Ball.Speed ~3200), so no conversion is applied.
   */
  crossbarSpeed: (data: unknown): number | undefined => pick<number>(data, ['BallSpeed']),
  statfeedType: (d: unknown) =>
    pick<string>(d, ['EventName', 'StatEvent', 'Type', 'event_name']),
  // real: MainTarget is who made the play; SecondaryTarget is the victim (e.g. Demolish)
  statfeedPlayer: (d: unknown): unknown =>
    pick<unknown>(d, ['MainTarget', 'Player', 'PrimaryPlayer', 'player']) ?? d,
  /** Ball's Y in BallHit: ±5120 is the field's length; sign = which half. */
  ballLocationY: (d: unknown): number | undefined => {
    const ball = pick<unknown>(d, ['Ball', 'ball']);
    const loc = pick<unknown>(ball, ['Location', 'location']);
    return pick<number>(loc, ['Y', 'y']);
  },
  /** Ball's X in BallHit (field width, ±4096 uu). */
  ballLocationX: (d: unknown): number | undefined => {
    const ball = pick<unknown>(d, ['Ball', 'ball']);
    const loc = pick<unknown>(ball, ['Location', 'location']);
    return pick<number>(loc, ['X', 'x']);
  },
  /** Ball's Z in BallHit (height; ball on the ground ≈ 93 uu — its radius). */
  ballLocationZ: (d: unknown): number | undefined => {
    const ball = pick<unknown>(d, ['Ball', 'ball']);
    const loc = pick<unknown>(ball, ['Location', 'location']);
    return pick<number>(loc, ['Z', 'z']);
  },
  /** Author of the touch in BallHit: the game sends a single player in Players[]. */
  ballHitPlayer: (d: unknown): unknown => (pick<unknown[]>(d, ['Players', 'players']) ?? [])[0],
  playlist: (d: unknown) => pick<string>(d, ['Playlist', 'PlaylistName', 'GameMode']),
  mapName: (d: unknown): string | undefined =>
    pick<string>(gameOf(d), ['Arena', 'Map', 'MapName']) ??
    pick<string>(d, ['Map', 'MapName', 'Arena']),
};
