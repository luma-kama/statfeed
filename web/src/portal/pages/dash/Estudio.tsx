// web/src/portal/pages/dash/Estudio.tsx
// V1 · Estudio — the pre-game show for YOUR night: form, streak, automatic storylines,
// and the matches as lower-thirds. Answers "how am I doing RIGHT NOW".
import type { Overview } from '../../api';
import { dayKey, fmtNota, fmtWhen, notaPercentilLinha } from '../../format';
import { plural, t, tCount, useT } from '../../../i18n';
import { arenaLabel, Chip, Flags, RsBadge, tipMatch, tipPoint } from './shared';
import { recordDisplay } from '../../../records';

/**
 * "3 wins in a row" / "1 loss in a row" (and the same phrases in every language) — Intl.PluralRules.
 * A review finding (same pattern as golPl in Matches.tsx): it used to be
 * `lang === 'en' ? {…} : {…}` — a new language would always fall back to Portuguese, forever,
 * even once translated. Both words already exist BARE in the dictionary
 * (`vitoriaLabel_one/_other`, `derrotaLabel_one/_other` — a real `tCount` convention,
 * didn't even need golPl's strip) and the "in a row" suffix too
 * (`seguidaSing`/`seguidaPlural`) — driven by the engine, no per-language branch.
 */
export function streakLabel(lang: string, current: number): string {
  const n = Math.abs(current);
  const palavra = tCount(lang, current > 0 ? 'vitoriaLabel' : 'derrotaLabel', n);
  const seguida = plural(lang, n, { one: t(lang, 'seguidaSing'), other: t(lang, 'seguidaPlural') });
  return `${n} ${palavra} ${seguida}`;
}

