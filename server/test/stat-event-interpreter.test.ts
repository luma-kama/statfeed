// server/test/stat-event-interpreter.test.ts
// New rules (sfs-invisible-plays): CrossbarHit metadata
// (position/speed/side). Field convention (heatmap.ts): team 0 attacks Y+,
// team 1 attacks Y−.
import { describe, expect, it } from 'vitest';
import { crossbarSide, interpret, newInterpState, resetMatchState, type Vec3 } from '../src/stat-event-interpreter.js';

describe('crossbarSide — pure geometry (4 quadrants)', () => {
  it('team 0 hits the crossbar at Y+ (opponent goal, team 1) = OFFENSIVE', () => {
    expect(crossbarSide(5024, 0)).toBe('offensive');
  });
  it('team 1 hits the crossbar at Y+ (their own goal) = DEFENSIVE', () => {
    expect(crossbarSide(5024, 1)).toBe('defensive');
  });
  it('team 1 hits the crossbar at Y− (opponent goal, team 0) = OFFENSIVE', () => {
    expect(crossbarSide(-5024, 1)).toBe('offensive');
  });
  it('team 0 hits the crossbar at Y− (their own goal) = DEFENSIVE', () => {
    expect(crossbarSide(-5024, 0)).toBe('defensive');
  });
  it('with no team for the last touch, the side is undetermined', () => {
    expect(crossbarSide(5024, undefined)).toBeNull();
  });
});

describe('interpret(CrossbarHit) — metadata', () => {
  const crossbarMsg = {
    MatchGuid: 'G1',
    BallLocation: { X: 907.79, Y: -5024.37, Z: 536.49 },
    BallSpeed: 43.6,
    ImpactForce: 1491.06, // out of scope — doesn't become metadata
    BallLastTouch: { Player: { Name: 'rival', TeamNum: 1 }, Speed: 37.49 },
  };

  it('records position, speed and offensive/defensive side', () => {
    const { commands } = interpret(newInterpState(), 'CrossbarHit', crossbarMsg);
    expect(commands).toHaveLength(1);
    const cmd = commands[0] as { kind: 'record'; type: string; metadata: Record<string, unknown> };
    expect(cmd.kind).toBe('record');
    expect(cmd.type).toBe('CrossbarHit');
    expect(cmd.metadata).toEqual({
      x: 907.79, y: -5024.37, z: 536.49,
      side: 'offensive', // team 1 hit it near team 0's goal (negative Y) = attack
      ballSpeed: 43.6,
    });
    expect(cmd.metadata.ImpactForce).toBeUndefined(); // OUT OF SCOPE
  });

  it('with no BallLocation, does not break — records only what it has', () => {
    const { commands } = interpret(newInterpState(), 'CrossbarHit', { BallSpeed: 20 });
    const cmd = commands[0] as { metadata: Record<string, unknown> };
    expect(cmd.metadata).toEqual({ ballSpeed: 20 });
  });

  it('during the replay, records nothing (same rule as other stat_events)', () => {
    const st = { ...newInterpState(), inReplay: true };
    const { commands } = interpret(st, 'CrossbarHit', crossbarMsg);
    expect(commands).toEqual([]);
  });
});

