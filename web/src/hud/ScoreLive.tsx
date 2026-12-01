// web/src/hud/ScoreLive.tsx
// `?view=score` dashboard ("Statfeed Score Live"). One column
// per player on the field (2/4/6), chip = rating RIGHT NOW (`players[].rating` from
// `live` — NEVER `sfsLedger[].nota` or its own math), ledger = RECEIPT
// (frozen lines from `sfsLedger`, the server already sends most-recent-first and already
// filters goal/MVP/Win/LowFive flavor — the client filters nothing).
import { useEffect, useRef, useState } from 'react';
import type { HudPlayer, HudState, SfsLedgerLine, SfsLedgerPlayer } from './state';
import { fmtClock, fmtNota, teamColor, tierEstavel } from './format';
import { useTween } from './anim';
import { metaFor } from './events';
import { Icon } from './icons';
import { isMe as isMeRow } from './ownerMe';
import { useT } from '../i18n';

// same fallback pair as the Scorebar (Hud.tsx) — team color outside a real match.
const BLUE = '#1878e8';
const ORANGE = '#f2842c';

const MAX_ROWS = 16; // DOM cap — the rest of the fade's slack is never visible

/** The same player in the `live` payload — source of the rating AND of the
 *  game order. `primaryId` is the key; the name is the safety net for old/resumed
 *  payloads. A single rule, used by both: order and chip disagreeing would be worse than the bug. */
function noLive(players: HudPlayer[], lp: SfsLedgerPlayer): HudPlayer | undefined {
  return players.find((p) => p.primaryId === lp.primaryId) ?? players.find((p) => p.name === lp.name);
}

/** team 0 first, then team 1; within a team, the `live` order — which is the game's
 *  scoreboard order. NEVER by rating, and never the
 *  order the `sfs-ledger` arrived in: the roster SQL has no `ORDER BY`, so it ends up being
 *  `players.id` (whoever the DB met first) — stable, but in the wrong position, and
 *  invisible to whoever's looking at the screen. Whoever hasn't shown up in `live` yet
 *  (just joined, reconnect) goes to the end of their own team without reshuffling the rest:
 *  `sort` is stable (ES2019+) and the tiebreak key is constant for all of them. */
function orderedColumns(ledger: SfsLedgerPlayer[], players: HudPlayer[]): SfsLedgerPlayer[] {
  const posNoJogo = (lp: SfsLedgerPlayer) => {
    const hp = noLive(players, lp);
    return hp ? players.indexOf(hp) : players.length;
  };
  return [...ledger].sort((a, b) => a.team - b.team || posNoJogo(a) - posNoJogo(b));
}


/** One slot in the column queue. The team travels along because the slot survives the
 *  player leaving (whoever comes back finds their slot again), and by then the ledger no
 *  longer has the team. */
type Lugar = { primaryId: string; team: 0 | 1 };

/** Puts each newcomer at the end of THEIR OWN team, without touching anyone who already has a slot. */
function comOsNovos(lugares: Lugar[], chegando: SfsLedgerPlayer[]): Lugar[] {
  const out = [...lugares];
  for (const lp of chegando) {
    const ultimoDoTime = out.map((l) => l.team).lastIndexOf(lp.team);
    // team 0 with nobody yet goes up front (team 0 comes first); team 1, at the end
    const pos = ultimoDoTime >= 0 ? ultimoDoTime + 1 : lp.team === 0 ? 0 : out.length;
    out.splice(pos, 0, { primaryId: lp.primaryId, team: lp.team });
  }
  return out;
}

type Congelado = { matchId: number | null; lugares: Lugar[] };
const NADA_CONGELADO: Congelado = { matchId: null, lugares: [] };

/** Where each column sits RIGHT NOW: the slots that already exist, plus whoever doesn't
 *  have a slot yet slotted in at the end of their own team. Pure function — doesn't decide
 *  whether this becomes memory, only computes the queue. New match or empty ledger start from zero. */
