// server/src/owner.ts
// THE rule of "who is the Owner" — one place.
//
// One Owner, several Profiles: `players.is_me = 1` can sit on more than one row (no schema
// change). In a MATCH the Owner is ONE profile — the TITULAR: the oldest confirmed profile
// (smallest `players.id`) among those that played it. Everything that is "mine" reads the
// match through the titular, so a match counts once, with one team, one result, one rating,
// one set of events and touches.
//
// Why this file exists: a scalar subquery `(SELECT id FROM players WHERE is_me = 1)` does not
// fail with two rows — SQLite silently returns the FIRST one, so the product would answer
// "for half" without an error. No reader outside this file writes `is_me = 1` any more; they
// join `owner_match` (OWNER_MATCH_CTE) or ask the helpers below.
//
// The rule is a pure function of `match_players` + the `is_me` set, so it gives the same
// answer live and in a rebuild from the raws.
import type { Db } from './db.js';
import { getSetting, setSetting } from './db.js';
import { countsAsMatch } from './derived.js';
import type { OwnerCandidate, OwnerMe, OwnerProfileDto } from '../../shared/dto.js';

/** `settings` key (written ONLY by the server — its prefix is not in the PUT allowlist): primary_id[] the Owner said "not me" to. */
export const DISMISSED_KEY = 'owner.dismissed';
/** `settings` key: 'off' = the Owner said "I have no other account". Absent = 'on'. */
export const SUGGEST_KEY = 'owner.suggest';

/**
 * SQL fragment defining `owner_match(match_id, player_id)`: ONE row per match that has a
 * confirmed profile, `player_id` = the titular. Use as `WITH ${OWNER_MATCH_CTE} SELECT ...`.
 * Matches without a confirmed profile have no row (zero state = empty, as before).
 */
export const OWNER_MATCH_CTE = `owner_match(match_id, player_id) AS (
  SELECT mp.match_id, MIN(mp.player_id) FROM match_players mp
  JOIN players p ON p.id = mp.player_id AND p.is_me = 1
  GROUP BY mp.match_id
)`;

/** SQL subquery listing the ids of every confirmed profile. For `player_id IN (...)` pre-filters. */
export const OWNER_PROFILE_IDS_SQL = 'SELECT id FROM players WHERE is_me = 1';

/**
 * Filter for `ball_touches` (104k rows, indexes only by match_id and by player_id). Joining
 * `owner_match` straight onto it costs SECONDS (the planner scans the player's touches once per
 * match); filtering by the profiles first and asking "is this the titular of the match?" costs
 * milliseconds. `${alias}` is the touches table alias. Needs `WITH ${OWNER_MATCH_CTE}` in front.
 */
export const ownerTouchFilter = (alias = 'bt'): string =>
  `${alias}.player_id IN (${OWNER_PROFILE_IDS_SQL}) AND EXISTS (SELECT 1 FROM owner_match om WHERE om.match_id = ${alias}.match_id AND om.player_id = ${alias}.player_id)`;

export interface OwnerProfile {
  id: number;
  primaryId: string;
  name: string;
  previousNames: string[];
  lastSeen: string;
}

