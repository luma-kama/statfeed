// web/src/hud/format.ts
// Shared HUD formatting. Speed: GoalSpeed/Ball.Speed EMPIRICALLY already
// arrive in km/h (a goal in uu/s would be ~2 km/h, impossible) — the "conversion" is just
// rounding. Don't apply the 0.036 factor from the docs.
import { formatRelative } from '../format-relative';
import { t } from '../i18n';
import { ownValue } from './maskNames';
import type { Reencontro, TeamInfo } from './state';

export function kmh(v: number | null | undefined): number | null {
  return v == null ? null : Math.round(v);
}

/** Number with 1 decimal place, correct separator per language (comma pt-BR, dot en). */
export function fmtDecimal(v: number, lang: string): string {
  return v.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Statfeed Score: ALWAYS a dot and 1 decimal place, in every language ("SFS 8.1" is an
 *  abbreviation, not a measurement). "7,0" in the goal-screen
 *  chip was a bug; meters/height still use fmtDecimal. */
export function fmtNota(v: number): string {
  return v.toFixed(1);
}

/**
 * Match-count odometer digits. `significativo` is the index of the 1st real
 * digit — the ones before it are padding zeros and the HUD dims them. It's -1 when
 * everything is zero (the zero in "000502" is NOT padding and needs to light up).
 */
export function odometer(numero: number, casas = 6): { digitos: string[]; significativo: number } {
  const n = Math.max(0, Math.floor(numero));
  const digitos = String(n).padStart(casas, '0').slice(-casas).split('');
  return { digitos, significativo: digitos.findIndex((d) => d !== '0') };
}

/** Session duration in scoreboard language: "12min", "1h05", "3h". */
export function fmtElapsed(sinceIso: string | null, now: number = Date.now(), lang: string = 'pt-BR'): string | null {
  if (!sinceIso) return null;
  const ms = now - Date.parse(sinceIso);
  if (!Number.isFinite(ms) || ms < 0) return null;
  const min = Math.floor(ms / 60000);
  if (min < 1) return t(lang, 'agoraLabel');
  if (min < 60) return `${min}min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest === 0 ? `${h}h` : `${h}h${String(rest).padStart(2, '0')}`;
}

/**
 * Odometer-style session clock (not an h:mm clock):
 * live `mm:ss`, with a FIXED digit
 * count (always `h:mm:ss`) so the pill doesn't change width when crossing 1h; `hourZero`
 * says when the hour is padding (the digit lights up on its own, `odometer()`-style).
 */
export function fmtSessionClock(ms: number): { text: string; hourZero: boolean } {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = total % 60;
  return { text: `${h}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`, hourZero: h === 0 };
}

/**
 * "how long ago" (shared core in ../format-relative, shared with the portal's
 * desde()). Above 1 year it adds the remainder in months ("1 year and 2 months ago"):
 * in the reunion storyline, 1 year and almost-2-years are different news — it's the
 * only policy difference from the portal, and it has a product reason, so it stays local.
 */
export function fmtDesde(iso: string | null | undefined, now: number = Date.now(), lang: string = 'pt-BR'): string | null {
  return formatRelative(iso, now, true, lang);
}

/** The four pieces of a past encounter, split apart. */
export interface EncontroPartes {
  /** absolute, short date ("07/08/26") */
  data: string | null;
  /** score from the user's point of view ("4-2") */
  placar: string | null;
  /** Friend/Opponent — null when `wasAlly` wasn't provided */
  papel: string | null;
  /** "3 days ago" / "today" */
  desde: string | null;
}

/**
 * A past storyline encounter, in pieces. Exists separately from `fmtEncontro`
 * because the intro card needs to STYLE each piece (tabular score, colored
 * role, "when" as the reading anchor) and a single string gives nothing to
 * grab onto — a single string read as "horrible to read". One source,
 * two formats: `fmtEncontro` is the join of these same pieces.
 * Score from the user's point of view (result win → higher first, loss →
 * lower first; with no result, raw team0-team1 order).
 */
export function encontroPartes(
  e: Reencontro['history'][number],
  now: number = Date.now(),
  lang: string = 'pt-BR',
): EncontroPartes {
  const d = e.startedAt ? new Date(e.startedAt) : null;
  const data =
    d && !Number.isNaN(d.getTime())
      ? d.toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: '2-digit' })
      : null;
  let placar: string | null = null;
  if (e.team0 != null && e.team1 != null) {
    const [hi, lo] = e.team0 >= e.team1 ? [e.team0, e.team1] : [e.team1, e.team0];
    placar = e.result === 'win' ? `${hi}-${lo}` : e.result === 'loss' ? `${lo}-${hi}` : `${e.team0}-${e.team1}`;
  }
  const papel = e.wasAlly == null ? null : e.wasAlly ? t(lang, 'reencontroAmigo') : t(lang, 'reencontroAdversario');
  return { data, placar, papel, desde: fmtDesde(e.startedAt, now, lang) };
}

/**
 * The same thing on one line: "07/08/26 4-2 Friend 3 days ago". Without wasAlly
 * (is_me not yet flagged) the role is omitted; missing pieces vanish instead of
 * leaving a hole in the sentence.
 */
export function fmtEncontro(e: Reencontro['history'][number], now: number = Date.now(), lang: string = 'pt-BR'): string {
  const p = encontroPartes(e, now, lang);
  return [p.data, p.placar, p.papel, p.desde].filter(Boolean).join(' ');
}

export function fmtClock(seconds: number | null): string {
  if (seconds === null) return '--:--';
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Statfeed Score color tier in the HUD: ≥7 green (good), 5–6.9 yellow (mid), <5 red (bad). */
export function ratingTier(rating: number | null): 'good' | 'mid' | 'bad' | null {
  if (rating === null) return null;
  if (rating >= 7) return 'good';
  if (rating >= 5) return 'mid';
  return 'bad';
}

/**
 * `?view=score` color tier with HYSTERESIS: ENTERING a tier uses the usual threshold (`ratingTier`); LEAVING it
 * requires crossing 0.2 past the threshold — without this, anyone hovering around 7.0
 * flickers tier on every tick (13.5% of updates changed tier, measured on the corpus).
 * `anterior` is the previous render's tier (per-column useRef, kept by the caller);
 * `null` (1st render, reconnect) falls straight through to `ratingTier`.
 */
export function tierEstavel(anterior: 'good' | 'mid' | 'bad' | null, nota: number): 'good' | 'mid' | 'bad' {
  if (anterior === null) return ratingTier(nota) as 'good' | 'mid' | 'bad'; // nota is a number: never null
  if (anterior === 'good') return nota < 5.0 ? 'bad' : nota <= 6.8 ? 'mid' : 'good';
  if (anterior === 'mid') return nota >= 7.0 ? 'good' : nota < 5.0 ? 'bad' : 'mid';
  return nota >= 7.0 ? 'good' : nota >= 5.2 ? 'mid' : 'bad'; // anterior === 'bad'
}

// Gray the API returns outside a real match (both teams equal) → no value
const GREY = new Set(['959595', 'e5e5e5']);

// Reference surface (card): every HUD skin is dark, so a fixed
// target is enough to measure legibility. Configurable contrast threshold.
const SURFACE_RGB: RGB = hexToRgb('121b2e');
const MIN_CONTRAST = 2.5;

type RGB = [number, number, number];

function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const toHex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
const rgbToHex = ([r, g, b]: RGB) => `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`;

// WCAG relative luminance
function channelLin(c8: number): number {
  const c = c8 / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function luminance([r, g, b]: RGB): number {
  return 0.2126 * channelLin(r) + 0.7152 * channelLin(g) + 0.0722 * channelLin(b);
}
function contrast(a: RGB, b: RGB): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToRgb([h, s, l]: [number, number, number]): RGB {
  if (!s) { const v = l * 255; return [v, v, v]; }
  const hue = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255];
}

// Lightens while preserving hue (raises L in HSL) until hitting the target contrast or saturating.
function lighten(rgb: RGB, target: number): RGB {
  const [h, s] = rgbToHsl(rgb);
  let [, , l] = rgbToHsl(rgb);
  let cur = rgb;
  for (let i = 0; i < 14 && contrast(cur, SURFACE_RGB) < target && l < 0.92; i++) {
    l = Math.min(0.92, l + 0.06);
    cur = hslToRgb([h, s, l]);
  }
  return cur;
}

/**
 * Legible team color: hex from the API corrected for contrast against the surface.
 * Gray/missing → default fallback. Color with enough contrast → untouched. Too
 * dark → lightened (hue preserved) or ColorSecondary, whichever has more contrast.
 */
export function teamColor(teams: TeamInfo[], team: number | undefined, fallback: string): string {
  const info = teams.find((t) => t.num === team);
  const primary = info?.colorPrimary;
  if (!primary || GREY.has(primary.toLowerCase())) return fallback;

  const primaryRgb = hexToRgb(primary);
  if (contrast(primaryRgb, SURFACE_RGB) >= MIN_CONTRAST) return `#${primary}`;

  const lightened = lighten(primaryRgb, MIN_CONTRAST);
  const secondary = info?.colorSecondary;
  if (secondary && !GREY.has(secondary.toLowerCase())) {
    const secRgb = hexToRgb(secondary);
    if (contrast(secRgb, SURFACE_RGB) > contrast(lightened, SURFACE_RGB)) return `#${secondary}`;
  }
  return rgbToHex(lightened);
}

/** Team's display name (uppercased) — the API's own name, or a per-language fallback
 *  ("AZUL"/"LARANJA") when the match doesn't carry one. Moved here (out of Hud.tsx)
 *  so Podium.tsx can reuse it without importing
 *  from Hud.tsx (would create a cycle — same reasoning as vitrine/useVitrine.ts's
 *  own duplicated-contract comment). */
export const teamName = (teams: TeamInfo[], num: number, fallback: string) =>
  teams.find((t) => t.num === num)?.name?.toUpperCase() ?? fallback;

// Platform from the PrimaryId (`Platform|accountId|split`) → icon name.
export function platformOf(primaryId: string | null | undefined): string {
  if (!primaryId) return 'platform';
  const p = primaryId.split('|')[0].toLowerCase();
  if (p === 'steam') return 'steam';
  if (p === 'epic') return 'epic';
  if (p === 'ps4' || p === 'ps5' || p === 'psn' || p === 'playstation') return 'psn';
  if (p === 'xboxone' || p === 'xbox' || p === 'xsx') return 'xbox';
  if (p === 'switch' || p === 'nintendo') return 'switch';
  return 'platform';
}

// Local table of known arenas (lowercase keys: asset casing varies
// between maps — "ff_dusk_p", "Stadium_P"); unknown ones fall back to the cleaned raw name + a log.
const ARENAS: Record<string, string> = {
  stadium: 'DFH Stadium',
  eurostadium: 'Mannfield',
  utopiastadium: 'Utopia Coliseum',
  throwbackstadium: 'Throwback Stadium',
  wasteland: 'Wasteland',
  trainstation: 'Urban Central',
  park: 'Beckwith Park',
  cs: 'Champions Field',
  beach: 'Salty Shores',
  neotokyo: 'Neo Tokyo',
  hoopsstadium: 'Dunk House',
  forbiddentemple: 'Forbidden Temple',
  farm: 'Farmstead',
  ff: 'Estadio Vida',
  street: 'Sovereign Heights',
  // 6 maps found during the design session (17/121 matches fell back to the raw
  // "UF", "mall", "Underwater GRS"). Confirmed against the game's own map-selection
  // weight table (dataminer, decrypted packages) — CHN is the codename for the
  // Chinese-themed Forbidden Temple, the same arena as the legacy codename above.
  paname: 'Parc de Paris',
  uf: 'Futura Garden',
  chn: 'Forbidden Temple',
  outlaw: 'Deadeye Canyon',
  underwater: 'AquaDome',
  mall: 'Boostfield Mall',
};

// Asset environment → i18n KEY (not ready-made text, see ../i18n/{pt-BR,en}/hud.ts).
const ENV: Record<string, string> = {
  Night: 'envNight',
  Rainy: 'envRainy',
  Stormy: 'envStormy',
  Snowy: 'envSnowy',
  Dusk: 'envDusk',
  Dawn: 'envDawn',
  Day: 'envDay',
  Foggy: 'envFoggy',
};

const warnedArenas = new Set<string>();

/** The most a log line quotes of a value that came off the wire. */
const LOG_VALUE_MAX = 120;

/**
 * `text` cut to `max` characters and an ellipsis, for a log line: an arena name is whatever the frame carried, and a megabyte
 * of it must not become a megabyte of log (the frame sweep sends one, and two such lines went to the log of every full run).
 * A cut never leaves the first half of a surrogate pair as the last character.
 */
export function clipForLog(text: string, max: number = LOG_VALUE_MAX): string {
  if (text.length <= max) return text;
  let end = max;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1; // the first half of a pair: its second half is on the other side of the cut
  return `${text.slice(0, end)}…`;
}

/** Arena asset (e.g. "EuroStadium_Night_P", "ff_dusk_p") → friendly name + environment
 *  (an arena's proper name NEVER translates; the weather environment does). */
export function parseArena(asset: string | null, lang: string = 'pt-BR'): { name: string; environment: string | null } {
  if (!asset) return { name: '—', environment: null };
  // asset casing varies between maps — every comparison here is case-insensitive
  const parts = asset.replace(/_P$/i, '').split('_');
  const envOf = (p: string) => ENV[p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()];
  const envKey = parts.slice(1).map(envOf).find((e) => e !== undefined) ?? null;
  const environment = envKey ? t(lang, envKey) : null;
  const base = parts[0];
  const known = ownValue(ARENAS, base.toLowerCase());
  if (!known && !warnedArenas.has(base)) {
    warnedArenas.add(base);
    console.warn(`[HUD] Unknown arena: ${clipForLog(asset)} (add it to ARENAS)`);
  }
  const name = known ?? parts.filter((p) => !envOf(p)).join(' ');
  return { name, environment };
}
