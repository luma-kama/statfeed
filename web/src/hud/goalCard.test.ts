// web/src/hud/goalCard.test.ts
// Unit coverage for the 3 pure pieces tested in isolation: the rarity
// rule, the ordinal/fallback of the career ribbon, and the nick shrink math.
import { describe, expect, it } from 'vitest';
import { careerRibbon, cellTipoChave, goalRarityContext, isRareGoal, matchMomentCountUpTo, nickFitScale, ordinalDaCarreira, ribbonTipoChave } from './goalCard';
import type { FeedItem, LastGoal } from './state';

const t = (chave: string) => `[[${chave}]]`; // stand-in translate: proves the KEY, not real text

// The ribbon's line 1 needs its OWN key per
// moment — momentoDoGol's chave (the live badge's short label) isn't
// grammatical reused raw (an ordinal + "took the lead" + "of the career").
describe('ribbonTipoChave', () => {
  it('maps every rare-eligible AND common-eligible moment to its own ribbon key', () => {
    expect(ribbonTipoChave('momentoVirada')).toBe('cartaFaixaVirada');
    expect(ribbonTipoChave('momentoBotouNaFrente')).toBe('cartaFaixaBotouNaFrente');
    expect(ribbonTipoChave('momentoEmpatou')).toBe('cartaFaixaEmpatou');
    expect(ribbonTipoChave('momentoNoEstouro')).toBe('cartaFaixaNoEstouro');
    expect(ribbonTipoChave('momentoClutch')).toBe('cartaFaixaClutch');
    expect(ribbonTipoChave('evOvertimeGoal')).toBe('cartaFaixaOvertime');
  });
  it('no moment (null) or an unknown chave: null (the caller falls back to the generic "Gol")', () => {
    expect(ribbonTipoChave(null)).toBeNull();
    expect(ribbonTipoChave('algumaChaveDesconhecida')).toBeNull();
  });
});

// The stat CELL's caption is a one-word label —
// the full sentence (ribbonTipoChave) wraps to 2 lines in the narrow cell.
describe('cellTipoChave', () => {
  it('one-word cell key per moment', () => {
    expect(cellTipoChave('momentoVirada')).toBe('cartaCelulaVirada');
    expect(cellTipoChave('momentoBotouNaFrente')).toBe('cartaCelulaBotouNaFrente');
    expect(cellTipoChave('momentoEmpatou')).toBe('cartaCelulaEmpatou');
    expect(cellTipoChave('momentoNoEstouro')).toBe('cartaCelulaNoEstouro');
  });
  it('clutch/overtime reuse ALREADY-short existing keys, no duplicate string', () => {
    expect(cellTipoChave('momentoClutch')).toBe('momentoClutch');
    expect(cellTipoChave('evOvertimeGoal')).toBe('otLabel');
  });
  it('unmapped chave: returns the chave itself, never crashes', () => {
    expect(cellTipoChave('algumaChaveDesconhecida')).toBe('algumaChaveDesconhecida');
  });
});

// Rarity comes from the NAMED moment (or hat-trick/record), never raw leverage. With
// real numbers (a copy of a real database, 826 goals: botou-na-frente 191, empatou 149,
// virada 81, OT 21, clutch 9, estouro 2), a leverage>=1.3 gate made ~55% of
// goals foil — "botou na frente"/"empatou" clear 1.3 almost every time, and a
// goal with NO moment at all but a stray leverage>=1.3 turned rare for no
// visible reason. Fixed set: virada/OT/estouro/clutch (~14% of real goals) +
// hat-trick/record.
describe('isRareGoal', () => {
  it('rare moments: virada, overtime, no estouro, clutch', () => {
    expect(isRareGoal({ momentChave: 'momentoVirada' })).toBe(true);
    expect(isRareGoal({ momentChave: 'evOvertimeGoal' })).toBe(true);
    expect(isRareGoal({ momentChave: 'momentoNoEstouro' })).toBe(true);
    expect(isRareGoal({ momentChave: 'momentoClutch' })).toBe(true);
  });
  it('NOT rare: "botou na frente" and "empatou" — real numbers show these as the vast majority of goals, would swallow the signal', () => {
    expect(isRareGoal({ momentChave: 'momentoBotouNaFrente' })).toBe(false);
    expect(isRareGoal({ momentChave: 'momentoEmpatou' })).toBe(false);
  });
  it('hat trick or a personal record is rare regardless of the moment (even no moment at all)', () => {
    expect(isRareGoal({ momentChave: null, hatTrick: true })).toBe(true);
    expect(isRareGoal({ momentChave: 'momentoEmpatou', speedRecord: true })).toBe(true);
    expect(isRareGoal({ momentChave: null, distRecord: true })).toBe(true);
  });
  it('no moment, no flags: common', () => {
    expect(isRareGoal({ momentChave: null })).toBe(false);
  });
});

