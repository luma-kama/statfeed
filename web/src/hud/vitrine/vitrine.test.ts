// web/src/hud/vitrine/vitrine.test.ts
// Pure logic of showcase mode — no DOM, no timer: querystring parsing, the
// loop's cycle and folding the script over the HUD's real reducer. The absence
// of WebSocket/fetch here isn't "untested" — it's structural: fixtures.ts/vitrine.ts
// never import either `WebSocket` or `fetch` (see useHudSocket.test.tsx for the
// runtime guardrail).
import { describe, expect, it } from 'vitest';
import { buildVitrineState, parseVitrineFlags, parseVitrineQuery, sceneAtIndex, VITRINE_DIRECT_SCENES, VITRINE_SCENES } from './vitrine';
import { SYNTHETIC_NAMES, VITRINE_ME, VITRINE_RESUMO, VITRINE_TOUCHES } from './fixtures';
import { shotDistanceM, shotMapPoint } from '../goalgeom';

describe('parseVitrineQuery', () => {
  it('without ?vitrine= → null (mode off)', () => {
    expect(parseVitrineQuery('')).toBeNull();
    expect(parseVitrineQuery('?skin=broadcast')).toBeNull();
  });

  it('?vitrine=<recognized scene> → the fixed scene', () => {
    for (const scene of VITRINE_SCENES) {
      expect(parseVitrineQuery(`?vitrine=${scene}`)).toBe(scene);
    }
  });

  it('?vitrine=1 (or any unrecognized value, including empty) → loop', () => {
    expect(parseVitrineQuery('?vitrine=1')).toBe('loop');
    expect(parseVitrineQuery('?vitrine=')).toBe('loop');
    expect(parseVitrineQuery('?vitrine=lixo')).toBe('loop');
  });

  it('?vitrine=intro → fixed scene, but OUTSIDE the loop (direct access only)', () => {
    // The intro has direct access so it can be captured, without joining the
    // card's rotation.
    expect(parseVitrineQuery('?vitrine=intro')).toBe('intro');
    expect(VITRINE_SCENES).not.toContain('intro');
  });

  it('?vitrine=goal_replay_act2 → fixed scene, OUTSIDE the loop (direct access only) — goal_replay itself freezes at act 1', () => {
    expect(parseVitrineQuery('?vitrine=goal_replay_act2')).toBe('goal_replay_act2');
    expect(VITRINE_SCENES).not.toContain('goal_replay_act2');
    expect(VITRINE_DIRECT_SCENES).toContain('goal_replay_act2');
  });

  it('coexists with other query params', () => {
    expect(parseVitrineQuery('?skin=broadcast&vitrine=postgame')).toBe('postgame');
  });
});

describe('parseVitrineFlags', () => {
  it('no ?v= at all: empty set', () => {
    expect(parseVitrineFlags('?vitrine=goal_replay')).toEqual(new Set());
  });

  it('parses a comma-separated list of known flags', () => {
    expect(parseVitrineFlags('?vitrine=goal_replay&v=t1,noassist')).toEqual(new Set(['t1', 'noassist']));
  });

  it('ignores unknown tokens (a typo in the URL never crashes the showcase)', () => {
    expect(parseVitrineFlags('?v=t1,lixo,ground')).toEqual(new Set(['t1', 'ground']));
  });

  it('all 4 flags at once', () => {
    expect(parseVitrineFlags('?v=t1,noassist,ground,common')).toEqual(new Set(['t1', 'noassist', 'ground', 'common']));
  });
});

describe('sceneAtIndex', () => {
  it('cycles the 4 scenes in declared order and wraps around', () => {
    expect(sceneAtIndex(0)).toBe('idle');
    expect(sceneAtIndex(1)).toBe('live');
    expect(sceneAtIndex(2)).toBe('goal_replay');
    expect(sceneAtIndex(3)).toBe('postgame');
    expect(sceneAtIndex(4)).toBe('idle'); // wrapped around
    expect(sceneAtIndex(9)).toBe('live'); // 9 % 4 = 1
  });

  it('never falls outside the array (a hypothetical negative index also lands on a valid scene)', () => {
    expect(VITRINE_SCENES).toContain(sceneAtIndex(-1));
  });
});

