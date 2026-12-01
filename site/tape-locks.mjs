// site/tape-locks.mjs — pure helpers for relabeling the author in a published tape and for the
// fail-closed locks. No I/O here, no process.exit: build.mjs does the
// reading/writing/exiting and build.test.mjs imports this file directly.
//
// Why a separate module: build.mjs runs the whole build at import time, so its internals cannot be
// unit-tested; and these rules are the last line before the author's real nick would go public.
//
// Every message below names the FILE (and counts), never a nick or any line content: an error that
// prints the value it is trying to keep out of the public site would just move the leak into a log.

/** Fixed label the author's accounts are relabeled to. Same literal `?me=` carries in the iframe. */
export const OWNER_LABEL = 'You';

// Name-carrying fields, per message type. THIS IS A COPY of what `shared/mask-names.ts` rewrites
// (site/ cannot import that TypeScript). A new name field in the mask would leave lock 3 blind
// without a sound, so build.test.mjs parses the mask source and fails if the two diverge.
//   'a.b'    -> field `b` of the object at msg.a        'a[].b' -> field `b` of each item of msg.a
//   'b'      -> field `b` of the message itself
export const NAME_FIELDS = {
  live: ['players[].name', 'players[].attacker', 'lastGoal.playerName', 'matchGoals[].playerName'],
  feed: ['playerName'],
  reencontro: ['name'],
  goal: ['goal.playerName', 'history[].playerName'],
  'match-ended': ['scores[].name'],
  'sfs-ledger': ['players[].name'],
};

// Allow-list for lock 3: the ONLY names a tape may carry besides the author's label are the synthetic
// call-signs `shared/mask-names.ts` hands out. COPY of its `SYNTHETIC_NAMES`; the generator
// (`proximoLivre`) only ever returns entries of that list — when the list runs out it cycles, it
// never invents "Player N" — so the list is the whole pattern. build.test.mjs derives the list from
// the source and fails if this copy drifts or the generator grows another way to produce names.
export const SYNTHETIC_NAMES = [
  'Halcyon', 'Ridgeback', 'Comet', 'Cinder', 'Onyx', 'Solstice', 'Meridian',
  'Obsidian', 'Pyrite', 'Kestrel', 'Zephyr', 'Auriga',
];
const ALLOWED_NAMES = new Set([OWNER_LABEL, ...SYNTHETIC_NAMES]);

// Message types the server relays and the publisher can write to a tape: COPY of `RELAYED` in
// server/src/server.ts (the cut writes `phase`/`status`, `session-ended` is built there too — all
// inside that list). Lock 4 refuses any other type: a NEW type could carry a real name in a field
// the mask does not know. build.test.mjs derives this from the source and fails on drift.
export const RELAYED_TYPES = [
  'live', 'feed', 'reencontro', 'match-ended', 'status', 'session-ended', 'phase', 'goal', 'tournament-advance', 'sfs-ledger',
];

// Lock 4b — the public FIELD table. COPY of `GATE_FIELDS`, `REENCONTRO_ON_TAPE` and `ALWAYS_UNPUBLISHED_TYPES` in
// server/src/live-publish.ts. The gate filters every message by this table; a tape recorded BEFORE it
// (reencounter with a `history[]` of real matchGuids and dates, a goal flagged as a personal record, ledger ids that are
// real database row ids rather than the gate's dense per-tape ordinals...) carries fields the table does not list, and must not be published. Rules: `true` = a scalar or an array of
// scalars; `false` = private (must be absent); 'counts' = object of numbers; 'empty' = must be `[]`; object = same rules one
// level down; `[ {...} ]` = array of objects. build.test.mjs evaluates the source block by TEXT and fails on drift.
export const GATE_FIELDS = {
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
      // "this goal beat the author's all-time best" is a comparison with OTHER sessions: career data.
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
  // timeline event. `lastTouchId` is a row id of the author's local database (it never changes between sessions).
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
    // the author's CAREER numbers: private until a product decision.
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
  // `matchId` and `linhas[].id` are row ids of the author's local database: the gate renumbers them per session
  // (see `ordinalOf`) so they still tell matches/lines apart without being a counter that runs across sessions.
  'sfs-ledger': {
    type: true, matchId: true,
    players: [{
      primaryId: true, name: true, team: true, nota: true,
      linhas: [{ id: true, gameTime: true, overtime: true, type: true, peso: true, nota: true }],
    }],
  },
};

