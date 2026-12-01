// server/src/live-publish.ts
// The GATE and the tape recorder. A single pipe: everything
// that leaves the Owner's machine through a path that isn't the local HUD passes through
// here — today the tape (Phase 0), tomorrow the relay (Phase 1). The Owner's local HUD
// still receives the REAL payload over `server.ts`'s WebSocket; masking is for the public surface.
//
// The order matters: the recorder's event wiring is by NAME (goal, assist, reunion), so
// masking before that would break the attribution. The gate is the last thing before the
// edge, never the parser.
//
// What the gate does, in order:
//  1. **names** — `maskNames` from `shared/mask-names.ts`, the same code path the HUD
//     uses for `?names=synthetic`;
//  2. **primaryId** — a SESSION-STABLE synthetic token, with the PLATFORM PREFIX preserved when the platform is
//     on the closed list `KNOWN_PLATFORMS` (`Epic|s3|0`, `PS4|s4|0`; the Owner is `<platform>|me|0`); any other
//     first segment becomes `Player` (`Player|s5|0`) and the card shows the generic platform icon.
//     The platform alone doesn't resolve to any profile, so the legal effect is the
//     same — and keeping it lets the card's platform icon stay honest. Not nulled out: the
//     field is a functional key in the HUD (reunion, icon, the cards' flip-key);
//  3. **`TeamInfo.name`** — dropped. It's the only free-text third-party field that
//     would reach the public screen unmoderated, and the HUD already falls back to its
//     default label on its own;
//  3b. **field allowlist, EVERY message type** — `GATE_FIELDS` below says, per type and down to the
//     items of every list, which field leaves. A field nobody classified does NOT leave; a type that is
//     not in the table does not leave at all; `unpublishedTypes()` never leave (see the table);
//  4. **slimmed-down `live` frame** — `matchGoals`, `teams`, `arena`, `session`, and
//     `possession` only travel when they CHANGE. Explicit design choice, because the
//     literal reading ("always delete") would leave the HUD without a team color forever: the
//     `?? s.X` in the HUD's `reduce()` holds onto the last value received, so the delta is
//     just omitting the repeat — which is what saves bytes without inventing a second state.
//
// **End of stream is an envelope, never a phase**: the output is `{live, msg}`.
// `idle` is a legitimate PHASE (the card BETWEEN MATCHES); using it as a signal for "the
// broadcast dropped" would make the indicator lie. Whoever consumes this decides the badge
// from the envelope, not from `phase`.
import { EMPTY_ROSTER, isOwner, MASKED_LISTS, maskNames, ownValue, type MaskOwners, type MaskRoster } from '../../shared/mask-names.js';

/** The edge: `live` says whether THIS is arriving live. The tape is always `false`. */
export interface LiveEnvelope {
  live: boolean;
  msg: Record<string, unknown>;
}

export interface GateState {
  roster: MaskRoster;
  /** real primaryId → synthetic token of a THIRD PARTY (`<platform>|sN|0`), RAM-only and this session only. */
  tokens: Record<string, string>;
  /**
   * real primaryId → reserved token of a profile of the Owner (`<platform>|me|N`), assigned the first time the
   * profile crosses the gate in this session and never changed after. Kept apart from `tokens` on purpose: a
   * profile that is REMOVED mid-session becomes a third party from the next message and must not keep its `|me|`.
   */
  ownerTokens: Record<string, string>;
  proximoToken: number;
  /** last SENT value of each heavy field, serialized, for the delta. */
  ultimo: Record<string, string>;
  /** real database row id → small per-session ordinal (`sfs-ledger`'s `matchId` and `linhas[].id`). RAM only. */
  ordinals?: { match: Record<number, number>; line: Record<number, number> };
}

export const novoGate = (): GateState => ({
  roster: EMPTY_ROSTER,
  tokens: {},
  ownerTokens: {},
  proximoToken: 0,
  ultimo: {},
  ordinals: { match: {}, line: {} },
});

/** The lists whose non-object items are dropped before masking: every list the mask walks (one source, `MASKED_LISTS`)
 *  plus `teams`, which the mask does not touch but the table below walks item by item. */
export const OBJECT_LISTS: readonly string[] = Object.freeze([...new Set([...Object.values(MASKED_LISTS).flat(), 'teams'])]);

