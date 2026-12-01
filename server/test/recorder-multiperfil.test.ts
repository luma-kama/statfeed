// server/test/recorder-multiperfil.test.ts
// "One Owner, several Profiles" in the recorder:
// what the recorder SHOWS live (myRating, session block, reunion card, records, podium isMe) and
// WRITES (matches.result) reads the Owner through the titular rule in owner.ts, never through
// "the first is_me row". Everything here goes through the real Recorder, like production.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { recoverOpenState } from '../src/boot-recover.js';
import type { Db } from '../src/db.js';
import { openDb } from '../src/db.js';
import { addProfile, removeProfile } from '../src/owner.js';
import { Recorder, deriveResultOf, type LastGoal } from '../src/recorder.js';

const A = { PrimaryId: 'Steam|a|0', Name: 'Orion' }; // the older profile (smaller players.id) = titular
const B = { PrimaryId: 'Epic|b|0', Name: 'OrionEpic' };
const X = { PrimaryId: 'PS4|x|0', Name: 'rival' };
const Y = { PrimaryId: 'PS4|y|0', Name: 'friend' };

type Sink = { live: any[]; ended: any[]; reencontro: any[]; goal: LastGoal[] };

function setup(): { db: Db; rec: Recorder; out: Sink } {
  const db = openDb(':memory:');
  const rec = new Recorder(db);
  rec.sessionStarted('raw.json');
  const out: Sink = { live: [], ended: [], reencontro: [], goal: [] };
  rec.on('live', (m) => out.live.push(m));
  rec.on('match-ended', (m) => out.ended.push(m));
  rec.on('reencontro', (m) => out.reencontro.push(m));
  rec.on('goal', (m: { goal: LastGoal }) => out.goal.push(m.goal));
  return { db, rec, out };
}

const player = (p: { PrimaryId: string; Name: string }, team: number) => ({ ...p, TeamNum: team, Score: 0 });
const confirm = (db: Db, ...ids: string[]) => {
  for (const id of ids) db.prepare('UPDATE players SET is_me = 1 WHERE primary_id = ?').run(id);
};
const stretch = (db: Db, guid: string) => {
  const { s } = db.prepare('SELECT started_at AS s FROM matches WHERE match_guid = ?').get(guid) as { s: string };
  db.prepare('UPDATE matches SET started_at = ? WHERE match_guid = ?').run(new Date(Date.parse(s) - 6 * 60_000).toISOString(), guid);
};

/** One whole match through the real path. `confirmWhen`: 'start' = marked before the first UpdateState (needs the rows
 *  to exist, so the profiles are inserted by an earlier match) — default marks right after the first UpdateState. */
function play(
  db: Db,
  rec: Recorder,
  guid: string,
  players: ReturnType<typeof player>[],
  score: [number, number],
  opts: { mvp?: { PrimaryId: string; Name: string }; goalWithEcho?: { PrimaryId: string; Name: string }; mark?: string[]; saves?: { PrimaryId: string; Name: string }[] } = {},
): void {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: guid } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: guid, Teams: [{ Score: score[0] }, { Score: score[1] }], Players: players } });
    if (opts.mark) confirm(db, ...opts.mark);
    // a Save raises the raw impact of whoever makes it: different players get DIFFERENT live ratings
    if (opts.saves) vi.setSystemTime(Date.now() + 5 * 60_000); // 5 min in: the live rating is no longer pinned to the 6.5 anchor
    for (const who of opts.saves ?? []) rec.handle({ event: 'StatfeedEvent', data: { EventName: 'Save', Player: who } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: guid, Teams: [{ Score: score[0] }, { Score: score[1] }], Players: players } });
    if (opts.goalWithEcho) {
      // a real goal and its replay echo: the Goal stat_event gets its shotDist/height written at the echo
      const who = opts.goalWithEcho;
      rec.handle({ event: 'RoundStarted', data: {} });
      rec.handle({ event: 'BallHit', data: { Players: [{ Name: who.Name, TeamNum: 0 }], Ball: { Location: { X: 100, Y: 3000, Z: 200 } } } });
      rec.handle({ event: 'GoalScored', data: { MatchGuid: guid, GoalSpeed: 77, Scorer: { Name: who.Name, TeamNum: 0 } } });
      rec.handle({ event: 'GoalReplayStart', data: {} });
      rec.handle({ event: 'GoalScored', data: { MatchGuid: guid, GoalSpeed: 0, ImpactLocation: { X: 417.06, Y: 5226.25, Z: 97.85 }, Scorer: { Name: '' } } });
      rec.handle({ event: 'GoalReplayEnd', data: {} });
    }
    if (opts.mvp) rec.handle({ event: 'StatfeedEvent', data: { EventName: 'MVP', Player: opts.mvp } });
    stretch(db, guid);
    rec.handle({ event: 'MatchEnded', data: {} });
  } finally {
    vi.useRealTimers(); // a throw in the middle must not leave a fake clock for the next tests
  }
}