function acomoda(atual: Congelado, { sfsLedger, sfsMatchId, players }: HudState): Congelado {
  const base = atual.matchId === sfsMatchId && sfsLedger.length > 0 ? atual : { matchId: sfsMatchId, lugares: [] };
  const semLugar = orderedColumns(sfsLedger, players).filter(
    (lp) => !base.lugares.some((l) => l.primaryId === lp.primaryId),
  );
  return semLugar.length === 0 ? base : { matchId: sfsMatchId, lugares: comOsNovos(base.lugares, semLugar) };
}

/** Does `live` know the ENTIRE ledger roster? Only then is the on-screen order the game's
 *  order, and can it become memory. On RESUME the server emits a provisional `sfs-ledger`,
 *  pulled from history with SQL that has no `ORDER BY`, BEFORE the first `live` — and a
 *  socket that connects in that window gets only the ledger. Freezing there would make the
 *  DB order permanent, which is the database-order defect the server promises to fix "on the next
 *  tick" (a confirmed defect). With no authority, the screen shows and doesn't save. */
function liveCobreORoster({ sfsLedger, players }: HudState): boolean {
  return sfsLedger.length > 0 && sfsLedger.every((lp) => noLive(players, lp) !== undefined);
}

const mesmaFila = (a: Congelado, b: Congelado) =>
  a.matchId === b.matchId &&
  a.lugares.length === b.lugares.length &&
  a.lugares.every((l, i) => l.primaryId === b.lugares[i].primaryId);

/**
 * Column order is decided ONCE per match and never moves again. It has to be frozen because `live`'s `players[]` is replaced on
 * every tick and the Stats API reorders the SAME set between two ticks with nothing
 * having happened on the field — reading its index on every render made the column walk
 * on its own on screen. The server already ignores this reordering (`rosterEmCampo`
 * only changes when the SET changes); this is the same ruler, on this side.
 *
 * The first order seen WITH AUTHORITY rules (the scoreboard's, via `orderedColumns`);
 * whoever arrives later goes to the end of their own team; whoever leaves loses the
 * column but NOT the slot, so whoever comes back returns to where they were. A new match
 * (different `matchId`) or an empty ledger (`CLEARED`, end of match) forgets everything.
 *
 * The memory lives in `useState` and is written in the effect, never in the render: the
 * render computes and returns, and it's the commit that persists (React 19 rules — an
 * abandoned render must not leave a slot written behind).
 */
function useOrdemCongelada(state: HudState): SfsLedgerPlayer[] {
  const [congelado, setCongelado] = useState<Congelado>(NADA_CONGELADO);
  const acomodado = acomoda(congelado, state);
  const podeCongelar = liveCobreORoster(state);

  useEffect(() => {
    if (podeCongelar && !mesmaFila(acomodado, congelado)) setCongelado(acomodado);
  });

  const porId = new Map(state.sfsLedger.map((lp) => [lp.primaryId, lp]));
  return acomodado.lugares
    .map((l) => porId.get(l.primaryId))
    .filter((lp): lp is SfsLedgerPlayer => lp !== undefined);
}

export function ScoreLive({
  state,
  mePrimaryId,
  meName,
}: {
  state: HudState;
  mePrimaryId: string | null;
  meName: string | null;
}) {
  const { t } = useT();
  const ordered = useOrdemCongelada(state);
  const c0 = teamColor(state.teams, 0, BLUE);
  const c1 = teamColor(state.teams, 1, ORANGE);

  return (
    <div className="sl-shell" style={{ ['--cols' as string]: Math.max(1, ordered.length) }}>
      <div className="sl-bar">
        <span className="sl-title">{t('statfeedScoreLabel')}</span>
        <span className="sl-sub">{t('partidaAtual')}</span>
        <span className="sl-scoreboard">
          <span className="t0" style={{ color: c0 }}>{state.score[0]}</span>
          <em>×</em>
          <span className="t1" style={{ color: c1 }}>{state.score[1]}</span>
          {state.overtime && <span className="ot">{t('otLabel')}</span>}
          <span className="sl-gameclock">{fmtClock(state.clock)}</span>
        </span>
      </div>
      <div className="sl-grid">
        {ordered.map((lp) => (
          <ScoreLiveColumn
            key={lp.primaryId}
            state={state}
            lp={lp}
            me={isMeRow(lp, { primaryId: mePrimaryId, name: meName })}
            teamFallback={lp.team === 0 ? c0 : c1}
          />
        ))}
      </div>
    </div>
  );
}