/** `live` fields the HUD's `reduce()` holds onto with `?? s.X` — only travel when they change. */
const CAMPOS_DELTA = ['matchGoals', 'teams', 'arena', 'session', 'possession'];

// ---------------------------------------------------------------------------------------------------------
// THE PUBLIC FIELD TABLE — the SINGLE, named place that decides what of each relayed message reaches the
// public tape (and the relay's `aoVivo`). The Privacidade page promises that the other players never reach the
// site and that nothing links one session to the next; this table is what keeps the promise true.
//
// How to read a rule (`Rule`):
//   true      the field leaves — a scalar, or an array of scalars (an object under `true` does NOT leave);
//   false     classified as PRIVATE: dropped, but written down so the decision is visible (and so the
//             "every key is classified" tests know somebody decided);
//   'counts'  an object whose values are all numbers (`eventCounts`: event type -> count);
//   'empty'   leaves as `[]` whatever came in: the HUD's reducer reads the field, so it must exist, empty;
//   { ... }   an object: the same rules, one level down;     [ { ... } ]   an array of objects.
// A key NOT in the table is unclassified: it is dropped at runtime (fails closed) and a test fails.
// `null` always passes (it is the "no value" of the HUD's reducer, never data).
//
// The block between BEGIN/END is plain JavaScript on purpose: `site/build.test.mjs` evaluates it by TEXT and
// compares it with the copy in `site/tape-locks.mjs` (the site cannot import TypeScript). Keep it that way
// (no type annotations inside the block, no spreads, no references to other symbols).
// ---------------------------------------------------------------------------------------------------------
export type Rule = boolean | 'counts' | 'empty' | { [key: string]: Rule } | readonly [{ [key: string]: Rule }];

// BEGIN GATE_FIELDS
export const GATE_FIELDS: Record<string, { [key: string]: Rule }> = {
  // heavy frame, 4 Hz. Everything here is about the match in progress (or the session window of today).
  live: {
    type: true, phase: true, myRating: true, pressure: true, possession: true, ballSpeed: true, score: true,
    clock: true, overtime: true, arena: true,
    // TeamInfo.name is free text typed by a third party: private. The colors paint the screen.
    teams: [{ num: true, colorPrimary: true, colorSecondary: true, name: false }],
    session: { wins: true, losses: true, streak: true, form: true, goalDiff: true, mvps: true, avgRating: true, since: true },
    lastGoal: {
      playerName: true, team: true, speedKmh: true, shotFrom: { x: true, y: true, z: true, team: true },
      via: [{ x: true, y: true, z: true, team: true }], impact: { x: true, y: true, z: true },
      // "this goal beat the Owner's all-time best" is a comparison with OTHER sessions: career data.
      speedRecord: false, distRecord: false, wallClock: true,
    },
    matchGoals: [{
      playerName: true, team: true, speedKmh: true, shotFrom: { x: true, y: true, z: true, team: true },
      via: [{ x: true, y: true, z: true, team: true }], impact: { x: true, y: true, z: true },
      speedRecord: false, distRecord: false, wallClock: true,
    }],
    players: [{
      primaryId: true, name: true, team: true, rating: true, score: true, goals: true, assists: true, saves: true,
      shots: true, demos: true, touches: true, carTouches: true, boost: true, bBoosting: true, bDemolished: true,
      attacker: true, boostSpent: true, eventCounts: 'counts',
    }],
  },
  // timeline event. `lastTouchId` is a row id of the Owner's database (it never changes between sessions).
  feed: {
    type: true, eventType: true, playerName: true, team: true, gameTime: true, overtime: true, wallClock: true,
    goalSpeed: true, lastTouchTeam: true, lastTouchId: false, x: true, y: true, z: true, side: true, ballSpeed: true,
    leverage: true, diffAntes: true, esteveAtras: true,
    // derived-credit metadata (score-delta detector): the HUD never reads it
    source: false, detector: false, confidence: false, rate: false,
  },
  // "you have met this player before": a fact from PREVIOUS sessions. Never on the tape by default (see
  // REENCONTRO_ON_TAPE). When it is on, this is the whole of what leaves: the count, never the history.
  reencontro: { type: true, primaryId: true, name: true, encounters: true, history: 'empty' },
  'match-ended': {
    type: true, result: true, team0: true, team1: true,
    scores: [{
      name: true, team: true, rating: true, score: true, goals: true, assists: true, saves: true, shots: true,
      touches: true, isMe: true, demos: true, mvp: true,
    }],
    session: { wins: true, losses: true, streak: true, form: true, goalDiff: true, mvps: true, avgRating: true, since: true },
    tempo: { wallSeconds: true, pausedSeconds: true, otSeconds: true, possession: true },
    // the Owner's CAREER numbers (podium v2): private until a product decision.
    careerMvps: false, brokenRecords: false,
  },
  status: { type: true, phase: true, newMatch: true },
  phase: {
    type: true, phase: true,
    session: { wins: true, losses: true, streak: true, form: true, goalDiff: true, mvps: true, avgRating: true, since: true },
  },
  'session-ended': { type: true },
  goal: {
    type: true,
    goal: {
      playerName: true, team: true, speedKmh: true, shotFrom: { x: true, y: true, z: true, team: true },
      via: [{ x: true, y: true, z: true, team: true }], impact: { x: true, y: true, z: true },
      speedRecord: false, distRecord: false, wallClock: true,
    },
    history: [{
      playerName: true, team: true, speedKmh: true, shotFrom: { x: true, y: true, z: true, team: true },
      via: [{ x: true, y: true, z: true, team: true }], impact: { x: true, y: true, z: true },
      speedRecord: false, distRecord: false, wallClock: true,
    }],
  },
  // a tournament run lasts up to 6 hours (a session, 60 minutes): the round and the series score are facts
  // that link sessions. Not published (ALWAYS_UNPUBLISHED_TYPES); the fields are written down as private.
  'tournament-advance': { type: true, round: false, seriesScore: false, status: false, event: false },
  // `matchId` and `linhas[].id` are row ids of the Owner's database: the gate renumbers them per session
  // (see `ordinalOf`) so they still tell matches/lines apart without being a counter that runs across sessions.
  'sfs-ledger': {
    type: true, matchId: true,
    players: [{
      primaryId: true, name: true, team: true, nota: true,
      linhas: [{ id: true, gameTime: true, overtime: true, type: true, peso: true, nota: true }],
    }],
  },
};
// END GATE_FIELDS

