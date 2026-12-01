// web/src/hud/frameShape.ts
// The ONE place that says what a frame must look like to be drawn. The reducer and the screens read the fields with no
// defence of their own (`players` is iterated, `score[0]` read, `rating.toFixed()` called) and the HUD has no error
// boundary: a frame whose shape the screen cannot take used to blank the whole tree, and the next valid frame did not
// bring it back. `assertFrameShape` runs in the socket (HUD and overlay) and, for each frame of a recording, in the
// public tape player, BEFORE the reducer; a frame it throws on is SKIPPED, logged once per kind, and the state stays
// as it was. `assertFrameSize` (the text, before `JSON.parse`) runs only in the socket: a recording line arrives read.
//
// DESIGN RULE: refuse only what the screen CANNOT TAKE: a value of a type the screen calls a method on, iterates or
// renders as a child, and a value that commands a loop, an allocation or the number of nodes on screen. A field the
// screen only shows, or does not read at all, never makes a frame be refused. When in doubt, ACCEPT: a valid frame that
// is refused is a HUD that stops, silently, in every real match, which is worse than a malformed frame drawn badly.
// The rules follow what the SERVER emits (the code that builds each field: `recorder.ts`, `score-delta.ts`,
// `stat-event-interpreter.ts`, `sfs-ledger.ts`, `tournament.ts`), not the types of `state.ts`. Examples where the two
// differ: `feed.side` is a text for a crossbar hit and a NUMBER for a derived clear/center (and no screen reads it), so
// it is not checked; a player with an empty name gets `boostSpent: ""` and `eventCounts: ""`.
// A message `type` this file does not know is NOT refused: the reducer ignores it, as it always did.
//
// CEILINGS are where the screen starts to suffer (measured in jsdom, 4v4 frame, cost of one frame on /hud), with the
// largest value found in recordings of real matches far below them:
//   `clock`: one ruler mark per minute of the clock: 1e5 s costs 62 ms (2.2k nodes), 3e5 s 152 ms, 1e6 s 441 ms, 1e7 s 3.8 s;
//   a rating: the goal chip builds one 0.1 step per 0.1 of rating gained: 1e5 costs 40 ms, 1e7 5.5 s, near 1e9 out of memory;
//   `players`: 64 cost 58 ms on /hud, 128 102 ms, 500 0.4 s, 2000 2.2 s;  scores of the podium: 64 cost 27 ms, 500 154 ms;
//   `session.form` on /overlay: 1000 cost 10 ms (1k nodes), 5000 62 ms; ledger players on `?view=score`: 64 cost 88 ms, 500 716 ms;
//   the other lists and maps measured at 5000 items cost under 20 ms each (matchGoals, history, via, brokenRecords, teams,
//   ledger lines at 50000, eventCounts keys) and a 1 MB text 13 ms: their ceiling is only a bound on memory.
// A ceiling is checked before the work it protects (a list's length before its items, the text's size before JSON.parse).
// Numbers must be finite: JSON has no NaN, but `1e999` parses to Infinity, and a non-finite clock made the HUD loop until
// the page ran out of memory.
import type { ServerMsg } from './state';

/** The path of the first field that is not what the screen needs, e.g. `live.players[].eventCounts`. Never carries a
 *  value from the frame (a value may be a real nick): the path is built from the schema below, nothing else. */
export class MalformedFrameError extends Error {
  constructor(where: string) {
    super(`frame has a malformed field: ${where}`);
    this.name = 'MalformedFrameError';
  }
}

/** `null` = fine; otherwise the path of the first problem. */
type Check = (v: unknown, at: string) => string | null;

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const MAX_FRAME_CHARS = 4_000_000; // the text of one frame
const MAX_CLOCK = 100_000; // seconds (a match is 300 s plus overtime)
const MAX_RATING = 1000; // the Statfeed Score is 0..10; the ceiling only stops the goal chip's step loop
const MAX_PLAYERS = 64; // 8 in a 4v4
const MAX_TEAMS = 64;
const MAX_SCORES = 128;
const MAX_FORM = 1000; // the screen shows 5
const MAX_GOALS = 5000;
const MAX_VIA = 1000;
const MAX_RECORDS = 1000;
const MAX_HISTORY = 5000;
const MAX_LINES = 50_000;
const MAX_EVENT_KINDS = 5000;

const finite: Check = (v, at) => (typeof v === 'number' && Number.isFinite(v) ? null : at);
const str: Check = (v, at) => (typeof v === 'string' ? null : at);
const bool: Check = (v, at) => (typeof v === 'boolean' ? null : at);
/** a finite number inside ±max (a value that commands a loop) */
const bounded =
  (max: number): Check =>
  (v, at) =>
    typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max ? null : at;
const clock = bounded(MAX_CLOCK);
const rating = bounded(MAX_RATING);

