// web/src/portal/pages/match/shared.tsx
// Base for the match's three views (Transmissao/Dossie/Cronica): vocabulary
// (i18n via labelDe/pesoDoGol/origemDoGol), building the "plays", and derivations
// all three need. The chronological order already comes correct from the server
// (matchDetail sorts RL's inverted clock); here it just groups what the
// game emits separately.
import type { MatchDetail, TimelineEvent } from '../../api';
import { ownValue } from '../../../../../shared/mask-names.js';
import { t } from '../../../i18n';

/**
 * The game's EventName → dictionary key (match domain).
 * Prefix `mev` (match event vocabulary) — its own namespace since a review
 * finding: the HUD has its OWN `ev*` in hud.ts with deliberately
 * different text (terse badge: "Save"/"Demo" vs. this file's spelled-out prose
 * names for those two events — a per-surface vocabulary rule).
 * The same key name in two domains collided silently in the aggregator's spread.
 * Exported only for the shadow-contract test to read — content
 * untouched, the CENTER/CLEAR identity decision here stays with this module.
 */
export const EV_KEY: Record<string, string> = {
  Goal: 'mevGoal', Shot: 'mevShot', Save: 'mevSave', EpicSave: 'mevEpicSave', Savior: 'mevSavior',
  Assist: 'mevAssist', Demolish: 'mevDemolish', CrossbarHit: 'mevCrossbarHit', HatTrick: 'mevHatTrick',
  AerialGoal: 'mevAerialGoal', OvertimeGoal: 'mevOvertimeGoal', PoolShot: 'mevPoolShot',
  BicycleHit: 'mevBicycleHit', BicycleGoal: 'mevBicycleGoal', FlipReset: 'mevFlipReset',
  LongGoal: 'mevLongGoal', BackwardsGoal: 'mevBackwardsGoal', TurtleGoal: 'mevTurtleGoal',
  Playmaker: 'mevPlaymaker', MVP: 'mevMVP', Win: 'mevWin',
  // Tier-2 identity, no longer shadow/leak —
  // verbatim label from the game itself, identical across all 11 languages (same
  // pattern as mevMVP and the HUD's evClearBall, a decision on
  // CLEAR/CENTER vocabulary, English vs. Portuguese).
  CenterBall: 'mevCenterBall', ClearBall: 'mevClearBall',
};

/**
 * CENTER/CLEAR count (the Dossie's cast card) but do NOT become their own row in
 * the Cronica's play spine — 76 CENTER + 57 CLEAR in a single session (from a
 * real recording) becomes more noise than the raw "centerball" the review closed out.
 */
export const NAO_NARRADOS = new Set(['CenterBall', 'ClearBall']);

/**
 * Color of the tier-2 markers (CENTER/CLEAR/CROSSBAR) — same hex as
 * --stat-assist/--stat-save/--stat-shot (web/src/hud/skins/tokens.css); the
 * portal doesn't import tokens.css and portal.css already copies literal hex
 * throughout the file (same pattern), so it repeats here. Grep
 * for --stat-assist/--stat-save/--stat-shot the day the portal migrates
 * to var(--token).
 */
export const COR_TIER2: Record<string, string> = {
  CenterBall: '#7dd3fc', // --stat-assist
  ClearBall: '#86efac', // --stat-save
  CrossbarHit: '#cbd5e1', // --stat-shot
};

/** How many times each player shows up in a play type (tier 2: CENTER/CLEAR). */
export function contagemPorTipo(lances: Lance[], type: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lances) {
    if (l.type !== type || l.playerName === null) continue;
    m.set(l.playerName, (m.get(l.playerName) ?? 0) + 1);
  }
  return m;
}

/** The game's EventName → human label in the current language. No entry = shows the raw type. */
export function labelDe(lang: string, type: string): string {
  const key = ownValue(EV_KEY, type);
  return key ? t(lang, key) : type;
}

/** Replaces {key} with vars[key] in i18n templates — only what tCount doesn't cover (more than one placeholder). */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

/**
 * Types the game emits TOGETHER WITH a goal/save (same instant, same player):
 * they're the play's seals, not standalone plays. The old page listed each one as
 * its own row and broke the play into pieces.
 */
const SELOS = new Set([
  'HatTrick', 'AerialGoal', 'OvertimeGoal', 'PoolShot', 'Savior', 'BicycleGoal',
  'LongGoal', 'BackwardsGoal', 'TurtleGoal', 'FlipReset', 'Playmaker',
]);
const HOSPEDA = new Set(['Goal', 'Save', 'EpicSave']);

export interface Lance extends TimelineEvent {
  /** position on the tape, in elapsed game seconds */
  elapsed: number;
  team: number | null;
  /** score AFTER the play */
  s0: number; s1: number;
  seals: string[];
  assist: string | null;
}

/** mm:ss for a value in seconds. */
export const clock = (s: number | null): string =>
  s === null ? '—' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** RL's standard match clock. The 1st event usually comes in around ~290. */