/** Freezes the rule table at every depth: nothing can loosen it at runtime. */
const deepFreeze = <T>(v: T): T => {
  if (v !== null && typeof v === 'object') {
    Object.values(v).forEach(deepFreeze);
    Object.freeze(v);
  }
  return v;
};
deepFreeze(GATE_FIELDS);

/**
 * THE ONE PLACE to decide what happens to the `reencontro` ("N encounters with this player") card on the
 * public tape. Born from the Owner's decision of 02/10 (Privacidade, option C): the page says "nothing links
 * one session to the next", so the history never leaves; the question is only about the bare count.
 *  - 'none'  (default, strictest reading): the event is NOT published. Without the count the card would say
 *            nothing, and the count itself is a fact of earlier sessions.
 *  - 'count' : the event leaves as `{ type, primaryId (token), name (synthetic), encounters, history: [] }`.
 *            The player draws "N encounters" and no balance/last-match line.
 * Flipping it is NOT one line: it is this constant AND its copy in `site/tape-locks.mjs` (a build test compares the two),
 * plus the expectations that pin 'none' (the default-mode tests in server/test/live-publish-campos.test.ts and
 * live-portao-e2e.test.ts, and the lock-4b refusal cases in site/build.test.mjs).
 */
export const REENCONTRO_ON_TAPE: 'none' | 'count' = 'none';

/** Types that never leave, whatever the table says about their fields (the `reencontro` one depends on the decision above). */
export const ALWAYS_UNPUBLISHED_TYPES: readonly string[] = ['tournament-advance'];
export const unpublishedTypes = (mode: 'none' | 'count' = REENCONTRO_ON_TAPE): readonly string[] =>
  mode === 'none' ? [...ALWAYS_UNPUBLISHED_TYPES, 'reencontro'] : ALWAYS_UNPUBLISHED_TYPES;

const isScalar = (v: unknown): boolean => v === null || ['string', 'number', 'boolean'].includes(typeof v);
const isPlain = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Applies a rule to a value and returns the PUBLIC copy (never the same object — the local HUD's payload is
 * shared by reference with this one and must not be touched). `DROP` = the field does not leave.
 */
