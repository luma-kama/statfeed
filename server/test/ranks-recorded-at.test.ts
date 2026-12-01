// server/test/ranks-recorded-at.test.ts
// `recordedAt` of a rank entry is a calendar DATE in strict YYYY-MM-DD — the same ruler as a period's `startsOn`
// (periods.ts) — and not "anything Date.parse can read". V8's legacy parser accepts free text around a year, so
// `<img src=x onerror=alert(1)> 2026` used to pass as a valid date and was stored, for the portal's tooltip to render.
import { afterEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../src/db.js';
import { registerApi } from '../src/api.js';
import { validatePeriodEntry } from '../src/periods.js';
import { validateRankEntry } from '../src/ranks.js';

const ENTRY = { playlist: '2v2', rank: 'Diamond', division: 2 as number | null };
const refusal = { error: 'invalid recordedAt', code: 'invalid_recorded_at' };
const check = (recordedAt: unknown) => validateRankEntry({ ...ENTRY, recordedAt: recordedAt as string });

// What `Date.parse` ACCEPTS today but is not a date. The first two are stored-XSS payloads.
const HOSTILE = [
  '<img src=x onerror=alert(1)> 2026',
  'Jun 1 2026 (<img src=x onerror=alert(1)>)',
  'foo 2026',
  '2026',
  '1',
  '2026-02-30', // rolls over to March 2 under Date.parse
  '2026-06-01T12:00:00Z', // a timestamp is not a calendar date; the portal only ever sends dates
];
// What it rejects too, plus the shapes a strict format must refuse.
const MALFORMED = [
  '2026-06-01<img src=x onerror=alert(1)>',
  '2026-06-01 <svg/onload=alert(1)>',
  '<2026-06-01>',
  'not-a-date',
  '2026-13-01',
  '2026-00-10',
  '2026-06-00',
  '2026-6-1',
  '2026/06/01',
  ' 2026-06-01',
  '2026-06-01 ',
  '2026-06-01\n',
  '２０２６-06-01', // full-width digits: `\d` in a JS regex is ASCII-only, and must stay so
  '',
];

describe('validateRankEntry — recordedAt is a strict calendar date', () => {
  it('accepts real dates, leap day included', () => {
    for (const ok of ['2026-06-01', '2024-02-29', '2026-12-31', '2026-01-01']) expect(check(ok), ok).toBeNull();
  });

  it.each([...HOSTILE, ...MALFORMED])('refuses %j', (bad) => {
    expect(check(bad)).toEqual(refusal);
  });

  it('refuses Feb 29 of a year that is not a leap year', () => {
    expect(check('2026-02-29')).toEqual(refusal);
    expect(check('2100-02-29')).toEqual(refusal);
  });

  it('refuses anything that is not a string, even when String() of it would look like a date', () => {
    for (const bad of [20260601, null, undefined, {}, ['2026-06-01'], true, new Date('2026-06-01')]) {
      expect(check(bad), String(bad)).toEqual(refusal);
    }
  });

  it('keeps the other fields\' verdicts and their order: playlist, then rank, then division, then date', () => {
    expect(validateRankEntry({ playlist: '4v4', rank: 'Admin', division: 999, recordedAt: '<x>' })).toMatchObject({ code: 'invalid_playlist' });
    expect(validateRankEntry({ playlist: '2v2', rank: 'Admin', division: 999, recordedAt: '<x>' })).toMatchObject({ code: 'invalid_rank' });
    expect(validateRankEntry({ playlist: '2v2', rank: 'Diamond', division: 999, recordedAt: '<x>' })).toMatchObject({ code: 'invalid_division' });
    expect(validateRankEntry({ playlist: '2v2', rank: 'Diamond', division: 1, recordedAt: '<x>' })).toMatchObject({ code: 'invalid_recorded_at' });
  });

  it('is the SAME ruler as a period\'s startsOn: both agree on every probe, valid or not', () => {
    const probes = ['2026-06-01', '2024-02-29', '2026-02-29', '2026-02-30', '2026-13-01', '2026-06-1', '0050-01-01', '9999-12-31',
      ...HOSTILE, ...MALFORMED];
    for (const p of probes) {
      const asPeriod = validatePeriodEntry({ name: 'x', startsOn: p, endsOn: null }) === null;
      expect(check(p) === null, `${JSON.stringify(p)} (period says ${asPeriod ? 'valid' : 'invalid'})`).toBe(asPeriod);
    }
  });
});

describe('POST /api/ranks — a hostile recordedAt never reaches the table', () => {
  let app: FastifyInstance;
  afterEach(async () => app?.close());

  function build() {
    const db = openDb(':memory:');
    app = Fastify();
    registerApi(app, db);
    return db;
  }
  const post = (payload: unknown) => app.inject({ method: 'POST', url: '/api/ranks', payload: payload as object });
  const rows = (db: ReturnType<typeof build>) => (db.prepare('SELECT COUNT(*) AS n FROM rank_entries').get() as { n: number }).n;

  it('answers 400 with the stable code and inserts no row, for each hostile value', async () => {
    const db = build();
    for (const bad of [...HOSTILE, '2026-06-01<img src=x onerror=alert(1)>']) {
      const res = await post({ ...ENTRY, recordedAt: bad });
      expect(res.statusCode, bad).toBe(400);
      expect(res.json(), bad).toEqual(refusal);
    }
    expect(rows(db)).toBe(0);
  });

  it('a number or an array in recordedAt is refused as well (the body is not type-checked by the framework)', async () => {
    const db = build();
    for (const bad of [20260601, ['2026-06-01'], { y: 2026 }, true]) {
      const res = await post({ ...ENTRY, recordedAt: bad });
      expect(res.statusCode, JSON.stringify(bad)).toBe(400);
      expect(res.json(), JSON.stringify(bad)).toMatchObject({ code: 'invalid_recorded_at' });
    }
    expect(rows(db)).toBe(0);
  });

  it('a real date is stored verbatim and read back unchanged', async () => {
    const db = build();
    const res = await post({ ...ENTRY, recordedAt: '2026-06-01' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ playlist: '2v2', rank: 'Diamond', division: 2, recordedAt: '2026-06-01' });
    expect(rows(db)).toBe(1);
    const latest = (await app.inject({ method: 'GET', url: '/api/ranks' })).json().latest;
    expect(latest).toHaveLength(1);
    expect(latest[0].recordedAt).toBe('2026-06-01');
  });
});
