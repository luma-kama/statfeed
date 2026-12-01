// server/test/recorder-sfs-ledger.test.ts
// Emission of the `sfs-ledger` message by the recorder (the live score HUD spec, §3):
// timing (player entry + stat_event; never on a live tick), reset on beginMatch, and
// server resume mid-match — the source is the database, not the previous process. The
// derivation itself (weight/score per line) is tested in isolation in
// sfs-ledger.test.ts.
//
// Three repros from the 09/02 QA live here: the ledger was born empty and stayed empty
// until the 1st award; zipping by index against the variant-mode filter gave the wrong
// event's wall_clock; and resume flattened the whole ledger to 6.5, with a NaN at one point.
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db.js';
import { Recorder } from '../src/recorder.js';
import { accumulateRaw, liveNota } from '../src/statfeed-score.js';
import { loadSfsEvents } from '../src/stats.js';
import { makeRecorder } from './helpers.js';

interface Linha { id: number; type: string; peso: number | null; nota: number }
interface Ledger {
  type: 'sfs-ledger';
  matchId: number;
  players: { primaryId: string; name: string; team: 0 | 1; nota: number; linhas: Linha[] }[];
}
interface Live { type: 'live'; players: { name?: string }[] }

describe('Recorder — sfs-ledger emission', () => {
  it('emits when a player ENTERS the match and on every RECORDED stat_event — never on a live tick', () => {
    const { rec } = makeRecorder();
    const ledgers: Ledger[] = [];
    rec.on('sfs-ledger', (l: Ledger) => ledgers.push(l));

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-LEDGER-1' } });
    expect(ledgers).toHaveLength(1); // reset when the match opens (roster still empty)
    expect(ledgers[0].players).toEqual([]);

    // 1st tick: the match's roster is BORN here (upsertPlayers) — re-emits.
    // Without this the dashboard has zero columns until someone scores, saves, or gets demoed.
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-LEDGER-1', Game: { TimeSeconds: 250 }, Players: [{ PrimaryId: 'steam:a', Name: 'A', TeamNum: 0 }] },
    });
    expect(ledgers).toHaveLength(2);
    expect(ledgers[1].players.map((p) => p.name)).toEqual(['A']);
    expect(ledgers[1].players[0].linhas).toEqual([]); // with a column and no play: the §6 screen

    // 2nd tick: same roster, score/clock change, nobody scored — NOT a re-emission
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-LEDGER-1', Game: { TimeSeconds: 240 }, Players: [{ PrimaryId: 'steam:a', Name: 'A', TeamNum: 0 }] },
    });
    expect(ledgers).toHaveLength(2); // live doesn't recompute the ledger

    rec.handle({
      event: 'StatfeedEvent',
      data: { EventName: 'Save', Player: { PrimaryId: 'steam:a', Name: 'A', TeamNum: 0 } },
    });
    expect(ledgers).toHaveLength(3); // one stat_event, one recomputation
    const a = ledgers[2].players.find((p) => p.name === 'A')!;
    expect(a.linhas).toHaveLength(1);
    expect(a.linhas[0].type).toBe('Save');
  });

  it('30s into the match with no awards: the last ledger has the SAME players as the last live', () => {
    // The repro, number for number: before the fix it was 30 `live` events with 2
    // players against 1 `sfs-ledger` with 0 — ZERO columns on screen for the first 30s
    // of every match.
    const { rec } = makeRecorder();
    const ledgers: Ledger[] = [];
    const lives: Live[] = [];
    rec.on('sfs-ledger', (l: Ledger) => ledgers.push(l));
    rec.on('live', (l: Live) => lives.push(l));

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-30S' } });
    for (let i = 0; i < 30; i++) {
      rec.handle({
        event: 'UpdateState',
        data: {
          MatchGuid: 'G-30S',
          Game: { TimeSeconds: 300 - i },
          Players: [
            { PrimaryId: 'steam:a', Name: 'A', TeamNum: 0 },
            { PrimaryId: 'steam:b', Name: 'B', TeamNum: 1 },
          ],
        },
      });
    }

    expect(lives).toHaveLength(30);
    const nomesNoLive = lives.at(-1)!.players.map((p) => p.name).sort();
    const ultimo = ledgers.at(-1)!;
    expect(ultimo.players.map((p) => p.name).sort()).toEqual(nomesNoLive);
    expect(ultimo.players.every((p) => p.linhas.length === 0)).toBe(true);
    // and the re-emission is on a roster CHANGE, not a tick: opening + both entries
    expect(ledgers).toHaveLength(2);
  });

  it('whoever LEAVES vanishes from the screen; the substitute does not become a 7th column', () => {
    // The repro, number for number: `match_players` is historical and never loses a
    // row, and the roster came straight from it — b3 left and kept its column (no chip,
    // with a ledger), the sub got ADDED, and a 7th column clipped its label at both
    // resolutions (CDP in the real build). The decision: §1.1 talks about who's ON THE
    // FIELD. If b3 comes back, their column comes back with their ledger — which never
    // left the database.
    const { rec } = makeRecorder();
    const ledgers: Ledger[] = [];
    rec.on('sfs-ledger', (l: Ledger) => ledgers.push(l));

    const tick = (nomes: string[]) =>
      rec.handle({
        event: 'UpdateState',
        data: {
          MatchGuid: 'G-SUB',
          Game: { TimeSeconds: 200 },
          Players: nomes.map((n, i) => ({ PrimaryId: `steam:${n}`, Name: n, TeamNum: i < 3 ? 0 : 1 })),
        },
      });

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-SUB' } });
    tick(['a1', 'a2', 'a3', 'b1', 'b2', 'b3']);
    expect(ledgers.at(-1)!.players.map((p) => p.name)).toEqual(['a1', 'a2', 'a3', 'b1', 'b2', 'b3']);

    tick(['a1', 'a2', 'a3', 'b1', 'b2']); // b3 left
    expect(ledgers.at(-1)!.players.map((p) => p.name)).toEqual(['a1', 'a2', 'a3', 'b1', 'b2']);

    tick(['a1', 'a2', 'a3', 'b1', 'b2', 'sub']); // substitute entered
    const nomes = ledgers.at(-1)!.players.map((p) => p.name);
    expect(nomes).toHaveLength(6); // never 7
    expect(nomes).not.toContain('b3');

    tick(['a1', 'a2', 'a3', 'b1', 'b2', 'sub']); // same set: doesn't re-emit
    const antes = ledgers.length;
    tick(['a1', 'a2', 'a3', 'b1', 'b2', 'sub']);
    expect(ledgers).toHaveLength(antes);

    tick(['a1', 'a2', 'a3', 'b1', 'b2', 'b3']); // b3 came back: their column comes back
    expect(ledgers.at(-1)!.players.map((p) => p.name)).toContain('b3');
  });

  it('resets again when opening a NEW match, even with data from the previous match in the database', () => {
    const { rec } = makeRecorder();
    const ledgers: Ledger[] = [];
    rec.on('sfs-ledger', (l: Ledger) => ledgers.push(l));

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-OLD' } });
    rec.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-OLD', Players: [{ PrimaryId: 'steam:a', Name: 'A', TeamNum: 0 }] },
    });
    rec.handle({
      event: 'StatfeedEvent',
      data: { EventName: 'Save', Player: { PrimaryId: 'steam:a', Name: 'A', TeamNum: 0 } },
    });
    expect(ledgers.at(-1)!.players[0].linhas).toHaveLength(1);
    const oldMatchId = ledgers.at(-1)!.matchId;

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-NEW' } }); // abandons G-OLD, opens another
    const last = ledgers.at(-1)!;
    expect(last.matchId).not.toBe(oldMatchId);
    expect(last.players).toEqual([]); // the new match inherits nothing
  });

  it('resume (server restarted mid-match): the source is the database, comes out correct without waiting for a new stat_event', () => {
    const db = openDb(':memory:');

    // "process 1": records a Save and dies (no further events).
    const rec1 = new Recorder(db);
    rec1.sessionStarted('raw1.json');
    rec1.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-RESUME' } });
    rec1.handle({
      event: 'UpdateState',
      data: { MatchGuid: 'G-RESUME', Players: [{ PrimaryId: 'steam:a', Name: 'A', TeamNum: 0 }] },
    });
    rec1.handle({
      event: 'StatfeedEvent',
      data: { EventName: 'Save', Player: { PrimaryId: 'steam:a', Name: 'A', TeamNum: 0 } },
    });

    // "process 2": a NEW instance (matchStartedAtMs=0, no memory of process 1), same database.
    const rec2 = new Recorder(db);
    rec2.sessionStarted('raw2.json');
    const ledgers: Ledger[] = [];
    rec2.on('sfs-ledger', (l: Ledger) => ledgers.push(l));
    // reconnect: the game sends MatchCreated again with the SAME guid (beginMatch reopens)
    rec2.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-RESUME' } });

    expect(ledgers).toHaveLength(1);
    const a = ledgers[0].players.find((p) => p.name === 'A')!;
    expect(a.linhas).toHaveLength(1); // process 1's Save, read from the database — for free
    expect(a.linhas[0].type).toBe('Save');
  });
});

