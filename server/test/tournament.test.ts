// server/test/tournament.test.ts
import { describe, expect, it, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb, type Db } from '../src/db.js';
import { registerApi } from '../src/api.js';
import { Recorder } from '../src/recorder.js';
import {
  tournamentProgress,
  loadTournamentMatches,
  startRun,
  abandonRun,
  advanceSignal,
  state,
  DEFAULT_RULESET,
  TOURNAMENT_GAP_MS,
  type TournamentMatchInput,
} from '../src/tournament.js';

const START = '2026-08-13T00:00:00Z';

/** A synthetic match for the fold — id becomes the hour of day (makes "when" easier to read). */
function mk(id: number, outcome: 'win' | 'loss', endedReason: string | null = 'ended'): TournamentMatchInput {
  return { id, startedAt: `2026-08-13T${String(id).padStart(2, '0')}:00:00Z`, outcome, endedReason };
}

describe('tournamentProgress — pure fold', () => {
  it('a new run (no games) stays em_andamento in R1, 0-0', () => {
    const p = tournamentProgress([], START, DEFAULT_RULESET, Date.parse(START));
    expect(p).toMatchObject({ status: 'em_andamento', round: 'R1', seriesScore: { mine: 0, theirs: 0 }, gamesPlayed: 0, lastEvent: 'none' });
  });

  it('single: 1 win already advances the round (R1 → R2)', () => {
    const p = tournamentProgress([mk(1, 'win')], START, DEFAULT_RULESET, Date.parse(START));
    expect(p).toMatchObject({ status: 'em_andamento', round: 'R2', seriesScore: { mine: 0, theirs: 0 }, lastEvent: 'advance' });
  });

  it('best-of-3 closes in 2 games (2-0) when it can', () => {
    const matches = [mk(1, 'win'), mk(2, 'win'), mk(3, 'win'), mk(4, 'win'), mk(5, 'win')]; // R1,R2,QF + SF 2-0
    const p = tournamentProgress(matches, START, DEFAULT_RULESET, Date.parse(START));
    expect(p).toMatchObject({ status: 'em_andamento', round: 'F', seriesScore: { mine: 0, theirs: 0 }, gamesPlayed: 5, lastEvent: 'advance' });
  });

  it('best-of-3 goes to 3 games when the series ties 1-1', () => {
    const matches = [mk(1, 'win'), mk(2, 'win'), mk(3, 'win'), mk(4, 'win'), mk(5, 'loss')]; // SF 1-1, still open
    const p = tournamentProgress(matches, START, DEFAULT_RULESET, Date.parse(START));
    expect(p).toMatchObject({ status: 'em_andamento', round: 'SF', seriesScore: { mine: 1, theirs: 1 }, lastEvent: 'none' });
    const decided = [...matches, mk(6, 'win')]; // 2-1 closes it
    const p2 = tournamentProgress(decided, START, DEFAULT_RULESET, Date.parse(START));
    expect(p2).toMatchObject({ status: 'em_andamento', round: 'F', seriesScore: { mine: 0, theirs: 0 }, gamesPlayed: 6, lastEvent: 'advance' });
  });

  it('Second Chance: losing R1 the 1st time restarts it (doesn\'t eliminate)', () => {
    const p = tournamentProgress([mk(1, 'loss')], START, DEFAULT_RULESET, Date.parse(START));
    expect(p).toMatchObject({ status: 'em_andamento', round: 'R1', seriesScore: { mine: 0, theirs: 0 }, usedSecondChance: true, lastEvent: 'segunda_chance' });
  });

  it('Second Chance: losing R1 again (already used) eliminates', () => {
    const p = tournamentProgress([mk(1, 'loss'), mk(2, 'loss')], START, DEFAULT_RULESET, Date.parse(START));
    expect(p).toMatchObject({ status: 'eliminado', round: 'R1', usedSecondChance: true, lastEvent: 'eliminado' });
  });

  it('losing in R2 eliminates directly — Second Chance is only for R1', () => {
    const p = tournamentProgress([mk(1, 'win'), mk(2, 'loss')], START, DEFAULT_RULESET, Date.parse(START));
    expect(p).toMatchObject({ status: 'eliminado', round: 'R2', lastEvent: 'eliminado' });
  });

  it('my own forfeit/abandoned eliminates on the spot — even with outcome "win" (a crooked score) and an open series', () => {
    // reaches SF leading 1-0 and leaves mid-way through game 2: even "winning" on paper, leaving = eliminated
    const matches = [mk(1, 'win'), mk(2, 'win'), mk(3, 'win'), mk(4, 'win'), { ...mk(5, 'win'), endedReason: 'forfeit' }];
    const p = tournamentProgress(matches, START, DEFAULT_RULESET, Date.parse(START));
    expect(p).toMatchObject({ status: 'eliminado', round: 'SF', gamesPlayed: 5, lastEvent: 'eliminado' });
  });

  it('my own "abandoned" (fragment) also eliminates — the same comparison as forfeit', () => {
    const p = tournamentProgress([{ ...mk(1, 'loss'), endedReason: 'abandoned' }], START, DEFAULT_RULESET, Date.parse(START));
    expect(p.status).toBe('eliminado');
  });

  it('B2: a W.O. win advances normally — a walkover NEVER eliminates the winner', () => {
    // session finding 2: the game ALSO fires MatchEnded on a real walkover ("WINNER BY
    // FORFEIT" on screen), so `ended_reason` stays 'ended' — walkover only lives in
    // matches's new column (outside the fold, TournamentMatchInput doesn't even have that field,
    // Owner's decision: the count doesn't change). The "my own abandonment eliminates" protection
    // guard only looks at forfeit/abandoned; a W.O. win (endedReason='ended', outcome='win')
    // is structurally identical to a normal win for the fold — a regression is locked down here
    // so "I won because the other one left" doesn't get confused with "I left".
    const matches = [mk(1, 'win'), mk(2, 'win'), mk(3, 'win'), mk(4, 'win'), mk(5, 'win')]; // R1..QF + SF 2-0, all 'ended'
    const p = tournamentProgress(matches, START, DEFAULT_RULESET, Date.parse(START));
    expect(p).toMatchObject({ status: 'em_andamento', round: 'F', lastEvent: 'advance' });
    // and the ceiling champion run (7 games) also closes normally if every win comes from a W.O.
    const campeao = [1, 2, 3, 4, 5, 6, 7].map((i) => mk(i, 'win'));
    const pCampeao = tournamentProgress(campeao, START, DEFAULT_RULESET, Date.parse(START));
    expect(pCampeao).toMatchObject({ status: 'campeao', lastEvent: 'campeao' });
  });

  it('champion at the floor: 7 games (3 single 1-0 + SF 2-0 + F 2-0)', () => {
    const matches = [1, 2, 3, 4, 5, 6, 7].map((i) => mk(i, 'win'));
    const p = tournamentProgress(matches, START, DEFAULT_RULESET, Date.parse(START));
    expect(p).toMatchObject({ status: 'campeao', round: 'F', gamesPlayed: 7, seriesScore: { mine: 2, theirs: 0 }, lastEvent: 'campeao' });
  });

  it('champion at the ceiling: 9 games (SF and F both going to 3, 2-1 each)', () => {
    const outcomes: ('win' | 'loss')[] = ['win', 'win', 'win', 'win', 'loss', 'win', 'win', 'loss', 'win'];
    const matches = outcomes.map((o, i) => mk(i + 1, o));
    const p = tournamentProgress(matches, START, DEFAULT_RULESET, Date.parse(START));
    expect(p).toMatchObject({ status: 'campeao', round: 'F', gamesPlayed: 9, seriesScore: { mine: 2, theirs: 1 }, lastEvent: 'campeao' });
  });

  it('gap: a run stopped past TOURNAMENT_GAP_HOURS expires QUIETLY (lastEvent none)', () => {
    const matches = [mk(1, 'win')]; // still em_andamento in R2; last activity = matches[0].startedAt
    const lastActivity = Date.parse(matches[0].startedAt);
    const dentro = tournamentProgress(matches, START, DEFAULT_RULESET, lastActivity + TOURNAMENT_GAP_MS - 1000);
    expect(dentro.status).toBe('em_andamento');
    const fora = tournamentProgress(matches, START, DEFAULT_RULESET, lastActivity + TOURNAMENT_GAP_MS + 1000);
    expect(fora).toMatchObject({ status: 'expirada', lastEvent: 'none' });
  });

  it('gap: with NO games at all, it expires counting from the run\'s start (not from a nonexistent "game zero")', () => {
    const fora = tournamentProgress([], START, DEFAULT_RULESET, Date.parse(START) + TOURNAMENT_GAP_MS + 1000);
    expect(fora.status).toBe('expirada');
  });

  it('a run already terminal (champion/eliminated) doesn\'t expire from a gap — the break exits the loop first', () => {
    const matches = [1, 2, 3, 4, 5, 6, 7].map((i) => mk(i, 'win'));
    const p = tournamentProgress(matches, START, DEFAULT_RULESET, Date.parse(START) + 100 * TOURNAMENT_GAP_MS);
    expect(p.status).toBe('campeao');
  });

  it('a CONSECUTIVE gap between matches in the MIDDLE of the run kills it, even with a recent last match (QA finding c)', () => {
    // a 7h+ hole between m1 and m2 — but "now" is right after m2 (it would look "fresh"
    // if we only compared the LAST match vs now, the bug QA found)
    const m1 = mk(1, 'win'); // 2026-08-13T01:00:00Z
    const m2: TournamentMatchInput = { id: 2, startedAt: '2026-08-13T08:00:01Z', outcome: 'win', endedReason: 'ended' };
    const nowMs = Date.parse(m2.startedAt) + 1000;
    const p = tournamentProgress([m1, m2], START, DEFAULT_RULESET, nowMs);
    // only m1 was processed (advanced R1→R2); m2 never gets in — the gap already killed the run there
    expect(p).toMatchObject({ status: 'expirada', lastEvent: 'none', round: 'R2', gamesPlayed: 1, lastMatchId: 1 });
  });

  it('small gaps that ADD UP to more than 6h since the run started do not expire — only the CONSECUTIVE one counts', () => {
    const matches: TournamentMatchInput[] = [
      { id: 1, startedAt: '2026-08-13T00:00:00Z', outcome: 'win', endedReason: 'ended' },
      { id: 2, startedAt: '2026-08-13T05:00:00Z', outcome: 'win', endedReason: 'ended' }, // 5h from the start
      { id: 3, startedAt: '2026-08-13T09:00:00Z', outcome: 'win', endedReason: 'ended' }, // 4h from the previous one
    ];
    const p = tournamentProgress(matches, START, DEFAULT_RULESET, Date.parse('2026-08-13T09:00:00Z'));
    expect(p.status).toBe('em_andamento'); // 9h since the start, but no single hole > 6h
  });
});

