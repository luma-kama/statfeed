// web/src/hud/goalCard.ts
// Pure logic for the "Carta do lance" (GoalReplay.tsx): the rarity rule,
// the per-language ordinal, and the career ribbon's number — the 3 pieces tested
// in isolation.
// No React, no DOM: independently testable (goalCard.test.ts).
import type { CareerGoalMoments } from '../../../shared/dto.js';
import { momentoDoGol } from './goalMoment';
import type { FeedItem, LastGoal } from './state';

/**
 * The NAMED moments that count as rare. With real numbers (a real database
 * copy, 826 goals: botou-na-frente 191, empatou 149, virada 81, OT 21, clutch 9,
 * estouro 2), the mock's original "leverage >= 1.3" gate made "botou na frente"/
 * "empatou" clear the bar almost every time — ~55% of goals would go foil,
 * swallowing the signal, and a goal with NO moment at all but a stray
 * leverage>=1.3 turned rare for no reason visible on the card. Fixed set
 * instead: ~14% of real goals + hat-trick/personal record.
 */
const RARE_MOMENTS = new Set(['momentoVirada', 'evOvertimeGoal', 'momentoNoEstouro', 'momentoClutch']);

export interface RareGoalInput {
  /** the SAME chave momentoDoGol/the moment stat cell already use — `null` when
   *  the goal has no named moment (below goalMoment.ts's own LEVERAGE_GATE, or
   *  matching no branch). Never raw leverage: the rarity rule reads the NAMED
   *  moment, single source with what the card already shows. */
  momentChave: string | null;
  hatTrick?: boolean;
  speedRecord?: boolean;
  distRecord?: boolean;
}

/** Rarity rule for the card's frame: foil (`--foil-rare`) when true, the team
 *  frame (`--frame-team`) otherwise. */
export function isRareGoal({ momentChave, hatTrick, speedRecord, distRecord }: RareGoalInput): boolean {
  return (momentChave !== null && RARE_MOMENTS.has(momentChave)) || !!hatTrick || !!speedRecord || !!distRecord;
}

/**
 * Assembles `isRareGoal`'s `hatTrick`/`speedRecord`/`distRecord` from the
 * FULL match goal history — the shared computation the Carta do lance
 * (GoalReplay.tsx) and the live moment board (MomentBoard.tsx) BOTH call, so
 * the two consumers can never diverge on what counts as a hat-trick or a
 * personal record for the SAME goal. Deriving these from `feed`, capped at 12
 * items (state.ts), would fail: once a match ran long enough to drop the
 * scorer's 1st goal off the feed, the 4th goal would read as a hat-trick and the
 * 3rd could lose it; `speedRecord`/`distRecord` would be omitted outright, since
 * `feed` (`FeedItem`) never carries them at all — only `LastGoal` does, and it
 * arrives on the FIRST event for the goal (server/src/recorder.ts), not with the
 * echo.
 *
 * `history` (`state.matchGoals`, uncapped) is authoritative — it already
 * includes the goal being judged as one of its own entries (same contract
 * GoalReplay.tsx's own `matchGoalCount` already relied on). `badges` stays
 * feed-derived on purpose: a flavor badge (e.g. "HatTrick") correlates to a
 * goal within a few SECONDS of it (correlation.ts's own window), so it's
 * never at risk of falling off the 12-item cap regardless of match length —
 * unlike counting goals across the WHOLE match.
 */
export function goalRarityContext(
  current: { playerName: string | null; wallClock: number },
  history: LastGoal[],
  badges: string[],
): Pick<RareGoalInput, 'hatTrick' | 'speedRecord' | 'distRecord'> {
  const byScorer = history.filter((g) => g.playerName === current.playerName);
  const atual = findGoalEntry(current, byScorer);
  // The hat-trick is judged AT the queried goal: the scorer's goals up to and
  // including it. Counting the whole history made the 2nd goal read as a
  // hat-trick whenever 3 were already in. With no matching
  // entry the history is all we have, so it falls back to the full count.
  const matchGoalCount = atual ? byScorer.filter((g) => g.wallClock <= atual.wallClock).length : byScorer.length;
  return {
    hatTrick: matchGoalCount === 3 || badges.includes('HatTrick'),
    speedRecord: atual?.speedRecord,
    distRecord: atual?.distRecord,
  };
}

/**
 * How far apart the feed item's and the LastGoal's `wallClock` may be and still
 * be the SAME goal. The server stamps them from two separate `Date.now()` calls
 * (recorder.ts), so they are equal only by luck — a millisecond or two apart is
 * normal. Two goals by one scorer are never this close (a replay plus a
 * kickoff separate them by many seconds), so the window cannot confuse them.
 */