const result = (db: Db, guid: string) =>
  (db.prepare('SELECT result AS r FROM matches WHERE match_guid = ?').get(guid) as { r: string | null }).r;

describe('T2 — recorder reads the Owner through the titular', () => {
  it('Z — zero state: no Owner means myRating null, result null, session 0-0, reunion as before', () => {
    const { db, rec, out } = setup();
    play(db, rec, 'G1', [player(A, 0), player(X, 1)], [3, 1]);
    expect(out.live.length).toBeGreaterThan(0);
    expect(out.live.every((l) => l.myRating === null)).toBe(true);
    expect(out.ended[0].result).toBeNull();
    expect(out.ended[0].session).toMatchObject({ wins: 0, losses: 0, goalDiff: 0, mvps: 0, avgRating: 0 });
    expect(result(db, 'G1')).toBeNull();
    expect(out.ended[0].scores.every((s: { isMe: boolean }) => s.isMe === false)).toBe(true);
    // reunion with the rival still fires on the 2nd match (nobody is spared without an Owner... except nobody is confirmed)
    out.reencontro.length = 0;
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G2' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G2', Players: [player(A, 0), player(X, 1)] } });
    expect(out.reencontro.map((r) => r.primaryId).sort()).toEqual([A.PrimaryId, X.PrimaryId].sort());
  });

  it('D — A and B confirmed, match played with B: live.myRating is B\'s, result is W/L from B, session sums both profiles', () => {
    const { db, rec, out } = setup();
    // match 1 with A (+ marks A and B-to-be exist: B shows up in a lobby match first so the row exists)
    play(db, rec, 'G1', [player(A, 0), player(X, 1)], [3, 1], { mark: [A.PrimaryId], mvp: A });
    play(db, rec, 'GB0', [player(B, 0), player(Y, 1)], [0, 0]); // gives B a players row (an abandoned fragment)
    confirm(db, B.PrimaryId);
    out.live.length = 0;
    const g1Ended = out.ended[0];
    out.ended.length = 0;
    play(db, rec, 'G2', [player(B, 1), player(X, 0)], [2, 4], { mvp: B, saves: [B, B] }); // B's team (1) wins 4-2
    const frame = out.live.at(-1);
    const bCard = frame.players.find((p: { primaryId: string }) => p.primaryId === B.PrimaryId);
    expect(frame.myRating).not.toBeNull();
    expect(frame.myRating).toBe(bCard.rating);
    const xCard = frame.players.find((p: { primaryId: string }) => p.primaryId === X.PrimaryId);
    expect(bCard.rating).not.toBe(xCard.rating); // the ratings differ, so reading the wrong profile would not pass
    expect(result(db, 'G2')).toBe('win');
    expect(out.ended[0].result).toBe('win');
    const s = out.ended[0].session;
    expect(s.wins).toBe(2);
    expect(s.losses).toBe(0);
    expect(s.goalDiff).toBe(2 + 2); // G1: 3-1 as A, G2: 4-2 as B
    expect(s.mvps).toBe(2);
    // the session average is the mean of the TITULAR's podium rating in each decisive match (A in G1, B in G2)
    const rated = (e: { scores: { isMe: boolean; rating: number }[] }) => e.scores.find((r) => r.isMe)!.rating;
    expect(s.avgRating).toBe(Math.round(((rated(g1Ended) + rated(out.ended[0])) / 2) * 10) / 10);
    // the only podium row flagged isMe is B's
    expect(out.ended[0].scores.filter((r: { isMe: boolean }) => r.isMe).map((r: { name: string }) => r.name)).toEqual([B.Name]);
  });

  it('D — no reunion card for A or B, in either direction', () => {
    const { db, rec, out } = setup();
    play(db, rec, 'G1', [player(A, 0), player(B, 0), player(X, 1)], [1, 0], { mark: [A.PrimaryId, B.PrimaryId] });
    out.reencontro.length = 0;
    // 2nd match: A and B present again with X (history exists for all three)
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G2' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G2', Players: [player(A, 0), player(B, 0), player(X, 1)] } });
    expect(out.reencontro.map((r) => r.primaryId)).toEqual([X.PrimaryId]);
  });

  it('4 — Owner absent from the match: myRating is null (used to be a ghost number)', () => {
    const { db, rec, out } = setup();
    play(db, rec, 'G1', [player(A, 0), player(X, 1)], [1, 0], { mark: [A.PrimaryId] });
    out.live.length = 0;
    out.ended.length = 0;
    play(db, rec, 'G2', [player(X, 0), player(Y, 1)], [2, 1]); // somebody else at the PC
    expect(out.live.length).toBeGreaterThan(0);
    expect(out.live.every((l) => l.myRating === null)).toBe(true);
    expect(out.ended[0].result).toBeNull();
    expect(result(db, 'G2')).toBeNull();
    // and the session does not count it as a decisive match
    expect(out.ended[0].session).toMatchObject({ wins: 1, losses: 0 });
  });

  it('M — profile marked after the first UpdateState and before MatchEnded: next live has myRating, result is set, session counts it', () => {
    const { db, rec, out } = setup();
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    const st = { MatchGuid: 'G1', Teams: [{ Score: 2 }, { Score: 0 }], Players: [player(B, 0), player(X, 1)] };
    rec.handle({ event: 'UpdateState', data: st });
    expect(out.live.at(-1).myRating).toBeNull();
    confirm(db, B.PrimaryId);
    rec.handle({ event: 'UpdateState', data: st });
    expect(out.live.at(-1).myRating).not.toBeNull();
    stretch(db, 'G1');
    rec.handle({ event: 'MatchEnded', data: {} });
    expect(out.ended[0].result).toBe('win');
    expect(out.ended[0].session).toMatchObject({ wins: 1, losses: 0 });
  });

  it('1 — A and B in the same match, opposite teams: result and myRating from A (smaller id); isMe only on A\'s row even when B is the MVP', () => {
    const { db, rec, out } = setup();
    play(db, rec, 'G1', [player(A, 0), player(B, 1), player(X, 0), player(Y, 1)], [3, 1], { mark: [A.PrimaryId, B.PrimaryId], mvp: B, saves: [B, B] });
    const frame = out.live.at(-1);
    const aCard = frame.players.find((p: { primaryId: string }) => p.primaryId === A.PrimaryId);
    const bCard = frame.players.find((p: { primaryId: string }) => p.primaryId === B.PrimaryId);
    expect(aCard.rating).not.toBe(bCard.rating);
    expect(frame.myRating).toBe(aCard.rating);
    expect(out.ended[0].result).toBe('win'); // A's team 0 won 3-1, B lost
    expect(result(db, 'G1')).toBe('win');
    const rows = out.ended[0].scores as { name: string; isMe: boolean }[];
    expect(rows.find((r) => r.name === A.Name)!.isMe).toBe(true);
    expect(rows.find((r) => r.name === B.Name)!.isMe).toBe(false);
    expect(rows.filter((r) => r.isMe)).toHaveLength(1);
  });

  it('9a — a stored win of a profile that was removed (no other profile in it) is not a decisive match of the session', () => {
    const { db, rec, out } = setup();
    play(db, rec, 'G1', [player(A, 0), player(X, 1)], [3, 1], { mark: [A.PrimaryId] });
    play(db, rec, 'G2', [player(B, 0), player(Y, 1)], [3, 0], { mark: [B.PrimaryId] });
    expect(removeProfile(db, B.PrimaryId)).toBe(true);
    expect(result(db, 'G2')).toBe('win'); // stored result is never rewritten
    out.ended.length = 0;
    play(db, rec, 'G3', [player(A, 0), player(X, 1)], [1, 2]);
    expect(out.ended[0].session).toMatchObject({ wins: 1, losses: 1 }); // G1 win + G3 loss; G2 (B's) is out
    // reunion history of Y (played G2 as B's teammate): result and wasAlly are null — no Owner in that match anymore
    out.reencontro.length = 0;
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G4' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G4', Players: [player(A, 0), player(Y, 1)] } });
    const card = out.reencontro.find((r) => r.primaryId === Y.PrimaryId)!;
    expect(card.history[0]).toMatchObject({ matchGuid: 'G2', result: null, wasAlly: null });
  });

  it('9b — opposite teams: A titular wins (row stays win); A is removed, B becomes titular: session counts a LOSS, reunion history says loss', () => {
    const { db, rec, out } = setup();
    play(db, rec, 'G1', [player(A, 0), player(B, 1), player(X, 1)], [3, 1], { mark: [A.PrimaryId, B.PrimaryId] });
    expect(result(db, 'G1')).toBe('win');
    removeProfile(db, A.PrimaryId);
    expect(result(db, 'G1')).toBe('win'); // not rewritten...
    out.ended.length = 0;
    play(db, rec, 'G2', [player(B, 0), player(Y, 1)], [0, 0]); // a fragment (tie): only to close a match and read the session
    expect(out.ended[0].session).toMatchObject({ wins: 0, losses: 1 }); // ...and not read: B (team 1) lost 3-1
    out.reencontro.length = 0;
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G3' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G3', Players: [player(B, 0), player(X, 1)] } });
    const card = out.reencontro.find((r) => r.primaryId === X.PrimaryId)!;
    expect(card.history.find((h: { matchGuid: string }) => h.matchGuid === 'G1')).toMatchObject({ result: 'loss', wasAlly: true });
  });
});

