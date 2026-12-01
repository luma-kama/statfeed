// server/src/config.ts
// Product config on the user's machine — from the installer's early phases.
//
// Lives in %LOCALAPPDATA%\statfeed, next to the skins folder: OUTSIDE the install
// directory, so it survives an app update and doesn't need permission in Program Files.
//
// This is a convenience, never a dependency: a missing or corrupted file returns {} and
// the server still comes up. Nothing here can become a reason for "won't start".
import fs from 'node:fs';
import path from 'node:path';
import { configDir } from './env.js';
import { PRIVATE_FILE_MODE, mkdirPrivate } from './private-fs.js';

// lives in the env helper along with the other folders (STATFEED_CONFIG_DIR), but stays
// exported from here: `config.configDir()` is the name the rest of the server knows.
export { configDir };

export interface StatfeedConfig {
  /** the port the server is listening on RIGHT NOW — whoever opens the shortcut or tray
   *  reads it from here instead of hardcoding 8123 (a silent port change is the root cause
   *  of the double-collector problem) */
  port?: number;
  /** Rocket League folder picked by hand when auto-detection fails */
  rocketLeagueDir?: string;
  /** the PacketSendRate that existed BEFORE we touched it — recorded once, on the first
   *  write. This is what the uninstaller restores: cleaning up after yourself looks less
   *  like malware, and it's the right thing to do */
  originalPacketSendRate?: number;
  /** URL of the static `latest.json` (Pages). Absent = the app never asks about a new
   *  version. This absence is what keeps update-check OFF by default: turning on the
   *  external channel is a maintainer decision under the project's privacy rule */
  updateLatestUrl?: string;
  /** URL of the Worker that counts weekly active instances. Absent = no ping goes out */
  updateCountUrl?: string;
  /** when this instance last counted itself (epoch ms). This is the entire
   *  self-throttling mechanism, and it lives on the client precisely so the ping doesn't
   *  need to carry any identifier: the server doesn't distinguish instances, and shouldn't.
   *
   *  It's a timestamp, not the ISO week that used to live here: the calendar week turns
   *  over at the SAME instant for everyone, so every instance used to count itself on
   *  Monday and the KV writes collided on the same day. Anchored to the instance's own
   *  last check-in, each instance gets its own cutoff. It never leaves the machine — the
   *  only process that reads this number is the one that wrote it. */
  updateCountedAt?: number;
  /** @deprecated LEGACY — the ISO week that `updateCountedAt` replaced. It only exists
   *  here so it can be ERASED: whoever still has the old key in their file gets
   *  `undefined` on update-check's first write, and `JSON.stringify` omits undefined.
   *  Without this the key would stay forever in a file someone might open to check what
   *  the product stores — and explaining a dead field is worse than not having the field. */
  updateCountedWeek?: string;
}

export function configPath(dir = configDir()): string {
  return path.join(dir, 'config.json');
}

const inteiroEntre =
  (min: number, max: number) =>
  (v: unknown): boolean =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

const textoComConteudo = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';

/**
 * A URL `fetch` can actually use AND that speaks HTTPS: `javascript:`, `file:` and the like don't get in, and
 * neither does plain `http:` — the update check sends a version and reads a version, and in clear text both can
 * be read and rewritten on the way. Loopback included: a local test server answers over https like any other.
 */
