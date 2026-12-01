// web/src/portal/pages/Stats.tsx
// The inventory page — "in period X, how much of
// each thing did I do, and what was the extreme". One single call
// (GET /api/stats/totals?period=) and six sections in the spec's order:
// Summary · Output · Plays · The goals · Match extremes · Results.
// Broadcast redesign (08/30): Summary becomes a hero band, Output
// becomes a card with the HUD's per-stat color, splits get a W/L bar + SFS
// badge, and Plays gets a magnitude bar. This page's pure logic didn't change.
// Play vocabulary (labelDe/EV_KEY) and the clock come from match/shared —
// a type the game starts emitting shows up here with its raw name instead of disappearing.
import { useState } from 'react';
import PeriodPicker from '../components/PeriodPicker';
import { useApi } from '../hooks';
import type { SplitLine, StatExtreme, StatTotals } from '../api';
import { dataCurta, fmtNota, nf, notaPercentilLinha } from '../format';
import { tCount, useT } from '../../i18n';
import { arenaLabel, RsBadge } from './dash/shared';
import { clock, fmt, labelDe } from './match/shared';

/** The 7 types Output (or Summary) already shows — they don't repeat in Plays. */
const NA_PRODUCAO = ['Goal', 'Shot', 'Save', 'Assist', 'Demolish', 'MVP', 'Win'];
/** The two per-side buckets become CrossbarHit's parenthetical, not their own row. */
const CROSSBAR_LADOS = ['CrossbarHitOffensive', 'CrossbarHitDefensive'];

export interface LinhaLance {
  type: string;
  n: number;
  /** CrossbarHit only: the total split by side (null when the server didn't send it) */
  off: number | null;
  def: number | null;
}

/**
 * `events` → Plays grid: everything left over from Output, with a value > 0, in
 * descending count (ties broken by type, so the order is stable between
 * renders and between tests). An open list on purpose: the contract sends ALL
 * recorded types, and a new type shows up here with no code changes needed.
 */
export function lancesExtras(events: Record<string, number>, jaMostrados: string[] = []): LinhaLance[] {
  const off = events.CrossbarHitOffensive ?? null;
  const def = events.CrossbarHitDefensive ?? null;
  const fora = new Set([...NA_PRODUCAO, ...CROSSBAR_LADOS, ...jaMostrados]);
  return Object.entries(events)
    .filter(([type, n]) => n > 0 && !fora.has(type))
    .map(([type, n]) => ({
      type,
      n,
      off: type === 'CrossbarHit' ? off : null,
      def: type === 'CrossbarHit' ? def : null,
    }))
    .sort((a, b) => b.n - a.n || a.type.localeCompare(b.type));
}

export interface LinhaProd {
  /** i18n key for the label */
  key: string;
  total: number | null;
  per: number | null;
  /** decimals for the total (a count is an integer: "5 goals", not "5.00") */
  dec: number;
  /** decimals for per-match, where the fraction is the point ("1.67 goals per match") */
  decPer?: number;
  suffix?: string;
  /**
   * The metric's own denominator when it's smaller than the total match count
   * (possession and boost only exist in matches with `aggregates` — 287 of 368 in
   * the real database). Without this the average would look like it's for the
   * whole period. null = same denominator as everything else.
   */
  de?: number | null;
}

/**
 * Output cards: metric · total · per match. `per` null = the metric has no
 * per-match reading (accuracy and possession are already averages). Demos don't come
 * in `perGame` (the contract doesn't include them) — divided directly by matches, which
 * here is already > 0 (this page only builds this section with a match in the period).
 */