function ScoreLiveColumn({
  state,
  lp,
  me,
  teamFallback,
}: {
  state: HudState;
  lp: SfsLedgerPlayer;
  me: boolean;
  teamFallback: string;
}) {
  const { t } = useT();
  // RIGHT NOW = live's players[].rating, byte for byte, SINGLE SOURCE.
  // With no rating (outside a match, roster hasn't arrived yet) the chip simply doesn't
  // exist — NEVER `lp.nota` in its place: a second source for the chip is exactly what
  // is forbidden, and with the previous match's ledger still on screen it becomes a wrong number.
  const rating = noLive(state.players, lp)?.rating ?? null;
  const team = teamColor(state.teams, lp.team, teamFallback);

  return (
    <div className={`sl-col${me ? ' me' : ''}`} style={{ ['--team' as string]: team }}>
      <div className="sl-head">
        <div className="sl-name">{lp.name}</div>
        {rating !== null && <ScoreLiveChip rating={rating} />}
      </div>
      {lp.linhas.length === 0 ? (
        <ul className="sl-table">
          <li className="sl-vazio">{t('semLancesAinda')}</li>
        </ul>
      ) : (
        <ul className="sl-table">
          {/* key = stat_events.id, the row's identity in the DB. A key built
              from CONTENT collided between two identical plays in the same second and,
              worse, changed when the goal corrected the Assist weight — React
              would swap the node and `cut-in` would re-animate. A receipt doesn't flicker. */}
          {lp.linhas.slice(0, MAX_ROWS).map((linha) => (
            <ScoreLiveRow key={linha.id} linha={linha} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** The column's chip: `.pcard-rating` reused, with a tween and the tier hysteresis.
 *  Lives in its own component because the absence of a rating is the absence of the chip —
 *  no rating, empty cell, never a dash inside the chip (podium precedent, Hud.tsx).
 *  Welcome side effect: mounting with the real rating, the tween starts there instead of
 *  counting up from a placeholder. */
function ScoreLiveChip({ rating }: { rating: number }) {
  const { t } = useT();
  const tweened = useTween(rating);
  const tierRef = useRef<'good' | 'mid' | 'bad' | null>(null);
  const tier = tierEstavel(tierRef.current, rating);
  useEffect(() => {
    tierRef.current = tier;
  }, [tier]);

  return (
    <div className={`pcard-rating tier-${tier}`}>
      <span className="pcard-rating-label">{t('statfeedScoreLabel')}</span>
      <span className="pcard-rating-val">{fmtNota(tweened)}</span>
    </div>
  );
}

function ScoreLiveRow({ linha }: { linha: SfsLedgerLine }) {
  const { t } = useT();
  const meta = metaFor(linha.type);
  const semPeso = linha.peso === null;

  return (
    <li className={`sl-row${semPeso ? ' sem-peso' : ''}`}>
      <span className="sl-ico">
        <Icon name={meta.icon} />
      </span>
      <span className="sl-act">{t(meta.label)}</span>
      <b className="sl-sfs">{fmtNota(linha.nota)}</b>
      <span className="sl-clock">
        {linha.overtime && <em className="ot">{t('otLabel')}</em>}
        {fmtClock(linha.gameTime)}
      </span>
      <span className="sl-peso">{semPeso ? '—' : `×${fmtNota(linha.peso as number)}`}</span>
    </li>
  );
}
