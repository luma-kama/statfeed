// web/src/hud/useHudSocket.ts
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { OwnerCandidate } from '../../../shared/dto';
import { initialHudState, reduce } from './state';
import { assertFrameShape, assertFrameSize, reportSkippedFrame, resetSkippedFrameLog } from './frameShape';
import { EMPTY_ROSTER, maskNames, parseNamesQuery, type MaskRoster } from './maskNames';
import { resolveMe, type MeRef, type ProfileRef } from './ownerMe';
import { decidePrompt, type OwnerPrompt } from './ownerPrompt';

/** What the between-matches screen needs to ask "is this profile also you?" (null = nothing to show). */
export interface OwnerPromptApi {
  /** what to ask, or null when only the confirmation strip is up */
  prompt: OwnerPrompt | null;
  /** nick of the profile just confirmed with "mine" — the strip says where to undo it, until the screen ends */
  confirmed: string | null;
  /** "mine": POST /api/me (adds, never replaces) */
  confirm: (primaryId: string) => Promise<void>;
  /** "not me" / "none of these": one POST /api/me/dismiss per profile ON SCREEN */
  dismiss: (primaryIds: readonly string[]) => Promise<void>;
  /** "I have no other account": POST /api/me/suggestions { enabled: false } */
  disableSuggestions: () => Promise<void>;
  /** "not now": valid for the session, writes nothing */
  snooze: () => void;
  /** last action failure, shown as a short line inside the question: 'failed' (retry) or 'portal'
   *  (`profile_shares_matches`: "mine anyway" lives in the portal). Clears on the next action. */
  error: 'failed' | 'portal' | null;
}

interface OwnerState {
  loaded: boolean;
  profiles: ProfileRef[];
  compat: MeRef;
  candidates: OwnerCandidate[];
  suggestions: 'on' | 'off';
}

/** after an action, no other one is accepted for this long (the portal uses the same 400 ms) */
const ACTION_COOLDOWN_MS = 400;

const NO_OWNER: OwnerState = { loaded: false, profiles: [], compat: { primaryId: null, name: null }, candidates: [], suggestions: 'on' };

/** Reads the `GET /api/me` body (or a mutation's reply, same shape). An old stub answering only
 *  `{ primaryId, name }` becomes a one-profile list. */
/** true when the body has the shape of an owner (a stub with only `primaryId`/`name` counts). */
function isOwnerBody(d: unknown): d is Record<string, unknown> {
  if (typeof d !== 'object' || d === null) return false;
  const o = d as Record<string, unknown>;
  return Array.isArray(o.profiles) || 'primaryId' in o;
}

function parseOwner(d: Record<string, unknown> | null): OwnerState {
  const primaryId = typeof d?.primaryId === 'string' ? d.primaryId : null;
  const name = typeof d?.name === 'string' ? d.name : null;
  const rows = Array.isArray(d?.profiles) ? (d!.profiles as ProfileRef[]) : primaryId ? [{ primaryId, name: name ?? '' }] : [];
  return {
    loaded: true,
    profiles: rows.map((p) => ({ primaryId: p.primaryId, name: p.name })),
    compat: { primaryId, name },
    candidates: Array.isArray(d?.candidates) ? (d!.candidates as OwnerCandidate[]) : [],
    suggestions: d?.suggestions === 'off' ? 'off' : 'on',
  };
}

interface Reply {
  /** the error `code`, never the HTTP status (there are two 409s) */
  code: string | null;
  body: Record<string, unknown> | null;
}

async function post(url: string, payload: unknown): Promise<Reply> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    const body = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    // by `code` first (two 409s exist); a non-2xx reply WITHOUT a code is still a failure
    if (typeof body?.code === 'string') return { code: body.code, body };
    if (r.ok === false) return { code: `http_${r.status ?? 0}`, body };
    return { code: null, body };
  } catch {
    return { code: 'network', body: null };
  }
}

// the skipped-frame log lives with the shape rules (the public tape player reports through the same one)
export { resetSkippedFrameLog };

/**
 * `disabled` (showcase mode): skips the identity fetch AND the WebSocket
 * connection entirely — not just ignoring the result, it never EVEN opens
 * anything. This is the guardrail "fake data never touches
 * the real pipeline": the chosen approach is zero-server, and this is where
 * that becomes code, not a promise. The hook is always called (same order on
 * every render — the rules of hooks); only the internal effect is
 * conditional.
 */
