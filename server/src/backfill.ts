// server/src/backfill.ts
// Reclassifies the `result`/`ended_reason` of already-recorded matches.
//
// Why this exists: until the podium fix (2026-07-18), every match ended up stamped
// 'abandoned' — the game keeps sending UpdateState with the guid of the match that just
// ended, and that resurrected the row, which the next match then abandoned. The score in
// `matches` is correct (it came from the ticks); only the result came out wrong.
//
// Source of truth for "saw MatchEnded": the raw logs in data/raw. Everything else comes
// from the database itself — nothing here invents data.
//
// Usage:  npm run backfill            (dry run, writes nothing)
//         npm run backfill -- --apply (applies, with a .db backup first)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirBancoPrincipal } from './banco.js';
import { type Db } from './db.js';
import { countsAsMatch } from './derived.js';
import * as env from './env.js';
import { F } from './fields.js';
import { OWNER_MATCH_CTE } from './owner.js';
import { backupPrivately } from './private-fs.js';
import { describeDiscards, eachRawFile, type RawDiscard } from './raw-files.js';
import { computePreservedMatches, createOpenMatchTracker, createRawReplayContext } from './raw-replay-context.js';

interface DoRaw {
  encerradas: Set<string>; // guids that did emit MatchEnded
  otSegundos: Map<string, number>; // guid → overtime duration
  descartes: RawDiscard[]; // raws the framer threw an unterminated object out of (per file)
}

/**
 * Scans data/raw once, gathering what only the raw log knows.
 * Overtime: in regulation the clock counts DOWN (300→0), and in OT it counts UP
 * from 0, so the duration is the MAXIMUM TimeSeconds seen with bOvertime on
 * (the last value doesn't work: the podium returns zero).
 */
function lerRaw(db: Db, rawDir: string): DoRaw {
  const encerradas = new Set<string>();
  const otSegundos = new Map<string, number>();
  const descartes: RawDiscard[] = [];
  if (!fs.existsSync(rawDir)) return { encerradas, otSegundos, descartes };
  // items 22/23: the OPEN match instead of the last guid seen. Here the damage from the
  // wrong guid wasn't inventing an event (this file doesn't write stat_event) — it was
  // inflating `overtime_seconds` with the PODIUM's UpdateState messages, which still carry
  // the ended match's guid. MatchEnded without a guid is still resolved: at the time of that
  // message the match is still open, and the tracker only closes it afterwards.
  const partidaDaMensagem = createOpenMatchTracker();

  for (const { file, msgs, discards, discardedChars } of eachRawFile(db, rawDir)) {
    if (discards > 0) descartes.push({ file, count: discards, chars: discardedChars });
    for (const m of msgs) {
      const data = F.eventData(m);
      const nome = F.eventName(m);
      const g = partidaDaMensagem(nome, F.matchGuid(data));
      if (!g) continue;
      if (nome === 'MatchEnded') encerradas.add(g);
      const t = F.gameTime(data);
      if (F.isOvertime(data) && t !== undefined && t > (otSegundos.get(g) ?? 0)) {
        otSegundos.set(g, t);
      }
    }
    console.log(`  ${file}: ${msgs.length} messages${discards > 0 ? ` (${discards} unterminated object(s) discarded, ${discardedChars} characters)` : ''}`);
  }
  return { encerradas, otSegundos, descartes };
}

export interface Linha {
  id: number;
  guid: string | null;
  startedAt: string;
  endedAt: string | null;
  result: string | null;
  reason: string | null;
  otSeg: number | null;
  t0: number;
  t1: number;
  meuTime: number | null;
}

export interface Mudanca {
  id: number;
  result: string | null;
  reason: string | null;
  otSeg: number | null;
  antes: string;
  depois: string;
}

/**
 * Decides the NEW `result`/`reason` for a row whose `reason` is still `null` (bug era, see this
 * file's header). `preserved` (the raw-doesn't-cover-the-start criterion, option D,
 * same `computePreservedMatches` used by events-rebuild.ts/touches.ts/kickoffs.ts): a preserved
 * match isn't reclassified — the row is returned untouched.
 *
 * Found in an adversarial review: the premise "never reduces what's already recorded"
 * (previously used to exclude this file from that guard) was false FOR THE `result` FIELD —
 * `meuTime` null (no `match_players` linking who "I" am in this match — a join failure, not a raw
 * issue) or a tie (`t0 === t1`) would zero out a `result` that was already filled in, even for a
 * match that `viuFim`/`real` confirm was legitimately closed. This happens REGARDLESS of
 * truncation (it's not what the `preserved` guard above solves) — hence the `derivado ?? l.result`
 * below: the same principle already used for `otSeg` further down (the raw wins, but it never
 * erases what's already recorded), extended to `result`. The `abandoned` branch (insufficient
 * evidence to count the match) stays as it was: that's this script's original purpose, not the
 * bug that was found.
 */
export function classificar(l: Linha, viuFim: boolean, real: boolean, preserved: boolean): { result: string | null; reason: string | null } {
  if (preserved) return { result: l.result, reason: l.reason };
  if (viuFim || real) {
    const reason = viuFim ? 'ended' : 'forfeit';
    // same derivation as the recorder: the SCORE decides, not the game's `result` field
    const derivado =
      l.meuTime === null || l.t0 === l.t1 ? null : (l.meuTime === 0 ? l.t0 > l.t1 : l.t1 > l.t0) ? 'win' : 'loss';
    return { result: derivado ?? l.result, reason };
  }
  return { result: 'abandoned', reason: 'abandoned' };
}