/** the value may be absent or null (an optional field; the server's JSON writes nulls where the type says undefined) */
const maybe =
  (c: Check): Check =>
  (v, at) =>
    v === undefined || v === null ? null : c(v, at);

/** the value may be null but must be there (a field the screens read without a guard) */
const nullable =
  (c: Check): Check =>
  (v, at) =>
    v === null ? null : c(v, at);

/** the empty string where the check wants something else (the server writes `""` for the fields of a player with an empty name) */
const orEmptyText =
  (c: Check): Check =>
  (v, at) =>
    v === '' ? null : c(v, at);

/** a list of at most `max` items, each passing `c`; the length is checked BEFORE any item is visited */
const list =
  (c: Check, max: number): Check =>
  (v, at) => {
    if (!Array.isArray(v) || v.length > max) return at;
    for (const item of v) {
      const bad = c(item, `${at}[]`);
      if (bad) return bad;
    }
    return null;
  };

const pair =
  (c: Check): Check =>
  (v, at) => (Array.isArray(v) && v.length === 2 ? list(c, 2)(v, at) : at);

/** an object of at most `max` keys whose every value passes `c` (`eventCounts`: event name -> count); the keys are
 *  counted with a loop that stops at the ceiling, so an object with a million keys is not walked */
const record =
  (c: Check, max: number): Check =>
  (v, at) => {
    if (!isPlain(v)) return at;
    let n = 0;
    for (const k in v) {
      if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
      if (++n > max) return at;
    }
    for (const k of Object.keys(v)) {
      const bad = c(v[k], `${at}.*`);
      if (bad) return bad;
    }
    return null;
  };

const shape =
  (fields: Record<string, Check>): Check =>
  (v, at) => {
    if (!isPlain(v)) return at;
    for (const k of Object.keys(fields)) {
      const bad = fields[k](v[k], `${at}.${k}`);
      if (bad) return bad;
    }
    return null;
  };

// recorder.ts `pushGoal` / `stampGoalEcho` / the reconstruction of a resumed match
const point = shape({ x: finite, y: finite, z: finite });
const lastGoal = shape({
  playerName: maybe(str),
  team: maybe(finite),
  speedKmh: maybe(finite),
  shotFrom: maybe(point),
  via: maybe(list(point, MAX_VIA)),
  impact: maybe(point),
  speedRecord: maybe(bool),
  distRecord: maybe(bool),
  wallClock: finite,
});

// recorder.ts `emitLive`
const player = shape({
  primaryId: maybe(str),
  name: maybe(str),
  team: maybe(finite),
  rating: nullable(rating),
  score: maybe(finite),
  goals: maybe(finite),
  assists: maybe(finite),
  saves: maybe(finite),
  shots: maybe(finite),
  demos: maybe(finite),
  touches: maybe(finite),
  carTouches: maybe(finite),
  boost: maybe(finite),
  bBoosting: maybe(bool),
  bDemolished: maybe(bool),
  attacker: maybe(str),
  boostSpent: orEmptyText(maybe(finite)), // `(name && …) ?? 0`: "" for an empty name
  eventCounts: orEmptyText(record(finite, MAX_EVENT_KINDS)), // idem; the card reads `eventCounts.X`: absent is not taken
});

// fields.ts `teamColors`
const team = shape({ num: maybe(finite), name: maybe(str), colorPrimary: maybe(str), colorSecondary: maybe(str) });

// recorder.ts `computeSessionSummary`
const session = shape({
  wins: finite,
  losses: finite,
  streak: finite,
  goalDiff: finite,
  mvps: finite,
  avgRating: rating,
  form: list(str, MAX_FORM),
  since: maybe(str),
});

const scoreRow = shape({
  name: maybe(str),
  team: maybe(finite),
  rating: maybe(rating),
  score: maybe(finite),
  goals: maybe(finite),
  assists: maybe(finite),
  saves: maybe(finite),
  shots: maybe(finite),
  touches: maybe(finite),
  demos: maybe(finite),
  mvp: maybe(bool),
  isMe: maybe(bool),
});

const brokenRecord = shape({ id: str, label: str, previous: finite, value: finite, tied: bool });

// sfs-ledger.ts: `peso` is a number or null, never absent (the screen tests `=== null`)
const ledgerLine = shape({ id: finite, gameTime: maybe(finite), overtime: maybe(bool), type: str, peso: nullable(finite), nota: rating });
const ledgerPlayer = shape({ primaryId: maybe(str), name: maybe(str), team: maybe(finite), nota: rating, linhas: list(ledgerLine, MAX_LINES) });

