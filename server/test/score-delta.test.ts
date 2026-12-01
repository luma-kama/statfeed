// server/test/score-delta.test.ts
// Pure engine for the CLEAR/CENTER detector. Cases straight from the internal spec
// from 08/03 on the CLEAR/CENTER derivatives (§1-§4) —
// the last two in the 1st describe reproduce the real anchors from the maintainer's
// screenshots (§4.1), with the numbers (tick, delta, Yo) extracted from a real
// production raw (read-only copy, never written; the filename and guids
// replaced with synthetic ones) — derived from a real match, anonymized
// (fictional nickname, synthetic guid).
//
// Re-QA: a credit NEVER decomposes on its own tick — it stays pending until the
// 1-lag window closes on BOTH sides of the observed tick (an award can arrive
// after the UpdateState that already reflects the Score jump). That's why the
// tests below use `settle()`: they advance `lag` more ticks (with no new delta)
// after the credit before looking at `commands`.
import { describe, expect, it } from 'vitest';
import { advance, flush, newScoreDeltaState, noteAward, noteTouch, type ScoreDeltaAward, type ScoreDeltaResidue, type ScoreDeltaState } from '../src/score-delta.js';

const ctx = (clock: number, t0 = 0, t1 = 0, ot = false) => ({ clock, t0, t1, ot });
const p = (name: string, score: number, team: 0 | 1 = 0) => [{ name, team, score }];

/** Advances `n` neutral ticks (same players, no new delta) and accumulates everything that comes out. */
function settle(
  state: ScoreDeltaState,
  clock: number,
  players: { name: string; team: 0 | 1; score: number }[],
  n: number,
): { state: ScoreDeltaState; commands: ScoreDeltaAward[]; residues: ScoreDeltaResidue[] } {
  let s = state;
  const commands: ScoreDeltaAward[] = [];
  const residues: ScoreDeltaResidue[] = [];
  for (let i = 0; i < n; i++) {
    const r = advance(s, ctx(clock), players);
    s = r.state;
    commands.push(...r.commands);
    residues.push(...r.residues);
  }
  return { state: s, commands, residues };
}