function seedMe(db: Db): void {
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  db.prepare("INSERT INTO players (id, primary_id, name, is_me, first_seen, last_seen) VALUES (1, 'me', 'Eu', 1, 't', 't')").run();
}

/** A full real match: `id`, time, scoreline (team 0 = me), and a named opponent. */
function seedMatch(db: Db, id: number, hour: number, myScore: number, theirScore: number, opponentName: string, endedReason: string | null = 'ended'): void {
  db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (?, ?, ?, 't', 't')").run(id + 100, `opp${id}`, opponentName);
  const startedAt = `2026-08-13T${String(hour).padStart(2, '0')}:00:00Z`;
  const endedAt = `2026-08-13T${String(hour).padStart(2, '0')}:05:00Z`;
  db.prepare(
    `INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
     VALUES (?, ?, 1, ?, ?, ?, ?, ?)`,
  ).run(id, 'g' + id, startedAt, endedAt, myScore, theirScore, endedReason);
  db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, 1, 0)').run(id);
  db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, 1)').run(id, id + 100);
}

describe('loadTournamentMatches — the invisible instant match', () => {
  it('countsAsMatch filters it out for free: a match < 1min or tied never reaches the fold', () => {
    const db = openDb(':memory:');
    seedMe(db);
    // instant: same minute (started_at == ended_at), a decided scoreline — lasts 0min
    db.prepare(
      "INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (1, 'g1', 1, '2026-08-13T00:00:00Z', '2026-08-13T00:00:00Z', 3, 1)",
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    // tied: lasts a normal duration but 2-2 never decides
    db.prepare(
      "INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (2, 'g2', 1, '2026-08-13T01:00:00Z', '2026-08-13T01:05:00Z', 2, 2)",
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (2, 1, 0)').run();

    expect(loadTournamentMatches(db, '2026-08-13T00:00:00Z')).toEqual([]);
  });

  it('loads ended_reason along with it (doesn\'t come from myMatches)', () => {
    const db = openDb(':memory:');
    seedMe(db);
    seedMatch(db, 1, 0, 1, 5, 'Rival', 'forfeit');
    const loaded = loadTournamentMatches(db, START);
    expect(loaded).toEqual([{ id: 1, startedAt: '2026-08-13T00:00:00Z', outcome: 'loss', endedReason: 'forfeit' }]);
  });
});

describe('loadTournamentMatches — abandonment eligibility (adversarial QA T1/T2 finding a)', () => {
  it('an abandoned instant match (<60s, decided scoreline) now SHOWS UP — it used to be invisible just like countsAsMatch', () => {
    const db = openDb(':memory:');
    seedMe(db);
    // Alt+F4 at 5s into the game: already 1-0, but countsAsMatch would fail it for duration
    db.prepare(
      `INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
       VALUES (1, 'g1', 1, '2026-08-13T01:00:00Z', '2026-08-13T01:00:05Z', 1, 0, 'abandoned')`,
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    const loaded = loadTournamentMatches(db, START);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({ id: 1, endedReason: 'abandoned' });
    expect(tournamentProgress(loaded, START, DEFAULT_RULESET, Date.parse('2026-08-13T01:00:05Z')).status).toBe('eliminado');
  });

  it('an abandoned tied match (0-0, normal duration) now SHOWS UP — it used to be invisible just like countsAsMatch', () => {
    const db = openDb(':memory:');
    seedMe(db);
    // disconnected mid-game, scoreline still 0-0 when it closed
    db.prepare(
      `INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
       VALUES (1, 'g1', 1, '2026-08-13T01:00:00Z', '2026-08-13T01:05:00Z', 0, 0, 'abandoned')`,
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    const loaded = loadTournamentMatches(db, START);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({ id: 1, endedReason: 'abandoned' });
    expect(tournamentProgress(loaded, START, DEFAULT_RULESET, Date.parse('2026-08-13T01:05:00Z')).status).toBe('eliminado');
  });

  it('an abandoned match with NO guid (freeplay/menu) stays OUT — it\'s not the "I left the tournament" this rule punishes', () => {
    const db = openDb(':memory:');
    seedMe(db);
    db.prepare(
      `INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
       VALUES (1, NULL, 1, '2026-08-13T01:00:00Z', '2026-08-13T01:00:05Z', 0, 0, 'abandoned')`,
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    expect(loadTournamentMatches(db, START)).toEqual([]);
  });

  it('end-to-end via state(): a tied abandonment in the first minutes really eliminates the run', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    db.prepare(
      `INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
       VALUES (1, 'g1', 1, '2026-08-13T01:00:00Z', '2026-08-13T01:00:05Z', 0, 0, 'abandoned')`,
    ).run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();

    expect(state(db, Date.parse('2026-08-13T01:00:05Z')).status).toBe('eliminado');
  });

  it('an INSTANT abandonment (before the 1st UpdateState) with NO row at all in match_players now SHOWS UP — LEFT JOIN instead of INNER', () => {
    const db = openDb(':memory:');
    seedMe(db);
    // Alt+F4 before any tick arrives: matches exists (beginMatch already wrote the row),
    // match_players never got populated for anyone (upsertPlayers runs on UpdateState, which never happened)
    db.prepare(
      `INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
       VALUES (1, 'g1', 1, '2026-08-13T01:00:00Z', '2026-08-13T01:00:01Z', 0, 0, 'abandoned')`,
    ).run();

    const loaded = loadTournamentMatches(db, START);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({ id: 1, endedReason: 'abandoned' });
    expect(tournamentProgress(loaded, START, DEFAULT_RULESET, Date.parse('2026-08-13T01:00:01Z')).status).toBe('eliminado');
  });

  it('end-to-end via state(): an instant abandonment with no match_players really eliminates the run (doesn\'t stay invisible)', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    db.prepare(
      `INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
       VALUES (1, 'g1', 1, '2026-08-13T01:00:00Z', '2026-08-13T01:00:01Z', 0, 0, 'abandoned')`,
    ).run();

    expect(state(db, Date.parse('2026-08-13T01:00:01Z')).status).toBe('eliminado');
  });
});

describe('state/startRun/abandonRun — minimal persistence', () => {
  it('with no run at all: status "nenhuma"', () => {
    const db = openDb(':memory:');
    seedMe(db);
    expect(state(db).status).toBe('nenhuma');
  });

  it('startRun creates 0-0; blocks a 2nd run while the 1st is em_andamento', () => {
    const db = openDb(':memory:');
    seedMe(db);
    const r = startRun(db, START);
    expect('error' in r).toBe(false);
    expect(state(db, Date.parse(START)).status).toBe('em_andamento');
    const again = startRun(db, START);
    expect(again).toMatchObject({ error: expect.any(String), code: 'tournament_already_active' });
  });

  it('append-only closure: champion closes once, with the game count and the FINAL\'s opponent (last match)', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    // R1, R2, QF (single) + SF (2-0) + F (2-0) = 7 games; the final's opponent = "Final Boss"
    seedMatch(db, 1, 1, 3, 1, 'Adv R1');
    seedMatch(db, 2, 2, 3, 1, 'Adv R2');
    seedMatch(db, 3, 3, 3, 1, 'Adv QF');
    seedMatch(db, 4, 4, 3, 1, 'Adv SF');
    seedMatch(db, 5, 5, 3, 1, 'Adv SF');
    seedMatch(db, 6, 6, 3, 1, 'Final Boss');
    seedMatch(db, 7, 7, 3, 1, 'Final Boss');

    const v = state(db, Date.parse('2026-08-13T08:00:00Z'));
    expect(v).toMatchObject({ status: 'campeao', gamesPlayed: 7, finalOpponent: ['Final Boss'] });
    expect(v.closedAt).toBeTruthy();

    // 2nd read: the closure is FROZEN — doesn't reprocess (even if I inserted a new game, it wouldn't change)
    const closedAt1 = v.closedAt;
    const v2 = state(db, Date.parse('2026-08-14T08:00:00Z'));
    expect(v2.closedAt).toBe(closedAt1);
    expect(v2.status).toBe('campeao');
  });

  it('abandonRun closes as "abandonada" and frees up a new run', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    const closed = abandonRun(db, '2026-08-13T01:00:00Z');
    expect(closed).toMatchObject({ status: 'abandonada' });
    expect(state(db).status).toBe('abandonada');
    const restarted = startRun(db, '2026-08-13T02:00:00Z');
    expect('error' in restarted).toBe(false);
  });

  it('abandonRun doesn\'t overwrite a result the fold had already decided on its own', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    for (let i = 1; i <= 7; i++) seedMatch(db, i, i, 3, 1, 'Adv ' + i);
    const closed = abandonRun(db, '2026-08-13T08:00:00Z');
    expect(closed).toMatchObject({ status: 'campeao' }); // didn't become "abandonada"
  });
});

