// web/src/portal/maskNames.test.ts
// Covers exactly the two guarantees: the Owner stays intact
// (isMe) and the synthetic name is stable by primaryId (same player = same
// name in any response in the session) — plus the contract's "no id"
// shapes (reencontro, boostSpent, timeline), which depend on the SAME
// mapping so they don't drift from the `players[]` roster.
import { describe, expect, it } from 'vitest';
import { maskNames } from './maskNames';
import type { MatchDetail, MatchPlayerRow, CatalogEntry } from './api';

function player(over: Partial<MatchPlayerRow> & { primaryId: string; name: string; isMe: boolean }): MatchPlayerRow {
  return { team: 0, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, rating: 0, touches: 0, ...over };
}

describe('maskNames — MatchPlayerRow (isMe)', () => {
  it('keeps the Owner\'s real name (isMe: true) intact', () => {
    const rows = [player({ primaryId: 'me', name: 'VANTAGE', isMe: true })];
    const [out] = maskNames(rows);
    expect(out.name).toBe('VANTAGE');
  });

  it('replaces the name of anyone who isn\'t the Owner with a synthetic one from the vitrine roster', () => {
    const rows = [player({ primaryId: 'rand:1', name: 'PLAYER_A1', isMe: false })];
    const [out] = maskNames(rows);
    expect(out.name).not.toBe('PLAYER_A1');
    // the portal's roster (maskNames.ts) — 'Vantage' is left out on purpose (it's the VITRINE_ME)
    expect(['Halcyon', 'Ridgeback', 'Comet', 'Cinder']).toContain(out.name.replace(/ \d+$/, ''));
  });

  it('stability: same primaryId → same synthetic name across separate calls (different pages)', () => {
    const a = maskNames([player({ primaryId: 'rand:9', name: 'Xeno_77', isMe: false })])[0];
    const b = maskNames([player({ primaryId: 'rand:9', name: 'nome mudou no meio tempo', isMe: false })])[0];
    expect(a.name).toBe(b.name);
  });

  it('a different primaryId can give a different synthetic name (no forced collision)', () => {
    const x = maskNames([player({ primaryId: 'rand:1', name: 'A', isMe: false })])[0];
    const y = maskNames([player({ primaryId: 'rand:2', name: 'B', isMe: false })])[0];
    // not an absolute guarantee (the hash can collide), but with the current roster/hash these two don't collide
    expect(x.name).not.toBe(y.name);
  });

  it('doesn\'t mutate the input array/object', () => {
    const rows = [player({ primaryId: 'rand:1', name: 'PLAYER_A1', isMe: false })];
    maskNames(rows);
    expect(rows[0].name).toBe('PLAYER_A1');
  });
});

describe('maskNames — Psyonix bot (BOT_ prefix): keeps the real name', () => {
  it('players[]: BOT_C4L3B3 is not masked', () => {
    const rows = [player({ primaryId: 'bot:1', name: 'BOT_C4L3B3', isMe: false })];
    const [out] = maskNames(rows);
    expect(out.name).toBe('BOT_C4L3B3');
  });
});

describe('maskNames — CatalogEntry (Players/reencontro): no isMe, always "other"', () => {
  it('masks every catalog entry (never the Owner)', () => {
    const catalog: CatalogEntry[] = [
      { primaryId: 'rand:1', name: 'PLAYER_A1', matchesTogether: 5, asAlly: 3, asOpponent: 2, winsWith: 2, lossesWith: 1, winsAgainst: 1, lossesAgainst: 1, lastSeen: '2026-01-01' },
    ];
    const [out] = maskNames(catalog);
    expect(out.name).not.toBe('PLAYER_A1');
  });

  it('reencontro ({name,n}, no id): also masked, stable by the raw name', () => {
    const a = maskNames({ reencontro: [{ name: 'Xeno_77', n: 4 }] });
    const b = maskNames({ reencontro: [{ name: 'Xeno_77', n: 4 }] });
    expect(a.reencontro[0].name).not.toBe('Xeno_77');
    expect(a.reencontro[0].name).toBe(b.reencontro[0].name);
  });
});