describe('T2 — personal records follow the titular and resolve the author by id', () => {
  const seedGoal = (db: Db, who: { PrimaryId: string; Name: string }, speed: number, guid: string) => {
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES (?, ?, 't', 't') ON CONFLICT(primary_id) DO NOTHING").run(who.PrimaryId, who.Name);
    const pid = (db.prepare('SELECT id FROM players WHERE primary_id = ?').get(who.PrimaryId) as { id: number }).id;
    const mid = Number(db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, '2026-01-01', ?)").run(guid).lastInsertRowid);
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, 0)').run(mid, pid);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (?, ?, 'Goal', 100, ?)").run(mid, pid, JSON.stringify({ goalSpeed: speed }));
  };
  const score = (rec: Recorder, guid: string, name: string, kmh: number, team: number) => {
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({ event: 'GoalScored', data: { MatchGuid: guid, GoalSpeed: kmh, Scorer: { Name: name, TeamNum: team } } });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
  };

  it('D — the speed PB to beat holds goals of A AND B', () => {
    const { db, rec, out } = setup();
    seedGoal(db, A, 80, 'OLD-A');
    seedGoal(db, B, 120, 'OLD-B');
    confirm(db, A.PrimaryId, B.PrimaryId);
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: [player(A, 0), player(X, 1)] } });
    score(rec, 'G1', A.Name, 100, 0); // above A's 80, below B's 120: not a record
    expect(out.goal.at(-1)!.speedRecord).toBe(false);
    score(rec, 'G1', A.Name, 130, 0);
    expect(out.goal.at(-1)!.speedRecord).toBe(true);
  });

  it('a third party with the Owner\'s nick in the match is ambiguous: no record, and it does not move the PB', () => {
    const { db, rec, out } = setup();
    seedGoal(db, A, 80, 'OLD-A');
    confirm(db, A.PrimaryId);
    const impostor = { PrimaryId: 'PS4|imp|0', Name: A.Name };
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: [player(A, 0), player(impostor, 1)] } });
    score(rec, 'G1', A.Name, 200, 1);
    expect(out.goal.at(-1)!.speedRecord).toBe(false);
    score(rec, 'G1', A.Name, 90, 0); // PB is still 80 in memory — also ambiguous, still no record
    expect(out.goal.at(-1)!.speedRecord).toBe(false);
  });

  it('a third party with the same nick as the Owner, with the Owner NOT in the match, does not trigger a record', () => {
    const { db, rec, out } = setup();
    seedGoal(db, A, 80, 'OLD-A');
    confirm(db, A.PrimaryId);
    const impostor = { PrimaryId: 'PS4|imp|0', Name: A.Name };
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: [player(impostor, 0), player(X, 1)] } });
    score(rec, 'G1', A.Name, 200, 0);
    expect(out.goal.at(-1)!.speedRecord).toBe(false);
  });

  it('a profile of a different nick (B) scoring is recognised as the Owner\'s', () => {
    const { db, rec, out } = setup();
    seedGoal(db, A, 80, 'OLD-A');
    confirm(db, A.PrimaryId);
    seedGoal(db, B, 10, 'OLD-B');
    confirm(db, B.PrimaryId);
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: [player(B, 0), player(X, 1)] } });
    score(rec, 'G1', B.Name, 95, 0);
    expect(out.goal.at(-1)!.speedRecord).toBe(true); // used to be false: "myName()" was A's
  });
});

