// server/test/remove-tree.test.ts — the cleanup helper the tests that close folders on purpose depend on (remove-tree.ts).
// If it stops working, the next failing assertion in a test that leaves a folder at mode 000/500/600 leaves it in the temp
// folder again, together with everything the run put beside it.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openUp, removeTree } from './remove-tree.js';

const posix = process.platform !== 'win32';
const mode = (p: string): string => (fs.statSync(p).mode & 0o777).toString(8);

describe.skipIf(!posix)('removeTree', () => {
  let sandbox: string;
  beforeEach(() => {
    sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-removetree-'));
  });
  afterEach(() => {
    openUp(sandbox);
    fs.rmSync(sandbox, { recursive: true, force: true });
  });

  /** A tree like the one a failed tighten test leaves: a folder at each closed mode, with files and a nested folder inside. */
  function closedTree(): string {
    const root = path.join(sandbox, 'tree');
    for (const [name, m] of [['m000', 0o000], ['m500', 0o500], ['m600', 0o600], ['m100', 0o100]] as const) {
      fs.mkdirSync(path.join(root, name, 'inner'), { recursive: true });
      fs.writeFileSync(path.join(root, name, 'file.txt'), 'x');
      fs.writeFileSync(path.join(root, name, 'inner', 'deeper.txt'), 'y');
      fs.chmodSync(path.join(root, name, 'inner'), m); // the nested one is closed first, then its parent
      fs.chmodSync(path.join(root, name), m);
    }
    return root;
  }

  it('removes a tree with folders at mode 000, 500, 600 and 100 — the case where a plain rm -rf dies on EACCES', () => {
    const root = closedTree();
    if (process.getuid?.() !== 0) {
      // the premise: without the helper this tree cannot be removed (root can; the check is skipped for root)
      expect(() => fs.rmSync(root, { recursive: true })).toThrow(/EACCES|EPERM/);
    }
    removeTree(root);
    expect(fs.existsSync(root)).toBe(false);
    expect(fs.existsSync(sandbox)).toBe(true); // the parent is never touched
  });

  it('never follows a link: a folder outside the tree that a link points to is not chmod-ed, nor emptied', () => {
    const outside = path.join(sandbox, 'outside');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'keep.txt'), 'keep');
    fs.chmodSync(outside, 0o755);
    const root = path.join(sandbox, 'tree');
    fs.mkdirSync(root);
    fs.symlinkSync(outside, path.join(root, 'link-to-outside'));
    removeTree(root);
    expect(fs.existsSync(root)).toBe(false);
    expect(mode(outside)).toBe('755'); // not 700: the link was not followed by the chmod
    expect(fs.readFileSync(path.join(outside, 'keep.txt'), 'utf8')).toBe('keep'); // and nothing was deleted through it
  });

  it('removes only the path it is given: the folders beside it are left alone', () => {
    const beside = path.join(sandbox, 'beside');
    fs.mkdirSync(beside);
    fs.chmodSync(beside, 0o755);
    const root = closedTree();
    removeTree(root);
    expect(fs.existsSync(beside)).toBe(true);
    expect(mode(beside)).toBe('755');
  });

  it('a path that does not exist is not an error (the test may have failed before it created anything)', () => {
    expect(() => removeTree(path.join(sandbox, 'never-created'))).not.toThrow();
  });
});