export function linhasProducao(d: StatTotals): LinhaProd[] {
  const b = d.base;
  const den = (n: number): number | null => (n > 0 && n < b.matches ? n : null);
  return [
    { key: 'gols', total: b.goals, per: b.perGame.goals, dec: 0, decPer: 2 },
    { key: 'assistencias', total: b.assists, per: b.perGame.assists, dec: 0, decPer: 2 },
    { key: 'defesas', total: b.saves, per: b.perGame.saves, dec: 0, decPer: 2 },
    { key: 'catChutes', total: b.shots, per: b.perGame.shots, dec: 0, decPer: 2 },
    // vocabulary review: every Shot in RL already goes toward a goal — goals/shots is CONVERSION, not accuracy
    { key: 'estConversao', total: b.shotAccuracy, per: null, dec: 1, suffix: '%' },
    { key: 'demolicoes', total: b.demos, per: b.matches > 0 ? b.demos / b.matches : null, dec: 0, decPer: 2 },
    { key: 'estScore', total: d.score, per: b.perGame.score, dec: 0, decPer: 0 },
    { key: 'toques', total: d.touches.total, per: d.touches.perMatch, dec: 0, decPer: 1 },
    { key: 'estBoost', total: d.boost.total, per: d.boost.avgPerMatch, dec: 0, de: den(d.boost.matches) },
    { key: 'posse', total: d.possession.avg === null ? null : d.possession.avg * 100, per: null, dec: 1, suffix: '%', de: den(d.possession.matches) },
  ];
}

/** Sums a handful of splits into one (the "others" row in the arena table). */
function somaSplits(ls: SplitLine[]): SplitLine {
  const matches = ls.reduce((s, l) => s + l.matches, 0);
  const wins = ls.reduce((s, l) => s + l.wins, 0);
  return {
    matches,
    wins,
    losses: ls.reduce((s, l) => s + l.losses, 0),
    winRate: matches > 0 ? (wins / matches) * 100 : 0,
    // weighted average by matches — the average of averages would lie with splits of different sizes
    avgRating: matches > 0 ? ls.reduce((s, l) => s + l.avgRating * l.matches, 0) / matches : 0,
  };
}

/**
 * Splits by mode and by arena, from most played to least (ties broken by the
 * key, so the order doesn't depend on JSON order). Same function for both — what
 * changes is the label (mode is the raw key, arena goes through arenaLabel) and the
 * `limite`: the real database has 36 arenas, and 36 rows isn't a reading, it's a dump.
 * Whatever goes past the limit becomes ONE summed row, instead of disappearing from the count.
 */
export function linhasSplit(rec: Record<string, SplitLine>, limite = Infinity): {
  linhas: { key: string; line: SplitLine }[];
  outras: { n: number; line: SplitLine } | null;
} {
  const todas = Object.entries(rec)
    .filter(([, l]) => l.matches > 0)
    .map(([key, line]) => ({ key, line }))
    .sort((a, b) => b.line.matches - a.line.matches || a.key.localeCompare(b.key));
  if (todas.length <= limite) return { linhas: todas, outras: null };
  const cauda = todas.slice(limite);
  return { linhas: todas.slice(0, limite), outras: { n: cauda.length, line: somaSplits(cauda.map((x) => x.line)) } };
}

/** Number formatted in the locale + unit; absence becomes a dash (never NaN). */
function val(v: number | null, dec = 0, suffix = ''): string {
  return v === null || Number.isNaN(v) ? '—' : `${nf(v, dec)}${suffix}`;
}
/** Same for the RATING (Statfeed Score): always with a dot, in any language (the SFS citation guide). */
function valNota(v: number | null, dec = 1): string {
  return v === null || Number.isNaN(v) ? '—' : fmtNota(v, dec);
}

export default function Stats() {
  const { t } = useT();
  const [period, setPeriod] = useState('all');
  const { data, loading, error } = useApi<StatTotals>(`/api/stats/totals?period=${encodeURIComponent(period)}`);

  return (
    <div>
      <div className="row-gap" style={{ justifyContent: 'space-between' }}>
        <h1 className="page-title">{t('estNav')}</h1>
        <PeriodPicker value={period} onChange={setPeriod} />
      </div>
      {error && <div className="panel-2 loss">{t('erroPrefixo')}{error}</div>}
      {loading && <div className="muted">{t('carregando')}</div>}
      {/* a period with no matches: one line and done — a cascade of zeros lies about the period */}
      {data && data.base.matches === 0 && <div className="muted">{t('semPartidasNoPeriodo')}</div>}
      {data && data.base.matches > 0 && <Inventario d={data} />}
    </div>
  );
}