describe('interpret(CrossbarHit) — debounce edge-trigger (fixes tick-level duplicates)', () => {
  // the game emits 1 CrossbarHit per physical-contact TICK, so one real contact shows up as
  // several messages (about 1.7x inflation on a large set of recorded matches). The two
  // sequences below are realistic message chains for the two cases that calibrated the
  // threshold — the ball sitting still against the post (median displacement 10.3uu) and
  // the ball grazing the crossbar and going in (it becomes a goal on the same play, an
  // AerialGoal from the same player). Coordinates and speeds are as the game reports them;
  // the player names and every id are invented.
  function crossbarPayload(loc: Vec3, ballSpeed: number, player: string, team: number) {
    return {
      BallLocation: { X: loc.x, Y: loc.y, Z: loc.z },
      BallSpeed: ballSpeed,
      BallLastTouch: { Player: { Name: player, TeamNum: team } },
    };
  }

  function runSequence(
    clock: number,
    hits: { loc: Vec3; ballSpeed: number }[],
    player: string,
    team: number,
  ) {
    let st = { ...newInterpState(), clock };
    const records: { type: string; metadata: Record<string, unknown> }[] = [];
    for (const h of hits) {
      const step = interpret(st, 'CrossbarHit', crossbarPayload(h.loc, h.ballSpeed, player, team));
      st = step.state;
      for (const cmd of step.commands) {
        if (cmd.kind === 'record') records.push({ type: cmd.type, metadata: cmd.metadata });
      }
    }
    return records;
  }

  // 13 messages at game clock 102, player "Halcyon", team 0.
  const ballSittingAgainstPost = [
    { loc: { x: 886.3800048828125, y: 5032.81005859375, z: 105.29999542236328 }, ballSpeed: 46.82332992553711 },
    { loc: { x: 885.8699951171875, y: 5033.1201171875, z: 116.0999984741211 }, ballSpeed: 46.618812561035156 },
    { loc: { x: 881.8399658203125, y: 5031.39990234375, z: 116.5999984741211 }, ballSpeed: 13.47594928741455 },
    { loc: { x: 884.1599731445312, y: 5023.60009765625, z: 105.18999481201172 }, ballSpeed: 41.5723876953125 },
    { loc: { x: 887.9599609375, y: 5029.2197265625, z: 104.47999572753906 }, ballSpeed: 27.959218978881836 },
    { loc: { x: 891.239990234375, y: 5033.81982421875, z: 103.65999603271484 }, ballSpeed: 12.576748847961426 },
    { loc: { x: 891.8599853515625, y: 5025.85009765625, z: 97.77999877929688 }, ballSpeed: 19.341524124145508 },
    { loc: { x: 881.5399780273438, y: 5030.1298828125, z: 103.75999450683594 }, ballSpeed: 14.133525848388672 },
    { loc: { x: 882.3099975585938, y: 5029.90966796875, z: 105.5199966430664 }, ballSpeed: 8.460345268249512 },
    { loc: { x: 883.1499633789062, y: 5028.669921875, z: 106.90999603271484 }, ballSpeed: 8.940651893615723 },
    { loc: { x: 855.1199951171875, y: 5039.5498046875, z: 113.88999938964844 }, ballSpeed: 14.184964179992676 },
    { loc: { x: 885.3899536132812, y: 5029.4697265625, z: 108.62999725341797 }, ballSpeed: 10.6444091796875 },
    { loc: { x: 887.1799926757812, y: 5028.06982421875, z: 109.54000091552734 }, ballSpeed: 10.567441940307617 },
  ];

  // 4 messages at game clock 5, player "Ridgeback", team 0.
  const ballGrazingAndGoing = [
    { loc: { x: -82.3699951171875, y: 5035.93994140625, z: 623.25 }, ballSpeed: 67.4878158569336 },
    { loc: { x: -76.7699966430664, y: 5039.40966796875, z: 609.2099609375 }, ballSpeed: 67.63507080078125 },
    { loc: { x: -71.16999816894531, y: 5044.35009765625, z: 595.3200073242188 }, ballSpeed: 67.7824935913086 },
    { loc: { x: -65.56999969482422, y: 5050.60009765625, z: 582.0199584960938 }, ballSpeed: 67.9300765991211 },
  ];

  it('clock 102: 13 messages of the ball sitting still against the post become 1 stat_event (not 13)', () => {
    const records = runSequence(102, ballSittingAgainstPost, 'Halcyon', 0);
    expect(records).toHaveLength(1);
    // what gets recorded is the chain's 1st hit (the real moment of impact, higher speed)
    expect(records[0].metadata).toMatchObject({ x: 886.3800048828125, y: 5032.81005859375, ballSpeed: 46.82332992553711 });
  });

  it('clock 5: 4 messages of the ball grazing and going in become 1 stat_event (not 4)', () => {
    const records = runSequence(5, ballGrazingAndGoing, 'Ridgeback', 0);
    expect(records).toHaveLength(1);
    expect(records[0].metadata).toMatchObject({ x: -82.3699951171875, y: 5035.93994140625 });
  });

  it('a 2nd contact in the same second but at ANOTHER point on the field (large displacement) is NOT debounced', () => {
    let st = { ...newInterpState(), clock: 102 };
    const first = interpret(st, 'CrossbarHit', crossbarPayload(ballSittingAgainstPost[0].loc, ballSittingAgainstPost[0].ballSpeed, 'Halcyon', 0));
    st = first.state;
    const longe: Vec3 = { x: -800, y: 5032.81005859375, z: 105.3 }; // the other side of the field, same clock
    const second = interpret(st, 'CrossbarHit', crossbarPayload(longe, 40, 'Halcyon', 0));
    expect(second.commands).toHaveLength(1);
  });

  it('the same point but more than 1s of game clock later is NOT debounced (a new contact)', () => {
    let st = { ...newInterpState(), clock: 102 };
    const first = interpret(st, 'CrossbarHit', crossbarPayload(ballSittingAgainstPost[0].loc, ballSittingAgainstPost[0].ballSpeed, 'Halcyon', 0));
    st = { ...first.state, clock: 100 }; // clock counts down — 2s later
    const second = interpret(st, 'CrossbarHit', crossbarPayload(ballSittingAgainstPost[0].loc, 40, 'Halcyon', 0));
    expect(second.commands).toHaveLength(1);
  });

  it('the same point/clock but a DIFFERENT player is NOT debounced (two cars can graze the same crossbar)', () => {
    let st = { ...newInterpState(), clock: 102 };
    const first = interpret(st, 'CrossbarHit', crossbarPayload(ballSittingAgainstPost[0].loc, ballSittingAgainstPost[0].ballSpeed, 'Halcyon', 0));
    st = first.state;
    const second = interpret(st, 'CrossbarHit', crossbarPayload(ballSittingAgainstPost[0].loc, 40, 'rival', 1));
    expect(second.commands).toHaveLength(1);
  });

  it('a new match (resetMatchState) forgets the debounce chain', () => {
    let st = { ...newInterpState(), clock: 102 };
    const first = interpret(st, 'CrossbarHit', crossbarPayload(ballSittingAgainstPost[0].loc, ballSittingAgainstPost[0].ballSpeed, 'Halcyon', 0));
    st = resetMatchState({ ...first.state, clock: 102 });
    const second = interpret(st, 'CrossbarHit', crossbarPayload(ballSittingAgainstPost[0].loc, ballSittingAgainstPost[0].ballSpeed, 'Halcyon', 0));
    expect(second.commands).toHaveLength(1); // not suppressed: another match, another contact
  });
});

