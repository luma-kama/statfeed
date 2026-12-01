// shared/mask-names.ts
// Name masking for the public surface. Born in the HUD (option B) and CHANGED SIDES
// later: the finding that flipped it is that the mask only ran in the BROWSER —
// so anything that left the Owner's machine through any other pipe (relay, tape)
// would go out with the real nick. Now the body lives here and is imported by both
// sides, same pattern as `shared/dto.ts`:
//  - `server/src/live-publish.ts` applies it at the publisher's OUTPUT — the wire
//    already leaves clean;
//  - `web/src/hud/maskNames.ts` re-exports it and keeps applying it under
//    `?names=synthetic`, as defense in depth (the Owner's local HUD is never masked).
//
// The mask runs AFTER event linking, which is done by NAME (`recorder.ts` links
// goal/assist/reunion by `playerName`): renaming before that would break the
// attribution. That's why the point is the exit edge, never the parse.
//
// Bots: the Stats API doesn't expose any field that tells a bot from a human in the
// payload that reaches the HUD — with no signal to decide, a bot is masked like any
// other third party.
//
// Pure: no global state, no I/O. `MaskRoster` is the mapping handed around so far
// (by primaryId AND by name, because events like goal/feed/scores only carry the
// name) and passed in/out explicitly — the caller holds onto it between messages.
// **Never persisted**: a name mapping on disk becomes a stable pseudonym, which is
// personal data with every obligation that comes back with it.

/** Roster of synthetic names for third parties — one-word call-signs, same style
 *  as the showcase cast. Today's real max is 4v4 (7 third parties not counting the Owner). */
export const SYNTHETIC_NAMES = [
  // the original 7 — do NOT reorder: three tests pin down indexes 0..2 (Halcyon,
  // Ridgeback, Comet are the showcase cast).
  'Halcyon',
  'Ridgeback',
  'Comet',
  'Cinder',
  'Onyx',
  'Solstice',
  'Meridian',
  // +5 more, at the END of the list: with 12 names, the pick-skips-occupied choice has
  // real headroom above the 4v4 cap. 'Vantage' was deliberately left out — it's
  // VITRINE_ME, the showcase's Owner, and a third party with that name would confuse
  // the two.
  'Obsidian',
  'Pyrite',
  'Kestrel',
  'Zephyr',
  'Auriga',
];

export interface MaskRoster {
  /** real primaryId → synthetic name already assigned. */
  byId: Record<string, string>;
  /** real name → synthetic name (resolves playerName with no id: goal/feed/scores). */
  byName: Record<string, string>;
  /** next index to pull from SYNTHETIC_NAMES (cycles if the match goes above 4v4). */
  next: number;
  /**
   * Synthetic names IN USE in the current match — the ones for the players in the last
   * `live` frame. This is what a new pick skips. It isn't a cache: it's the only
   * information the mask has about "who's on the field right now", and it only exists
   * in `live`.
   */
  emUso: readonly string[];
  /**
   * Names under which a profile of the Owner has already been seen BY ID in this session
   * (`live.players[]` and `sfs-ledger.players[]` carry ids). It is what lets an event that
   * only carries a name (feed/goal/scores/lastGoal/matchGoals/attacker) be recognized as the
   * Owner's: a name alone never is. RAM only, like the rest of the roster — never persisted —
   * and the publisher zeroes it at the tape cut.
   */
  ownerSeen?: readonly string[];
}

export const EMPTY_ROSTER: MaskRoster = { byId: {}, byName: {}, next: 0, emUso: [] };

export interface MaskOwner {
  primaryId: string | null;
  name: string | null;
}

/** One profile of the Owner or the list of them (one Owner, several Profiles). */
export type MaskOwners = MaskOwner | readonly MaskOwner[];

const profilesOf = (owner: MaskOwners): readonly MaskOwner[] => ('primaryId' in owner ? [owner] : (owner as readonly MaskOwner[]));

/**
 * "Is this the Owner?" — the rule lives in exactly ONE place because two consumers
 * depend on it: the name mask and the publisher's `primaryId` token.
 *
 * - **Event WITH an id: the id alone decides** (any profile on the list). A third party
 *   with the SAME nick as the Owner — a common Rocket League troll move — never gets the
 *   real nick preserved nor the reserved `…|me|0` token.
 * - **Event with NO id** (goal/feed/scores/lastGoal/matchGoals/attacker only carry a
 *   name): a name alone does NOT identify the Owner. It is the Owner's only if that name
 *   is the name of a profile still on the list AND that profile was already seen BY ID in
 *   this session (`seen`, i.e. `MaskRoster.ownerSeen`). Otherwise the Owner's nick would
 *   leave in the clear whenever he plays on an account the gate doesn't know: the account
 *   is masked by id in `live.players[]`, and the next name-only event matched the nick.
 *   `seen` omitted = nothing was seen = fails closed.
 * - **No profile on the list has an id** (the public page only knows `?me=<nick>`, no
 *   `/api/me`): by name, as it always was. An empty list (zero state) is nobody.
 * - `previous_names` never enter: a nick the Owner abandoned may be someone else's today.
 */
