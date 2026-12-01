// web/src/portal/owner/useOwnerMe.ts
// State of the Owner's profiles for the portal (Dashboard card + Settings › Your profiles).
// Nothing lives only in the browser: every answer goes to the server and the screen re-reads what it returns
// (no localStorage — reloading the page shows the same state). Errors are told apart by `code`.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiCodeError } from '../api';
import { OWNER_CODES, ownerApi, type OwnerCandidate, type OwnerMe, type OwnerProfileDto } from './ownerApi';

/** What the screen says right after an answer (and, for `entered`, offers "desfazer"). */
export type OwnerNotice =
  | { kind: 'entered'; primaryId: string; name: string; entered: number }
  | { kind: 'undone'; primaryId: string; name: string }
  /** one or more players were answered "not me": says where they went and how to bring them back */
  | { kind: 'dismissed' }
  | { kind: 'stale' };

/** `needs-confirm` carries the match count from the 409 body (the list on screen may be stale: never trust `c.sharedMatches` there). */
export type ClaimOutcome = { kind: 'ok' } | { kind: 'failed' } | { kind: 'needs-confirm'; sharedMatches: number };

/**
 * After an action that changes the list, answers about CANDIDATES are refused for this long. Rows shift under the pointer
 * when one disappears, so the second click of a double click (100-250 ms) would land on the NEIGHBOUR — dismissing or,
 * worse, adding a different player to the career. Local answers take a few ms, so the window is what protects, not `busy`.
 */
export const CANDIDATE_LOCK_MS = 400;

