// web/src/hud/state.test.ts
import { describe, expect, it } from 'vitest';
import { initialHudState, reduce, type HudPlayer, type HudState, type LastGoal, type SessionSummary, type SfsLedgerPlayer } from './state';
import { ratingAtTick } from './goalChip';

const player = (over: Partial<HudPlayer> = {}): HudPlayer => ({
  primaryId: 'steam:me',
  name: 'Zeca',
  team: 0,
  rating: null,
  score: 100,
  goals: 1,
  assists: 0,
  saves: 0,
  shots: 1,
  demos: 0,
  touches: 5,
  carTouches: 1,
  boost: 55,
  bBoosting: false,
  bDemolished: false,
  attacker: null,
  boostSpent: 0,
  eventCounts: {},
  ...over,
});

const session = (over: Partial<SessionSummary> = {}): SessionSummary => ({
  wins: 0,
  losses: 0,
  streak: 0,
  avgRating: 0,
  goalDiff: 0,
  mvps: 0,
  form: [],
  since: null,
  ...over,
});

describe('HUD reducer', () => {
  it('live uses the server\'s authoritative phase and mirrors score/possession/session/players', () => {
    const s = reduce(initialHudState, {
      type: 'live',
      phase: 'live',
      score: [1, 2],
      clock: 145,
      overtime: false,
      possession: [0.6, 0.4],
      session: session({ wins: 2 }),
      players: [player()],
    });
    expect(s.phase).toBe('live');
    expect(s.score).toEqual([1, 2]);
    expect(s.clock).toBe(145);
    expect(s.possession).toEqual([0.6, 0.4]);
    expect(s.session.wins).toBe(2);
    expect(s.players).toHaveLength(1);
  });

  it('clockMax holds the largest clock value seen (the timeline ruler\'s max)', () => {
    let s = reduce(initialHudState, { type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false, players: [] });
    s = reduce(s, { type: 'live', phase: 'live', score: [0, 0], clock: 240, overtime: false, players: [] });
    expect(s.clockMax).toBe(300);
  });

  it('live carries rating, ball speed, colors and arena', () => {
    const s = reduce(initialHudState, {
      type: 'live',
      phase: 'live',
      score: [0, 0],
      clock: 300,
      overtime: false,
      myRating: 7.8,
      ballSpeed: 88,
      arena: 'EuroStadium_Night_P',
      teams: [{ num: 0, name: 'Blue', colorPrimary: '1873FF' }],
      players: [],
    });
    expect(s.myRating).toBe(7.8);
    expect(s.ballSpeed).toBe(88);
    expect(s.arena).toBe('EuroStadium_Night_P');
    expect(s.teams[0].colorPrimary).toBe('1873FF');
  });

  it('feed accumulates at most 12 items, newest first', () => {
    let s = initialHudState;
    for (let i = 0; i < 15; i++) {
      s = reduce(s, { type: 'feed', eventType: 'Shot', playerName: `P${i}`, team: 0, gameTime: i, wallClock: i });
    }
    expect(s.feed).toHaveLength(12);
    expect(s.feed[0].playerName).toBe('P14');
  });

  it('feed feeds the timeline in chronological order; match-ended clears it', () => {
    let s = initialHudState;
    s = reduce(s, { type: 'feed', eventType: 'Shot', playerName: 'Zeca', team: 0, gameTime: 280, wallClock: 1 });
    s = reduce(s, { type: 'feed', eventType: 'Goal', playerName: 'R3tro', team: 1, gameTime: 251, wallClock: 2 });
    expect(s.timeline).toHaveLength(2);
    expect(s.timeline[0].eventType).toBe('Shot');
    s = reduce(s, { type: 'match-ended', result: 'win', team0: 1, team1: 0 });
    expect(s.timeline).toHaveLength(0);
  });

  it('feed carries ballSpeed/side from CrossbarHit (the ON THE CROSSBAR card)', () => {
    const s = reduce(initialHudState, {
      type: 'feed', eventType: 'CrossbarHit', playerName: 'Zeca', team: 0, gameTime: 200, wallClock: 1,
      ballSpeed: 91.4, side: 'offensive',
    });
    expect(s.feed[0].ballSpeed).toBe(91.4);
    expect(s.feed[0].side).toBe('offensive');
  });

  // ── sfs-ledger (?view=score) ────────
  const ledgerPlayer = (over: Partial<SfsLedgerPlayer> = {}): SfsLedgerPlayer => ({
    primaryId: 'steam:a', name: 'A', team: 0, nota: 6.5, linhas: [], ...over,
  });

  it('sfs-ledger: the message REPLACES the previous one entirely (never accumulates)', () => {
    let s = reduce(initialHudState, { type: 'sfs-ledger', matchId: 1, players: [ledgerPlayer()] });
    expect(s.sfsLedger).toHaveLength(1);
    s = reduce(s, { type: 'sfs-ledger', matchId: 1, players: [ledgerPlayer({ name: 'A' }), ledgerPlayer({ primaryId: 'steam:b', name: 'B', team: 1 })] });
    expect(s.sfsLedger).toHaveLength(2); // not [...previous, ...new] — it replaced
  });

  // The ledger's `matchId` is what tells the screen "different match, forget the
  // frozen column order". Dies together with the ledger on every match exit.
  it('sfs-ledger carries the matchId, and it dies together with the ledger (a phase outside the match, match-ended)', () => {
    let s = reduce(initialHudState, { type: 'sfs-ledger', matchId: 42, players: [ledgerPlayer()] });
    expect(s.sfsMatchId).toBe(42);
    s = reduce(s, { type: 'sfs-ledger', matchId: 43, players: [ledgerPlayer()] });
    expect(s.sfsMatchId).toBe(43);

    expect(reduce(s, { type: 'phase', phase: 'postgame' }).sfsMatchId).toBeNull();
    expect(reduce(s, { type: 'phase', phase: 'intro' }).sfsMatchId).toBeNull(); // CLEARED
    expect(reduce(s, { type: 'match-ended', result: 'win', team0: 3, team1: 1 }).sfsMatchId).toBeNull();
    expect(reduce(s, { type: 'phase', phase: 'live' }).sfsMatchId).toBe(43); // mid-match, it stays
  });

  it('phase intro/stinger resets sfsLedger together with the rest of the ephemeral state (CLEARED)', () => {
    let s = reduce(initialHudState, { type: 'sfs-ledger', matchId: 1, players: [ledgerPlayer()] });
    expect(s.sfsLedger).toHaveLength(1);
    s = reduce(s, { type: 'phase', phase: 'intro' });
    expect(s.sfsLedger).toEqual([]);
  });

  // The ledger belongs to the CURRENT match. Every phase that leaves the
  // match has to discard it — otherwise `?view=score`, which branches before the phase
  // switch, shows the past match's ledger under the "current match" label.
  it.each([
    ['idle', 0],
    ['postgame', 0],
    ['freeplay', 0],
    ['live', 1],
    ['goal_replay', 1],
    ['paused', 1],
  ] as const)('phase %s → sfsLedger with %i player(s)', (phase, restam) => {
    let s = reduce(initialHudState, { type: 'sfs-ledger', matchId: 1, players: [ledgerPlayer()] });
    s = reduce(s, { type: 'phase', phase });
    expect(s.sfsLedger).toHaveLength(restam);
  });

  it('phase postgame drops the ledger WITHOUT taking along what the podium reads (players/score)', () => {
    let s: HudState = { ...initialHudState, players: [player({ rating: 7.1 })], score: [3, 1] };
    s = reduce(s, { type: 'sfs-ledger', matchId: 1, players: [ledgerPlayer()] });
    s = reduce(s, { type: 'phase', phase: 'postgame' });
    expect(s.sfsLedger).toEqual([]);
    expect(s.players).toHaveLength(1); // the full CLEARED would wipe out the podium too
    expect(s.score).toEqual([3, 1]);
  });

  it('match-ended resets sfsLedger (the ledger dies with the match, like feed and timeline)', () => {
    let s = reduce(initialHudState, { type: 'sfs-ledger', matchId: 1, players: [ledgerPlayer()] });
    s = reduce(s, { type: 'match-ended', result: 'win', team0: 3, team1: 1 });
    expect(s.sfsLedger).toEqual([]);
  });

  it('reencontro accumulates cards', () => {
    const s = reduce(initialHudState, { type: 'reencontro', primaryId: 'epic:r3', name: 'R3tro', encounters: 2, history: [] });
    expect(s.reencontros).toHaveLength(1);
  });

  it('phase intro/stinger clears the previous match\'s ephemeral state', () => {
    let s = initialHudState;
    s = reduce(s, { type: 'feed', eventType: 'Shot', playerName: 'Zeca', team: 0, gameTime: 100, wallClock: 1 });
    s = reduce(s, { type: 'reencontro', primaryId: 'x', name: 'X', encounters: 1, history: [] });
    s = reduce(s, { type: 'phase', phase: 'intro', session: session({ wins: 3 }) });
    expect(s.phase).toBe('intro');
    expect(s.feed).toHaveLength(0);
    expect(s.reencontros).toHaveLength(0);
    expect(s.session.wins).toBe(3); // the server's session survives
  });

  it('a non-entry phase (paused) only switches the phase, without clearing', () => {
    let s: HudState = { ...initialHudState, feed: [{ eventType: 'Save', playerName: 'Me', team: 0, gameTime: 1, wallClock: 1 }] };
    s = reduce(s, { type: 'phase', phase: 'paused' });
    expect(s.phase).toBe('paused');
    expect(s.feed).toHaveLength(1);
  });

  it('phase freeplay doesn\'t clear the ephemeral state (training goals accumulate; only intro/stinger clear)', () => {
    const g = { playerName: 'Zeca', team: 0, speedKmh: 95, shotFrom: null, impact: null, wallClock: 1 };
    let s = reduce(initialHudState, { type: 'goal', goal: g, history: [g] });
    s = reduce(s, { type: 'phase', phase: 'freeplay' });
    expect(s.phase).toBe('freeplay');
    expect(s.matchGoals).toEqual([g]);
  });

  it('match-ended moves to postgame with the server\'s session and the final score', () => {
    const s = reduce(
      { ...initialHudState, phase: 'live' },
      { type: 'match-ended', result: 'win', team0: 3, team1: 1, session: session({ wins: 1, streak: 1 }) },
    );
    expect(s.phase).toBe('postgame');
    expect(s.lastResult).toEqual({ result: 'win', team0: 3, team1: 1 });
    expect(s.session).toMatchObject({ wins: 1, streak: 1 });
  });

  // The session strip counts from "before" (the
  // LIVE value the HUD already held) to "after" (msg.session) — sessionBefore
  // captures the OLD `s.session`, taken before this same case overwrites it.
  it('match-ended captures sessionBefore = the LIVE session (does not yet count this match)', () => {
    const antes = session({ wins: 4, losses: 2, streak: 2 });
    const s = reduce(
      { ...initialHudState, phase: 'live', session: antes },
      { type: 'match-ended', result: 'win', team0: 4, team1: 2, session: session({ wins: 5, losses: 2, streak: 3 }) },
    );
    expect(s.sessionBefore).toEqual(antes);
    expect(s.session).toMatchObject({ wins: 5, losses: 2, streak: 3 });
  });

  it('match-ended with no session in the payload: sessionBefore mirrors the unchanged session (no invented "before")', () => {
    const atual = session({ wins: 2, losses: 0, streak: 2 });
    const s = reduce({ ...initialHudState, phase: 'live', session: atual }, { type: 'match-ended', result: 'win', team0: 1, team1: 0 });
    expect(s.sessionBefore).toEqual(atual);
    expect(s.session).toEqual(atual);
  });

  it("match-ended carries the server's brokenRecords/careerMvps through into lastResult, untouched", () => {
    const s = reduce(
      { ...initialHudState, phase: 'live' },
      {
        type: 'match-ended',
        result: 'win',
        team0: 4,
        team1: 2,
        brokenRecords: [{ id: 'saves', label: 'Mais defesas numa partida', previous: 3, value: 4, tied: false }],
        careerMvps: 42,
      },
    );
    expect(s.lastResult?.brokenRecords).toEqual([{ id: 'saves', label: 'Mais defesas numa partida', previous: 3, value: 4, tied: false }]);
    expect(s.lastResult?.careerMvps).toBe(42);
  });

  it('match-ended with an old server payload (no brokenRecords/careerMvps): both stay undefined, never invented', () => {
    const s = reduce({ ...initialHudState, phase: 'live' }, { type: 'match-ended', result: 'loss', team0: 1, team1: 2 });
    expect(s.lastResult?.brokenRecords).toBeUndefined();
    expect(s.lastResult?.careerMvps).toBeUndefined();
  });

  it('session-ended resets the HUD but preserves the session', () => {
    let s: HudState = { ...initialHudState, phase: 'live', session: session({ wins: 4 }), score: [2, 1] };
    s = reduce(s, { type: 'session-ended' });
    expect(s.phase).toBe('idle');
    expect(s.score).toEqual([0, 0]);
    expect(s.session.wins).toBe(4);
  });

  it('legacy status is ignored (the phase comes from phase/live)', () => {
    const s = reduce({ ...initialHudState, phase: 'live' }, { type: 'status', phase: 'menu' });
    expect(s.phase).toBe('live');
  });

  it('tournament-advance carries the one-off signal (Simulated Tournament) without touching the rest of the state', () => {
    const base = { ...initialHudState, phase: 'postgame' as const };
    const s = reduce(base, {
      type: 'tournament-advance', round: 'QF', seriesScore: { mine: 0, theirs: 0 }, status: 'em_andamento', event: 'advance',
    });
    expect(s.tournamentAdvance).toEqual({ round: 'QF', seriesScore: { mine: 0, theirs: 0 }, status: 'em_andamento', event: 'advance' });
    expect(s.phase).toBe('postgame'); // not a phase transition, just a separate signal
  });

  // ── Goal chip: frozen before/after maps (goal-chip-fix-and-overlay-presence) ──────────────
  // The real bug lived here: no old test exercised the CAPTURE of "before" against
  // the phase machine (only goalMoment.ts's pure logic, with "before" handed over
  // pre-baked). These tests feed the reducer with the real message sequence.

  const g = (over: Partial<LastGoal> = {}): LastGoal => ({
    playerName: 'Zeca', team: 0, speedKmh: 80, shotFrom: null, impact: null, wallClock: 1, ...over,
  });

  it('goalRatingsBefore freezes at the INSTANT of the goal event, with the PRE-impact rating (not the tick that already includes the goal)', () => {
    let s = reduce(initialHudState, {
      type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false,
      players: [player({ name: 'Zeca', rating: 6.5 }), player({ name: 'R3tro', rating: 5.2 })],
    });
    s = reduce(s, { type: 'goal', goal: g() });
    // captured from s.players AT THE INSTANT of the event — still the pre-impact rating
    expect(s.goalRatingsBefore).toEqual({ Zeca: 6.5, R3tro: 5.2 });
    expect(s.goalRatingsAfter).toEqual({}); // new window, no "after" yet
  });

  it('regression of the real bug: goal and the tick that credits the impact arrive SEPARATELY (Goal/GoalReplayStart are distinct Stats API events) — "before" must never include the goal', () => {
    let s = reduce(initialHudState, {
      type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false,
      players: [player({ name: 'Zeca', rating: 6.5 })],
    });
    s = reduce(s, { type: 'goal', goal: g() });
    // dozens of 'live' ticks pass BEFORE the goal's stat_event impacts the rating
    // (real measurement: ~22 msg/s, 1-3s until GoalReplayStart) — "before" must not move
    for (let i = 0; i < 5; i++) {
      s = reduce(s, { type: 'live', phase: 'live', score: [1, 0], clock: 299 - i, overtime: false, players: [player({ name: 'Zeca', rating: 6.5 })] });
    }
    expect(s.goalRatingsBefore).toEqual({ Zeca: 6.5 }); // still the pre-impact value
    expect(s.goalRatingsAfter).toEqual({}); // no tick has produced a difference yet
  });

  it('LITERAL dispatch regression: live(6.5) → goal → live(6.5) → live(6.9) → live(6.8) (the drop) — the chip ends at 6.9, not 6.8', () => {
    let s = reduce(initialHudState, {
      type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false,
      players: [player({ name: 'Zeca', rating: 6.5 })],
    });
    s = reduce(s, { type: 'goal', goal: g() });
    s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 299, overtime: false, players: [player({ name: 'Zeca', rating: 6.5 })] });
    expect(s.goalRatingsAfter).toEqual({}); // still equal to "before": hasn't frozen
    s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 298, overtime: false, players: [player({ name: 'Zeca', rating: 6.9 })] });
    // 1st difference: freezes HERE, at 6.9 — stops tracking the current rating
    expect(s.goalRatingsAfter).toEqual({ Zeca: 6.9 });
    // "the rating drops on its own" (liveNota/wall-clock time) — must no longer touch the chip
    s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 297, overtime: false, players: [player({ name: 'Zeca', rating: 6.8 })] });
    expect(s.goalRatingsAfter).toEqual({ Zeca: 6.9 }); // still 6.9, not 6.8
    // the chip (goalChip.ts, already-tested pure logic) confirms the final target: 6.9
    expect(ratingAtTick(s.goalRatingsBefore.Zeca, s.goalRatingsAfter.Zeca, 99)).toBe(6.9);
  });

  it('no "before" for the name (a player with no rating at the instant of the goal): freezes on the 1st tick that brings ANY rating', () => {
    let s = reduce(initialHudState, { type: 'goal', goal: g({ playerName: 'Novato' }) });
    expect(s.goalRatingsBefore).toEqual({});
    s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 299, overtime: false, players: [player({ name: 'Novato', rating: 6.0 })] });
    expect(s.goalRatingsAfter).toEqual({ Novato: 6.0 });
  });

  it('a goal that doesn\'t move the rating: no tick differs → goalRatingsAfter never freezes for that name', () => {
    let s = reduce(initialHudState, {
      type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false,
      players: [player({ name: 'Zeca', rating: 6.5 })],
    });
    s = reduce(s, { type: 'goal', goal: g() });
    for (let i = 0; i < 3; i++) {
      s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 299 - i, overtime: false, players: [player({ name: 'Zeca', rating: 6.5 })] });
    }
    expect(s.goalRatingsAfter).toEqual({});
  });

  it('a new goal resets the window (before re-freezes, after goes back to {})', () => {
    let s = reduce(initialHudState, {
      type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false,
      players: [player({ name: 'Zeca', rating: 6.5 })],
    });
    s = reduce(s, { type: 'goal', goal: g({ wallClock: 1 }) });
    s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 299, overtime: false, players: [player({ name: 'Zeca', rating: 6.9 })] });
    expect(s.goalRatingsAfter).toEqual({ Zeca: 6.9 });
    s = reduce(s, { type: 'live', phase: 'live', score: [1, 0], clock: 200, overtime: false, players: [player({ name: 'Zeca', rating: 7.1 })] });
    s = reduce(s, { type: 'goal', goal: g({ wallClock: 2 }) });
    expect(s.goalRatingsBefore).toEqual({ Zeca: 7.1 });
    expect(s.goalRatingsAfter).toEqual({}); // doesn't inherit the previous goal's freeze
  });

  // The Carta do lance's delta pill
  // ("+0.5") disappeared the instant act 2 arrived — the replay ECHO
  // (recorder.ts#stampGoalEcho) re-sends the SAME goal (same wallClock, only
  // `impact` filled in), and the reducer was treating it as a brand new goal,
  // re-freezing "before" from `s.players` — which by then already reflects
  // the POST-goal rating, so before caught up to after and the delta vanished.
  it('the replay echo (SAME wallClock, impact filled in) does NOT reset the before/after window — the delta survives into act 2', () => {
    let s = reduce(initialHudState, {
      type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false,
      players: [player({ name: 'Zeca', rating: 6.5 })],
    });
    s = reduce(s, { type: 'goal', goal: g({ wallClock: 1 }) }); // act 1: impact null
    s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 299, overtime: false, players: [player({ name: 'Zeca', rating: 6.9 })] });
    expect(s.goalRatingsBefore).toEqual({ Zeca: 6.5 });
    expect(s.goalRatingsAfter).toEqual({ Zeca: 6.9 });
    // a further 'live' tick already reflects the post-goal rating (production
    // timing: the rating-crediting tick lands ~800ms after the goal, well
    // before the multi-second replay echo) — s.players is now 6.9 too.
    s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 298, overtime: false, players: [player({ name: 'Zeca', rating: 6.9 })] });
    // the ECHO: SAME wallClock (1), impact now filled in — act 2.
    s = reduce(s, { type: 'goal', goal: g({ wallClock: 1, impact: { x: 0, y: 5120, z: 200 } }) });
    expect(s.lastGoal?.impact).not.toBeNull(); // act 2 (lastGoal DOES update)
    expect(s.goalRatingsBefore).toEqual({ Zeca: 6.5 }); // window PRESERVED
    expect(s.goalRatingsAfter).toEqual({ Zeca: 6.9 }); // delta still 6.5 -> 6.9
  });

  // `isEcho` compared against `s.lastGoal.wallClock`,
  // but `s.lastGoal` is ALSO overwritten by every 'live' tick (`lastGoal: msg.lastGoal
  // ?? s.lastGoal` — the server resends `lastLive` on every tick, recorder.ts:1137,
  // and replays it on WS reconnect, server.ts:186). If the WS drops mid-match
  // (useHudSocket's 2s retry) and loses goal W2's `'goal'` dispatch, the next
  // `live` tick still carries `lastGoal: W2` — with NO window ever opened for it.
  // When W2's echo (impact filled in) finally lands, the OLD `isEcho` logic saw
  // `s.lastGoal.wallClock === W2.wallClock` (true, since the stray live tick
  // already put W2 there) and kept W1's before/after frozen — W1's rating/delta
  // leaking onto W2's card. Fixed by keying the echo check off
  // `goalRatingsWallClock` (only ever set on the branch that actually OPENS a
  // window), not off `lastGoal` (which anyone can overwrite).
  it('goal message lost across a WS reconnect (a stray "live" tick resends a NEW lastGoal with no "goal" event) — that goal\'s echo must NOT inherit the previous window', () => {
    let s = reduce(initialHudState, {
      type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false,
      players: [player({ name: 'Zeca', rating: 6.5 })],
    });
    s = reduce(s, { type: 'goal', goal: g({ wallClock: 1 }) }); // W1: real goal event
    s = reduce(s, { type: 'live', phase: 'goal_replay', score: [1, 0], clock: 299, overtime: false, players: [player({ name: 'Zeca', rating: 6.9 })] });
    expect(s.goalRatingsBefore).toEqual({ Zeca: 6.5 });
    expect(s.goalRatingsAfter).toEqual({ Zeca: 6.9 }); // W1's window, frozen normally

    // reconnect: W2's 'goal' dispatch is lost, but the next 'live' tick already
    // resends `lastGoal` pointing at W2 (server's lastLive) — no window opened.
    const w2 = g({ wallClock: 2 });
    s = reduce(s, { type: 'live', phase: 'live', score: [1, 1], clock: 250, overtime: false, players: [player({ name: 'Zeca', rating: 6.9 })], lastGoal: w2 });
    expect(s.lastGoal).toEqual(w2);

    // W2's echo (impact filled in) finally arrives — must NOT be read as an
    // echo of a window it never opened.
    s = reduce(s, { type: 'goal', goal: { ...w2, impact: { x: 0, y: 5120, z: 200 } } });
    expect(s.lastGoal?.impact).not.toBeNull();
    // the card must show an EMPTY window (before === after → the chip's
    // fallback reads the live rating) — never W1's 6.5/6.9 leaking onto W2.
    expect(s.goalRatingsBefore).toEqual({ Zeca: 6.9 });
    expect(s.goalRatingsAfter).toEqual({});
  });

  it('phase intro/stinger resets goalRatingsBefore/After together with the rest of the ephemeral state (new match, no inheritance)', () => {
    let s = reduce(initialHudState, {
      type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false,
      players: [player({ name: 'Zeca', rating: 6.5 })],
    });
    s = reduce(s, { type: 'goal', goal: g() });
    expect(s.goalRatingsBefore).toEqual({ Zeca: 6.5 });
    s = reduce(s, { type: 'phase', phase: 'intro' });
    expect(s.goalRatingsBefore).toEqual({});
    expect(s.goalRatingsAfter).toEqual({});
  });

  it('goal carries lastGoal + the match\'s history; the following intro clears it', () => {
    const g1 = { playerName: 'Zeca', team: 0, speedKmh: 80, shotFrom: null, impact: null, wallClock: 1 };
    const g2 = { playerName: 'Zeca', team: 0, speedKmh: 60, shotFrom: null, impact: null, wallClock: 2 };
    let s = reduce(initialHudState, { type: 'goal', goal: g1, history: [g1] });
    s = reduce(s, { type: 'goal', goal: g2, history: [g1, g2] });
    expect(s.lastGoal).toEqual(g2);
    expect(s.matchGoals).toEqual([g1, g2]);
    // a goal with no history (old server) preserves the accumulated list
    s = reduce(s, { type: 'goal', goal: g2 });
    expect(s.matchGoals).toEqual([g1, g2]);
    s = reduce(s, { type: 'phase', phase: 'intro' });
    expect(s.matchGoals).toEqual([]);
  });
});
