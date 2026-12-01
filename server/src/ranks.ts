import type { Db } from './db.js';
import type { ApiError } from '../../shared/dto.js';

export const RL_PLAYLISTS = ['1v1', '2v2', '3v3'] as const;
export const RL_RANKS = [
  'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond',
  'Champion', 'Grand Champion', 'Supersonic Legend',
] as const;

export interface RankEntry { id: number; playlist: string; rank: string; division: number | null; recordedAt: string }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * true if `v` is a string holding a real calendar date in strict YYYY-MM-DD — the same ruler as a period's `startsOn`
 * (periods.ts): no rollover ("2026-02-30"), no free text around it, no timestamp. `Date.parse` is not that rule: V8's
 * legacy parser also reads text around a year, so `<img src=x onerror=alert(1)> 2026` is a valid date to it, and the
 * portal renders this value. The portal's form only ever sends a day (`<input type="date">`).
 */
function isIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false;
  const [y, mo, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Validates a rank entry's domain; returns {error, code} or null if valid. */
export function validateRankEntry(e: { playlist: string; rank: string; division: number | null; recordedAt: string }): ApiError | null {
  if (!RL_PLAYLISTS.includes(e.playlist as (typeof RL_PLAYLISTS)[number])) return { error: 'invalid playlist', code: 'invalid_playlist' };
  if (!RL_RANKS.includes(e.rank as (typeof RL_RANKS)[number])) return { error: 'invalid rank', code: 'invalid_rank' };
  if (e.division !== null && (!Number.isInteger(e.division) || e.division < 1 || e.division > 4)) return { error: 'division must be 1-4 or null', code: 'invalid_division' };
  if (!isIsoDate(e.recordedAt)) return { error: 'invalid recordedAt', code: 'invalid_recorded_at' };
  return null;
}

export function addRank(db: Db, e: { playlist: string; rank: string; division: number | null; recordedAt: string }): RankEntry {
  const id = Number(
    db.prepare('INSERT INTO rank_entries (playlist, rank, division, recorded_at) VALUES (?, ?, ?, ?)')
      .run(e.playlist, e.rank, e.division, e.recordedAt).lastInsertRowid,
  );
  return { id, ...e };
}

export function rankHistory(db: Db, playlist: string): RankEntry[] {
  return db.prepare('SELECT id, playlist, rank, division, recorded_at AS recordedAt FROM rank_entries WHERE playlist = ? ORDER BY recorded_at ASC').all(playlist) as RankEntry[];
}

export function latestRanks(db: Db): RankEntry[] {
  return db
    .prepare(
      `SELECT id, playlist, rank, division, recorded_at AS recordedAt FROM rank_entries r
       WHERE recorded_at = (SELECT MAX(recorded_at) FROM rank_entries r2 WHERE r2.playlist = r.playlist)
       GROUP BY playlist`,
    )
    .all() as RankEntry[];
}