describe('rounds — opponent per round + endedReason (tournament.ts extension)', () => {
  it('rounds exposes the round, opponent, and endedReason of every match played, in order', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    seedMatch(db, 1, 1, 3, 1, 'Adv R1'); // R1 single, win -> advance
    seedMatch(db, 2, 2, 3, 1, 'Adv R2'); // R2 single, win -> advance

    const v = state(db, Date.parse('2026-08-13T03:00:00Z'));
    expect(v.rounds).toEqual([
      { round: 'R1', matchId: 1, opponent: ['Adv R1'], endedReason: 'ended' },
      { round: 'R2', matchId: 2, opponent: ['Adv R2'], endedReason: 'ended' },
    ]);
  });

  it('rounds labels the W.O. (forfeit) of the match that eliminated — the frontend knows it wasn\'t a normal game', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    seedMatch(db, 1, 1, 3, 1, 'Adv R1'); // R1 -> advances to R2
    seedMatch(db, 2, 2, 1, 5, 'Adv R2', 'forfeit'); // leaves mid-R2: W.O.

    const v = state(db, Date.parse('2026-08-13T03:00:00Z'));
    expect(v.status).toBe('eliminado');
    expect(v.rounds).toEqual([
      { round: 'R1', matchId: 1, opponent: ['Adv R1'], endedReason: 'ended' },
      { round: 'R2', matchId: 2, opponent: ['Adv R2'], endedReason: 'forfeit' },
    ]);
  });

  it('rounds of a CHAMPION (closed) run covers the entire title run, with names — not just the final\'s opponent', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    seedMatch(db, 1, 1, 3, 1, 'Adv R1');
    seedMatch(db, 2, 2, 3, 1, 'Adv R2');
    seedMatch(db, 3, 3, 3, 1, 'Adv QF');
    seedMatch(db, 4, 4, 3, 1, 'Final Boss'); // SF 1-0
    seedMatch(db, 5, 5, 3, 1, 'Final Boss'); // SF 2-0 -> advances to F
    seedMatch(db, 6, 6, 3, 1, 'Final Boss'); // F 1-0
    seedMatch(db, 7, 7, 3, 1, 'Final Boss'); // F 2-0 -> champion

    const v = state(db, Date.parse('2026-08-13T08:00:00Z'));
    expect(v.status).toBe('campeao');
    expect(v.rounds.map((r) => r.round)).toEqual(['R1', 'R2', 'QF', 'SF', 'SF', 'F', 'F']);
    expect(v.rounds[0]).toMatchObject({ matchId: 1, opponent: ['Adv R1'], endedReason: 'ended' });
    expect(v.rounds[6]).toMatchObject({ matchId: 7, opponent: ['Final Boss'], endedReason: 'ended' });

    // 2nd read (run already closed, a FROZEN record): rounds recomputes the fold (pure,
    // deterministic) but gives the SAME result — nothing changes, it's just a read
    const v2 = state(db, Date.parse('2026-08-14T08:00:00Z'));
    expect(v2.rounds).toEqual(v.rounds);
  });

  it('rounds of a CLOSED run does not leak matches played AFTER the closure (progressOf/loadTournamentMatches ceiling)', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    seedMatch(db, 1, 1, 3, 1, 'Adv R1'); // R1 -> R2, still em_andamento
    abandonRun(db, '2026-08-13T02:00:00Z'); // gives up in R2

    // keeps playing normal ranked AFTER abandoning the tournament, without starting a new one
    seedMatch(db, 2, 3, 3, 1, 'Ranked Rival');

    const v = state(db, Date.parse('2026-08-13T04:00:00Z'));
    expect(v.status).toBe('abandonada');
    expect(v.rounds).toEqual([{ round: 'R1', matchId: 1, opponent: ['Adv R1'], endedReason: 'ended' }]);
  });

  it('with no run at all: empty rounds (EMPTY_VIEW)', () => {
    const db = openDb(':memory:');
    seedMe(db);
    expect(state(db).rounds).toEqual([]);
  });
});