/** The HUD's per-stat color (tokens.css --stat-*) applied to Output's cards:
 *  the SAME color the stat has in the HUD's timeline and strip — it's what makes the portal
 *  and the HUD look like the same broadcast. A key with no map falls back to the default amber. */
const TONS_PRODUCAO: Record<string, string> = {
  gols: 'goal',
  assistencias: 'assist',
  defesas: 'save',
  catChutes: 'shot',
  estConversao: 'goal', // conversion = goals/shots: the reading is a GOAL one
  demolicoes: 'demo',
  estScore: 'score',
  toques: 'touch',
  estBoost: 'boost',
  posse: 'me', // possession of MY team: signature green (fixed identity semantics)
};

function Inventario({ d }: { d: StatTotals }) {
  const { lang, t } = useT();
  const b = d.base;
  const g = d.goals;
  const r = d.results;
  // KickoffWon only leaves the grid when Summary's KPI exists (kickoffsWon is optional in
  // the contract): otherwise the number would disappear from the screen instead of showing up once.
  const lances = lancesExtras(d.events, b.kickoffsWon === undefined ? [] : ['KickoffWon']);
  // the grid's magnitude bar: fraction of the most-counted play (visible ranking)
  const maxLance = Math.max(1, ...lances.map((l) => l.n));

  return (
    <>
      <section className="est-sec">
        <SecHead l={t('estResumo')} />
        <div className="est-hero">
          <div className="est-h">
            <span className="eyebrow">{t('partidas')}</span>
            <b className="num">{val(b.matches)}</b>
            {r.abandoned > 0 && <i>{tCount(lang, 'abandonadasContagem', r.abandoned)}</i>}
          </div>
          <div className="est-h">
            <span className="eyebrow">{t('vd')}</span>
            <b className="num"><span className="up">{b.wins}</span>–<span className="down">{b.losses}</span></b>
            <VdBar wins={b.wins} losses={b.losses} />
            <i className="num">{val(b.winRate, 1, '%')} {t('winRateHeader')}</i>
          </div>
          <div className="est-h lead">
            <span className="eyebrow">{t('statfeedScoreMedio')}</span>
            <b className="num">{valNota(b.avgRating, 2)}</b>
            {b.notaPercentil && <i>{notaPercentilLinha(lang, b.notaPercentil)}</i>}
          </div>
          <div className="est-h">
            <span className="eyebrow">{t('estMinutos')}</span>
            <b className="num">{val(d.time.minutes)}</b>
            {d.time.avgMinutes !== null && <i className="num">{val(d.time.avgMinutes, 1)} {t('porPartida')}</i>}
          </div>
          <div className="est-h">
            <span className="eyebrow">{t('mevMVP')}</span>
            <b className="num">{val(b.mvps)}</b>
          </div>
          {b.kickoffsWon !== undefined && (
            <div className="est-h">
              <span className="eyebrow">{t('estKickoffs')}</span>
              <b className="num">{val(b.kickoffsWon)}</b>
            </div>
          )}
        </div>
      </section>

      <section className="est-sec">
        <SecHead l={t('estProducao')} />
        <div className="est-prod">
          {linhasProducao(d).map((l) => <ProdCard key={l.key} l={l} />)}
        </div>

        {/* vocabulary review: summing 3v3 with 2v2 into one total says nothing */}
        <div className="est-splits">
          <TabelaSplit titulo={t('estPorModo')} coluna={t('estModo')} split={linhasSplit(d.splits.byMode)} rotulo={(k) => k} />
          {/* 36 arenas in the real database: the 10 most played + the rest summed into one row */}
          <TabelaSplit titulo={t('estPorArena')} coluna={t('arena')} split={linhasSplit(d.splits.byArena, 10)} rotulo={(k) => { const ar = arenaLabel(k); return ar.env ? `${ar.name} · ${ar.env}` : ar.name; }} />
        </div>
      </section>

      <section className="est-sec">
        <SecHead l={t('estLances')} />
        {lances.length === 0 && <div className="muted">{t('estSemLances')}</div>}
        <div className="est-grade">
          {lances.map((l) => (
            <Cell
              key={l.type}
              l={labelDe(lang, l.type)}
              v={val(l.n)}
              frac={l.n / maxLance}
              s={
                l.off !== null || l.def !== null ? fmt(t('estCrossbarLados'), { off: l.off ?? 0, def: l.def ?? 0 })
                  // the counterpart to "matches with 3+ goals" further down — here it's the play
                  : l.type === 'HatTrick' ? t('estHatTrickSub') : undefined
              }
            />
          ))}
        </div>
      </section>

      <section className="est-sec">
        <SecHead l={t('estGols')} />
        <div className="v3-kpis est-kpis">
          <KpiEx cls="hi" l={t('estGolMaisRapido')} ex={g.fastest} u={(v) => val(v, 0, ' km/h')} />
          <KpiEx l={t('estGolMaisDevagar')} ex={g.slowest} u={(v) => val(v, 0, ' km/h')} />
          <KpiEx cls="rec" l={t('estGolMaisLonge')} ex={g.farthest} u={(v) => val(v, 1, ' m')} />
          <KpiEx l={t('estGolMaisPerto')} ex={g.closest} u={(v) => val(v, 1, ' m')} />
          <KpiEx cls="hi" l={t('estGolMaisAlto')} ex={g.highest} u={(v) => val(v, 1, ' m')} />
          <KpiEx l={t('estGolMaisCedo')} ex={g.earliest} u={clock} />
          <KpiEx l={t('estGolMaisTarde')} ex={g.latest} u={clock} />
          <Kpi l={t('estGolsOt')} v={val(g.overtimeGoals)} />
          <Kpi l={t('estGolsAssistidos')} v={val(g.assisted)} />
          {g.avgSpeed !== null && <Kpi l={t('estMediaVelocidade')} v={val(g.avgSpeed, 0, ' km/h')} s={fmt(t('estDeNGols'), { n: g.withSpeed })} />}
          {g.avgDist !== null && <Kpi l={t('estMediaDistancia')} v={val(g.avgDist, 1, ' m')} s={fmt(t('estDeNGols'), { n: g.withDist })} />}
          {g.avgHeight !== null && <Kpi l={t('estMediaAltura')} v={val(g.avgHeight, 1, ' m')} s={fmt(t('estDeNGols'), { n: g.withHeight })} />}
        </div>
      </section>

      <section className="est-sec">
        <SecHead l={t('estExtremos')} />
        <div className="v3-kpis est-kpis">
          <KpiEx l={fmt(t('estMais'), { m: t('gols') })} ex={r.best.goals} u={(v) => val(v)} />
          <KpiEx l={fmt(t('estMais'), { m: t('assistencias') })} ex={r.best.assists} u={(v) => val(v)} />
          <KpiEx l={fmt(t('estMais'), { m: t('defesas') })} ex={r.best.saves} u={(v) => val(v)} />
          <KpiEx l={fmt(t('estMais'), { m: t('catChutes') })} ex={r.best.shots} u={(v) => val(v)} />
          <KpiEx l={fmt(t('estMais'), { m: t('demolicoes') })} ex={r.best.demos} u={(v) => val(v)} />
          <KpiEx l={fmt(t('estMais'), { m: t('estScore') })} ex={r.best.score} u={(v) => val(v)} />
          <KpiEx cls="hi" l={t('estMelhorNota')} ex={r.best.rating} u={(v) => valNota(v, 2)} />
          <KpiEx l={t('estPiorNota')} ex={r.worst.rating} u={(v) => valNota(v, 2)} />
          <KpiEx cls="rec" l={t('maiorGoleada')} ex={r.best.rout} u={(v) => `+${val(v)}`} />
          <KpiEx l={t('estPiorDerrota')} ex={r.worst.rout} u={(v) => val(v)} />
          <KpiEx l={t('estPartidaMaisLonga')} ex={d.time.longest} u={(v) => `${val(v, 1)} ${t('minColuna')}`} />
          <KpiEx l={t('estMaiorProrrogacao')} ex={d.time.longestOvertime} u={clock} />
        </div>
      </section>

      <section className="est-sec">
        <SecHead l={t('estResultados')} />
        <div className="est-grade">
          <Cell l={t('estViradas')} v={val(r.comebacks)} />
          {/* results.hatTricks are MATCHES with 3+ of my goals (78) and
              events.HatTrick is the PLAY (81, in the grid above) — different numbers, and the
              label is what stops the player from thinking one of the two is wrong */}
          <Cell l={t('estHatTricks')} v={val(r.hatTricks)} />
          {/* the score is the TEAM's, not the player's */}
          <Cell l={t('estGolsFeitos')} v={val(r.goalsFor)} />
          <Cell l={t('estGolsSofridos')} v={val(r.goalsAgainst)} />
          <Cell l={t('estSaldo')} v={`${r.goalDiff > 0 ? '+' : ''}${val(r.goalDiff)}`} tone={r.goalDiff > 0 ? 'up' : r.goalDiff < 0 ? 'down' : undefined} />
          <Cell l={t('estCleanSheets')} v={val(r.cleanSheets)} />
          <Cell l={t('estUltimoMinuto')} v={val(r.goalsAgainstLastMinute)} />
          <Cell l={t('estVdProrrogacao')} v={`${r.overtimeRecord.wins}–${r.overtimeRecord.losses}`} s={fmt(t('estOtSomado'), { clock: clock(d.time.overtimeSeconds) })} />
          <Cell l={t('estVdUmGol')} v={`${r.oneGoalRecord.wins}–${r.oneGoalRecord.losses}`} />
          <Cell l={t('estProrrogacoes')} v={val(d.time.overtimeMatches)} />
          <Cell l={t('walkover')} v={val(r.walkovers)} />
          <Cell l={t('estForfeits')} v={val(r.forfeits)} />
          <Cell l={t('estAbandonadas')} v={val(r.abandoned)} />
          <Cell l={t('melhorSequencia')} v={val(r.winStreakBest)} />
          <Cell l={t('estSequenciaAtual')} v={val(r.winStreakCurrent)} />
          <Cell l={t('estPiorSequencia')} v={val(r.lossStreakWorst)} />
        </div>
      </section>
    </>
  );
}

