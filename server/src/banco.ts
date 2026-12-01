// server/src/banco.ts — the ONE way to open Statfeed's main database.
//
// Why this exists (backlog infra 41C): the database used to be called `rlstats.db` until
// this project's rename. Whoever opened `statfeed.db` in a folder where only the old name
// exists would NOT get an error: SQLite creates an EMPTY database and the process keeps
// going happily. The server would show zeroed-out history, and a backfill would "finish"
// doing nothing — silent data loss, the one kind of loss nobody notices in time. That's why
// the migration doesn't live in `index.ts`: it lives here, and the 12 places that open the
// database go through here. The literal `'rlstats.db'` exists only in this
// file (and in the fences that recognize the live database by name).
//
// The migration is a file `rename`, nothing more: no schema, no row, no content.
// House rule: aborting loudly beats opening the wrong database.
import fs from 'node:fs';
import path from 'node:path';
import { openDb, type Db } from './db.js';
import { copyFilePrivate, makePrivate } from './private-fs.js';

export const NOME_BANCO = 'statfeed.db';
/** The name until this project's rename. Lives here and in the fences — nowhere else. */
export const NOME_BANCO_LEGADO = 'rlstats.db';

// The three files are ONE database: the `-wal` holds transactions that haven't made it to
// the `.db` yet (the normal state for anyone who never closed the server), and the `-shm`
// is the `-wal`'s index. Renaming only the `.db` opens a database missing the latest matches.
//
// The ORDER isn't a style choice: the `.db` goes LAST. A crash between the renames (power
// loss, killed process, antivirus) leaves the `.db` still under the OLD name — and then the
// folder has files from both families, which the inventory below rejects. With `.db` first,
// the same accident would leave `statfeed.db` + `rlstats.db-wal`: no legacy name where
// anyone looks, the next boot opening the database WITHOUT the WAL, and the latest matches
// vanishing without a single log line.
const SUFIXOS = ['-shm', '-wal', ''] as const;

const familia = (base: string): string[] => SUFIXOS.map((s) => `${base}${s}`);

/**
 * The data folder is mandatory and has to be a real path.
 *
 * Without this, `abrirBancoPrincipal(process.env.STATFEED_DATA_DIR!)` with the variable
 * ABSENT passes `undefined`, the default parameter kicks in, and the helper goes to the
 * PRODUCTION folder — where, on an install that hasn't migrated yet, it RENAMES the Owner's
 * database. Before this guard the same line used to throw `ERR_INVALID_ARG_TYPE` before
 * touching disk; the default was a silent loosening of the fence. Whoever wants the default
 * folder calls `env.dataDir()` and passes it explicitly.
 */
function exigirDir(dir: string): string {
  if (typeof dir !== 'string' || dir.trim() === '') {
    throw new Error(
      `[statfeed] ABORTED: invalid data folder (${JSON.stringify(dir)}). ` +
        'Pass the path explicitly — `env.dataDir()` for the default folder, or the value of ' +
        "STATFEED_DATA_DIR. Without this the helper would fall back to the production folder without anyone asking.",
    );
  }
  return dir;
}

/**
 * Path to the main database, with the legacy name already migrated if that's the case.
 * Kept separate from `abrirBancoPrincipal` because of `fixture-clean-cli`, which opens the
 * database by hand (readonly, no SCHEMA/migrate) and still can't fall into the unmigrated folder.
 */
export function caminhoBancoPrincipal(dir: string): string {
  migrarNomeLegado(exigirDir(dir));
  return path.join(dir, NOME_BANCO);
}

/** Opens Statfeed's main database. This is where EVERYONE opens it from. */
export function abrirBancoPrincipal(dir: string): Db {
  return openDb(caminhoBancoPrincipal(dir));
}

/**
 * Renames `rlstats.db*` → `statfeed.db*`, once, on the first boot after the switch.
 *
 * The inventory comes from `readdirSync`, not `existsSync` — this closes a blocker found by
 * adversarial review, this time in the name of a FILE: on Windows the filesystem is
 * case-insensitive, so `existsSync('statfeed.db')` answers `true` for a `STATFEED.DB`
 * on disk — and `renameSync` from `rlstats.db` would target a file that already exists, under
 * a different spelling. Reading the folder and comparing in lowercase, the "exists /
 * doesn't exist" decision uses the same semantics as the OS, and the REAL spelling is still
 * there to rename from.
 */