export const REENCONTRO_ON_TAPE = 'none';
export const ALWAYS_UNPUBLISHED_TYPES = ['tournament-advance'];
const unpublished = () => (REENCONTRO_ON_TAPE === 'none' ? [...ALWAYS_UNPUBLISHED_TYPES, 'reencontro'] : ALWAYS_UNPUBLISHED_TYPES);

const isScalar = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v);
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Key paths of `value` that the rule does not allow (`history`, `players[].zz`...). The same semantics as the gate's
 * `keepByRule`, but a CHECK: it reports what the gate would have removed (or had to rewrite), never fixes it.
 */
export function unlistedPaths(value, rule, at = '') {
  if (rule === undefined || rule === false) return [at || '(root)'];
  if (value === null || value === undefined) return [];
  if (rule === true) return isScalar(value) || (Array.isArray(value) && value.every(isScalar)) ? [] : [at];
  if (rule === 'empty') return Array.isArray(value) && value.length === 0 ? [] : [at];
  if (rule === 'counts') return isPlain(value) && Object.values(value).every((n) => typeof n === 'number' && Number.isFinite(n)) ? [] : [at];
  if (Array.isArray(rule)) return Array.isArray(value) ? value.flatMap((item) => (isPlain(item) ? unlistedPaths(item, rule[0], `${at}[]`) : [`${at}[]`])) : [at];
  if (!isPlain(value)) return [at];
  return Object.entries(value).flatMap(([k, v]) =>
    Object.hasOwn(rule, k) ? unlistedPaths(v, rule[k], at ? `${at}.${k}` : k) : [at ? `${at}.${k}` : k]);
}

// The gate (server/src/live-publish.ts `tokenDe`) turns every primaryId into `<platform>|me|<n>` for
// the author (the second profile of a platform gets `|me|1`) or `<platform>|sN|0` for a third party. Anything else is a real id that got through.
const GATE_TOKEN = /^[^|]+\|(?:me|s\d+)\|\d+$/;
const isOwnerId = (id) => typeof id === 'string' && /\|me\|/.test(id);

/**
 * Parsed messages of a tape (the `msg` of each NDJSON line) and the number of NON-EMPTY lines that
 * did not parse (a recorder killed mid-append leaves a partial last line). Never the line content.
 */
export function parseTape(text) {
  const messages = [];
  let badLines = 0;
  for (const line of text.split('\n')) {
    const s = line.trim();
    if (!s) continue;
    let l;
    try { l = JSON.parse(s); } catch { badLines++; continue; }
    if (l && typeof l.msg === 'object' && l.msg !== null) messages.push(l.msg);
  }
  return { messages, badLines };
}

/**
 * Every place the gate puts a primaryId token: `players[]` of ANY message type and the top-level
 * `primaryId` of a message (`reencontro`). Yields { id, name }.
 */
function* tokenCarriers(msg) {
  if (Array.isArray(msg.players)) for (const p of msg.players) if (p && typeof p === 'object') yield { id: p.primaryId, name: p.name };
  if (msg.primaryId !== undefined) yield { id: msg.primaryId, name: msg.name };
}

