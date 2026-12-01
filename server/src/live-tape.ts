// server/src/live-tape.ts
// The tape (backlog item: live preview): the file the Phase 0 publisher ships alongside
// the site. NDJSON, one line per message, `{"dt":<ms since the previous line>,"msg":<the gate's
// output>}` — the same message shape the HUD's socket delivers, but AFTER the gate: every other
// player is already masked inside the file (`passado.msg`, live-publish.ts), so there is no
// unmasked copy of the session next to it. Contract fixed by the live-preview dispatch; the
// replay player folds this over the SAME `reduce()` as the HUD, never a second renderer.
//
// **One file per session** (privacy rule: `rm`-ing one file deletes one whole session,
// no surgery needed). WHERE to cut is the publisher's call — this is just the disk pipe.
//
// **Retention: 90-day rolling window.** Declared, NOT automatic: deleting a player's data
// on its own is a retention decision, level 2, same as the raws'. When the Owner approves
// it, the cleanup goes here and nowhere else.
//
// Writing is fire-and-forget: an `'error'` on the stream becomes an event/log, never an
// exception that bubbles up to the local HUD — same pattern as the collector's `raw-write-error`.
import fs from 'node:fs';
import path from 'node:path';
import type { Fita } from './live-publish.js';
import { PRIVATE_FILE_MODE, mkdirPrivate } from './private-fs.js';

/** Declared retention window. Nothing here deletes anything — see the header. */
export const RETENCAO_DIAS = 90;

export function nomeDaFita(epoch: number): string {
  return `session-${epoch}.ndjson`;
}

/**
 * Opens the session's tape in `<dataDir>/live/`. `aoErro` receives write failures: the
 * caller logs and keeps going — the tape is a convenience, the local HUD is the product.
 */
export function abrirFita(
  liveDir: string,
  opts: { now?: () => number; aoErro?: (err: Error, arquivo: string) => void } = {},
): Fita & { arquivo: string } {
  const agora = opts.now ?? Date.now;
  // The tape holds the gate's output (every other player already masked in the file itself), and on disk it is the
  // Owner's alone — publishing it is their act — so the folder and the file are owner-only.
  mkdirPrivate(liveDir);
  const arquivo = path.join(liveDir, nomeDaFita(agora()));
  const stream = fs.createWriteStream(arquivo, { flags: 'a', mode: PRIVATE_FILE_MODE });
  stream.on('error', (err: Error) => opts.aoErro?.(err, arquivo));

  return {
    arquivo, // whoever opened it needs to know the path (boot log, reporting)
    linha(texto: string): void {
      stream.write(`${texto}\n`);
    },
    fechar(): void {
      stream.end();
    },
  };
}