const DROP = Symbol('drop');
function keepByRule(value: unknown, rule: Rule | undefined): unknown {
  if (rule === undefined || rule === false) return DROP;
  if (value === undefined) return DROP;
  if (value === null) return null;
  if (rule === true) return isScalar(value) || (Array.isArray(value) && value.every(isScalar)) ? value : DROP;
  if (rule === 'empty') return [];
  if (rule === 'counts') {
    if (!isPlain(value)) return DROP;
    return Object.fromEntries(Object.entries(value).filter(([, n]) => typeof n === 'number' && Number.isFinite(n)));
  }
  if (Array.isArray(rule)) {
    if (!Array.isArray(value)) return DROP;
    return value.flatMap((item) => {
      if (!isPlain(item)) return []; // a list of objects holds objects: a null or a scalar item is dropped, never written as [null]
      const kept = keepByRule(item, rule[0]);
      return kept === DROP ? [] : [kept];
    });
  }
  if (!isPlain(value)) return DROP;
  const shape = rule as { [key: string]: Rule };
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (!Object.hasOwn(shape, k)) continue; // unclassified: fails closed
    const kept = keepByRule(v, shape[k]);
    if (kept !== DROP) out[k] = kept;
  }
  // an 'empty' field must EXIST (the HUD's reducer calls `.filter` on it), even when the source did not carry it
  for (const [k, r] of Object.entries(shape)) if (r === 'empty') out[k] = [];
  return out;
}

/** Whether a message of this type can leave at all (it is in the table and not unpublished). */
export const publishesType = (type: unknown, reencontro: 'none' | 'count' = REENCONTRO_ON_TAPE): boolean =>
  typeof type === 'string' && Object.hasOwn(GATE_FIELDS, type) && !unpublishedTypes(reencontro).includes(type);

/** The public copy of a whole message, or `null` when the type does not leave (unknown or unpublished). */
export function keepPublicFields(
  msg: Record<string, unknown>,
  reencontro: 'none' | 'count' = REENCONTRO_ON_TAPE,
): Record<string, unknown> | null {
  const type = msg.type;
  if (typeof type !== 'string' || unpublishedTypes(reencontro).includes(type) || !Object.hasOwn(GATE_FIELDS, type)) return null;
  const kept = keepByRule(msg, GATE_FIELDS[type]);
  return kept === DROP ? null : (kept as Record<string, unknown>);
}

/**
 * `match-ended` view of the table, kept for the tests and for the podium decision: PUBLIC = the keys whose rule is not
 * `false`; PRIVATE = the ones classified `false`.
 */
const topKeys = (type: string, pick: (r: Rule) => boolean): string[] =>
  Object.entries(GATE_FIELDS[type]).filter(([, r]) => pick(r)).map(([k]) => k);
export const MATCH_ENDED_PUBLIC: readonly string[] = topKeys('match-ended', (r) => r !== false);
export const MATCH_ENDED_PRIVATE: readonly string[] = topKeys('match-ended', (r) => r === false);

/** Keys that are in neither list. A non-empty result means somebody added a field without deciding. */
export function unclassifiedMatchEndedKeys(keys: readonly string[]): string[] {
  return keys.filter((k) => !Object.hasOwn(GATE_FIELDS['match-ended'], k));
}

/**
 * Every key PATH (`players[].name`, `session.wins`...) of `value` that the table does not classify for `type`.
 * Used by the tests (they feed it the recorder's real output and the golden snapshot) and by nothing at runtime.
 */
export function unclassifiedPaths(type: string, value: unknown): string[] {
  const walk = (v: unknown, rule: Rule | undefined, at: string): string[] => {
    if (rule === undefined) return [at];
    if (v === null || v === undefined) return [];
    if (rule === true) return isScalar(v) || (Array.isArray(v) && v.every(isScalar)) ? [] : [`${at} (an object under a scalar rule)`];
    if (typeof rule === 'boolean' || rule === 'counts' || rule === 'empty' || typeof v !== 'object') return [];
    if (Array.isArray(rule)) return Array.isArray(v) ? v.flatMap((item) => walk(item, rule[0], `${at}[]`)) : [];
    if (Array.isArray(v)) return [];
    const shape = rule as { [key: string]: Rule };
    return Object.entries(v).flatMap(([k, x]) => walk(x, Object.hasOwn(shape, k) ? shape[k] : undefined, `${at}.${k}`));
  };
  const table = GATE_FIELDS[type];
  return table === undefined ? [type] : walk(value, table, '').map((p) => p.replace(/^\./, ''));
}