function migrarNomeLegado(dir: string): void {
  // a nonexistent folder isn't a migration at all — and creating the folder here would mean
  // inventing a `data/` from a mistyped path, which ends up as the same empty database.
  const naPasta = new Map<string, string>(); // lowercase name → real spelling on disk
  if (fs.existsSync(dir)) for (const n of fs.readdirSync(dir)) naPasta.set(n.toLowerCase(), n);

  // Inventory by FAMILY, not by the `.db` alone. An orphaned `rlstats.db-wal` next to a
  // `statfeed.db` is a migration that stopped halfway, and that was the state the previous
  // version read as "already migrated": it would open the new `.db` without the old WAL and
  // silently lose the latest transactions. The names are EXACT (not a prefix) on purpose:
  // `rlstats.db.pre-rename-<date>`, the backup copy, starts with `rlstats.db` and must not be
  // confused with the legacy database — otherwise the second boot would think the folder is
  // half-migrated because of the backup itself.
  const legados = familia(NOME_BANCO_LEGADO).map((n) => naPasta.get(n)).filter((n): n is string => Boolean(n));
  if (legados.length === 0) return; // fresh install, or already migrated: the everyday path
  const novos = familia(NOME_BANCO).map((n) => naPasta.get(n)).filter((n): n is string => Boolean(n));
  if (novos.length > 0) {
    throw new Error(
      `[statfeed] ABORTED: folder ${dir} has BOTH databases at the same time — ` +
        `legacy (${legados.join(', ')}) and new (${novos.join(', ')}). ` +
        'Either the migration stopped halfway (power loss, killed process between the renames), ' +
        'it was undone by hand, or two installs shared the same folder. Merging them is a ' +
        'HUMAN decision, because only whoever knows the machine knows which one has the good ' +
        'matches: keep one of them elsewhere and start up again. Nothing was renamed, copied, or opened.',
    );
  }

  // Without the legacy `.db` there's no possible migration: `-wal`/`-shm` alone aren't a
  // database, they're leftovers. Renaming them would make `openDb` CREATE an empty
  // `statfeed.db`, SQLite would consume the renamed WAL on top of it, and the result would be
  // a half-baked database that looks like a successful migration. Only whoever knows the
  // machine knows whether that leftover matters.
  const realLegado = naPasta.get(NOME_BANCO_LEGADO);
  if (!realLegado) {
    throw new Error(
      `[statfeed] ABORTED: folder ${dir} has leftovers of the old name with no database — ${legados.join(', ')}, ` +
        `but no ${NOME_BANCO_LEGADO}. WAL and SHM alone don't make a database: renaming them would create ` +
        'an empty statfeed.db with the old WAL on top. Either the database was moved/deleted and these ' +
        'remained, or a previous migration was undone halfway. Delete the leftovers (or keep them elsewhere) ' +
        'and start up again. Nothing was renamed, copied, or opened.',
    );
  }

  // A legacy `.db` of 0 bytes: SQLite OPENS an empty file without complaining and returns a
  // database with nothing in it. Migrating is the right call — it's a rename of an empty
  // file, and the schema is born at boot — but silently the user sees "zeroed-out history"
  // right after the migration and concludes IT ate the matches. Warning with the size is
  // what separates "it was already empty before I touched it" from "the migration lost
  // data". Does NOT abort on purpose: killing the boot over a file that was already empty
  // would leave the install unable to start with nothing to fix.
  // The `statSync` is guarded: it's an extra syscall, only for the WARNING, and can't be the
  // point where the migration blows up. In the race between two boots the `.db` can
  // disappear between the `readdirSync` and this line, and a raw ENOENT here would surface
  // WITHOUT the house's prefix — the same flaw fixed two instructions down. The copy, right
  // below, is what aborts with the right message.
  let bytesLegado = -1;
  try {
    bytesLegado = fs.statSync(path.join(dir, realLegado)).size;
  } catch {
    // it vanished out from under us, or the stat wasn't allowed: nothing can be said about
    // the size, and making up a warning would be worse than staying silent.
  }
  if (bytesLegado === 0) {
    console.warn(
      `[statfeed] WARNING: ${realLegado} at ${dir} is 0 bytes. The migration to ${NOME_BANCO} proceeds ` +
        '(renaming an empty file is safe and the schema is born at boot), but the database will open with ' +
        'NO history at all — and that was already true BEFORE this migration, which only renames the ' +
        'file. If you expected matches here, they are not in this file: look for a backup before ' +
        'writing over it.',
    );
  }

  // Backup copy BEFORE any rename: it's the user's database, and disk is cheap next
  // to months of matches. It stays in the folder until someone deletes it — the product doesn't.
  // The THREE files are copied: a backup of just the `.db` would return, on rollback, a
  // database missing the transactions that were in the `-wal` — exactly the loss this file
  // exists to prevent.
  //
  // The loop has ITS OWN `try` (doesn't belong in the renames' one): at this point nothing has
  // been renamed yet, so the right undo is different — delete the copies, not revert names.
  // Without this, an ENOSPC/EACCES in the middle would surface RAW, without the house's
  // prefix and without saying the original database remained intact. `meus` is the list of
  // what THIS attempt created — and only that can be deleted during cleanup. What lands here
  // is a path that didn't exist before this call (the `existsSync` snapshot taken BEFORE +
  // the exclusive creation — `wx` in `copyFilePrivate`, `COPYFILE_EXCL` on the fallback copy — and
  // `linkSync` closing the race, see `copiarSemSobrescrever`); there's no way
  // a backup or temp file from a previous attempt ends up in this list. This was a blocker:
  // the backup name is daily, so a 2nd attempt on the same day collided with the 1st, and the
  // old cleanup used to delete the good backup it hadn't even created.
  const backups: string[] = [];
  const meus: string[] = [];
  try {
    for (const real of legados) {
      backups.push(copiarSemSobrescrever(path.join(dir, real), path.join(dir, `${real}.pre-rename-${hoje()}`), meus));
    }
  } catch (erro) {
    // This attempt's copies are worth NOTHING: no rename happened, so the originals are
    // whole in the folder. And a truncated backup is worse than no backup — it's the safety
    // net that only snaps on the day someone puts weight on it.
    // `force: true` doesn't throw if the file never even existed; whatever doesn't come out is NAMED.
    const sobrou: string[] = [];
    const removidos: string[] = [];
    for (const f of new Set(meus)) {
      try {
        if (!fs.existsSync(f)) continue; // never got born: nothing to clean up or count
        fs.rmSync(f, { force: true });
        removidos.push(f);
      } catch {
        sobrou.push(f);
      }
    }
    throw new Error(
      `[statfeed] ABORTED: the SAFETY COPY of ${NOME_BANCO_LEGADO} in ${dir} failed, before ` +
        `any rename: ${(erro as Error).message}. Nothing was renamed and no database was opened — ` +
        `the original database remains whole under its usual name. ` +
        (sobrou.length
          ? `WARNING: could not delete the partial copy ${sobrou.join(', ')} — delete it by hand ` +
            'before starting up again, or it will sit in the folder looking like a good backup.'
          : removidos.length
            ? `This attempt's partial copies were removed (${removidos.join(', ')}).`
            : // e.g.: the source vanished out from under us because another migration won the
              // race. Saying "I removed the partials" here would be a lie, and a lie that sends
              // the human looking for a file that never existed — or worse, thinking we touched
              // the other one's backup.
              "This attempt didn't get to create any file, so there's nothing to clean up: " +
              'no safety copy in this folder was touched.'),
      { cause: erro },
    );
  }

  const feitos: Array<[string, string]> = [];
  try {
    for (const sufixo of SUFIXOS) {
      const real = naPasta.get(`${NOME_BANCO_LEGADO}${sufixo}`);
      if (!real) continue; // `-wal`/`-shm` only exist if the database was force-closed
      const de = path.join(dir, real);
      const para = path.join(dir, `${NOME_BANCO}${sufixo}`);
      fs.renameSync(de, para);
      feitos.push([de, para]);
    }
  } catch (erro) {
    const sobrou = desfazer(feitos);
    const volta = sobrou.length
      ? `WARNING: the undo could NOT restore ${sobrou.join(', ')} — fix it by hand before starting up again.`
      : 'The files went back to their original names.';
    throw new Error(
      `[statfeed] ABORTED: the ${NOME_BANCO_LEGADO} → ${NOME_BANCO} migration failed in ${dir}: ` +
        `${(erro as Error).message}. No database was opened. ${volta} ` +
        `Safety copy: ${backups.join(', ')}.`,
      { cause: erro },
    );
  }

  // the line names the REAL backups, created in the loop above — never a path built out of
  // thin air: a log that points at a nonexistent file sends the human looking for the safety
  // net in the wrong place, exactly on the day they need it.
  console.log(`[statfeed] database migrated ${NOME_BANCO_LEGADO} → ${NOME_BANCO} (backup: ${backups.join(', ')})`);
}