const urlHttps = (v: unknown): boolean => {
  if (typeof v !== 'string') return false;
  try {
    return new URL(v).protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * What each known field has to be to count. A field that doesn't pass is DISCARDED on
 * read, so the rest of the product gets "absent" and falls back to the default — never a
 * value that blows up three layers downstream.
 *
 * Measured with the code from before this guard existed, which is why it exists:
 *  - `rocketLeagueDir: 123` → `TypeError: The "path" argument must be of type string` inside
 *    `findRocketLeague()`, i.e. game detection died on every check;
 *  - `originalPacketSendRate: {}` → UNINSTALL would write `PacketSendRate=[object Object]`
 *    to the Rocket League ini. The product exists to fix that file; corrupting it on the
 *    way out is the worst possible outcome;
 *  - `port: "abc"` → entered the instance-discovery port list and turned into a `fetch`
 *    against an invalid URL.
 *
 * An integer is required wherever the value becomes a port or an ini line: `8123.5` isn't a
 * port, and `PacketSendRate=30.0000001` isn't what the engine expects to read back.
 */
type Regra = (v: unknown) => boolean;

const REGRAS = {
  port: inteiroEntre(1, 65535),
  rocketLeagueDir: textoComConteudo,
  // generous cap on purpose: 1000 is already absurd for a packet rate, and what matters
  // here is blocking an object/string/negative, not legislating the value the player chose
  originalPacketSendRate: inteiroEntre(0, 1000),
  updateLatestUrl: urlHttps,
  updateCountUrl: urlHttps,
  updateCountedAt: (v) => typeof v === 'number' && Number.isFinite(v),
  // legacy field, which only exists to be ERASED on update-check's first write. It's still
  // listed here: as long as it's DECLARED, it's validated like any other — the hole this
  // file came to close is exactly "a field we declare and don't check". The rule is the
  // format it actually used to have, not "any string", because a value outside that format
  // was never written by us.
  updateCountedWeek: (v) => typeof v === 'string' && /^\d{4}-W\d{2}$/.test(v),
  // `satisfies` instead of a type annotation, and that's what closes this whole class of
  // problem: a field declared in `StatfeedConfig` with no rule here becomes a COMPILE
  // ERROR, and a rule here with no field there does too. This closes a hole that opened on
  // its own during a merge — `updateCountedWeek` came back into the type from another
  // branch and was left out of this table, with no conflict and no failing test. Costs
  // nothing at runtime and needs no new test: `tsc` is what catches it, the moment someone
  // writes the field.
} satisfies Record<keyof StatfeedConfig, Regra>;

/**
 * Discards the known fields that came in invalid and PRESERVES what we don't know about.
 *
 * Preserving the unknown is deliberate: this file belongs to the user and to whoever comes
 * after; deleting a key just because this version doesn't know it is the same kind of
 * arrogance as touching someone's Startup folder without asking. A field I declare is a
 * field I validate.
 */
function sanitizar(raw: Record<string, unknown>, file: string): StatfeedConfig {
  const limpo: Record<string, unknown> = { ...raw };
  for (const [campo, valido] of Object.entries(REGRAS)) {
    if (campo in limpo && !valido(limpo[campo])) {
      delete limpo[campo];
      if (AVISA_AO_DESCARTAR.has(campo)) avisarDescarte(file, campo);
    }
  }
  return limpo as StatfeedConfig;
}

/**
 * The fields whose discard is said in the log. The update URLs carry a POLICY (https only): someone who writes
 * `http://...` made a choice the product refuses, and without a trace it just disappears — `writeConfig({ port })` at the
 * first boot merges the sanitized config back into the file. The other fields stay silent: their invalid values are junk
 * (a number where a path goes), not a choice.
 */
const AVISA_AO_DESCARTAR: ReadonlySet<string> = new Set(['updateLatestUrl', 'updateCountUrl']);

// `readConfig` runs often (boot, update-check, the port discovery): one line per file and field per process is enough
const jaAvisados = new Set<string>();

/** Says that a field was ignored — the field and the rule, NEVER the value: a URL can carry credentials. */
function avisarDescarte(file: string, campo: string): void {
  const chave = `${file}\u0000${campo}`;
  if (jaAvisados.has(chave)) return;
  jaAvisados.add(chave);
  console.warn(
    `[statfeed] ${file}: "${campo}" was ignored — update URLs must start with https://. ` +
      'It is dropped from the file the next time the config is written.',
  );
}

export function readConfig(file = configPath()): StatfeedConfig {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    // an array is also an `object` in JS, and `{...[]}` would silently give `{}` — better to
    // reject the whole file, the same outcome as a corrupted JSON
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return sanitizar(parsed as Record<string, unknown>, file);
  } catch {
    return {}; // missing, unreadable, or corrupted — life goes on
  }
}

/** Writes by merging with what's already there. Atomic write (tmp + rename) because the
 *  tray reads this file every 5s: without this it could read a half-written JSON.
 *  Owner-only on POSIX (folder 0700, file 0600): the file holds the Rocket League folder and the update-check URLs.
 *
 *  The temporary has a predictable name, so it is CREATED exclusively (`wx`), in the private mode, after whatever sits at
 *  that name is removed: a leftover of a crash with the same pid would otherwise keep its old mode (an existing file is
 *  not re-moded by an open) and the rename would carry it into `config.json`; a link planted there would be written
 *  THROUGH. `rmSync` removes a link itself, never its target, and a directory at that name makes it throw — loud, with
 *  nothing deleted. And because `config.json` is REPLACED (rename), an older looser one comes out 0600 too. */
export function writeConfig(patch: Partial<StatfeedConfig>, file = configPath()): StatfeedConfig {
  const merged = { ...readConfig(file), ...patch };
  mkdirPrivate(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(tmp, `${JSON.stringify(merged, null, 2)}\n`, { flag: 'wx', mode: PRIVATE_FILE_MODE });
  fs.renameSync(tmp, file);
  return merged;
}