export function useHudSocket(disabled = false) {
  const [state, dispatch] = useReducer(reduce, initialHudState);
  const [owner, setOwner] = useState<OwnerState>(NO_OWNER);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [snoozed, setSnoozed] = useState(false);
  // ?names=synthetic: read ONCE on mount, same precedence as ?skin=/?vitrine=
  // — never changes mid-session. `roster`/`owners` in a ref: maskNames.ts is
  // pure, the hook is the one carrying the roster across messages (same
  // design as the dispatch/reduce above).
  const [namesSynthetic] = useState(() => parseNamesQuery(window.location.search));
  const rosterRef = useRef<MaskRoster>(EMPTY_ROSTER);
  // EVERY profile of the Owner goes to the mask (an empty list is nobody)
  const ownersRef = useRef<readonly MeRef[]>([]);
  const stateRef = useRef(state);
  stateRef.current = state;
  const seq = useRef(0);
  const loadedRef = useRef(false);
  const lockRef = useRef(false);
  const [actionError, setActionError] = useState<'failed' | 'portal' | null>(null);
  const stateRefPhase = () => stateRef.current.phase;

  const applyOwner = useCallback((d: Record<string, unknown> | null) => {
    const next = parseOwner(d);
    ownersRef.current = next.profiles;
    loadedRef.current = true;
    setOwner(next);
  }, []);

  /** A mutation's reply is newer than any GET still in flight: advance the sequence so the old one is dropped. */
  const applyFresh = useCallback(
    (d: Record<string, unknown> | null) => {
      seq.current++;
      applyOwner(d);
    },
    [applyOwner],
  );

  /** `GET /api/me`. A failure leaves the zero state (banner as today): choosing now only adds. */
  const refetch = useCallback(async () => {
    const mine = ++seq.current;
    let good: Record<string, unknown> | null = null;
    try {
      const r = await fetch('/api/me');
      if (r.ok !== false) {
        const d: unknown = await r.json();
        if (isOwnerBody(d)) good = d;
      }
    } catch {
      /* handled below */
    }
    if (mine !== seq.current) return;
    // once loaded, the identity only changes by a GOOD answer; the next `idle` tries again.
    // On the first load a failure keeps today's behavior (zero state: the banner appears).
    if (good) applyOwner(good);
    else if (!loadedRef.current) applyOwner(null);
  }, [applyOwner]);

  // ONE `GET /api/me` per waiting screen (never per frame: `ownerMe` scans the matches with no
  // profile): on mount and whenever the phase comes back to `idle`.
  const idle = state.phase === 'idle';
  useEffect(() => {
    if (disabled || !idle) return;
    void refetch();
  }, [disabled, idle, refetch]);

  // the confirmation strip lives until the end of that waiting screen
  useEffect(() => {
    if (!idle) {
      setConfirmed(null);
      setActionError(null);
    }
  }, [idle]);

  /** Applies a mutation's reply when it carries the owner (same shape as the GET), otherwise refetches. */
  const settle = useCallback(
    async (reply: Reply) => {
      if (reply.code === null && Array.isArray(reply.body?.profiles)) applyFresh(reply.body);
      else await refetch();
    },
    [applyFresh, refetch],
  );

  const chooseMe = useCallback(
    async (primaryId: string) => {
      const reply = await post('/api/me', { primaryId });
      if (reply.code !== null) {
        // e.g. `profile_shares_matches`: nothing to apply; look at the truth again
        await refetch();
        return;
      }
      if (Array.isArray(reply.body?.profiles)) {
        applyFresh(reply.body);
        return;
      }
      // an old server that only answers { ok: true }: keep the optimistic pair
      const name = stateRef.current.players.find((p) => p.primaryId === primaryId)?.name ?? '';
      applyFresh({ primaryId, name });
    },
    [applyFresh, refetch],
  );

  /** No other action is accepted while one is in flight, nor for a short interval after the list changes
   *  (a double click must never hit the row that slid under the cursor; the HUD has no undo). */
  const guarded = useCallback(async (fn: () => Promise<void>) => {
    if (lockRef.current) return;
    lockRef.current = true;
    setActionError(null);
    try {
      await fn();
    } finally {
      setTimeout(() => { lockRef.current = false; }, ACTION_COOLDOWN_MS);
    }
  }, []);

  const ownerPromptApi = useMemo<OwnerPromptApi | null>(() => {
    if (disabled || namesSynthetic || !idle || !owner.loaded) return null;
    const prompt = decidePrompt(owner, snoozed);
    if (!prompt && !confirmed && !actionError) return null;
    return {
      prompt,
      confirmed,
      error: actionError,
      confirm: (primaryId) =>
        guarded(async () => {
          const nick = owner.candidates.find((c) => c.primaryId === primaryId)?.name ?? null;
          const reply = await post('/api/me', { primaryId });
          if (reply.code === 'profile_shares_matches') setActionError('portal');
          else if (reply.code !== null) setActionError('failed');
          // a late answer never paints a confirmation on the NEXT waiting screen
          else if (nick && stateRefPhase() === 'idle') setConfirmed(nick);
          await settle(reply);
        }),
      dismiss: (primaryIds) =>
        guarded(async () => {
          // by `code`, never by status: a `profile_is_confirmed` for one does not abort the others
          let failed = false;
          for (const id of primaryIds) {
            const reply = await post('/api/me/dismiss', { primaryId: id });
            if (reply.code !== null && reply.code !== 'profile_is_confirmed') failed = true;
          }
          if (failed) setActionError('failed');
          await refetch();
        }),
      disableSuggestions: () =>
        guarded(async () => {
          const reply = await post('/api/me/suggestions', { enabled: false });
          if (reply.code !== null) setActionError('failed');
          await settle(reply);
        }),
      snooze: () => setSnoozed(true),
    };
  }, [disabled, namesSynthetic, idle, owner, snoozed, confirmed, actionError, guarded, settle, refetch]);

  // "Who am I IN THIS FRAME": the first profile on the field; outside a match, the compatibility pair.
  const me = useMemo(() => resolveMe(owner.profiles, owner.compat, state.players), [owner.profiles, owner.compat, state.players]);

  useEffect(() => {
    if (disabled) return;
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let closed = false;

    const connect = () => {
      // a socket that was down may have missed the match turn: the "Owner seen by id" memory never crosses a reconnect
      rosterRef.current = { ...rosterRef.current, ownerSeen: [] };
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${window.location.host}/ws`);
      ws.onmessage = (ev) => {
        // A frame this screen cannot handle (unparseable, of a shape the screens cannot draw, or one the mask
        // throws on) is SKIPPED, never delivered unmasked as a fallback, and the next frame carries on. The shape
        // check comes first: the reducer runs in the draw, outside this `try`, and a frame it chokes on blanks the
        // whole screen until the source is reloaded.
        try {
          const text = String(ev.data);
          assertFrameSize(text);
          const raw: unknown = JSON.parse(text);
          assertFrameShape(raw);
          // "not now" is valid for the game session
          if (raw.type === 'session-ended') setSnoozed(false);
          if (!namesSynthetic) { dispatch(raw); return; }
          // The capture mode lives for several game sessions (an OBS Browser Source): the memory of
          // "Owner seen by id" must not outlive the match — after the turn, a name-only event with the
          // Owner's nick is masked until the id shows up again (fails closed).
          if (raw.type === 'phase' && (raw.phase === 'intro' || raw.phase === 'stinger')) {
            rosterRef.current = { ...rosterRef.current, ownerSeen: [] };
          }
          const { msg, roster } = maskNames(raw, rosterRef.current, ownersRef.current);
          // `match-ended` carries the Owner's score by NAME only: it is masked with the memory of the match that
          // just ended, and the memory is zeroed right AFTER it (and after `session-ended`) — never before.
          rosterRef.current = raw.type === 'match-ended' || raw.type === 'session-ended' ? { ...roster, ownerSeen: [] } : roster;
          dispatch(msg);
        } catch (err) {
          reportSkippedFrame(err);
        }
      };
      ws.onclose = () => {
        if (!closed) timer = setTimeout(connect, 2000);
      };
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, [disabled, namesSynthetic]);

  return {
    state,
    mePrimaryId: me.primaryId,
    meName: me.name,
    /** false until the first `GET /api/me` settles: no zero-state banner before that */
    meResolved: owner.loaded,
    chooseMe,
    ownerPrompt: ownerPromptApi,
  };
}
