// server/test/recorder-podium-record.test.ts
// Podium revamp ticket (2026-09-26): the `match-ended` payload (recorder.ts#endMatch)
// carries `careerMvps` and `brokenRecords` computed from the REAL recorder, not a
// hand-built fixture — this is the "order" acceptance test: does careerMvps, read at the
// exact moment match-ended fires, already include the match that just ended?
import { describe, expect, it } from 'vitest';
import type { BrokenRecord } from '../../shared/dto.js';
import { periodStats } from '../src/stats.js';
import { makeRecorder } from './helpers.js';

const PLAYERS = [
  { Name: 'Vantage', PrimaryId: 'Steam|1|0', TeamNum: 0, Score: 0 },
  { Name: 'rival', PrimaryId: 'PS4|2|0', TeamNum: 1, Score: 0 },
];

type MatchEndedMsg = { careerMvps?: number; brokenRecords?: BrokenRecord[]; scores?: { name: string; isMe?: boolean }[] };

/** The simulated match runs in a few real ms — countsAsMatch's MIN_MATCH_MINUTES gate
 *  needs a real gap. Stretches `started_at` back 6 minutes in proper ISO (NOT SQLite's
 *  `datetime()` modifier, which returns a non-ISO "YYYY-MM-DD HH:MM:SS" that Date.parse
 *  reads as LOCAL time elsewhere and silently breaks every string/date comparison in the
 *  codebase — the exact mistake this file's first draft made). */
function stretchStartedAt(db: ReturnType<typeof makeRecorder>['db'], guid: string): void {
  const { startedAt } = db.prepare('SELECT started_at AS startedAt FROM matches WHERE match_guid = ?').get(guid) as {
    startedAt: string;
  };
  db.prepare('UPDATE matches SET started_at = ? WHERE match_guid = ?').run(
    new Date(Date.parse(startedAt) - 6 * 60_000).toISOString(),
    guid,
  );
}

describe('match-ended — careerMvps includes THIS match (order acceptance test)', () => {
  it('careerMvps at match-ended already counts the MVP just recorded in this same match', () => {
    const { db, rec } = makeRecorder();
    db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('Steam|1|0','Vantage',1,'t','t')").run();
    // one MVP already in a past, decided match — the career baseline before tonight
    db.prepare(
      `INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
       VALUES ('g-old', 1, '2026-08-01T20:00:00Z', '2026-08-01T20:06:00Z', 3, 1, 'ended')`,
    ).run();
    const meId = (db.prepare("SELECT id FROM players WHERE primary_id = 'Steam|1|0'").get() as { id: number }).id;
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, ?, 0)').run(meId);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type) VALUES (1, ?, 'MVP')").run(meId);
    expect(periodStats(db, {}).mvps).toBe(1); // sanity: the baseline is really 1 before tonight's match

    const ended: MatchEndedMsg[] = [];
    rec.on('match-ended', (e) => ended.push(e as MatchEndedMsg));

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-tonight' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-tonight', Game: { Teams: [{ Score: 3 }, { Score: 1 }] }, Players: PLAYERS } });
    // MVP is announced by the game BEFORE MatchEnded — same generic StatfeedEvent path
    // production uses (see server/test/event-visibility.contract.test.ts)
    rec.handle({ event: 'StatfeedEvent', data: { EventName: 'MVP', Player: { Name: 'Vantage', PrimaryId: 'Steam|1|0' } } });
    stretchStartedAt(db, 'G-tonight');
    rec.handle({ event: 'MatchEnded', data: {} });

    expect(ended).toHaveLength(1);
    expect(ended[0].careerMvps).toBe(2); // the 2026-08-01 MVP + tonight's — read at match-ended, not one fetch later
    expect(periodStats(db, {}).mvps).toBe(2); // and the portal/HUD's own recompute agrees
  });

  it('careerMvps is 0 (not undefined) for a match with no MVP recorded', () => {
    const { db, rec } = makeRecorder();
    const ended: MatchEndedMsg[] = [];
    rec.on('match-ended', (e) => ended.push(e as MatchEndedMsg));

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-no-mvp' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-no-mvp', Game: { Teams: [{ Score: 3 }, { Score: 1 }] }, Players: PLAYERS } });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'Steam|1|0'").run();
    stretchStartedAt(db, 'G-no-mvp');
    rec.handle({ event: 'MatchEnded', data: {} });

    expect(ended[0].careerMvps).toBe(0);
    expect(ended[0].brokenRecords).toBeUndefined(); // first match of the career — no signal (documented decision)
  });
});

