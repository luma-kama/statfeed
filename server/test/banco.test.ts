// server/test/banco.test.ts — the `rlstats.db` → `statfeed.db` migration (41C).
//
// Focus on the ZERO STATE: empty folder, folder with only the old name, a rename breaking
// halfway, both names together, a second boot. Case 2 is what earns the ticket its keep:
// the seed leaves the rows INSIDE the `-wal` (autocheckpoint off), so forgetting to
// rename the `-wal` along with it gives no error at all — it gives a database that opens with less history.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { abrirBancoPrincipal, caminhoBancoPrincipal, NOME_BANCO, NOME_BANCO_LEGADO } from '../src/banco.js';
import { openDb, setSetting } from '../src/db.js';
import * as privateFs from '../src/private-fs.js';

const SUFIXOS = ['', '-wal', '-shm'] as const;

/** Same date logic as the helper — the backup name stamps the day. */
function hoje(): string {
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-banco-'));
}

/**
 * Seeds `<dir>/rlstats.db` + `-wal` + `-shm` with N rows that live ONLY in the WAL.
 * The copy is made with the database OPEN on purpose: it's the snapshot of a power
 * outage, which is the real state of a machine for someone who never closed the server via the menu.
 */
function semearLegado(dir: string, linhas = 7): void {
  const fonte = tmpDir();
  const db = openDb(path.join(fonte, 'orig.db'));
  db.pragma('wal_autocheckpoint = 0'); // no checkpoint: the INSERTs stay in the -wal
  for (let i = 0; i < linhas; i++) setSetting(db, `overlay.k${i}`, `v${i}`);
  for (const sufixo of SUFIXOS) {
    const de = path.join(fonte, `orig.db${sufixo}`);
    if (fs.existsSync(de)) fs.copyFileSync(de, path.join(dir, `${NOME_BANCO_LEGADO}${sufixo}`));
  }
  db.close();
  fs.rmSync(fonte, { recursive: true, force: true });
}

function contarSettings(arquivo: string): number {
  const db = openDb(arquivo);
  try {
    return (db.prepare('SELECT count(*) AS n FROM settings').get() as { n: number }).n;
  } finally {
    db.close();
  }
}

function backups(dir: string): string[] {
  return fs.readdirSync(dir).filter((f) => f.includes('.pre-rename-'));
}

function linhasDeMigracao(spy: { mock: { calls: unknown[][] } }): string[] {
  return spy.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('database migrated'));
}

function linhasDe(spy: { mock: { calls: unknown[][] } }, trecho: string): string[] {
  return spy.mock.calls.map((c) => String(c[0])).filter((l) => l.includes(trecho));
}