describe('score-delta: core (§3.1)', () => {
  it('the 1st Score reading is the baseline — never produces a delta or an event', () => {
    const s0 = newScoreDeltaState();
    const { commands, residues } = advance(s0, ctx(300), p('A', 240));
    expect(commands).toEqual([]);
    expect(residues).toEqual([]);
  });

  it('a negative delta: silent rebaseline, never "corrects" backward or becomes an event', () => {
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 240)).state; // baseline
    const r = advance(s, ctx(300), p('A', 100)); // score dropped (game bug / reconnect)
    expect(r.commands).toEqual([]);
    expect(r.residues).toEqual([]);
    // the next reading uses 100 as the new floor — not a giant 240→100→X delta
    // (110-100=+10 silent: decomposes normally into CENTER, exactly like any other)
    const next = settle(r.state, 300, p('A', 110), 12); // lag=11 (10Hz, LAG_SECONDS=1.1) + 1
    expect(next.commands.map((c) => c.type)).toEqual(['CenterBall']);
    expect(next.residues).toEqual([]);
  });

  it('a Goal credited by the API closes exactly — no CLEAR/CENTER left over from the goal itself', () => {
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 0)).state; // baseline
    s = noteAward(s, 'A', 'Goal'); // 100
    const r = settle(s, 300, p('A', 102), 12); // +2 from the touch embedded in the play — lag=11 + 1 (an exact settle finalizes with less and comes back empty)
    expect(r.commands).toEqual([]);
    expect(r.residues).toEqual([]);
  });

  it('a Goal credited AFTER the Score credit (a re-QA finding) still deducts correctly', () => {
    // the StatfeedEvent 'Goal' only arrives AFTER the UpdateState that already shows the
    // jump — exactly the pattern measured in the real corpus (match_id=40, with no
    // reconnect at all). The credit can't decompose into CLEAR/CENTER before the
    // "delayed" award arrives.
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 0)).state; // baseline
    let r = advance(s, ctx(300), p('A', 102)); // Score already jumped +102 — no award in the window yet
    expect(r.commands).toEqual([]); // doesn't decompose on its own tick
    s = noteAward(r.state, 'A', 'Goal'); // the Goal only arrives NOW, 1 tick after the credit
    const final = settle(s, 300, p('A', 102), 11);
    expect(final.commands).toEqual([]); // 100 (Goal) + 2 (touch) = 102 — closes exactly, never became a ClearBall
    expect(final.residues).toEqual([]);
  });

  it('2 credits from the SAME player close together in time: the award goes to the closest one, not the oldest', () => {
    // found while fixing the re-QA: with a symmetric ±lag window, a delayed award for
    // the 2nd credit also falls within reach of the 1st (still pending) — without a
    // proximity tiebreak, the 1st credit steals the 2nd's award and both come out
    // wrong (1 extra ClearBall, the explained credit turns into CenterBall).
    let s = newScoreDeltaState(10); // lag = round(1.1×10) = 11 ticks
    s = advance(s, ctx(300), p('A', 0)).state; // tick 0, baseline
    s = advance(s, ctx(300), p('A', 20)).state; // tick 1: credit A, +20 with NO award (a real CLEAR)
    s = advance(s, ctx(300), p('A', 32)).state; // tick 2: credit B, +12 (Shot=10 + touch=2)
    s = noteAward(s, 'A', 'Shot'); // arrives at tick 3 — closer to credit B (dist 1) than A (dist 2)
    const final = settle(s, 300, p('A', 32), 11); // lag=11: credit B (tick 2) only closes at tick 13, the 11th call
    expect(final.commands).toEqual([
      expect.objectContaining({ type: 'ClearBall', tick: 1 }), // credit A: no award, pure +20
    ]); // credit B closed exactly (Shot+touch=12) — never became a CenterBall
    expect(final.residues).toEqual([]);
  });

  it("a touch (+2) tick-adjacent to the goal itself does not steal the Goal's award (found in the real corpus, match_id=19)", () => {
    // real sequence: Score rises +2 (touch) on one tick, +100 (the goal) on the NEXT
    // tick — the Goal arrived BEFORE both (no arrival race here), but "closest in tick"
    // alone picked the +2 credit (distance 0) over the +100 credit (distance 1) that
    // actually needed the award — the touch was left with nothing, the goal turned into 5×ClearBall.
    let s = newScoreDeltaState(10);
    s = advance(s, ctx(300), p('A', 244)).state; // tick 0, baseline
    s = noteAward(s, 'A', 'Goal'); // arrives BEFORE both credits, tick 1
    s = advance(s, ctx(300), p('A', 246)).state; // tick 1: +2 (touch) — SAME tick as the Goal
    s = advance(s, ctx(300), p('A', 346)).state; // tick 2: +100 (the goal itself) — 1 tick from the Goal
    const final = settle(s, 300, p('A', 346), 11);
    expect(final.commands).toEqual([]); // neither the touch (vanishes on its own) nor the goal (100=100) is left over
    expect(final.residues).toEqual([]);
  });

  it('a player drops out of Players[] for a blip and comes back with Score reset: rebases, does not become dozens of CLEAR (found in the real corpus, match 00000000000000000000000000000003 — id replaced)', () => {
    // real sequence: A had 64, drops out of Players[] for 2 ticks (network blip), comes
    // back with Score=0 (the game resets on reconnect) and then jumps to 200 in one
    // shot. Without a rebaseline on the comeback, this +200 with no award decomposed
    // into 10×ClearBall.
    let s = newScoreDeltaState(10);
    s = advance(s, ctx(300), p('A', 64)).state; // tick 0, baseline
    s = advance(s, ctx(300), p('A', 64)).state; // tick 1: no change (delta 0)
    s = advance(s, ctx(300), []).state; // tick 2: A dropped out of Players[] (blip)
    s = advance(s, ctx(300), []).state; // tick 3: still gone
    s = advance(s, ctx(300), p('A', 0)).state; // tick 4: came back with Score RESET — never a delta
    const final = settle(s, 300, p('A', 200), 12); // tick 5: +200 all at once — no award at all; lag=11 + 1
    expect(final.commands).toEqual([]); // rebased on the comeback: not a +200 credit, it's the new floor
    expect(final.residues).toEqual([]);
  });

  it('a pure touch (+2) is not a play at all — deducts and closes at 0', () => {
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 0)).state;
    const r = settle(s, 300, p('A', 2), 12); // lag=11 + 1
    expect(r.commands).toEqual([]);
    expect(r.residues).toEqual([]);
  });

  it('silent CLEAR (+20, no EventName): 1 ClearBall credit', () => {
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 0)).state;
    const r = settle(s, 300, p('A', 20), 12); // lag=11 (10Hz, LAG_SECONDS=1.1) + 1
    expect(r.commands).toEqual([
      { type: 'ClearBall', playerKey: 'A', team: 0, tick: 1, clock: 300, t0: 0, t1: 0, ot: false, confidence: 'baixa', side: null, rate: 10 },
    ]);
    expect(r.residues).toEqual([]);
  });

  it('silent CENTER (+10, no EventName): 1 CenterBall credit', () => {
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 0)).state;
    const r = settle(s, 300, p('A', 10), 12); // lag=11 (10Hz, LAG_SECONDS=1.1) + 1
    expect(r.commands).toEqual([
      { type: 'CenterBall', playerKey: 'A', team: 0, tick: 1, clock: 300, t0: 0, t1: 0, ot: false, confidence: 'baixa', side: null, rate: 10 },
    ]);
  });

  it('+22 (clear + embedded touch): deducts the 2 and closes in just 1 CLEAR', () => {
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 0)).state;
    const r = settle(s, 300, p('A', 22), 12); // lag=11 (10Hz, LAG_SECONDS=1.1) + 1
    expect(r.commands.map((c) => c.type)).toEqual(['ClearBall']);
    expect(r.residues).toEqual([]);
  });

  it('+30 in the same credit: 1 CLEAR + 1 CENTER (clear decomposes first)', () => {
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 0)).state;
    const r = settle(s, 300, p('A', 30), 12); // lag=11 (10Hz, LAG_SECONDS=1.1) + 1
    expect(r.commands.map((c) => c.type)).toEqual(['ClearBall', 'CenterBall']);
  });

  it('a residue that does not close into 20/10 (two touches, +4) becomes a health metric, NEVER an event', () => {
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 0)).state;
    const r = settle(s, 300, p('A', 4), 12); // lag=11 (10Hz, LAG_SECONDS=1.1) + 1
    expect(r.commands).toEqual([]);
    expect(r.residues).toEqual([{ playerKey: 'A', tick: 1, amount: 4 }]);
  });

  it('an API event well before the window (more than 1 lag) is not consumed: everything is left over as CLEAR', () => {
    let s = newScoreDeltaState(10); // 10Hz → lag = round(1.1×10) = 11 ticks
    s = advance(s, ctx(300), p('A', 0)).state; // tick 0, baseline
    s = noteAward(s, 'A', 'Shot'); // worth 10, arrives at tick 1
    for (let i = 0; i < 12; i++) s = advance(s, ctx(300), p('A', 0)).state; // 12 neutral ticks — the Shot ends up > 1 lag from the next credit
    const r = settle(s, 300, p('A', 20), 12); // +20 at tick 13: 13-1=12 > lag(11)
    expect(r.commands.map((c) => c.type)).toEqual(['ClearBall']); // not the old Shot's 10 + the remaining 10
  });

  it('EpicSave+Savior arriving exactly 1 tick past the OLD window (11th tick at 10Hz) decomposes, does not become a ghost (re-QA round 2, 08/14 — match_id=125 from the real corpus)', () => {
    // found: with LAG_SECONDS=1.0 (lag=10 at 10Hz) these two awards arriving at tick 11
    // fell OUTSIDE the window (dist 11 > lag 10) — the +100 credit with no award at all
    // decomposed into 5×ClearBall ghosts. With LAG_SECONDS=1.1 (lag=11) the same
    // distance (11) lands EXACTLY on the new boundary (11 <= lag 11) — the 75+25=100
    // award closes exactly and nothing is left over.
    let s = newScoreDeltaState(10); // 10Hz → lag = 11 ticks
    s = advance(s, ctx(300), p('A', 0)).state; // tick 0, baseline
    let r = advance(s, ctx(300), p('A', 100)); // tick 1: +100 credit, no award in the window yet
    expect(r.commands).toEqual([]); // doesn't decompose on its own tick
    s = r.state;
    // 10 neutral ticks BEFORE the award arrives (tick 2..11) — if the window closed too
    // early (like in the old bug) the credit would decompose HERE, without waiting for
    // the award; that's why `mid` also enters the count below, not just the result after noteAward.
    const mid = settle(s, 300, p('A', 100), 10);
    s = mid.state;
    s = noteAward(s, 'A', 'EpicSave'); // 75 — arrives at tick 12: distance to the credit (tick 1) = 11 = exactly the lag
    s = noteAward(s, 'A', 'Savior'); // 25 — same tick, same distance
    const final = settle(s, 300, p('A', 100), 3); // the window closes on the 1st call (tick 12: 12-1=11>=lag), slack for clarity
    const commands = [...mid.commands, ...final.commands];
    const residues = [...mid.residues, ...final.residues];
    // 75+25=100 — closes exactly; without the fix (LAG_SECONDS=1.0) the window closed
    // at tick 11, 1 tick BEFORE the award arrived, and `mid` alone would already have
    // 5×ClearBall ghosts
    expect(commands).toEqual([]);
    expect(residues).toEqual([]);
  });
});