export const GOAL_MATCH_WINDOW_MS = 2000;

/**
 * The `history` entry (already filtered to the scorer) that IS `current`: an
 * exact `wallClock` wins; otherwise the NEAREST entry inside
 * GOAL_MATCH_WINDOW_MS; on an equal distance the LATER entry wins (deterministic).
 * No entry inside the window means "not found" — never the nearest far one.
 */
function findGoalEntry(current: { wallClock: number }, byScorer: LastGoal[]): LastGoal | undefined {
  let best: LastGoal | undefined;
  let bestDist = Infinity;
  for (const g of byScorer) {
    const dist = Math.abs(g.wallClock - current.wallClock);
    if (dist > GOAL_MATCH_WINDOW_MS) continue;
    if (dist < bestDist || (dist === bestDist && best !== undefined && g.wallClock > best.wallClock)) {
      best = g;
      bestDist = dist;
    }
  }
  return best;
}

// English's suffix depends on the number (1st/2nd/3rd/11th…) and French's on
// whether it's exactly 1 (1er/2e) — both resolved via Intl.PluralRules' ORDINAL
// category, never a `lang === 'en'` branch. Every other language reads as a fixed
// wrapper around "{n}" (i18n key `cartaOrdinalGenerico`, one per language) — the
// category never varies for them (CLDR has no ordinal plural rule beyond "other"
// for pt-BR/es/de/it/ru/ja/zh, and he/ar spell it out as "number {n}" on purpose,
// same call already made for `momentoContagem`, see he/ar hud.ts).
const ORDINAL_SUFFIX: Record<string, Partial<Record<Intl.LDMLPluralRule, string>>> = {
  en: { one: 'st', two: 'nd', few: 'rd', other: 'th' },
  fr: { one: 'er', other: 'e' },
};

/** The ribbon's big number ("12º"/"12th"/"12."/"第12"…). `t` is the caller's
 *  `useT().t` — this stays a pure function by taking it as a parameter instead of
 *  importing the i18n engine's React context. */
export function ordinalDaCarreira(lang: string, n: number, t: (chave: string) => string): string {
  const suffixes = ORDINAL_SUFFIX[lang];
  if (suffixes) {
    const categoria = new Intl.PluralRules(lang, { type: 'ordinal' }).select(n);
    return `${n}${suffixes[categoria] ?? suffixes.other ?? ''}`;
  }
  return t('cartaOrdinalGenerico').replace('{n}', String(n));
}

/** Shrink-to-fit ratio for the nick (one line, never wraps): `disponivel`/
 *  `medido` is the raw overflow ratio the component measures in the DOM
 *  (clientWidth/scrollWidth) — this function only does the math, floors at `piso`
 *  and stops (CSS's `text-overflow: ellipsis` takes over below the floor, the
 *  component never has to decide that part itself). */
export function nickFitScale(disponivel: number, medido: number, piso = 0.5): number {
  if (medido <= 0 || disponivel <= 0) return 1;
  const razao = disponivel / medido;
  if (razao >= 1) return 1;
  return Math.max(piso, razao * 0.98);
}

export interface CareerRibbonInput {
  isMe: boolean;
  momentChave: string | null;
  history: LastGoal[];
  feed: FeedItem[];
  current: LastGoal;
  /** 'all'-window total from /api/hud/summary; `null` before the 1st fetch (or
   *  in the vitrine's frozen data if it ever omits it) — the fallback treats it
   *  like 0, same discipline as MatchOdometer. */
  careerTotalAll: number | null;
  /** The optional contract (shared/dto.ts) — absent on an old server or
   *  before the field exists at all. */
  career?: CareerGoalMoments;
}

export interface CareerRibbonResult {
  n: number;
  /** i18n key for line 1 — the ribbon's OWN key (ribbonTipoChave below), a
   *  self-contained noun phrase ("GOL DE VIRADA"), never the live moment
   *  badge's short label reused raw (an ordinal + the raw "BOTOU NA FRENTE" label
   *  + "of the career" doesn't read as a sentence in pt, and "TAKES THE
   *  LEAD of the career" doesn't in en either). `null` = the generic "Gol"
   *  fallback (`cartaGolGenerico`). */
  tipoChave: string | null;
  linha2: 'cartaLinha2Carreira' | 'cartaLinha2Partida';
}

/**
 * momentoDoGol's chave (the live badge's short word/phrase, e.g. "BOTOU NA
 * FRENTE") isn't grammatical as the ribbon's line 1 on its own — the ribbon
 * needs a full noun phrase (the pt-BR "goal that put the team ahead"). Own key per moment,
 * one per language — never string-concatenated from the
 * chip's label (word order/agreement varies too much across the 11 languages
 * for that to hold up, same reasoning as momentoContagem's {rotulo} template).
 */