/** Section header: amber tick + eyebrow + rule (broadcast signature).
 *  Exported: Records (Bests.tsx) uses the same section grammar. */
export function SecHead({ l }: { l: string }) {
  return (
    <div className="est-head">
      <span className="eyebrow">{l}</span>
    </div>
  );
}

/** Proportional W/L bar: green = win over a red track (loss).
 *  Decorative by construction — the W–L number is always right next to it (never color alone). */
function VdBar({ wins, losses }: { wins: number; losses: number }) {
  const p = (wins / Math.max(1, wins + losses)) * 100;
  return (
    <span className="est-vd" aria-hidden="true">
      <i style={{ width: `${p}%` }} />
    </span>
  );
}

/** Output card: big total in the stat's color + a per-match reading.
 *  Percentages (conversion, possession) get a 0–100 gauge — an honest scale, not invented. */
function ProdCard({ l }: { l: LinhaProd }) {
  const { t } = useT();
  const pct = l.suffix === '%';
  return (
    <div className={`est-p t-${TONS_PRODUCAO[l.key] ?? 'score'}`}>
      <span className="eyebrow">{t(l.key)}</span>
      <b className="num">{val(l.total, l.dec, l.suffix)}</b>
      {pct && l.total !== null && (
        <span className="est-meter" aria-hidden="true">
          <i style={{ width: `${Math.min(100, Math.max(0, l.total))}%` }} />
        </span>
      )}
      {(l.per !== null || l.de != null) && (
        <div className="d muted num">
          {l.per !== null && <>{val(l.per, l.decPer ?? l.dec)} {t('porPartida')}</>}
          {l.de != null && <span className="est-den"> {fmt(t('estDeNPartidas'), { n: l.de })}</span>}
        </div>
      )}
    </div>
  );
}

