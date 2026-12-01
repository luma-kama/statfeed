// web/src/hud/TournamentWidgets.tsx
// Visual components for the Simulated Tournament.
// The file name is PascalCase-but-not-"Tournament" on purpose: Windows has a
// case-insensitive filesystem and `Tournament.tsx`/`tournament.ts` would collide
// (TS1149) — same content-based naming pattern (components) as the
// folder's other JSX files, just avoiding the name clash with the pure logic.
// Pure logic in ./tournament.ts; here it's only JSX + the fetch hook (same design
// as useHudSummary/useLastTouches in Hud.tsx: REST, refetches on phase change,
// `disabled` skips the whole fetch in showcase mode — fake data NEVER
// touches the real pipeline).
//
// Master rule: tournament turned off → every displayed number
// identical. Every component here returns `null` with no `view`/signal — none
// shows up on its own.
//
// "SIMULATED SCENARIO" seal: CORE, not removable by a skin — the
// `.tournament-seal` class lives in hud.css (never in skins/*/skin.css), so
// no skin can hide it through specificity. The CONTAINER widget
// (`hud.postgame.tournament-result`) follows the normal registry (presets/registry.ts) —
// it can be repositioned/disabled; the seal, whenever the widget shows, never disappears.
import { useEffect, useId, useState } from 'react';
import { useT, tCount } from '../i18n';
import { Icon } from './icons';
import type { HudPhase } from './state';
import {
  ROUND_MD3,
  TOURNAMENT_SCENE_MS,
  tournamentClosure,
  tournamentIntensity,
  tournamentLetreiro,
  tournamentPath,
  tournamentVisible,
  type RoundId,
  type TournamentAdvanceMsg,
  type TournamentView,
} from './tournament';

const ROUND_LABEL_KEY: Record<RoundId, string> = {
  R1: 'torneioRodadaR1', R2: 'torneioRodadaR2', QF: 'torneioRodadaQF', SF: 'torneioRodadaSF', F: 'torneioRodadaF',
};

const CLOSURE_LABEL_KEY: Record<'campeao' | 'eliminado' | 'abandonada', string> = {
  campeao: 'torneioCampeaoLabel', eliminado: 'torneioEliminadoLabel', abandonada: 'torneioAbandonouLabel',
};

/**
 * Tournament state (REST, like summary/last-touches in Hud.tsx — historical,
 * not live; the WS only carries the PUNCTUAL advance signal, see
 * state.ts#tournamentAdvance/TournamentAdvanceScene). Refetches on every phase
 * change: a closure just happened, the next screen needs fresh state
 * (same reason as useHudSummary).
 */
export function useTournament(phase: HudPhase, disabled = false): TournamentView | null {
  const [view, setView] = useState<TournamentView | null>(null);
  useEffect(() => {
    if (disabled) return;
    let vivo = true;
    fetch('/api/tournament')
      .then((r) => r.json())
      .then((d: TournamentView) => vivo && setView(d))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [phase, disabled]);
  return view;
}

/** Text seal — same pill formula as the rest of the house (--accent-recurring),
 *  but OUTLINED/DASHED ("everything the house invents is an outlined/
 *  dashed stroke"), never filled (visual identity: purple at low
 *  weight, never a fill). */
export function TournamentSeal() {
  const { t } = useT();
  return <span className="tournament-seal">{t('torneioSeloSimulado')}</span>;
}

/** The ONLY element in the house with a metallic finish — the
 *  cup's body in a golden gradient over the score tokens; handles/base
 *  follow the same stroke (currentColor-like) as the `win` icon in icons.tsx,
 *  just with a fixed stroke of --accent-score here (not currentColor: the trophy
 *  is always gold, it never inherits the context's color). */
function TrophyIcon({ className }: { className?: string }) {
  const rid = useId();
  const gradId = `torneio-ouro-${rid}`;
  return (
    <svg className={className ?? 'trophy-icon'} viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent-score)" />
          <stop offset="45%" stopColor="var(--on-accent)" />
          <stop offset="100%" stopColor="var(--accent-score)" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="var(--accent-score)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
        <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
        <path d="M4 22h16" />
        <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
        <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
        <path d="M18 2H6v7a6 6 0 0 0 12 0Z" fill={`url(#${gradId})`} />
      </g>
    </svg>
  );
}