/** Undoes the renames already done, last to first. Returns what didn't revert. */
function desfazer(feitos: Array<[string, string]>): string[] {
  const sobrou: string[] = [];
  for (const [de, para] of [...feitos].reverse()) {
    // no `throw` here: the undo's exception can't swallow the original one, which is
    // what actually explains what happened. What didn't revert goes in the message.
    try {
      fs.renameSync(para, de);
    } catch {
      sobrou.push(`${para} → ${de}`);
    }
  }
  return sobrou;
}

function hoje(): string {
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

/** HHMMSS in UTC — the tiebreaker name when a backup from the SAME day already exists. */
function relogio(): string {
  return new Date().toISOString().slice(11, 19).replace(/:/g, '');
}

/**
 * Copies `de` to a destination that does NOT yet exist and returns the path actually used.
 * Records in `meus` everything it created, and only that.
 *
 * The EXCLUSIVE creation (`wx` in `copyFilePrivate`; `COPYFILE_EXCL` on the fallback copy) isn't a style detail, it's what
 * holds up both halves of the invariant:
 *
 * 1. The copy REFUSES to overwrite. Without it, a 2nd migration attempt on the same day
 *    would overwrite the 1st's good backup — and if that 2nd copy failed halfway, what was
 *    left in place of the safety net was a truncated file that looked like an intact backup.
 * 2. Ownership is POSITIVE proof, in two parts: the path did not exist in the snapshot taken
 *    BEFORE (`existsSync`) AND the EXCL/`linkSync` did not come back EEXIST (the race between
 *    the snapshot and the write). Only that authorizes cleanup to delete it. "It errored ≠
 *    EEXIST" alone proves NOTHING — that's what the temp file site used to do.
 *
 * On collision the name gets the TIME instead of the boot aborting: a 2nd attempt on the
 * same day is exactly the case of someone who freed up disk space and restarted, and killing
 * the boot there would punish the person for having fixed the problem. Both names in the
 * SAME second, though, is a state nobody should reach on their own — abort and ask for a human.
 */
function copiarSemSobrescrever(de: string, base: string, meus: string[]): string {
  // The actual copy happens into a TEMP file with our pid in the name. The pid separates this
  // attempt from any other LIVE one — it's what stops two concurrent migrations from fighting
  // over the same intermediate file. This was a blocker: recording the FINAL destination based
  // on an error doesn't prove any creation happened; if the source vanished because the other
  // migration already renamed it, the file that exists under the final name is ITS backup.
  //
  // What the pid does NOT prove is that the path is free: pids get reused, even more so after
  // a reboot. And a surviving `.tmp-` can be a HARD LINK to an already-published backup
  // (process killed between `linkSync` and `unlinkSync`) — writing over it would truncate the
  // published backup through the shared inode, which is destroying the very thing we came to
  // protect. That's why EXCL applies here too: found the name occupied, stop and name the orphan for the human.
  const temp = `${base}.tmp-${process.pid}`;
  const tempExistiaAntes = fs.existsSync(temp);
  try {
    // exclusive (EEXIST if the name is taken) and born 0600 BEFORE the first byte — `copyFile` would create it with the mode of the
    // source (a 0644 database, a 0644 copy) and only a later chmod would close it
    copyFilePrivate(de, temp);
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(
        `a temp file from a previous migration with this same pid is left over at ${temp}. Not writing ` +
          'over it: if that file is a hard link to an already-published safety copy, ' +
          'overwriting it would ruin the good copy along with it. Check the file and delete it by hand.',
        { cause: erro },
      );
    }
    // Ownership only with positive proof: it did not exist BEFORE and the error was not
    // EEXIST (a copy that died halfway leaves a truncated file, and that one is ours). An
    // orphan that was already there and came back with a different code isn't from this
    // attempt — cleanup doesn't touch it.
    if (!tempExistiaAntes) meus.push(temp);
    throw erro;
  }
  // The temp is already private (born 0600), and the hard link below publishes this same inode, so the final name is private too.
  meus.push(temp);

  const candidatos = [base, `${base}-${relogio()}`];
  for (const destino of candidatos) {
    try {
      // `linkSync` publishes the temp file under the final name: fails with EEXIST if the
      // name already exists (that's the no-overwrite, now atomic and without a 2nd copy of
      // the whole database) and, when it comes back with no error, proved that IT is what
      // created that name. Only then does the final name go into `meus`. NTFS has hard
      // links; if the volume doesn't (exFAT on a USB drive is a real case for the portable
      // release), it falls back to the EXCL copy, which gives the same guarantee at the cost of I/O.
      try {
        fs.linkSync(temp, destino);
      } catch (erroLink) {
        if ((erroLink as NodeJS.ErrnoException).code === 'EEXIST') throw erroLink;
        // Volume with no hard links: publish by copying. Unlike `linkSync`, which is atomic,
        // a copy can die IN THE MIDDLE and leave a truncated file already under the CANONICAL
        // name — and the next boot would migrate over it, leaving the truncated one under the
        // obvious name and the good one under `-HHMMSS`. That's why the destination is
        // recorded in the `catch`.
        //
        // But "it errored" is NOT proof of creation, and that confusion already cost two
        // rounds. It was claimed that `CopyFileW` returns EPERM (not EEXIST) with a
        // readonly/hidden destination; what was MEASURED on Win11 (`attrib +R`/`+H`) is
        // EEXIST — the premise doesn't reproduce. The BEFORE snapshot stays anyway, because
        // the rule doesn't depend on which code the OS picks: only what wasn't there before
        // this call is ours. EXCL keeps closing the race between the `existsSync` and the
        // copy — if the file is born in the middle, EEXIST comes back and we record nothing.
        const existiaAntes = fs.existsSync(destino);
        try {
          fs.copyFileSync(temp, destino, fs.constants.COPYFILE_EXCL);
        } catch (erroCopia) {
          if (!existiaAntes && (erroCopia as NodeJS.ErrnoException).code !== 'EEXIST') meus.push(destino);
          throw erroCopia;
        }
        makePrivate(destino); // a copy of the private temporary — `copyFile` hands it the temporary's mode — but never rely on what a copy inherits
      }
      meus.push(destino);
      // From this point on the backup is PUBLISHED and complete. A failure deleting the temp
      // file (antivirus holding onto the file is the real-world case) can't bubble up to the
      // copy's `catch`: the cleanup there would delete this backup, calling it "partial". The
      // temp file is a hard link or a copy of the same content — a harmless leftover, named for the human.
      try {
        fs.unlinkSync(temp);
      } catch (erroUnlink) {
        console.warn(
          `[statfeed] WARNING: the safety copy ${destino} is complete, but could not delete the ` +
            `temp file ${temp} (${(erroUnlink as Error).message}). It has the same content as the backup ` +
            'and can be deleted by hand.',
        );
      }
      return destino;
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code === 'EEXIST') continue; // name taken: try the next one
      throw erro;
    }
  }
  throw new Error(`safety copies already exist under both possible names (${candidatos.join(' and ')})`);
}