describe("interpret(GoalScored) — the round's t0/t1, immune to the UpdateState race (SFS-2.1)", () => {
  const goalMsg = (team: number) => ({
    MatchGuid: 'G1',
    GoalSpeed: 90,
    Scorer: { Name: 'autor', TeamNum: team },
    BallLastTouch: { Player: { Name: 'autor', TeamNum: team } },
  });
  const update = (t0: number, t1: number) => ({ Teams: [{ Score: t0 }, { Score: t1 }], Game: { TimeSeconds: 200 } });
  const recordOf = (cmds: ReturnType<typeof interpret>['commands']) =>
    cmds.find((c) => c.kind === 'record' && c.type === 'Goal') as { kind: 'record'; scores?: [number, number] };

  it('a post-goal UpdateState arriving BEFORE GoalScored: the Goal still carries the pre-goal score (169/1771 goals in the corpus)', () => {
    let st = newInterpState();
    st = interpret(st, 'UpdateState', update(2, 2)).state;
    st = interpret(st, 'RoundStarted', {}).state;
    st = interpret(st, 'UpdateState', update(2, 3)).state; // race: the score already includes the goal that's about to come
    const step = interpret(st, 'GoalScored', goalMsg(1));
    expect(recordOf(step.commands).scores).toEqual([2, 2]);
  });

  it('the normal path (post-goal UpdateState only comes later): same result', () => {
    let st = newInterpState();
    st = interpret(st, 'UpdateState', update(2, 2)).state;
    st = interpret(st, 'RoundStarted', {}).state;
    const step = interpret(st, 'GoalScored', goalMsg(1));
    expect(recordOf(step.commands).scores).toEqual([2, 2]);
  });

  it("two goals with no RoundStarted in between (a lost message): the 2nd records the score advanced by the 1st", () => {
    let st = newInterpState();
    st = interpret(st, 'UpdateState', update(0, 0)).state;
    st = interpret(st, 'RoundStarted', {}).state;
    st = interpret(st, 'GoalScored', goalMsg(0)).state;
    st = { ...st, inReplay: false, inPlay: true }; // the ball comes back with no RoundStarted
    const step = interpret(st, 'GoalScored', goalMsg(1));
    expect(recordOf(step.commands).scores).toEqual([1, 0]);
  });

  it("RoundStarted does not regress: a kickoff arriving BEFORE the post-goal UpdateState preserves the goal's advance (golden fixture)", () => {
    let st = newInterpState();
    st = interpret(st, 'UpdateState', update(0, 0)).state;
    st = interpret(st, 'RoundStarted', {}).state;
    st = interpret(st, 'GoalScored', goalMsg(0)).state; // 1-0; UpdateState(1,0) delayed
    st = interpret(st, 'RoundStarted', {}).state; // kickoff before the score consolidates
    const step = interpret(st, 'GoalScored', goalMsg(1));
    expect(recordOf(step.commands).scores).toEqual([1, 0]);
  });

  it("a new match (resetMatchState) zeroes out the round's reference", () => {
    let st = { ...newInterpState(), scores: [4, 5] as [number, number], roundScores: [4, 5] as [number, number] };
    st = resetMatchState(st);
    st = interpret(st, 'UpdateState', update(0, 0)).state;
    st = interpret(st, 'RoundStarted', {}).state;
    const step = interpret(st, 'GoalScored', goalMsg(0));
    expect(recordOf(step.commands).scores).toEqual([0, 0]);
  });
});