describe('T2 — boot recovery closes the match from the titular', () => {
  // The state a power outage leaves: a decided match open with B in it, and a raw whose last byte is 10 min after the start.
  const outage = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-t2-boot-'));
    const rawPath = path.join(dir, 'session-1.raw.json');
    fs.writeFileSync(rawPath, '');
    fs.utimesSync(rawPath, new Date('2026-08-28T20:10:00.000Z'), new Date('2026-08-28T20:10:00.000Z'));
    const db = openDb(':memory:');
    const rec = new Recorder(db, () => '2026-08-28T20:00:00.000Z');
    rec.sessionStarted(rawPath);
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-B' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-B', Teams: [{ Score: 1 }, { Score: 3 }], Game: { TimeSeconds: 120 }, Players: [player(A, 0), player(B, 1), player(X, 0)] },
    });
    return { db, dir };
  };
  const row = (db: Db) => db.prepare("SELECT result, ended_reason FROM matches WHERE match_guid = 'G-B'").get();

  it('B — match opened with B (the only confirmed profile), process dead: recoverOpenState closes the forfeit with B\'s win', () => {
    const { db, dir } = outage();
    db.prepare('UPDATE players SET is_me = 1 WHERE primary_id = ?').run(B.PrimaryId);
    recoverOpenState(db, () => '2026-08-29T12:00:00.000Z');
    expect(row(db)).toEqual({ result: 'win', ended_reason: 'forfeit' }); // B is on team 1, which leads 3-1
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('B — two profiles in the match, opposite teams: the forfeit closes from the TITULAR (A, team 0, trailing)', () => {
    const { db, dir } = outage();
    confirm(db, A.PrimaryId, B.PrimaryId);
    recoverOpenState(db, () => '2026-08-29T12:00:00.000Z');
    expect(row(db)).toEqual({ result: 'loss', ended_reason: 'forfeit' });
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('T2 — parity: live with the Owner confirmed in flight × replay without Owner + addProfile', () => {
  const script = (rec: Recorder, db: Db, markInFlight: boolean) => {
    play(db, rec, 'P1', [player(A, 0), player(X, 1)], [3, 1], { mark: markInFlight ? [A.PrimaryId] : [], mvp: A, goalWithEcho: A });
    play(db, rec, 'P2', [player(B, 1), player(Y, 0)], [2, 0], { mark: markInFlight ? [B.PrimaryId] : [] });
    play(db, rec, 'P3', [player(A, 0), player(B, 1), player(X, 0)], [1, 4], { mvp: B });
  };
  const seed = (rec: Recorder) => {
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'SEED' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'SEED', Players: [player(A, 0), player(B, 1)] } });
    rec.handle({ event: 'MatchDestroyed', data: {} });
  };
  it('same matches.result in every match; identical stat_events (with metadata) and match_players', () => {
    const live = setup();
    seed(live.rec);
    script(live.rec, live.db, true); // profiles confirmed after the first UpdateState of each match
    const replay = setup();
    seed(replay.rec);
    script(replay.rec, replay.db, false); // nobody confirmed while recording
    expect(addProfile(replay.db, A.PrimaryId, true).status).toBe('ok');
    expect(addProfile(replay.db, B.PrimaryId, true).status).toBe('ok');

    const results = (db: Db) => db.prepare("SELECT match_guid AS g, result AS r FROM matches WHERE match_guid != 'SEED' ORDER BY match_guid").all();
    const events = (db: Db) =>
      db.prepare('SELECT m.match_guid AS g, se.type, se.player_id AS p, se.game_time AS gt, se.metadata AS md FROM stat_events se JOIN matches m ON m.id = se.match_id ORDER BY se.id').all();
    const rosters = (db: Db) =>
      db.prepare('SELECT m.match_guid AS g, mp.player_id AS p, mp.team, mp.score, mp.goals FROM match_players mp JOIN matches m ON m.id = mp.match_id ORDER BY m.match_guid, mp.player_id').all();
    expect(results(live.db)).toEqual(results(replay.db));
    expect((results(live.db) as { r: string }[]).map((r) => r.r)).toEqual(['win', 'loss', 'loss']);
    expect((events(live.db) as { type: string; md: string }[]).some((e) => e.type === 'Goal' && JSON.parse(e.md).shotDist > 22)).toBe(true); // the echo's write is in the comparison
    expect(events(live.db)).toEqual(events(replay.db));
    expect(rosters(live.db)).toEqual(rosters(replay.db));
  });
});

describe('T2 (addendum 8) — a repeated POST of the NON-titular profile writes from the titular\'s orientation', () => {
  it('A and B confirmed, in opposite teams, result still null: addProfile(B) fills it as A (the titular) sees the match', () => {
    const { db, rec } = setup();
    play(db, rec, 'G1', [player(A, 0), player(B, 1), player(X, 0)], [3, 1]); // nobody confirmed: result stays null
    expect(result(db, 'G1')).toBeNull();
    confirm(db, A.PrimaryId, B.PrimaryId); // direct flag, as in a database that already had both
    expect(addProfile(db, B.PrimaryId, true)).toEqual({ status: 'ok', resultsFilled: 1 }); // repeated click on the younger one
    expect(result(db, 'G1')).toBe('win'); // A (team 0) won 3-1; B's own view would be 'loss'
  });
});

describe('T2 (addendum 8) — deriveResultOf reads the titular, not "the first row the database happens to return"', () => {
  it('B\'s row is physically first, A is the titular: the result is from A\'s side', () => {
    const db = openDb(':memory:');
    db.pragma('foreign_keys = OFF');
    // NOTE: this is a guard of the ORDER BY, on a schema that does not exist in production. With the real unique
    // (match_id, player_id) index the old "first row" body happened to return the titular as well; the guarantee
    // worth keeping is that the answer follows the titular rule. It breaks if `ownerInMatch` stops reading by
    // `players.id` (the titular = the smallest id among the confirmed profiles of the match).
    // a match_players WITHOUT the (match_id, player_id) unique index: rows come back in insertion order, so a
    // query that just takes "the first confirmed row" gets B here, while the titular is the OLDEST profile (A)
    db.exec('DROP TABLE match_players; CREATE TABLE match_players (match_id INTEGER, player_id INTEGER, team INTEGER)');
    db.prepare("INSERT INTO players (id, primary_id, name, is_me, first_seen, last_seen) VALUES (1, ?, 'a', 1, 't', 't'), (2, ?, 'b', 1, 't', 't')").run(A.PrimaryId, B.PrimaryId);
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, 't', 'G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 2, 1)').run(); // B first, team 1
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run(); // A second, team 0
    expect(deriveResultOf(db, 1, 3, 1)).toBe('win'); // A (team 0) won; B's own view would be 'loss'
  });
});

