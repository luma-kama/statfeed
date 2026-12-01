// server/test/kickoffs.test.ts
// A won kickoff = the 1st BallHit
// after a RoundStarted. Zero new schema (stat_events type='KickoffWon').
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { backfillKickoffs } from '../src/kickoffs.js';
import { rebuildEvents } from '../src/events-rebuild.js';
import { matchRawImpact } from '../src/stats.js';
import { impactoDe, type SfsRow } from '../src/statfeed-score.js';
import { SFS } from '../src/statfeed-score-config.js';

// writes a raw in the real format: {"Event":"...","Data":"<escaped json>"}, concatenated
// (same helper as touches.test.ts — "real data" in wire format, not a captured file)
function rawDirWith(events: { Event: string; Data: unknown }[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-kickoffs-'));
  const body = events.map((e) => JSON.stringify({ Event: e.Event, Data: JSON.stringify(e.Data) })).join('');
  fs.writeFileSync(path.join(dir, 'session-1.raw.json'), body);
  return dir;
}

describe('backfillKickoffs', () => {
  it('credits the 1st real BallHit after RoundStarted; ignores later touches in the round and replay ones', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:me','Diego','t','t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    const dir = rawDirWith([
      { Event: 'RoundStarted', Data: { MatchGuid: 'G' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G', Game: { TimeSeconds: 299 } } },
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Diego', TeamNum: 0 }] } }, // kickoff 1: Diego
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Fulano', TeamNum: 1 }] } }, // 2nd touch of the round: ignored
      { Event: 'GoalReplayStart', Data: { MatchGuid: 'G' } },
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Fulano', TeamNum: 1 }] } }, // replay echo: ignored
      { Event: 'GoalReplayEnd', Data: { MatchGuid: 'G' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G', Game: { TimeSeconds: 250 } } },
      { Event: 'RoundStarted', Data: { MatchGuid: 'G' } }, // 2nd round
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Fulano', TeamNum: 1 }] } }, // kickoff 2: Fulano (not cataloged)
    ]);

    expect(backfillKickoffs(db, dir)).toEqual({ matches: 1, kickoffs: 2 });
    const rows = db.prepare("SELECT player_id AS playerId, game_time AS gameTime FROM stat_events WHERE type = 'KickoffWon' ORDER BY id").all();
    expect(rows).toEqual([
      { playerId: 1, gameTime: 299 },
      { playerId: null, gameTime: 250 }, // name not cataloged in match_players → null player_id
    ]);

    backfillKickoffs(db, dir); // 2nd pass must not duplicate
    expect(db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'KickoffWon'").get()).toEqual({ n: 2 });
  });

  it('with no RoundStarted, no BallHit becomes a kickoff (reconnect mid-game, no new round)', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','G')").run();
    const dir = rawDirWith([{ Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Diego', TeamNum: 0 }] } }]);
    expect(backfillKickoffs(db, dir)).toEqual({ matches: 0, kickoffs: 0 });
  });

  it('a match with no cataloged guid (freeplay) does not generate KickoffWon', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    // no row in `matches` with guid 'X' — freeplay is never cataloged
    const dir = rawDirWith([
      { Event: 'RoundStarted', Data: { MatchGuid: 'X' } },
      { Event: 'BallHit', Data: { MatchGuid: 'X', Players: [{ Name: 'Diego', TeamNum: 0 }] } },
    ]);
    expect(backfillKickoffs(db, dir)).toEqual({ matches: 0, kickoffs: 0 });
  });

  it("a pending kickoff from one match does NOT leak into the next one's 1st BallHit in the same file (join-in-progress) — CLI and rebuild agree", () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:intruder','Intruso','t','t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','A')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','B')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (2, 1, 1)').run(); // Intruso is in B

    const dir = rawDirWith([
      { Event: 'RoundStarted', Data: { MatchGuid: 'A' } }, // A opens the window — never sees a BallHit
      // A ends (the session/file splices into another match) — B is already in progress in
      // the same file, with no MatchCreated/RoundStarted at all for it (a real
      // join-in-progress: recorder.ts already handles this case live, see
      // updateState()/beginMatch())
      { Event: 'UpdateState', Data: { MatchGuid: 'B', Game: { TimeSeconds: 250 } } },
      { Event: 'BallHit', Data: { MatchGuid: 'B', Players: [{ Name: 'Intruso', TeamNum: 1 }] } }, // NOT a kickoff for B
    ]);

    expect(backfillKickoffs(db, dir)).toEqual({ matches: 0, kickoffs: 0 }); // neither A nor B gets credited
    expect(rebuildEvents(db, dir).events).toBe(0); // same absence through the full rebuild path
    expect(db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'KickoffWon'").get()).toEqual({ n: 0 });
  });

  it('a dead ball (countdown/pause) does not credit a kickoff or lose the window — the next REAL touch credits it', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:me','Diego','t','t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    const dir = rawDirWith([
      { Event: 'RoundStarted', Data: { MatchGuid: 'G' } },
      { Event: 'CountdownBegin', Data: { MatchGuid: 'G' } }, // dead ball
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Fulano', TeamNum: 1 }] } }, // does NOT credit, does NOT consume the window
      { Event: 'UpdateState', Data: { MatchGuid: 'G', Game: { TimeSeconds: 295 } } },
      { Event: 'MatchUnpaused', Data: { MatchGuid: 'G' } }, // the ball is back in play
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Diego', TeamNum: 0 }] } }, // the real kickoff
    ]);

    expect(backfillKickoffs(db, dir)).toEqual({ matches: 1, kickoffs: 1 });
    const rows = db.prepare("SELECT player_id AS playerId, game_time AS gameTime FROM stat_events WHERE type = 'KickoffWon' ORDER BY id").all();
    expect(rows).toEqual([{ playerId: 1, gameTime: 295 }]); // Diego, not Fulano — and the credit wasn't lost
  });

  it('a match whose only old credits were dead-ball ghosts ends up with ZERO KickoffWon after the backfill', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:fulano','Fulano','t','t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 1)').run();
    // a ghost recorded by an EARLIER backfill run (the loose rule from before round 2,
    // with no dead-ball gate) — found during QA round 3: the clear only fired inside
    // the insert loop, so a match that derives ZERO today was never cleared.
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'KickoffWon', 240, '{}')").run();

    const dir = rawDirWith([
      { Event: 'RoundStarted', Data: { MatchGuid: 'G' } },
      { Event: 'CountdownBegin', Data: { MatchGuid: 'G' } }, // dead ball: no real touch in this round
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Fulano', TeamNum: 1 }] } }, // doesn't credit (round 2's gate)
    ]);

    expect(backfillKickoffs(db, dir)).toEqual({ matches: 0, kickoffs: 0 }); // 0 NEW kickoffs...
    expect(db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'KickoffWon'").get()).toEqual({ n: 0 }); // ...and the ghost disappears
  });
  // Found during the parity QA: `backfill:kickoffs` is one of the three consumers that
  // stayed on the "last guid seen" pattern when the fix to R4 landed. The risk isn't
  // theoretical — this command RECREATES KickoffWon, so running it after a clean
  // `backfill:events` would resurrect the free play ghost. With the shared tracker, the
  // training kickoff after the final whistle belongs to nobody. (Maintenance order
  // matters less now: the two paths agree.)
  it('a FREE PLAY kickoff after the final whistle does not enter the closed match', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:me','Diego','t','t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    const hit = (guid: string): { Event: string; Data: unknown } => ({
      Event: 'BallHit',
      Data: { ...(guid ? { MatchGuid: guid } : {}), Players: [{ Name: 'Diego', TeamNum: 0 }], Ball: { Location: { X: 0, Y: 0, Z: 93 } } },
    });

    const dir = rawDirWith([
      { Event: 'MatchCreated', Data: { MatchGuid: 'G' } },
      { Event: 'RoundStarted', Data: { MatchGuid: 'G' } },
      hit('G'), // the real kickoff
      { Event: 'MatchEnded', Data: { MatchGuid: 'G' } },
      // ...and free play, which comes with an empty MatchGuid: another RoundStarted, another 1st touch
      { Event: 'MatchCreated', Data: { MatchGuid: '' } },
      { Event: 'RoundStarted', Data: {} },
      hit(''),
    ]);

    expect(backfillKickoffs(db, dir).kickoffs).toBe(1); // without the tracker: 2
    const n = db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'KickoffWon'").get() as { n: number };
    expect(n.n).toBe(1);
  });

  // The raw-already-in-progress clause (`raw-replay-context`) is only consulted when
  // NOTHING is open — and the tracker is created OUTSIDE the file loop, so on a reconnect
  // `aberta` carries across the file switch on its own and the clause doesn't even get
  // exercised (found during QA: turning the clause off, 6 tests fail and this wasn't one
  // of them).
  // The fixture that actually exercises the clause is a SINGLE raw starting mid-game —
  // the case of an earlier raw already erased by retention. Without the clause, it gives
  // 0 instead of 1.
  it('credits a kickoff in a SINGLE raw that starts mid-game (no MatchCreated anywhere)', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES ('steam:me','Diego','t','t')").run();
    db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1,'t','G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    const hit = {
      Event: 'BallHit',
      Data: { MatchGuid: 'G', Players: [{ Name: 'Diego', TeamNum: 0 }], Ball: { Location: { X: 0, Y: 0, Z: 93 } } },
    };
    // just one raw, and it starts with the match ALREADY in progress
    const dir = rawDirWith([{ Event: 'RoundStarted', Data: { MatchGuid: 'G' } }, hit]);

    expect(backfillKickoffs(db, dir).kickoffs).toBe(1);
  });

});