/** Yields every value of a name field the mask knows about, in one message. */
function* nameValues(msg) {
  const paths = NAME_FIELDS[msg.type];
  if (!paths) return;
  for (const path of paths) {
    const parts = path.split('.');
    const field = parts[parts.length - 1];
    let items;
    if (parts.length === 1) items = [msg];
    else {
      const container = msg[parts[0].replace('[]', '')];
      if (parts[0].endsWith('[]')) items = Array.isArray(container) ? container : [];
      else items = container && typeof container === 'object' ? [container] : [];
    }
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const value = item[field];
      // null/undefined/empty: a team feed entry has no author, an unknown attacker is null.
      if (typeof value === 'string' && value !== '') yield value;
    }
  }
}

// A `|me|` carrier with no name has no nick to relabel (nothing to leak, nothing to highlight).
const namedOwners = (messages) => messages.flatMap((m) => [...tokenCarriers(m)])
  .filter((c) => isOwnerId(c.id) && typeof c.name === 'string' && c.name !== '');

/** Every distinct real name of a `|me|` carrier in the WHOLE tape (label excluded). */
export function ownerNames(text) {
  return [...new Set(namedOwners(parseTape(text).messages).map((c) => c.name).filter((n) => n !== OWNER_LABEL))];
}

/** True when the tape has at least one named `|me|` carrier (the label itself counts). */
export function hasOwner(text) {
  return namedOwners(parseTape(text).messages).length > 0;
}

/** Named `|me|` carriers whose name is still not the label. A count — never the names. */
export function ownersWithoutLabel(text) {
  return namedOwners(parseTape(text).messages).filter((c) => c.name !== OWNER_LABEL).length;
}

/**
 * Plain text substitution of every exact quoted occurrence of each name by the label (not a
 * JSON round trip: it would reformat bytes nothing else depends on). Returns the same string when
 * there is nothing to change, so the caller can skip the write.
 */
export function relabel(text, names) {
  const to = JSON.stringify(OWNER_LABEL);
  let out = text;
  for (const name of names) {
    const from = JSON.stringify(name);
    if (from === to) continue;
    out = out.split(from).join(to);
  }
  return out;
}

/**
 * Lock 0: a non-empty line that does not parse is invisible to every check below, and the textual
 * relabel only catches exact quoted names — a truncated last line may end with a real nick.
 */
export function lockUnparseable(file, text) {
  const { badLines } = parseTape(text);
  if (badLines === 0) return null;
  return `error: ${file} has ${badLines} line(s) that are not valid JSON (a recording cut mid-write?), so it cannot be checked. ` +
    'The tape is the author\'s recording: move it out of site/live/ (never delete it; a repaired copy must live OUTSIDE site/) and run the build again.';
}

/**
 * Lock 4: every line of the tape must be an object with an object `msg` whose `type` is one the
 * server relays. A line that parses but has another shape, or an unknown type, is never inspected by
 * lock 3 (it only knows the name fields of the types above) — so it is refused outright. The
 * message carries the file, a count and the type NAMES (not personal data, capped and sanitized).
 *
 * Lock 4b (same function so build.mjs needs no new call): the gate's PUBLIC FIELD table. A line whose type
 * the gate never publishes (`tournament-advance`, and `reencontro` by default) or that carries a field the table does
 * not list (a reencounter's `history[]`, a goal's `speedRecord`, a ledger's row ids...) comes from a tape recorded
 * before the table: it is refused. The message counts and names the offending PATHS (field names, sanitized and
 * capped) — never a value.
 */
