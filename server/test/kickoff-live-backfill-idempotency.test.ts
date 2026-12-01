// server/test/kickoff-live-backfill-idempotency.test.ts
// KickoffWon now gets born in THREE possible places — live capture (Recorder), a full
// rebuild (events-rebuild.ts) and the dedicated backfill CLI (kickoffs.ts) — and all
// three call the SAME stat-event-interpreter.ts. This file proves two things: (a)
// running the CLI after a match already captured live does not duplicate the event
// (same raw ⇒ same event, never two); (b) a live resume after the CLI (same guid) also
// does not duplicate — awaitingKickoff does not survive resetMatchState, so a reconnect
// with no new RoundStarted does not invent any kickoff.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { Recorder } from '../src/recorder.js';
import { backfillKickoffs } from '../src/kickoffs.js';
import { rebuildEvents } from '../src/events-rebuild.js';

const GUID = 'G-KICKOFF-IDEMP';

const state = (t0: number, t1: number, time: number) => ({
  MatchGuid: GUID,
  Playlist: 'Ranked Doubles',
  Players: [
    { PrimaryId: 'Steam|1|0', Name: 'Vantage', TeamNum: 0, Score: 0 },
    { PrimaryId: 'PS4|2|0', Name: 'rival', TeamNum: 1, Score: 0 },
  ],
  Game: {
    Arena: 'EuroStadium_Night_P',
    TimeSeconds: time,
    bOvertime: false,
    Ball: { Speed: 0, TeamNum: 0 },
    Teams: [
      { TeamNum: 0, Name: 'BLUE', Score: t0 },
      { TeamNum: 1, Name: 'ORANGE', Score: t1 },
    ],
  },
});

const hit = (name: string, team: number) => ({
  event: 'BallHit',
  data: { MatchGuid: GUID, Players: [{ Name: name, TeamNum: team }], Ball: { Location: { X: 0, Y: 0, Z: 0 } } },
});

/** A match with 2 kickoffs (1 per round) and a replay in between — the replay must not count. */
const FIXTURE: { event: string; data: Record<string, unknown> }[] = [
  { event: 'MatchCreated', data: { MatchGuid: GUID } },
  { event: 'UpdateState', data: state(0, 0, 300) },
  { event: 'RoundStarted', data: {} },
  hit('Vantage', 0), // kickoff 1
  { event: 'UpdateState', data: state(0, 0, 240) },
  { event: 'GoalReplayStart', data: {} },
  hit('rival', 1), // replay echo: never counts
  { event: 'GoalReplayEnd', data: {} },
  { event: 'RoundStarted', data: {} },
  hit('rival', 1), // kickoff 2
  { event: 'MatchEnded', data: { MatchGuid: GUID } },
];

function rawDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-kickoff-idemp-'));
  fs.writeFileSync(
    path.join(dir, 'session-1.raw.json'),
    FIXTURE.map((m) => JSON.stringify({ Event: m.event, Data: JSON.stringify(m.data) })).join(''),
  );
  return dir;
}

// the WHOLE row, metadata included — found during QA (round 2): comparing only
// player/gameTime didn't catch the CLI degrading rich metadata ({t0,t1,ot}) to '{}' on
// top of the live one.
function kickoffRows(db: Db): { player: string | null; gameTime: number | null; metadata: unknown }[] {
  return (
    db
      .prepare(
        `SELECT p.name AS player, se.game_time AS gameTime, se.metadata AS metadata FROM stat_events se
         LEFT JOIN players p ON p.id = se.player_id WHERE se.type = 'KickoffWon' ORDER BY se.id`,
      )
      .all() as { player: string | null; gameTime: number | null; metadata: string }[]
  ).map((r) => ({ ...r, metadata: JSON.parse(r.metadata) }));
}

describe('KickoffWon — idempotency between live capture, the backfill CLI and a full rebuild', () => {
  it('the CLI after live capture does not duplicate: same 2 events, same author and clock', () => {
    const db = openDb(':memory:');
    const rec = new Recorder(db, () => '2026-08-16T20:00:00.000Z');
    rec.sessionStarted('session-1.raw.json');
    for (const m of FIXTURE) rec.handle(m);
    const live = kickoffRows(db);
    expect(live).toEqual([
      { player: 'Vantage', gameTime: 300, metadata: { t0: 0, t1: 0, ot: false } },
      { player: 'rival', gameTime: 240, metadata: { t0: 0, t1: 0, ot: false } },
    ]);

    const dir = rawDir();
    const r = backfillKickoffs(db, dir);
    expect(r).toEqual({ matches: 1, kickoffs: 2 }); // rebuilds the 2 — does not ADD to the 2 already recorded live
    expect(kickoffRows(db)).toEqual(live); // the SAME row from both paths (metadata included), not 4

    // The CLI again (simple idempotency) and then a full rebuild: neither one can
    // duplicate what the other already wrote
    backfillKickoffs(db, dir);
    expect(kickoffRows(db)).toEqual(live);
    rebuildEvents(db, dir);
    expect(kickoffRows(db)).toEqual(live);
  });

  it('a live resume (same guid) after the CLI does not duplicate: with no new RoundStarted, nothing gets credited', () => {
    const db = openDb(':memory:');
    const rec = new Recorder(db, () => '2026-08-16T20:00:00.000Z');
    rec.sessionStarted('session-1.raw.json');
    for (const m of FIXTURE) rec.handle(m);
    rec.sessionEnded(); // closes via forfeit/abandonment — the row in `matches` survives

    const dir = rawDir();
    backfillKickoffs(db, dir);
    const afterCli = kickoffRows(db);
    expect(afterCli.length).toBe(2);

    // reconnect: the SAME guid reopens the existing match (beginMatch treats it as a
    // resume). awaitingKickoff does not survive resetMatchState — with no new
    // RoundStarted, the next BallHit is just a normal touch, never a 3rd phantom
    // KickoffWon.
    const rec2 = new Recorder(db, () => '2026-08-16T20:10:00.000Z');
    rec2.sessionStarted('session-2.raw.json');
    rec2.handle({ event: 'MatchCreated', data: { MatchGuid: GUID } });
    rec2.handle(hit('Vantage', 0));
    expect(kickoffRows(db)).toEqual(afterCli);
  });
});