describe('abrirBancoPrincipal — legacy name migration', () => {
  let log: ReturnType<typeof vi.spyOn>;
  let warn: ReturnType<typeof vi.spyOn>;
  const lixo: string[] = [];

  beforeEach(() => {
    log = vi.spyOn(console, 'log').mockImplementation(() => {});
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const d of lixo.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });

  function dirDeTeste(): string {
    const d = tmpDir();
    lixo.push(d);
    return d;
  }

  // acceptance 1
  it('empty folder (fresh install): creates statfeed.db, no legacy and no backup', () => {
    const dir = dirDeTeste();
    const db = abrirBancoPrincipal(dir);
    db.close();

    expect(fs.existsSync(path.join(dir, NOME_BANCO))).toBe(true);
    expect(fs.readdirSync(dir).filter((f) => f.toLowerCase().startsWith(NOME_BANCO_LEGADO))).toEqual([]);
    expect(backups(dir)).toEqual([]);
    expect(linhasDeMigracao(log)).toEqual([]);
  });

  // acceptance 2
  it('only the legacy (+ -wal + -shm with content): migrates all three, preserves the content, and leaves a backup', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const walAntes = fs.statSync(path.join(dir, `${NOME_BANCO_LEGADO}-wal`)).size;
    expect(walAntes).toBeGreaterThan(0); // without this the test would prove nothing about the -wal
    const bytesAntes = fs.readFileSync(path.join(dir, NOME_BANCO_LEGADO));

    const db = abrirBancoPrincipal(dir);
    expect((db.pragma('integrity_check') as { integrity_check: string }[])[0].integrity_check).toBe('ok');
    expect((db.prepare('SELECT count(*) AS n FROM settings').get() as { n: number }).n).toBe(7);
    db.close();

    // no file with the old name is left over — except the safety copy, which is the point
    for (const sufixo of SUFIXOS) {
      expect(fs.existsSync(path.join(dir, `${NOME_BANCO_LEGADO}${sufixo}`))).toBe(false);
    }
    // the safety copy covers all THREE files: the `-wal` holds the latest transactions, and
    // a backup of just the `.db` would return, on rollback, a database without them.
    const copias = backups(dir).sort();
    expect(copias).toEqual([
      `${NOME_BANCO_LEGADO}-shm.pre-rename-${hoje()}`,
      `${NOME_BANCO_LEGADO}-wal.pre-rename-${hoje()}`,
      `${NOME_BANCO_LEGADO}.pre-rename-${hoje()}`,
    ].sort());
    expect(fs.readFileSync(path.join(dir, `${NOME_BANCO_LEGADO}.pre-rename-${hoje()}`))).toEqual(bytesAntes);
    expect(fs.statSync(path.join(dir, `${NOME_BANCO_LEGADO}-wal.pre-rename-${hoje()}`)).size).toBe(walAntes);

    const linhas = linhasDeMigracao(log);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toContain(`${NOME_BANCO_LEGADO} → ${NOME_BANCO}`);
    expect(linhas[0]).toContain(`${NOME_BANCO_LEGADO}.pre-rename-${hoje()}`);
    // Every backup the line NAMES has to exist on disk: a log pointing at a file that
    // wasn't created is worse than no log — it sends the human looking for the safety net in
    // the wrong place, exactly on the day they need it.
    //
    // "a file with that name exists" alone proves nothing — a FABRICATED path that happens to
    // coincide with another test's file would pass unnoticed. What's proven here is IDENTITY: the
    // named paths are IN THIS folder (an mkdtemp freshly created by this test), are the EXACT
    // set this readdir found (no leftover, no gap), and the `.db` backup matches the pre-migration
    // database byte for byte.
    const nomeados = linhas[0].match(/[^\s(),]+\.pre-rename-\d{8}/g) ?? [];
    expect(nomeados.length).toBeGreaterThan(0);
    for (const n of nomeados) expect(fs.existsSync(n)).toBe(true);
    expect(nomeados.map((n) => path.dirname(n))).toEqual(nomeados.map(() => dir));
    expect(nomeados.map((n) => path.basename(n)).sort()).toEqual(copias);
    const backupDoDb = nomeados.find((n) => path.basename(n) === `${NOME_BANCO_LEGADO}.pre-rename-${hoje()}`);
    expect(backupDoDb).toBeDefined();
    expect(fs.readFileSync(backupDoDb!)).toEqual(bytesAntes);
  });

  // The backup-copy loop used to live OUTSIDE the renames' `try`, so an
  // ENOSPC/EACCES in the middle of it surfaced RAW — without the `[statfeed] ABORTED`
  // prefix, without saying nothing was renamed — and left behind a HALF-DONE copy that
  // looked like a backup. A truncated safety net is worse than none: it only snaps on the day someone puts weight on it.
  it('backup copy failing halfway: aborts with the house prefix, does not rename, and leaves no orphaned .pre-rename-', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const antes = fs.readdirSync(dir).sort();

    const real = privateFs.copyFilePrivate;
    let n = 0;
    vi.spyOn(privateFs, 'copyFilePrivate').mockImplementation((de, para) => {
      if (++n === 2) throw new Error('ENOSPC: no space left on device');
      return real(de, para);
    });

    let erro: Error | undefined;
    try {
      abrirBancoPrincipal(dir);
    } catch (e) {
      erro = e as Error;
    }
    vi.restoreAllMocks();

    expect(erro).toBeDefined();
    expect(erro!.message).toMatch(/^\[statfeed\] ABORTED/); // house prefix, not a raw fs error
    expect(erro!.message).toMatch(/ENOSPC/); // and the REAL cause stays legible
    expect((erro!.cause as Error).message).toMatch(/ENOSPC/);
    expect(n).toBe(2); // stopped at the 2nd copy: didn't try the 3rd or move on to the renames
    // the folder returns to exactly what it was: nothing renamed, no backup (neither the 1st
    // copy's, which succeeded, nor the 2nd's truncated one), no database opened, no migration line in the log
    expect(fs.readdirSync(dir).sort()).toEqual(antes);
    expect(backups(dir)).toEqual([]);
    expect(fs.existsSync(path.join(dir, NOME_BANCO))).toBe(false);
    expect(linhasDeMigracao(log)).toEqual([]);
  });

  // Blocking finding from a fix round (adversarial review). The backup name is DAILY, so a
  // 2nd migration attempt on the same day — the normal case of someone who freed up disk
  // space and restarted — collides with the 1st's good backup. Two ways to lose the safety
  // net in that collision: cleanup deleting a file this attempt did NOT create, and the new
  // copy overwriting an intact backup with a truncated copy. The three tests below pin down both.
  //
  // The proof is of an INVARIANT, not of a path: what comes out during cleanup is only what
  // THIS attempt provably created. On the normal path, `linkSync` is what gives the proof —
  // publishing under the final name only returns with no error when it's what created that
  // name; `COPYFILE_EXCL` shows up on the temp file and on the no-hard-link volume fallback.
  //
  // Known environment fragility, left in on purpose: five tests below count the calls of `copyFilePrivate`
  // (the function that writes the TEMPORARY, `++n === 2`) to pick which one fails. On a volume WITHOUT hard
  // links each publish becomes one more copy, made by `copyFileSync`, which these mocks do not count — and
  // the temporaries are the same. We run on NTFS; the no-hard-link branch has its own tests, with `linkSync`
  // mocked, right below.
  //
  // The copy order is SUFIXOS's: -shm, -wal, .db. The 2nd copy is the `-wal`'s, so that's
  // where the collision has to land to exercise the bug: the destination the attempt
  // couldn't create is exactly what the old cleanup used to delete.
  it("today's backup ALREADY exists + copying THAT file fails without creating anything: the OLD backup stays put", () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    // a good backup from a previous attempt, TODAY — the same name this migration will want to use
    const antigo = path.join(dir, `${NOME_BANCO_LEGADO}-wal.pre-rename-${hoje()}`);
    const conteudoAntigo = Buffer.from('backup BOM da tentativa anterior — nao pode sumir nem ser sobrescrito');
    fs.writeFileSync(antigo, conteudoAntigo);
    const antes = fs.readdirSync(dir).sort();

    const real = privateFs.copyFilePrivate;
    let n = 0;
    vi.spyOn(privateFs, 'copyFilePrivate').mockImplementation((de, para) => {
      // EACCES on the 2nd: fails WITHOUT creating the destination, the case where the
      // destination that was already there is definitely not ours
      if (++n === 2) throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
      return real(de, para);
    });

    expect(() => abrirBancoPrincipal(dir)).toThrow(/^\[statfeed\] ABORTED/);
    vi.restoreAllMocks();

    expect(fs.existsSync(antigo)).toBe(true);
    expect(fs.readFileSync(antigo)).toEqual(conteudoAntigo); // neither deleted nor overwritten
    expect(fs.readdirSync(dir).sort()).toEqual(antes); // and no copy from this attempt remained
    expect(fs.existsSync(path.join(dir, NOME_BANCO))).toBe(false);
  });

  // Blocking finding from a fix round (adversarial review). `index.ts` opens the database
  // BEFORE the single-instance guard, so TWO boots can enter the migration together. Cleanup
  // used to record the destination for any error ≠ EEXIST — but an error doesn't prove
  // creation: if the source vanished because the OTHER migration already renamed it, the
  // destination that exists there is ITS backup, and cleanup would delete it. Ownership has
  // to be proven, and the proof can't depend on an operation that failed.
  it("two concurrent migrations: whoever loses the race does NOT delete the winner's backup", () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const real = privateFs.copyFilePrivate;
    const backupDeA = path.join(dir, `${NOME_BANCO_LEGADO}-wal.pre-rename-${hoje()}`);
    let n = 0;
    vi.spyOn(privateFs, 'copyFilePrivate').mockImplementation((de, para) => {
      // between B's 1st and 2nd copy, migration "A" does its part with the `-wal`: creates
      // the backup and renames the source. B's 2nd copy will then find the source MISSING.
      if (++n === 2) {
        real(path.join(dir, `${NOME_BANCO_LEGADO}-wal`), backupDeA);
        fs.renameSync(path.join(dir, `${NOME_BANCO_LEGADO}-wal`), path.join(dir, `${NOME_BANCO}-wal`));
      }
      return real(de, para); // B: a real ENOENT, coming from the fs
    });

    let erro: Error | undefined;
    try {
      abrirBancoPrincipal(dir);
    } catch (e) {
      erro = e as Error;
    }
    vi.restoreAllMocks();

    expect(erro).toBeDefined();
    expect(erro!.message).toMatch(/^\[statfeed\] ABORTED/);
    // what matters: A's backup stays put, with A's content
    expect(fs.existsSync(backupDeA)).toBe(true);
    expect(fs.statSync(backupDeA).size).toBeGreaterThan(0);
    // and B left no temp file behind
    expect(fs.readdirSync(dir).filter((f) => f.includes('.tmp-'))).toEqual([]);
  });

  // the other end of the same blocker: if the source disappears BEFORE the first copy, this
  // attempt created nothing — and the message has to say that, not talk about a "removed partial copy".
  it('source disappears before the 1st copy: the message says nothing was created, and nothing is deleted', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const backupDeA = path.join(dir, `${NOME_BANCO_LEGADO}-shm.pre-rename-${hoje()}`);
    const real = privateFs.copyFilePrivate;
    let n = 0;
    vi.spyOn(privateFs, 'copyFilePrivate').mockImplementation((de, para) => {
      if (++n === 1) {
        real(path.join(dir, `${NOME_BANCO_LEGADO}-shm`), backupDeA);
        fs.renameSync(path.join(dir, `${NOME_BANCO_LEGADO}-shm`), path.join(dir, `${NOME_BANCO}-shm`));
      }
      return real(de, para);
    });

    let erro: Error | undefined;
    try {
      abrirBancoPrincipal(dir);
    } catch (e) {
      erro = e as Error;
    }
    vi.restoreAllMocks();

    expect(erro!.message).toMatch(/didn't get to create any file/);
    expect(erro!.message).not.toMatch(/partial copies were removed/);
    expect(fs.existsSync(backupDeA)).toBe(true);
  });

  // found during adversarial review: the mock above throws BEFORE creating the destination.
  // This one creates the file HALFWAY and only then fails — it's the snapshot of a real
  // ENOSPC, and it's the ONLY case where cleanup has work to do. Pins down the other end of
  // the invariant: what this attempt created COMES OUT.
  it('TRUNCATED copy (partial file created, then error): the partial one disappears and the old backup stays', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    // the collision is on the `.db` (3rd copy, which doesn't even happen) and the truncation
    // on the `-wal` (2nd): one file that's ours and one that isn't, in the same abort
    const antigo = path.join(dir, `${NOME_BANCO_LEGADO}.pre-rename-${hoje()}`);
    const conteudoAntigo = Buffer.from('backup BOM da tentativa anterior');
    fs.writeFileSync(antigo, conteudoAntigo);
    const antes = fs.readdirSync(dir).sort();

    const real = privateFs.copyFilePrivate;
    let n = 0;
    vi.spyOn(privateFs, 'copyFilePrivate').mockImplementation((de, para) => {
      if (++n === 2) {
        fs.writeFileSync(para as string, 'metade de um banco'); // the disk filled up mid-copy
        throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
      }
      return real(de, para);
    });

    expect(() => abrirBancoPrincipal(dir)).toThrow(/ENOSPC/);
    vi.restoreAllMocks();

    expect(fs.readFileSync(antigo)).toEqual(conteudoAntigo);
    expect(fs.readdirSync(dir).sort()).toEqual(antes); // the truncated one is gone, the old one stayed
  });

  it("today's backup ALREADY exists and the migration succeeds: the old one stays intact and the new one gets the TIME", () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const antigo = path.join(dir, `${NOME_BANCO_LEGADO}.pre-rename-${hoje()}`);
    const conteudoAntigo = Buffer.from('backup BOM da tentativa anterior');
    fs.writeFileSync(antigo, conteudoAntigo);
    const bytesDoBanco = fs.readFileSync(path.join(dir, NOME_BANCO_LEGADO));

    abrirBancoPrincipal(dir).close();

    expect(fs.readFileSync(antigo)).toEqual(conteudoAntigo); // untouched
    // this migration's `.db` went to a name with the time; the `-wal`/`-shm` didn't collide
    const novos = backups(dir).filter((f) => new RegExp(`^${NOME_BANCO_LEGADO}\\.pre-rename-\\d{8}-\\d{6}$`).test(f));
    expect(novos).toHaveLength(1);
    expect(fs.readFileSync(path.join(dir, novos[0]))).toEqual(bytesDoBanco);
    // and the log NAMES the name that was actually used, not the one that collided
    expect(linhasDeMigracao(log)[0]).toContain(novos[0]);
  });

  // Blocking finding from a fix round. The new mechanism (temp + linkSync) only had a test
  // for NTFS's happy path. On a volume WITHOUT hard links (exFAT, a USB drive for the
  // portable release) `linkSync` raises EPERM and publishing falls back to the EXCL copy; if
  // THAT copy dies halfway, the CANONICAL name ends up with a truncated file, the message
  // lies ("the partial copies were removed", naming only the temp file), and the next boot
  // migrates over it, leaving the truncated one under the obvious name and the good one under `-HHMMSS`.
  it('volume with no hard links + fallback copy failing halfway: no truncated destination left under the canonical name', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const antes = fs.readdirSync(dir).sort();

    const realCopy = fs.copyFileSync;
    vi.spyOn(fs, 'linkSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' });
    });
    let n = 0;
    vi.spyOn(fs, 'copyFileSync').mockImplementation((de, para, modo) => {
      // the temporaries are written by `copyFilePrivate`, not by this function, so the 1st call is publishing the `-shm` via
      // the fallback — the disk fills up AFTER the EXCL has already created the file under the canonical name.
      if (++n === 1) {
        fs.writeFileSync(para as string, 'metade');
        throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
      }
      return realCopy(de, para, modo);
    });

    let erro: Error | undefined;
    try {
      abrirBancoPrincipal(dir);
    } catch (e) {
      erro = e as Error;
    }
    vi.restoreAllMocks();

    expect(erro).toBeDefined();
    expect(erro!.message).toMatch(/^\[statfeed\] ABORTED/);
    // the point: no truncated `.pre-rename-` under the canonical name, and no forgotten temp file
    expect(fs.readdirSync(dir).sort()).toEqual(antes);
    expect(backups(dir)).toEqual([]);
    expect(fs.readdirSync(dir).filter((f) => f.includes('.tmp-'))).toEqual([]);
    // and the message can't say it removed only the temp file when it also created the destination
    if (/partial copies were removed/.test(erro!.message)) {
      expect(erro!.message).toMatch(/\.pre-rename-\d{8}(?!\.tmp)/);
    }
  });

  // Blocking finding from a fix round (adversarial review). In the fallback I was still
  // treating a "copy error" as proof of creation: recording the destination for any error !=
  // EEXIST. It was claimed that `CopyFileW` returns EPERM (not EEXIST) with a readonly/hidden
  // destination; what was MEASURED on Win11 (`attrib +R`/`+H`) is EEXIST — the premise
  // doesn't reproduce, and the EPERM here is INJECTED. The test stays because the rule can't
  // depend on the code the OS picks: with an error ≠ EEXIST, another attempt's intact backup
  // would fall into cleanup. Ownership needs POSITIVE proof: if the file was already there
  // before us, it isn't ours, whatever error comes back.
  it('fallback: a protected pre-existing destination (EPERM, not EEXIST) is NOT deleted by cleanup', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    // an intact backup from another attempt, under the name this migration will want to use for the -shm
    const antigo = path.join(dir, `${NOME_BANCO_LEGADO}-shm.pre-rename-${hoje()}`);
    const conteudoAntigo = Buffer.from('backup BOM e PROTEGIDO de outra tentativa');
    fs.writeFileSync(antigo, conteudoAntigo);
    const antes = fs.readdirSync(dir).sort();

    vi.spyOn(fs, 'linkSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' });
    });
    const realCopy = fs.copyFileSync;
    vi.spyOn(fs, 'copyFileSync').mockImplementation((de, para, modo) => {
      // INJECTED EPERM: the hypothesis for a readonly destination (what's measured on Win11 is EEXIST)
      if (String(para) === antigo) {
        throw Object.assign(new Error('EPERM: operation not permitted, copyfile'), { code: 'EPERM' });
      }
      return realCopy(de, para, modo);
    });

    let erro: Error | undefined;
    try {
      abrirBancoPrincipal(dir);
    } catch (e) {
      erro = e as Error;
    }
    vi.restoreAllMocks();

    expect(erro).toBeDefined();
    expect(erro!.message).toMatch(/^\[statfeed\] ABORTED/);
    expect(erro!.message).toMatch(/EPERM/); // the message names the real conflict
    // THE POINT: the backup that was already there stays there, byte for byte, and the folder returns to what it was.
    expect(fs.existsSync(antigo)).toBe(true);
    expect(fs.readFileSync(antigo)).toEqual(conteudoAntigo);
    expect(fs.readdirSync(dir).sort()).toEqual(antes);
  });

  // the happy path of the SAME branch: with no hard links, the migration still has to work
  // fully. Without this the fallback would only exist on paper.
  it('volume with no hard links: the migration still completes, via the EXCL copy', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    vi.spyOn(fs, 'linkSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' });
    });

    const db = abrirBancoPrincipal(dir);
    expect((db.prepare('SELECT count(*) AS n FROM settings').get() as { n: number }).n).toBe(7);
    db.close();
    vi.restoreAllMocks();

    expect(backups(dir).sort()).toEqual([
      `${NOME_BANCO_LEGADO}-shm.pre-rename-${hoje()}`,
      `${NOME_BANCO_LEGADO}-wal.pre-rename-${hoje()}`,
      `${NOME_BANCO_LEGADO}.pre-rename-${hoje()}`,
    ].sort());
    expect(fs.readdirSync(dir).filter((f) => f.includes('.tmp-'))).toEqual([]);
  });

  // `.tmp-<pid>` with no EXCL used to trust "pid is mine". Pids DO get reused, even more so
  // after a reboot — and a surviving temp file can be a HARD LINK to an already-published
  // backup (process killed between linkSync and unlinkSync). Writing over it truncates the
  // published backup through the shared inode: the safety net destroyed by whoever came to protect it.
  it('orphaned temp file with the same pid: aborts naming the orphan, without writing over it', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    // the orphan is a hard link to the published backup, which is the dangerous case
    const publicado = path.join(dir, `${NOME_BANCO_LEGADO}-shm.pre-rename-${hoje()}`);
    fs.copyFileSync(path.join(dir, `${NOME_BANCO_LEGADO}-shm`), publicado);
    const bytesPublicado = fs.readFileSync(publicado);
    const orfao = `${publicado}.tmp-${process.pid}`;
    fs.linkSync(publicado, orfao);

    let erro: Error | undefined;
    let db: ReturnType<typeof abrirBancoPrincipal> | undefined;
    try {
      db = abrirBancoPrincipal(dir);
    } catch (e) {
      erro = e as Error;
    }
    db?.close(); // if it did NOT abort, the open handle locks the folder and afterEach won't clean up

    expect(erro).toBeDefined();
    expect(erro!.message).toMatch(/^\[statfeed\] ABORTED/);
    expect(erro!.message).toContain(orfao); // names the orphan for the human to resolve
    expect(fs.readFileSync(publicado)).toEqual(bytesPublicado); // the published backup intact
  });

  // backlog infra 49(a): the TEMP FILE site used to record ownership by "error ≠ EEXIST",
  // without the BEFORE snapshot the fallback site already had. What's measured on Win11 is
  // EEXIST (so it doesn't reproduce today), but "it errored" is not proof of creation: if the
  // `.tmp-` was already there and the error came back with a different code, the orphan —
  // which might be the only remnant of a copy — would fall into cleanup. Same positive proof
  // as the other site: only what didn't exist before is ours.
  it('pre-existing temp file + copy with error ≠ EEXIST: the orphan is NOT deleted by cleanup', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const orfao = path.join(dir, `${NOME_BANCO_LEGADO}-shm.pre-rename-${hoje()}.tmp-${process.pid}`);
    const conteudoOrfao = Buffer.from('temporário de outra tentativa — não é desta');
    fs.writeFileSync(orfao, conteudoOrfao);
    const antes = fs.readdirSync(dir).sort();

    const realCopy = privateFs.copyFilePrivate;
    vi.spyOn(privateFs, 'copyFilePrivate').mockImplementation((de, para) => {
      if (String(para) === orfao) {
        throw Object.assign(new Error('EPERM: operation not permitted, copyfile'), { code: 'EPERM' });
      }
      return realCopy(de, para);
    });

    let erro: Error | undefined;
    try {
      abrirBancoPrincipal(dir);
    } catch (e) {
      erro = e as Error;
    }
    vi.restoreAllMocks();

    expect(erro).toBeDefined();
    expect(erro!.message).toMatch(/^\[statfeed\] ABORTED/);
    expect(erro!.message).toMatch(/EPERM/);
    // THE POINT: the orphan stays put, byte for byte, and the folder returns to what it was
    expect(fs.readFileSync(orfao)).toEqual(conteudoOrfao);
    expect(fs.readdirSync(dir).sort()).toEqual(antes);
    // and the message doesn't say it "removed" something this attempt didn't create
    expect(erro!.message).not.toMatch(/partial copies were removed/);
  });

  // backlog infra 49(g): `unlinkSync(temp)` failing AFTER the destination was published
  // (antivirus holding onto the file is the real-world case) used to fall into the copy's
  // `catch` — and cleanup would delete a COMPLETE backup, calling it a "partial copy".
  // Published is published: a leftover temp file is trash to WARN about, never a reason to delete the safety net.
  it('unlinking the temp file throws AFTER publishing: the published backup survives, complete', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const originais = new Map(
      SUFIXOS.map((s) => [`${NOME_BANCO_LEGADO}${s}`, fs.readFileSync(path.join(dir, `${NOME_BANCO_LEGADO}${s}`))]),
    );

    vi.spyOn(fs, 'unlinkSync').mockImplementation((alvo) => {
      throw Object.assign(new Error(`EBUSY: resource busy or locked, unlink '${String(alvo)}'`), { code: 'EBUSY' });
    });

    let erro: Error | undefined;
    let db: ReturnType<typeof abrirBancoPrincipal> | undefined;
    try {
      db = abrirBancoPrincipal(dir);
    } catch (e) {
      erro = e as Error;
    }
    const avisos = linhasDe(warn, '.tmp-');
    vi.restoreAllMocks();

    // the boot proceeds: the backup is published, the leftover temp file is just trash
    expect(erro).toBeUndefined();
    expect((db!.prepare('SELECT count(*) AS n FROM settings').get() as { n: number }).n).toBe(7);
    db!.close();
    // THE POINT: all three backups exist and are a faithful copy of the original — nothing was deleted
    for (const [nome, bytes] of originais) {
      expect(fs.readFileSync(path.join(dir, `${nome}.pre-rename-${hoje()}`))).toEqual(bytes);
    }
    // and the temp file that didn't go away is NAMED for the human (one warning per file)
    expect(avisos).toHaveLength(3);
  });

  // the `statSync` here is a new syscall and was unguarded — in the race between two boots
  // the `.db` disappears between the `readdirSync` and the `stat`, and a raw ENOENT used to
  // surface, without the house prefix. It's the same flaw fixed elsewhere, reintroduced two instructions earlier.
  it('the .db disappears between the inventory and the stat: aborts with the house prefix, not a raw ENOENT', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const realStat = fs.statSync;
    vi.spyOn(fs, 'statSync').mockImplementation((alvo, opcoes) => {
      if (String(alvo).endsWith(NOME_BANCO_LEGADO)) {
        throw Object.assign(new Error('ENOENT: no such file or directory, stat'), { code: 'ENOENT' });
      }
      return realStat(alvo as string, opcoes as undefined);
    });

    let erro: Error | undefined;
    let db: ReturnType<typeof abrirBancoPrincipal> | undefined;
    try {
      db = abrirBancoPrincipal(dir);
    } catch (e) {
      erro = e as Error;
    }
    db?.close(); // a migration that PROCEEDS returns an open handle, and an open handle locks the folder
    vi.restoreAllMocks();

    // either the migration proceeds (the stat was only for the warning), or it aborts WITH
    // the prefix — what it can't do is surface a bare ENOENT, which is what the human sees in server.log at 3am.
    if (erro) expect(erro.message).toMatch(/^\[statfeed\] ABORTED/);
    expect(erro?.message ?? '').not.toMatch(/^ENOENT/);
  });

  // a legacy `.db` of 0 bytes: SQLite opens it without complaining and returns EMPTY.
  // Migrating is the right call (master does this today, and it's just a rename of an empty
  // file), but SILENTLY the user sees "zeroed-out history" right after the migration and
  // concludes it ate the matches. Does NOT abort — on purpose: aborting would leave the
  // install unable to start over a file that was already empty before we touched it.
  it('legacy .db of 0 bytes: migrates and opens, but WARNS with the size (does not abort)', () => {
    const dir = dirDeTeste();
    fs.writeFileSync(path.join(dir, NOME_BANCO_LEGADO), '');
    expect(fs.statSync(path.join(dir, NOME_BANCO_LEGADO)).size).toBe(0);

    const db = abrirBancoPrincipal(dir);
    expect((db.prepare('SELECT count(*) AS n FROM settings').get() as { n: number }).n).toBe(0);
    db.close();

    expect(fs.existsSync(path.join(dir, NOME_BANCO))).toBe(true);
    expect(linhasDeMigracao(log)).toHaveLength(1); // it really did migrate
    const avisos = linhasDe(warn, '0 bytes');
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain(NOME_BANCO_LEGADO); // names THE file, not "a database"
    expect(avisos[0]).toContain(dir); // and the folder, otherwise the human doesn't know where to look
  });

  // control for the above: a legacy database WITH content must not trigger the empty warning
  // (otherwise the warning becomes noise on every migrated boot and nobody reads it the day it matters).
  it('legacy .db with content: migrates WITHOUT the 0-byte warning', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    abrirBancoPrincipal(dir).close();
    expect(linhasDe(warn, '0 bytes')).toEqual([]);
  });

  // Blocking finding from a fix round (adversarial review): legacy `-wal`/`-shm` WITHOUT the
  // `.db` used to pass the `legados.length === 0` check, enter the migration, and `openDb`
  // would create an EMPTY `statfeed.db` that SQLite then filled in with the renamed `-wal` —
  // and the log announced a `.db` backup that never existed. WAL leftovers with no database
  // isn't a migration: it's a remnant for a human to look at.
  it.each([
    ['-wal e -shm, sem o .db', ['-wal', '-shm']],
    ['só o -wal', ['-wal']],
    ['só o -shm', ['-shm']],
  ])('legacy family with no .db (%s): throws, does not rename, does not copy, and does not open', (_nome, sufixos) => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    // leave only what the case asks for, with the REAL content the seed produced
    for (const s of SUFIXOS) {
      if (!sufixos.includes(s as never)) fs.rmSync(path.join(dir, `${NOME_BANCO_LEGADO}${s}`), { force: true });
    }
    const antes = fs.readdirSync(dir).sort();
    expect(antes.length).toBe(sufixos.length);

    expect(() => abrirBancoPrincipal(dir)).toThrow(/with no database/);
    expect(fs.readdirSync(dir).sort()).toEqual(antes);
    expect(backups(dir)).toEqual([]);
    expect(fs.existsSync(path.join(dir, NOME_BANCO))).toBe(false);
    expect(linhasDeMigracao(log)).toEqual([]);
  });

  // Blocking finding from a fix round (adversarial review). The rename order is what decides
  // whether a crash halfway is recoverable: with the `.db` FIRST, what's left is
  // `statfeed.db` + `rlstats.db-wal`, and the next boot sees no legacy name at all, opens the
  // `.db` without the WAL, and SILENTLY loses the latest transactions. With the `.db` LAST,
  // what's left always has `rlstats.db`, and the mixed family makes the next boot abort.
  it('renames the .db LAST (-shm, -wal, .db): a crash halfway never leaves a database orphaned from its WAL', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const alvos: string[] = [];
    const real = fs.renameSync;
    vi.spyOn(fs, 'renameSync').mockImplementation((de, para) => {
      alvos.push(path.basename(String(para)));
      return real(de, para);
    });
    abrirBancoPrincipal(dir).close();
    expect(alvos).toEqual([`${NOME_BANCO}-shm`, `${NOME_BANCO}-wal`, NOME_BANCO]);
  });

  // A REAL database in every case, not just text: with a fake file SQLite would complain
  // ("file is not a database") and the test would pass for the wrong reason. With a real
  // database, the behavior WITHOUT the fix is to open and silently return 0 rows — which is the bug.
  it.each([
    ['só o .db renomeado', ['']],
    ['só o -wal renomeado', ['-wal']],
    ['-shm e -wal renomeados, .db não', ['-wal', '-shm']],
    ['só o -shm renomeado', ['-shm']],
  ])('partially migrated folder (%s): throws, does not rename, and does not open', (_nome, jaMigrados) => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    for (const s of jaMigrados) {
      fs.renameSync(path.join(dir, `${NOME_BANCO_LEGADO}${s}`), path.join(dir, `${NOME_BANCO}${s}`));
    }
    const antes = fs.readdirSync(dir).sort();

    expect(() => abrirBancoPrincipal(dir)).toThrow(/BOTH databases/);
    expect(fs.readdirSync(dir).sort()).toEqual(antes); // nothing renamed, nothing copied
    expect(backups(dir)).toEqual([]);
    expect(linhasDeMigracao(log)).toEqual([]);
  });

  it('the safety copy is NOT confused with the legacy database on the second boot', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    abrirBancoPrincipal(dir).close();
    expect(backups(dir)).toHaveLength(3); // `rlstats.db.pre-rename-*` stays in the folder
    // and the next boot has to open normally, not think the folder is half-migrated
    const db = abrirBancoPrincipal(dir);
    expect((db.prepare('SELECT count(*) AS n FROM settings').get() as { n: number }).n).toBe(7);
    db.close();
  });

  // branch with no coverage, flagged by the data review
  it('undo that ALSO fails: the message names what did not revert and preserves the original error', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const real = fs.renameSync;
    let n = 0;
    vi.spyOn(fs, 'renameSync').mockImplementation((de, para) => {
      n++;
      if (n === 2) throw new Error('EBUSY: o -wal está aberto em exclusivo');
      if (n === 3) throw new Error('EPERM: o desfazer também falhou');
      return real(de, para);
    });

    let erro: Error | undefined;
    try {
      abrirBancoPrincipal(dir);
    } catch (e) {
      erro = e as Error;
    }
    vi.restoreAllMocks();

    expect(erro).toBeDefined();
    expect(erro!.message).toMatch(/could NOT restore/);
    expect(erro!.message).toContain(`${NOME_BANCO}-shm`); // the one that stayed under the new name
    expect(erro!.message).toMatch(/EBUSY/); // the REAL cause, not the undo's
    expect((erro!.cause as Error).message).toMatch(/EBUSY/);
    expect(fs.existsSync(path.join(dir, NOME_BANCO))).toBe(false); // nothing was opened
  });

  // Blocking finding from a fix round: `process.env.STATFEED_DATA_DIR!` with the env ABSENT
  // delivers `undefined`; with a default parameter that used to become `env.dataDir()` — the
  // PRODUCTION folder — and in an unmigrated folder the helper would rename the Owner's
  // database. With no default, it throws before any I/O.
  for (const ruim of [undefined, null, '', '   ', 42]) {
    it(`invalid dir (${JSON.stringify(ruim)}) throws BEFORE touching disk`, () => {
      expect(() => abrirBancoPrincipal(ruim as unknown as string)).toThrow(/invalid data folder/);
      expect(() => caminhoBancoPrincipal(ruim as unknown as string)).toThrow(/invalid data folder/);
    });
  }

  // acceptance 3
  it('rename failing halfway: undoes what was already done, throws, and does NOT open any database', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    const antes = fs.readdirSync(dir).sort();

    const real = fs.renameSync;
    let n = 0;
    vi.spyOn(fs, 'renameSync').mockImplementation((de, para) => {
      if (++n === 2) throw new Error('EBUSY: arquivo aberto em exclusivo');
      return real(de, para);
    });

    expect(() => abrirBancoPrincipal(dir)).toThrow(/EBUSY/);

    vi.restoreAllMocks();
    // the originals came back, the new database doesn't exist, and the backup stayed (user data doesn't get deleted)
    for (const sufixo of SUFIXOS) {
      expect(fs.existsSync(path.join(dir, `${NOME_BANCO_LEGADO}${sufixo}`))).toBe(true);
      expect(fs.existsSync(path.join(dir, `${NOME_BANCO}${sufixo}`))).toBe(false);
    }
    expect(fs.readdirSync(dir).sort()).toEqual([...antes, ...backups(dir)].sort());
    expect(n).toBe(3); // 2 renames + 1 undo: the revert happened through the expected path
  });

  // acceptance 4
  it('BOTH names in the folder: throws, renames nothing, and opens nothing', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    fs.writeFileSync(path.join(dir, NOME_BANCO), 'banco novo de outra vida');
    const antes = fs.readdirSync(dir).sort();

    expect(() => abrirBancoPrincipal(dir)).toThrow(/BOTH databases/);
    expect(fs.readdirSync(dir).sort()).toEqual(antes);
    expect(backups(dir)).toEqual([]);
    expect(fs.readFileSync(path.join(dir, NOME_BANCO), 'utf8')).toBe('banco novo de outra vida');
  });

  // acceptance 5
  it('second boot (only statfeed.db): opens directly, no migration log, and no new backup', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 7);
    abrirBancoPrincipal(dir).close();
    const depoisDaPrimeira = fs.readdirSync(dir).sort();
    log.mockClear();

    const db = abrirBancoPrincipal(dir);
    expect((db.prepare('SELECT count(*) AS n FROM settings').get() as { n: number }).n).toBe(7);
    db.close();

    expect(linhasDeMigracao(log)).toEqual([]);
    // "no NEW backup" means the folder does NOT GROW — the number of copies itself is acceptance 2's job
    expect(fs.readdirSync(dir).sort()).toEqual(depoisDaPrimeira);
  });

  // the 41B blocker, now in the name of a FILE: on Windows `existsSync('statfeed.db')`
  // finds `STATFEED.DB`. Whoever detects "both exist" with existsSync misses this.
  it('a different spelling on disk is the SAME file to Windows: RLSTATS.DB also migrates', () => {
    const dir = dirDeTeste();
    semearLegado(dir, 3);
    for (const sufixo of SUFIXOS) {
      fs.renameSync(path.join(dir, `${NOME_BANCO_LEGADO}${sufixo}`), path.join(dir, `RLSTATS.DB${sufixo.toUpperCase()}`));
    }
    const db = abrirBancoPrincipal(dir);
    expect((db.prepare('SELECT count(*) AS n FROM settings').get() as { n: number }).n).toBe(3);
    db.close();
    expect(fs.existsSync(path.join(dir, NOME_BANCO))).toBe(true);
  });
});