/** Title path: R1→F column, future slots shown hollow. */
function TournamentPath({ view }: { view: TournamentView }) {
  const { t } = useT();
  const slots = tournamentPath(view);
  if (slots.length === 0) return null;
  return (
    <ol className="tournament-path">
      {slots.map((s) => (
        <li key={s.round} className={`tp-slot ${s.state}`}>
          <span className="tp-round">{t(ROUND_LABEL_KEY[s.round])}</span>
          {s.round === 'R1' && view.usedSecondChance && <span className="tp-tag">{t('torneioSegundaChance')}</span>}
          {s.state === 'current' && view.seriesScore && ROUND_MD3[s.round] && (
            <span className="tp-series">
              {t('torneioSerieLabel')} {view.seriesScore.mine}–{view.seriesScore.theirs}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * Post-game record widget (`hud.postgame.tournament-result` —
 * registry in presets/registry.ts). An open run shows the path; a closed run
 * shows the closure record. The seal always renders
 * alongside it — never alone, never missing when the widget shows.
 */
export function TournamentResultWidget({ view }: { view: TournamentView | null }) {
  const { lang, t } = useT();
  if (!view || !tournamentVisible(view)) return null;
  const closure = tournamentClosure(view);
  return (
    <div className="tournament-result">
      <div className="tr-head">
        <span className="tr-label">{t('torneioCaminhoTitulo')}</span>
        <TournamentSeal />
      </div>
      {closure ? (
        <div className={`tr-closure ${closure.status}`}>
          {closure.status === 'campeao' && <TrophyIcon />}
          <span className="tr-status">{t(CLOSURE_LABEL_KEY[closure.status])}</span>
          {closure.gamesPlayed !== null && <span className="tr-games">{tCount(lang, 'torneioJogosContagem', closure.gamesPlayed)}</span>}
          {closure.finalOpponent && closure.finalOpponent.length > 0 && (
            <span className="tr-opponent">
              {t('torneioAdversarioNaFinal')}: {closure.finalOpponent.join(' · ')}
            </span>
          )}
        </div>
      ) : (
        <TournamentPath view={view} />
      )}
    </div>
  );
}

/** Intro round banner: "SEMIFINAL · GAME 2". Only the Intro
 *  calls this — never the stinger (the locked window: "intro only, not
 *  stinger"); whoever assembles the tree decides that, not this component. */
export function TournamentRoundBanner({ view }: { view: TournamentView | null }) {
  const { t } = useT();
  if (!view) return null;
  const letreiro = tournamentLetreiro(view);
  if (!letreiro) return null;
  return (
    <div className="tournament-letreiro">
      <span>{t(ROUND_LABEL_KEY[letreiro.round])}</span>
      {letreiro.gameNumber !== null && (
        <>
          <i aria-hidden="true">·</i>
          <span>{t('torneioJogoDaSerie').replace('{n}', String(letreiro.gameNumber))}</span>
        </>
      )}
      <TournamentSeal />
    </div>
  );
}

/** Body of the IDLE lower-third (real-record > tournament priority):
 *  whoever decides IF this renders is the caller (BestsTicker, Hud.tsx) — this
 *  component only knows how to draw content inside the existing `.bests-ticker`
 *  (same strip/footer, no new widget duplicating the records one). */
export function TournamentLowerThirdBody({ view }: { view: TournamentView }) {
  const { t } = useT();
  if (view.round === null || view.seriesScore === null) return null;
  return (
    <>
      <span className="ticker-tag">
        <Icon name="eye" /> {t('torneioLabel')}
      </span>
      <span className="ticker-item">
        <span className="ticker-label">{t(ROUND_LABEL_KEY[view.round])}</span>
        {ROUND_MD3[view.round] && (
          <b>
            {view.seriesScore.mine}–{view.seriesScore.theirs}
          </b>
        )}
      </span>
      <TournamentSeal />
    </>
  );
}

/**
 * Advance scene — CORE, always mounted (Hud.tsx, alongside the odometer), never
 * gated by preset/skin ("ceremony + seal = CORE, not disabled
 * by preset"). 3 intensities (tournamentIntensity): plain band, plain
 * elimination, golden champion with trophy. Self-dismisses at TOURNAMENT_SCENE_MS —
 * same idiom as MomentBoard/Kickoff's self-dismiss (setTimeout, no
 * clock polling). Each message arrives as a NEW object (JSON.parse on
 * every WS dispatch), so the effect fires again even if two consecutive
 * advances have the same content.
 */
export function TournamentAdvanceScene({ msg }: { msg: TournamentAdvanceMsg | null }) {
  const { t } = useT();
  const [current, setCurrent] = useState<TournamentAdvanceMsg | null>(null);
  useEffect(() => {
    if (!msg) return;
    setCurrent(msg);
    const id = setTimeout(() => setCurrent(null), TOURNAMENT_SCENE_MS);
    return () => clearTimeout(id);
  }, [msg]);
  if (!current) return null;
  const intensity = tournamentIntensity(current);
  if (!intensity) return null;
  const statusKey = intensity === 'campeao' ? 'torneioCampeaoLabel' : intensity === 'eliminado' ? 'torneioEliminadoLabel' : 'torneioAvancouLabel';
  return (
    <div className={`tournament-scene ${intensity}`} role="status">
      {intensity === 'campeao' && <TrophyIcon />}
      <span className="ts-round">{t(ROUND_LABEL_KEY[current.round])}</span>
      <span className="ts-status">{t(statusKey)}</span>
      {ROUND_MD3[current.round] && (
        <span className="ts-series">
          {t('torneioSerieLabel')} {current.seriesScore.mine}–{current.seriesScore.theirs}
        </span>
      )}
      <TournamentSeal />
    </div>
  );
}