// option D: the same guard used for the raw-doesn't-cover-the-start criterion
// (`raw-replay-context.ts#computePreservedMatches`), extended to `backfillKickoffs` —
// found during a data review: the `DELETE ... type='KickoffWon'` used to be unconditional
// on FINDING the match, so a raw that only covers the TAIL would erase an already-recorded
// kickoff (from a more complete raw retention had already erased) without being able to
// replace it.
describe("backfillKickoffs — a partial raw does not erase what's already there (same guard as the events criterion)", () => {
  it('a truncated raw (only covers the tail) + a KickoffWon already recorded from before → preserved, nothing changes', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, 't')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:d', 'Diego', 't', 't')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, 't', 'G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    // already recorded by an earlier capture/rebuild, with a complete raw that retention
    // has already erased — elapsed 50s (game_time 250), much EARLIER than anything the
    // raw below shows.
    db.prepare(
      "INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'KickoffWon', 250, '{\"t0\":0,\"t1\":0,\"ot\":false}')",
    ).run();

    // the only raw available for this pass: only shows the match already at elapsed=250s
    // (game_time=50), with a new round that — without the guard — would credit Fulano
    // on top of it.
    const dir = rawDirWith([
      { Event: 'UpdateState', Data: { MatchGuid: 'G', Game: { TimeSeconds: 50 } } },
      { Event: 'RoundStarted', Data: { MatchGuid: 'G' } },
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Fulano', TeamNum: 1 }] } },
    ]);

    expect(backfillKickoffs(db, dir)).toEqual({ matches: 0, kickoffs: 0, preserved: 1 });
    const rows = db.prepare("SELECT player_id AS playerId, game_time AS gameTime FROM stat_events WHERE type = 'KickoffWon' ORDER BY id").all();
    expect(rows).toEqual([{ playerId: 1, gameTime: 250 }]); // untouched — without the fix it would become Fulano's credit at 50
  });

  it('control: raw covers from the kickoff (elapsed=0) — current rule, the old ghost gets cleared normally', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, 't')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:d', 'Diego', 't', 't')").run();
    db.prepare("INSERT INTO matches (id, session_id, started_at, match_guid) VALUES (1, 1, 't', 'G')").run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    // ghost from an old rule, elapsed=299s — well AFTER the kickoff the raw below shows
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'KickoffWon', 1, '{\"ot\":false}')").run();

    // raw covers from the whistle (MatchCreated + UpdateState at elapsed=0) — not partial
    const dir = rawDirWith([
      { Event: 'MatchCreated', Data: { MatchGuid: 'G' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G', Game: { TimeSeconds: 300 } } },
      { Event: 'RoundStarted', Data: { MatchGuid: 'G' } },
      { Event: 'BallHit', Data: { MatchGuid: 'G', Players: [{ Name: 'Diego', TeamNum: 0 }] } },
    ]);

    expect(backfillKickoffs(db, dir)).toEqual({ matches: 1, kickoffs: 1 });
    const rows = db.prepare("SELECT player_id AS playerId, game_time AS gameTime FROM stat_events WHERE type = 'KickoffWon' ORDER BY id").all();
    expect(rows).toEqual([{ playerId: 1, gameTime: 300 }]); // ghost gone, only the raw-derived kickoff remains
  });
});

