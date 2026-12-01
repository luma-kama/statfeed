import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.js';
import { RL_PLAYLISTS, RL_RANKS, addRank, rankHistory, latestRanks, validateRankEntry } from '../src/ranks.js';

describe('ranks', () => {
  it('exposes the RL vocabulary', () => {
    expect(RL_PLAYLISTS).toContain('2v2');
    expect(RL_RANKS).toContain('Grand Champion');
    expect(RL_RANKS[0]).toBe('Bronze');
  });

  it('adds and lists history per playlist', () => {
    const db = openDb(':memory:');
    addRank(db, { playlist: '2v2', rank: 'Diamond', division: 2, recordedAt: '2026-06-01' });
    addRank(db, { playlist: '2v2', rank: 'Champion', division: 1, recordedAt: '2026-06-20' });
    addRank(db, { playlist: '3v3', rank: 'Platinum', division: 3, recordedAt: '2026-06-10' });
    const h = rankHistory(db, '2v2');
    expect(h).toHaveLength(2);
    expect(h[0].rank).toBe('Diamond'); // chronological
    expect(h[1].rank).toBe('Champion');
  });

  it('latestRanks returns the most recent per playlist', () => {
    const db = openDb(':memory:');
    addRank(db, { playlist: '2v2', rank: 'Diamond', division: 2, recordedAt: '2026-06-01' });
    addRank(db, { playlist: '2v2', rank: 'Champion', division: 1, recordedAt: '2026-06-20' });
    const latest = latestRanks(db);
    expect(latest.find((r) => r.playlist === '2v2')?.rank).toBe('Champion');
  });

  it('validateRankEntry rejects values outside the domain', () => {
    expect(validateRankEntry({ playlist: '4v4', rank: 'Admin', division: 999, recordedAt: 'not-a-date' })).toEqual({ error: 'invalid playlist', code: 'invalid_playlist' });
    expect(validateRankEntry({ playlist: '2v2', rank: 'Admin', division: null, recordedAt: '2026-06-01' })).toEqual({ error: 'invalid rank', code: 'invalid_rank' });
    expect(validateRankEntry({ playlist: '2v2', rank: 'Diamond', division: 5, recordedAt: '2026-06-01' })).toEqual({ error: 'division must be 1-4 or null', code: 'invalid_division' });
    expect(validateRankEntry({ playlist: '2v2', rank: 'Diamond', division: 0, recordedAt: '2026-06-01' })).toEqual({ error: 'division must be 1-4 or null', code: 'invalid_division' });
    expect(validateRankEntry({ playlist: '2v2', rank: 'Diamond', division: 2, recordedAt: 'not-a-date' })).toEqual({ error: 'invalid recordedAt', code: 'invalid_recorded_at' });
  });

  it('validateRankEntry accepts valid cases and the 1/4/null bounds', () => {
    expect(validateRankEntry({ playlist: '2v2', rank: 'Diamond', division: 1, recordedAt: '2026-06-01' })).toBeNull();
    expect(validateRankEntry({ playlist: '2v2', rank: 'Diamond', division: 4, recordedAt: '2026-06-01' })).toBeNull();
    expect(validateRankEntry({ playlist: '2v2', rank: 'Diamond', division: null, recordedAt: '2026-06-01' })).toBeNull();
  });
});
