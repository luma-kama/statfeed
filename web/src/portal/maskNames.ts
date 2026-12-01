// web/src/portal/maskNames.ts
// Public-media capture (site tone/typography/carousel):
// `?names=synthetic` masks player nicks that aren't the Owner — to
// capture public media (portal screenshots/video) with no blur or "Player N"
// (nicks in public media).
// Same roster as the HUD's vitrine mode (web/src/hud/vitrine/fixtures.ts).
//
// ONE pure function, applied at the portal's single data entry point
// (api.ts#get) — not in every component. Pure = no GLOBAL state and no I/O:
// each player's synthetic name is always f(primaryId) via a hash — the same
// input always gives the same output, in any response, with no need for a
// cache between calls (and no localStorage — it's a capture flag, not a
// preference). The Map used inside is local to each
// call (it exists only to make boostSpent/timeline/styleBadges — which only
// have the raw name, no id — match the synthetic name `players[]` already
// decided for the same player in the SAME response; see ownerAndMapFromPlayers).
//
// Owner: recognized by the `isMe` the server already sends in MatchPlayerRow —
// equivalent to the HUD's /api/me, just already embedded in the payload (shared/dto.ts).

// 'Vantage' NEVER goes in here (a correction-round finding): it's the VITRINE_ME —
// the same deliberate exclusion `shared/mask-names.ts` (SYNTHETIC_NAMES) already makes — an
// OPPONENT labeled "Vantage" in the portal's public media would confuse the two things.
const ROSTER = ['Halcyon', 'Ridgeback', 'Comet', 'Cinder'] as const;

function hash(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h;
}

/** Stable synthetic name for `key`. Past the 4th distinct player: a short
 * numeric suffix ("Halcyon 2"), deterministic, no lookup table. */
function syntheticName(key: string): string {
  const i = hash(key) % 37; // prime — doesn't repeat the pattern every 4 keys
  const base = ROSTER[i % ROSTER.length];
  const cycle = Math.floor(i / ROSTER.length) + 1;
  return cycle === 1 ? base : `${base} ${cycle}`;
}

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function isPlayerRow(v: unknown): v is { primaryId: string; name: string; isMe?: boolean } {
  return (
    !!v && typeof v === 'object' && !Array.isArray(v) &&
    typeof (v as Record<string, unknown>).primaryId === 'string' &&
    typeof (v as Record<string, unknown>).name === 'string'
  );
}

// The portal's contract (shared/dto.ts) has no "isBot" column — no table
// distinguishes a bot from a random. The only signal the data actually gives is the
// name: a Psyonix bot arrives with the `BOT_` prefix (e.g. BOT_C4L3B3, seen in an
// 08/28 review, §3.2). Decision registered internally on 08/28: keep it —
// it's not a person, and showing the bot reinforces that the match is real.
const isBotName = (name: string): boolean => name.startsWith('BOT_');

type NameMap = Map<string, string>;

/** Pure mask: takes the already-parsed API payload and returns a COPY with
 * every player name that isn't the Owner swapped for a stable synthetic one.
 * Covers for free any response that uses the contract's shapes
 * (shared/dto.ts): the `{primaryId,name[,isMe]}` object (MatchPlayerRow,
 * CatalogEntry, Dossier), the standalone `name`/`playerName`/`lastTouchName`
 * field (reencontro, TimelineEvent, StyleBadge), and the `boostSpent`
 * dictionary (key = name, not id). Whatever falls outside a future response with
 * none of these shapes isn't masked — flag it if it shows up. */
export function maskNames<T>(data: T): T {
  return walk(data as Json, null, null) as T;
}

/** Final name for a player row: the Owner and a bot keep the real name; the
 * rest becomes a stable synthetic name by primaryId (never by name — the name
 * is exactly what's being hidden). */
function maskPlayerName(name: string, primaryId: string, isMe: boolean | undefined): string {
  return isMe || isBotName(name) ? name : syntheticName(primaryId);
}