export interface OwnerState {
  me: OwnerMe | null;
  /** first load: the screen shows "loading", never "no profile" */
  loading: boolean;
  /** the first load failed (the pages that only show a card stay silent; Settings offers a retry) */
  loadError: string | null;
  busy: boolean;
  /** the short window after a list change in which candidate answers are refused (the buttons show it as disabled) */
  locked: boolean;
  /** failure of the last action, already readable */
  actionError: string | null;
  notice: OwnerNotice | null;
  reload: () => Promise<void>;
  clearNotice: () => void;
  /** "It's mine" — adds the profile to the career; `needs-confirm` = the 409 `profile_shares_matches` (ask again, then `confirm: true`) */
  claim: (c: OwnerCandidate, confirm?: boolean) => Promise<ClaimOutcome>;
  /** "Undo" right after an "It's mine" */
  undo: () => Promise<void>;
  /** "Remove" a confirmed profile (the screen has already said what changes) */
  remove: (p: OwnerProfileDto) => Promise<void>;
  /** "Not me" / "None of these": one dismissal per player, never an "all" call */
  dismiss: (ids: string[]) => Promise<void>;
  /** `false` = "I have no other account"; `true` = "Ask again" */
  setSuggestions: (enabled: boolean) => Promise<void>;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const codeOf = (e: unknown): string | undefined => (e instanceof ApiCodeError ? e.code : undefined);

/** `onCareerChange`: called after anything that changes the career numbers (add, undo, remove) so the page can refetch. */
export function useOwnerMe(onCareerChange?: () => void): OwnerState {
  const [me, setMe] = useState<OwnerMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<OwnerNotice | null>(null);
  const [locked, setLocked] = useState(false);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const inflight = useRef(false); // synchronous: `busy` state lags one render behind a fast double click
  const lockedUntil = useRef(0);
  const refused = () => inflight.current || Date.now() < lockedUntil.current;
  const lock = () => {
    lockedUntil.current = Date.now() + CANDIDATE_LOCK_MS;
    if (!alive.current) return;
    setLocked(true);
    if (lockTimer.current) clearTimeout(lockTimer.current);
    lockTimer.current = setTimeout(() => { if (alive.current) setLocked(false); }, CANDIDATE_LOCK_MS);
  };
  const career = useRef(onCareerChange);
  career.current = onCareerChange;

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; if (lockTimer.current) clearTimeout(lockTimer.current); };
  }, []);

  const reload = useCallback(async () => {
    try {
      const next = await ownerApi.me();
      if (!alive.current) return;
      setMe(next);
      setLoadError(null);
    } catch (e) {
      if (!alive.current) return;
      setLoadError(message(e));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  // Runs one mutation: busy flag, error text, stale-list handling. Returns the result, or undefined on failure.
  const run = useCallback(async <T extends OwnerMe>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (inflight.current) return undefined;
    inflight.current = true;
    setBusy(true);
    setActionError(null);
    try {
      const r = await fn();
      lock();
      if (alive.current) setMe(r);
      return r;
    } catch (e) {
      if (alive.current) {
        // 404 profile_not_found on a remove: the profile is gone already — refresh instead of showing an error
        if (codeOf(e) === OWNER_CODES.profileNotFound || codeOf(e) === OWNER_CODES.isConfirmed) {
          setNotice({ kind: 'stale' });
          await reload();
        } else setActionError(message(e));
      }
      return undefined;
    } finally {
      inflight.current = false;
      if (alive.current) setBusy(false);
    }
  }, [reload]);

  const claim = useCallback(async (c: OwnerCandidate, confirm = false): Promise<ClaimOutcome> => {
    if (refused()) return { kind: 'failed' };
    inflight.current = true;
    setBusy(true);
    setActionError(null);
    try {
      const r = await ownerApi.claim(c.primaryId, confirm);
      lock();
      if (!alive.current) return { kind: 'ok' };
      setMe(r);
      setNotice({ kind: 'entered', primaryId: c.primaryId, name: c.name, entered: c.matches });
      career.current?.();
      return { kind: 'ok' };
    } catch (e) {
      if (!alive.current) return { kind: 'failed' };
      if (codeOf(e) === OWNER_CODES.sharesMatches && !confirm) {
        const n = e instanceof ApiCodeError ? Number(e.details.matches) : NaN;
        return { kind: 'needs-confirm', sharedMatches: Number.isFinite(n) ? n : c.sharedMatches };
      }
      setActionError(message(e));
      return { kind: 'failed' };
    } finally {
      inflight.current = false;
      if (alive.current) setBusy(false);
    }
  }, []);

  const undo = useCallback(async () => {
    if (notice?.kind !== 'entered') return;
    const { primaryId, name } = notice;
    const r = await run(() => ownerApi.remove(primaryId));
    if (r && alive.current) { setNotice({ kind: 'undone', primaryId, name }); career.current?.(); }
  }, [notice, run]);

  const remove = useCallback(async (p: OwnerProfileDto) => {
    const r = await run(() => ownerApi.remove(p.primaryId));
    if (r && alive.current) { setNotice(null); career.current?.(); }
  }, [run]);

  const dismiss = useCallback(async (ids: string[]) => {
    if (refused()) return;
    inflight.current = true;
    setBusy(true);
    setActionError(null);
    let stale = false;
    let failure: string | null = null;
    let done = 0;
    // one by one, and a failure on one never aborts the others: `profile_is_confirmed` only means the list was old
    for (const id of ids) {
      try { await ownerApi.dismiss(id); done += 1; } catch (e) {
        if (codeOf(e) === OWNER_CODES.isConfirmed) stale = true;
        else failure = message(e);
      }
    }
    await reload();
    lock();
    inflight.current = false;
    if (!alive.current) return;
    if (stale) setNotice({ kind: 'stale' });
    else if (done > 0) setNotice({ kind: 'dismissed' });
    if (failure) setActionError(failure);
    setBusy(false);
  }, [reload]);

  const setSuggestions = useCallback(async (enabled: boolean) => {
    if (refused()) return;
    await run(() => ownerApi.setSuggestions(enabled));
  }, [run]);

  return {
    me, loading, loadError, busy, locked, actionError, notice,
    reload, clearNotice: () => setNotice(null), claim, undo, remove, dismiss, setSuggestions,
  };
}
