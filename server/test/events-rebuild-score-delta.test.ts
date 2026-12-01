// server/test/events-rebuild-score-delta.test.ts
// The CLEAR/CENTER detector (score-delta.ts) running INSIDE the same
// events-rebuild scanner — never a second one. Focus: end-to-end reconstruction
// (a synthetic fixture, not the production raw — that one was already used to lock
// down the exact numbers in score-delta.test.ts), reconnects spanning files (§3.3,
// the point explicitly called out for QA), ignored goal replay, and idempotency.
//
// Re-QA: a credit only decomposes after the 1-lag window closes on both sides
// (score-delta.ts) — that's why every fixture here has `settleMsgs` (11 neutral
// UpdateState = lag+1 at the 10Hz rate fallback) after the credit's tick, otherwise
// the test would look at the database BEFORE the detector decides.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db.js';
import { rebuildEvents } from '../src/events-rebuild.js';

function makeRaw(dir: string, file: string, msgs: { Event: string; Data: object }[]): void {
  fs.writeFileSync(dir + '/' + file, msgs.map((m) => JSON.stringify({ Event: m.Event, Data: JSON.stringify(m.Data) })).join(''));
}

function setupMatch(db: ReturnType<typeof openDb>, guid: string): void {
  db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, '2026-08-01')").run();
  db.prepare(`INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, '2026-08-01', '${guid}')`).run();
  db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:a', 'A', '', '')").run();
  db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
}

const state = (score: number, time = 300) => ({
  MatchGuid: 'G1',
  Game: { TimeSeconds: time, Teams: [{ Score: 0 }, { Score: 0 }] },
  Players: [{ Name: 'A', TeamNum: 0, Score: score }],
});

/** N neutral UpdateState messages (same Score) — lets the credit's attribution window close. */
function settleMsgs(score: number, n = 11): { Event: string; Data: object }[] {
  return Array.from({ length: n }, () => ({ Event: 'UpdateState', Data: state(score) }));
}