// ---------------------------------------------------------------------------------------
// A match planted directly in the database: it's the only way to CHOOSE the `wall_clock`
// values (the recorder stamps Date.now() when recording) and thus reproduce the earlier
// repros with a number. The emission goes through the real path (resume → emitLedger →
// loadSfsEvents → ledgerOf).
// ---------------------------------------------------------------------------------------

interface EventoPlantado { type: string; playerId: number | null; gameTime: number | null; wallClock: number | null }

function plantarPartida(db: Db, guid: string, jogadores: { name: string; team: 0 | 1 }[], eventos: EventoPlantado[]): number {
  db.prepare("INSERT INTO sessions (connected_at, raw_log_path) VALUES ('', '')").run();
  const m = db.prepare("INSERT INTO matches (session_id, started_at, match_guid) VALUES (1, '', ?)").run(guid);
  const matchId = Number(m.lastInsertRowid);
  jogadores.forEach((j, i) => {
    db.prepare("INSERT INTO players (primary_id, name, first_seen, last_seen) VALUES (?, ?, '', '')")
      .run(`steam:${j.name}`, j.name);
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, ?)').run(matchId, i + 1, j.team);
  });
  for (const ev of eventos) {
    db.prepare(
      'INSERT INTO stat_events (match_id, player_id, type, game_time, metadata, wall_clock) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(matchId, ev.playerId, ev.type, ev.gameTime, JSON.stringify({ t0: 0, t1: 0, ot: false }), ev.wallClock);
  }
  return matchId;
}

