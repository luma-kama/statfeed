import type { Db } from './db.js';
import { OWNER_MATCH_CTE } from './owner.js';
import type { Range } from './stats.js';
import type { ApiError } from '../../shared/dto.js';

/** Months (YYYY-MM) that have real matches of mine, most recent first. */
export function autoMonths(db: Db): string[] {
  const rows = db
    .prepare(
      `WITH ${OWNER_MATCH_CTE}
       SELECT DISTINCT substr(m.started_at, 1, 7) AS month
       FROM matches m JOIN owner_match om ON om.match_id = m.id
       WHERE m.match_guid IS NOT NULL AND m.ended_at IS NOT NULL AND m.team0_score != m.team1_score
       ORDER BY month DESC`,
    )
    .all() as { month: string }[];
  return rows.map((r) => r.month);
}

export interface Period { id: number; name: string; startsOn: string; endsOn: string | null }

const MAX_NAME_LEN = 100;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PATCH_FIELDS = ['name', 'startsOn', 'endsOn'];

/** true if `s` is a real date in strict YYYY-MM-DD format (rejects "2026-02-30", "2026-13-01" etc, no rollover). */
function isValidDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const [y, mo, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Validates a period's domain (create or patch merge); returns {error, code} or null if valid. */
export function validatePeriodEntry(p: { name: unknown; startsOn: unknown; endsOn: unknown }): ApiError | null {
  if (typeof p.name !== 'string' || !p.name.trim()) return { error: 'name is required', code: 'name_required' };
  if (p.name.length > MAX_NAME_LEN) return { error: `name too long (max ${MAX_NAME_LEN})`, code: 'name_too_long' };
  if (typeof p.startsOn !== 'string' || !isValidDate(p.startsOn)) return { error: 'startsOn must be a valid date (YYYY-MM-DD)', code: 'invalid_starts_on' };
  if (p.endsOn !== null && (typeof p.endsOn !== 'string' || !isValidDate(p.endsOn))) return { error: 'endsOn must be a valid date (YYYY-MM-DD) or null', code: 'invalid_ends_on' };
  if (typeof p.endsOn === 'string' && p.endsOn < p.startsOn) return { error: 'endsOn cannot be before startsOn', code: 'period_end_before_start' };
  return null;
}

/** Validates a partial PATCH: only known fields, and the result merged with `cur` must be a valid period. */
export function validatePeriodPatch(cur: Period, patch: Record<string, unknown>): ApiError | null {
  for (const k of Object.keys(patch)) {
    if (!PATCH_FIELDS.includes(k)) return { error: `unknown field: ${k}`, code: 'unknown_field' };
  }
  return validatePeriodEntry({ ...cur, ...patch });
}

export function listPeriods(db: Db): Period[] {
  return db.prepare('SELECT id, name, starts_on AS startsOn, ends_on AS endsOn FROM custom_periods ORDER BY starts_on DESC').all() as Period[];
}

export function getPeriod(db: Db, id: number): Period | undefined {
  return db.prepare('SELECT id, name, starts_on AS startsOn, ends_on AS endsOn FROM custom_periods WHERE id = ?').get(id) as Period | undefined;
}

export function createPeriod(db: Db, p: { name: string; startsOn: string; endsOn: string | null }): Period {
  const id = Number(db.prepare('INSERT INTO custom_periods (name, starts_on, ends_on) VALUES (?, ?, ?)').run(p.name, p.startsOn, p.endsOn).lastInsertRowid);
  return { id, ...p };
}

export function updatePeriod(db: Db, id: number, patch: Partial<{ name: string; startsOn: string; endsOn: string | null }>): void {
  const cur = getPeriod(db, id);
  if (!cur) return;
  const next = { ...cur, ...patch };
  db.prepare('UPDATE custom_periods SET name = ?, starts_on = ?, ends_on = ? WHERE id = ?').run(next.name, next.startsOn, next.endsOn, id);
}

export function deletePeriod(db: Db, id: number): void {
  db.prepare('DELETE FROM custom_periods WHERE id = ?').run(id);
}

/** the day after a YYYY-MM-DD date (for an exclusive `to`). */
function dayAfter(date: string): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Converts a period spec into {from, to}. Specs: 'all' | 'month:YYYY-MM' | 'custom:<id>' |
 * 'days:N' (a rolling window of the last N days up to now) | 'today' (since LOCAL midnight —
 * "Today" is the calendar day; if there's no match yet today, the result is genuinely empty, no fallback).
 * `now` is injectable for tests; production uses the real clock.
 */
export function resolvePeriod(db: Db, spec: string, now: Date = new Date()): Range {
  if (spec === 'all') return {};
  if (spec === 'today') {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return { from: midnight.toISOString() };
  }
  if (spec.startsWith('days:')) {
    const days = Number(spec.slice(5));
    return { from: new Date(now.getTime() - days * 86400000).toISOString() };
  }
  if (spec.startsWith('month:')) {
    const month = spec.slice(6);
    const [y, m] = month.split('-').map(Number);
    const to = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    return { from: `${month}-01`, to };
  }
  if (spec.startsWith('custom:')) {
    const p = db.prepare('SELECT starts_on AS startsOn, ends_on AS endsOn FROM custom_periods WHERE id = ?').get(Number(spec.slice(7))) as { startsOn: string; endsOn: string | null } | undefined;
    if (!p) return {};
    return { from: p.startsOn, to: p.endsOn ? dayAfter(p.endsOn) : undefined };
  }
  return {};
}
