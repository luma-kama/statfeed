// server/test/backfill.test.ts
// Found in an adversarial review during fix round 1: backfill.ts had been left outside
// the raw-doesn't-cover-the-start guard because of a refuted premise — "never reduces
// what's already recorded" was false for the `result` field (a real finding, not
// theoretical: the repro below is straight from the write-up).
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { classificar, planReclassify, type Linha } from '../src/backfill.js';

function rawDirWith(events: { Event: string; Data: unknown }[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-backfill-'));
  const body = events.map((e) => JSON.stringify({ Event: e.Event, Data: JSON.stringify(e.Data) })).join('');
  fs.writeFileSync(path.join(dir, 'session-1.raw.json'), body);
  return dir;
}

describe('classificar — guard D + an adversarial-review finding (result does not regress to null)', () => {
  const base: Linha = {
    id: 1, guid: 'G', startedAt: 't', endedAt: 't', result: 'win', reason: null, otSeg: null, t0: 3, t1: 1, meuTime: null,
  };

  it('preserved (partial raw): returns the row untouched, does not even recompute', () => {
    expect(classificar(base, true, true, true)).toEqual({ result: 'win', reason: null });
  });

  it('the review finding: meuTime null + viuFim, with NO preservation — does not lose the already-recorded result', () => {
    // without the fix: result becomes null (l.meuTime === null falls into the `? null :` branch), wiping out 'win'
    expect(classificar(base, true, false, false)).toEqual({ result: 'win', reason: 'ended' });
  });

  it('control: a known meuTime derives result normally (current rule, no regression)', () => {
    const l: Linha = { ...base, meuTime: 0 }; // team 0, t0=3 > t1=1 → win
    expect(classificar(l, true, false, false)).toEqual({ result: 'win', reason: 'ended' });
    const perdendo: Linha = { ...base, meuTime: 1 }; // team 1, t1=1 < t0=3 → loss
    expect(classificar(perdendo, true, false, false)).toEqual({ result: 'loss', reason: 'ended' });
  });

  it('with neither viuFim nor real: the "abandoned" branch does not change (the script\'s original purpose, not the bug)', () => {
    expect(classificar(base, false, false, false)).toEqual({ result: 'abandoned', reason: 'abandoned' });
  });
});

describe('planReclassify — a partial raw does not reclassify (same guard as the events criterion)', () => {
  it('the repro from an adversarial review: result=win/reason=null + prior evidence at elapsed=50s + a raw only covering elapsed=250s+ (but with a MatchEnded) → preserved, result untouched', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-repro-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, 't')").run();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (1, 'epic:d', 'Diego', 't', 't')").run();
    db.prepare(
      "INSERT INTO matches (id, session_id, started_at, ended_at, match_guid, result, ended_reason, team0_score, team1_score) VALUES (1, 1, 't', 't', 'G', 'win', NULL, 3, 1)",
    ).run();
    // NO match_players — meuTime stays null, exactly the trigger for the review finding.
    // prior evidence: elapsed=50s (game_time=250), earlier than what the raw below shows.
    db.prepare(
      "INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, NULL, 'Goal', 250, '{\"ot\":false}')",
    ).run();

    // the raw only covers elapsed=250s+ (game_time=50), but INCLUDES the MatchEnded — as the review
    // put it: "doesn't depend on a truncated tail or a missing MatchEnded", the only problem is
    // the missing guard D.
    fs.writeFileSync(
      path.join(dir, 'session-1.raw.json'),
      [
        { Event: 'UpdateState', Data: { MatchGuid: 'G', Game: { TimeSeconds: 50 } } },
        { Event: 'MatchEnded', Data: { MatchGuid: 'G' } },
      ]
        .map((m) => JSON.stringify({ Event: m.Event, Data: JSON.stringify(m.Data) }))
        .join(''),
    );

    const plan = planReclassify(db, dir);
    expect(plan.preservedCount).toBe(1); // computePreservedMatches confirms: it's the same signal as the events criterion
    expect(plan.mudancas).toEqual([]); // preserved: no UPDATE planned — result/reason untouched
  });

  it('control: raw covers from the kickoff (elapsed=0) — not preserved, reclassifies normally', () => {
    const db = openDb(':memory:');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-controle-'));
    db.prepare("INSERT INTO sessions (id, connected_at) VALUES (1, 't')").run();
    db.prepare(
      "INSERT INTO matches (id, session_id, started_at, ended_at, match_guid, result, ended_reason, team0_score, team1_score) VALUES (1, 1, 't', 't', 'G', NULL, NULL, 3, 1)",
    ).run();

    const dirEvents = [
      { Event: 'MatchCreated', Data: { MatchGuid: 'G' } },
      { Event: 'UpdateState', Data: { MatchGuid: 'G', Game: { TimeSeconds: 300 } } },
      { Event: 'MatchEnded', Data: { MatchGuid: 'G' } },
    ];
    fs.writeFileSync(
      path.join(dir, 'session-1.raw.json'),
      dirEvents.map((m) => JSON.stringify({ Event: m.Event, Data: JSON.stringify(m.Data) })).join(''),
    );

    const plan = planReclassify(db, dir);
    expect(plan.preservedCount).toBe(0); // the database has NOTHING recorded before what the raw shows
    expect(plan.mudancas).toEqual([{ id: 1, result: null, reason: 'ended', otSeg: null, antes: 'null/-', depois: 'null/ended' }]);
  });

  it('zero state: an empty database, a nonexistent rawDir — an empty plan', () => {
    const db = openDb(':memory:');
    const plan = planReclassify(db, path.join(os.tmpdir(), 'statfeed-backfill-inexistente-xyz'));
    expect(plan).toEqual({ mudancas: [], abertas: 0, totalLinhas: 0, encerradasCount: 0, otCount: 0, preservedCount: 0 });
  });
});