describe('rebuildEvents — CLEAR/CENTER detector', () => {
  it('silent CLEAR (+20, no EventName) becomes a ClearBall stat_event with the §3.6 metadata contract', () => {
    const db = openDb(':memory:');
    setupMatch(db, 'G1');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-sd-'));
    makeRaw(dir, 'session-1000.raw.json', [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: state(0) }, // baseline
      { Event: 'UpdateState', Data: state(20) }, // +20 silent
      ...settleMsgs(20),
    ]);
    const r = rebuildEvents(db, dir);
    expect(r.residues).toBe(0);
    const row = db.prepare("SELECT player_id, game_time, metadata FROM stat_events WHERE type = 'ClearBall'").get() as
      | { player_id: number; game_time: number; metadata: string }
      | undefined;
    expect(row).toBeDefined();
    expect(row!.player_id).toBe(1);
    expect(row!.game_time).toBe(300); // the CREDIT's clock (observed), not when it decomposed
    expect(JSON.parse(row!.metadata)).toMatchObject({
      source: 'derived',
      detector: 'score-delta-v1',
      confidence: 'baixa', // no BallHit in the fixture: side null
      side: null,
      t0: 0,
      t1: 0,
      ot: false,
    });
  });

  it('reconnect: prevScore spans 2 raw files (§3.3) — the credit is neither lost nor turned into a giant delta', () => {
    const db = openDb(':memory:');
    setupMatch(db, 'G1');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-sd-reconn-'));
    // file 1: session drops right after the baseline
    makeRaw(dir, 'session-1000.raw.json', [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: state(0) }, // baseline (Score=0)
    ]);
    // file 2: reconnects (MatchCreated again, same guid) and the credit shows up here
    makeRaw(dir, 'session-2000.raw.json', [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: state(10) }, // +10 — only detectable if the baseline survived the file swap
      ...settleMsgs(10),
    ]);
    const r = rebuildEvents(db, dir);
    const rows = db.prepare("SELECT type FROM stat_events WHERE type IN ('ClearBall','CenterBall')").all() as { type: string }[];
    expect(rows.map((x) => x.type)).toEqual(['CenterBall']); // doesn't vanish, and doesn't turn into a giant residue
    expect(r.residues).toBe(0);
  });

  it('goal replay: a delta during the replay is not credited there — reappears whole on the 1st real tick after (negligible cost, §3.3)', () => {
    const db = openDb(':memory:');
    setupMatch(db, 'G1');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-sd-replay-'));
    makeRaw(dir, 'session-1000.raw.json', [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: state(0) }, // baseline
      { Event: 'GoalReplayStart', Data: {} },
      { Event: 'UpdateState', Data: state(20) }, // +20 during the replay — ignored, doesn't become the baseline
      { Event: 'GoalReplayEnd', Data: {} },
      { Event: 'RoundStarted', Data: {} },
      { Event: 'UpdateState', Data: state(20) }, // 1st real tick post-replay: the credit shows up here
      ...settleMsgs(20),
    ]);
    const r = rebuildEvents(db, dir);
    const rows = db.prepare("SELECT type FROM stat_events WHERE type IN ('ClearBall','CenterBall')").all() as { type: string }[];
    expect(rows).toHaveLength(1); // didn't duplicate, wasn't lost
    expect(rows[0].type).toBe('ClearBall');
    expect(r.residues).toBe(0);
  });

  it('idempotent: running it 2x does not duplicate the derived credits', () => {
    const db = openDb(':memory:');
    setupMatch(db, 'G1');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-sd-idem-'));
    makeRaw(dir, 'session-1000.raw.json', [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: state(0) },
      { Event: 'UpdateState', Data: state(20) },
      ...settleMsgs(20),
    ]);
    rebuildEvents(db, dir);
    rebuildEvents(db, dir);
    const rows = db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'ClearBall'").get() as { n: number };
    expect(rows.n).toBe(1);
  });

  it('a residue that does not decompose (§3.4) NEVER becomes a stat_event — only counted in RebuildResult.residues', () => {
    const db = openDb(':memory:');
    setupMatch(db, 'G1');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-sd-residue-'));
    makeRaw(dir, 'session-1000.raw.json', [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: state(0) },
      { Event: 'UpdateState', Data: state(4) }, // two touches — doesn't decompose into 20/10
      ...settleMsgs(4),
    ]);
    const r = rebuildEvents(db, dir);
    expect(r.residues).toBe(1);
    const rows = db.prepare("SELECT type FROM stat_events").all() as { type: string }[];
    expect(rows).toEqual([]);
  });

  it("re-QA: GoalScored arriving AFTER the UpdateState that already credits the Score doesn't duplicate ClearBall", () => {
    const db = openDb(':memory:');
    setupMatch(db, 'G1');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-sd-race-'));
    makeRaw(dir, 'session-1000.raw.json', [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G1' } },
      { Event: 'UpdateState', Data: state(0) }, // baseline
      { Event: 'UpdateState', Data: state(100) }, // Score already jumped the whole goal (+100)
      // the event that NAMES the goal only arrives AFTER the UpdateState — exactly the
      // pattern measured in the real corpus (match_id=40, with no reconnect at all)
      { Event: 'GoalScored', Data: { MatchGuid: 'G1', GoalSpeed: 80, Scorer: { Name: 'A', TeamNum: 0 } } },
      ...settleMsgs(100),
    ]);
    const r = rebuildEvents(db, dir);
    // without the fix: 5×ClearBall (100/20) at the SAME game_time as the Goal. With the fix: none.
    const derived = db.prepare("SELECT type FROM stat_events WHERE type IN ('ClearBall','CenterBall')").all();
    expect(derived).toEqual([]);
    expect(r.residues).toBe(0);
    // the Goal itself is there, recorded normally (it's not this test that guarantees
    // that, it's stat-event-parity — this just confirms the scenario didn't lose the real event)
    const goal = db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'Goal'").get() as { n: number };
    expect(goal.n).toBe(1);
  });
});