describe('advanceSignal — anti-reemission cursor (adversarial QA T1/T2 finding b)', () => {
  it('reprocessing the SAME last match (reconnect/--loop) doesn\'t re-emit a NON-terminal advance', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    seedMatch(db, 1, 1, 3, 1, 'Adv R1'); // R1 single, win → advances to R2 ('advance')

    const first = advanceSignal(db, Date.parse('2026-08-13T01:05:00Z'));
    expect(first).toMatchObject({ round: 'R2', event: 'advance' });

    // no NEW match — the recorder calling advanceSignal again for the SAME game
    // (guid reopened by a reconnect, or the simulator's --loop) must not re-emit
    const second = advanceSignal(db, Date.parse('2026-08-13T01:06:00Z'));
    expect(second).toBeNull();
  });

  it('a NEW match after the already-signaled advance emits normally — the cursor doesn\'t block a legitimate event', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    seedMatch(db, 1, 1, 3, 1, 'Adv R1'); // R1 → R2
    advanceSignal(db, Date.parse('2026-08-13T01:05:00Z'));
    seedMatch(db, 2, 2, 3, 1, 'Adv R2'); // R2 → QF, a NEW match

    const next = advanceSignal(db, Date.parse('2026-08-13T02:05:00Z'));
    expect(next).toMatchObject({ round: 'QF', event: 'advance' });
  });

  it('champion/eliminated were already protected by the append-only closure — the cursor doesn\'t change that, just reinforces it', () => {
    const db = openDb(':memory:');
    seedMe(db);
    startRun(db, START);
    for (let i = 1; i <= 7; i++) seedMatch(db, i, i, 3, 1, 'Adv ' + i);

    const first = advanceSignal(db, Date.parse('2026-08-13T08:00:00Z'));
    expect(first).toMatchObject({ status: 'campeao', event: 'campeao' });

    // reprocessing the same decisive match: the run is already closed (closedAt) — doesn't even reach the cursor
    const second = advanceSignal(db, Date.parse('2026-08-13T08:01:00Z'));
    expect(second).toBeNull();
  });

  it('with no active run: null, without touching the database', () => {
    const db = openDb(':memory:');
    seedMe(db);
    expect(advanceSignal(db)).toBeNull();
  });
});