describe('score-delta: geometric disambiguator (§3.2)', () => {
  function creditWithTouch(touchTeam: 0 | 1, y: number, delta: number, playerTeam: 0 | 1 = 0) {
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 0, playerTeam)).state;
    s = noteTouch(s, 'A', touchTeam, y);
    return settle(s, 300, p('A', delta, playerTeam), 12); // lag=11 (10Hz, LAG_SECONDS=1.1) + 1
  }

  it('CLEAR in your own area (Yo < -2500): confidence alta', () => {
    const r = creditWithTouch(0, -3000, 20); // team 0, negative Y = own half → negative Yo
    expect(r.commands[0]).toMatchObject({ type: 'ClearBall', confidence: 'alta', side: -3000 });
  });

  it('CLEAR outside your own area but still on your half (-2500..0): confidence media', () => {
    const r = creditWithTouch(0, -1000, 20);
    expect(r.commands[0]).toMatchObject({ confidence: 'media', side: -1000 });
  });

  it('CLEAR on the opponent side (Yo >= 0) or no touch: confidence baixa', () => {
    const r = creditWithTouch(0, 1000, 20);
    expect(r.commands[0]).toMatchObject({ confidence: 'baixa', side: 1000 });
  });

  it("CENTER on the opponent's half (Yo > 0): confidence media", () => {
    const r = creditWithTouch(0, 2000, 10);
    expect(r.commands[0]).toMatchObject({ type: 'CenterBall', confidence: 'media', side: 2000 });
  });

  it('CENTER on your own half (Yo <= 0): confidence baixa — probable aerial hit', () => {
    const r = creditWithTouch(0, -500, 10);
    expect(r.commands[0]).toMatchObject({ confidence: 'baixa', side: -500 });
  });

  it('no touch in the 3s window: side null, confidence baixa (both types)', () => {
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 0)).state;
    const r = settle(s, 300, p('A', 20), 12); // lag=11 (10Hz, LAG_SECONDS=1.1) + 1
    expect(r.commands[0]).toMatchObject({ confidence: 'baixa', side: null });
  });
});