// The path `removeTree` and `openUp` are GIVEN is not trusted either. The test above covers a link INSIDE the tree; here the
// argument itself is the link. `chmod` and `readdir` follow a link, so before the argument was looked at (`lstat`) a link to a
// folder made them open up the folder it points to — and everything under it — while only the link was removed.
describe.skipIf(!posix)('removeTree and openUp when the path they are given is itself a link', () => {
  let sandbox: string;
  let outside: string;
  beforeEach(() => {
    sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-removetree-arg-'));
    outside = path.join(sandbox, 'outside');
    fs.mkdirSync(path.join(outside, 'inner'), { recursive: true });
    fs.writeFileSync(path.join(outside, 'keep.txt'), 'keep');
    fs.writeFileSync(path.join(outside, 'inner', 'deeper.txt'), 'deeper');
    fs.chmodSync(path.join(outside, 'inner'), 0o755);
    fs.chmodSync(outside, 0o755);
  });
  afterEach(() => {
    openUp(sandbox);
    fs.rmSync(sandbox, { recursive: true, force: true });
  });

  /** Everything the link must not have touched: the folder it points to, and the one inside it. */
  const untouched = (): void => {
    expect(mode(outside)).toBe('755'); // not 700: nothing chmod-ed through the link
    expect(mode(path.join(outside, 'inner'))).toBe('755');
    expect(fs.readFileSync(path.join(outside, 'keep.txt'), 'utf8')).toBe('keep'); // and nothing deleted through it
    expect(fs.readFileSync(path.join(outside, 'inner', 'deeper.txt'), 'utf8')).toBe('deeper');
  };

  it('removeTree(link to a folder): only the link goes, and the folder it points to is exactly as it was', () => {
    const link = path.join(sandbox, 'link-to-outside');
    fs.symlinkSync(outside, link);
    removeTree(link);
    expect(fs.lstatSync(link, { throwIfNoEntry: false })).toBeUndefined();
    untouched();
  });

  it('openUp(link to a folder) does nothing at all: no chmod and no walk into the folder it points to', () => {
    const link = path.join(sandbox, 'link-to-outside');
    fs.symlinkSync(outside, link);
    fs.chmodSync(path.join(outside, 'inner'), 0o500); // closed on purpose: a walk through the link would open it to 700
    fs.chmodSync(outside, 0o500);
    openUp(link);
    expect(mode(outside)).toBe('500');
    expect(mode(path.join(outside, 'inner'))).toBe('500');
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true); // and the link itself is still there
    fs.chmodSync(outside, 0o755); // for the afterEach and the check below
    fs.chmodSync(path.join(outside, 'inner'), 0o755);
    untouched();
  });

  it('removeTree(link to a folder that is closed, mode 000): the folder stays closed — it is not opened to be walked', () => {
    const link = path.join(sandbox, 'link-to-outside');
    fs.symlinkSync(outside, link);
    fs.chmodSync(outside, 0o000);
    removeTree(link);
    expect(fs.lstatSync(link, { throwIfNoEntry: false })).toBeUndefined();
    expect(mode(outside)).toBe('0'); // still closed: only an owner-permission walk through the link would have changed it
    fs.chmodSync(outside, 0o755);
    untouched();
  });

  it('removeTree(dangling link): no error, and the link is gone', () => {
    const link = path.join(sandbox, 'dangling');
    fs.symlinkSync(path.join(sandbox, 'nothing-here'), link);
    expect(() => removeTree(link)).not.toThrow();
    expect(fs.lstatSync(link, { throwIfNoEntry: false })).toBeUndefined();
  });

  it('removeTree(link to a file): the link goes and the file stays', () => {
    const link = path.join(sandbox, 'link-to-file');
    fs.symlinkSync(path.join(outside, 'keep.txt'), link);
    removeTree(link);
    expect(fs.lstatSync(link, { throwIfNoEntry: false })).toBeUndefined();
    untouched();
  });

  it('control: a plain file as the argument is removed, and a real folder still has every closed folder inside it opened', () => {
    const file = path.join(sandbox, 'plain.txt');
    fs.writeFileSync(file, 'x');
    removeTree(file);
    expect(fs.existsSync(file)).toBe(false);
    const closed = path.join(sandbox, 'closed');
    fs.mkdirSync(path.join(closed, 'inner'), { recursive: true });
    fs.chmodSync(path.join(closed, 'inner'), 0o000);
    fs.chmodSync(closed, 0o000);
    removeTree(closed);
    expect(fs.existsSync(closed)).toBe(false);
  });
});
