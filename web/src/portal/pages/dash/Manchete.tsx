// web/src/portal/pages/dash/Manchete.tsx
// V2 · Manchete — the editorial desk: one number becomes the headline, the rest supports it.
// The whole season in one chart with zones and annotations; matches per day.
import type { Overview } from '../../api';
import type { PersonalBest } from '../../api';
import { dayTitle, fmtNota, movingAverage, nf } from '../../format';
import { plural, t, tCount, useT } from '../../../i18n';
import { arenaLabel, Chip, Flags, groupByDay, RsBadge, tipPoint } from './shared';
import { recordDisplay, recordLabel } from '../../../records';

const FICHA = ['rating', 'goalSpeed', 'winStreak', 'goals', 'score', 'rout', 'saves', 'overtime'];

/**
 * Pluralized word from an existing dictionary key, in the FRAME's language
 * (`frameLang` — literal 'en' or 'pt-BR', not the screen's `lang`) — drops the
 * `"{n} "` prefix from counting keys (`recordeUnidadeGols_*`/`recordeUnidadeAssists_*`/
 * `partidasContagem_*`, the same technique as golPl in Matches.tsx); already-bare
 * keys (`vitoriaLabel_*`) go through the replace with no effect (a safe no-op).
 */
const w = (frameLang: string, n: number, base: string) => {
  // \s* (not a literal space): ja/zh templates have no space before the word
  // ("{n}試合") — a literal `.replace('{n} ', '')` left a stray "{n}" in CJK output,
  // a real bug that the ja/de coverage of deck() was the first to exercise.
  const semContagem = (chave: string) => t(frameLang, chave).replace(/\{n\}\s*/, '');
  return plural(frameLang, n, { one: semContagem(`${base}_one`), other: semContagem(`${base}_other`) });
};

/**
 * Opening paragraph ("That's X wins in Y matches, with..."), pluralized via
 * Intl.PluralRules. A review finding (same pattern as golPl):
 * the WORDS (the pt-BR and English ones for win, match, goal and assist)
 * used to be hardcoded in local arrays, duplicating text that already exists in
 * the dictionary (`vitoriaLabel_*`, `partidasContagem_*`, `recordeUnidadeGols_*`,
 * `recordeUnidadeAssists_*`) — now they come from there via `w()`, a single source, with no
 * retyping the same word in two places.
 *
 * The FRAME itself (the paragraph's glue — "That's", "with", "MVPs"... and their pt-BR
 * equivalents) used to be an `if (lang === 'en')` branch, so every other language fell
 * back to pt-BR forever. It's now a dictionary template (`mancheteDeck`, `{placeholder}`
 * style, filled for all 11 languages) — the optional "best night" clause is its own key
 * (`mancheteMelhorNoite`) so its punctuation/word order can differ per language too.
 */
export function deck(lang: string, ST: Overview['stats'], ratingB: PersonalBest | undefined): string {
  // Every value below is dictionary/translator text (w()) or a formatted number
  // (fmtNota/String) — none of it is meant as a REGEX REPLACEMENT PATTERN, but
  // `String.replace(pattern, someString)` special-cases `$&`/`$$`/`$1`/… in `someString`
  // even when `pattern` is a plain string. A function replacer sidesteps that: its return
  // value is inserted literally, `$` and all.
  const bestNote = ratingB ? t(lang, 'mancheteMelhorNoite').replace('{rating}', () => fmtNota(ratingB.value)) : '';
  return t(lang, 'mancheteDeck')
    .replace('{wins}', () => String(ST.wins)).replace('{vitoriaPl}', () => w(lang, ST.wins, 'vitoriaLabel'))
    .replace('{matches}', () => String(ST.matches)).replace('{partidasPl}', () => w(lang, ST.matches, 'partidasContagem'))
    .replace('{goals}', () => String(ST.goals)).replace('{golsPl}', () => w(lang, ST.goals, 'recordeUnidadeGols'))
    .replace('{assists}', () => String(ST.assists)).replace('{assistsPl}', () => w(lang, ST.assists, 'recordeUnidadeAssists'))
    .replace('{mvps}', () => String(ST.mvps))
    .replace('{avgRating}', () => fmtNota(ST.avgRating, 2))
    .replace('{bestNote}', () => bestNote);
}