const RIBBON_TIPO_KEY: Record<string, string> = {
  momentoVirada: 'cartaFaixaVirada',
  momentoBotouNaFrente: 'cartaFaixaBotouNaFrente',
  momentoEmpatou: 'cartaFaixaEmpatou',
  momentoNoEstouro: 'cartaFaixaNoEstouro',
  momentoClutch: 'cartaFaixaClutch',
  evOvertimeGoal: 'cartaFaixaOvertime',
};

/** The ribbon's line-1 i18n key for a given momentoDoGol chave — `null` (no
 *  moment, or an unmapped chave) falls back to the generic "Gol". */
export function ribbonTipoChave(momentChave: string | null): string | null {
  return momentChave ? (RIBBON_TIPO_KEY[momentChave] ?? null) : null;
}

/**
 * The 3rd stat CELL's caption is a ONE-WORD label ("VIRADA"), never the full
 * sentence: the full comeback-goal phrase wraps to 2 lines in the
 * narrow cell (the full phrase belongs on the ribbon, which has the room).
 * `momentoClutch`/`otLabel` are already one word ("CLUTCH"/"OT") — reused
 * as-is, no duplicate key.
 */
const CELL_TIPO_KEY: Record<string, string> = {
  momentoVirada: 'cartaCelulaVirada',
  momentoBotouNaFrente: 'cartaCelulaBotouNaFrente',
  momentoEmpatou: 'cartaCelulaEmpatou',
  momentoNoEstouro: 'cartaCelulaNoEstouro',
  momentoClutch: 'momentoClutch',
  evOvertimeGoal: 'otLabel',
};

/** The moment stat cell's caption i18n key — falls back to the chave itself
 *  (never crashes) if somehow unmapped. */
export function cellTipoChave(momentChave: string): string {
  return CELL_TIPO_KEY[momentChave] ?? momentChave;
}

/** How many of THIS player's goals in `history`, strictly before `current`,
 *  share `momentChave` — reconstructed from `feed`'s own Goal item per past goal
 *  (matched by name + wallClock). A goal whose Goal item fell off `feed`'s cap, or
 *  that predates the moment fields, just doesn't count — undercounts, never
 *  invents. +1 for the current goal itself. */
export function matchMomentCountUpTo(feed: FeedItem[], history: LastGoal[], current: LastGoal, momentChave: string): number {
  let count = 1;
  for (const g of history) {
    if (g.wallClock === current.wallClock || g.wallClock > current.wallClock) continue;
    if (g.playerName !== current.playerName) continue;
    const item = feed.find((f) => f.eventType === 'Goal' && f.playerName === g.playerName && f.wallClock === g.wallClock);
    if (!item) continue;
    const m = momentoDoGol({ diffAntes: item.diffAntes, gameTime: item.gameTime, overtime: item.overtime, esteveAtras: item.esteveAtras, leverage: item.leverage });
    if (m?.chave === momentChave) count++;
  }
  return count;
}

/**
 * The ribbon's ordinal + which 2 lines of text go with it. Contract (bottom band):
 *  - opponent's goal → count of THEIR goals in this match ("Nº GOL NA PARTIDA").
 *  - my goal, the per-moment field present and this goal HAS a moment →
 *    the career count for THAT moment (ordinal + "<MOMENT> goal of the career"). A
 *    moment key ABSENT from `byMoment` means ZERO, not "fall back to the
 *    generic total" — the server only writes an
 *    entry once it has counted at least 1; the 1st goal of any given moment in
 *    a career is exactly the case where the key doesn't exist yet.
 *  - my goal otherwise (field absent, or this goal has no moment at all) →
 *    the 'all' window total + this match's own count so far (ordinal + "goal of the
 *    career", the fallback that already exists today).
 */
export function careerRibbon(input: CareerRibbonInput): CareerRibbonResult {
  const { isMe, momentChave, history, feed, current, careerTotalAll, career } = input;
  const golsNaPartida = history.filter((g) => g.playerName === current.playerName).length;
  if (!isMe) {
    return { n: golsNaPartida, tipoChave: null, linha2: 'cartaLinha2Partida' };
  }
  if (career && momentChave) {
    const n = (career.byMoment[momentChave] ?? 0) + matchMomentCountUpTo(feed, history, current, momentChave);
    return { n, tipoChave: ribbonTipoChave(momentChave), linha2: 'cartaLinha2Carreira' };
  }
  return { n: (careerTotalAll ?? 0) + golsNaPartida, tipoChave: null, linha2: 'cartaLinha2Carreira' };
}
