// @vitest-environment jsdom
// web/src/hud/MomentBoard.raridade.test.tsx
// `rare` used to be computed ONCE, at moment-creation, and frozen in state. A
// companion flavor badge (e.g. "HatTrick") correlates to a Goal within a few
// seconds but often arrives a few hundred ms LATER as its own `feed` entry
// (`card: false` in events.ts — it never opens its own moment card), and the
// helper-only test (MomentBoard.test.ts) could not catch that the
// ALREADY-OPEN moment never re-read it. This file renders the real component and re-delivers
// props (the same shape a WS tick updates `feed` with) to prove the fix
// through the consumer, not just the pure function.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MomentBoard } from './MomentBoard';
import type { FeedItem, HudPlayer, LastGoal, TeamInfo } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const player = (name: string, team: 0 | 1 = 0): HudPlayer => ({
  name, team, rating: null, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0,
  boost: null, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {},
});
const PLAYERS = [player('zeca'), player('kaique', 1)];
const TEAMS: TeamInfo[] = [];

let root: Root;
let el: HTMLDivElement;

afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.useRealTimers();
});

function mount(props: Parameters<typeof MomentBoard>[0]) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  act(() => root.render(<MomentBoard {...props} />));
}

function rerender(props: Parameters<typeof MomentBoard>[0]) {
  act(() => root.render(<MomentBoard {...props} />));
}

const BASE = {
  players: PLAYERS,
  phase: 'live' as const,
  possession: [0.5, 0.5] as [number, number],
  ballSpeed: null,
  teams: TEAMS,
  myTeam: 0,
  showCenterClear: true,
};