export function isOwner(
  owner: MaskOwners,
  primaryId: string | null | undefined,
  name: string | null | undefined,
  seen?: readonly string[],
): boolean {
  const profiles = profilesOf(owner);
  if (profiles.length === 0) return false;
  if (!profiles.some((o) => o.primaryId)) return !!name && profiles.some((o) => !!o.name && o.name === name);
  if (primaryId != null) return profiles.some((o) => o.primaryId === primaryId);
  if (!name || !seen?.includes(name)) return false;
  return profiles.some((o) => !!o.primaryId && o.name === name);
}

/** Reads `map[key]` only when `key` is the map's OWN key: a nick or an id that spells `constructor`, `toString` or
 *  `__proto__` must not come back as something inherited from `Object.prototype`. */
export const ownValue = <V>(map: Readonly<Record<string, V>>, key: string): V | undefined =>
  Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;

/** Finds (or assigns) the synthetic name, filling in BOTH indexes even when only one
 *  arrived first — this is what guarantees consistency regardless of ORDER (the feed can
 *  arrive before the player card, or the other way around: both land on the same synthetic). */
/**
 * Picks the next FREE name from the cycle, skipping the ones already on the field. If
 * all of them are in use — a match bigger than the list —, it still returns the next
 * one from the cycle: repeating a name is bad, but a label like "Player N" was
 * rejected during the nickname review, and breaking isn't an option.
 */
function proximoLivre(next: number, emUso: ReadonlySet<string>, reserved: ReadonlySet<string>): { nome: string; next: number } {
  // a synthetic that equals the real nick of an Owner profile is never handed out: the public page relabels every
  // name equal to the Owner's as "You", so a third party wearing it would be shown as the Owner.
  // First pass respects the names in use; second (every free name taken) only skips the reserved ones.
  for (const respectInUse of [true, false]) {
    for (let d = 0; d < SYNTHETIC_NAMES.length; d++) {
      const nome = SYNTHETIC_NAMES[(next + d) % SYNTHETIC_NAMES.length];
      if (reserved.has(nome.toLowerCase())) continue;
      if (!respectInUse || !emUso.has(nome)) return { nome, next: next + d + 1 };
    }
  }
  return { nome: SYNTHETIC_NAMES[next % SYNTHETIC_NAMES.length], next: next + 1 };
}

/**
 * Synthetic name for `name`/`id`. **Whoever already has a name this session keeps it**
 * — the stability guarantee applies to whoever has already been christened, and it's
 * only the CHOICE of a new name that skips the occupied ones.
 */
function resolveSynthetic(
  roster: MaskRoster,
  id: string | null,
  name: string,
  emUso: ReadonlySet<string> = new Set(roster.emUso),
  reserved: ReadonlySet<string> = new Set(),
): { synthetic: string; roster: MaskRoster } {
  // a name already handed out wins — EXCEPT when it has since become the real nick of an Owner profile (one confirmed
  // mid-session): the public page relabels that name as "You", so the third party gets another synthetic from now on.
  const given = (id && ownValue(roster.byId, id)) || ownValue(roster.byName, name);
  const known = given && reserved.has(given.toLowerCase()) ? undefined : given;
  const escolha = known === undefined || known === null ? proximoLivre(roster.next, emUso, reserved) : null;
  const synthetic = known ?? escolha!.nome;
  const byId = id && ownValue(roster.byId, id) !== synthetic ? { ...roster.byId, [id]: synthetic } : roster.byId;
  const byName = ownValue(roster.byName, name) !== synthetic ? { ...roster.byName, [name]: synthetic } : roster.byName;
  if (byId === roster.byId && byName === roster.byName) return { synthetic, roster };
  return { synthetic, roster: { ...roster, byId, byName, next: escolha ? escolha.next : roster.next } };
}

// STRUCTURAL view of the messages the mask touches. Deliberately not web's `ServerMsg`:
// this module is shared, and the server doesn't have (or want) the HUD's type tree.
// Each side calls with its own type and gets the same type back (generic in M below)
// — the view only describes the fields the mask rewrites.
interface ComNome {
  primaryId?: string | null;
  name?: string | null;
  attacker?: string | null;
  playerName?: string | null;
}
interface MsgMascaravel extends ComNome {
  type: string;
  players?: ComNome[];
  lastGoal?: ComNome | null;
  matchGoals?: ComNome[];
  goal?: ComNome;
  history?: ComNome[];
  scores?: ComNome[];
}

/**
 * The lists of objects `maskNames` walks, per message type: the one place that says where a name can hide inside a
 * list. The gate reads it too, to drop non-object items from exactly these lists BEFORE masking (a `null` item would
 * make the mask throw and the whole message vanish). A list the mask starts walking must be added here.
 */
export const MASKED_LISTS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  live: Object.freeze(['players', 'matchGoals']),
  goal: Object.freeze(['history']),
  'match-ended': Object.freeze(['scores']),
  'sfs-ledger': Object.freeze(['players']),
});