/**
 * The platform names a token may carry, matched EXACTLY (case and all) against the first segment of a `PrimaryId`
 * (`Platform|accountId|split`). Where each name comes from: `Steam`, `Epic`, `PS4` and `XboxOne` appear as id prefixes
 * in the repository's fixtures and tests; `Switch` and `PS5` come only from the HUD's platform icon table, with no
 * sample of real data (`PS5` as spelled here is a guess). The list is closed on purpose: the gate fails closed, so a
 * prefix nobody classified is not echoed, and a real platform missing from it travels as `Player`.
 */
export const KNOWN_PLATFORMS: readonly string[] = Object.freeze(['Steam', 'Epic', 'PS4', 'PS5', 'XboxOne', 'Switch']);

/** Label for an id whose first segment is not a known platform. */
export const UNKNOWN_PLATFORM = 'Player';

/** `Steam|10000000000000000|0` → `Steam`. Anything whose first segment is not EXACTLY a known platform (other
 *  case, spaces, empty, a nick, a line break, a very long text) → `Player`: the token never echoes a piece of the
 *  id that isn't recognizably the platform. */
function plataformaDe(primaryId: string): string {
  const corte = primaryId.indexOf('|');
  if (corte <= 0) return UNKNOWN_PLATFORM;
  const head = primaryId.slice(0, corte);
  return KNOWN_PLATFORMS.includes(head) ? head : UNKNOWN_PLATFORM;
}

function tokenDe(gate: GateState, primaryId: string, ehOwner: boolean): { token: string; gate: GateState } {
  const plataforma = plataformaDe(primaryId);
  if (ehOwner) {
    // the first profile of a platform in the session is `<platform>|me|0`; a second one of the SAME platform gets
    // `|me|1` (a duplicate key would collide in the tape's HUD). Assigned once, stable for the session.
    const known = ownValue(gate.ownerTokens, primaryId);
    if (known !== undefined) return { token: known, gate };
    const prefix = `${plataforma}|me|`;
    const n = Object.values(gate.ownerTokens).filter((t) => t.startsWith(prefix)).length;
    const token = `${prefix}${n}`;
    return { token, gate: { ...gate, ownerTokens: { ...gate.ownerTokens, [primaryId]: token } } };
  }
  const conhecido = ownValue(gate.tokens, primaryId);
  if (conhecido !== undefined) return { token: conhecido, gate };
  const token = `${plataforma}|s${gate.proximoToken + 1}|0`;
  return { token, gate: { ...gate, tokens: { ...gate.tokens, [primaryId]: token }, proximoToken: gate.proximoToken + 1 } };
}

/**
 * Passes ONE message through the gate. Pure: takes in and returns state, no globals and
 * nothing on disk — the mapping lives only in here, in the process's RAM (a
 * persisted mapping would be a stable pseudonym, which is personal data with every obligation
 * that comes back with it).
 */