/** Reopens the planted match in a NEW process and returns the ledger that comes out of the resume. */
function ledgerDaRetomada(db: Db, guid: string): Ledger {
  const rec = new Recorder(db);
  rec.sessionStarted('raw.json');
  const ledgers: Ledger[] = [];
  rec.on('sfs-ledger', (l: Ledger) => ledgers.push(l));
  rec.handle({ event: 'MatchCreated', data: { MatchGuid: guid } });
  return ledgers.at(-1)!;
}

describe("each line carries its OWN event's wall_clock, with the variant-mode filter in the path", () => {
  it("a live Breakout match: the Shot's score uses its own minute, not an earlier event's", () => {
    // The review's fixture: 10 recorded, 4 reach the engine (SFS-2.2 pulls out
    // CenterBall/ClearBall in variant mode). Zipping by index, the Shot inherited the
    // 2nd RAW line's wall_clock (5s) instead of its own (40s) — an inflated score, shown
    // with no error at all.
    const db = openDb(':memory:');
    const T0 = Date.now() - 120_000; // the match started 2 min ago
    const s = (seg: number) => T0 + seg * 1000;
    const matchId = plantarPartida(db, 'G-BREAKOUT', [{ name: 'A', team: 0 }], [
      { type: 'BreakoutDamage', playerId: 1, gameTime: 300, wallClock: s(0) },
      { type: 'ClearBall', playerId: 1, gameTime: 295, wallClock: s(5) },
      { type: 'CenterBall', playerId: 1, gameTime: 290, wallClock: s(10) },
      { type: 'ClearBall', playerId: 1, gameTime: 285, wallClock: s(15) },
      { type: 'CenterBall', playerId: 1, gameTime: 280, wallClock: s(20) },
      { type: 'ClearBall', playerId: 1, gameTime: 275, wallClock: s(25) },
      { type: 'Shot', playerId: 1, gameTime: 260, wallClock: s(40) },
      { type: 'ClearBall', playerId: 1, gameTime: 250, wallClock: s(50) },
      { type: 'Goal', playerId: 1, gameTime: 230, wallClock: s(70) },
      { type: 'Save', playerId: 1, gameTime: 210, wallClock: s(90) },
    ]);

    const { events } = loadSfsEvents(db, matchId);
    expect(events.map((e) => e.type)).toEqual(['BreakoutDamage', 'Shot', 'Goal', 'Save']); // the variant-mode filter
    // and each line that survived carries ITS OWN wall_clock, not the one from the line at the same position
    expect(events.map((e) => e.wallClock)).toEqual([s(0), s(40), s(70), s(90)]);

    const linhas = ledgerDaRetomada(db, 'G-BREAKOUT').players[0].linhas;
    const shot = linhas.find((l) => l.type === 'Shot')!;
    const rawAteOShot = accumulateRaw(events.slice(0, 2)).get(1) ?? 0;
    expect(shot.nota).toBe(liveNota(rawAteOShot, 40 / 60)); // ITS OWN minute
    expect(shot.nota).not.toBe(liveNota(rawAteOShot, 5 / 60)); // what zipping by index used to give

    // the 5 lines the filter pulls out of the RAW total stay on the SCREEN, with
    // weight `—`. Before this fix, the Breakout ledger lost 110 ClearBall + 37 CenterBall
    // from match 395 — the old test here expected exactly that amputation, against the
    // product decision behind this rule.
    expect(linhas.map((l) => l.type)).toEqual([
      'Save', 'Goal', 'ClearBall', 'Shot', 'ClearBall', 'CenterBall', 'ClearBall', 'CenterBall', 'ClearBall', 'BreakoutDamage',
    ]);
    for (const l of linhas.filter((x) => x.type === 'CenterBall' || x.type === 'ClearBall')) {
      expect(l.peso, `${l.type} in variant mode: happened, didn't count`).toBeNull();
    }
    // and none of this touched the score: the top level is still the engine's math over the filtered list
    expect(ledgerDaRetomada(db, 'G-BREAKOUT').players[0].nota).toBe(
      liveNota(accumulateRaw(events).get(1) ?? 0, (Date.now() - T0) / 60000),
    );
  });

  it('a NORMAL match never sees the filter: no line outside the raw total, center/clear at ×1.0', () => {
    // acceptance: the common path (no variant-mode marker) has to come out identical.
    const db = openDb(':memory:');
    const T0 = Date.now() - 60_000;
    const matchId = plantarPartida(db, 'G-NORMAL', [{ name: 'A', team: 0 }], [
      { type: 'ClearBall', playerId: 1, gameTime: 290, wallClock: T0 + 10_000 },
      { type: 'CenterBall', playerId: 1, gameTime: 280, wallClock: T0 + 20_000 },
      { type: 'KickoffWon', playerId: 1, gameTime: 300, wallClock: T0 + 1_000 },
      { type: 'Shot', playerId: 1, gameTime: 260, wallClock: T0 + 40_000 },
    ]);

    const { events, todos } = loadSfsEvents(db, matchId);
    expect(todos).toEqual(events); // with no variant mode, the two projections are the same list
    expect(todos.every((e) => e.contaNaNota)).toBe(true);

    const linhas = ledgerDaRetomada(db, 'G-NORMAL').players[0].linhas;
    expect(linhas.map((l) => l.peso)).toEqual([1.0, 1.0, 1.0, 1.0]); // all three pay
    expect(linhas).toHaveLength(4);
  });

  it('each payload line carries the stat_events id (a stable key for the client)', () => {
    const db = openDb(':memory:');
    const T0 = Date.now() - 60_000;
    const matchId = plantarPartida(db, 'G-IDS', [{ name: 'A', team: 0 }], [
      { type: 'ClearBall', playerId: 1, gameTime: 290, wallClock: T0 + 10_000 },
      { type: 'Shot', playerId: 1, gameTime: 280, wallClock: T0 + 20_000 },
      { type: 'Shot', playerId: 1, gameTime: 280, wallClock: T0 + 20_000 }, // identical to the previous one
    ]);

    const linhas = ledgerDaRetomada(db, 'G-IDS').players[0].linhas;
    const { todos } = loadSfsEvents(db, matchId);
    expect([...linhas].reverse().map((l) => l.id)).toEqual(todos.map((e) => e.id));
    // two identical events in the same second are still TWO distinguishable lines
    expect(new Set(linhas.map((l) => l.id)).size).toBe(linhas.length);
  });
});

