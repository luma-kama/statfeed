import { describe, expect, it } from 'vitest';
import { makeRecorder } from './helpers.js';

function capturePhases(rec: { on: (e: string, f: (x: { phase: string }) => void) => void }) {
  const phases: string[] = [];
  rec.on('phase', (p) => phases.push(p.phase));
  return phases;
}

describe('Recorder — HUD phase (state machine)', () => {
  it('emits the transitions from a normal opening through to the podium', () => {
    const { rec } = makeRecorder();
    const phases = capturePhases(rec);
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({ event: 'MatchInitialized', data: {} }); // doesn't cut the intro short
    rec.handle({ event: 'RoundStarted', data: {} }); // kickoff → live
    rec.handle({ event: 'GoalReplayStart', data: {} });
    rec.handle({ event: 'GoalReplayEnd', data: {} }); // stays goal_replay until the kickoff
    rec.handle({ event: 'RoundStarted', data: {} }); // post-goal kickoff → live
    rec.handle({ event: 'MatchEnded', data: {} });
    rec.handle({ event: 'MatchDestroyed', data: {} });
    expect(phases).toEqual(['intro', 'live', 'goal_replay', 'live', 'postgame', 'idle']);
  });

  it('hot-join: an UpdateState with a guid but no MatchCreated goes to stinger and then live', () => {
    const { rec } = makeRecorder();
    const phases = capturePhases(rec);
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G', Players: [] } });
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G', Players: [] } });
    expect(phases).toEqual(['stinger', 'live']);
  });

  it('a socket disconnect returns the HUD to idle', () => {
    const { rec } = makeRecorder();
    const phases = capturePhases(rec);
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.sessionEnded();
    expect(phases).toEqual(['intro', 'idle']);
  });

  it("does not emit a repeated phase when the phase doesn't change", () => {
    const { rec } = makeRecorder();
    const phases = capturePhases(rec);
    rec.handle({ event: 'MatchCreated', data: {} }); // intro
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G', Players: [] } }); // intro (lobby)
    rec.handle({ event: 'UpdateState', data: { MatchGuid: 'G', Players: [] } }); // intro
    expect(phases).toEqual(['intro']);
  });

  it('free training: a match with no guid and a single player becomes freeplay; leaving returns to idle', () => {
    const { rec } = makeRecorder();
    const phases = capturePhases(rec);
    rec.handle({ event: 'MatchCreated', data: {} }); // training has no guid
    rec.handle({ event: 'UpdateState', data: { Players: [{ PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0 }] } });
    rec.handle({ event: 'RoundStarted', data: {} }); // a training kickoff doesn't pull it into live
    rec.handle({ event: 'MatchDestroyed', data: {} }); // left training (the queue found a match, etc.)
    expect(phases).toEqual(['intro', 'freeplay', 'idle']);
  });

  it('a lobby with no guid and more than one player is NOT freeplay (a pre-match fragment)', () => {
    const { rec } = makeRecorder();
    const phases = capturePhases(rec);
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({
      event: 'UpdateState',
      data: {
        Players: [
          { PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0 },
          { PrimaryId: 'epic:x', Name: 'X', TeamNum: 1 },
        ],
      },
    });
    expect(phases).toEqual(['intro']);
  });

  it('a solo tick with no open match (menu/queue) does not become freeplay', () => {
    const { rec } = makeRecorder();
    const phases = capturePhases(rec);
    rec.handle({ event: 'UpdateState', data: { Players: [{ PrimaryId: 'steam:me', Name: 'Diego', TeamNum: 0 }] } });
    expect(phases).toEqual([]);
  });

  it('the live payload carries the current phase', () => {
    const { rec } = makeRecorder();
    const lives: { phase: string }[] = [];
    rec.on('live', (l) => lives.push(l));
    rec.handle({ event: 'MatchCreated', data: {} });
    rec.handle({ event: 'RoundStarted', data: {} });
    rec.handle({ event: 'UpdateState', data: { Players: [] } });
    expect(lives.at(-1)!.phase).toBe('live');
  });
});