/** One of the two split tables (mode / arena) — disappears entirely when there's no row. */
function TabelaSplit({ titulo, coluna, split, rotulo }: {
  titulo: string; coluna: string; split: ReturnType<typeof linhasSplit>; rotulo: (k: string) => string;
}) {
  const { t } = useT();
  const { linhas, outras } = split;
  if (linhas.length === 0) return null;
  return (
    <div className="v3-panel est-tabela">
      <h4>{titulo}</h4>
      <table className="v3-table">
        <thead>
          <tr>
            <th>{coluna}</th><th className="r">{t('colunaPartidas')}</th>
            <th className="r">{t('letraVitoria')}</th><th className="r">{t('letraDerrota')}</th>
            <th className="r">{t('winRateHeader')}</th><th className="r">{t('rsHeader')}</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map(({ key, line }) => <LinhaRecorte key={key} nome={rotulo(key)} line={line} />)}
          {outras && <LinhaRecorte nome={fmt(t('estOutras'), { n: outras.n })} line={outras.line} muted />}
        </tbody>
      </table>
    </div>
  );
}

/** Split row: colored W/L, win rate with a proportional bar, and SFS by tier. */
function LinhaRecorte({ nome, line, muted = false }: { nome: string; line: SplitLine; muted?: boolean }) {
  return (
    <tr className={muted ? 'muted' : undefined}>
      <td>{nome}</td>
      <td className="r num">{val(line.matches)}</td>
      <td className="r num up">{val(line.wins)}</td>
      <td className="r num down">{val(line.losses)}</td>
      <td className="r num">
        <span className="est-wr">
          <VdBar wins={line.wins} losses={line.losses} />
          {val(line.winRate, 1, '%')}
        </span>
      </td>
      <td className="r"><RsBadge rs={line.avgRating} /></td>
    </tr>
  );
}