export default function Estudio({ data }: { data: Overview }) {
  const { lang, t } = useT();
  const { stats: ST, stats7: ST7, series: S, recent: R, streaks, bests, reencontro } = data;
  const todayK = dayKey(new Date().toISOString());
  const today = S.filter((p) => dayKey(p.startedAt) === todayK);
  const todayW = today.filter((p) => p.outcome === 'win').length;
  const d7 = ST7.avgRating - ST.avgRating;

  const saveB = bests.find((b) => b.id === 'saves');
  const speedB = bests.find((b) => b.id === 'goalSpeed');
  const re = reencontro[0];

  /* 0→10 dial */
  const rD = 74;
  const circ = 2 * Math.PI * rD;

  /* form tape: last 30 */
  const tape = S.slice(-30);
  const TW = 1120;
  const bw = tape.length > 0 ? TW / tape.length : TW;

  return (
    <div className="dash">
      <div className="v1-top">
        <div className="v1-form">
          <div className="eyebrow">{t('aForma')} · {t('ultimas10')}</div>
          <div className="v1-streak">
            {streaks.current !== 0 && <span className="hl num">{streakLabel(lang, streaks.current)}</span>}
            {streaks.current === 0 && t('serieAberta')}
          </div>
          <div className="v1-chips">
            {R.slice(0, 10).map((m, i) => (
              <span key={m.id} className={`form-chip ${m.outcome === 'win' ? 'w' : 'l'} ${i === 0 ? 'now' : ''}`} data-tip={tipMatch(m, lang)}>
                <b className={m.outcome === 'win' ? 'up' : 'down'}>{m.outcome === 'win' ? t('letraVitoria') : t('letraDerrota')}</b>
                <i className="num">{m.myScore}–{m.theirScore}</i>
              </span>
            )).reverse()}
          </div>
          <div className="v1-sub">
            <span>{t('hoje')} <b className="num">{todayW}{t('letraVitoria')}–{today.length - todayW}{t('letraDerrota')}</b></span>
            <span>{t('dias7')} <b className="num">{ST7.wins}{t('letraVitoria')}–{ST7.losses}{t('letraDerrota')}</b> · SFS <b className="num">{fmtNota(ST7.avgRating)}</b></span>
            <span>{t('melhorSequencia')} <b className="num">{streaks.best}</b></span>
          </div>
        </div>
        <div className="v1-rs">
          <div className="eyebrow">{t('statfeedScoreMedio')} · {t('desdeSempreMin')}</div>
          <div className="v1-rs-dial">
            <svg viewBox="0 0 168 168">
              <circle cx="84" cy="84" r={rD} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="9" />
              <circle
                cx="84" cy="84" r={rD} fill="none" stroke="var(--amber-chip)" strokeWidth="9" strokeLinecap="round"
                strokeDasharray={`${circ * (ST.avgRating / 10)} ${circ}`} transform="rotate(-90 84 84)"
              />
            </svg>
            <div className="v1-rs-val"><b className="num">{fmtNota(ST.avgRating, 2)}</b><i>{t('de10')}</i></div>
          </div>
          {/* percentile glued to the number — disappears when the base doesn't have a frozen rating yet */}
          {ST.notaPercentil && <div className="v1-rs-delta">{notaPercentilLinha(lang, ST.notaPercentil)}</div>}
          <div className="v1-rs-delta">
            {t('ultimos7Dias')}: <b className={`num ${d7 >= 0 ? 'up' : 'down'}`}>{d7 >= 0 ? '▲' : '▼'} {fmtNota(Math.abs(d7))}</b>
          </div>
        </div>
      </div>

      <div className="v1-stories">
        {saveB && (
          <div className="story">
            <div className="eyebrow">{t('recordeRecente')}</div>
            <h4>{recordDisplay(t, lang, saveB.id, saveB.value, saveB.display)} {t('numaPartida')}</h4>
            <p>{saveB.at ? fmtWhen(saveB.at, Date.now(), lang) : ''} — {t('melhorMarcaDefensiva')}</p>
          </div>
        )}
        {speedB && (
          <div className="story orange">
            <div className="eyebrow">{t('oCanhao')}</div>
            <h4>{recordDisplay(t, lang, speedB.id, speedB.value, speedB.display)}</h4>
            <p>{t('golMaisForteTemporada')}{speedB.at ? `, ${new Date(speedB.at).toLocaleDateString(lang, { day: 'numeric', month: 'long' })}` : ''}.</p>
          </div>
        )}
        {re && (
          <div className="story blue">
            <div className="eyebrow">{t('reencontroTitulo')}</div>
            <h4>{re.name} · {re.n}×</h4>
            <p>{t('oRandomQueMaisCruzou')}</p>
          </div>
        )}
      </div>

      {tape.length > 0 && (
        <div className="v1-tape">
          <div className="eyebrow">SFS · {tCount(lang, 'partidasContagem', tape.length)}</div>
          <svg viewBox={`0 0 ${TW} 170`} style={{ width: '100%', display: 'block', marginTop: 10 }}>
            <line x1="0" y1="140" x2={TW} y2="140" stroke="rgba(255,255,255,0.12)" />
            <line x1="0" y1={140 - (5 / 10) * 128} x2={TW} y2={140 - (5 / 10) * 128} stroke="rgba(255,255,255,0.06)" strokeDasharray="4 5" />
            <text x="4" y={140 - (5 / 10) * 128 - 5} fontSize="11" fill="rgba(232,238,252,0.35)">SFS 5</text>
            {tape.map((p, i) => {
              const h = (p.rating / 10) * 128;
              const last = i === tape.length - 1;
              return (
                <g key={p.startedAt} data-tip={tipPoint(p, lang)}>
                  <rect x={i * bw + 2} y="0" width={bw - 4} height="140" fill="transparent" />
                  <rect x={i * bw + 2} y={140 - h} width={bw - 4} height={h} rx="3" fill={last ? 'var(--amber)' : 'var(--amber-chip)'} opacity={last ? 1 : 0.55} />
                  <rect x={i * bw + 2} y="148" width={bw - 4} height="8" rx="2" fill={p.outcome === 'win' ? 'var(--win-c)' : 'var(--loss-c)'} opacity="0.8" />
                </g>
              );
            })}
          </svg>
        </div>
      )}

      <div className="eyebrow" style={{ fontSize: 13, marginBottom: 8 }}>{t('ultimasPartidas')}</div>
      <div className="v1-head">
        <span>{t('quando')}</span><span>{t('arena')}</span><span>{t('placar')}</span><span>{t('minhaLinha')}</span><span>{t('pts')}</span><span>{t('rsHeader')}</span><span></span>
      </div>
      <div className="v1-rows">
        {R.map((m) => {
          const a = arenaLabel(m.map);
          return (
            <div key={m.id} className="v1-row clickable" onClick={() => { window.location.hash = `#/partidas/${m.id}`; }}>
              <span className="when num">{fmtWhen(m.startedAt, Date.now(), lang)}</span>
              <span className="arena">{a.name} {a.env && <i>· {a.env}</i>}</span>
              <span><Chip m={m} /></span>
              <span className="lineup num"><b>{m.goals}</b>{t('sigGols')} · <b>{m.assists}</b>{t('sigAssist')} · <b>{m.saves}</b>{t('sigDefesas')} · <b>{m.demos}</b>{t('sigDemos')}</span>
              <span className="num" style={{ color: 'var(--muted-c)' }}>{m.score}</span>
              <span><RsBadge rs={m.rating} /></span>
              <span><Flags m={m} /></span>
            </div>
          );
        })}
        {R.length === 0 && <div className="muted" style={{ padding: 12 }}>{t('nenhumaPartidaAinda')}</div>}
      </div>
    </div>
  );
}