const parseNames = (raw: string | null | undefined): string[] => {
  try {
    const v = JSON.parse(raw ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/** The confirmed profiles of the Owner, oldest first (= titular precedence). Empty = zero state. */
export function ownerProfiles(db: Db): OwnerProfile[] {
  const rows = db
    .prepare('SELECT id, primary_id AS primaryId, name, previous_names AS prev, last_seen AS lastSeen FROM players WHERE is_me = 1 ORDER BY id')
    .all() as { id: number; primaryId: string; name: string; prev: string; lastSeen: string }[];
  return rows.map((r) => ({ id: r.id, primaryId: r.primaryId, name: r.name, previousNames: parseNames(r.prev), lastSeen: r.lastSeen }));
}

export interface OwnerInMatch {
  id: number;
  primaryId: string;
  team: number;
  name: string;
  previousNames: string[];
}

/** Who is the Owner in THIS match: the titular. `undefined` when no confirmed profile played it. */
export function ownerInMatch(db: Db, matchId: number): OwnerInMatch | undefined {
  const r = db
    .prepare(
      `SELECT p.id, p.primary_id AS primaryId, mp.team, p.name, p.previous_names AS prev
       FROM match_players mp JOIN players p ON p.id = mp.player_id
       WHERE mp.match_id = ? AND p.is_me = 1
       ORDER BY p.id LIMIT 1`,
    )
    .get(matchId) as { id: number; primaryId: string; team: number; name: string; prev: string } | undefined;
  return r ? { id: r.id, primaryId: r.primaryId, team: r.team, name: r.name, previousNames: parseNames(r.prev) } : undefined;
}

/** The titular's `players.id` of each given match, in ONE query (matches without a confirmed profile are absent). */
export function titularByMatch(db: Db, matchIds: number[]): Map<number, number> {
  if (matchIds.length === 0) return new Map();
  const rows = db
    .prepare(`WITH ${OWNER_MATCH_CTE} SELECT match_id AS m, player_id AS p FROM owner_match WHERE match_id IN (${matchIds.map(() => '?').join(',')})`)
    .all(...matchIds) as { m: number; p: number }[];
  return new Map(rows.map((r) => [r.m, r.p]));
}

/**
 * W/L of a match from the titular's point of view and the score; null without a titular or
 * on a tied score. It is the math that used to live in `recorder.deriveResultOf`.
 */
export function ownerResult(db: Db, matchId: number, t0: number, t1: number): 'win' | 'loss' | null {
  const me = ownerInMatch(db, matchId);
  if (!me || t0 === t1) return null;
  const mine = me.team === 0 ? t0 : t1;
  const theirs = me.team === 0 ? t1 : t0;
  return mine > theirs ? 'win' : 'loss';
}

/**
 * Fills `matches.result` where it is NULL, for the matches the given profile played. Scope =
 * that profile (the click's blast radius), not the whole database. Empty draw stays null,
 * `abandoned` is not touched, an open match belongs to whoever is recording it, and a row with
 * `ended_reason` NULL (legacy) is left to `npm run backfill`: without the reason we can't tell
 * finished from abandoned. A stored result is NEVER rewritten (decision of 23/09). Returns the
 * number of rows written.
 */
export function fillMissingResults(db: Db, playerId: number): number {
  const rows = db
    .prepare(
      `SELECT m.id, m.team0_score AS t0, m.team1_score AS t1
       FROM match_players mp JOIN matches m ON m.id = mp.match_id
       WHERE mp.player_id = ? AND m.result IS NULL AND m.ended_at IS NOT NULL
         AND m.ended_reason IN ('ended', 'forfeit')`,
    )
    .all(playerId) as { id: number; t0: number; t1: number }[];
  const set = db.prepare('UPDATE matches SET result = ? WHERE id = ? AND result IS NULL');
  let n = 0;
  for (const r of rows) {
    const res = ownerResult(db, r.id, r.t0, r.t1);
    if (res !== null) n += set.run(res, r.id).changes;
  }
  return n;
}

// ---- dismissals ("not me") and the "I have no other account" switch ----

function readDismissed(db: Db): string[] {
  try {
    const v = JSON.parse(getSetting(db, DISMISSED_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const writeDismissed = (db: Db, ids: string[]): void => setSetting(db, DISMISSED_KEY, JSON.stringify([...new Set(ids)]));

export const suggestionsEnabled = (db: Db): boolean => getSetting(db, SUGGEST_KEY) !== 'off';

export function setSuggestions(db: Db, enabled: boolean): void {
  setSetting(db, SUGGEST_KEY, enabled ? 'on' : 'off');
}

// ---- add / remove / dismiss ----

/** Matches (any, fragments included) in which `playerId` shared the field with a confirmed profile. */
function sharedMatchesWithOwner(db: Db, playerId: number): number {
  return (
    db
      .prepare(
        `SELECT COUNT(DISTINCT mp.match_id) AS n
         FROM match_players mp
         JOIN match_players mq ON mq.match_id = mp.match_id AND mq.player_id != mp.player_id
         JOIN players q ON q.id = mq.player_id AND q.is_me = 1
         WHERE mp.player_id = ?`,
      )
      .get(playerId) as { n: number }
  ).n;
}

/** The same count as `sharedMatchesWithOwner`, for EVERY player at once (one query, not one per candidate). */
function sharedMatchesByPlayer(db: Db): Map<number, number> {
  const rows = db
    .prepare(
      `SELECT mp.player_id AS pid, COUNT(DISTINCT mp.match_id) AS n
       FROM match_players mp
       WHERE EXISTS (SELECT 1 FROM match_players mq JOIN players q ON q.id = mq.player_id AND q.is_me = 1
                     WHERE mq.match_id = mp.match_id AND mq.player_id != mp.player_id)
       GROUP BY mp.player_id`,
    )
    .all() as { pid: number; n: number }[];
  return new Map(rows.map((r) => [r.pid, r.n]));
}

export type AddProfileResult =
  | { status: 'ok'; resultsFilled: number }
  | { status: 'not_found' }
  | { status: 'shares_matches'; matches: number };

/**
 * ADDS a profile (never removes another) and is idempotent: a profile that is already
 * confirmed answers ok BEFORE the shared-match check, so repeating the click can't become an
 * error. A profile that already shared a match with a confirmed one needs `confirm: true`
 * (the guard against adding a friend). In one transaction: marks it, takes it out of the
 * dismissals and fills the null `result` of its matches. Idempotent in STATE, not in "zero writes": repeating the
 * call for a confirmed profile still fills the null `result` of its ended/forfeit matches (the only way to
 * fill them for a profile confirmed before the fill existed) and returns how many; the next call returns 0
 * and writes nothing.
 */
export function addProfile(db: Db, primaryId: string, confirm = false): AddProfileResult {
  const row = db.prepare('SELECT id, is_me AS isMe FROM players WHERE primary_id = ?').get(primaryId) as { id: number; isMe: number } | undefined;
  if (!row) return { status: 'not_found' };
  return db.transaction((): AddProfileResult => {
    if (row.isMe !== 1) {
      const shared = sharedMatchesWithOwner(db, row.id);
      if (shared > 0 && !confirm) return { status: 'shares_matches', matches: shared };
      db.prepare('UPDATE players SET is_me = 1 WHERE id = ?').run(row.id);
      writeDismissed(db, readDismissed(db).filter((p) => p !== primaryId));
    }
    return { status: 'ok', resultsFilled: fillMissingResults(db, row.id) };
  })();
}

/**
 * Removes a confirmed profile: `is_me = 0` and it goes to the dismissals (otherwise the
 * suggestion would bring it back at once — its matches become orphans). Rewrites NO match.
 * Removing the last profile returns the instance to the zero state. false = not a confirmed profile.
 */
export function removeProfile(db: Db, primaryId: string): boolean {
  return db.transaction((): boolean => {
    const r = db.prepare('UPDATE players SET is_me = 0 WHERE primary_id = ? AND is_me = 1').run(primaryId);
    if (r.changes === 0) return false;
    writeDismissed(db, [...readDismissed(db), primaryId]);
    return true;
  })();
}

/** "Not me" for ONE player. A confirmed profile is not a candidate (removing it is `removeProfile`). */
export function dismissCandidate(db: Db, primaryId: string): 'ok' | 'not_found' | 'is_profile' {
  const row = db.prepare('SELECT is_me AS isMe FROM players WHERE primary_id = ?').get(primaryId) as { isMe: number } | undefined;
  if (!row) return 'not_found';
  if (row.isMe === 1) return 'is_profile';
  writeDismissed(db, [...readDismissed(db), primaryId]);
  return 'ok';
}

// ---- candidates (the suggestion of the second profile; spec §3e) ----

/** Presence needed to suggest a player whose nick is NOT the confirmed profile's. */
const MIN_PRESENCE_OTHER_NICK = 3;
const MAX_ELIGIBLE = 5;
const MAX_SHARED = 3;

/** WHERE of an orphan match (alias `m`): decided, ended, with a guid and no confirmed profile. `countsAsMatch` finishes the job in JS. */
const ORPHAN_WHERE = `m.match_guid IS NOT NULL AND m.ended_at IS NOT NULL AND m.team0_score != m.team1_score
  AND NOT EXISTS (SELECT 1 FROM match_players x JOIN players px ON px.id = x.player_id AND px.is_me = 1 WHERE x.match_id = m.id)`;

/**
 * Orphan matches: real matches (same rule as `myMatches`: guid, ended, decided, `countsAsMatch`)
 * with no confirmed profile. Returns the match ids.
 */
function orphanMatchIds(db: Db): Set<number> {
  const rows = db
    .prepare(
      `SELECT m.id, m.match_guid AS guid, m.started_at AS startedAt, m.ended_at AS endedAt, m.team0_score AS t0, m.team1_score AS t1
       FROM matches m WHERE ${ORPHAN_WHERE}`,
    )
    .all() as { id: number; guid: string; startedAt: string; endedAt: string; t0: number; t1: number }[];
  return new Set(rows.filter((r) => countsAsMatch(r)).map((r) => r.id));
}

export interface OwnerCandidates {
  candidates: OwnerCandidate[];
  suggestions: 'on' | 'off';
  orphanMatches: number;
}

/**
 * Who might be another account of the Owner. Pure function of the database (nothing about
 * `suggested` is stored). Rule (§3e):
 *  - eligible = a player of some orphan match, not confirmed, who NEVER shared a match with a
 *    confirmed profile; presence = how many orphan matches he is in;
 *  - suggested = the non-dismissed eligible with the highest presence — if one of them has the
 *    same nick (case-insensitive) as the CURRENT name of a confirmed profile, only those, and 1
 *    match is enough; otherwise the whole top, if presence >= 3. The nick only advances and
 *    breaks ties: it never overtakes someone with more presence, and `previous_names` don't count;
 *  - "I have no other account" ('off'): nobody comes suggested;
 *  - candidates = every suggested one (no cap) + every dismissed one that is still eligible (no cap; the portal's "undo" list) + up to 5
 *    of the other eligibles (presence, same nick, last_seen, id) + up to 3 that DID share a
 *    match with a confirmed profile (`sharedMatches > 0`, highest presence first), never
 *    suggested — the portal lists them to be added by hand with the second confirmation.
 * Without an Owner: no candidates and no orphans (the zero state keeps today's banner).
 */
export function ownerCandidates(db: Db): OwnerCandidates {
  const suggestions = suggestionsEnabled(db) ? 'on' : 'off';
  const profiles = ownerProfiles(db);
  if (profiles.length === 0) return { candidates: [], suggestions, orphanMatches: 0 };

  const orphans = orphanMatchIds(db);
  if (orphans.size === 0) return { candidates: [], suggestions, orphanMatches: 0 };

  const rows = db
    .prepare(
      `SELECT mp.match_id AS matchId, p.id, p.primary_id AS primaryId, p.name, p.last_seen AS lastSeen
       FROM match_players mp JOIN players p ON p.id = mp.player_id
       WHERE p.is_me = 0 AND mp.match_id IN (SELECT m.id FROM matches m WHERE ${ORPHAN_WHERE})`,
    )
    .all() as { matchId: number; id: number; primaryId: string; name: string; lastSeen: string }[];

  const presence = new Map<number, { id: number; primaryId: string; name: string; lastSeen: string; n: number }>();
  for (const r of rows) {
    if (!orphans.has(r.matchId)) continue;
    const cur = presence.get(r.id);
    if (cur) cur.n += 1;
    else presence.set(r.id, { id: r.id, primaryId: r.primaryId, name: r.name, lastSeen: r.lastSeen, n: 1 });
  }

  const dismissed = new Set(readDismissed(db));
  const ownerNicks = new Set(profiles.map((p) => p.name.toLowerCase()));
  const shared = sharedMatchesByPlayer(db);
  const all = [...presence.values()].map((c) => ({ ...c, shared: shared.get(c.id) ?? 0, sameName: ownerNicks.has(c.name.toLowerCase()) }));

  const eligible = all.filter((c) => c.shared === 0);
  // deterministic order: presence, same nick, newest last_seen, and the row id as the last tie-break (never "row order")
  const byRank = (a: (typeof all)[number], b: (typeof all)[number]): number =>
    b.n - a.n || Number(b.sameName) - Number(a.sameName) || (a.lastSeen < b.lastSeen ? 1 : a.lastSeen > b.lastSeen ? -1 : 0) || a.id - b.id;

  const pool = eligible.filter((c) => !dismissed.has(c.primaryId));
  const suggestedIds = new Set<string>();
  if (suggestions === 'on' && pool.length > 0) {
    const top = Math.max(...pool.map((c) => c.n));
    const topSet = pool.filter((c) => c.n === top);
    const sameNick = topSet.filter((c) => c.sameName);
    if (sameNick.length > 0) for (const c of sameNick) suggestedIds.add(c.primaryId);
    else if (top >= MIN_PRESENCE_OTHER_NICK) for (const c of topSet) suggestedIds.add(c.primaryId);
  }

  const dto = (c: (typeof all)[number]): OwnerCandidate => ({
    primaryId: c.primaryId,
    name: c.name,
    matches: c.n,
    sameName: c.sameName,
    suggested: suggestedIds.has(c.primaryId),
    dismissed: dismissed.has(c.primaryId),
    sharedMatches: c.shared,
  });
  // `candidates` = EVERY suggested (no cap: the display cap is the HUD's call) + EVERY dismissed one that is still
  // eligible (no cap, highest presence first: dismissing is always an explicit act of the user, the list is small,
  // and it is what the portal uses to UNDO it) + up to MAX_ELIGIBLE of the other eligibles + up to MAX_SHARED who
  // already shared a match. A dismissed player never competes for a slot. A player dismissed through the API
  // without ever being in an orphan match (presence 0) is not listed: he was never a candidate (adding him by
  // `POST` still works).
  const isSuggested = (c: (typeof all)[number]): boolean => suggestedIds.has(c.primaryId);
  const isDismissed = (c: (typeof all)[number]): boolean => dismissed.has(c.primaryId);
  const listed = [
    ...eligible.filter(isSuggested).sort(byRank),
    ...eligible.filter((c) => !isSuggested(c) && isDismissed(c)).sort(byRank),
    ...eligible.filter((c) => !isSuggested(c) && !isDismissed(c)).sort(byRank).slice(0, MAX_ELIGIBLE),
    ...all
      .filter((c) => c.shared > 0)
      .sort((a, b) => b.n - a.n || (a.lastSeen < b.lastSeen ? 1 : a.lastSeen > b.lastSeen ? -1 : 0) || a.id - b.id)
      .slice(0, MAX_SHARED),
  ];
  return { candidates: listed.map(dto), suggestions, orphanMatches: orphans.size };
}

// ---- the GET /api/me payload ----

/** `profiles[].matches`: real matches in which each profile is the TITULAR (their sum = the career total). */
function titularMatchCounts(db: Db): Map<number, number> {
  const rows = db
    .prepare(
      `WITH ${OWNER_MATCH_CTE}
       SELECT om.player_id AS pid, m.match_guid AS guid, m.started_at AS startedAt, m.ended_at AS endedAt, m.team0_score AS t0, m.team1_score AS t1
       FROM owner_match om JOIN matches m ON m.id = om.match_id
       WHERE m.match_guid IS NOT NULL AND m.ended_at IS NOT NULL AND m.team0_score != m.team1_score`,
    )
    .all() as { pid: number; guid: string; startedAt: string; endedAt: string; t0: number; t1: number }[];
  const out = new Map<number, number>();
  for (const r of rows) if (countsAsMatch(r)) out.set(r.pid, (out.get(r.pid) ?? 0) + 1);
  return out;
}

/** The whole `GET /api/me` payload (`OwnerMe`). Zero state: null/null, no profiles, no candidates. */
export function ownerMe(db: Db): OwnerMe {
  const profiles = ownerProfiles(db);
  const counts = titularMatchCounts(db);
  const cand = ownerCandidates(db);
  const dtos: OwnerProfileDto[] = profiles.map((p) => ({ primaryId: p.primaryId, name: p.name, isMe: true, lastSeen: p.lastSeen, matches: counts.get(p.id) ?? 0 }));
  // compatibility nickname: the confirmed profile seen LAST (ties: the newest row)
  const last = [...profiles].sort((a, b) => (a.lastSeen < b.lastSeen ? -1 : a.lastSeen > b.lastSeen ? 1 : a.id - b.id)).pop();
  return {
    primaryId: last?.primaryId ?? null,
    name: last?.name ?? null,
    profiles: dtos,
    candidates: cand.candidates,
    suggestions: cand.suggestions,
    orphanMatches: cand.orphanMatches,
  };
}
