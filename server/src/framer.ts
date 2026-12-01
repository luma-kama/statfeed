/**
 * Ceiling on what the framer keeps for an object that has not closed yet, in characters (UTF-16 code units; for
 * the Stats API's JSON that is the byte count). A real frame is a few KB — this is hundreds of times that. Without
 * a ceiling, a peer that opens an object and never closes it grows the buffer without bound.
 */
export const DEFAULT_MAX_PENDING = 1024 * 1024;

export interface FramerOptions {
  /** Ceiling on the unclosed tail (default `DEFAULT_MAX_PENDING`). */
  maxPending?: number;
  /** Called with how many characters were thrown away when the tail outgrew the ceiling. Default: one `console.warn`. */
  onOverflow?: (discarded: number) => void;
}

export class JsonStreamFramer {
  private buf = '';
  private readonly maxPending: number;
  private readonly onOverflow: (discarded: number) => void;

  constructor(opts: FramerOptions = {}) {
    this.maxPending = opts.maxPending ?? DEFAULT_MAX_PENDING;
    this.onOverflow =
      opts.onOverflow ??
      ((discarded) =>
        // never the content: it is a game frame, with nicks in it
        console.warn(
          `[statfeed] framer: discarded ${discarded} characters of a JSON object that never closed (ceiling ${this.maxPending}); resyncing at the next object`,
        ));
  }

  /** Characters held for an object that has not closed yet — never above the ceiling once `push` returns. */
  get pending(): number {
    return this.buf.length;
  }

  /**
   * Accumulates a chunk and returns every complete JSON object available so far.
   *
   * The ceiling applies to what is LEFT once every complete object has been taken out, never to the size of the
   * chunk (a replay feeds 64 MB at a time). An unclosed tail that outgrows it is thrown away whole: the objects
   * that follow it were swallowed into its depth and cannot be told apart, so it resynchronises on the next
   * `{` that arrives. The collector writes the raw BEFORE framing, so what is dropped here was already on disk.
   */
  push(chunk: string): unknown[] {
    this.buf += chunk;
    const out: unknown[] = [];
    for (;;) {
      const start = this.buf.indexOf('{');
      if (start === -1) {
        this.buf = '';
        break;
      }
      const end = this.scanObjectEnd(start);
      if (end === -1) {
        this.buf = this.buf.slice(start);
        if (this.buf.length > this.maxPending) {
          const discarded = this.buf.length;
          this.buf = '';
          this.onOverflow(discarded);
        }
        break;
      }
      const raw = this.buf.slice(start, end + 1);
      this.buf = this.buf.slice(end + 1);
      try {
        out.push(JSON.parse(raw));
      } catch {
        // invalid segment: discard and resync at the next '{'
        this.buf = raw.slice(1) + this.buf;
      }
    }
    return out;
  }

  /** Index of the '}' that closes the object started at start, or -1 if incomplete. */
  private scanObjectEnd(start: number): number {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < this.buf.length; i++) {
      const c = this.buf[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (inStr) {
        if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) return i;
    }
    return -1;
  }
}