// SFS-2.2 (a maintainer decision) SUPERSEDES the earlier rule: KickoffWon enters the rating with
// a flat base of 3 (weighted by the measured expectancy — a 2.5pp ΔP of scoring within
// 10s). The describe block below used to document the PREVIOUS rule (renamed, not
// deleted — the decision to keep it out was real and lasted until now).
describe('KickoffWon enters the rating with a flat base (SFS-2.2, supersedes the earlier rule)', () => {
  it('impactoDe has a case for KickoffWon — flat base, no leverage', () => {
    const ev: SfsRow = {
      type: 'KickoffWon', playerId: 1, team: 0, gameTime: 250, overtime: false,
      t0: 0, t1: 0, lastTouchTeam: null, lastTouchId: null,
    };
    expect(impactoDe(ev)).toBe(SFS.base.kickoffWon);
  });

  it("adding KickoffWon to stat_events CHANGES the match's raw total (matchRawImpact before/after)", () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, is_me, first_seen, last_seen) VALUES (1, 'me', 'Eu', 1, 't', 't')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (2, 'rival', 'Rival', 't', 't')").run();
    db.prepare(
      "INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (1, 'g1', 1, '2026-08-13T00:00:00Z', '2026-08-13T00:05:00Z', 3, 1)",
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 2, 1)').run();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Goal', 250, '{}')").run();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 2, 'Shot', 200, '{}')").run();

    // matchRatings rounds to 0.1 — a single KickoffWon (weight 3) might not move the
    // displayed digit (this is measured directly, §4). The raw total (pre-anchor) is
    // the precise assertion that the event started counting.
    const brutoAntes = matchRawImpact(db, 1);
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'KickoffWon', 300, '{}')").run();
    db.prepare("INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 2, 'KickoffWon', 100, '{}')").run();
    const brutoDepois = matchRawImpact(db, 1);

    expect(brutoDepois.get(1)).toBeCloseTo((brutoAntes.get(1) ?? 0) + SFS.base.kickoffWon, 9);
    expect(brutoDepois.get(2)).toBeCloseTo((brutoAntes.get(2) ?? 0) + SFS.base.kickoffWon, 9);
  });
});