describe('goalRarityContext — the shared input builder GoalReplay.tsx and MomentBoard.tsx BOTH call', () => {
  const lastGoal = (over: Partial<LastGoal> & { playerName: string; wallClock: number }): LastGoal => ({
    team: 0,
    speedKmh: null,
    shotFrom: null,
    impact: null,
    ...over,
  });

  it('hatTrick: true exactly on the 3rd goal by that player in the FULL history, never before or after', () => {
    const twoGoals = [lastGoal({ playerName: 'zeca', wallClock: 1000 }), lastGoal({ playerName: 'zeca', wallClock: 2000 })];
    expect(goalRarityContext({ playerName: 'zeca', wallClock: 2000 }, twoGoals, []).hatTrick).toBe(false);
    const threeGoals = [...twoGoals, lastGoal({ playerName: 'zeca', wallClock: 3000 })];
    expect(goalRarityContext({ playerName: 'zeca', wallClock: 3000 }, threeGoals, []).hatTrick).toBe(true);
    const fourGoals = [...threeGoals, lastGoal({ playerName: 'zeca', wallClock: 4000 })];
    expect(goalRarityContext({ playerName: 'zeca', wallClock: 4000 }, fourGoals, []).hatTrick).toBe(false); // exactly 3, not "3 or more"
  });

  it('hatTrick: true via the HatTrick badge alone, independent of the count', () => {
    const oneGoal = [lastGoal({ playerName: 'zeca', wallClock: 1000 })];
    expect(goalRarityContext({ playerName: 'zeca', wallClock: 1000 }, oneGoal, ['HatTrick']).hatTrick).toBe(true);
  });

  it('speedRecord/distRecord come from the history entry matching THIS goal (same playerName + wallClock), not any entry for that player', () => {
    const history = [lastGoal({ playerName: 'zeca', wallClock: 1000, speedRecord: true }), lastGoal({ playerName: 'zeca', wallClock: 2000 })];
    expect(goalRarityContext({ playerName: 'zeca', wallClock: 1000 }, history, []).speedRecord).toBe(true);
    expect(goalRarityContext({ playerName: 'zeca', wallClock: 2000 }, history, []).speedRecord).toBeUndefined();
    expect(goalRarityContext({ playerName: 'zeca', wallClock: 2000 }, history, []).distRecord).toBeUndefined();
  });

  it('no matching entry at all (current goal not found in history): hatTrick/records fall back to false/undefined, never throws', () => {
    const result = goalRarityContext({ playerName: 'zeca', wallClock: 9999 }, [], []);
    expect(result.hatTrick).toBe(false);
    expect(result.speedRecord).toBeUndefined();
    expect(result.distRecord).toBeUndefined();
  });

  // The server stamps the feed item and the
  // LastGoal from two separate Date.now() calls, so the same goal can differ by
  // a millisecond or more between the two. The correlation must not need
  // an identical timestamp.
  it.each([1, 15])('finds the record when the FeedItem timestamp is %i ms off the LastGoal timestamp', (skew) => {
    const history = [lastGoal({ playerName: 'zeca', wallClock: 50_000, speedRecord: true, distRecord: true })];
    const r = goalRarityContext({ playerName: 'zeca', wallClock: 50_000 + skew }, history, []);
    expect(r.speedRecord).toBe(true);
    expect(r.distRecord).toBe(true);
    // and the other direction (feed stamped BEFORE the LastGoal)
    const r2 = goalRarityContext({ playerName: 'zeca', wallClock: 50_000 - skew }, history, []);
    expect(r2.speedRecord).toBe(true);
  });

  it('two goals by the same scorer in sequence never swap records, even with a skewed timestamp', () => {
    const history = [
      lastGoal({ playerName: 'zeca', wallClock: 50_000, speedRecord: true }),
      lastGoal({ playerName: 'zeca', wallClock: 80_000, distRecord: true }),
    ];
    const first = goalRarityContext({ playerName: 'zeca', wallClock: 50_007 }, history, []);
    expect(first.speedRecord).toBe(true);
    expect(first.distRecord).toBeUndefined();
    const second = goalRarityContext({ playerName: 'zeca', wallClock: 80_003 }, history, []);
    expect(second.speedRecord).toBeUndefined();
    expect(second.distRecord).toBe(true);
  });

  it('tie-break: when two same-scorer entries are within the window, the NEAREST one wins; an exact match always wins', () => {
    const history = [
      lastGoal({ playerName: 'zeca', wallClock: 10_000, speedRecord: true }),
      lastGoal({ playerName: 'zeca', wallClock: 10_900, distRecord: true }),
    ];
    const r = goalRarityContext({ playerName: 'zeca', wallClock: 10_800 }, history, []);
    expect(r.distRecord).toBe(true);
    expect(r.speedRecord).toBeUndefined();
    const exact = goalRarityContext({ playerName: 'zeca', wallClock: 10_000 }, history, []);
    expect(exact.speedRecord).toBe(true);
  });

  it('never borrows a record from a different scorer, nor from a goal far outside the window', () => {
    const history = [lastGoal({ playerName: 'maria', wallClock: 50_000, speedRecord: true }), lastGoal({ playerName: 'zeca', wallClock: 20_000, speedRecord: true })];
    expect(goalRarityContext({ playerName: 'zeca', wallClock: 50_001 }, history, []).speedRecord).toBeUndefined();
  });

  it('zero state: first goal of the session, empty history, does not break', () => {
    expect(goalRarityContext({ playerName: null, wallClock: 1 }, [], [])).toEqual({ hatTrick: false, speedRecord: undefined, distRecord: undefined });
  });

  // Regression: the count used the WHOLE history, so asking about the 2nd
  // goal while 3 are already in history read as a hat-trick.
  it('hatTrick is judged at the queried goal: its 2nd goal is not a hat-trick even when 3 are in the history', () => {
    const history = [1000, 2000, 3000].map((wallClock) => lastGoal({ playerName: 'zeca', wallClock }));
    expect(goalRarityContext({ playerName: 'zeca', wallClock: 2000 }, history, []).hatTrick).toBe(false);
    expect(goalRarityContext({ playerName: 'zeca', wallClock: 3000 }, history, []).hatTrick).toBe(true);
    expect(goalRarityContext({ playerName: 'zeca', wallClock: 3004 }, history, []).hatTrick).toBe(true);
  });
});

