// web/src/portal/pages/Matches.tsx
// Listing (/partidas) and detail (/partidas/:id). The detail has THREE views of the
// same data — Transmissao/Dossie/Cronica — switchable via dropdown, the same
// pattern as the Dashboard (persists in settings, open to new variants).
import { useMemo, useState } from 'react';
import { useApi } from '../hooks';
import { send } from '../api';
import type { MatchDetail, MatchListRow, Setting } from '../api';
import { arenaLabel, Chip, RsBadge } from './dash/shared';
import { fmtNota, fmtWhen, nf } from '../format';
import { plural, t, tCount, useT } from '../../i18n';
import Transmissao from './match/Transmissao';
import Dossie, { type TouchesPorJogador } from './match/Dossie';
import Cronica from './match/Cronica';
import { fmt } from './match/shared';
import { findMe } from './match/me';

export const MATCH_VARIANTS = [
  { id: 'transmissao', labelKey: 'matchVarTransmissao' },
  { id: 'dossie', labelKey: 'matchVarDossie' },
  { id: 'cronica', labelKey: 'matchVarCronica' },
] as const;

export default function Matches({ param }: { param: string | null }) {
  return param ? <MatchDetailView id={param} /> : <MatchesList />;
}

/* ── detalhe ──────────────────────────────────────────── */

interface MatchTouches { matchId: number; myTeam: number | null; players: TouchesPorJogador }

function MatchDetailView({ id }: { id: string }) {
  const { lang, t } = useT();
  const { data, loading, error } = useApi<MatchDetail>(`/api/matches/${id}`);
  const { data: touches } = useApi<MatchTouches>(`/api/matches/${id}/touches`);
  const { data: vSet, loading: vLoading } = useApi<Setting>('/api/settings/match.variant');
  const [chosen, setChosen] = useState<string | null>(null);

  const variant = chosen ?? (MATCH_VARIANTS.some((v) => v.id === vSet?.value) ? vSet!.value! : 'transmissao');
  const choose = (v: string) => {
    setChosen(v);
    void send('PUT', '/api/settings/match.variant', { value: v }); // an error doesn't block the switch
  };

  if (loading || vLoading) return <div className="muted">{t('carregando')}</div>;
  if (error || !data) return <div className="panel-2 loss">{t('naoEncontrada')}</div>;
  // The match an outage interrupted doesn't have the three views: Transmissao, Dossie,
  // and Cronica NARRATE a match, and what exists here is a fragment — no final whistle, no
  // frozen rating (`abandonMatch` doesn't freeze one), almost always no timeline. ONE branch here,
  // instead of seven `endedReason` guards scattered across every component that shows a
  // rating (Cronica, MatchSheet, PlayerAnalysis, DossieKpis, MatchFlow, dossieModel) — which
  // is exactly how you end up deriving a rating for something that isn't a match.
  if (data.endedReason === 'abandoned') return <PartidaAbandonada d={data} />;

  const a = arenaLabel(data.map);
  const mine = data.myTeam === 1 ? data.team1Score : data.team0Score;
  const theirs = data.myTeam === 1 ? data.team0Score : data.team1Score;

  // The 3 views (Transmissao/Dossie/Cronica) below are all translated.
  return (
    <div>
      <div className="row-gap match-head" style={{ justifyContent: 'space-between' }}>
        <div className="row-gap">
          <a className="btn ghost" href="#/partidas">{t('voltarPartidas')}</a>
          <div>
            <div className="eyebrow">
              {a.name}{a.env ? ` · ${a.env}` : ''} · {fmtWhen(data.startedAt, Date.now(), lang)}
              {data.endedReason === 'forfeit' && <span className="flag ot">{t('wo')}</span>}
              {data.walkover === 1 && <span className="flag walkover">{t('walkover')}</span>}
            </div>
            <h1 className="page-title" style={{ margin: '2px 0 0' }}>
              <span className={mine > theirs ? 'win' : 'loss'}>{mine > theirs ? t('vitoria') : t('derrota')}</span>{' '}
              <span className="num">{mine}–{theirs}</span>
              {data.overtime && <span className="flag ot">OT {data.otSeconds ?? 0}s</span>}
            </h1>
            {/* A5+S8: garbage-time cutoff declared near the score (doesn't change with
                which view the player is on) + a discreet receipt, same spot. */}
            <div className="match-subnote">
              {data.garbageGoals != null && data.garbageGoals > 0 && (
                <span>{tCount(lang, 'garbageGoalsAviso', data.garbageGoals)}</span>
              )}
              <a href={`/api/matches/${id}/sfs-receipt`} target="_blank" rel="noreferrer">{t('reciboDaNotaLink')}</a>
            </div>
          </div>
        </div>
        <select className="field" aria-label={t('ariaTrocarLeitura')} value={variant} onChange={(e) => choose(e.target.value)}>
          {MATCH_VARIANTS.map((v) => <option key={v.id} value={v.id}>{t(v.labelKey)}</option>)}
        </select>
      </div>

      {variant === 'transmissao' && <Transmissao d={data} />}
      {variant === 'dossie' && <Dossie d={data} touches={touches?.players ?? []} />}
      {variant === 'cronica' && <Cronica d={data} />}
    </div>
  );
}