export function passarPeloPortao(
  msg: Record<string, unknown>,
  gate: GateState,
  owner: MaskOwners,
  reencontro: 'none' | 'count' = REENCONTRO_ON_TAPE,
): { msg: Record<string, unknown>; gate: GateState; publish: boolean } {
  // 0. a type that does not leave (unknown, or unpublished) is decided BEFORE anything else and returns the gate it
  //    received, untouched: masking it or tokenizing its ids would hand out synthetic names/tokens for people nobody
  //    sees, and the next published frame would show them out of order — which is exactly the fact an unpublished
  //    `reencontro` exists to keep off the tape ("this player was met in an earlier session").
  if (!publishesType(msg.type, reencontro)) return { msg: {}, gate, publish: false };

  // 0b. a list of objects that holds a non-object (a `null` in `players[]`) would make the mask throw and the whole
  //     message vanish; the table drops such items anyway, so drop them first (on a copy: the input is shared with the HUD)
  const limpo: Record<string, unknown> = { ...msg };
  for (const k of OBJECT_LISTS) {
    if (Array.isArray(limpo[k])) limpo[k] = (limpo[k] as unknown[]).filter(isPlain);
  }

  // 1. names (the same code path as the HUD)
  const mascarado = maskNames(limpo, gate.roster, owner);
  let g: GateState = { ...gate, roster: mascarado.roster };
  const out: Record<string, unknown> = { ...mascarado.msg };

  // 2. primaryId → synthetic token. The two places it travels: the `live` cards and
  //    the reunion screen.
  const trocarId = (primaryId: unknown, nome: unknown): unknown => {
    // null/undefined are "no id" and pass; anything else that is not a string is a value of an unknown kind: cut (fails closed)
    if (primaryId === null || primaryId === undefined) return primaryId;
    if (typeof primaryId !== 'string') return undefined;
    // the SAME predicate as the mask (shared/mask-names.ts#isOwner) — not a second copy of
    // the rule. This is where a third party with the Owner's nickname used to get the reserved token.
    const r = tokenDe(g, primaryId, isOwner(owner, primaryId, typeof nome === 'string' ? nome : null));
    g = r.gate;
    return r.token;
  };
  if (Array.isArray(out.players)) {
    out.players = (out.players as Record<string, unknown>[]).map((p) => ({ ...p, primaryId: trocarId(p.primaryId, p.name) }));
  }
  if (typeof out.primaryId === 'string') out.primaryId = trocarId(out.primaryId, out.name);
  else if (out.primaryId !== undefined && out.primaryId !== null) delete out.primaryId;

  // 2b. database row ids of the ledger → per-session ordinals (a row id is a counter that runs across sessions)
  if (out.type === 'sfs-ledger') g = renumberLedgerIds(out, g);

  // 3. THE allowlist, every type (GATE_FIELDS): only classified fields leave — career numbers, TeamInfo.name (the
  //    colors stay, they paint the screen), the reencounter history, anything nobody classified. An unknown or
  //    unpublished type does not leave at all. Runs BEFORE the delta so a cut field never counts as "changed".
  const publico = keepPublicFields(out, reencontro);
  if (publico === null) return { msg: {}, gate: g, publish: false };
  for (const k of Object.keys(out)) delete out[k];
  Object.assign(out, publico);

  // 4. delta of the heavy fields (only on `live`; a discrete event goes through whole)
  if (out.type === 'live') {
    const ultimo = { ...g.ultimo };
    for (const campo of CAMPOS_DELTA) {
      if (!(campo in out)) continue;
      const serial = JSON.stringify(out[campo] ?? null);
      if (ultimo[campo] === serial) delete out[campo];
      else ultimo[campo] = serial;
    }
    g = { ...g, ultimo };
  }

  return { msg: out, gate: g, publish: true };
}

/** `ordinal` of `id` among the ids seen so far in this session (1, 2, 3...): stable, never the real row id. */
function ordinalOf(table: Record<number, number>, id: unknown): unknown {
  if (id === null || id === undefined) return id;
  if (typeof id !== 'number' || !Number.isInteger(id)) return undefined; // not a row id: cut, never handed over intact
  if (table[id] === undefined) table[id] = Object.keys(table).length + 1;
  return table[id];
}

function renumberLedgerIds(out: Record<string, unknown>, g: GateState): GateState {
  const ordinals = {
    match: { ...(g.ordinals?.match ?? {}) },
    line: { ...(g.ordinals?.line ?? {}) },
  };
  out.matchId = ordinalOf(ordinals.match, out.matchId);
  if (Array.isArray(out.players)) {
    out.players = (out.players as Record<string, unknown>[]).map((p) =>
      Array.isArray(p.linhas)
        ? // a line that is not an object is dropped (never written as `{}`, never lets the renumbering throw)
          { ...p, linhas: (p.linhas as unknown[]).filter(isPlain).map((l) => ({ ...l, id: ordinalOf(ordinals.line, l.id) })) }
        : p,
    );
  }
  return { ...g, ordinals };
}

/** Where the tape goes. Injectable so the test doesn't touch disk. */
export interface Fita {
  linha(texto: string): void;
  fechar(): void;
}