const SCHEMAS: Record<string, Check> = {
  live: shape({
    phase: maybe(str),
    score: pair(finite),
    clock: maybe(clock),
    overtime: maybe(bool),
    myRating: maybe(rating),
    pressure: maybe(bounded(10)), // written into a CSS `calc(...)`: a number printed with an exponent (1e+308) breaks the style
    possession: maybe(pair(finite)),
    ballSpeed: maybe(finite),
    teams: maybe(list(team, MAX_TEAMS)),
    arena: maybe(str),
    session: maybe(session),
    players: list(player, MAX_PLAYERS),
    lastGoal: maybe(lastGoal),
    matchGoals: maybe(list(lastGoal, MAX_GOALS)),
  }),
  goal: shape({ goal: lastGoal, history: maybe(list(lastGoal, MAX_GOALS)) }),
  // recorder.ts `recordStatEvent`: the fields of the event, then the `metadata` of each producer spread over them. The
  // metadata (`side` as a text or a number, `x`/`y`/`z`, `source`, `detector`, `confidence`, `rate`, `lastTouch*`) is
  // not read by any screen and is not checked.
  feed: shape({
    eventType: str,
    playerName: maybe(str),
    team: maybe(finite),
    gameTime: maybe(finite),
    wallClock: finite,
    goalSpeed: maybe(finite),
    overtime: maybe(bool),
    ballSpeed: maybe(finite),
    leverage: maybe(finite),
    diffAntes: maybe(finite),
    esteveAtras: maybe(bool),
  }),
  reencontro: shape({
    primaryId: maybe(str),
    name: str, // the reunion card trims it
    encounters: maybe(finite),
    history: list(shape({ startedAt: maybe(str), team0: maybe(finite), team1: maybe(finite), result: maybe(str), wasAlly: maybe(bool), goals: maybe(finite), assists: maybe(finite), saves: maybe(finite), shots: maybe(finite) }), MAX_HISTORY),
  }),
  phase: shape({ phase: str, session: maybe(session) }),
  'match-ended': shape({
    result: maybe(str),
    team0: maybe(finite),
    team1: maybe(finite),
    scores: maybe(list(scoreRow, MAX_SCORES)),
    session: maybe(session),
    brokenRecords: maybe(list(brokenRecord, MAX_RECORDS)),
    careerMvps: maybe(finite),
  }),
  'tournament-advance': shape({ round: str, seriesScore: shape({ mine: finite, theirs: finite }), status: str, event: str }),
  'sfs-ledger': shape({ matchId: finite, players: list(ledgerPlayer, MAX_PLAYERS) }),
};

/** The size of a frame's text, checked BEFORE `JSON.parse` (a frame of tens of megabytes is refused unparsed). */
export function assertFrameSize(text: string): void {
  if (text.length > MAX_FRAME_CHARS) throw new MalformedFrameError('frame size');
}

/** Throws a `MalformedFrameError` (naming the field, never a value) when `msg` cannot be drawn. */
export function assertFrameShape(msg: unknown): asserts msg is ServerMsg {
  if (!isPlain(msg)) throw new MalformedFrameError('frame');
  const type = msg.type;
  if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(SCHEMAS, type)) return; // a type nobody here knows: the reducer ignores it
  const bad = SCHEMAS[type](msg, type);
  if (bad) throw new MalformedFrameError(bad);
}

const skippedFrameKinds = new Set<string>();

const SKIPPED_KINDS_MAX = 20;

/** Forgets the kinds already logged (tests only: the set is module state). */
export function resetSkippedFrameLog(): void {
  skippedFrameKinds.clear();
}

/** Logs a skipped frame once per kind, so a stream of identical failures doesn't flood the console; at most
 *  SKIPPED_KINDS_MAX kinds are ever remembered or logged. What is printed: for a frame that does not pass the shape
 *  check, the name of the field (a path from the schema above); for a frame that is not JSON, a fixed text; for any
 *  other error, its class and its message ONLY IF the message contains no quote character, otherwise the class and a
 *  fixed text. Why: the engine puts the name of a property it failed to read between quotes (`reading 'x'`), and a
 *  property name may come from the frame, where it can be a real nick; this log runs in the browser of whoever opens
 *  the page. A message with no quote has no property name in it (what is left is the text of our own code). */
export function reportSkippedFrame(err: unknown): void {
  const kind =
    err instanceof SyntaxError
      ? 'SyntaxError: frame is not valid JSON'
      : err instanceof MalformedFrameError
        ? `${err.name}: ${err.message}`
        : err instanceof Error
          ? `${err.name}: ${/['"`]/.test(err.message) ? 'the frame could not be handled' : err.message}`
          : 'a thrown value that is not an Error';
  const shown = kind.slice(0, 200);
  if (skippedFrameKinds.has(shown) || skippedFrameKinds.size >= SKIPPED_KINDS_MAX) return;
  skippedFrameKinds.add(shown);
  console.error(`[HUD] frame skipped: ${shown}`);
}