describe('score-delta: packetSendRate (§3.1)', () => {
  it('uses the fallback (10) until the 1st clock change, then starts measuring', () => {
    let s = newScoreDeltaState();
    // simulated 10Hz: clock 300 for 10 ticks, changes to 299
    for (let i = 0; i < 10; i++) s = advance(s, ctx(300), p('A', 0)).state;
    const r = advance(s, ctx(299), p('A', 0));
    expect(r.state.rate).toBe(10);
  });

  it('a null clock: does not return the whole ScoreDeltaState (a backlog finding — nextTick can not revert)', () => {
    // advanceRate(clock=null) used to return the whole `state`; an extra `nextTick` in the
    // middle of advance()'s spread would revert the increment on the NEXT advance().
    // Never fires on a real raw (Game.TimeSeconds always comes populated), but the fix is
    // 1 line — fixed together with ticket (c).
    let s = newScoreDeltaState();
    s = advance(s, ctx(300), p('A', 0)).state; // tick0
    s = advance(s, { clock: null, t0: 0, t1: 0, ot: false }, p('A', 0)).state; // tick1 — without the fix, nextTick would revert
    s = advance(s, ctx(300), p('A', 0)).state; // tick2
    expect(s.nextTick).toBe(3);
  });
});

describe('score-delta: ticket (c) — frozen lag in PendingCredit (approved 20260816-1250)', () => {
  // Root cause of the ghost found in the re-QA of LAG_SECONDS=1.1s: `lag` (and the
  // window's pruning ceiling, 2×lag) were recalculated on EVERY advance() with the
  // ambient rate, which jitters (9/10/11 at a nominal 10Hz — measuring by
  // ticks-since-last-clock-change is noisy). A low-rate tick would shrink `lag` and
  // close the credit's window BEFORE the neighboring award (which would still arrive
  // within the REAL lag) — 1 ghost reproduced on a real match at tick 3012, a +52 that
  // closed cleanly with the neighboring Save and turned into 2×CLEAR+1×CENTER. Fix: the
  // credit's `lag` is frozen at the moment it's OBSERVED (the `lag` field on
  // PendingCredit) — finalization and the eligibility window always use the frozen
  // value, never the ambient `lag` from a future tick.
  it('rate dropping to 9 (from a nominal 10Hz) inside the window does NOT prune the neighboring award or finalize too early', () => {
    let s = newScoreDeltaState(10); // nominal 10Hz, frozen lag = round(1.1×10) = 11
    s = advance(s, ctx(300), p('A', 0)).state; // tick0: baseline, clock=300
    s = advance(s, ctx(300), p('A', 52)).state; // tick1: +52 credit observed, freezes lag=11

    // jittery rate: only 9 ticks-since-last-change until the next clock transition
    // (found: 9/10/11 at a nominal 10Hz) — measures rate=9 at this transition.
    for (let i = 0; i < 7; i++) s = advance(s, ctx(300), p('A', 52)).state; // ticks 2..8, same clock
    let r = advance(s, ctx(299), p('A', 52)); // tick9: transition, rate becomes 9
    s = r.state;
    expect(s.rate).toBe(9);

    r = advance(s, ctx(299), p('A', 52)); // tick10: still no award
    s = r.state;
    expect(r.commands).toEqual([]);

    // with the BUG (ambient lag = round(1.1×9) = 10), the credit would finalize RIGHT HERE
    // (11-1=10 >= 10) — the Save hasn't even arrived yet, and 2×CLEAR+1×CENTER ghosts
    // would be left over. With the FIX (frozen lag=11), it stays pending: 11-1=10 < 11.
    r = advance(s, ctx(299), p('A', 52)); // tick11
    s = r.state;
    expect(r.commands).toEqual([]);
    expect(r.residues).toEqual([]);
    expect(s.pending.get('A')).toHaveLength(1); // still pending — didn't finalize early

    // the "delayed" Save (same pattern as the re-QA: an award can arrive AFTER the
    // credit) only arrives now, tagged tick=12.
    s = noteAward(s, 'A', 'Save'); // 50

    // with the FIX, it only finalizes here (12-1=11 >= frozen lag 11) and picks up the
    // Save: 52-50=2 (embedded touch) — closes exactly, zero ghosts.
    r = advance(s, ctx(299), p('A', 52)); // tick12
    s = r.state;
    expect(r.commands).toEqual([]);
    expect(r.residues).toEqual([]);
    expect(s.pending.get('A')).toEqual([]);
  });
});