// The safety copies of the legacy database are the player's whole match history — nicks of other players included — and
// `copyFile` copies the MODE of the source: a database created 0644 produced three 0644 backups. They are owner-only now
// (POSIX; on Windows access is ACLs and nothing changes). The source files are made 0644 on purpose and the test runs under
// umask 0, so what is measured is the explicit restriction, never a lucky umask.
describe.skipIf(process.platform === 'win32')('abrirBancoPrincipal — the safety copies are owner-only (POSIX)', () => {
  const mode = (p: string): string => (fs.statSync(p).mode & 0o777).toString(8);
  const lixo: string[] = [];
  let umaskAntes: number | undefined;

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      umaskAntes = process.umask(0);
    } catch {
      umaskAntes = undefined; // a worker thread cannot change it
    }
  });
  afterEach(() => {
    if (umaskAntes !== undefined) process.umask(umaskAntes);
    vi.restoreAllMocks();
    for (const d of lixo.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });

  function legadoAberto(): string {
    const dir = tmpDir();
    lixo.push(dir);
    semearLegado(dir, 5);
    for (const sufixo of SUFIXOS) fs.chmodSync(path.join(dir, `${NOME_BANCO_LEGADO}${sufixo}`), 0o644);
    return dir;
  }

  it('the three backups (db, -wal, -shm) come out 0600 although the databases they copy were 0644', () => {
    const dir = legadoAberto();
    for (const sufixo of SUFIXOS) expect(mode(path.join(dir, `${NOME_BANCO_LEGADO}${sufixo}`))).toBe('644');

    abrirBancoPrincipal(dir).close();

    const copias = backups(dir);
    expect(copias).toHaveLength(3);
    for (const c of copias) expect(mode(path.join(dir, c)), c).toBe('600');
    expect(fs.readdirSync(dir).filter((f) => f.includes('.tmp-'))).toEqual([]);
  });

  // The restriction is for the COPIES. The live database is the player's own file and the migration is a rename of it: it has to
  // come out exactly as it went in — the same inode (a rename moves the name, not the file) and the same mode (644 stays 644; not
  // this migration's job to re-mode it, and it could lock out a backup tool the player set up) — and no safety copy may BE the live
  // file (a copy that were a hard link to it would carry the restriction onto the live database, and every later write onto the
  // backup). `caminhoBancoPrincipal` is the migration with nothing opened: the three files are exactly what the rename left.
  it('the migration does NOT re-mode the live database (same inode, same mode) and every safety copy is another inode', () => {
    const dir = legadoAberto();
    const antes = new Map(
      SUFIXOS.map((s) => {
        const st = fs.statSync(path.join(dir, `${NOME_BANCO_LEGADO}${s}`));
        return [s, { ino: st.ino, mode: (st.mode & 0o777).toString(8) }] as const;
      }),
    );

    caminhoBancoPrincipal(dir);

    const vivos = new Set<number>();
    for (const s of SUFIXOS) {
      const st = fs.statSync(path.join(dir, `${NOME_BANCO}${s}`));
      vivos.add(st.ino);
      expect({ ino: st.ino, mode: (st.mode & 0o777).toString(8) }, `statfeed.db${s}`).toEqual(antes.get(s));
      expect(antes.get(s)!.mode).toBe('644');
    }
    const copias = backups(dir);
    expect(copias).toHaveLength(3);
    for (const c of copias) {
      const st = fs.statSync(path.join(dir, c));
      expect(vivos.has(st.ino), `${c} must not be the live file`).toBe(false);
      expect(st.nlink, `${c} is a file of its own (a hard link to the live file would show 2)`).toBe(1);
      expect((st.mode & 0o777).toString(8), c).toBe('600');
    }
  });

  it('...and the same on a volume with no hard links, where the copies are published by a second copy', () => {
    const dir = legadoAberto();
    vi.spyOn(fs, 'linkSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' });
    });
    const antes = new Map(SUFIXOS.map((s) => [s, fs.statSync(path.join(dir, `${NOME_BANCO_LEGADO}${s}`)).ino] as const));

    caminhoBancoPrincipal(dir);

    for (const s of SUFIXOS) {
      const st = fs.statSync(path.join(dir, `${NOME_BANCO}${s}`));
      expect(st.ino, `statfeed.db${s}`).toBe(antes.get(s));
      expect((st.mode & 0o777).toString(8), `statfeed.db${s}`).toBe('644');
    }
    const vivos = new Set(SUFIXOS.map((s) => fs.statSync(path.join(dir, `${NOME_BANCO}${s}`)).ino));
    for (const c of backups(dir)) {
      const st = fs.statSync(path.join(dir, c));
      expect(vivos.has(st.ino), `${c} must not be the live file`).toBe(false);
      expect((st.mode & 0o777).toString(8), c).toBe('600');
    }
  });

  it('on a volume with no hard links (the fallback publishes by copying) the backups are 0600 too', () => {
    const dir = legadoAberto();
    vi.spyOn(fs, 'linkSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' });
    });

    abrirBancoPrincipal(dir).close();

    const copias = backups(dir);
    expect(copias).toHaveLength(3);
    for (const c of copias) expect(mode(path.join(dir, c)), c).toBe('600');
    expect(fs.readdirSync(dir).filter((f) => f.includes('.tmp-'))).toEqual([]);
  });

  // The temporary is BORN 0600 (`copyFilePrivate`): there is no moment at which a safety copy with content is wider than the owner,
  // so nothing has to be restricted after the fact. Proof by what `chmod` finds: any chmod the migration makes lands on a file that
  // is empty or already owner-only — never on a 0644 file with a database in it, which is what `copyFile` + `chmod` looked like.
  it('no safety copy is ever wider than the owner once it has content: it is born private, not restricted afterwards', () => {
    const dir = legadoAberto();
    const real = fs.chmodSync;
    const found: { file: string; mode: number; size: number }[] = [];
    vi.spyOn(fs, 'chmodSync').mockImplementation((file, m) => {
      const st = fs.statSync(file);
      found.push({ file: String(file), mode: st.mode & 0o777, size: st.size });
      return real(file, m);
    });
    abrirBancoPrincipal(dir).close();
    for (const f of found) {
      expect(f.size === 0 || (f.mode & 0o077) === 0, `${f.file} was ${f.mode.toString(8)} with ${f.size} bytes when chmod got to it`).toBe(true);
    }
    const copias = backups(dir);
    expect(copias).toHaveLength(3);
    for (const c of copias) expect(mode(path.join(dir, c)), c).toBe('600');
  });

  // On a volume with no hard links the backups are published by a second `copyFile`, whose mode is whatever the platform makes it:
  // `makePrivate` after that copy is what makes the result independent of it.
  it('...and on a volume with no hard links, where the backups are published by a second copy that comes out 0644', () => {
    const dir = legadoAberto();
    const real = fs.copyFileSync;
    vi.spyOn(fs, 'linkSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' });
    });
    vi.spyOn(fs, 'copyFileSync').mockImplementation((de, para, flags) => {
      real(de, para, flags);
      fs.chmodSync(para, 0o644);
    });
    abrirBancoPrincipal(dir).close();
    const copias = backups(dir);
    expect(copias).toHaveLength(3);
    for (const c of copias) expect(mode(path.join(dir, c)), c).toBe('600');
  });

  it('a filesystem that refuses to chmod (EPERM: no modes there) needs no chmod on the usual path: the migration completes and says nothing', () => {
    const dir = legadoAberto();
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const chmod = vi.spyOn(fs, 'chmodSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM: operation not permitted, chmod'), { code: 'EPERM' });
    });

    const db = abrirBancoPrincipal(dir);
    expect((db.prepare('SELECT count(*) AS n FROM settings').get() as { n: number }).n).toBe(5);
    db.close();

    expect(backups(dir)).toHaveLength(3);
    expect(chmod).not.toHaveBeenCalled(); // the copies were born private: nothing to restrict, nothing to refuse
    expect(linhasDe(aviso, 'owner-only')).toEqual([]);
  });

  it('...and on a volume with no hard links, where the published copy IS restricted after the fact, a chmod it refuses does not abort the migration — it says so and goes on', () => {
    const dir = legadoAberto();
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(fs, 'linkSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' });
    });
    vi.spyOn(fs, 'chmodSync').mockImplementation(() => {
      throw Object.assign(new Error('EPERM: operation not permitted, chmod'), { code: 'EPERM' });
    });

    const db = abrirBancoPrincipal(dir);
    expect((db.prepare('SELECT count(*) AS n FROM settings').get() as { n: number }).n).toBe(5);
    db.close();

    expect(backups(dir)).toHaveLength(3);
    expect(linhasDe(aviso, 'owner-only').length).toBeGreaterThan(0);
  });
});