/** real name → name already decided for it (its own, if Owner/bot) — built
 * from `players[]` (the only place with primaryId) and passed down,
 * so timeline/styleBadges/boostSpent (raw name, no id) match
 * players[] instead of masking each one by hashing the raw name — otherwise the same
 * player would come out with DIFFERENT synthetic names in different fields of the same response. */
function ownerAndMapFromPlayers(players: Json): { ownerName: string | null; map: NameMap } {
  const map: NameMap = new Map();
  let ownerName: string | null = null;
  if (Array.isArray(players)) {
    for (const p of players) {
      if (!isPlayerRow(p)) continue;
      map.set(p.name, maskPlayerName(p.name, p.primaryId, p.isMe));
      if (p.isMe) ownerName = p.name;
    }
  }
  return { ownerName, map };
}

/** Masks a standalone name (no primaryId next to it): uses the `players[]`
 * map when it exists (timeline/styleBadges/boostSpent from the SAME response); with
 * no map (reencontro, or a name that doesn't match any players[] in this
 * response), it falls back to hashing the raw name — the same raw name always masks the same way. */
function maskLooseName(name: string, ownerName: string | null, map: NameMap): string {
  if (name === ownerName || isBotName(name)) return name;
  return map.get(name) ?? syntheticName(name);
}

/** Writes `obj[key] = value`, as an own data property for EVERY key. The plain assignment is wrong for exactly one:
 * `'__proto__'` sets the prototype instead (and the entry vanishes); keys here come from the payload, and a nick is
 * one of them. Only that key pays for `Object.defineProperty` (it is ~2x slower per property, and this runs on every
 * property of every response, a 60k-point heatmap included).
 * The copy stays a plain object on purpose — not `Object.create(null)`, not a `Map`: it is returned as the payload's
 * own type `T`, and what consumes it (the pages, `ownValue`, `Object.entries`, spreads and the tests' `toEqual`)
 * expects an ordinary object; a `Map` would not even be JSON-shaped. */
function setOwn(obj: { [k: string]: Json }, key: string, value: Json): void {
  if (key === '__proto__') Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
  else obj[key] = value;
}

function walk(node: Json, ownerName: string | null, map: NameMap | null): Json {
  if (Array.isArray(node)) return node.map((n) => walk(n, ownerName, map));
  if (node === null || typeof node !== 'object') return node;

  if (isPlayerRow(node)) {
    const maskedName = maskPlayerName(node.name, node.primaryId, node.isMe);
    const out: { [k: string]: Json } = {};
    for (const [k, v] of Object.entries(node)) setOwn(out, k, k === 'name' ? maskedName : walk(v, ownerName, map));
    return out;
  }

  // players[] is this response's source of truth: rebuilds owner+map from
  // it before processing the sibling fields (otherwise they'd inherit the map from
  // a level above, which could belong to a different match/context).
  const players = (node as Record<string, Json>).players;
  const local = Array.isArray(players) ? ownerAndMapFromPlayers(players) : { ownerName, map: map ?? new Map() };

  const out: { [k: string]: Json } = {};
  for (const [key, val] of Object.entries(node)) {
    if (key === 'boostSpent' && val && typeof val === 'object' && !Array.isArray(val)) {
      const masked: { [k: string]: Json } = {};
      for (const [name, amount] of Object.entries(val)) setOwn(masked, maskLooseName(name, local.ownerName, local.map), amount);
      out[key] = masked; // `key` is the literal 'boostSpent' here, not payload text
      continue;
    }
    if ((key === 'name' || key === 'playerName' || key === 'lastTouchName') && typeof val === 'string') {
      out[key] = maskLooseName(val, local.ownerName, local.map); // `key` is one of the three literals above
      continue;
    }
    setOwn(out, key, walk(val, local.ownerName, local.map));
  }
  return out;
}
