// @vitest-environment jsdom
// web/src/portal/pages/match/me.screens.test.tsx
// Case 1 of the dono-multiperfil spec: a match with TWO Owner profiles. "eu" on the match screens is the titular's
// (`myPrimaryId`), and both rows keep the star (`isMe`).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { MatchDetail } from '../../api';
import Cronica from './Cronica';
import { buildDossieModel } from './dossieModel';

const P = (primaryId: string, name: string, team: number, isMe: boolean, rating: number) =>
  ({ primaryId, name, team, isMe, score: 100, goals: 0, assists: 0, saves: 0, shots: 1, demos: 0, rating, touches: 10 });

function twoProfiles(myPrimaryId: string | null): MatchDetail {
  return {
    id: 1, guid: 'g', startedAt: '2026-01-01T00:00:00Z', endedAt: null, map: null, team0Score: 1, team1Score: 0, myTeam: 0, myPrimaryId,
    result: 'win', endedReason: null, overtime: false, otSeconds: null, minutes: 5, possession: null, boostSpent: {},
    players: [P('Steam|1', 'Vexa', 0, true, 6.1), P('Epic|2', 'Vexa', 0, true, 8.3), P('x', 'Rival', 1, false, 5)],
    timeline: [{ type: 'Goal', playerName: 'Vexa', gameTime: 100, metadata: {}, leverage: 1, lastTouchName: null }],
    styleBadges: [],
  };
}

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null; let el: HTMLDivElement | null = null;
afterEach(() => { if (root) act(() => root!.unmount()); el?.remove(); root = null; el = null; });

describe('"eu" with two Owner profiles in one match', () => {
  it('the Dossie model takes the titular (second in the list), not the first isMe', () => {
    expect(buildDossieModel(twoProfiles('Epic|2')).eu?.primaryId).toBe('Epic|2');
  });

  it('without myPrimaryId the old find(isMe) still answers (older server)', () => {
    expect(buildDossieModel(twoProfiles(null)).eu?.primaryId).toBe('Steam|1');
  });

  it('Cronica: the score card is the titular\'s and both profiles carry the star', () => {
    el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
    act(() => { root!.render(<Cronica d={twoProfiles('Epic|2')} />); });
    const card = [...el.querySelectorAll('i')].find((i) => i.textContent === 'Meu Statfeed Score')!.parentElement!;
    expect(card.querySelector('b')!.textContent).toBe('8.3'); // the titular's, though the first isMe row has 6.1
    expect(el.textContent!.match(/★/g)!.length).toBeGreaterThanOrEqual(2);
  });
});
