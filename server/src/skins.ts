// server/src/skins.ts
// Loader for EXTERNAL skins (community-skins backlog, S4): the folder the user
// drags outside the install directory (the updater never touches it, no admin needed).
// Flat-folder format: skins/<id>/manifest.json + tokens.css (required) +
// skin.css/assets/ (optional) — same contract as web/src/hud/skins/<id>/, just
// read from disk instead of imported into the bundle. The 3-layer token contract
// (core/optional/private, apiVersion with per-token degradation) belongs to S5 — here we
// only stamp the manifest's minimum fields.
//
// Defense in depth (inherited from S1): an extension allowlist on the
// static folder (server.ts registers it with `allowedPath: isAllowedSkinExtension`) +
// refusing remote url() and any @import here when reading the manifest — the app's only egress is
// update-check (per the privacy rule); a skin doesn't get to open a second one.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Servable extensions from the skins folder — NEVER `.html`/`.js` (the settings API is a
 * KV store with no auth; serving JS from a folder that receives files from the internet
 * would reopen the door S1's CSP just closed). SVG is left out on purpose: SVG-with-script
 * is the same attack vector as `.js`, and sanitizing it is expensive to do right now — the
 * public linter (S7) will revisit it with a tag/attribute allowlist. `.woff2` covers fonts
 * (S10 is what actually uses it); common raster formats cover the "20-minute theme" case.
 */