describe('resume does not flatten the ledger or produce NaN', () => {
  it("each line's minute is the same before and after the outage", () => {
    // A 10-min match that dropped: all the wall_clock values are from BEFORE. With the
    // anchor at Date.now(), every minute turned negative — 6.5 flattened across every
    // line, NaN at −3 min.
    const db = openDb(':memory:');
    const T0 = Date.now() - 600_000;
    const s = (seg: number) => T0 + seg * 1000;
    const matchId = plantarPartida(db, 'G-QUEDA', [{ name: 'A', team: 0 }], [
      { type: 'Shot', playerId: 1, gameTime: 240, wallClock: s(60) },
      { type: 'Save', playerId: 1, gameTime: 120, wallClock: s(180) },
      { type: 'Goal', playerId: 1, gameTime: 60, wallClock: s(240) },
    ]);

    const depois = ledgerDaRetomada(db, 'G-QUEDA').players[0];

    // "before the outage": the scores the original process displayed, with the real anchor.
    const { events } = loadSfsEvents(db, matchId);
    const minutosDe = [60, 180, 240].map((seg) => seg / 60);
    const notasAntes = events.map((_, i) => liveNota(accumulateRaw(events.slice(0, i + 1)).get(1) ?? 0, minutosDe[i]));

    // lines come most recent FIRST — reversed to compare in event order
    expect([...depois.linhas].reverse().map((l) => l.nota)).toEqual(notasAntes);
    expect(depois.linhas.every((l) => Number.isFinite(l.nota))).toBe(true);
    expect(Number.isFinite(depois.nota)).toBe(true);
    // and no line stayed stuck at the 6.5 anchor (the flattening the repro showed)
    expect(depois.linhas.map((l) => l.nota)).not.toEqual([6.5, 6.5, 6.5]);
  });

  // KNOWN LIMITATION, NOT A CONTRACT (recorded in round 2 of QA): a re-run
  // inherits the previous run's `stat_events` and ADDS TO THEM — measured 6/12/18
  // lines over three loops. Not an issue introduced here: running the same script on
  // master, without the ledger, the podium raw goes from 125 to 425 the same way. It's a
  // run-identity issue in the recorder (tracked in the backlog). What this test asserts
  // is ONLY the anchor; if someone fixes the accumulation, the inherited line vanishes
  // from here and that's progress, not a regression.
  it('a RE-RUN (an `ended` guid coming back) does not inherit the anchor: the clock restarts', () => {
    // The counter-proof to the one above, same rule as
    // `resetMatchAccumulators`/`clearGoals`: a MatchCreated with an already-ended guid is
    // the simulator in --loop, not a reconnect. Rebuilding there would anchor the NEW run
    // at the start of the previous one and age the whole match right out of the gate
    // (big minutes = score pulled down on every line).
    const db = openDb(':memory:');
    const T0 = Date.now() - 600_000;
    const matchId = plantarPartida(db, 'G-LOOP', [{ name: 'A', team: 0 }], [
      { type: 'Goal', playerId: 1, gameTime: 60, wallClock: T0 + 240_000 },
    ]);
    db.prepare("UPDATE matches SET ended_reason = 'ended' WHERE id = ?").run(matchId);

    const linhas = ledgerDaRetomada(db, 'G-LOOP').players[0].linhas;
    // anchor = now: the event from 6 min ago lands at minute 0 (clamp), score at the anchor
    expect(linhas[0].nota).toBe(liveNota(accumulateRaw(loadSfsEvents(db, matchId).events).get(1) ?? 0, 0));
  });

  it.each(['forfeit', 'abandoned'])('%s coming back is a RESUME, not a re-run: anchor rebuilt', (reason) => {
    // The rule is `ended_reason === 'ended'`, the SAME one beginMatch already uses two
    // lines below to decide `resetMatchAccumulators`/`clearGoals` ("forfeit and fragment
    // stay reopenable — a socket drop mid-game has to resume"). Only whoever saw
    // MatchEnded truly ended; forfeit and fragment coming back are the outage this rule
    // exists to cover. This test locks that down: if someone widens the rule, a reconnect's
    // ledger goes back to being born flattened at the anchor.
    const db = openDb(':memory:');
    const T0 = Date.now() - 600_000;
    const matchId = plantarPartida(db, `G-${reason}`, [{ name: 'A', team: 0 }], [
      { type: 'Goal', playerId: 1, gameTime: 60, wallClock: T0 + 240_000 },
    ]);
    db.prepare('UPDATE matches SET ended_reason = ? WHERE id = ?').run(reason, matchId);

    const linhas = ledgerDaRetomada(db, `G-${reason}`).players[0].linhas;
    const raw = accumulateRaw(loadSfsEvents(db, matchId).events).get(1) ?? 0;
    expect(linhas[0].nota).toBe(liveNota(raw, 4)); // the goal at 4 min into the match, same as before the outage
    expect(linhas[0].nota).not.toBe(liveNota(raw, 0)); // ≠ what a re-run would give
  });
});
