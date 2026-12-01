import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { openDb } from '../src/db.js';
import { eligibleFiles, compressOne } from '../src/raw-compress.js';

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-raw-compress-'));
}

describe('eligibleFiles', () => {
  it('only elects raws from sessions with disconnected_at filled in', () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'session-1.raw.json'), 'sessao fechada');
    fs.writeFileSync(path.join(dir, 'session-2.raw.json'), 'sessao aberta agora');
    fs.writeFileSync(path.join(dir, 'session-3.raw.json'), 'sem linha na tabela sessions');

    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at, disconnected_at, raw_log_path) VALUES ('t','t',?)").run(
      path.join(dir, 'session-1.raw.json'),
    );
    db.prepare("INSERT INTO sessions (connected_at, disconnected_at, raw_log_path) VALUES ('t',NULL,?)").run(
      path.join(dir, 'session-2.raw.json'),
    );

    expect(eligibleFiles(db, dir)).toEqual(['session-1.raw.json']);
  });

  it("does not re-elect an already-compressed raw (.gz doesn't match the expected .raw.json basename)", () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'session-1.raw.json.gz'), zlib.gzipSync('ja comprimido'));

    const db = openDb(':memory:');
    db.prepare("INSERT INTO sessions (connected_at, disconnected_at, raw_log_path) VALUES ('t','t',?)").run(
      path.join(dir, 'session-1.raw.json'),
    );

    expect(eligibleFiles(db, dir)).toEqual([]);
  });

  it('a nonexistent directory returns an empty list (without throwing)', () => {
    const db = openDb(':memory:');
    expect(eligibleFiles(db, path.join(os.tmpdir(), 'nao-existe-' + Date.now()))).toEqual([]);
  });
});

describe('compressOne', () => {
  it('dry-run (apply=false) measures the gain and neither writes nor removes anything', async () => {
    const dir = tmpDir();
    const content = 'x'.repeat(1000); // repetitive — compresses well, a real proof of the gain
    fs.writeFileSync(path.join(dir, 'session-1.raw.json'), content);

    const r = await compressOne(dir, 'session-1.raw.json', false);
    expect(r.before).toBe(1000);
    expect(r.after).toBeLessThan(r.before);
    expect(fs.existsSync(path.join(dir, 'session-1.raw.json'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'session-1.raw.json.gz'))).toBe(false);
  });

  it('apply=true writes the .gz, verifies byte by byte and only then removes the original', async () => {
    const dir = tmpDir();
    const content = JSON.stringify({ Event: 'BallHit', Data: 'x'.repeat(500) });
    fs.writeFileSync(path.join(dir, 'session-1.raw.json'), content);

    const r = await compressOne(dir, 'session-1.raw.json', true);

    expect(fs.existsSync(path.join(dir, 'session-1.raw.json'))).toBe(false);
    const gz = fs.readFileSync(path.join(dir, 'session-1.raw.json.gz'));
    expect(zlib.gunzipSync(gz).toString('utf8')).toBe(content);
    expect(r.after).toBeLessThan(r.before);
  });
});

describe('compressOne — mtime', () => {
  it("the .gz inherits the original's mtime, not the compression time", async () => {
    const dir = tmpDir();
    const src = path.join(dir, 'session-1.raw.json');
    fs.writeFileSync(src, 'x'.repeat(1000));
    // the real end of a session's capture that died without closing cleanly: for today's
    // 28 orphans, this mtime is the only cheap record of the window's end, and it's what
    // raw-files.ts's capture guard depends on when the database has no disconnected_at.
    const fimDaCaptura = new Date('2026-07-05T17:21:52.000Z');
    fs.utimesSync(src, fimDaCaptura, fimDaCaptura);

    await compressOne(dir, 'session-1.raw.json', true);

    expect(fs.statSync(path.join(dir, 'session-1.raw.json.gz')).mtimeMs).toBe(fimDaCaptura.getTime());
  });
});