/**
 * Detail of an abandoned match (post-outage resume): only what survived the
 * outage — PARTIAL score, REAL duration, arena, time, and my raw line. No rating
 * (there isn't one), no three views (there's nothing to narrate), and no alarm: the
 * decision was to stay quiet, so this is a history record, not an error warning.
 */
function PartidaAbandonada({ d }: { d: MatchDetail }) {
  const { lang, t } = useT();
  const a = arenaLabel(d.map);
  const mine = d.myTeam === 1 ? d.team1Score : d.team0Score;
  const theirs = d.myTeam === 1 ? d.team0Score : d.team1Score;
  const eu = findMe(d);
  return (
    <div>
      <div className="row-gap match-head">
        <a className="btn ghost" href="#/partidas">{t('voltarPartidas')}</a>
        <div>
          <div className="eyebrow">
            {a.name}{a.env ? ` · ${a.env}` : ''} · {fmtWhen(d.startedAt, Date.now(), lang)}
          </div>
          <h1 className="page-title" style={{ margin: '2px 0 0' }}>
            <span className="abandon">{t('abandonada')}</span>{' '}
            <span className="num">{mine}–{theirs}</span>
          </h1>
        </div>
      </div>
      <div className="panel-2" style={{ marginTop: 16 }}>{t('avisoAbandonada')}</div>
      <div className="cards" style={{ marginTop: 14 }}>
        <div className="panel-2">
          <div className="stat-card-label">{t('duracaoColuna')}</div>
          <div className="stat-card-value num">{nf(d.minutes)} min</div>
        </div>
        {eu && (
          <div className="panel-2">
            <div className="stat-card-label">{t('minhaLinha')}</div>
            <div className="stat-strip num" style={{ marginTop: 8 }}>
              <b>{eu.goals}</b>{t('sigGols')} <b>{eu.assists}</b>{t('sigAssist')} <b>{eu.saves}</b>{t('sigDefesas')} <b>{eu.shots}</b>{t('sigChutes')} <b>{eu.demos}</b>{t('sigDemos')}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── listing ─────────────────────────────────────────── */

const PERIODOS = [
  { d: 7, key: 'periodo7' },
  { d: 15, key: 'periodo15' },
  { d: 30, key: 'periodo30' },
  { d: 0, key: 'periodoSempre' },
] as const;

export interface Linha extends MatchListRow { arena: string; env: string | null; virada: boolean; hatTrick: boolean }
type Flag = 'ot' | 'virada' | 'hat' | 'wo';
type Campo = 'startedAt' | 'rating' | 'goals' | 'diff';

/** Derives the displayed columns (arena/env/comeback/hat-trick) from the API's raw payload. */
export function buildMatchRows(data: MatchListRow[] | null | undefined): Linha[] {
  return (data ?? []).map((m) => {
    const a = arenaLabel(m.map);
    return { ...m, arena: a.name, env: a.env, virada: m.outcome === 'win' && m.maxDeficit >= 2, hatTrick: m.goals >= 3 };
  });
}

/** Window by period: `dias === 0` is "always"; the limit is exclusive (`>`), not `>=`. */
export function selectMatchWindow(linhas: Linha[], dias: number, now: number): Linha[] {
  return dias === 0 ? linhas : linhas.filter((m) => Date.parse(m.startedAt) > now - dias * 864e5);
}

/**
 * Every number this page shows about a set of matches (post-outage resume). The
 * arithmetic lives HERE, not in the JSX, for one reason only: it's the arithmetic that breaks.
 *
 * An abandoned match is a history row, not a result — it's in the table but out of
 * W/L, the SFS average, and the goal sum. `contam` comes along too because the highlights
 * can also only pick from real matches. The page's two counters (the header
 * and the filter bar) call the same function, so there's no "the top one agrees and the
 * bottom one doesn't".
 */
export function resumoDaJanela(linhas: Linha[]): {
  contam: Linha[]; abandonadas: number; vitorias: number; derrotas: number; rsMedio: number; gols: number;
} {
  const contam = linhas.filter((m) => m.outcome !== 'abandoned');
  const vitorias = contam.filter((m) => m.outcome === 'win').length;
  return {
    contam,
    abandonadas: linhas.length - contam.length,
    vitorias,
    // a loss is whatever's LEFT of `contam`, never the whole list — this subtraction is the
    // exact line where a power outage would turn into an invented loss.
    derrotas: contam.length - vitorias,
    rsMedio: contam.length ? contam.reduce((a, m) => a + m.rating, 0) / contam.length : 0,
    gols: contam.reduce((a, m) => a + m.goals, 0),
  };
}

/** Filters (result/flags/arena) + sorting by field/direction. */
export function filterAndSortMatches(
  janela: Linha[], res: 'win' | 'loss' | null, flags: Set<Flag>, arena: string, ord: { campo: Campo; dir: 1 | -1 },
): Linha[] {
  const chave = (m: Linha): number => ({
    startedAt: Date.parse(m.startedAt), rating: m.rating, goals: m.goals, diff: m.myScore - m.theirScore,
  })[ord.campo];
  return janela
    .filter((m) => {
      if (res && m.outcome !== res) return false;
      if (flags.has('ot') && m.otSeconds == null) return false;
      if (flags.has('virada') && !m.virada) return false;
      if (flags.has('hat') && !m.hatTrick) return false;
      if (flags.has('wo') && m.endedReason !== 'forfeit') return false;
      if (arena && m.arena !== arena) return false;
      return true;
    })
    .sort((x, y) => (chave(x) - chave(y)) * ord.dir);
}

function MatchesList() {
  const { lang, t } = useT();
  const { data, loading } = useApi<MatchListRow[]>('/api/matches?period=all');
  const [dias, setDias] = useState(15);
  const [res, setRes] = useState<'win' | 'loss' | null>(null);
  const [flags, setFlags] = useState<Set<Flag>>(new Set());
  const [arena, setArena] = useState('');
  const [ord, setOrd] = useState<{ campo: Campo; dir: 1 | -1 }>({ campo: 'startedAt', dir: -1 });

  const linhas = useMemo(() => buildMatchRows(data), [data]);
  const janela = useMemo(() => selectMatchWindow(linhas, dias, Date.now()), [linhas, dias]);
  const filtrada = useMemo(
    () => filterAndSortMatches(janela, res, flags, arena, ord),
    [janela, res, flags, arena, ord],
  );

  const arenas = useMemo(() => {
    const c = new Map<string, number>();
    for (const m of janela) c.set(m.arena, (c.get(m.arena) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [janela]);

  // Every number on this page comes from here — never from the whole list, which now
  // includes the abandoned ones. The abandoned matches get their own count, declared next to it.
  const rf = resumoDaJanela(filtrada);
  const rj = resumoDaJanela(janela);

  const toggle = (f: Flag) => setFlags((s) => {
    const n = new Set(s);
    if (n.has(f)) n.delete(f); else n.add(f);
    return n;
  });
  const ordenar = (campo: Campo) =>
    setOrd((o) => (o.campo === campo ? { campo, dir: (o.dir * -1) as 1 | -1 } : { campo, dir: -1 }));
  const seta = (campo: Campo) => (ord.campo === campo ? <i className="ord-seta">{ord.dir === -1 ? '▼' : '▲'}</i> : null);

  return (
    <div>
      <div className="row-gap" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>{t('partidas')}</h1>
          <div className="muted">
            {rj.contam.length > 0 ? (
              <><b>{rj.contam.length}</b> {t('partidas').toLowerCase()} · <b className="win">{rj.vitorias}{t('letraVitoria')}</b>–<b className="loss">{rj.derrotas}{t('letraDerrota')}</b>
                {' · '}{t('statfeedScoreMedio')} <b>{fmtNota(rj.rsMedio, 2)}</b>
                {' · '}<b>{rj.gols}</b> {t('golsSeus')}</>
            ) : t('nenhumaNoPeriodo')}
            {/* declared and outside the count: the row exists in the table, the number doesn't lie */}
            {rj.abandonadas > 0 && <> · <span className="abandon">{tCount(lang, 'abandonadasContagem', rj.abandonadas)}</span></>}
          </div>
        </div>
        <select className="field" aria-label={t('ariaPeriodo')} value={dias} onChange={(e) => setDias(Number(e.target.value))}>
          {PERIODOS.map((p) => <option key={p.d} value={p.d}>{t(p.key)}</option>)}
        </select>
      </div>

      {loading && <div className="muted" style={{ marginTop: 12 }}>{t('carregando')}</div>}

      {/* highlights only from what was a real match: "worth reliving" and "your best games" have
          nothing to say about a fragment with no final whistle, and the deterministic synopsis would
          read the partial score as if it were a result */}
      <Destaques janela={rj.contam} />

      <div className="panel-2 filtros">
        <div className="row-gap">
          <button className={`pill v${res === 'win' ? ' on' : ''}`} onClick={() => setRes(res === 'win' ? null : 'win')}>{t('vitoriasBtn')}</button>
          <button className={`pill d${res === 'loss' ? ' on' : ''}`} onClick={() => setRes(res === 'loss' ? null : 'loss')}>{t('derrotasBtn')}</button>
          <span className="sep" />
          <button className={`pill${flags.has('ot') ? ' on' : ''}`} onClick={() => toggle('ot')}>{t('prorrogacaoBtn')}</button>
          <button className={`pill${flags.has('virada') ? ' on' : ''}`} onClick={() => toggle('virada')}>{t('viradaBtn')}</button>
          <button className={`pill${flags.has('hat') ? ' on' : ''}`} onClick={() => toggle('hat')}>{t('hatTrickMeuBtn')}</button>
          <button className={`pill${flags.has('wo') ? ' on' : ''}`} onClick={() => toggle('wo')}>{t('wo')}</button>
          <span className="sep" />
          <select className="field" aria-label={t('ariaArena')} value={arena} onChange={(e) => setArena(e.target.value)}>
            <option value="">{t('todasArenas')}</option>
            {arenas.map(([a, n]) => <option key={a} value={a}>{a} ({n})</option>)}
          </select>
          <button className="limpar" onClick={() => { setRes(null); setFlags(new Set()); setArena(''); }}>{t('limpar')}</button>
          <span className="contagem muted">
            <b className="num">{rf.contam.length}</b> {t('partidas').toLowerCase()} · {rf.vitorias}{t('letraVitoria')}–{rf.derrotas}{t('letraDerrota')} · SFS {fmtNota(rf.rsMedio, 2)}
            {rf.abandonadas > 0 && <> · <span className="abandon">{tCount(lang, 'abandonadasContagem', rf.abandonadas)}</span></>}
          </span>
        </div>
      </div>

      <table className="v3-table lista-partidas">
        <thead>
          <tr>
            <th className="ord" onClick={() => ordenar('startedAt')}>{t('quando')}{seta('startedAt')}</th>
            <th>{t('arena')}</th>
            <th className="ord" onClick={() => ordenar('diff')}>{t('placar')}{seta('diff')}</th>
            <th>{t('destaquesColuna')}</th>
            <th>{t('minhaLinha')}</th>
            <th className="r ord" onClick={() => ordenar('goals')}>{t('gols')}{seta('goals')}</th>
            <th className="r">{t('pts')}</th>
            <th className="r ord" onClick={() => ordenar('rating')}>{t('rsHeader')}{seta('rating')}</th>
            <th className="r">{t('melhorGolColuna')}</th>
            <th className="r">{t('duracaoColuna')}</th>
          </tr>
        </thead>
        <tbody>
          {filtrada.map((m) => (
            <tr key={m.id} className={`clickable ${m.outcome}`} onClick={() => { window.location.hash = `#/partidas/${m.id}`; }}>
              <td className="when num">{fmtWhen(m.startedAt, Date.now(), lang)}</td>
              <td className="arena">{m.arena}{m.env && <i> · {m.env}</i>}</td>
              <td><Chip m={m} /></td>
              <td className="selos">
                {/* the row's first seal: it's what explains why it has no W/L or rating.
                    Native `title` instead of the delegated tooltip — this page doesn't mount
                    <Tips/>, and the reason fits in one attribute. */}
                {m.outcome === 'abandoned' && <span className="flag abandon" title={t('avisoAbandonada')}>{t('abandonada')}</span>}
                {m.otSeconds != null && <span className="flag ot">OT</span>}
                {m.virada && <span className="flag vir">{t('virada')} {m.maxDeficit}</span>}
                {m.hatTrick && <span className="flag hat">{m.goals} {t('gols').toLowerCase()}</span>}
                {m.endedReason === 'forfeit' && <span className="flag wo">{t('wo')}</span>}
                {m.walkover === 1 && <span className="flag walkover">{t('walkover')}</span>}
                {m.carried && <span className="flag carried">{t('carregouBadge')}</span>}
              </td>
              <td className="stat-strip num">
                <b>{m.goals}</b>{t('sigGols')} <b>{m.assists}</b>{t('sigAssist')} <b>{m.saves}</b>{t('sigDefesas')} <b>{m.shots}</b>{t('sigChutes')} <b>{m.demos}</b>{t('sigDemos')}
              </td>
              <td className="r num">{m.goals}</td>
              <td className="r num">{m.score}</td>
              {/* no rating: an abandoned match doesn't freeze a rating and one isn't derived from a fragment —
                  an RsBadge "0.0" would be worse than the dash, because 0.0 is a rating */}
              <td className="r">{m.outcome === 'abandoned' ? <span className="muted">—</span> : <RsBadge rs={m.rating} />}</td>
              <td className="r num muted">{m.bestGoalSpeed != null ? `${Math.round(m.bestGoalSpeed)} km/h` : '—'}</td>
              <td className="r num muted">{nf(m.minutes)} min</td>
            </tr>
          ))}
          {filtrada.length === 0 && !loading && (
            <tr><td colSpan={10} className="muted" style={{ textAlign: 'center', padding: 24 }}>{t('nenhumaComFiltros')}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/**
 * "1 gol"/"2 gols" · "1 goal"/"2 goals" — the only word that varies between the "whys".
 * A review finding: it used to be `lang === 'en' ? {…} : {…}` — a
 * new language always fell back to pt-BR, even once translated, because the
 * branch only recognized 'en'. Reuses the `recordeUnidadeGols_one`/`_other` key (already
 * exists in `web/src/i18n/*\/hud.ts` — "{n} gol"/"{n} gols") by dropping the
 * template's fixed "{n} " prefix: driven by the engine (`t`+`plural`), no per-language
 * branch. With no reviewed translation of its own yet, falls back to `t()`'s pt-BR fallback
 * (same contract as the rest of the app); the day a language fills in the real key, golPl
 * follows along with no code change needed here.
 */
export const golPl = (lang: string, n: number) => {
  // Same fix as w() in Manchete.tsx: \s* (not a literal space) so CJK templates with no
  // space before the word ("{n}ゴール") don't leak a stray "{n}" into the plural text.
  const semContagem = (chave: string) => t(lang, chave).replace(/\{n\}\s*/, '');
  return plural(lang, n, { one: semContagem('recordeUnidadeGols_one'), other: semContagem('recordeUnidadeGols_other') });
};

/**
 * "Worth reliving" block (1 of 3 in Destaques): three DIFFERENT flavors of drama,
 * otherwise the block becomes an echo. Extracted as a pure function (same reason as
 * golPl/sinopse above) so the dictionary wiring — `prorrogacao` (reused, see
 * below)/`porqueViradaRegulamento`/`porqueGolUnico`/`porqueJogoAberto` (fixed phrases) and
 * `porqueViradaDe` (plural via tCount, the deficit size) — has a regression test with no
 * need to render the component.
 */
export function reviverPorques(janela: Linha[], lang: string): { m: Linha; porque: string }[] {
  const peso = (m: Linha) => (m.otSeconds != null ? 100 : 0) + (m.virada ? 50 : 0) + m.maxDeficit * 10
    + (Math.abs(m.myScore - m.theirScore) === 1 ? 15 : 0) + m.myScore + m.theirScore;
  const ord = janela.slice().sort((a, b) => peso(b) - peso(a));
  const usados = new Set<number>();
  const reviver: { m: Linha; porque: string }[] = [];
  const põe = (m: Linha | undefined, porque: string) => {
    if (m && !usados.has(m.id)) { usados.add(m.id); reviver.push({ m, porque }); }
  };
  // `porqueOt` used to duplicate the already-existing `prorrogacao` key (used elsewhere
  // as a title-case label). Reused instead, lowercased — same established pattern as
  // `t('prorrogacao').toLowerCase()` in MatchAggregates.tsx/MatchFlow.tsx for inline mid-
  // sentence use. Byte-identical to the old `porqueOt` for pt-BR and en
  // (the lowercase word for overtime); other languages may read slightly differently, which is fine — a single
  // source of truth per language beats two independently-drifting translations.
  põe(ord.find((m) => m.otSeconds != null), t(lang, 'prorrogacao').toLowerCase());
  põe(ord.find((m) => m.otSeconds == null && m.virada), t(lang, 'porqueViradaRegulamento'));
  põe(ord.find((m) => m.otSeconds == null && !m.virada && Math.abs(m.myScore - m.theirScore) === 1), t(lang, 'porqueGolUnico'));
  for (const m of ord) {
    if (reviver.length >= 3) break;
    if (peso(m) >= 50) põe(m, m.virada ? tCount(lang, 'porqueViradaDe', m.maxDeficit) : t(lang, 'porqueJogoAberto'));
  }
  return reviver;
}

/** Three blocks of three, recalculated on every period switch and every language switch. */
function Destaques({ janela }: { janela: Linha[] }) {
  const { lang, t } = useT();
  const blocos = useMemo(() => {
    if (janela.length === 0) return [];
    const reviver = reviverPorques(janela, lang);

    const melhores = janela.slice().sort((a, b) => b.rating - a.rating || b.score - a.score).slice(0, 3)
      .map((m, i) => ({ m, porque: t('maiorNota').replace('{n}', String(i + 1)) }));

    /* 3. window records: each one by a different criterion */
    const rec: { m: Linha; porque: string }[] = [];
    const usadosR = new Set<number>();
    const põeR = (m: Linha | undefined, porque: string) => {
      if (m && !usadosR.has(m.id)) { usadosR.add(m.id); rec.push({ m, porque }); }
    };
    const forte = janela.filter((m) => m.bestGoalSpeed != null).sort((a, b) => b.bestGoalSpeed! - a.bestGoalSpeed!)[0];
    põeR(forte, forte ? `${Math.round(forte.bestGoalSpeed!)} km/h` : '');
    põeR(janela.slice().sort((a, b) => (b.myScore - b.theirScore) - (a.myScore - a.theirScore))[0], t('maiorGoleada'));
    põeR(janela.slice().sort((a, b) => (b.myScore + b.theirScore) - (a.myScore + a.theirScore))[0], t('maisGolsPartida'));
    for (const m of janela.slice().sort((a, b) => b.goals - a.goals)) {
      if (rec.length >= 3) break;
      põeR(m, `${m.goals} ${t('golsSeus')}`);
    }

    return [
      { titulo: t('tituloReviver'), sub: t('subReviver'), cls: 'b1', itens: reviver.slice(0, 3) },
      { titulo: t('tituloMelhorFutebol'), sub: t('subMelhorFutebol'), cls: 'b2', itens: melhores },
      { titulo: t('tituloRecordesJanela'), sub: t('subRecordesJanela'), cls: 'b3', itens: rec.slice(0, 3) },
    ];
  }, [janela, lang, t]);

  if (blocos.length === 0) return null;
  return (
    <div className="destaques">
      {blocos.map((b) => (
        <section key={b.cls} className={`bloco ${b.cls}`}>
          <h2>{b.titulo}</h2>
          <div className="sub muted">{b.sub}</div>
          {b.itens.length === 0 && <div className="muted vazio">{t('nadaNoPeriodo')}</div>}
          {b.itens.map(({ m, porque }) => (
            <a key={m.id} className="dest" href={`#/partidas/${m.id}`}>
              <span className="l1">
                <Chip m={m} />
                <span className="porque">{porque}</span>
                <RsBadge rs={m.rating} />
              </span>
              <span className="l2 muted">{sinopse(lang, m)}</span>
              <span className="l3 muted">
                {m.arena}{m.env ? ` · ${m.env}` : ''} · {fmtWhen(m.startedAt, Date.now(), lang)}
              </span>
            </a>
          ))}
        </section>
      ))}
    </div>
  );
}

/**
 * A sentence built only from what the match actually has — the listing's
 * deterministic synopsis. The only place in the portal with several real plural
 * forms (gol/gols, goal/goals), hence Intl.PluralRules (golPl), not `n > 1 ? 's' : ''`.
 * The 6 rules became templates in `pt-BR/portal.ts`+`en/portal.ts`
 * (the `sinopse*` keys) — a single generator, dictionary-driven; the
 * `if (lang === 'en')` branch (sinopseEn) is gone. Exported for the regression test
 * (Matches.test.ts) — not used outside Matches.tsx.
 */
export function sinopse(lang: string, m: Linha): string {
  if (m.otSeconds != null) return fmt(t(lang, 'sinopseOt'), { ot: m.otSeconds });
  if (m.virada) {
    return fmt(t(lang, 'sinopseVirada'), { n: m.maxDeficit, golPl: golPl(lang, m.maxDeficit), meu: m.myScore, dele: m.theirScore });
  }
  if (m.outcome === 'loss' && m.maxDeficit === 0) return t(lang, 'sinopseSemDeficit');
  if (m.goals >= 2) return fmt(t(lang, 'sinopseGols'), { n: m.goals, golPl: golPl(lang, m.goals), chutes: m.shots });
  if (Math.abs(m.myScore - m.theirScore) >= 4) {
    const chave = m.outcome === 'win' ? 'sinopseGoleadaVenceu' : 'sinopseGoleadaPerdeu';
    return fmt(t(lang, chave), { meu: m.myScore, dele: m.theirScore });
  }
  return fmt(t(lang, 'sinopseDecidida'), { total: m.myScore + m.theirScore, diff: Math.abs(m.myScore - m.theirScore) });
}