describe('buildVitrineState — deterministic ("same dataset on every run")', () => {
  it('same scene + same `now` → exactly the same HudState (pure fold)', () => {
    const a = buildVitrineState('live', 1_700_000_000_000);
    const b = buildVitrineState('live', 1_700_000_000_000);
    expect(a).toEqual(b);
  });

  it('idle: idle phase, session present, no match in progress', () => {
    const s = buildVitrineState('idle', 0);
    expect(s.phase).toBe('idle');
    expect(s.session.since).not.toBeNull();
    expect(s.players).toHaveLength(0);
  });

  it('live: live phase, score and 4 players, boost only for my team (SKINS.md contract)', () => {
    const s = buildVitrineState('live', 0);
    expect(s.phase).toBe('live');
    expect(s.score).toEqual([1, 1]);
    expect(s.players).toHaveLength(4);
    const meuTime = s.players.filter((p) => p.team === 0);
    const adversario = s.players.filter((p) => p.team === 1);
    expect(meuTime.every((p) => p.boost !== null)).toBe(true);
    expect(adversario.every((p) => p.boost === null)).toBe(true);
  });

  it("live + 'zero' flag (the mock's \"estado zero\" button): 0×0, clock at the max, no rating, roster present but BLANKED (not empty — the 4 seats stay), session has no decisive match AND a real (non-null) `since` — mirrors the real server contract (recorder.ts), not the old EMPTY_SESSION shape", () => {
    const s = buildVitrineState('live', 0, new Set(['zero']));
    expect(s.phase).toBe('live');
    expect(s.score).toEqual([0, 0]);
    expect(s.clock).toBe(300);
    expect(s.myRating).toBeNull();
    expect(s.players).toHaveLength(4); // blanked, not empty
    expect(s.players.every((p) => p.rating === null && p.score === 0 && p.goals === 0)).toBe(true);
    expect(s.feed).toHaveLength(0);
    expect(s.session.wins).toBe(0);
    expect(s.session.losses).toBe(0);
    expect(s.session.since).not.toBeNull(); // the real contract — see recorder.ts
  });

  it("live + 'rare' flag (the mock's \"momento raro (exemplo)\" button): swaps the common Demolish for a FlipReset (EVENT_META's own rare:true) as the board's current moment", () => {
    const s = buildVitrineState('live', 0, new Set(['rare']));
    expect(s.feed[0]?.eventType).toBe('FlipReset');
  });

  // The `zero` flag is SHARED (live AND postgame); two narrower assertions:
  // 'rare' does not touch postgame, 'zero' does not touch goal_replay.
  it("'rare' does not affect `postgame`, and 'zero' does not affect `goal_replay`", () => {
    expect(buildVitrineState('postgame', 0, new Set(['rare']))).toEqual(buildVitrineState('postgame', 0));
    expect(buildVitrineState('goal_replay', 0, new Set(['zero']))).toEqual(buildVitrineState('goal_replay', 0));
  });

  it('goal_replay: ends at act 1 of the 3rd goal (impact null) — where the rating chip lives', () => {
    const s = buildVitrineState('goal_replay', 0);
    expect(s.phase).toBe('goal_replay');
    expect(s.lastGoal).not.toBeNull();
    const goal = s.lastGoal!;
    expect(goal.impact).toBeNull(); // "act 1" — GoalReplay.tsx only shows the chip in this phase
    // the 2 EARLIER goals still carry a real impact (genuine history, see
    // fixtures.ts#goalReplayScript) — coverage of act 2/ghosts itself belongs to
    // goalgeom.test.ts, independent of this scene.
    expect(s.matchGoals).toHaveLength(3);
    expect(s.matchGoals.slice(0, 2).every((g) => g.impact !== null)).toBe(true);
  });

  it('goal_replay: before/after rating for the chip come out correct from the fold — scorer crosses yellow→green, assist does not', () => {
    const s = buildVitrineState('goal_replay', 0);
    const goal = s.lastGoal!;
    expect(goal.playerName).toBe(VITRINE_ME.name); // scorer of goal C (fixtures.ts)
    // "before" (goalRatingsBefore, frozen at the instant of the 'goal' event) and
    // "after" (goalRatingsAfter, frozen at the 1st post-goal 'live' tick that
    // differs from "before") — 6.5 → 7.0 crosses the mid→good band.
    expect(s.goalRatingsBefore[VITRINE_ME.name]).toBe(6.5);
    expect(s.goalRatingsAfter[VITRINE_ME.name]).toBe(7.0);
    // assist (Halcyon, SYNTHETIC_NAMES[0]): smaller delta, no band crossed.
    expect(s.goalRatingsBefore[SYNTHETIC_NAMES[0]]).toBe(6.0);
    expect(s.goalRatingsAfter[SYNTHETIC_NAMES[0]]).toBe(6.3);
  });

  it('goal_replay_act2: SAME goal C as goal_replay, now with the echo (impact non-null) — the Carta do lance transitions in place', () => {
    const act1 = buildVitrineState('goal_replay', 0);
    const act2 = buildVitrineState('goal_replay_act2', 0);
    expect(act1.lastGoal!.impact).toBeNull();
    expect(act2.lastGoal!.impact).not.toBeNull();
    // same goal otherwise — same scorer, same shot origin, same wallClock (it's
    // a TRANSITION, not a different goal)
    expect(act2.lastGoal!.playerName).toBe(act1.lastGoal!.playerName);
    expect(act2.lastGoal!.shotFrom).toEqual(act1.lastGoal!.shotFrom);
    expect(act2.lastGoal!.wallClock).toBe(act1.lastGoal!.wallClock);
    expect(act2.phase).toBe('goal_replay');
  });

  // `?v=` flags let the showcase produce the
  // mock's other cells (orange, no assist, grounded, common/team-frame) —
  // previously only ONE fixed combination existed.
  describe('goal_replay/goal_replay_act2 with ?v= flags', () => {
    it('default (no flags): blue, aerial (shotFrom.z=120), with an Assist feed event', () => {
      const s = buildVitrineState('goal_replay', 0);
      expect(s.lastGoal!.team).toBe(0);
      expect(s.lastGoal!.shotFrom!.z).toBe(120);
      expect(s.feed.some((f) => f.eventType === 'Assist')).toBe(true);
    });

    it('t1: the goal is scored for team 1 (orange)', () => {
      const s = buildVitrineState('goal_replay', 0, new Set(['t1']));
      expect(s.lastGoal!.team).toBe(1);
    });

    // Regression (found live): flipping ONLY `team` for
    // `t1` left the raw shotFrom {x, y} untouched — shotMapPoint's
    // team-normalizing transform (goalgeom.ts) multiplies BOTH by
    // attackedSign(team), so the SAME raw point maps to a DIFFERENT figure
    // position for team 1, landing outside the card's crop window (the ball/
    // halo/height label rendered clipped off the bottom). The mapped point for
    // `t1` must be the mirror-equivalent of the default (blue) one.
    it('t1: the MAPPED shot origin is the team-mirrored equivalent of the default — never a different, clipped-off position', () => {
      const blue = buildVitrineState('goal_replay', 0);
      const orange = buildVitrineState('goal_replay', 0, new Set(['t1']));
      const mappedBlue = shotMapPoint(blue.lastGoal!.shotFrom!, blue.lastGoal!.team);
      const mappedOrange = shotMapPoint(orange.lastGoal!.shotFrom!, orange.lastGoal!.team);
      expect(mappedOrange).toEqual(mappedBlue);
    });

    // Same bug, act 2's `impact` — only `x` was
    // flipped for `t1`; orange attacks -Y, so its goal line sits at y=-5120,
    // not +5120. The unflipped y sent the entry point outside the pitch and
    // the distance stat came out ~66m (goalgeom.ts clamps to the real field
    // bounds, so the shot ORIGIN — not the impact — was the one visibly
    // dragged to the boundary, inflating the distance).
    it('t1 (act 2): the impact distance is the SAME plausible value as the default — never inflated by an unmirrored y', () => {
      const blue = buildVitrineState('goal_replay_act2', 0);
      const orange = buildVitrineState('goal_replay_act2', 0, new Set(['t1']));
      const distBlue = shotDistanceM(blue.lastGoal!.shotFrom!, blue.lastGoal!.impact!);
      const distOrange = shotDistanceM(orange.lastGoal!.shotFrom!, orange.lastGoal!.impact!);
      expect(distOrange).toBeCloseTo(distBlue, 5);
      expect(distOrange).toBeLessThan(40); // sanity: a believable shot distance, not the ~66m the bug produced
    });

    it('noassist: no Assist feed event at all', () => {
      const s = buildVitrineState('goal_replay', 0, new Set(['noassist']));
      expect(s.feed.some((f) => f.eventType === 'Assist')).toBe(false);
    });

    it('ground: low shotFrom.z and no AerialGoal flavor (the height cell is gated on the flavor, not the raw z)', () => {
      const s = buildVitrineState('goal_replay', 0, new Set(['ground']));
      expect(s.lastGoal!.shotFrom!.z).toBeLessThan(120);
      expect(s.feed.some((f) => f.eventType === 'AerialGoal')).toBe(false);
    });

    it('common: a NAMED but non-rare moment (botou na frente) and no personal record — team frame, not foil', () => {
      const s = buildVitrineState('goal_replay', 0, new Set(['common']));
      expect(s.lastGoal!.speedRecord).toBeFalsy();
      const goalFeed = s.feed.find((f) => f.eventType === 'Goal' && f.wallClock === s.lastGoal!.wallClock);
      expect(goalFeed?.esteveAtras).toBe(false);
      expect(goalFeed?.diffAntes).toBe(0);
    });

    // A long nick to exercise the shrink-to-fit live — consistently applied
    // (goal + history + roster), so the rating chip's NAME-keyed lookup keeps
    // working.
    it('longnick: the scorer\'s name is long, consistently across lastGoal and history (the rating chip is keyed by name)', () => {
      const s = buildVitrineState('goal_replay', 0, new Set(['longnick']));
      expect(s.lastGoal!.playerName).toBe('the.longest.nick.ever__');
      expect(s.matchGoals.filter((g) => g.playerName === 'the.longest.nick.ever__').length).toBeGreaterThan(0);
      expect(s.goalRatingsAfter['the.longest.nick.ever__']).toBeDefined();
    });

    it('flags combine: t1 + ground + noassist + common all apply together, and goal_replay_act2 respects the SAME flags', () => {
      const flags = new Set(['t1', 'ground', 'noassist', 'common'] as const);
      const act1 = buildVitrineState('goal_replay', 0, flags);
      const act2 = buildVitrineState('goal_replay_act2', 0, flags);
      for (const s of [act1, act2]) {
        expect(s.lastGoal!.team).toBe(1);
        expect(s.lastGoal!.shotFrom!.z).toBeLessThan(120);
        expect(s.lastGoal!.speedRecord).toBeFalsy();
        expect(s.feed.some((f) => f.eventType === 'Assist')).toBe(false);
        expect(s.feed.some((f) => f.eventType === 'AerialGoal')).toBe(false);
      }
      expect(act2.lastGoal!.impact).not.toBeNull();
    });
  });

  it('intro: intro phase, a roster of 4 and the 3 reunions (ally-only, opponent-only, mixed)', () => {
    const s = buildVitrineState('intro', 1_700_000_000_000);
    expect(s.phase).toBe('intro'); // the final 'live' cannot have knocked out the phase
    expect(s.players).toHaveLength(4);
    expect(s.reencontros).toHaveLength(3); // came AFTER 'phase' (which clears) and survived
    const lados = (nome: string) => {
      const h = s.reencontros.find((r) => r.name === nome)!.history;
      return { junto: h.filter((e) => e.wasAlly === true).length, contra: h.filter((e) => e.wasAlly === false).length };
    };
    expect(lados(SYNTHETIC_NAMES[0])).toEqual({ junto: 3, contra: 0 }); // Halcyon
    expect(lados(SYNTHETIC_NAMES[1])).toEqual({ junto: 0, contra: 5 }); // Ridgeback
    expect(lados(SYNTHETIC_NAMES[2])).toEqual({ junto: 1, contra: 1 }); // Comet — mixed: she's the one who shows the last-encounter role
  });

  it('postgame: postgame phase with a final result and per-player scores', () => {
    const s = buildVitrineState('postgame', 0);
    expect(s.phase).toBe('postgame');
    expect(s.lastResult).not.toBeNull();
    expect(s.lastResult!.result).toBe('win');
    expect(s.lastResult!.scores).toHaveLength(4);
  });

  // Podium "Capa do jogo": &v=loss,record,tied,zero —
  // each flag exercises the SAME reducer as production (a 'live' tick with the
  // "before" session, then the real 'match-ended'), never a vitrine-only shortcut.
  describe('postgame &v= flags (podium)', () => {
    it('default (no flags): win, no brokenRecords, careerMvps present — the career-MVP ordinal case', () => {
      const s = buildVitrineState('postgame', 0);
      expect(s.lastResult!.result).toBe('win');
      expect(s.lastResult!.brokenRecords).toBeUndefined();
      expect(s.lastResult!.careerMvps).toBe(42);
      expect(s.sessionBefore).toMatchObject({ wins: 4, losses: 2, streak: 2 });
      expect(s.session).toMatchObject({ wins: 5, losses: 2, streak: 3 });
    });

    it('loss: result flips, my team\'s score is the LOWER one', () => {
      const s = buildVitrineState('postgame', 0, new Set(['loss']));
      expect(s.lastResult!.result).toBe('loss');
      expect(s.lastResult!.team0).toBe(2);
      expect(s.lastResult!.team1).toBe(4);
    });

    it('t1: my team plays as team 1 — the scoreline flips sides, result stays MY perspective', () => {
      const base = buildVitrineState('postgame', 0);
      const flipped = buildVitrineState('postgame', 0, new Set(['t1']));
      expect(flipped.lastResult!.result).toBe(base.lastResult!.result); // still 'win'
      expect(flipped.lastResult!.team0).toBe(base.lastResult!.team1);
      expect(flipped.lastResult!.team1).toBe(base.lastResult!.team0);
      const me = flipped.lastResult!.scores!.find((sc) => sc.mvp);
      expect(me!.team).toBe(1);
    });

    it('record: brokenRecords ships a BROKEN (not tied) personal record', () => {
      const s = buildVitrineState('postgame', 0, new Set(['record']));
      expect(s.lastResult!.brokenRecords).toEqual([{ id: 'saves', label: 'Mais defesas numa partida', previous: 3, value: 4, tied: false }]);
    });

    // A mock where the ribbon says "RECORDE PESSOAL
    // · MAIS DEFESAS" but the row shows a different save count contradicts
    // itself — the matching stat has to equal the record's `value`.
    // The record is always the USER's (isMe), whoever the row belongs to —
    // `record`'s id is 'saves' (checked against the user's own saves), `tied`'s
    // is 'goals' (already 2 in the base fixture, needs no extra wiring).
    it("record/tied: the user's OWN matching stat equals the record's value (plausible-mock rule)", () => {
      const s1 = buildVitrineState('postgame', 0, new Set(['record']));
      const me1 = s1.lastResult!.scores!.find((sc) => sc.isMe);
      expect(me1?.saves, 'record: user\'s saves should match brokenRecords[0].value').toBe(s1.lastResult!.brokenRecords![0].value);

      const s2 = buildVitrineState('postgame', 0, new Set(['tied']));
      const me2 = s2.lastResult!.scores!.find((sc) => sc.isMe);
      expect(me2?.goals, "tied: user's goals should match brokenRecords[0].value").toBe(s2.lastResult!.brokenRecords![0].value);
    });

    // The vitrine's `otherMvp` flag is what proves the record is not tied to the
    // MVP row (it would land on the "right" row by accident if the user were
    // ALWAYS the MVP) — isMe/mvp move independently.
    it('otherMvp: the crown moves to a teammate, but isMe stays on the user — they are NOT the same row', () => {
      const s = buildVitrineState('postgame', 0, new Set(['otherMvp']));
      const mvp = s.lastResult!.scores!.find((sc) => sc.mvp);
      const me = s.lastResult!.scores!.find((sc) => sc.isMe);
      expect(mvp).toBeDefined();
      expect(me).toBeDefined();
      expect(mvp).not.toBe(me);
      expect(me?.mvp).toBe(false);
      expect(mvp?.isMe).toBe(false);
    });

    it('tied: brokenRecords ships a TIED record (tied: true) — a DIFFERENT id than `record` (goals, not saves), so &v=tied,record can test the priority rule without one row contradicting the other', () => {
      const s = buildVitrineState('postgame', 0, new Set(['tied']));
      expect(s.lastResult!.brokenRecords).toEqual([{ id: 'goals', label: 'Mais gols numa partida', previous: 2, value: 2, tied: true }]);
    });

    // Both in the SAME
    // match — the broken (not tied) record has to win the priority pick.
    it('tied,record together: BOTH ship, in server order — the broken one (saves) is what pickRecord (Podium.tsx) will show, not the tied one', () => {
      const s = buildVitrineState('postgame', 0, new Set(['tied', 'record']));
      expect(s.lastResult!.brokenRecords).toEqual([
        { id: 'goals', label: 'Mais gols numa partida', previous: 2, value: 2, tied: true },
        { id: 'saves', label: 'Mais defesas numa partida', previous: 3, value: 4, tied: false },
      ]);
    });

    it('zero: 1st match of the session AND the career — sessionBefore all-zero, careerMvps 1, touches empty', () => {
      const s = buildVitrineState('postgame', 0, new Set(['zero']));
      expect(s.sessionBefore).toMatchObject({ wins: 0, losses: 0, streak: 0, mvps: 0 });
      expect(s.session).toMatchObject({ wins: 1, losses: 0, streak: 1 });
      expect(s.lastResult!.careerMvps).toBe(1);
      expect(s.lastResult!.brokenRecords).toBeUndefined();
    });
  });

  it('each scene only swaps the SOURCE of the real reducer — never produces a phase outside the contract', () => {
    for (const scene of VITRINE_SCENES) {
      const s = buildVitrineState(scene, 0);
      expect(['idle', 'intro', 'stinger', 'live', 'goal_replay', 'paused', 'postgame', 'freeplay']).toContain(s.phase);
    }
  });
});

