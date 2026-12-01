// server/src/slice-raw.ts
// ponytail: the slicing logic of the disposable media-recapture tool (slice-raw-cli.ts), pulled out so it can be tested — the
// CLI itself reads argv and exits at import.
//
// Cuts the slice of ONE session raw (concatenated, no newlines — collector.ts writes byte by byte, framer.ts reassembles)
// that belongs to ONE match_guid. Reuses the real framer (the same class the collector uses in production) instead of
// reinventing the brace scanner. Doesn't need to be exact at the edges: the framer resyncs on its own if the slice cuts an
// object in half.
//
// The framer has a ceiling on an object that never closes (framer.ts): what follows such an object inside the slice is
// swallowed into it and thrown away. The count comes back in `discards` so the tool can say it, instead of writing a slice
// with a hole in it and nothing but a warning in the middle of the output.
import { DEFAULT_MAX_PENDING, JsonStreamFramer } from './framer.js';

export interface Slice {
  /** the framed messages of the slice, in order */
  messages: unknown[];
  /** how many characters of the raw the slice covered */
  sliceChars: number;
  /** unterminated objects the framer threw away inside the slice */
  discards: number;
  /** the characters those discards threw away: from each unterminated object to the end of the slice (it is ONE block) */
  discardedChars: number;
}

// generous margin to catch MatchCreated/MatchInitialized/CountdownBegin before
// (intro) and PodiumStart/MatchDestroyed after (end) — the framer discards
// any object cut in half at the edge, so going overboard on the margin is free.
const MARGIN_BEFORE = 20_000;
const MARGIN_AFTER = 200_000;

/** The slice of `raw` that belongs to `guid`, or `null` when the guid does not appear in it at all. */
export function sliceRaw(raw: string, guid: string): Slice | null {
  // `Data` is a STRING with double-encoded JSON (calibrated in the handoff doc) — in the raw
  // bytes the MatchGuid quotes come ESCAPED (\"MatchGuid\":\"<guid>\"), not bare.
  const needle = `\\"MatchGuid\\":\\"${guid}\\"`;
  const firstIdx = raw.indexOf(needle);
  if (firstIdx === -1) return null;
  const lastIdx = raw.lastIndexOf(needle);

  const startIdx = Math.max(0, raw.lastIndexOf('{"Event":"MatchCreated"', firstIdx) - 200, firstIdx - MARGIN_BEFORE);
  const endIdx = Math.min(raw.length, lastIdx + MARGIN_AFTER);
  const text = raw.slice(startIdx, endIdx);

  let discards = 0;
  let discardedChars = 0;
  const framer = new JsonStreamFramer({
    onOverflow: (discarded) => {
      discards += 1;
      discardedChars += discarded;
      // never the content: it is a game frame, with nicks in it
      console.warn(
        `[slice] discarded ${discarded} characters, from a JSON object that never closed (ceiling ${DEFAULT_MAX_PENDING}) to the end of the slice`,
      );
    },
  });
  const messages = framer.push(text);
  return { messages, sliceChars: text.length, discards, discardedChars };
}