describe('maskNames — MatchDetail: players[] + timeline + styleBadges + boostSpent stay consistent', () => {
  function fixture(): MatchDetail {
    return {
      id: 1, guid: null, startedAt: '2026-01-01T00:00:00Z', endedAt: null, map: null,
      team0Score: 1, team1Score: 2, myTeam: 0, result: 'loss', endedReason: null,
      overtime: true, otSeconds: 30, minutes: 6, possession: [0.55, 0.45],
      boostSpent: { Alice: 40, Carol: 60 },
      players: [
        { primaryId: 'p1', name: 'Alice', team: 0, isMe: false, score: 300, goals: 1, assists: 0, saves: 0, shots: 2, demos: 0, rating: 6, touches: 40 },
        { primaryId: 'p2', name: 'Carol', team: 0, isMe: true, score: 250, goals: 0, assists: 1, saves: 1, shots: 0, demos: 0, rating: 5, touches: 35 },
      ],
      timeline: [
        { type: 'Goal', playerName: 'Alice', gameTime: 150, metadata: {}, lastTouchName: 'Carol' },
        { type: 'Assist', playerName: 'Carol', gameTime: 151, metadata: {}, lastTouchName: null },
      ],
      styleBadges: [{ type: 'sniper', playerId: 1, playerName: 'Alice', count: 3 }],
    };
  }

  it('players[]: Owner (Carol/isMe) stays intact; Alice is masked', () => {
    const out = maskNames(fixture());
    const carol = out.players.find((p) => p.primaryId === 'p2')!;
    const alice = out.players.find((p) => p.primaryId === 'p1')!;
    expect(carol.name).toBe('Carol');
    expect(alice.name).not.toBe('Alice');
  });

  it('boostSpent, timeline.playerName/lastTouchName, and styleBadges use the SAME synthetic name from players[]', () => {
    const out = maskNames(fixture());
    const aliceSynthetic = out.players.find((p) => p.primaryId === 'p1')!.name;

    expect(Object.keys(out.boostSpent).sort()).toEqual(['Carol', aliceSynthetic].sort());
    expect(out.boostSpent['Carol']).toBe(60); // Owner: real key stays intact
    expect(out.boostSpent[aliceSynthetic]).toBe(40);

    expect(out.timeline[0].playerName).toBe(aliceSynthetic);
    expect(out.timeline[0].lastTouchName).toBe('Carol'); // the Owner made the last touch: real name
    expect(out.timeline[1].playerName).toBe('Carol'); // the Owner got the assist: real name

    expect(out.styleBadges[0].playerName).toBe(aliceSynthetic);
  });

  it('doesn\'t mutate the input MatchDetail', () => {
    const fx = fixture();
    maskNames(fx);
    expect(fx.players[0].name).toBe('Alice');
    expect(fx.boostSpent.Alice).toBe(40);
  });
});

// Multi-profile owner: GET /api/me goes through the same mask. The Owner's profiles come with `isMe: true`
// and keep the real name; candidates are other people and become synthetic.
describe('maskNames — the Owner\'s profiles (GET /api/me)', () => {
  const me = {
    primaryId: 'Epic|2|0', name: 'RealNick',
    profiles: [
      { primaryId: 'Steam|1|0', name: 'RealNick', isMe: true, lastSeen: '2026-01-01T00:00:00Z', matches: 10 },
      { primaryId: 'Epic|2|0', name: 'RealNick', isMe: true, lastSeen: '2026-01-02T00:00:00Z', matches: 4 },
    ],
    candidates: [{ primaryId: 'Epic|9|0', name: 'Stranger_77', matches: 3, sameName: false, suggested: true, dismissed: false, sharedMatches: 0 }],
    suggestions: 'on', orphanMatches: 3,
  };

  it('both Owner profiles keep the real name; the candidate gets a synthetic one', () => {
    const out = maskNames(me);
    expect(out.profiles.map((p) => p.name)).toEqual(['RealNick', 'RealNick']);
    expect(out.candidates[0].name).not.toBe('Stranger_77');
    expect(['Halcyon', 'Ridgeback', 'Comet', 'Cinder']).toContain(out.candidates[0].name.replace(/ \d+$/, ''));
  });

  it('the candidate\'s synthetic name is stable by primaryId across calls', () => {
    expect(maskNames(me).candidates[0].name).toBe(maskNames({ ...me, orphanMatches: 0 }).candidates[0].name);
  });
});