export function lockUnknownShape(file, text) {
  let malformed = 0;
  let unlisted = 0;
  const unknown = new Set();
  const refusedTypes = new Set();
  const paths = new Set();
  // sfs-ledger ids: the gate renumbers them per tape (dense, from 1, by order of first appearance); a real database row id is not
  const seenMatch = new Set();
  const seenLine = new Set();
  const dense = (seen, id, path, type) => {
    if (id === undefined || id === null || seen.has(id)) return;
    if (id === seen.size + 1) { seen.add(id); return; }
    unlisted++;
    paths.add(`${type}:${path}`);
  };
  for (const line of text.split('\n')) {
    const s = line.trim();
    if (!s) continue;
    let l;
    try { l = JSON.parse(s); } catch { continue; } // counted by lockUnparseable
    const msg = l && typeof l === 'object' ? l.msg : null;
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.type !== 'string') { malformed++; continue; }
    if (!RELAYED_TYPES.includes(msg.type)) { unknown.add(msg.type.replace(/[^\w-]/g, '?').slice(0, 40)); continue; }
    if (unpublished().includes(msg.type)) { refusedTypes.add(msg.type); continue; }
    const bad = unlistedPaths(msg, GATE_FIELDS[msg.type]);
    unlisted += bad.length;
    for (const p of bad) paths.add(`${msg.type}:${p.replace(/[^\w.[\]-]/g, '?').slice(0, 60)}`);
    if (msg.type === 'sfs-ledger' && bad.length === 0) {
      dense(seenMatch, msg.matchId, 'matchId', 'sfs-ledger');
      for (const p of Array.isArray(msg.players) ? msg.players : []) {
        for (const ln of Array.isArray(p?.linhas) ? p.linhas : []) dense(seenLine, ln?.id, 'players[].linhas[].id', 'sfs-ledger');
      }
    }
  }
  if (malformed === 0 && unknown.size === 0 && unlisted === 0 && refusedTypes.size === 0) return null;
  const parts = [];
  if (malformed || unknown.size) {
    parts.push(`${malformed} line(s) without an object "msg" with a string "type" and ` +
      `${unknown.size} unknown message type(s)${unknown.size ? ` [${[...unknown].sort().join(', ')}]` : ''} — ` +
      'such lines are never checked for names');
  }
  if (refusedTypes.size) parts.push(`message type(s) the gate does not publish [${[...refusedTypes].sort().join(', ')}]`);
  if (unlisted) {
    parts.push(`${unlisted} field(s) the gate's public field table does not list [${[...paths].sort().slice(0, 5).join(', ')}${paths.size > 5 ? ', ...' : ''}] — ` +
      'a tape recorded before that table (it may carry a reencounter history, career flags or real database row ids in the ledger)');
  }
  return `error: ${file} has ${parts.join('; and ')}, so the tape is refused. The tape is the author's recording: move it out of site/live/ (never delete it) and run the build again.`;
}

/**
 * Lock 5: wrangler uploads the WHOLE site/live/ folder, but only `*.ndjson` is relabeled and
 * checked. Any other entry (a `.bak` copy, `.NDJSON`, `.ndjson~`, a folder, a link) would be
 * published unchecked. `entries` = [{ name, isFile }] (a symlink is not a file). Returns messages.
 */
export function lockStrayEntries(entries) {
  return entries
    .filter((e) => !(e.isFile && (e.name.endsWith('.ndjson') || e.name === 'latest.json')))
    .map((e) => `error: site/live/ contains "${e.name}", which is not a *.ndjson tape nor latest.json — wrangler would upload it unchecked. ` +
      'Move it out of site/live/ (never delete it; copies and backups belong OUTSIDE site/) and run the build again.');
}

/**
 * Lock 2: a tape with no named `|me|` player cannot be told apart from one recorded before the gate
 * fix, where events that carry only a name left the machine with the author's real nick.
 */
export function lockNoOwner(file, text) {
  if (hasOwner(text)) return null;
  return `error: ${file} has no "|me|" player, so it cannot be told clean from a tape recorded before the gate fix ` +
    '(events that carry only a name may hold the real nick). The tape is the author\'s recording: move it out of site/live/ (never delete it) and run the build again.';
}

/**
 * Lock 3 (allow-list): after relabeling, every value in a name field must be the author's label or a
 * synthetic call-sign of the mask, and every player/event primaryId must be a gate token. Anything
 * else is a real value that got through. Message: file and count only.
 */
