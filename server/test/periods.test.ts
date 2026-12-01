import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { autoMonths, listPeriods, createPeriod, updatePeriod, deletePeriod, resolvePeriod, validatePeriodEntry, validatePeriodPatch } from '../src/periods.js';
import { pinTimeZone } from './pin-time-zone.js';

function seedMatches(db: Db): void {
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('me', 'Eu', 1, 't', 't')").run();
  for (const [i, mon] of ['2026-05-10', '2026-06-20'].entries()) {
    db.prepare("INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (?, ?, 1, ?, ?, 3, 1)")
      .run(i + 1, 'g' + i, mon + 'T20:00:00Z', mon + 'T20:05:00Z');
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, 1, 0)').run(i + 1);
  }
}

describe('periods', () => {
  // the "today" test below only proves something west of UTC (see its own guard): the zone is a precondition, not luck
  pinTimeZone('America/Sao_Paulo', 180);

  it('autoMonths derives the months with matches', () => {
    const db = openDb(':memory:'); seedMatches(db);
    expect(autoMonths(db)).toEqual(['2026-06', '2026-05']); // most recent first
  });

  it('CRUD for a custom period', () => {
    const db = openDb(':memory:');
    const p = createPeriod(db, { name: 'Treino aéreo', startsOn: '2026-06-01', endsOn: '2026-06-30' });
    expect(p.id).toBeGreaterThan(0);
    expect(listPeriods(db)).toHaveLength(1);
    updatePeriod(db, p.id, { name: 'Treino aéreo v2' });
    expect(listPeriods(db)[0].name).toBe('Treino aéreo v2');
    deletePeriod(db, p.id);
    expect(listPeriods(db)).toHaveLength(0);
  });

  it('resolvePeriod converts specs into {from, to}', () => {
    const db = openDb(':memory:'); seedMatches(db);
    expect(resolvePeriod(db, 'all')).toEqual({});
    expect(resolvePeriod(db, 'month:2026-06')).toEqual({ from: '2026-06-01', to: '2026-07-01' });
    const p = createPeriod(db, { name: 'X', startsOn: '2026-06-01', endsOn: '2026-06-15' });
    expect(resolvePeriod(db, 'custom:' + p.id)).toEqual({ from: '2026-06-01', to: '2026-06-16' }); // exclusive to = end+1 day
  });

  it('resolvePeriod "days:N" is a rolling window of the last N days up to now (no "to")', () => {
    const db = openDb(':memory:');
    const now = new Date(2026, 6, 28, 12, 0, 0);
    expect(resolvePeriod(db, 'days:7', now)).toEqual({ from: new Date(now.getTime() - 7 * 86400000).toISOString() });
    expect(resolvePeriod(db, 'days:30', now)).toEqual({ from: new Date(now.getTime() - 30 * 86400000).toISOString() });
  });

  it('resolvePeriod "today" uses LOCAL midnight, not the current UTC date', () => {
    const db = openDb(':memory:');
    // 07/28 23:30 in the host's local time (America/Sao_Paulo, UTC-3): in UTC this instant
    // already falls in the early hours of 07/29 — if the code used getUTC*, the "wrong"
    // midnight would be the 29th's, not the local calendar day's (28th).
    const now = new Date(2026, 6, 28, 23, 30, 0);
    const expected = new Date(2026, 6, 28, 0, 0, 0, 0).toISOString();
    expect(resolvePeriod(db, 'today', now)).toEqual({ from: expected });
    // proves this `now` really diverges between the local date and the UTC date (otherwise the test would prove nothing)
    expect(expected.slice(0, 10)).not.toBe(now.toISOString().slice(0, 10));
  });

  it('validatePeriodEntry rejects malformed/inverted dates and an empty/too-long name', () => {
    expect(validatePeriodEntry({ name: 'X', startsOn: 'not-a-date', endsOn: null })?.error).toMatch('startsOn');
    expect(validatePeriodEntry({ name: 'X', startsOn: '2026-13-01', endsOn: null })?.error).toMatch('startsOn'); // invalid month
    expect(validatePeriodEntry({ name: 'X', startsOn: '2026-02-30', endsOn: null })?.error).toMatch('startsOn'); // no rollover
    expect(validatePeriodEntry({ name: 'X', startsOn: '2026-06-10', endsOn: '2026-06-01' })?.error).toMatch('endsOn'); // inverted
    expect(validatePeriodEntry({ name: '', startsOn: '2026-06-01', endsOn: null })?.error).toMatch('name');
    expect(validatePeriodEntry({ name: 'x'.repeat(101), startsOn: '2026-06-01', endsOn: null })?.error).toMatch('name');
  });

  // I18N-003: every validation branch has a stable `code` — that's what the client translates.
  it('validatePeriodEntry returns a stable code per error branch', () => {
    expect(validatePeriodEntry({ name: '', startsOn: '2026-06-01', endsOn: null })?.code).toBe('name_required');
    expect(validatePeriodEntry({ name: 'x'.repeat(101), startsOn: '2026-06-01', endsOn: null })?.code).toBe('name_too_long');
    expect(validatePeriodEntry({ name: 'X', startsOn: 'not-a-date', endsOn: null })?.code).toBe('invalid_starts_on');
    expect(validatePeriodEntry({ name: 'X', startsOn: '2026-06-01', endsOn: 'not-a-date' })?.code).toBe('invalid_ends_on');
    expect(validatePeriodEntry({ name: 'X', startsOn: '2026-06-10', endsOn: '2026-06-01' })?.code).toBe('period_end_before_start');
  });

  it('validatePeriodEntry accepts valid cases, including endsOn == startsOn and endsOn null', () => {
    expect(validatePeriodEntry({ name: 'X', startsOn: '2026-06-01', endsOn: '2026-06-01' })).toBeNull();
    expect(validatePeriodEntry({ name: 'X', startsOn: '2026-06-01', endsOn: null })).toBeNull();
  });

  it('validatePeriodPatch rejects an unknown field and does not validate dates broken by the merge', () => {
    const cur = { id: 1, name: 'X', startsOn: '2026-06-01', endsOn: '2026-06-30' };
    expect(validatePeriodPatch(cur, { extra: true })?.error).toMatch('unknown field');
    expect(validatePeriodPatch(cur, { extra: true })?.code).toBe('unknown_field');
    expect(validatePeriodPatch(cur, { startsOn: 'not-a-date' })?.error).toMatch('startsOn');
    expect(validatePeriodPatch(cur, { endsOn: '2026-01-01' })?.error).toMatch('endsOn'); // becomes earlier than the current startsOn
    expect(validatePeriodPatch(cur, { endsOn: '2026-01-01' })?.code).toBe('period_end_before_start');
    expect(validatePeriodPatch(cur, { name: 'Y' })).toBeNull();
  });
});