describe('ordinalDaCarreira', () => {
  it('English: real ordinal suffix (1st/2nd/3rd/11th/12th/21st)', () => {
    expect(ordinalDaCarreira('en', 1, t)).toBe('1st');
    expect(ordinalDaCarreira('en', 2, t)).toBe('2nd');
    expect(ordinalDaCarreira('en', 3, t)).toBe('3rd');
    expect(ordinalDaCarreira('en', 11, t)).toBe('11th'); // irregular teens
    expect(ordinalDaCarreira('en', 12, t)).toBe('12th');
    expect(ordinalDaCarreira('en', 21, t)).toBe('21st');
  });
  it('French: 1er is irregular, the rest is "e" (CLDR ordinal one/other)', () => {
    expect(ordinalDaCarreira('fr', 1, t)).toBe('1er');
    expect(ordinalDaCarreira('fr', 2, t)).toBe('2e');
    expect(ordinalDaCarreira('fr', 12, t)).toBe('12e');
  });
  it('every other language uses the dictionary key with {n} substituted — never a lang==="en" branch', () => {
    for (const lang of ['pt-BR', 'es', 'de', 'it', 'ru', 'ja', 'zh', 'he', 'ar']) {
      expect(ordinalDaCarreira(lang, 12, t)).toBe('[[cartaOrdinalGenerico]]'.replace('cartaOrdinalGenerico', 'cartaOrdinalGenerico'));
    }
    // the substitution itself, proven against a real template (not the stand-in t())
    const real = (chave: string) => (chave === 'cartaOrdinalGenerico' ? '{n}º' : chave);
    expect(ordinalDaCarreira('pt-BR', 12, real)).toBe('12º');
  });
});

describe('nickFitScale', () => {
  it('fits already (disponivel >= medido): scale 1, no shrink', () => {
    expect(nickFitScale(300, 200)).toBe(1);
    expect(nickFitScale(300, 300)).toBe(1);
  });
  it('shrinks proportionally with a 2% margin, above the floor', () => {
    expect(nickFitScale(210, 300)).toBeCloseTo(0.7 * 0.98, 5); // ratio .7 * .98
  });
  it('floors at 0.5 even for extreme overflow', () => {
    expect(nickFitScale(30, 300)).toBe(0.5);
  });
  it('degenerate input (0 width) never divides by zero / returns NaN', () => {
    expect(nickFitScale(0, 300)).toBe(1);
    expect(nickFitScale(300, 0)).toBe(1);
  });
});

const P1: LastGoal = { playerName: 'Vantage', team: 0, speedKmh: 90, shotFrom: null, impact: null, wallClock: 1000 };
const P2: LastGoal = { playerName: 'Vantage', team: 0, speedKmh: 90, shotFrom: null, impact: null, wallClock: 2000 };
const OPP: LastGoal = { playerName: 'Rival', team: 1, speedKmh: 90, shotFrom: null, impact: null, wallClock: 1500 };