describe("score-delta: real anchors from the maintainer's screenshots (§4.1)", () => {
  // Match 00000000000000000000000000000001 — CENTER +10, clock 2:58 (179s), score 1-0.
  // A real anchor from the maintainer's screenshots (§4.1), id/guid replaced with synthetic
  // ones; the Score/score values are the measured ones. The maintainer's nickname became
  // fictional in the public code (a naming decision, option B). "vantage" (the maintainer —
  // team 1) has Score 66→76 at the match's UpdateState #4552 (1-indexed) = tick 4551
  // (0-indexed, this module's convention). No EventName in the window. Last BallHit:
  // Y=-1093.299, TeamNum=1 → Yo=+1093.3 (opponent's half) — matches the spec's "previous
  // touch at Yo = +1.093".
  it('CENTER: tick 4551, delta +10, no API, Yo=+1093 (media) — matches the screenshot', () => {
    let s = newScoreDeltaState(30); // 30Hz measured in this match (dump-rate.mjs)
    for (let i = 0; i < 4551; i++) s = advance(s, ctx(179), p('vantage', 66, 1)).state;
    expect(s.nextTick).toBe(4551);
    s = noteTouch(s, 'vantage', 1, -1093.299072265625);
    let r = advance(s, ctx(179, 1, 0), p('vantage', 76, 1));
    expect(r.commands).toEqual([]); // doesn't decompose on its own tick anymore — only after the lag
    const final = settle(r.state, 179, p('vantage', 76, 1), 34); // lag=33 (30Hz, LAG_SECONDS=1.1) + 1
    expect(final.commands).toEqual([
      { type: 'CenterBall', playerKey: 'vantage', team: 1, tick: 4551, clock: 179, t0: 1, t1: 0, ot: false, confidence: 'media', side: 1093.299072265625, rate: 30 },
    ]);
    expect(final.residues).toEqual([]);
  });

  // Match 00000000000000000000000000000002 — CLEAR +20, clock 1:02 (63s), score 1-1
  // (a real anchor from the maintainer's screenshots (§4.1), id/guid replaced with a synthetic one).
  // The same player (team 1), Score 106→126 at UpdateState #8570 (1idx) = tick
  // 8569 (0idx). Last BallHit: Y=4318.5546875, TeamNum=1 → Yo=-4318.55 (their own
  // half) — matches the spec's "previous touch at Yo = -4.319".
  it('CLEAR: tick 8569, delta +20, no API, Yo=-4319 (alta) — matches the screenshot', () => {
    let s = newScoreDeltaState(30);
    for (let i = 0; i < 8569; i++) s = advance(s, ctx(63), p('vantage', 106, 1)).state;
    expect(s.nextTick).toBe(8569);
    s = noteTouch(s, 'vantage', 1, 4318.5546875);
    const r = advance(s, ctx(63, 1, 1), p('vantage', 126, 1));
    expect(r.commands).toEqual([]);
    const final = settle(r.state, 63, p('vantage', 126, 1), 34); // lag=33 (30Hz, LAG_SECONDS=1.1) + 1
    expect(final.commands).toEqual([
      { type: 'ClearBall', playerKey: 'vantage', team: 1, tick: 8569, clock: 63, t0: 1, t1: 1, ot: false, confidence: 'alta', side: -4318.5546875, rate: 30 },
    ]);
    expect(final.residues).toEqual([]);
  });
});

