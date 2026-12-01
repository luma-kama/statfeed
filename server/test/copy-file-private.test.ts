// server/test/copy-file-private.test.ts
// `copyFilePrivate` writes the safety copies of the database. `fs.copyFile` gives the destination the mode of the SOURCE (measured:
// a destination created 0600 beforehand ends with the source's mode all the same), so a 0644 database used to be copied into a
// 0644 file that only a later chmod closed. This one opens the destination exclusively with the private mode and fills it by
// reading and writing — private from the first byte, whatever the source's mode and the umask.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyFilePrivate } from '../src/private-fs.js';
import { removeTree } from './remove-tree.js';

const mode = (p: string): string => (fs.statSync(p).mode & 0o777).toString(8);

describe.skipIf(process.platform === 'win32')('copyFilePrivate (POSIX)', () => {
  let dir: string;
  let previousUmask: number | undefined;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-copy-private-'));
    try {
      previousUmask = process.umask(0); // the most permissive: a plain create would be 0666
    } catch {
      previousUmask = undefined; // a worker thread cannot change it
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (previousUmask !== undefined) process.umask(previousUmask);
    removeTree(dir);
  });

  const source = (bytes: Buffer | string, m = 0o644): string => {
    const file = path.join(dir, 'source.db');
    fs.writeFileSync(file, bytes);
    fs.chmodSync(file, m);
    return file;
  };

  it.each([0o666, 0o644, 0o600, 0o400])('the copy is 0600 whatever the source mode (%o) — and the bytes are the same', (sourceMode) => {
    const from = source(Buffer.from('a database'), sourceMode);
    const to = path.join(dir, 'copy.db');
    copyFilePrivate(from, to);
    expect(mode(to)).toBe('600');
    expect(fs.readFileSync(to)).toEqual(fs.readFileSync(from));
    expect(mode(from)).toBe(sourceMode.toString(8)); // the source is read, never touched
  });

  it('copies a file bigger than one chunk (3.5 MiB) byte for byte', () => {
    const bytes = randomBytes(3 * 1024 * 1024 + 512 * 1024);
    const from = source(bytes);
    const to = path.join(dir, 'copy.db');
    copyFilePrivate(from, to);
    expect(Buffer.compare(fs.readFileSync(to), bytes)).toBe(0);
  });

  it('an empty source gives an empty, owner-only copy', () => {
    const from = source('');
    const to = path.join(dir, 'copy.db');
    copyFilePrivate(from, to);
    expect(fs.statSync(to).size).toBe(0);
    expect(mode(to)).toBe('600');
  });

  it('it is private BEFORE the first byte lands in it: at every write the destination is 0600, and at the first it is still empty', () => {
    const from = source(randomBytes(2 * 1024 * 1024 + 7), 0o666);
    const to = path.join(dir, 'copy.db');
    const realOpen = fs.openSync;
    const realWrite = fs.writeSync;
    let destFd = -1;
    vi.spyOn(fs, 'openSync').mockImplementation(((file: fs.PathLike, ...rest: unknown[]) => {
      const fd = (realOpen as (...a: unknown[]) => number)(file, ...rest);
      if (String(file) === to) destFd = fd;
      return fd;
    }) as never);
    const writes: { mode: string; sizeBefore: number }[] = [];
    vi.spyOn(fs, 'writeSync').mockImplementation(((fd: number, ...rest: unknown[]) => {
      if (fd === destFd) {
        const st = fs.fstatSync(fd);
        writes.push({ mode: (st.mode & 0o777).toString(8), sizeBefore: st.size });
      }
      return (realWrite as (...a: unknown[]) => number)(fd, ...rest);
    }) as never);

    copyFilePrivate(from, to);

    expect(writes.length).toBeGreaterThanOrEqual(3); // 2 MiB + 7 bytes, 1 MiB at a time
    expect(writes[0].sizeBefore).toBe(0);
    for (const w of writes) expect(w.mode).toBe('600');
  });

  it('short writes are handled: a write that takes only part of the chunk is repeated for the rest', () => {
    const bytes = randomBytes(5000);
    const from = source(bytes);
    const to = path.join(dir, 'copy.db');
    const realWrite = fs.writeSync;
    vi.spyOn(fs, 'writeSync').mockImplementation(((fd: number, buf: Buffer, offset: number, length: number) =>
      realWrite(fd, buf, offset, Math.min(length, 1000))) as never);
    copyFilePrivate(from, to);
    expect(Buffer.compare(fs.readFileSync(to), bytes)).toBe(0);
  });

  it('exclusive: a name that is taken is EEXIST and what is there keeps its content, its mode and its inode', () => {
    const from = source('new');
    const to = path.join(dir, 'taken.db');
    fs.writeFileSync(to, 'what was already here');
    fs.chmodSync(to, 0o644);
    const inode = fs.statSync(to).ino;
    expect(() => copyFilePrivate(from, to)).toThrowError(expect.objectContaining({ code: 'EEXIST' }));
    expect(fs.readFileSync(to, 'utf8')).toBe('what was already here');
    expect(mode(to)).toBe('644');
    expect(fs.statSync(to).ino).toBe(inode);
  });

  it('exclusive also against a link: a dangling link at the name is EEXIST and is not followed (the file it points to is not created)', () => {
    const from = source('new');
    const target = path.join(dir, 'planted-target');
    const to = path.join(dir, 'link.db');
    fs.symlinkSync(target, to);
    expect(() => copyFilePrivate(from, to)).toThrowError(expect.objectContaining({ code: 'EEXIST' }));
    expect(fs.existsSync(target)).toBe(false);
    expect(fs.lstatSync(to).isSymbolicLink()).toBe(true);
  });

  it('a source that does not exist is ENOENT and the destination is not created (the source is opened first)', () => {
    const to = path.join(dir, 'copy.db');
    expect(() => copyFilePrivate(path.join(dir, 'nothing.db'), to)).toThrowError(expect.objectContaining({ code: 'ENOENT' }));
    expect(fs.existsSync(to)).toBe(false);
  });

  it('a copy that dies halfway rethrows the real error, closes both files, and leaves the partial file for its owner (the caller) to decide', () => {
    const from = source(randomBytes(2 * 1024 * 1024 + 7));
    const to = path.join(dir, 'copy.db');
    const realOpen = fs.openSync;
    const realWrite = fs.writeSync;
    const fds: number[] = [];
    vi.spyOn(fs, 'openSync').mockImplementation(((file: fs.PathLike, ...rest: unknown[]) => {
      const fd = (realOpen as (...a: unknown[]) => number)(file, ...rest);
      if (String(file) === from || String(file) === to) fds.push(fd);
      return fd;
    }) as never);
    let calls = 0;
    vi.spyOn(fs, 'writeSync').mockImplementation(((fd: number, ...rest: unknown[]) => {
      if (++calls === 2) throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
      return (realWrite as (...a: unknown[]) => number)(fd, ...rest);
    }) as never);

    expect(() => copyFilePrivate(from, to)).toThrowError(expect.objectContaining({ code: 'ENOSPC' }));

    vi.restoreAllMocks();
    expect(fds).toHaveLength(2);
    for (const fd of fds) expect(() => fs.fstatSync(fd), `fd ${fd} must be closed`).toThrowError(expect.objectContaining({ code: 'EBADF' }));
    expect(fs.statSync(to).size).toBe(1024 * 1024); // the first chunk made it, the second did not
    expect(mode(to)).toBe('600');
  });
});
