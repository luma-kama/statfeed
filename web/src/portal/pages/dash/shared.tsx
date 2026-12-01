// web/src/portal/pages/dash/shared.tsx
// Pieces shared by the three dashboards (Estudio/Manchete/Cockpit): the scoreline chip,
// the SFS badge by tier, match flags, the delegated tooltip, and derivatives.
import { useEffect, useRef } from 'react';
import { parseArena, ratingTier } from '../../../hud/format';
import type { RatingPoint, RecentMatch } from '../../api';
import { dayKey, fmtNota, fmtWhen } from '../../format';
import { t, useT } from '../../../i18n';

/** Friendly arena name ("Mannfield · rain"). Reuses the HUD's parser. */
export function arenaLabel(asset: string | null): { name: string; env: string | null } {
  const a = parseArena(asset);
  return { name: a.name, env: a.environment ? a.environment.toLowerCase() : null };
}

/** Scoreline chip: W/L never by color alone — letter + score together ("V/D" in pt, "W/L" in en).
 *
 * `abandoned` (post-outage resume) is neither a W nor an L: a NEUTRAL chip — red here
 * would say "you lost" about a match nobody finished. The dash takes the letter's
 * place so the column stays aligned, and the full word goes in the `aria-label`
 * (and in the seal next to it, in the listing): color + dash alone don't tell what happened.
 * The dashboards pass `RecentMatch`, which stays binary — only the listing widens it. */
export function Chip({ m }: { m: { outcome: 'win' | 'loss' | 'abandoned'; myScore: number; theirScore: number } }) {
  const { t } = useT();
  const cls = { win: 'w', loss: 'l', abandoned: 'a' }[m.outcome];
  const letra = { win: t('letraVitoria'), loss: t('letraDerrota'), abandoned: '—' }[m.outcome];
  return (
    <span className={`chip ${cls}`} aria-label={m.outcome === 'abandoned' ? t('abandonada') : undefined}>
      <span className="vd">{letra}</span>
      <span className="num">{m.myScore}–{m.theirScore}</span>
    </span>
  );
}

export function RsBadge({ rs }: { rs: number }) {
  return <span className={`rs-badge num ${ratingTier(rs) ?? ''}`}>{fmtNota(rs)}</span>;
}

/** MVP / OT / hat-trick / "carried and lost" for the match.
 * carried comes from the SERVER (a single rule); the local fallback only covers
 * an old server payload with no such field. */
export function Flags({ m }: { m: RecentMatch }) {
  const { t } = useT();
  return (
    <>
      {m.mvp && <span className="flag mvp">MVP</span>}
      {m.otSeconds != null && <span className="flag ot">OT</span>}
      {m.goals >= 3 && <span className="flag hat">HAT-TRICK</span>}
      {(m.carried ?? (m.outcome === 'loss' && m.rating >= 8.0)) && <span className="flag carried">{t('carregouBadge')}</span>}
    </>
  );
}

/* Delegated tooltip: a single fixed div; any element with data-tip
   (HTML already escaped by whoever builds it) gets hover. */

/** Escapes API text for a tooltip's HTML string (`<Tips/>` assigns it to `innerHTML`). `String()` first: the types promise
 *  a string, the wire does not, and an escape that throws would take the whole chart down. */
export const esc = (s: unknown): string => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function tipMatch(m: RecentMatch, lang: string): string {
  const a = arenaLabel(m.map);
  return (
    `<span class="tt-title">${m.outcome === 'win' ? t(lang, 'vitoria') : t(lang, 'derrota')} ${m.myScore}–${m.theirScore}</span><br>` +
    `<span class="tt-muted">${esc(fmtWhen(m.startedAt, Date.now(), lang))} · ${esc(a.name)}</span><br>` +
    `SFS ${fmtNota(m.rating)} · ${m.goals}${t(lang, 'sigGols')} ${m.assists}${t(lang, 'sigAssist')} ${m.saves}${t(lang, 'sigDefesas')}`
  );
}

export function tipPoint(p: RatingPoint, lang: string, extra = ''): string {
  return (
    `<span class="tt-title">SFS ${fmtNota(p.rating)}</span><br>` +
    `<span class="tt-muted">${esc(fmtWhen(p.startedAt, Date.now(), lang))} · ${p.outcome === 'win' ? t(lang, 'vitoria').toLowerCase() : t(lang, 'derrota').toLowerCase()}</span>${extra}`
  );
}

export function Tips() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tt = ref.current;
    if (!tt) return;
    const move = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target.closest('[data-tip]') : null;
      if (!el) {
        tt.style.display = 'none';
        return;
      }
      tt.innerHTML = (el as HTMLElement).dataset.tip ?? '';
      tt.style.display = 'block';
      tt.style.left = `${Math.min(e.clientX + 14, window.innerWidth - tt.offsetWidth - 10)}px`;
      tt.style.top = `${Math.min(e.clientY + 14, window.innerHeight - tt.offsetHeight - 10)}px`;
    };
    document.addEventListener('mousemove', move);
    return () => document.removeEventListener('mousemove', move);
  }, []);
  return <div className="tooltip" ref={ref} />;
}

/** Matches grouped by LOCAL day, original order preserved. */
export function groupByDay<T extends { startedAt: string }>(items: T[]): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const it of items) {
    const k = dayKey(it.startedAt);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(it);
  }
  return [...map.entries()];
}