export function lockLooseName(file, text) {
  const { messages } = parseTape(text);
  let loose = 0;
  for (const msg of messages) {
    for (const value of nameValues(msg)) if (!ALLOWED_NAMES.has(value)) loose++;
    for (const { id } of tokenCarriers(msg)) if (typeof id === 'string' && !GATE_TOKEN.test(id)) loose++;
  }
  if (loose === 0) return null;
  return `error: ${file} has ${loose} name/id value(s) that are neither the owner label, a synthetic call-sign nor a gate token — ` +
    'a real nick or id may have been published by a tape recorded before the gate fix. ' +
    'The tape is the author\'s recording: move it out of site/live/ (never delete it) and run the build again.';
}

// Lock 6 — the AGE of a tape. The page says that a recording older than 90 days is left out, and nothing
// deletes it: the site is what stops publishing it. The clock is the `epoch` the recorder puts in the NAME
// (`session-<epoch>.ndjson`, server/src/live-tape.ts `nomeDaFita`): the first instant of the session, it crosses a copy and a
// deploy unchanged and it is the only clock a CDN edge can read without opening the file. NEVER the mtime (a copy makes a
// tape look young).
//
// RETENTION_DAYS is a COPY of `RETENCAO_DIAS` in server/src/live-tape.ts (one source of the number; build.test.mjs compares by
// TEXT). Publishable while 0 <= age < RETENTION_MS: exactly 90 days is out, an epoch in the future is out (a wrong clock must
// not buy a tape more time), a name without a readable epoch is out. When in doubt, refuse.
export const RETENTION_DAYS = 90;
export const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;

// Digits only, no leading zero, at most 15 (stays a safe integer): anything else is not a name the recorder writes.
const TAPE_NAME = /^session-([1-9]\d{0,14})\.ndjson$/;

/**
 * `{ ok, reason, epoch }` for a tape file NAME at instant `now` (ms since the Unix epoch, injected: no clock in here).
 * reason: 'unreadable' (no epoch in the name, or `now` is not a finite number), 'future', 'expired'. `epoch` is null when
 * the name carries none. Pure: it receives no content, so no message built from it can carry any.
 */
export function tapeAge(name, now) {
  const m = typeof name === 'string' ? TAPE_NAME.exec(name) : null;
  if (!m || typeof now !== 'number' || !Number.isFinite(now)) return { ok: false, reason: 'unreadable', epoch: m ? Number(m[1]) : null };
  const epoch = Number(m[1]);
  const age = now - epoch;
  if (age < 0) return { ok: false, reason: 'future', epoch };
  if (age >= RETENTION_MS) return { ok: false, reason: 'expired', epoch };
  return { ok: true, reason: null, epoch };
}

/** Lock 6 message (the file and the rule, never content), or null when the tape is young enough to publish. */
export function lockAge(file, now) {
  const { ok, reason } = tapeAge(file, now);
  if (ok) return null;
  // The practice is to COPY a recording into site/live/ (the original stays on the author's PC), so what is refused here is a
  // copy: take the copy out of site/live/, never touch the original, and run the build again.
  const tail = 'What is in site/live/ is a COPY of the author\'s recording (the original stays on the author\'s PC): take the copy out of site/live/ (never delete the original) and run the build again.';
  if (reason === 'expired') {
    return `error: ${file} is ${RETENTION_DAYS} days old or older by the epoch in its name (the site keeps a recording ${RETENTION_DAYS} days), so it is refused. ${tail}`;
  }
  if (reason === 'future') {
    return `error: ${file} has an epoch in its name that is in the future (a wrong clock must not extend a recording's life), so it is refused. ${tail}`;
  }
  return `error: ${file} does not carry a readable epoch in its name (the recorder writes session-<epoch>.ndjson), so its age cannot be told and it is refused. ${tail}`;
}

/** Lock 1 message: a `|me|` name survived relabeling. */
export function errorOwnerSurvived(file, n) {
  return `error: ${file} still has ${n} "|me|" player name(s) that are not the owner label after relabeling — ` +
    'nothing was published from it. The tape is the author\'s recording: move it out of site/live/ (never delete it) and report it.';
}