/**
 * Replaces the name of every player who is NOT the Owner with a stable synthetic
 * within the given roster. Generic in `M` to return the SAME type that came in: web
 * passes `ServerMsg`, the publisher passes the recorder's payload, and neither one
 * loses its type.
 */
export function maskNames<M extends object>(msg: M, roster: MaskRoster, owner: MaskOwners): { msg: M; roster: MaskRoster } {
  let r = roster;
  const m = msg as unknown as MsgMascaravel;

  // `null`/`undefined` pass straight through (an event with no known author is common —
  // e.g. a team feed entry); the Owner passes straight through, with the real name.
  // Generic in T to preserve the difference between `string|null` and `string|undefined`
  // for each source field.
  // names occupied in the current match; in `live` it's rebuilt from the frame itself
  // (the only source of "who's on the field right now"), and grows with every name
  // assigned in this message.
  let emUso = new Set(r.emUso);
  // real nicks of the Owner's profiles: no third party is ever given a synthetic equal to one of them
  const reserved = new Set(profilesOf(owner).flatMap((o) => (o.name ? [o.name.toLowerCase()] : [])));
  // names under which an Owner profile was seen BY ID (see `isOwner`); grows in `live`/`sfs-ledger`
  let seen: readonly string[] = r.ownerSeen ?? [];
  // frames that carry ids mark the Owner's profiles BEFORE any name of the same frame is masked:
  // the first `live` after a boot already carries `lastGoal`/`matchGoals` with the Owner's name.
  const markOwnerSeen = (players: ComNome[] | undefined): void => {
    let changed = false;
    for (const p of players ?? []) {
      if (p.primaryId != null && p.name != null && !seen.includes(p.name) && isOwner(owner, p.primaryId, p.name)) {
        seen = [...seen, p.name];
        changed = true;
      }
    }
    if (changed) r = { ...r, ownerSeen: seen };
  };

  const maskName = <T extends string | null | undefined>(id: string | null | undefined, name: T): T => {
    if (name == null) return name;
    if (isOwner(owner, id, name, seen)) return name;
    const res = resolveSynthetic(r, id ?? null, name, emUso, reserved);
    r = res.roster;
    emUso.add(res.synthetic);
    return res.synthetic as T;
  };

  const maskPlayer = <P extends ComNome>(p: P): P => ({ ...p, name: maskName(p.primaryId, p.name), attacker: maskName(null, p.attacker) });
  const maskGoal = <G extends ComNome>(g: G): G => ({ ...g, playerName: maskName(null, g.playerName) });
  const maskScore = <S extends ComNome>(s: S): S => ({ ...s, name: maskName(null, s.name) });

  let out: MsgMascaravel;
  switch (m.type) {
    case 'live': {
      // 1st pass: whoever ALREADY has a name claims the slot BEFORE any naming happens.
      // This is where the stale-index bug dies — a player who COMES BACK from another
      // match carries the old index, and without looking first a newcomer could draw the
      // same name for the rest of the cycle.
      emUso = new Set<string>();
      markOwnerSeen(m.players);
      for (const p of m.players ?? []) {
        if (p.name == null || isOwner(owner, p.primaryId, p.name, seen)) continue;
        const conhecido = (p.primaryId && ownValue(r.byId, p.primaryId)) || ownValue(r.byName, p.name);
        if (conhecido) emUso.add(conhecido);
      }
      out = {
        ...m,
        players: m.players?.map(maskPlayer),
        lastGoal: m.lastGoal ? maskGoal(m.lastGoal) : m.lastGoal,
        matchGoals: m.matchGoals?.map(maskGoal),
      };
      // the frame defines who's on the field until the next one — including for the
      // discrete events (feed/goal/scores) that arrive in between.
      r = { ...r, emUso: [...emUso] };
      break;
    }
    case 'feed':
      out = { ...m, playerName: maskName(null, m.playerName) };
      break;
    case 'reencontro':
      out = { ...m, name: maskName(m.primaryId, m.name) };
      break;
    case 'goal':
      out = { ...m, goal: m.goal ? maskGoal(m.goal) : m.goal, history: m.history?.map(maskGoal) };
      break;
    case 'match-ended':
      out = { ...m, scores: m.scores?.map(maskScore) };
      break;
    // sfs-ledger (dashboard ?view=score): same shape as `live.players`, but without
    // `attacker` — doesn't reuse maskPlayer (which would write a ghost `attacker:
    // undefined` onto the object) and does NOT touch `emUso`/the 1st pass: `live` already
    // defines who's on the field, and the ledger is born right after it in the same
    // stat_event tick.
    case 'sfs-ledger':
      markOwnerSeen(m.players);
      out = { ...m, players: m.players?.map((p) => ({ ...p, name: maskName(p.primaryId, p.name) })) };
      break;
    default:
      return { msg, roster: r };
  }
  return { msg: out as unknown as M, roster: r };
}