function feedGoal(over: Partial<FeedItem> & { playerName: string; wallClock: number }): FeedItem {
  return { eventType: 'Goal', team: 0, gameTime: 100, ...over };
}

describe('matchMomentCountUpTo', () => {
  it('counts only prior SAME-player goals whose OWN feed item shares the moment key, +1 for the current one', () => {
    const feed: FeedItem[] = [
      feedGoal({ playerName: 'Vantage', wallClock: 1000, diffAntes: 0, esteveAtras: true, leverage: 1.5 }), // momentoVirada
    ];
    expect(matchMomentCountUpTo(feed, [P1, P2], P2, 'momentoVirada')).toBe(2); // P1 (virada) + P2 itself
    expect(matchMomentCountUpTo(feed, [P1, P2], P2, 'momentoEmpatou')).toBe(1); // P1 doesn't match this key
  });
  it('a past goal with no matching feed item (fell off the cap) just does not count — never invents', () => {
    expect(matchMomentCountUpTo([], [P1, P2], P2, 'momentoVirada')).toBe(1);
  });
  it('ignores a different scorer entirely', () => {
    const feed: FeedItem[] = [feedGoal({ playerName: 'Rival', wallClock: 1500, diffAntes: 0, esteveAtras: true, leverage: 1.5 })];
    expect(matchMomentCountUpTo(feed, [P1, OPP, P2], P2, 'momentoVirada')).toBe(1); // OPP excluded, only P2 itself
  });
});

describe('careerRibbon', () => {
  it('opponent\'s goal: fallback is the count of THEIR goals in this match ("na partida")', () => {
    const r = careerRibbon({ isMe: false, momentChave: null, history: [P1, OPP], feed: [], current: OPP, careerTotalAll: 999 });
    expect(r).toEqual({ n: 1, tipoChave: null, linha2: 'cartaLinha2Partida' });
  });
  it('my goal, no career field at all: "all" window total + this match\'s own goals so far', () => {
    const r = careerRibbon({ isMe: true, momentChave: 'momentoVirada', history: [P1, P2], feed: [], current: P2, careerTotalAll: 146 });
    expect(r).toEqual({ n: 148, tipoChave: null, linha2: 'cartaLinha2Carreira' }); // 146 + 2 goals this match
  });
  // A missing moment key means the server has counted ZERO of that moment so
  // far — not "fall back to the generic total". Falling back (n: 12) would be
  // a bug: a player's very FIRST comeback goal ever would show the generic
  // career ordinal ("827th career goal") instead of "1st comeback goal" (real numbers from a real database).
  it('my goal, career field present but this MOMENT is missing from it: treated as ZERO for that moment, still the per-moment branch', () => {
    const r = careerRibbon({
      isMe: true, momentChave: 'momentoVirada', history: [P1, P2], feed: [], current: P2, careerTotalAll: 10,
      career: { total: 50, byMoment: { momentoClutch: 3 }, unclassifiable: 0, unclassifiableReasons: [] },
    });
    // 0 (key absent) + 1 (only P2 itself: P1 has no matching feed item to
    // reconstruct its moment from, so matchMomentCountUpTo can't count it)
    expect(r).toEqual({ n: 1, tipoChave: 'cartaFaixaVirada', linha2: 'cartaLinha2Carreira' });
  });
  it('my goal, career field covers this moment: uses the per-moment count, not the "all" total', () => {
    const feed: FeedItem[] = [feedGoal({ playerName: 'Vantage', wallClock: 1000, diffAntes: 0, esteveAtras: true, leverage: 1.5 })];
    const r = careerRibbon({
      isMe: true, momentChave: 'momentoVirada', history: [P1, P2], feed, current: P2, careerTotalAll: 999,
      career: { total: 50, byMoment: { momentoVirada: 11 }, unclassifiable: 0, unclassifiableReasons: [] },
    });
    // 11 (career, before this match) + 2 (P1 and P2 both classify as momentoVirada in THIS match)
    expect(r).toEqual({ n: 13, tipoChave: 'cartaFaixaVirada', linha2: 'cartaLinha2Carreira' });
  });
  it('no momentChave (common goal) never touches the career field, even if present', () => {
    const r = careerRibbon({
      isMe: true, momentChave: null, history: [P1], feed: [], current: P1, careerTotalAll: 5,
      career: { total: 50, byMoment: { momentoVirada: 11 }, unclassifiable: 0, unclassifiableReasons: [] },
    });
    expect(r).toEqual({ n: 6, tipoChave: null, linha2: 'cartaLinha2Carreira' });
  });
});
