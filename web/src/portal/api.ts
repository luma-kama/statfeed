// web/src/portal/api.ts
import { t } from '../i18n';
import type { ApiError } from '../../../shared/dto.js';
import { maskNames } from './maskNames';

// Single point of translation for API errors. The server sends
// `{ error, code }` (ApiError, shared/dto.ts) — `code` is stable and becomes the
// `err<PascalCase(code)>` key in the dictionary (the pt-BR/en/err.ts pair); the
// language comes from `document.documentElement.lang`, which `aplicarIdioma`
// (web/src/i18n/index.ts) already keeps updated from the Portal's boot — no
// React context needs to come in here. A `code` with no translated key (or a
// response with no `code`) falls back to the server's raw `error`; with no
// JSON body at all (a network/proxy error), it falls back to the usual
// "url → status".
function errKey(code: string): string {
  return 'err' + code.split('_').map((p) => p[0].toUpperCase() + p.slice(1)).join('');
}

/** An API failure that keeps the server's `code` (the stable discriminator — callers must never branch on HTTP status). */
export class ApiCodeError extends Error {
  readonly code: string | undefined;
  readonly status: number;
  /** the rest of the error body (e.g. `matches` of a `profile_shares_matches`), as the server sent it */
  readonly details: Record<string, unknown>;
  constructor(message: string, code: string | undefined, status: number, details: Record<string, unknown> = {}) {
    super(message);
    // no `this.name` on purpose: pages that show `String(e)` print "Error: …" exactly as before this class existed
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function apiError(url: string, r: Response): Promise<ApiCodeError> {
  let body: Partial<ApiError> | null = null;
  try { body = await r.json(); } catch { /* body isn't JSON */ }
  if (!body?.error) return new ApiCodeError(`${url} → ${r.status}`, undefined, r.status);
  if (body.code) {
    const lang = document.documentElement.lang || 'pt-BR';
    const key = errKey(body.code);
    const translated = t(lang, key);
    if (translated !== key) return new ApiCodeError(translated, body.code, r.status, { ...body });
  }
  return new ApiCodeError(body.error, body.code, r.status, { ...body });
}

// Nicks in public media: a capture flag
// for public media, same precedence as `?skin=`/`?vitrine=` — only
// ?names=synthetic turns it on; any other value or its absence = untouched production.
// No persistence (it's not a preference, it's a session/capture flag).
function namesSynthetic(): boolean {
  return new URLSearchParams(window.location.search).get('names') === 'synthetic';
}

/** Applies the `?names=synthetic` mask to a payload `send()` returned (`get()` already does it by itself). */
export function maskIfSynthetic<T>(data: T): T {
  return namesSynthetic() ? maskNames(data) : data;
}

export async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw await apiError(url, r);
  const data = (await r.json()) as T;
  return namesSynthetic() ? maskNames(data) : data;
}
export async function send<T>(method: string, url: string, body?: unknown): Promise<T> {
  // an empty body needs to be '{}': the json header is fixed and Fastify rejects a
  // missing body with FST_ERR_CTP_EMPTY_JSON_BODY (a review finding — /api/tournament/start)
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  if (!r.ok) throw await apiError(url, r);
  return r.json() as Promise<T>;
}

// The HTTP payload DTOs live in shared/dto.ts, imported both here and by
// server/src/stats.ts — one single definition per contract, no more manual copies. Direct
// relative import with a .js extension: NodeNext (server) requires it; "bundler" (here) accepts
// the same way of writing it, so no tsconfig needs to change.
export type {
  PeriodStats, MyMatch, MatchListRow, RatingPoint, RecentMatch, PersonalBest,
  StyleBadge, MatchPlayerRow, TimelineEvent, MatchDetail, CatalogEntry,
  // Stats page (GET /api/stats/totals)
  StatTotals, StatExtreme, SplitLine,
} from '../../../shared/dto.js';
import type { PeriodStats, RatingPoint, RecentMatch, PersonalBest } from '../../../shared/dto.js';

export interface Streaks { current: number; best: number; isRecord: boolean; bestAt: string | null }
/** Payload of /api/stats/overview — everything the V1/V2/V3 dashboards consume. */
export interface Overview {
  stats: PeriodStats;
  stats7: PeriodStats;
  series: RatingPoint[];
  recent: RecentMatch[];
  bests: PersonalBest[];
  streaks: Streaks;
  reencontro: { name: string; n: number }[];
}
export interface Setting { key: string; value: string | null }