export default function Manchete({ data }: { data: Overview }) {
  const { lang, t } = useT();
  const { stats: ST, series: S, recent: R, streaks, bests } = data;
  const first = S.length > 0 ? new Date(S[0].startedAt) : null;
  const ratingB = bests.find((b) => b.id === 'rating');

  /* season chart: points + moving average(7) + tier zones */
  const W = 860, H = 300, PL = 30, PR = 12, PT = 10, PB = 24;
  const iw = W - PL - PR, ih = H - PT - PB;
  const x = (i: number) => PL + (i / Math.max(1, S.length - 1)) * iw;
  const y = (v: number) => PT + (1 - v / 10) * ih;
  const ma = movingAverage(S.map((p) => p.rating), 7);
  const maPath = ma.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const best = S.reduce((a, p, i) => (p.rating > S[a].rating ? i : a), 0);

  return (
    <div className="dash">
      <div className="v2-hero">
        <div className="eyebrow">
          {first ? `${t('desdeLabel')} ${first.toLocaleDateString(lang, { day: 'numeric', month: 'long' })} · ${tCount(lang, 'partidasContagem', ST.matches)}` : t('semPartidasAindaMin')}
        </div>
        <h1 className="v2-headline"><span className="hl num">{nf(ST.winRate)}%</span> {t('aproveitamentoDe')}</h1>
        <p className="v2-deck">{deck(lang, ST, ratingB)}</p>
        <div className="v2-band">
          <div className="v2-kpi lead"><b className="num">{fmtNota(ST.avgRating, 2)}</b><i>{t('statfeedScoreMedio')}</i></div>
          <div className="v2-kpi"><b className="num">{ST.wins}·{ST.losses}</b><i>{t('vd')}</i></div>
          <div className="v2-kpi"><b className="num">{nf(ST.perGame.goals)}</b><i>{t('gpKpi')}</i></div>
          <div className="v2-kpi"><b className="num">{nf(ST.shotAccuracy)}%</b><i>{t('precisaoChute')}</i></div>
          <div className="v2-kpi"><b className="num">{streaks.best}</b><i>{t('melhorSequencia')}</i></div>
        </div>
      </div>

      <div className="v2-cols">
        <div className="v2-chart-panel">
          <div className="eyebrow">{t('temporadaPartidaAPartida')}</div>
          {S.length > 0 && (
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block', marginTop: 10 }}>
              <rect x={PL} y={y(10)} width={iw} height={y(7) - y(10)} fill="rgba(74,222,128,0.045)" />
              <rect x={PL} y={y(5)} width={iw} height={y(0) - y(5)} fill="rgba(248,113,113,0.045)" />
              {[0, 5, 7, 10].map((v) => (
                <g key={v}>
                  <line x1={PL} y1={y(v)} x2={W - PR} y2={y(v)} stroke="rgba(255,255,255,0.07)" />
                  <text x={PL - 6} y={y(v) + 4} fontSize="11" textAnchor="end" fill="rgba(232,238,252,0.35)" className="num">{v}</text>
                </g>
              ))}
              {S.map((p, i) => (
                <circle key={p.startedAt} cx={x(i)} cy={y(p.rating)} r="3" fill="rgba(232,238,252,0.28)" data-tip={tipPoint(p, lang, `<br>${t('mediaMovel')}: ${fmtNota(ma[i], 2)}`)} />
              ))}
              <path d={maPath} fill="none" stroke="var(--amber-chip)" strokeWidth="2.5" strokeLinejoin="round" />
              <circle cx={x(best)} cy={y(S[best].rating)} r="5.5" fill="var(--amber)" stroke="#070c16" strokeWidth="2" />
              <text x={Math.min(x(best), W - 120)} y={y(S[best].rating) - 10} fontSize="12.5" fontWeight="700" fill="var(--amber)">
                {t('notaAMelhor').replace('{n}', fmtNota(S[best].rating))}
              </text>
              <text x={PL + 4} y={y(7) + 14} fontSize="10.5" fill="rgba(74,222,128,0.6)" letterSpacing="1.5">{t('zonaBoa')}</text>
              <text x={PL + 4} y={y(0) - 6} fontSize="10.5" fill="rgba(248,113,113,0.55)" letterSpacing="1.5">{t('zonaRuim')}</text>
            </svg>
          )}
          {S.length === 0 && <div className="chart-empty muted">{t('semPartidasNoPeriodo')}</div>}
        </div>
        <div className="v2-ficha">
          <div className="eyebrow" style={{ marginBottom: 6 }}>{t('fichaDeRecordes')}</div>
          {FICHA.map((id) => bests.find((b) => b.id === id)).filter((b): b is PersonalBest => b !== undefined).map((b) => (
            <div key={b.id} className="v2-best">
              <div>
                <div className="label">{recordLabel(t, b.id, b.label).toLowerCase()}</div>
                <b className="num">{recordDisplay(t, lang, b.id, b.value, b.display)}</b>
              </div>
              <span className="at">{b.at ? new Date(b.at).toLocaleDateString(lang, { day: '2-digit', month: '2-digit' }) : ''}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="v2-days">
        {groupByDay(R).map(([k, ms]) => {
          const w = ms.filter((m) => m.outcome === 'win').length;
          return (
            <div key={k}>
              <div className="v2-day-head">
                <h3>{dayTitle(k, Date.now(), lang)}</h3>
                <span className="sum num">{w}{t('letraVitoria')}–{ms.length - w}{t('letraDerrota')} · {t('statfeedScoreMedio')} {fmtNota(ms.reduce((s, m) => s + m.rating, 0) / ms.length)}</span>
              </div>
              <div className="v2-match-grid">
                {ms.map((m) => {
                  const a = arenaLabel(m.map);
                  return (
                    <div key={m.id} className="v2-card clickable" onClick={() => { window.location.hash = `#/partidas/${m.id}`; }}>
                      <div className="top"><Chip m={m} /><span><RsBadge rs={m.rating} /><Flags m={m} /></span></div>
                      <div className="box"><span>{a.name}</span><span className="hour num">{new Date(m.startedAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}</span></div>
                      <div className="box num"><span><b>{m.goals}</b>{t('sigGols')} · <b>{m.assists}</b>{t('sigAssist')} · <b>{m.saves}</b>{t('sigDefesas')}</span><span><b>{m.score}</b> {t('pts').toLowerCase()}</span></div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