describe('match-ended — scores[].isMe (podium revision t1, 2026-09-27)', () => {
  it('marks the is_me row true, every other row false', () => {
    const { db, rec } = makeRecorder();
    const ended: MatchEndedMsg[] = [];
    rec.on('match-ended', (e) => ended.push(e as MatchEndedMsg));

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-isme' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-isme', Game: { Teams: [{ Score: 3 }, { Score: 1 }] }, Players: PLAYERS } });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'Steam|1|0'").run(); // Vantage only
    stretchStartedAt(db, 'G-isme');
    rec.handle({ event: 'MatchEnded', data: {} });

    const rows = ended[0].scores!;
    expect(rows.find((r) => r.name === 'Vantage')?.isMe).toBe(true);
    expect(rows.find((r) => r.name === 'rival')?.isMe).toBe(false);
  });
});

describe('match-ended — a malformed stat_events.metadata never blocks it (BLOQUEANTE, podium t1 adversarial review, 2026-09-27)', () => {
  it('brokenRecords/careerMvps fall back to undefined, match-ended still fires, the log has no nick', () => {
    const { db, rec } = makeRecorder();
    const ended: MatchEndedMsg[] = [];
    rec.on('match-ended', (e) => ended.push(e as MatchEndedMsg));
    const logged: unknown[][] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => logged.push(args);

    try {
      // matchBrokenRecords short-circuits on the FIRST match of a career (idx<=0, see
      // stats.ts) — never reaching the goalSpeed query at all. A prior, ordinary match is
      // what actually exercises the malformed metadata below (idx=1).
      db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('Steam|1|0','Vantage',1,'t','t')").run();
      const meId = (db.prepare("SELECT id FROM players WHERE primary_id = 'Steam|1|0'").get() as { id: number }).id;
      db.prepare(
        `INSERT INTO matches (match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
         VALUES ('g-old', 1, '2026-08-01T20:00:00Z', '2026-08-01T20:06:00Z', 3, 1, 'ended')`,
      ).run();
      db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, ?, 0)').run(meId);

      rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-bad-json' } });
      rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-bad-json', Game: { Teams: [{ Score: 3 }, { Score: 1 }] }, Players: PLAYERS } });
      const matchId = (db.prepare("SELECT id FROM matches WHERE match_guid = 'G-bad-json'").get() as { id: number }).id;
      // malformed JSON — exactly what stats.ts#matchBrokenRecords's json_extract query
      // (the current match's own goalSpeed lookup) chokes on with no guard of its own.
      db.prepare("INSERT INTO stat_events (match_id, player_id, type, metadata) VALUES (?, ?, 'Goal', '{not valid json')").run(matchId, meId);
      stretchStartedAt(db, 'G-bad-json');
      rec.handle({ event: 'MatchEnded', data: {} });
    } finally {
      console.error = originalError;
    }

    expect(ended).toHaveLength(1); // the podium still shows up
    expect(ended[0].careerMvps).toBeUndefined();
    expect(ended[0].brokenRecords).toBeUndefined();
    expect(logged.length).toBeGreaterThan(0); // the failure IS logged
    const logText = logged.map((args) => args.map(String).join(' ')).join('\n');
    expect(logText).not.toMatch(/Vantage/i); // no nick in the log
    expect(logText).toMatch(/\d+/); // the numeric match id is still there for debugging
  });
});