describe('MomentBoard: rarity is derived live from feed/matchGoals — not frozen at creation', () => {
  it('a common goal (no named moment, only 1 in history) opens WITHOUT .rare — then a HatTrick badge arriving later (a 2nd feed entry, same wallClock window) PROMOTES the already-open card to .rare', () => {
    const goalItem: FeedItem = { eventType: 'Goal', playerName: 'zeca', team: 0, gameTime: 90, wallClock: 1000, diffAntes: 0, esteveAtras: false, leverage: 1.4 };
    const history: LastGoal[] = [{ playerName: 'zeca', team: 0, speedKmh: null, shotFrom: null, impact: null, wallClock: 1000 }];

    mount({ ...BASE, feed: [goalItem], matchGoals: history });
    expect(el.querySelector('.moment')).not.toBeNull();
    expect(el.querySelector('.moment.rare')).toBeNull();

    // the HatTrick companion event lands ~500ms later, well inside
    // goalBadges' ±3s correlation window — same feed array shape a real WS
    // tick delivers (newest first).
    const hatTrickItem: FeedItem = { eventType: 'HatTrick', playerName: 'zeca', team: 0, gameTime: 90, wallClock: 1500 };
    rerender({ ...BASE, feed: [hatTrickItem, goalItem], matchGoals: history });

    expect(el.querySelector('.moment.rare'), 'the already-open Goal moment must react to the late badge, not stay frozen at its creation-time rarity').not.toBeNull();
    expect(el.querySelector('.moment-who')?.textContent).toBe('zeca'); // still the SAME moment, not a new one for HatTrick
  });

  it("the promotion also EXTENDS the card's own countdown (5s common → 8s rare), using the SAME creation instant as the anchor — not a fresh 8s from the moment the badge landed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0); // fixed epoch — every subsequent step advances via advanceTimersByTime only

    const goalItem: FeedItem = { eventType: 'Goal', playerName: 'zeca', team: 0, gameTime: 90, wallClock: 1000, diffAntes: 0, esteveAtras: false, leverage: 1.4 };
    const history: LastGoal[] = [{ playerName: 'zeca', team: 0, speedKmh: null, shotFrom: null, impact: null, wallClock: 1000 }];
    mount({ ...BASE, feed: [goalItem], matchGoals: history }); // moment.at = 0

    // t=4000: still short of the OLD 5s (common) deadline — promote to rare now.
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    const hatTrickItem: FeedItem = { eventType: 'HatTrick', playerName: 'zeca', team: 0, gameTime: 90, wallClock: 1500 };
    rerender({ ...BASE, feed: [hatTrickItem, goalItem], matchGoals: history });
    expect(el.querySelector('.moment.rare')).not.toBeNull();

    // t=6000: past the common 5s window, still inside the rare 8s one
    // (anchored at moment.at=0, not at t=4000 when the badge landed). Still
    // on screen = the extension took effect from the ORIGINAL creation instant.
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(el.querySelector('.moment'), 'promoting to rare must extend the countdown from the SAME creation instant, not just its visual class').not.toBeNull();

    // t=8100: past the rare 8s window too. Now it expires.
    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(el.querySelector('.moment')).toBeNull();
  });

  // The feed item and the LastGoal are stamped by
  // two separate Date.now() calls on the server, so the board must still find
  // the record when the two timestamps differ by a millisecond or more.
  it.each([1, 15])('a personal record on the LastGoal still makes the card .rare when its wallClock is %i ms off the FeedItem', (skew) => {
    const goalItem: FeedItem = { eventType: 'Goal', playerName: 'zeca', team: 0, gameTime: 90, wallClock: 1000 + skew, diffAntes: 0, esteveAtras: false, leverage: 1.4 };
    const history: LastGoal[] = [{ playerName: 'zeca', team: 0, speedKmh: null, shotFrom: null, impact: null, wallClock: 1000, speedRecord: true }];
    mount({ ...BASE, feed: [goalItem], matchGoals: history });
    expect(el.querySelector('.moment.rare')).not.toBeNull();
  });

  // Badges and the assist were derived ONLY from the 12-entry
  // feed, so once the companion events scrolled out with the card still open,
  // the rarity (and the assist line) dropped.
  it('companion events scrolling out of the capped feed with the card open do not demote it nor drop the assist line', () => {
    const goalItem: FeedItem = { eventType: 'Goal', playerName: 'zeca', team: 0, gameTime: 90, wallClock: 1000, diffAntes: 0, esteveAtras: false, leverage: 1.4 };
    const history: LastGoal[] = [{ playerName: 'zeca', team: 0, speedKmh: null, shotFrom: null, impact: null, wallClock: 1000 }];
    mount({ ...BASE, feed: [goalItem], matchGoals: history });
    const hatTrick: FeedItem = { eventType: 'HatTrick', playerName: 'zeca', team: 0, gameTime: 90, wallClock: 1500 };
    const assist: FeedItem = { eventType: 'Assist', playerName: 'kaique', team: 0, gameTime: 90, wallClock: 1200 };
    rerender({ ...BASE, feed: [hatTrick, assist, goalItem], matchGoals: history });
    expect(el.querySelector('.moment.rare')).not.toBeNull();
    expect(el.querySelector('.moment-assist')?.textContent).toContain('kaique');

    // 12 unrelated, card-less events push everything (goal included) out of the feed
    const flood: FeedItem[] = Array.from({ length: 12 }, (_, i) => ({ eventType: 'Shot', playerName: 'kaique', team: 1, gameTime: 100 + i, wallClock: 900_000 + i }));
    rerender({ ...BASE, feed: flood, matchGoals: history });
    expect(el.querySelector('.moment-who')?.textContent).toBe('zeca'); // same card still open
    expect(el.querySelector('.moment.rare'), 'rarity from a badge must survive the badge leaving the feed').not.toBeNull();
    expect(el.querySelector('.moment-assist')?.textContent).toContain('kaique');
    expect(el.querySelector('.flavor-badge')).not.toBeNull();
  });

  // Consumer-level test for the bug where the hat-trick count was read from the
  // CAPPED feed instead of matchGoals.
  it('4th goal with a feed that only still holds 3 goals of the scorer is NOT a hat-trick (count comes from matchGoals, not the capped feed)', () => {
    const g = (wallClock: number): FeedItem => ({ eventType: 'Goal', playerName: 'zeca', team: 0, gameTime: 90, wallClock });
    const history: LastGoal[] = [1000, 2000, 3000, 4000].map((wallClock) => ({ playerName: 'zeca', team: 0, speedKmh: null, shotFrom: null, impact: null, wallClock }));
    mount({ ...BASE, feed: [g(4000), g(3000), g(2000)], matchGoals: history });
    expect(el.querySelector('.moment')).not.toBeNull();
    expect(el.querySelector('.moment.rare')).toBeNull();
  });
});
