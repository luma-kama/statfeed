// site/src/mark.mjs — markup the build adds to a rendered page so the stylesheet can treat, on a phone, ONLY the chips and
// titles that do not fit. Markup only: no word of a page changes. Pure functions, so a test can exercise them.

// Characters in an inline chip from which it no longer fits the narrowest line of a phone: a 320 px page has a 254 px list
// line, and a chip is about 8.5 px a character (monospace at .88em) plus 13 px of padding and border, so 29 characters
// already overflow; 28 is marked too, for the fonts a visitor's system picks.
export const LONG_CHIP = 28;
// Letters in one word of a title from which the word is wider than a phone line at the page's title size.
export const LONG_WORD = 16;

const ENTITY = /&[a-z]+;|&#\d+;/gi;

// Adds `cls` to an attribute string (` dir="ltr"`, ` class="a" style="..."`), joining an existing class attribute.
function withClass(attrs, cls) {
  return /\sclass="/.test(attrs) ? attrs.replace(/(\sclass=")([^"]*)"/, (m, a, c) => `${a}${c} ${cls}"`) : `${attrs} class="${cls}"`;
}

// Visible characters a piece of a chip must keep, on each side of a break opportunity. A piece shorter than this reads as a
// leftover ("C:\", "~/", a lone "a"): with the chip's frame and padding it is barely wider than the punctuation that touches
// it, and a line that ends in it looks broken. Up to four characters is a stray; the shortest real piece on the site is 7 ("TAGame\"), so 5 leaves the real paths alone and refuses "C:\", "~/", "/" and "x\a".
export const MIN_PIECE = 5;

// One visible character: an entity (`&amp;`, `&#92;`) counts as one, so a break never lands inside it.
const VISIBLE = /&[a-z]+;|&#\d+;|[\s\S]/gi;
const isSeparator = (u) => u === '\\' || u === '/';

// Puts a `<wbr>` after each run of path separators (`\` or `/`) that leaves at least MIN_PIECE visible characters on both sides.
// A break goes after a separator, never before one and never between two of them.
function breakAtSeparators(text) {
  const units = text.match(VISIBLE) ?? [];
  return units.map((u, i) => {
    const before = i + 1, after = units.length - before;
    return isSeparator(u) && !isSeparator(units[i + 1] ?? '') && before >= MIN_PIECE && after >= MIN_PIECE ? `${u}<wbr>` : u;
  }).join('');
}

/** Marks `<code>` chips (with or without attributes) whose text is LONG_CHIP characters or longer with class `chip-long`.
 *  Outside a `<pre>` (any letter case) the marked chip also gets a `<wbr>` after each run of path separators, so on a phone it
 *  breaks between the segments of a path ("...\statfeed\" + "config.json") and a segment is cut inside only when it alone is
 *  wider than the line; no `<wbr>` leaves fewer than MIN_PIECE visible characters on either side. `<wbr>` holds no text: what a
 *  visitor selects and copies is the same characters. A `<pre>` is left alone (it already wraps by itself). */
export function markLongChips(html) {
  const mark = (part, inPre) => part.replace(/<code((?:\s[^>]*)?)>([^<]+)<\/code>/g, (m, attrs, text) =>
    text.replace(ENTITY, '_').length >= LONG_CHIP
      ? `<code${withClass(attrs, 'chip-long')}>${inPre ? text : breakAtSeparators(text)}</code>` : m);
  return html.split(/(<pre[\s>][\s\S]*?<\/pre>)/i).map((part, i) => mark(part, i % 2 === 1)).join('');
}

/** Marks an `<h1>` with a word of LONG_WORD or more letters with class `h1-long-word`, and hands the size the page asked for
 *  (its inline `font-size`) to the stylesheet as `--h1-max`, so the phone rule can only make the title smaller, never larger.
 *  A run of ideographs or kana is not a word (Japanese and Chinese have no spaces). */
export function markLongTitles(html) {
  return html.replace(/<h1((?:\s[^>]*)?)>([^<]*)<\/h1>/g, (m, attrs, text) => {
    const long = (text.match(/[\p{L}\p{M}]+/gu) ?? []).some((w) => [...w].length >= LONG_WORD && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(w));
    if (!long) return m;
    let a = withClass(attrs, 'h1-long-word');
    const size = /font-size:\s*([^;"]+)/.exec(a)?.[1];
    if (size) a = a.replace(/style="/, `style="--h1-max:${size.trim()};`);
    return `<h1${a}>${text}</h1>`;
  });
}