describe('interpret — matches spliced together in the same stream (roundScores does not contaminate)', () => {
  const goalMsg = (team: number) => ({
    MatchGuid: 'G2', GoalSpeed: 90,
    Scorer: { Name: 'autor', TeamNum: team },
    BallLastTouch: { Player: { Name: 'autor', TeamNum: team } },
  });
  const update = (t0: number, t1: number) => ({ Teams: [{ Score: t0 }, { Score: t1 }], Game: { TimeSeconds: 200 } });
  const recordOf = (cmds: ReturnType<typeof interpret>['commands']) =>
    cmds.find((c) => c.kind === 'record' && c.type === 'Goal') as { kind: 'record'; scores?: [number, number] };

  it('a score that GOES DOWN in UpdateState (a new match with no reset) resyncs roundScores downward', () => {
    // regression from the 1st SFS-2.1 rebuild: m516 recorded t1=4 (m514's final score, same raw)
    let st = { ...newInterpState(), scores: [0, 4] as [number, number], roundScores: [0, 4] as [number, number] };
    st = interpret(st, 'UpdateState', update(0, 0)).state; // a new match begins
    st = interpret(st, 'RoundStarted', {}).state;
    const step = interpret(st, 'GoalScored', goalMsg(1));
    expect(recordOf(step.commands).scores).toEqual([0, 0]);
  });
});

describe('interpret(GoalScored) — a stale roundScores (raw starts mid-match)', () => {
  const goalMsg = (team: number) => ({
    MatchGuid: 'G3', GoalSpeed: 90,
    Scorer: { Name: 'autor', TeamNum: team },
    BallLastTouch: { Player: { Name: 'autor', TeamNum: team } },
  });
  const update = (t0: number, t1: number) => ({ Teams: [{ Score: t0 }, { Score: t1 }], Game: { TimeSeconds: 200 } });
  const recordOf = (cmds: ReturnType<typeof interpret>['commands']) =>
    cmds.find((c) => c.kind === 'record' && c.type === 'Goal') as { kind: 'record'; scores?: [number, number] };

  it('a mid-match reconnect (no RoundStarted seen): scores ahead becomes the reference', () => {
    // regression from the 2nd SFS-2.1 rebuild: 45 goals recorded [0,0] in reconnect raws
    let st = newInterpState(); // roundScores [0,0]
    st = interpret(st, 'UpdateState', update(2, 1)).state; // the match was already 2-1
    const step = interpret(st, 'GoalScored', goalMsg(0)); // no RoundStarted before
    expect(recordOf(step.commands).scores).toEqual([2, 1]);
  });

  it("a classic race is NOT staleness: scores = roundScores + 1 only on the scorer's team → the round holds", () => {
    let st = newInterpState();
    st = interpret(st, 'UpdateState', update(2, 2)).state;
    st = interpret(st, 'RoundStarted', {}).state;
    st = interpret(st, 'UpdateState', update(2, 3)).state; // advanced by the race
    const step = interpret(st, 'GoalScored', goalMsg(1));
    expect(recordOf(step.commands).scores).toEqual([2, 2]);
  });
});
