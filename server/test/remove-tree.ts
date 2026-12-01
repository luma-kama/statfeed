// server/test/remove-tree.ts — removes a folder a TEST created, by its exact path, even when the test died halfway.
//
// A test that closes a folder on purpose (mode 000, 500 or 600) and then fails an assertion leaves the folder closed, and a
// plain `rmSync(dir, { recursive: true })` dies on EACCES: the folder stays in the temp folder, and so does everything the
// run put next to it (one full run once left 2,754 entries it could not delete). `removeTree` gives the owner permission back,
// folder by folder, and only then removes. Links are never followed — a link to a folder outside the tree is neither
// chmod-ed nor deleted through, and that holds for the path it is GIVEN too: if the argument itself is a link, the link is
// removed and the folder it points to is left exactly as it was.
//
// It removes ONLY the path it is given: callers pass the folder their own test created (`mkdtemp` result), never a parent.
import fs from 'node:fs';
import path from 'node:path';

/** Gives `dir` and every folder under it the owner permission back (0700). A link is not followed; what cannot be read is skipped. */
export function openUp(dir: string): void {
  try {
    // the ARGUMENT is looked at without following it: a link (even to a folder) is not a folder of the tree, and a chmod or a
    // readdir through it would reach the folder it points to. What is inside is judged by its `Dirent`, which is never a link.
    if (!fs.lstatSync(dir).isDirectory()) return;
    fs.chmodSync(dir, 0o700);
  } catch {
    return; // it is gone, or it is not ours to change
  }
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) openUp(path.join(dir, entry.name)); // `isDirectory()` is false for a link to a folder
  }
}

/**
 * Removes `dir` and everything in it. `maxRetries` covers a process that is still closing a file in there (a collector that
 * was just stopped writes its last bytes after the test body returned).
 */
export function removeTree(dir: string): void {
  openUp(dir);
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
}
