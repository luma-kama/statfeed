// web/src/hud/tournament.ts
// Simulated Tournament on the HUD. Pure logic: no fetch/WS here — that's
// useTournament (Tournament.tsx), same pattern as overlayWidgets.ts vs.
// use*.ts. Golden rule: "turn the tournament off → every displayed number
// stays identical" — this module only CONSUMES the payload from
// GET /api/tournament (server/src/tournament.ts, TournamentView) and from the
// one-off `tournament-advance` WS event; it never derives/invents a new number.
//
// Types mirror server/src/tournament.ts BY VALUE — web doesn't import
// server/src through the bundle (a different tradeoff than shared/dto.ts: that
// one is a contract used on both sides via a relative import; here the only
// consumer is the HUD, so a local copy is simpler than promoting it to
// shared/ with no second consumer. Rare change, both sides have tests). See
// server/src/tournament.ts for the source-of-truth contract.

export type RoundId = 'R1' | 'R2' | 'QF' | 'SF' | 'F';
export type TournamentStatus = 'em_andamento' | 'campeao' | 'eliminado' | 'expirada';
export type TournamentRunStatus = TournamentStatus | 'abandonada' | 'nenhuma';
export type TournamentEvent = 'none' | 'advance' | 'segunda_chance' | 'eliminado' | 'campeao';

export interface TournamentView {
  status: TournamentRunStatus;
  round: RoundId | null;
  seriesScore: { mine: number; theirs: number } | null;
  gamesPlayed: number | null;
  usedSecondChance: boolean;
  startedAt: string | null;
  closedAt: string | null;
  finalOpponent: string[] | null;
  lastEvent: TournamentEvent;
}

/** Payload of the one-off `tournament-advance` WS event (server/src/recorder.ts,
 *  emitted right after endMatch — the same pattern as emit('goal');
 *  server/src/tournament.ts#advanceSignal already filters out
 *  `event: 'none'` before emitting). */
export interface TournamentAdvanceMsg {
  round: RoundId;
  seriesScore: { mine: number; theirs: number };
  status: TournamentStatus;
  event: TournamentEvent;
}

// Same order as server/src/tournament.ts#DEFAULT_RULESET (array literal,
// YAGNI — only abstract into a framework on the 2nd real use case).
export const ROUND_ORDER: RoundId[] = ['R1', 'R2', 'QF', 'SF', 'F'];
export const ROUND_MD3: Record<RoundId, boolean> = { R1: false, R2: false, QF: false, SF: true, F: true };

// Declared ceiling ("champion: 4-6s take-over... ceiling declared as a
// constant"). One single constant for the 3 intensities — no separate ceiling
// is needed for the band/eliminated cases, and reusing the same value avoids
// a second magic number for no reason (ponytail).
export const TOURNAMENT_SCENE_MS = 5000;

/** Every screen can hide the tournament when there's no run to show —
 *  'nenhuma' (never started) and 'expirada' (died quietly, "no ceremony, no
 *  mourning, no warning") are both left out. */
export function tournamentVisible(view: TournamentView | null): boolean {
  return view !== null && view.status !== 'nenhuma' && view.status !== 'expirada';
}

export type SlotState = 'passed' | 'current' | 'hollow';
export interface TournamentSlot { round: RoundId; state: SlotState }

/**
 * Title path: an R1→F column with the current slot lit up and future slots
 * HOLLOW ("the hollow bracket slot IS the stamp" — hollow = hasn't happened).
 * Only an OPEN run has `round` — server/src/tournament.ts#state deliberately
 * returns `round: null` for a closed run (closure is a frozen record, no
 * longer a fold). Closed runs use `tournamentClosure` below.
 *
 * DATA GAP (recorded, not invented): GET /api/tournament doesn't expose the
 * opponent for each round ALREADY played — only `finalOpponent` (the
 * opponent's name from the LAST match, recorded at closure). The path below
 * shows past slots as "won" with no opponent name because the data isn't in
 * the route today; a future extension (out of scope here, server/src) could
 * return a `path: { round, opponent }[]` computed from
 * loadTournamentMatches+opponentNames for each round, not just the last one.
 */
export function tournamentPath(view: TournamentView): TournamentSlot[] {
  if (view.round === null) return [];
  const idx = ROUND_ORDER.indexOf(view.round);
  return ROUND_ORDER.map((round, i) => ({
    round,
    state: i < idx ? 'passed' : i === idx ? 'current' : 'hollow',
  }));
}

export interface TournamentClosure {
  status: 'campeao' | 'eliminado' | 'abandonada';
  gamesPlayed: number | null;
  finalOpponent: string[] | null;
}

/** Closure record: only the 3 terminal statuses that really close the run —
 *  'expirada' dies quietly (tournamentVisible already hides it) and
 *  'em_andamento'/'nenhuma' have nothing to record yet. */
export function tournamentClosure(view: TournamentView): TournamentClosure | null {
  if (view.status !== 'campeao' && view.status !== 'eliminado' && view.status !== 'abandonada') return null;
  return { status: view.status, gamesPlayed: view.gamesPlayed, finalOpponent: view.finalOpponent };
}

/** Intro round marquee ("SEMIFINAL · GAME 2" — intro only, never stinger; the
 *  caller decides that, this is just the text logic). `gameNumber` only
 *  exists in MD3 rounds (SF/F) — single-game rounds (R1/R2/QF) have no
 *  "game N" to show (it's always game 1). */
export function tournamentLetreiro(view: TournamentView): { round: RoundId; gameNumber: number | null } | null {
  if (view.status !== 'em_andamento' || view.round === null || view.seriesScore === null) return null;
  const gameNumber = ROUND_MD3[view.round] ? view.seriesScore.mine + view.seriesScore.theirs + 1 : null;
  return { round: view.round, gameNumber };
}

/** The 3 intensities of the advance scene: 'faixa' (regular advance or second
 *  chance), 'eliminado' (plain) or 'campeao' (golden take-over). `null` when
 *  the event calls for no scene at all — should never arrive from the server
 *  (advanceSignal already filters 'none'), but the frontend doesn't trust it
 *  blindly. */
export type TournamentIntensity = 'faixa' | 'eliminado' | 'campeao';
export function tournamentIntensity(msg: TournamentAdvanceMsg): TournamentIntensity | null {
  if (msg.event === 'advance' || msg.event === 'segunda_chance') return 'faixa';
  if (msg.event === 'eliminado') return 'eliminado';
  if (msg.event === 'campeao') return 'campeao';
  return null;
}