describe('T2 — records are compared with EVERY profile\'s best at the instant of the goal', () => {
  const seedGoal = (db: Db, who: { PrimaryId: string; Name: string }, kmh: number, guid: string, dist?: number) => {
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES (?, ?, 't', 't') ON CONFLICT(primary_id) DO NOTHING").run(who.PrimaryId, who.Name);
    const pid = (db.prepare('SELECT id FROM players WHERE primary_id = ?').get(who.PrimaryId) as { id: number }).id;
    const mid = Number(db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, '2026-01-01', ?)").run(guid).lastInsertRowid);
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, 0)').run(mid, pid);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (?, ?, 'Goal', 100, ?)").run(mid, pid, JSON.stringify({ goalSpeed: kmh, ...(dist ? { shotDist: dist } : {}) }));
  };
  const goal = (rec: Recorder, who: string, kmh: number, team: number, echo = false) => {
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({ event: 'BallHit', data: { Players: [{ Name: who, TeamNum: team }], Ball: { Location: { X: 100, Y: 3000, Z: 200 } } } });
    rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: kmh, Scorer: { Name: who, TeamNum: team } } });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    if (echo) rec.handle({ event: 'GoalScored', data: { MatchGuid: 'G1', GoalSpeed: 0, ImpactLocation: { X: 417.06, Y: 5226.25, Z: 97.85 }, Scorer: { Name: '' } } }); // ~22.5 m
    rec.handle({ event: 'GoalReplayEnd', data: {} });
  };
  const open = (rec: Recorder, players: ReturnType<typeof player>[]) => {
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: players } });
  };

  it('a profile ADDED mid-match: B\'s old 120 is now the Owner\'s best, so B scoring 100 is NOT a record (it used to be)', () => {
    const { db, rec, out } = setup();
    seedGoal(db, A, 80, 'OLD-A');
    seedGoal(db, B, 120, 'OLD-B');
    confirm(db, A.PrimaryId);
    open(rec, [player(B, 0), player(X, 1)]);
    confirm(db, B.PrimaryId); // POST /api/me of B while the match is open
    goal(rec, B.Name, 100, 0);
    expect(out.goal.at(-1)!.speedRecord).toBe(false);
    goal(rec, B.Name, 130, 0);
    expect(out.goal.at(-1)!.speedRecord).toBe(true);
  });

  it('a profile REMOVED mid-match: the Owner\'s best falls to A\'s 80, so A scoring 100 IS a record', () => {
    const { db, rec, out } = setup();
    seedGoal(db, A, 80, 'OLD-A');
    seedGoal(db, B, 120, 'OLD-B');
    confirm(db, A.PrimaryId, B.PrimaryId);
    open(rec, [player(A, 0), player(X, 1)]);
    expect(removeProfile(db, B.PrimaryId)).toBe(true);
    goal(rec, A.Name, 100, 0);
    expect(out.goal.at(-1)!.speedRecord).toBe(true);
  });

  it('the non-titular profile\'s goal is not the Owner\'s: no speed record and no distance record for B when A is the titular', () => {
    const { db, rec, out } = setup();
    seedGoal(db, A, 80, 'OLD-A', 20);
    confirm(db, A.PrimaryId, B.PrimaryId);
    db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES (?, ?, 1, 't', 't') ON CONFLICT(primary_id) DO NOTHING").run(B.PrimaryId, B.Name);
    open(rec, [player(A, 0), player(B, 0), player(X, 1)]);
    goal(rec, B.Name, 300, 0, true); // 300 km/h and 22.5 m: would beat A's 80 / 20 m, but B is not the titular here
    expect(out.goal.at(-1)!.speedRecord).toBe(false);
    expect(out.goal.at(-1)!.distRecord).toBe(false);
  });

  it('distRecord holds the best distance of BOTH profiles: B\'s 30 m stands, so A\'s 22.5 m is not a record; without B it is', () => {
    const withB = setup();
    seedGoal(withB.db, A, 80, 'OLD-A', 20);
    seedGoal(withB.db, B, 70, 'OLD-B', 30);
    confirm(withB.db, A.PrimaryId, B.PrimaryId);
    open(withB.rec, [player(A, 0), player(X, 1)]);
    goal(withB.rec, A.Name, 60, 0, true);
    expect(withB.out.goal.at(-1)!.distRecord).toBe(false);

    const onlyA = setup();
    seedGoal(onlyA.db, A, 80, 'OLD-A', 20);
    seedGoal(onlyA.db, B, 70, 'OLD-B', 30);
    confirm(onlyA.db, A.PrimaryId);
    open(onlyA.rec, [player(A, 0), player(X, 1)]);
    goal(onlyA.rec, A.Name, 60, 0, true);
    expect(onlyA.out.goal.at(-1)!.distRecord).toBe(true);
  });
});