export interface PublisherOpts {
  /**
   * The Owner's profiles: one profile, the list, or a FUNCTION that returns the list — read on EVERY
   * message that passes the gate, so confirming or removing a profile mid-session counts from the next message
   * (a snapshot taken when the session opens would keep a removed profile unmasked, and the new one masked).
   */
  owner: MaskOwners | (() => MaskOwners);
  fita: Fita | null;
  /** Phase 1's relay. Nobody passes this today — the envelope already exists so it doesn't have to be born later. */
  aoVivo?: (env: LiveEnvelope) => void;
  now?: () => number;
  /** 4 Hz: a file doesn't pay for a request, you pay for smoothness. */
  intervaloLiveMs?: number;
  /** What happens to the `reencontro` card (see `REENCONTRO_ON_TAPE`). Only tests pass this. */
  reencontro?: 'none' | 'count';
}

/**
 * The publisher. Receives the same events the local WebSocket relays and produces the
 * public output. **Fire-and-forget**: any error from here on out is swallowed — the house's
 * golden rule is that nothing at this edge crashes the local HUD (same pattern as the
 * collector's `raw-write-error`).
 */
export function criarPublisher(opts: PublisherOpts): { handle(payload: unknown): void; fechar(): void } {
  const intervalo = opts.intervaloLiveMs ?? 250;
  const agora = opts.now ?? Date.now;
  let gate = novoGate();
  let ultimoLive = -Infinity;
  let ultimaLinhaMs: number | null = null;
  // The tape only starts on a CUT: `intro` or `status.newMatch`. Starting mid-way
  // would make the first messages land on top of the player's `initialHudState` and the
  // score would come out wrong.
  let gravando = false;

  // read AFTER the live coalescing (4 Hz, not 30 Hz). Fails closed: if the list can't be read, nobody is the Owner
  // for this message — everything masked, nothing leaks (the site's lock refuses a tape without `|me|`, which beats
  // a tape with a real nick).
  const currentOwner = (): MaskOwners => {
    if (typeof opts.owner !== 'function') return opts.owner;
    try {
      return opts.owner();
    } catch {
      return [];
    }
  };

  const ehCorte = (m: Record<string, unknown>): boolean =>
    (m.type === 'phase' && m.phase === 'intro') || (m.type === 'status' && m.newMatch === true);

  return {
    handle(payload: unknown): void {
      try {
        if (payload === null || typeof payload !== 'object') return;
        const bruto = payload as Record<string, unknown>;

        // coalescing BEFORE the gate: a dropped frame doesn't spend masking or enter the
        // delta (the delta compares against the last one SENT, so dropping is safe).
        if (bruto.type === 'live') {
          const t = agora();
          if (t - ultimoLive < intervalo) return;
          ultimoLive = t;
        }

        const passado = passarPeloPortao(bruto, gate, currentOwner(), opts.reencontro ?? REENCONTRO_ON_TAPE);
        gate = passado.gate;
        if (!passado.publish) return; // an unknown/unpublished type: nothing leaves, neither the relay nor the tape
        const env: LiveEnvelope = { live: true, msg: passado.msg };
        opts.aoVivo?.(env);

        if (opts.fita === null) return;
        if (!gravando) {
          if (!ehCorte(bruto)) return;
          gravando = true;
          // the tape starts from scratch: the player starts from `initialHudState`, so the
          // first frame recorded has to come in whole (no delta from before the cut).
          // Two things die at the cut, in the SAME place: (1) the memory of the Owner profiles
          // seen by id (`ownerSeen`) — a frame that is NOT on the tape must not authorize a
          // name in the clear INSIDE it; the next `live` puts it back; (2) the `live`
          // coalescing clock, so that `live` is not dropped (<250 ms) and a name-only event
          // in that window cannot leave with a synthetic name that never shows in `players[]`;
          // (3) the ledger ordinals, so a match resumed in the middle starts its tape at matchId 1.
          gate = { ...gate, ultimo: {}, ordinals: { match: {}, line: {} }, roster: { ...gate.roster, ownerSeen: [] } };
          ultimoLive = -Infinity;
        }
        const t = agora();
        const dt = ultimaLinhaMs === null ? 0 : Math.max(0, t - ultimaLinhaMs);
        ultimaLinhaMs = t;
        opts.fita.linha(JSON.stringify({ dt, msg: passado.msg }));
      } catch {
        // fire-and-forget: the gate never crashes the local HUD.
      }
    },
    fechar(): void {
      try {
        opts.fita?.fechar();
      } catch {
        // same as above
      }
    },
  };
}