export interface ReclassifyPlan {
  mudancas: Mudanca[];
  abertas: number;
  totalLinhas: number;
  encerradasCount: number;
  otCount: number;
  preservedCount: number;
  // the raws the framer had to throw an unterminated object out of while this plan was built (per file; see
  // raw-files.ts#describeDiscards). Omitted when there were none.
  discards?: RawDiscard[];
}

/** Scans data/raw + `matches` and builds the UPDATE plan — writes nothing to the database. */
export function planReclassify(db: Db, rawDir: string): ReclassifyPlan {
  const { encerradas, otSegundos, descartes } = lerRaw(db, rawDir);
  const ctx = createRawReplayContext(db);
  // option D: single PRE-PASS, runs BEFORE any reclassification decision —
  // same function and same result the other three consumers use for the SAME match.
  const preservedMatches = computePreservedMatches(db, rawDir, ctx);

  const linhas = db
    .prepare(
      // `meuTime` = the team of the match's TITULAR (the Owner's profile in it)
      `WITH ${OWNER_MATCH_CTE}
       SELECT m.id, m.match_guid AS guid, m.started_at AS startedAt, m.ended_at AS endedAt,
              m.result, m.ended_reason AS reason, m.overtime_seconds AS otSeg,
              m.team0_score AS t0, m.team1_score AS t1,
              mine.team AS meuTime
       FROM matches m
       LEFT JOIN owner_match om ON om.match_id = m.id
       LEFT JOIN match_players mine ON mine.match_id = m.id AND mine.player_id = om.player_id
       ORDER BY m.id`,
    )
    .all() as Linha[];

  const mudancas: Mudanca[] = [];
  let abertas = 0;
  for (const l of linhas) {
    // a match that's still open belongs to the server that's running right now — it's the one that closes it
    if (l.endedAt === null) {
      abertas++;
      continue;
    }
    let result = l.result;
    let reason = l.reason;
    // ONLY reclassifies a row from the old bug (empty ended_reason). A row the recorder
    // already stamped was a direct observation of the stream; the evidence here is indexed
    // by guid, so for a row without a guid it couldn't even confirm anything — swapping an
    // observed fact for an inference with missing evidence is exactly how you produce wrong
    // data that looks like corrected data.
    if (l.reason === null) {
      const real = countsAsMatch(l);
      const viuFim = l.guid !== null && encerradas.has(l.guid);
      ({ result, reason } = classificar(l, viuFim, real, preservedMatches.has(l.id)));
    }
    // overtime: the raw wins, but it never erases what's already recorded
    const otSeg = l.otSeg ?? (l.guid !== null ? (otSegundos.get(l.guid) ?? null) : null);
    const ot = (v: number | null) => (v === null ? '' : ` ot=${v}s`);
    const antes = `${l.result ?? 'null'}/${l.reason ?? '-'}${ot(l.otSeg)}`;
    const depois = `${result ?? 'null'}/${reason ?? '-'}${ot(otSeg)}`;
    if (antes !== depois) mudancas.push({ id: l.id, result, reason, otSeg, antes, depois });
  }

  return {
    mudancas,
    abertas,
    totalLinhas: linhas.length,
    encerradasCount: encerradas.size,
    otCount: otSegundos.size,
    preservedCount: preservedMatches.size,
    ...(descartes.length > 0 ? { discards: descartes } : {}),
  };
}

async function runCli(): Promise<void> {
  const dataDir = env.dataDir();
  const apply = process.argv.includes('--apply');
  const db = abrirBancoPrincipal(dataDir);
  const rawDir = path.join(dataDir, 'raw');

  console.log('reading raw logs in', rawDir);
  const plan = planReclassify(db, rawDir);
  console.log(
    `guids with MatchEnded: ${plan.encerradasCount} | with overtime: ${plan.otCount}` +
      `${plan.preservedCount ? ` | preserved (partial raw): ${plan.preservedCount}` : ''}\n`,
  );
  const descartes = describeDiscards(plan.discards ?? []);
  if (descartes) console.log(`[raw] ${descartes}\n`);

  for (const c of plan.mudancas) console.log(`  #${String(c.id).padStart(3)}  ${c.antes.padEnd(18)} -> ${c.depois}`);
  console.log(`\n${plan.totalLinhas} matches, ${plan.mudancas.length} change${plan.abertas ? `, ${plan.abertas} open match(es) preserved` : ''}.`);

  const contagem = (chave: (c: Mudanca) => string) =>
    plan.mudancas.reduce<Record<string, number>>((acc, c) => ({ ...acc, [chave(c)]: (acc[chave(c)] ?? 0) + 1 }), {});
  console.log('result after:', JSON.stringify(contagem((c) => c.depois)));

  if (!apply) {
    console.log('\nDRY RUN — nothing was written. Run with --apply to apply.');
    return;
  }

  const backup = path.join(dataDir, `statfeed.backup-${Date.now()}.db`);
  await backupPrivately(db, backup); // the player's whole history: private from the first byte (private-fs.ts)
  console.log('\nbackup at', backup);

  const upd = db.prepare('UPDATE matches SET result = ?, ended_reason = ?, overtime_seconds = ? WHERE id = ?');
  db.transaction(() => {
    for (const c of plan.mudancas) upd.run(c.result, c.reason, c.otSeg, c.id);
  })();
  console.log(`applied: ${plan.mudancas.length} match(es) reclassified.`);
}

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) await runCli();