describe('/api/tournament routes', () => {
  let app: FastifyInstance;
  afterEach(async () => app?.close());

  function build(): Db {
    const db = openDb(':memory:');
    seedMe(db);
    app = Fastify();
    registerApi(app, db);
    return db;
  }

  it('POST start → GET reflects em_andamento 0-0 → POST start again is 400', async () => {
    build();
    const started = await app.inject({ method: 'POST', url: '/api/tournament/start' });
    expect(started.statusCode).toBe(200);
    expect(started.json()).toMatchObject({ status: 'em_andamento' });

    const got = await app.inject({ method: 'GET', url: '/api/tournament' });
    expect(got.json()).toMatchObject({ status: 'em_andamento', round: 'R1', seriesScore: { mine: 0, theirs: 0 } });

    const again = await app.inject({ method: 'POST', url: '/api/tournament/start' });
    expect(again.statusCode).toBe(400);
    expect(again.json().code).toBe('tournament_already_active');
  });

  it('GET with no run started at all returns status "nenhuma"', async () => {
    build();
    const got = await app.inject({ method: 'GET', url: '/api/tournament' });
    expect(got.json()).toMatchObject({ status: 'nenhuma' });
  });

  it('GET /api/tournament exposes rounds (opponent per round + endedReason) in the payload', async () => {
    const db = build();
    await app.inject({ method: 'POST', url: '/api/tournament/start' }); // started_at = now (real time)
    // a match AFTER the start (the query filters started_at >= run.startedAt)
    const startedAt = new Date(Date.now() + 60_000).toISOString();
    const endedAt = new Date(Date.now() + 5 * 60_000).toISOString();
    db.prepare("INSERT INTO players (id, primary_id, name, first_seen, last_seen) VALUES (101, 'opp1', 'Adv R1', 't', 't')").run();
    db.prepare(
      `INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score, ended_reason)
       VALUES (1, 'g1', 1, ?, ?, 3, 1, 'ended')`,
    ).run(startedAt, endedAt);
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 1, 0)').run();
    db.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (1, 101, 1)').run();

    const got = await app.inject({ method: 'GET', url: '/api/tournament' });
    expect(got.json().rounds).toEqual([{ round: 'R1', matchId: 1, opponent: ['Adv R1'], endedReason: 'ended' }]);
  });

  it('POST abandon closes the active run; with no active run it returns 400', async () => {
    build();
    await app.inject({ method: 'POST', url: '/api/tournament/start' });
    const ab = await app.inject({ method: 'POST', url: '/api/tournament/abandon' });
    expect(ab.statusCode).toBe(200);
    expect(ab.json()).toMatchObject({ status: 'abandonada' });

    const again = await app.inject({ method: 'POST', url: '/api/tournament/abandon' });
    expect(again.statusCode).toBe(400);
    expect(again.json().code).toBe('tournament_not_active');
  });
});

