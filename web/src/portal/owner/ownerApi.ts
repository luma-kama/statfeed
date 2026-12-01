// web/src/portal/owner/ownerApi.ts
// The portal's client for the Owner routes (multi-profile owner): one Owner, several Profiles.
// Contract: shared/dto.ts (`OwnerMe`). Errors are told apart by `ApiCodeError.code`, never by HTTP status.
import type { OwnerMe } from '../../../../shared/dto.js';
import { get, send, maskIfSynthetic } from '../api';

export type { OwnerMe, OwnerCandidate, OwnerProfileDto } from '../../../../shared/dto.js';

/** `POST /api/me` answer: the new state plus how many matches had a null `result` filled in. */
export type ClaimResult = OwnerMe & { ok: true; resultsFilled: number };

/** Error codes the screen reacts to (the server's two 409s plus the 404 of a profile that is gone). */
export const OWNER_CODES = {
  /** `POST /api/me`: the player already shared a match with a confirmed profile — needs `confirm: true` */
  sharesMatches: 'profile_shares_matches',
  /** `POST /api/me/dismiss` of a profile that is already the Owner's — the list is stale, GET again */
  isConfirmed: 'profile_is_confirmed',
  /** `DELETE /api/me/:id` of a profile that is not confirmed (anymore) */
  profileNotFound: 'profile_not_found',
} as const;

/**
 * Whatever came back, as an `OwnerMe`. A stub or an old server without the new fields (or a payload that
 * is not an OwnerMe at all) reads as the zero state — it must never break the page that asked.
 */
export function normalizeMe(raw: unknown): OwnerMe {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<OwnerMe>;
  return {
    primaryId: typeof r.primaryId === 'string' ? r.primaryId : null,
    name: typeof r.name === 'string' ? r.name : null,
    profiles: Array.isArray(r.profiles) ? r.profiles : [],
    candidates: Array.isArray(r.candidates) ? r.candidates : [],
    suggestions: r.suggestions === 'off' ? 'off' : 'on',
    orphanMatches: typeof r.orphanMatches === 'number' ? r.orphanMatches : 0,
  };
}

const post = async <T>(method: string, url: string, body?: unknown): Promise<T> =>
  maskIfSynthetic(await send<T>(method, url, body));

export const ownerApi = {
  me: async (): Promise<OwnerMe> => normalizeMe(await get<unknown>('/api/me')),
  /** adds a profile to the career (never replaces); `confirm` is the second confirmation of the 409 */
  claim: async (primaryId: string, confirm = false): Promise<ClaimResult> => {
    const r = await post<ClaimResult>('POST', '/api/me', confirm ? { primaryId, confirm: true } : { primaryId });
    return { ...normalizeMe(r), ok: true, resultsFilled: typeof r.resultsFilled === 'number' ? r.resultsFilled : 0 };
  },
  /** removes a profile from the career; nothing is deleted, the matches come back if it is added again */
  remove: async (primaryId: string): Promise<OwnerMe> =>
    normalizeMe(await post('DELETE', `/api/me/${encodeURIComponent(primaryId)}`)),
  /** "that is not me": the server dismisses exactly this player, one by one */
  dismiss: async (primaryId: string): Promise<OwnerMe> =>
    normalizeMe(await post('POST', '/api/me/dismiss', { primaryId })),
  /** `false` = "I have no other account": the server stops marking candidates as `suggested` */
  setSuggestions: async (enabled: boolean): Promise<OwnerMe> =>
    normalizeMe(await post('POST', '/api/me/suggestions', { enabled })),
};