describe('score-delta: drain at the final whistle (a MEDIUM finding from an adversarial review)', () => {
  // The queue only unlocks FROM THE HEAD — and `lag` is frozen PER credit (ticket (c)),
  // so a NEW credit can mature BEFORE an old one: all it takes is the rate dropping
  // between the two. While the head hasn't matured, the one behind it stays stuck even
  // once mature; and after MatchEnded nobody calls advance() again. Without the drain,
  // both die.
  it('a smaller-lag credit stuck behind an unmatured older one comes out at the final whistle', () => {
    let s = newScoreDeltaState(10); // 10Hz: frozen lag = round(1.1×10) = 11
    s = advance(s, ctx(300), p('A', 0)).state; // tick0: baseline (clock 300)
    s = advance(s, ctx(300), p('A', 20)).state; // tick1: +20 observed, freezes lag=11

    // the clock changes on every tick: the measured rate plunges to the floor
    // (MIN_RATE=5) and the next credit freezes lag = round(1.1×5) = 6 — smaller than
    // the older credit's.
    s = advance(s, ctx(299), p('A', 20)).state; // tick2: rate becomes 5
    s = advance(s, ctx(298), p('A', 20)).state; // tick3
    expect(s.rate).toBe(5);
    s = advance(s, ctx(297), p('A', 30)).state; // tick4: +10 observed, freezes lag=6

    // tick10: the new one has already matured (10-4=6 >= 6), the old one hasn't
    // (10-1=9 < 11) — and since the queue only unlocks from the head, NEITHER comes
    // out. This deadlock is exactly what the final whistle needs to undo.
    const ate = settle(s, 296, p('A', 30), 6); // ticks 5..10
    expect(ate.commands).toEqual([]);
    expect(ate.state.pending.get('A')).toHaveLength(2);

    // final whistle: the attribution window ended along with the match — decomposes
    // both, in the order they were observed (+20 → CLEAR, +10 → CENTER).
    const fim = flush(ate.state);
    expect(fim.commands.map((c) => [c.type, c.tick])).toEqual([
      ['ClearBall', 1],
      ['CenterBall', 4],
    ]);
    expect(fim.residues).toEqual([]);
    expect(fim.state.pending.get('A')).toEqual([]);
    expect(flush(fim.state).commands).toEqual([]); // idempotent: nothing comes out twice
  });

  it('the drain uses the API award that was already in the window — an explained credit does not become a ghost', () => {
    let s = newScoreDeltaState(10);
    s = advance(s, ctx(300), p('A', 0)).state; // tick0: baseline
    s = noteAward(s, 'A', 'Save'); // 50, tagged tick1
    s = advance(s, ctx(300), p('A', 52)).state; // tick1: +52 = Save(50) + touch(2)
    // the match ends well before the window closes (would need 11 ticks)
    const fim = flush(s);
    expect(fim.commands).toEqual([]); // explained: neither CLEAR nor CENTER
    expect(fim.residues).toEqual([]); // nor a residue either — 52-50-2 = 0
  });
});