describe('Recorder — tournament-advance signal on endMatch', () => {
  const PLAYERS = [
    { PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0, Score: 400, Goals: 3, Assists: 0, Saves: 0, Shots: 4 },
    { PrimaryId: 'epic:r3', Name: 'R3tro', TeamNum: 1, Score: 100, Goals: 1, Assists: 0, Saves: 0, Shots: 2 },
  ];

  it('active run + a decided single-game round → emits tournament-advance', () => {
    const db = openDb(':memory:');
    // a 1-round-only ruleset: closes the whole run on game 1, no need to simulate 7
    db.prepare("INSERT INTO tournament_runs (started_at, ruleset, status) VALUES (?, ?, 'em_andamento')")
      .run('2026-07-18T19:00:00.000Z', JSON.stringify([{ round: 'R1', format: 'single' }]));

    let t = Date.parse('2026-07-18T20:00:00.000Z');
    const rec = new Recorder(db, () => new Date(t).toISOString());
    rec.sessionStarted('raw.json');

    const advances: unknown[] = [];
    rec.on('tournament-advance', (m) => advances.push(m));

    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-T1' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-T1', Teams: [{ Score: 3 }, { Score: 1 }], Game: { TimeSeconds: 280 }, Players: PLAYERS } });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    t += 6 * 60_000; // >1min of wall time — becomes a real match
    rec.handle({ event: 'MatchEnded', data: {} });

    expect(advances).toEqual([{ type: 'tournament-advance', round: 'R1', seriesScore: { mine: 1, theirs: 0 }, status: 'campeao', event: 'campeao' }]);
  });

  it('with no active run: endMatch does not emit tournament-advance', () => {
    const db = openDb(':memory:');
    let t = Date.parse('2026-07-18T20:00:00.000Z');
    const rec = new Recorder(db, () => new Date(t).toISOString());
    rec.sessionStarted('raw.json');
    const advances: unknown[] = [];
    rec.on('tournament-advance', (m) => advances.push(m));
    rec.handle({ event: 'MatchCreated', data: { MatchGuid: 'G-T2' } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G-T2', Teams: [{ Score: 3 }, { Score: 1 }], Game: { TimeSeconds: 280 }, Players: PLAYERS } });
    db.prepare("UPDATE players SET is_me = 1 WHERE primary_id = 'steam:me'").run();
    t += 6 * 60_000;
    rec.handle({ event: 'MatchEnded', data: {} });
    expect(advances).toEqual([]);
  });
});
