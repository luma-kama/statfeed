// web/src/hud/editor/preview.test.ts
// Pure logic of the editor's scene source — no DOM, no fetch (see
// useEditorMatchData.test.tsx for the network guardrail).
import { describe, expect, it } from 'vitest';
import type { MatchDetail } from '../../../../shared/dto.js';
import { buildEditorState, EMPTY_EDITOR_TOUCHES, matchEndedMsgFromDetail, previewOutputFor, type EditorMatchData } from './preview';

function match(over: Partial<MatchDetail> = {}): MatchDetail {
  return {
    id: 42,
    guid: 'g1',
    startedAt: '2026-08-14T10:00:00.000Z',
    endedAt: '2026-08-14T10:05:00.000Z',
    map: 'Stadium_P',
    team0Score: 4,
    team1Score: 2,
    myTeam: 0,
    result: 'win',
    endedReason: null,
    overtime: false,
    otSeconds: null,
    minutes: 5,
    possession: null,
    boostSpent: {},
    players: [
      { primaryId: 'a', name: 'Vantage', team: 0, isMe: true, score: 500, goals: 2, assists: 1, saves: 1, shots: 5, demos: 0, rating: 8.1, touches: 40 },
      { primaryId: 'b', name: 'Rival', team: 1, isMe: false, score: 300, goals: 1, assists: 0, saves: 2, shots: 3, demos: 1, rating: 6.0, touches: 30 },
    ],
    timeline: [],
    styleBadges: [],
    ...over,
  };
}

describe('matchEndedMsgFromDetail', () => {
  it('maps the real score and players — without inventing mvp (the query doesn\'t know)', () => {
    const msg = matchEndedMsgFromDetail(match());
    expect(msg).toEqual({
      type: 'match-ended',
      result: 'win',
      team0: 4,
      team1: 2,
      scores: [
        { name: 'Vantage', team: 0, rating: 8.1, score: 500, goals: 2, assists: 1, saves: 1, shots: 5, touches: 40, demos: 0 },
        { name: 'Rival', team: 1, rating: 6.0, score: 300, goals: 1, assists: 0, saves: 2, shots: 3, touches: 30, demos: 1 },
      ],
    });
  });
});

describe('buildEditorState', () => {
  it('no real match → falls back to the SAMPLE fixture (idle)', () => {
    const s = buildEditorState('idle', null, 0);
    expect(s.phase).toBe('idle');
    expect(s.session.since).not.toBeNull(); // it's the fictional fixture, not an empty state
  });

  it('no real match → falls back to the SAMPLE fixture (postgame)', () => {
    const s = buildEditorState('postgame', null, 0);
    expect(s.phase).toBe('postgame');
    expect(s.lastResult).not.toBeNull();
  });

  it('with a real match → postgame phase with the REAL score/players, no fabricated session', () => {
    const s = buildEditorState('postgame', match(), 0);
    expect(s.phase).toBe('postgame');
    expect(s.lastResult).toEqual({ result: 'win', team0: 4, team1: 2, scores: expect.any(Array) });
    expect(s.lastResult!.scores).toHaveLength(2);
    // session doesn't come from the match REST (it's live data, honestly absent) —
    // stays at the empty default, not a made-up session
    expect(s.session.since).toBeNull();
  });

  it('with a real match → idle shows the real phase with no fabricated session (summary only, fetched separately)', () => {
    const s = buildEditorState('idle', match(), 0);
    expect(s.phase).toBe('idle');
    expect(s.session.since).toBeNull();
    expect(s.players).toHaveLength(0);
  });

  it('deterministic: same match + same now → same state', () => {
    const m = match();
    expect(buildEditorState('postgame', m, 5)).toEqual(buildEditorState('postgame', m, 5));
  });
});

describe('previewOutputFor', () => {
  const resumoReal = { windows: [], streak: { current: 1, best: 2, isRecord: false }, bests: [] };
  const touchesReal = { matchId: 42, myTeam: 0, points: [{ team: 0, x: 1, y: 2 }] };

  it('no real match: isExample=true, resumo/touches become the fixtures (never mixes empty real data with a fictional score)', () => {
    const data: EditorMatchData = { match: null, touches: EMPTY_EDITOR_TOUCHES, resumo: resumoReal };
    const out = previewOutputFor('idle', data, 0);
    expect(out.isExample).toBe(true);
    expect(out.resumo!.bests.length).toBeGreaterThan(0); // it's the fictional VITRINE_RESUMO, not the empty resumoReal
  });

  it('real match + failed summary: resumo stays null — never VITRINE_RESUMO without a stamp', () => {
    const data: EditorMatchData = { match: match(), touches: touchesReal, resumo: null };
    const out = previewOutputFor('postgame', data, 0);
    expect(out.isExample).toBe(false); // the match IS real — stamping everything SAMPLE would lie to the other side
    expect(out.resumo).toBeNull(); // summary widgets hide themselves (Hud.tsx is null-safe); a fictional number never
  });

  it('with a real match: isExample=false, resumo/touches are the REAL fetched ones', () => {
    const data: EditorMatchData = { match: match(), touches: touchesReal, resumo: resumoReal };
    const out = previewOutputFor('postgame', data, 0);
    expect(out.isExample).toBe(false);
    expect(out.resumo).toBe(resumoReal);
    expect(out.touches).toBe(touchesReal);
    expect(out.state.lastResult!.team0).toBe(4);
  });

  it('mePrimaryId/meName always null (idle/postgame don\'t use them — Live/Intro reads them, outside v1)', () => {
    const out = previewOutputFor('idle', { match: null, touches: EMPTY_EDITOR_TOUCHES, resumo: null }, 0);
    expect(out.mePrimaryId).toBeNull();
    expect(out.meName).toBeNull();
  });
});