/** v3-vocabulary KPI (same anatomy as the Cockpit/Dossie: eyebrow · number · sub). */
function Kpi({ l, v, s }: { l: string; v: string; s?: string }) {
  return (
    <div className="v3-kpi">
      <span className="eyebrow">{l}</span>
      <b className="num">{v}</b>
      {s && <div className="d"><span className="muted">{s}</span></div>}
    </div>
  );
}

/** Extreme KPI: disappears when there wasn't one (never shows an invented zero) and links to the match. */
function KpiEx({ cls, l, ex, u }: { cls?: string; l: string; ex: StatExtreme | null; u: (v: number) => string }) {
  if (!ex) return null;
  return (
    <a className="v3-kpi est-link" href={`#/partidas/${ex.matchId}`} {...(cls ? { 'data-kpi': cls } : {})}>
      <span className="eyebrow">{l}</span>
      <b className="num">{u(ex.value)}</b>
      <div className="d"><span className="muted num">{dataCurta(ex.startedAt)}</span></div>
    </a>
  );
}

/** Small grid counter (Plays and Results use the same cell).
 *  `frac` (0..1) turns on the magnitude bar; `tone` colors the number (goal diff +/−). */
function Cell({ l, v, s, frac, tone }: { l: string; v: string; s?: string; frac?: number; tone?: 'up' | 'down' }) {
  return (
    <div className="est-cell">
      <span className="eyebrow">{l}</span>
      <b className={`num${tone ? ` ${tone}` : ''}`}>{v}</b>
      {frac !== undefined && (
        <span className="est-bar" aria-hidden="true">
          <i style={{ width: `${Math.min(100, frac * 100)}%` }} />
        </span>
      )}
      {s && <div className="d muted num">{s}</div>}
    </div>
  );
}
