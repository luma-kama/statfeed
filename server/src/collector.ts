import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { JsonStreamFramer } from './framer.js';
import { compressOne } from './raw-compress.js';
import { F } from './fields.js';
import { PRIVATE_FILE_MODE, mkdirPrivate } from './private-fs.js';

export interface CollectorOptions {
  host?: string;
  port?: number;
  retryMs?: number;
  rawDir: string;
  // A guid starting with this prefix QUARANTINES THE WHOLE SESSION — not just the frame
  // carrying the guid. In the real fixture only 6 of 16 frames have a MatchGuid; the others
  // (StatfeedEvent, GoalScored, GoalReplayStart/End, PodiumStart, MatchDestroyed...) carry
  // no guid at all, and a per-frame filter let those leak into the recorder — if a REAL
  // match was open, they turned into ghost stat_events on it and could even close it
  // (MatchDestroyed with no guid). The quarantine lasts until the blocked session's own
  // MatchDestroyed (or disconnect, which resets everything by rebuilding this scope from
  // scratch — see the `let` below). Opt-in (undefined = old behavior, no filter) so it
  // doesn't break whoever BUILDS a Collector on purpose with the fixture
  // (integration.test.ts, browser QA with the simulator): only real production (index.ts,
  // no STATFEED_DATA_DIR override) turns this on.
  blockGuidPrefix?: string;
}

/**
 * Connects to the Stats API's TCP socket in an infinite loop.
 * Emits: 'connected' (rawLogPath), 'message' (framed object), 'disconnected',
 * 'raw-compress-error' (err, rawLogPath) if post-session compression fails,
 * 'raw-write-error' (err, rawLogPath) if WRITING the raw fails (disk full, etc.),
 * 'guid-blocked' (guid) if `blockGuidPrefix` is set and a fixture guid shows
 * up — opens quarantine: that frame AND every following one from the same session
 * disappear (never become a 'message') until the blocked session's MatchDestroyed or a
 * disconnect. Every byte received goes to the raw log BEFORE parsing (and the quarantine above).
 */
export class Collector extends EventEmitter {
  private stopped = false;
  private socket: net.Socket | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(private opts: CollectorOptions) {
    super();
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.socket?.destroy();
  }

  private connect(): void {
    if (this.stopped) return;
    const { host = '127.0.0.1', port = 49123, retryMs = 3000 } = this.opts;
    const framer = new JsonStreamFramer();
    let raw: fs.WriteStream | null = null;
    let rawPath: string | null = null;
    // the whole session is under suspicion once a fixture guid has shown up (see the
    // `blockGuidPrefix` comment). Local scope of connect(): reconnecting = new closure =
    // leaves quarantine on its own, with no explicit reset needed.
    let quarantined = false;

    const sock = net.connect({ host, port });
    this.socket = sock;

    sock.on('connect', () => {
      mkdirPrivate(this.opts.rawDir); // owner-only: the raw carries other players' nicks and ids
      const file = path.join(this.opts.rawDir, `session-${Date.now()}.raw.json`);
      raw = fs.createWriteStream(file, { flags: 'a', mode: PRIVATE_FILE_MODE });
      // pre-existing debt: without this listener a write error on the raw
      // (disk full, permission, folder disappearing out from under the stream) surfaces as
      // an UNCAUGHT exception and crashes the whole process — the opposite of the
      // collector's golden rule. It becomes an event instead, same pattern as
      // 'raw-compress-error': index.ts is what logs it. A stream that errors also never
      // fires the end() callback, so post-session compression doesn't even run — a
      // truncated tail is never read.
      raw.on('error', (err) => this.emit('raw-write-error', err, file));
      rawPath = file;
      this.emit('connected', file);
    });

    sock.on('data', (buf) => {
      raw?.write(buf);
      const prefix = this.opts.blockGuidPrefix;
      for (const msg of framer.push(buf.toString('utf8'))) {
        if (!prefix) {
          this.emit('message', msg);
          continue;
        }
        if (quarantined) {
          // the whole blocked session disappears — including frames with no guid
          // (StatfeedEvent, GoalScored, ...): they belong to the same blocked match, they
          // just don't carry the field. MatchDestroyed is that match's own end of life —
          // it unblocks going forward, but it also doesn't pass through itself (it belongs
          // to the match, not to whoever's listening).
          if (F.eventName(msg) === 'MatchDestroyed') quarantined = false;
          continue;
        }
        const guid = F.matchGuid(F.eventData(msg));
        if (guid !== undefined && guid.startsWith(prefix)) {
          quarantined = true;
          this.emit('guid-blocked', guid);
          continue;
        }
        this.emit('message', msg);
      }
    });

    sock.on('error', () => {
      /* 'close' always follows 'error'; the retry happens there */
    });

    sock.on('close', () => {
      if (raw) {
        const closedPath = rawPath;
        // the end() callback only fires on 'finish' (fully flushed to disk) — and it
        // doesn't fire if the stream errors before that, so in that case compression
        // doesn't even run (the raw stays untouched, safer than risking reading a
        // truncated tail).
        raw.end(() => {
          if (!closedPath) return;
          // fire-and-forget: compressOne is async (gzip + verification don't block the
          // event loop while the collector might be reconnecting in parallel — each
          // reconnect has its own rawPath, captured by value here, no shared state).
          // Golden rule: a compression error never crashes the process — it only logs
          // (via an event, for whoever's listening) and moves on with the uncompressed
          // raw; a manual `raw:compress` picks it up later.
          compressOne(this.opts.rawDir, path.basename(closedPath), true).catch((compressErr) => {
            this.emit('raw-compress-error', compressErr, closedPath);
          });
        });
        raw = null;
        this.emit('disconnected');
      }
      this.socket = null;
      if (!this.stopped) {
        this.timer = setTimeout(() => this.connect(), retryMs);
      }
    });
  }
}