describe('T2 — myRating before the Owner is on the field', () => {
  it('null while the lobby only carries names; the first live where the Owner shows up BY ID already has a number', () => {
    const { db, rec, out } = setup();
    play(db, rec, 'G0', [player(A, 0), player(X, 1)], [1, 0], { mark: [A.PrimaryId] });
    out.live.length = 0;
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: [{ Name: A.Name, TeamNum: 0 }, { Name: X.Name, TeamNum: 1 }] } }); // intro: names only
    expect(out.live.at(-1).myRating).toBeNull();
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: [player(A, 0), player(X, 1)] } });
    expect(typeof out.live.at(-1).myRating).toBe('number');
  });
});

describe('T2 — records count the goals of THIS match even when nothing was written to the database', () => {
  const openNoGuid = (rec: Recorder) => {
    rec.handle({ event: 'MatchCreated', data: {} }); // free play / offline vs bots: no MatchGuid
    rec.handle({ event: 'UpdateState', data: { Players: [player(A, 0), player(X, 1)] } });
  };
  const shot = (rec: Recorder, kmh: number, impact?: { X: number; Y: number; Z: number }) => {
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({ event: 'BallHit', data: { Players: [{ Name: A.Name, TeamNum: 0 }], Ball: { Location: { X: 100, Y: 3000, Z: 200 } } } });
    rec.handle({ event: 'GoalScored', data: { GoalSpeed: kmh, Scorer: { Name: A.Name, TeamNum: 0 } } });
    rec.handle({ event: 'GoalReplayStart', data: {} });
    if (impact) rec.handle({ event: 'GoalScored', data: { GoalSpeed: 0, ImpactLocation: impact, Scorer: { Name: '' } } });
    rec.handle({ event: 'GoalReplayEnd', data: {} });
  };
  const career = (db: Db, speed: number, dist: number) => {
    db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES (?, ?, 1, 't', 't')").run(A.PrimaryId, A.Name);
    const mid = Number(db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, '2026-01-01', 'OLD')").run().lastInsertRowid);
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, 1, 0)').run(mid);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (?, 1, 'Goal', 100, ?)").run(mid, JSON.stringify({ goalSpeed: speed, shotDist: dist }));
  };

  it('no guid (nothing is recorded): the first goal above the career best is a record, a weaker one after it is NOT', () => {
    const { db, rec, out } = setup();
    career(db, 80, 20);
    openNoGuid(rec);
    shot(rec, 95);
    expect(out.goal.at(-1)!.speedRecord).toBe(true);
    shot(rec, 90);
    expect(out.goal.at(-1)!.speedRecord).toBe(false); // 90 < 95 scored a moment ago, though the database never moved
    shot(rec, 99);
    expect(out.goal.at(-1)!.speedRecord).toBe(true);
    expect(db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE match_id > 1").get()).toEqual({ n: 0 }); // really nothing written
  });

  it('no guid: the same for the distance at the echo (22.5 m, then a shorter one)', () => {
    const { db, rec, out } = setup();
    career(db, 80, 20);
    openNoGuid(rec);
    shot(rec, 60, { X: 417.06, Y: 5226.25, Z: 97.85 }); // ~22.51 m
    expect(out.goal.at(-1)!.distRecord).toBe(true);
    shot(rec, 60, { X: 417.06, Y: 5073.4, Z: 97.85 }); // ~21 m: above the career 20, below the 22.5 of a moment ago
    expect(out.goal.at(-1)!.distRecord).toBe(false);
  });

  it('with a guid: the stored shotDist is rounded to 0.1 m, but a second goal between the rounded and the real distance is NOT a record', () => {
    const { db, rec, out } = setup();
    career(db, 80, 20);
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G1', Players: [player(A, 0), player(X, 1)] } });
    shot(rec, 60, { X: 417.06, Y: 5226.25, Z: 97.85 }); // real ~22.5103 m, stored as 22.5
    expect(out.goal.at(-1)!.distRecord).toBe(true);
    const stored = db.prepare("SELECT CAST(json_extract(metadata, '$.shotDist') AS REAL) AS d FROM stat_events WHERE match_id > 1 AND type = 'Goal'").get() as { d: number };
    expect(stored.d).toBe(22.5);
    shot(rec, 60, { X: 417.06, Y: 5225.71, Z: 97.85 }); // ~22.505 m: above the stored 22.5, below the real 22.5103
    expect(out.goal.at(-1)!.distRecord).toBe(false);
  });

  it('a profile removed mid-match takes its goals of THIS match out of the comparison too', () => {
    const { db, rec, out } = setup();
    career(db, 80, 20);
    db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES (?, ?, 1, 't', 't')").run(B.PrimaryId, B.Name);
    const bMatch = Number(db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, '2026-01-02', 'OLD-B')").run().lastInsertRowid);
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, 2, 0)').run(bMatch);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (?, 2, 'Goal', 100, '{\"goalSpeed\":50}')").run(bMatch);
    openNoGuid(rec); // A on the field, no guid
    shot(rec, 95);
    expect(removeProfile(db, A.PrimaryId)).toBe(true); // A leaves the Owner: his 95 of this match (and his 80) are nobody's best now
    rec.handle({ event: 'UpdateState', data: { Players: [player(B, 0), player(X, 1)] } });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({ event: 'GoalScored', data: { GoalSpeed: 60, Scorer: { Name: B.Name, TeamNum: 0 } } });
    expect(out.goal.at(-1)!.speedRecord).toBe(true); // B's best is 50: 60 beats it, and A's in-memory 95 no longer counts
  });
});