export const ALLOWED_SKIN_EXTENSIONS = ['.css', '.json', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.woff2'];

export function isAllowedSkinExtension(pathName: string): boolean {
  const lower = pathName.toLowerCase();
  return ALLOWED_SKIN_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

// grabs the whole value of url(...) to later check whether the inside is remote — avoids
// a false positive like `curl(...)` or a comment, and keeps the error message readable
const URL_FN_RE = /url\(([^)]*)\)/gi;
const REMOTE_RE = /^\s*['"]?(https?:)?\/\//i; // http://, https://, or //host (protocol-relative)

/** Finds a remote `url(...)` in a CSS string. `url(data:...)`, relative ones (`assets/x.png`),
 * and same-origin absolute ones (`/skins/x/y.png`) pass — only outside network is blocked. */
export function findRemoteUrls(css: string): string[] {
  const hits: string[] = [];
  for (const m of css.matchAll(URL_FN_RE)) {
    if (REMOTE_RE.test(m[1])) hits.push(m[0].trim());
  }
  return hits;
}

// An at-keyword is `@` followed by an identifier, and inside an identifier a backslash starts an ESCAPE: `\69 ` is "i", so
// `@\69mport` is the very same `@import` to a browser. The scan therefore decodes the escapes of every at-keyword before
// comparing it with "import" (ASCII case-insensitive, as the CSS parser compares). Identifier characters: ASCII letters,
// digits, `_`, `-`, anything non-ASCII, and an escape — `\` + 1-6 hex digits (+ ONE optional whitespace, which belongs to
// the escape) or `\` + any other character but a newline.
const AT_KEYWORD_RE = /@((?:[\w-]|[^\x00-\x7f]|\\(?:[0-9a-f]{1,6}(?:\r\n|[ \t\n\r\f])?|[^\n\r\f0-9a-f]))+)/gi;
const CSS_ESCAPE_RE = /\\(?:([0-9a-f]{1,6})(?:\r\n|[ \t\n\r\f])?|([^\n\r\f]))/gi;
const REPLACEMENT_CHAR = String.fromCodePoint(0xfffd);

function cssIdentValue(raw: string): string {
  return raw
    .replace(CSS_ESCAPE_RE, (_m, hex: string | undefined, ch: string | undefined) => {
      if (ch !== undefined) return ch;
      const cp = parseInt(hex as string, 16);
      return cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? REPLACEMENT_CHAR : String.fromCodePoint(cp);
    })
    .replace(/[A-Z]/g, (c) => c.toLowerCase());
}

/**
 * Finds every `@import` in a CSS string — remote or local, `url()` or plain string, any case, any escaping of the keyword
 * — and returns one short line per hit (`@import "https://…"`) for the refusal reason.
 *
 * ALL of them, not only the remote ones: the string form `@import "https://evil.example/x.css"` has no `url(` in it, so
 * the remote-url() filter above never sees it, and whatever an `@import` pulls in is a stylesheet this loader never reads.
 * The scan is text-based, so it fails CLOSED: a comment that spells the keyword is refused too. A difference between this
 * scan and a browser's tokenizer is the one thing a filter like this must not have.
 */
export function findImportRules(css: string): string[] {
  const hits: string[] = [];
  for (const m of css.matchAll(AT_KEYWORD_RE)) {
    if (cssIdentValue(m[1]) !== 'import') continue;
    const statement = css.slice(m.index ?? 0, (m.index ?? 0) + 200).split(/[;{}]/, 1)[0];
    hits.push(statement.replace(/\s+/g, ' ').trim().slice(0, 80));
  }
  return hits;
}

export interface ExternalSkinManifest {
  id: string;
  name: string;
  author?: string;
  apiVersion?: string;
}

export interface ExternalSkinEntry {
  id: string;
  name: string;
  author: string | null;
  apiVersion: string | null;
  /** CSS files to load, in order (tokens.css always first) — the client builds
   * `<link href="/skins/<id>/<file>">` for each one (useSkin.ts). */
  css: string[];
  valid: boolean;
  /** a "clear warning" for why the skin doesn't make the selection —
   * refuse with a reason, never silently. */
  reason?: string;
}

function invalid(folderName: string, reason: string): ExternalSkinEntry {
  return { id: folderName, name: folderName, author: null, apiVersion: null, css: [], valid: false, reason };
}

/** Reads and validates ONE candidate folder (skins/<id>/). Pure enough to test with a
 * temporary directory — no Fastify, no network. */
function readSkinFolder(dir: string, folderName: string): ExternalSkinEntry {
  const manifestPath = join(dir, 'manifest.json');
  if (!existsSync(manifestPath)) return invalid(folderName, 'manifest.json not found');

  let manifest: Partial<ExternalSkinManifest>;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch {
    return invalid(folderName, 'manifest.json is not valid JSON');
  }

  if (typeof manifest.id !== 'string' || !manifest.id) return invalid(folderName, 'manifest.json missing "id"');
  if (manifest.id !== folderName) {
    return invalid(folderName, `manifest id ("${manifest.id}") doesn't match the folder name ("${folderName}")`);
  }
  if (typeof manifest.name !== 'string' || !manifest.name) return invalid(folderName, 'manifest.json missing "name"');

  if (!existsSync(join(dir, 'tokens.css'))) return invalid(folderName, 'tokens.css not found (required)');

  const css = ['tokens.css'];
  if (existsSync(join(dir, 'skin.css'))) css.push('skin.css');

  for (const file of css) {
    const text = readFileSync(join(dir, file), 'utf8');
    const hits = findRemoteUrls(text);
    if (hits.length > 0) return invalid(folderName, `${file} has a remote url(): ${hits.join(', ')}`);
    const imports = findImportRules(text);
    if (imports.length > 0) return invalid(folderName, `${file} has an @import (not allowed in a skin): ${imports.join(', ')}`);
  }

  return {
    id: manifest.id,
    name: manifest.name,
    author: typeof manifest.author === 'string' ? manifest.author : null,
    apiVersion: typeof manifest.apiVersion === 'string' ? manifest.apiVersion : null,
    css,
    valid: true,
  };
}

/**
 * Catalogs the skins installed in the external folder (one subfolder = one candidate
 * skin). Reads the disk on every call, on purpose: this IS the "reload without restarting
 * the server" mechanism (S4) — editing a manifest.json or dropping in a new folder and
 * calling this again (the client does this on skin switch and on the reload shortcut,
 * useSkin.ts) already reflects the change.
 */
export function listInstalledSkins(skinsDir: string): ExternalSkinEntry[] {
  if (!existsSync(skinsDir)) return [];
  return readdirSync(skinsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => readSkinFolder(join(skinsDir, e.name), e.name));
}
