// server/test/event-visibility.contract.test.ts
// Contract test: "shadow ⇒ no surface at all", server side. shared/event-visibility.ts
// (SHADOW_TYPES) has TWO consult sites on the server — recorder.ts (live feed, only the
// derived CLEAR/CENTER credit consults the set — score-delta.ts is the only producer of
// those types) and stats.ts (the API's timeline, matchDetail). The real SHADOW_TYPES is
// EMPTY today (CenterBall was promoted out of it) — a table-driven test over the real
// list would run zero rounds, which proves nothing (an empty list can't become an empty
// test). So we mock the module with the two only types the recorder's consult site can
// ever produce (ClearBall/CenterBall) and prove that both sites read the import
// DYNAMICALLY — not a frozen copy — suppressing feed AND timeline for ANY type that's in
// the set, not just the previously hardcoded CenterBall.
import { describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/db.js';
import { matchDetail } from '../src/stats.js';
import { makeRecorder } from './helpers.js';

// vi.mock is hoisted to the top of the file — the list needs to be born inside
// vi.hoisted so it exists before the stats.js/recorder.js import runs.
const MOCK_SHADOW = vi.hoisted(() => ['ClearBall', 'CenterBall'] as const); // the only
// types processScoreDelta (recorder.ts) consults against SHADOW_TYPES today — a
// realistic sentinel, not an invented type the gate would never actually see.

// 'EpicSave' goes into the mocked set to prove the GENERIC PATH (StatfeedEvent →
// apply → recordStatEvent, no opts.feed) — the hole from a HIGH-severity adversarial-
// review finding: the next shadow type is born through this door, not score-delta's.
vi.mock('../../shared/event-visibility.js', () => ({ SHADOW_TYPES: new Set([...MOCK_SHADOW, 'EpicSave']) }));

describe('shadow contract — recorder (live feed)', () => {
  const tick = (rec: ReturnType<typeof makeRecorder>['rec'], guid: string, name: string, score: number) =>
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: guid, Game: { TimeSeconds: 300 }, Players: [{ PrimaryId: name, Name: name, TeamNum: 0, Score: score }] },
    });

  it.each(MOCK_SHADOW)('%s in SHADOW_TYPES (mock): records the stat_event but does NOT emit feed', (type) => {
    const { db, rec } = makeRecorder();
    const feed: unknown[] = [];
    rec.on('feed', (f) => feed.push(f));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: `G-${type}` } });
    const delta = type === 'ClearBall' ? 20 : 10; // score-delta's credit unit
    tick(rec, `G-${type}`, 'Q', 0); // baseline
    tick(rec, `G-${type}`, 'Q', delta); // silent delta → 1 pending credit
    for (let i = 0; i < 12; i++) tick(rec, `G-${type}`, 'Q', delta); // closes the attribution window (lag 11+1)

    const events = db.prepare('SELECT type FROM stat_events WHERE type = ?').all(type);
    expect(events).toHaveLength(1); // shadow means "no surface", not "no data"
    expect(feed.some((f) => (f as { eventType?: string }).eventType === type)).toBe(false);
  });
});

describe('shadow contract — the GENERIC feed path (recordStatEvent with no opts)', () => {
  it('EpicSave in SHADOW_TYPES (mock): records the stat_event but does NOT emit feed through the interpreter path', () => {
    const { db, rec } = makeRecorder();
    const feed: unknown[] = [];
    rec.on('feed', (f) => feed.push(f));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-generic' } });
    rec.handle({
      event: 'StatfeedEvent',
      data: { EventName: 'EpicSave', Player: { PrimaryId: 'steam:me', Name: 'Diego' } },
    });
    expect(db.prepare("SELECT type FROM stat_events WHERE type = 'EpicSave'").all()).toHaveLength(1);
    expect(feed.some((f) => (f as { eventType?: string }).eventType === 'EpicSave')).toBe(false);
  });

  it('control: Save (outside the set) keeps emitting feed normally through the same path', () => {
    const { rec } = makeRecorder();
    const feed: unknown[] = [];
    rec.on('feed', (f) => feed.push(f));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-generic-2' } });
    rec.handle({
      event: 'StatfeedEvent',
      data: { EventName: 'Save', Player: { PrimaryId: 'steam:me', Name: 'Diego' } },
    });
    expect(feed.some((f) => (f as { eventType?: string }).eventType === 'Save')).toBe(true);
  });
});

describe('shadow contract — sfs-ledger (the ?view=score dashboard statement)', () => {
  const tick = (rec: ReturnType<typeof makeRecorder>['rec'], guid: string, name: string, score: number) =>
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: guid, Game: { TimeSeconds: 300 }, Players: [{ PrimaryId: name, Name: name, TeamNum: 0, Score: score }] },
    });

  it.each(MOCK_SHADOW)('%s in SHADOW_TYPES (mock): records the stat_event but does NOT become a statement line', (type) => {
    const { rec } = makeRecorder();
    const ledgers: { players: { linhas: { type: string }[] }[] }[] = [];
    rec.on('sfs-ledger', (l) => ledgers.push(l as (typeof ledgers)[number]));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: `G-ledger-${type}` } });
    const delta = type === 'ClearBall' ? 20 : 10; // score-delta's credit unit
    tick(rec, `G-ledger-${type}`, 'Q', 0); // baseline
    tick(rec, `G-ledger-${type}`, 'Q', delta); // silent delta → 1 pending credit
    for (let i = 0; i < 12; i++) tick(rec, `G-ledger-${type}`, 'Q', delta); // closes the window (lag 11+1)

    const linhas = ledgers.at(-1)!.players[0]?.linhas ?? [];
    expect(linhas.some((l) => l.type === type)).toBe(false); // shadow means "no surface"
  });
});

describe("shadow contract — API (matchDetail's timeline)", () => {
  function seedMatch() {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('me','Eu',1,'t','t')").run();
    db.prepare(
      "INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, map) VALUES (1,'g1',1,'t','t',1,0,'DFH')",
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team, score, goals, assists, saves, shots) VALUES (1,1,0,100,1,0,0,1)').run();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1,1,'Goal',150,'{}')").run();
    return db;
  }

  it.each(MOCK_SHADOW)("%s in SHADOW_TYPES (mock): records the stat_event but does NOT show up in the API's timeline", (type) => {
    const db = seedMatch();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1,1,?,200,'{}')").run(type);

    const d = matchDetail(db, 1)!;
    expect(db.prepare('SELECT COUNT(*) AS n FROM stat_events WHERE type = ?').get(type)).toEqual({ n: 1 });
    expect(d.timeline.some((e) => e.type === type)).toBe(false);
    // it isn't a general filter that swallowed everything: a plain Goal still gets through
    expect(d.timeline.some((e) => e.type === 'Goal')).toBe(true);
  });
});