export const REG = 300;

/**
 * Raw timeline → displayable plays: seals and assists stick to the play they
 * belong to, and each play carries the score AFTER it (the database stores the one before).
 */
export function montarLances(d: MatchDetail): Lance[] {
  const teamOf = new Map(d.players.map((p) => [p.name, p.team]));
  const out: Lance[] = [];
  let s0 = 0;
  let s1 = 0;

  for (const e of d.timeline) {
    const team = e.playerName !== null ? teamOf.get(e.playerName) ?? null : null;
    if (e.type === 'Assist') {
      // the assist precedes the goal at the same instant; attaches to the goal when it arrives
      continue;
    }
    if (SELOS.has(e.type)) {
      const host = out.find(
        (l) => l.gameTime === e.gameTime && !!l.metadata.ot === !!e.metadata.ot && l.playerName === e.playerName && HOSPEDA.has(l.type),
      );
      if (host) { host.seals.push(e.type); continue; }
      // a seal with no host (an unrecorded goal): becomes its own play instead of disappearing
    }
    if (e.type === 'Goal') { if (team === 0) s0++; else s1++; }
    const assist = e.type === 'Goal'
      ? d.timeline.find((a) => a.type === 'Assist' && a.gameTime === e.gameTime && !!a.metadata.ot === !!e.metadata.ot
          && (a.playerName !== null ? teamOf.get(a.playerName) ?? null : null) === team)?.playerName ?? null
      : null;
    out.push({
      ...e, team, s0, s1, assist, seals: [],
      elapsed: e.metadata.ot ? REG + (e.gameTime ?? 0) : REG - (e.gameTime ?? 0),
    });
  }
  // a seal can arrive BEFORE the goal at the same clock mark; a second pass resolves it
  for (let i = out.length - 1; i >= 0; i--) {
    const l = out[i];
    if (!SELOS.has(l.type)) continue;
    const host = out.find(
      (h) => h !== l && h.gameTime === l.gameTime && !!h.metadata.ot === !!l.metadata.ot && h.playerName === l.playerName && HOSPEDA.has(h.type),
    );
    if (host) { host.seals.push(l.type); out.splice(i, 1); }
  }
  return out;
}

export const golsDe = (lances: Lance[]): Lance[] => lances.filter((l) => l.type === 'Goal');

/** Total game duration (regulation + overtime), in seconds. */
export const totalJogo = (d: MatchDetail): number => REG + (d.otSeconds ?? 0);

export const meuPlacar = (d: MatchDetail): [number, number] =>
  d.myTeam === 1 ? [d.team1Score, d.team0Score] : [d.team0Score, d.team1Score];

export const venci = (d: MatchDetail): boolean => {
  const [meu, dele] = meuPlacar(d);
  return meu > dele;
};

/** Biggest deficit my team faced (0 = never behind). */
export function maiorAtraso(d: MatchDetail, lances: Lance[]): number {
  if (d.myTeam === null) return 0;
  return golsDe(lances).reduce((max, g) => {
    const meu = d.myTeam === 0 ? g.s0 : g.s1;
    const dele = d.myTeam === 0 ? g.s1 : g.s0;
    return Math.max(max, dele - meu);
  }, 0);
}

/** What the goal did to the score — read from the play itself. */
export function pesoDoGol(g: Lance, ultimo: Lance | undefined, lang: string): string {
  const meu = g.team === 0 ? g.s0 : g.s1;
  const dele = g.team === 0 ? g.s1 : g.s0;
  const cor = (g.team === 0 ? t(lang, 'mTimeAzul') : t(lang, 'mTimeLaranja')).toLowerCase();
  if (g === ultimo) return t(lang, 'pesoVitoria');
  if (meu === dele) return t(lang, 'pesoEmpata');
  if (meu - 1 === dele) return fmt(t(lang, 'pesoColoca'), { cor });
  if (meu > dele) return fmt(t(lang, 'pesoAmplia'), { s: `${g.s0}–${g.s1}` });
  return fmt(t(lang, 'pesoDiminui'), { s: `${g.s0}–${g.s1}` });
}

/** Origin of the goal: an assist, a deflection off the opponent, or a solo play. */
export function origemDoGol(g: Lance, lang: string): string | null {
  if (g.assist) return fmt(t(lang, 'origemAssistencia'), { nome: g.assist });
  if (g.metadata.lastTouchTeam != null && g.metadata.lastTouchTeam !== g.team) {
    return g.lastTouchName ? fmt(t(lang, 'origemDesviou'), { nome: g.lastTouchName }) : t(lang, 'origemDesvio');
  }
  return null;
}

export const corDoTime = (t: number | null): string => (t === 0 ? 'var(--team-0-hi, #4da3ff)' : 'var(--team-1-hi, #ffb066)');
export const tierDe = (rs: number): string => (rs >= 7 ? 'good' : rs >= 5 ? 'mid' : 'bad');