describe('VITRINE_RESUMO / VITRINE_TOUCHES / VITRINE_ME — frozen data', () => {
  it('bests are never dated "today" (fixed in the past — BestsTicker always falls into the same branch)', () => {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    for (const b of VITRINE_RESUMO.bests) {
      expect(b.at).not.toBeNull();
      expect(Date.parse(b.at!)).toBeLessThan(hoje.getTime());
    }
  });

  it('touches: 20 points, 10 per team (heatmap with both colors)', () => {
    expect(VITRINE_TOUCHES.points).toHaveLength(20);
    expect(VITRINE_TOUCHES.points.filter((p) => p.team === 0)).toHaveLength(10);
    expect(VITRINE_TOUCHES.points.filter((p) => p.team === 1)).toHaveLength(10);
  });

  it('me has a stable primaryId/name — the "which player is you" banner never shows up', () => {
    expect(VITRINE_ME.primaryId).toBeTruthy();
    expect(VITRINE_ME.name).toBeTruthy();
  });
});

describe('3v3 / 4v4 postgame variants (6 / 8 REAL rows in the final table)', () => {
  const rows = (flags: string[]) => {
    const s = buildVitrineState('postgame', 0, new Set(flags as never[]));
    return s.lastResult!.scores!;
  };
  it('default 2v2 stays 4 rows; 3v3 has 6 (3 per team); 4v4 has 8 (4 per team)', () => {
    expect(rows([])).toHaveLength(4);
    for (const [flag, n] of [['3v3', 3], ['4v4', 4]] as const) {
      const sc = rows([flag]);
      expect(sc).toHaveLength(n * 2);
      expect(sc.filter((r) => r.team === 0)).toHaveLength(n);
      expect(sc.filter((r) => r.team === 1)).toHaveLength(n);
      expect(sc.filter((r) => r.isMe)).toHaveLength(1);
    }
  });
});
