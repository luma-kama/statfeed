// server/test/sandbox.test.ts — the cleanup of the sandbox the doctor/setup tests build (sandbox.ts).
// After a chmod test the sandbox holds folders its owner cannot enter, and the cleanup has to give the permission back before it
// removes — without ever following a link: the old `makeWritable` did a `chmod 0600` on every non-folder entry, and a link to a folder
// is "not a folder" to `Dirent.isDirectory()`, so it chmod-ed the TARGET of the link (a folder OUTSIDE the sandbox) to 0600.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canChmod, cleanups, registerSandboxCleanup, sandbox } from './sandbox.js';
import { removeTree } from './remove-tree.js';

registerSandboxCleanup();

const mode = (p: string): string => (fs.statSync(p).mode & 0o777).toString(8);

describe.skipIf(!canChmod)('the sandbox cleanup', () => {
  it('removes a sandbox that holds folders closed on purpose (000, 500, 600) and never follows a link to a folder outside it', async () => {
    const sb = await sandbox();
    for (const [name, m] of [['closed-000', 0o000], ['closed-500', 0o500], ['closed-600', 0o600]] as const) {
      fs.mkdirSync(path.join(sb.root, name, 'inner'), { recursive: true });
      fs.writeFileSync(path.join(sb.root, name, 'inner', 'file.txt'), 'x');
      fs.chmodSync(path.join(sb.root, name), m);
    }
    // a folder OUTSIDE the sandbox, open to everyone, that a link inside it points to
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-sandbox-outside-'));
    try {
      fs.chmodSync(outside, 0o755);
      fs.writeFileSync(path.join(outside, 'keep.txt'), 'keep');
      fs.symlinkSync(outside, path.join(sb.root, 'link-to-outside'));

      for (const undo of cleanups.splice(0).reverse()) await undo(); // what the afterEach of registerSandboxCleanup runs

      expect(fs.existsSync(sb.root)).toBe(false);
      expect(mode(outside)).toBe('755'); // not 600: the link was not followed by the chmod
      expect(fs.readFileSync(path.join(outside, 'keep.txt'), 'utf8')).toBe('keep'); // and nothing was deleted through it
    } finally {
      removeTree(outside);
    }
  });
});
