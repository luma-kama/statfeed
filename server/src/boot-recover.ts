// server/src/boot-recover.ts
// State scan at boot — recovers from an ungraceful shutdown.
//
// The problem: a power outage kills the process with the session and the match still
// OPEN. `sessions.disconnected_at` and `matches.ended_at` used to only be written by an
// object that lived in the memory of whatever died (`recorder.ts#sessionEnded`/`#abandonOpenMatch`,
// both tied to `this.sessionId`/`this.matchId`), and `backfill.ts:96-99` skips an open
// match ON PURPOSE ("whoever closes it is the server that's running right now" — a comment
// written for a server that always dies gracefully). Since `ended_at IS NOT NULL` is the
// filter for EVERY piece of statistics in the house (stats/periods/tournament), the match
// from the outage doesn't come out wrong: it **disappears**, with no error, no log, no metric.
//
// Called ONCE in `index.ts`, AFTER the single-instance guard and BEFORE
// `collector.start()`. At that position, by construction, there's no live session of ours —
// everything open in the database belongs to a dead process. Before the guard, a new copy
// would close the session of a LIVE copy.
//
// Kept outside `Recorder` on purpose: that's the live-capture object; this recovery
// belongs to boot, and that way it can be tested with no socket, no timer, and no HTTP.
import fs from 'node:fs';
import type { Db } from './db.js';
import { abandonMatch } from './recorder.js';

/**
 * mtime of the session's raw — the stamp for "last byte it wrote".
 *
 * The `.gz` counts the same way: an orphaned session's raw doesn't compress on its own
 * (`raw:compress` only sees `disconnected_at IS NOT NULL`), but it might have been
 * compressed by hand earlier — and `compressOne` preserves the mtime. A missing file
 * (cleanup, swapped disk) returns null and the caller falls back to the session's start.
 */
function mtimeIso(rawPath: string | null): string | null {
  if (rawPath === null) return null;
  for (const p of [rawPath, `${rawPath}.gz`]) {
    try {
      return fs.statSync(p).mtime.toISOString();
    } catch {
      // move on to the next candidate
    }
  }
  return null;
}

/**
 * Picks the orphaned session's end stamp. **NEVER `now()`** — this is the heart of the
 * fix: `countsAsMatch` classifies by the `endedAt − startedAt` difference, so a
 * three-day-old orphaned match closed with `now()` would give ~4320 minutes, comfortably
 * clear `MIN_MATCH_MINUTES` (=1), and become a **`forfeit`** — i.e. enter the W/L record as
 * a LOSS THAT NEVER HAPPENED. With the mtime, the duration is the real one and the house's
 * rule decides correctly, including when it decides it counts (an outage near the end
 * counts like any other match).
 *
 * The mtime is the best source available, but it isn't trustworthy at EITHER extreme: a
 * power outage messes with the machine's clock, and a future-dated file would turn a 20s
 * fragment into an hours-long "forfeit" — the same invented loss, through another door.
 * Outside the `[session start, now]` window the stamp falls back to the START: zero
 * duration, the rule classifies it as a fragment (`abandoned`), and nothing enters the W/L
 * record from our own invention. `agora` is a sanity CAP, never the value itself.
 */
function maisTarde(a: string, b: string): string {
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

function maisCedo(a: string, b: string): string {
  return Date.parse(a) <= Date.parse(b) ? a : b;
}

function carimboDeFim(mtime: string | null, connectedAt: string, agora: string): string {
  if (mtime === null) return connectedAt;
  const t = Date.parse(mtime);
  if (!Number.isFinite(t) || t < Date.parse(connectedAt) || t > Date.parse(agora)) return connectedAt;
  return mtime;
}

/**
 * Closes whatever the outage left open. Idempotent by construction: after running,
 * `disconnected_at` is no longer NULL, so a second pass finds nothing.
 */
export function recoverOpenState(
  db: Db,
  agora: () => string = () => new Date().toISOString(),
): { sessoes: number; partidas: number } {
  const abertas = db
    .prepare(
      'SELECT id, raw_log_path AS rawPath, connected_at AS connectedAt FROM sessions WHERE disconnected_at IS NULL',
    )
    .all() as { id: number; rawPath: string | null; connectedAt: string }[];
  if (abertas.length === 0) return { sessoes: 0, partidas: 0 };

  const partidasAbertas = db.prepare(
    'SELECT id, started_at AS startedAt FROM matches WHERE session_id = ? AND ended_at IS NULL',
  );
  const fecharSessao = db.prepare('UPDATE sessions SET disconnected_at = ? WHERE id = ?');
  let partidas = 0;

  for (const s of abertas) {
    const fim = carimboDeFim(mtimeIso(s.rawPath), s.connectedAt, agora());
    const dela = partidasAbertas.all(s.id) as { id: number; startedAt: string }[];
    // one transaction PER SESSION: a second outage in the middle of recovery must not
    // leave half a session closed — a match with an end but no session, a state no path
    // in the product knows how to produce or fix.
    db.transaction(() => {
      // the abandonment rule is the SAME as live capture's (recorder.ts#abandonMatch) —
      // only where the stamp comes from changes here. otMaxSeconds = null: the OT peak only
      // existed in the dead process's memory.
      // found in an adversarial review: the validity window's floor is the SESSION's, but a
      // session has multiple matches — the newest one starts AFTER `connected_at`, and with
      // the raw missing (or with an mtime earlier than it) it used to get an `ended_at`
      // EARLIER than its own `started_at` (-600s in one measured case). It doesn't invent a
      // W/L (a negative duration fails `countsAsMatch`), but it writes an invalid stamp.
      // Each match has its own floor: it can't end before it starts.
      // Found afterward in a later review, escalated to high priority: the per-match floor
      // above fixed its own `ended_at` but left the SESSION ending BEFORE the match it
      // contains (session ending at 20:05, match at 20:10). It's not just ugly: `raw-files.ts` uses
      // `disconnected_at` as the end of the capture window, and a capture that started at
      // 20:07 would flip from CONCURRENT to sequential reconnect — the capture guard would
      // let in exactly what it exists to block. The session's end is the later of its own
      // stamp and every one of its matches'.
      let fimDaSessao = fim;
      for (const m of dela) {
        const carimbo = maisTarde(fim, m.startedAt);
        abandonMatch(db, m.id, carimbo, null);
        fimDaSessao = maisTarde(fimDaSessao, carimbo);
      }
      // the per-match floor uses `started_at`, which the stamp's validity
      // window does NOT cover — it only clamps the mtime. A future `started_at` (a fast
      // clock when the row was written, corrected later) would propagate a future date to
      // `disconnected_at`, and THAT'S the field `raw-files.ts` uses as the capture window's
      // end: a window that closes in the future swallows captures that came afterward.
      // The match still ends up with `maisTarde(fim, started_at)` — between writing
      // `ended_at` before `started_at` (what the earlier fix addressed) and writing a
      // future date on a row that's ALREADY corrupted, the second is the lesser evil. But
      // what crosses into the rest of the system, the session's end, never goes past now.
      fecharSessao.run(maisCedo(fimDaSessao, agora()), s.id);
    })();
    partidas += dela.length; // only counts what the transaction actually committed
  }
  return { sessoes: abertas.length, partidas };
}
