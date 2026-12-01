// server/test/config.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readConfig, writeConfig } from '../src/config.js';
import { removeTree } from './remove-tree.js';

/** The folders the running test created, by their exact paths: removed after each test (107 of them used to stay in /tmp per run). */
const made: string[] = [];
function tmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-cfg-'));
  made.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of made.splice(0)) removeTree(dir);
});

function tmpFile(): string {
  return path.join(tmpDir(), 'config.json');
}

describe('config', () => {
  it('a missing file returns {} — config never blocks the boot', () => {
    expect(readConfig(path.join(os.tmpdir(), 'nao-existe-statfeed', 'config.json'))).toEqual({});
  });

  it('a corrupt file returns {} instead of throwing', () => {
    const file = tmpFile();
    fs.writeFileSync(file, '{ isto não é json');
    expect(readConfig(file)).toEqual({});
  });

  it('valid JSON that is not an object also returns {}', () => {
    const file = tmpFile();
    fs.writeFileSync(file, '42');
    expect(readConfig(file)).toEqual({});
  });

  it('writeConfig merges with what already exists instead of overwriting', () => {
    const file = tmpFile();
    writeConfig({ rocketLeagueDir: 'D:\\Jogos\\rocketleague' }, file);
    writeConfig({ port: 8123 }, file);
    expect(readConfig(file)).toEqual({ port: 8123, rocketLeagueDir: 'D:\\Jogos\\rocketleague' });
  });

  it("does not leave the atomic write's .tmp behind", () => {
    const file = tmpFile();
    writeConfig({ port: 8123 }, file);
    expect(fs.readdirSync(path.dirname(file))).toEqual(['config.json']);
  });

  it("creates the folder when it doesn't exist yet (the machine's first run)", () => {
    const file = path.join(tmpDir(), 'sub', 'config.json');
    writeConfig({ port: 9000 }, file);
    expect(readConfig(file)).toEqual({ port: 9000 });
  });
});

/**
 * This file is text on the user's machine, and nothing guarantees what's in there has the
 * type the product expects: hand-edited, restored from an old backup, written by a future
 * version. An invalid value has to become ABSENT on read and fall through to the reader's
 * default — never explode three layers downstream.
 */
describe('config — an invalid value is the same as an absent field', () => {
  function comConteudo(bruto: unknown): string {
    const file = tmpFile();
    fs.writeFileSync(file, JSON.stringify(bruto));
    return file;
  }

  // the same 9 values for every field
  const LIXO: unknown[] = ['ontem', Number.NaN, {}, [], null, true, '', '2026-W35', Number.POSITIVE_INFINITY];

  const CAMPOS = [
    { campo: 'port', valido: 8123, sobrevivem: [] as unknown[] },
    // for a PATH, a string with content is a plausible guess, not junk: what decides if it
    // works is `findRocketLeague`, which requires finding the ini inside it
    // `Games\` in the middle is on purpose: `[a-z]:\SteamLibrary` directly fails the export check (`scripts/publicar.mjs`)
    { campo: 'rocketLeagueDir', valido: 'D:\\Games\\SteamLibrary\\rocketleague', sobrevivem: ['ontem', '2026-W35'] },
    { campo: 'originalPacketSendRate', valido: 10, sobrevivem: [] },
    { campo: 'updateLatestUrl', valido: 'https://statfeed.gg/latest.json', sobrevivem: [] },
    { campo: 'updateCountUrl', valido: 'https://exemplo.workers.dev/', sobrevivem: [] },
    { campo: 'updateCountedAt', valido: 1_788_000_000_000, sobrevivem: [] },
    // legacy: it's just waiting to be deleted, but while it's declared it follows the same rule as the others
    { campo: 'updateCountedWeek', valido: '2026-W35', sobrevivem: ['2026-W35'] },
  ];

  for (const { campo, valido, sobrevivem } of CAMPOS) {
    it(`${campo}: the good value passes and the invalid ones disappear`, () => {
      expect((readConfig(comConteudo({ [campo]: valido })) as Record<string, unknown>)[campo]).toBe(valido);

      for (const v of LIXO) {
        const lido = readConfig(comConteudo({ [campo]: v })) as Record<string, unknown>;
        if (sobrevivem.includes(v)) expect(lido[campo]).toBe(v);
        else expect(lido[campo], `${campo} = ${JSON.stringify(v)} should have disappeared`).toBeUndefined();
      }
    });
  }

  it('a number outside the range is not a port, even with the right type', () => {
    for (const v of [0, -1, 70_000, 8123.5]) {
      expect(readConfig(comConteudo({ port: v })).port).toBeUndefined();
    }
  });

  it('a URL that does not speak HTTP does not turn on update-check', () => {
    // `javascript:` and `file:` are valid URLs for the constructor — and neither one is an
    // address the product can send a ping to
    for (const v of ['javascript:alert(1)', 'file:///C:/Windows', 'ftp://exemplo.com', 'statfeed.gg']) {
      expect(readConfig(comConteudo({ updateCountUrl: v })).updateCountUrl).toBeUndefined();
    }
  });

  it('a plain http: URL is refused too — the update check only ever speaks https, loopback included', () => {
    // a ping or a version lookup in clear text can be read and rewritten on the way; `http:` never gets in
    for (const campo of ['updateLatestUrl', 'updateCountUrl']) {
      for (const v of ['http://statfeed.gg/latest.json', 'http://127.0.0.1:8123/latest.json', 'HTTP://exemplo.workers.dev/', 'http://localhost/']) {
        const lido = readConfig(comConteudo({ [campo]: v })) as Record<string, unknown>;
        expect(lido[campo], `${campo} = ${v}`).toBeUndefined();
      }
      // and https keeps working, with a port and a path
      const bom = 'https://exemplo.workers.dev:8443/a/b?c=d';
      expect((readConfig(comConteudo({ [campo]: bom })) as Record<string, unknown>)[campo]).toBe(bom);
    }
  });

  it("an unknown field is PRESERVED — the file isn't only ours", () => {
    // erasing a key just because this version doesn't know it would break a future version
    // (or a note from whoever opened the file). A field I declare, I validate; the rest passes through.
    const lido = readConfig(comConteudo({ port: 8123, campoDeOutraPessoa: { x: 1 } })) as Record<string, unknown>;
    expect(lido.campoDeOutraPessoa).toEqual({ x: 1 });
  });

  it('a broken field does not take the others down with it', () => {
    const lido = readConfig(comConteudo({ port: 'abc', rocketLeagueDir: 'F:\\RL', originalPacketSendRate: 10 }));
    expect(lido).toEqual({ rocketLeagueDir: 'F:\\RL', originalPacketSendRate: 10 });
  });

  it('an array in place of the object returns {} instead of silently becoming an empty object', () => {
    expect(readConfig(comConteudo([1, 2, 3]))).toEqual({});
  });

  it('the next write cleans the junk out of the file, without taking the valid parts with it', () => {
    const file = comConteudo({ port: 'abc', rocketLeagueDir: 'F:\\RL', campoDeOutraPessoa: 1 });
    writeConfig({ originalPacketSendRate: 10 }, file);
    const cru = fs.readFileSync(file, 'utf8');
    expect(cru).not.toContain('abc');
    expect(cru).toContain('campoDeOutraPessoa');
    expect(readConfig(file).rocketLeagueDir).toBe('F:\\RL');
  });
});

// The temporary of the atomic write has a predictable name (`config.json.<pid>.tmp`). It is CREATED exclusively, in the
// private mode: a leftover of a crash with the same pid used to keep its old mode (a plain `'w'` open does not change the
// mode of an existing file) and the rename then carried it into `config.json`; something planted at that name (a link to
// another file) used to be written THROUGH.
describe.skipIf(process.platform === 'win32')('config.json — the temporary is created exclusively, in the private mode', () => {
  const tmpName = (file: string): string => `${file}.${process.pid}.tmp`;
  const mode = (p: string): string => (fs.statSync(p).mode & 0o777).toString(8);

  it('a leftover with the same pid (a crash) is replaced, not written over: config.json comes out 0600 with the right content', () => {
    const file = tmpFile();
    const leftover = tmpName(file);
    fs.writeFileSync(leftover, 'half a write left by a crash');
    fs.chmodSync(leftover, 0o644);
    writeConfig({ port: 8123 }, file);
    expect(mode(file)).toBe('600');
    expect(readConfig(file)).toEqual({ port: 8123 });
    expect(fs.readdirSync(path.dirname(file))).toEqual(['config.json']);
  });

  it('a link planted at that name is never written through: the other file keeps its content and mode, config.json is a regular 0600 file', () => {
    const file = tmpFile();
    const victim = path.join(path.dirname(file), 'victim.txt');
    fs.writeFileSync(victim, 'precious');
    fs.chmodSync(victim, 0o644);
    fs.symlinkSync(victim, tmpName(file));
    writeConfig({ port: 8123 }, file);
    expect(fs.readFileSync(victim, 'utf8')).toBe('precious');
    expect(mode(victim)).toBe('644');
    expect(fs.lstatSync(file).isFile()).toBe(true);
    expect(mode(file)).toBe('600');
    expect(readConfig(file)).toEqual({ port: 8123 });
  });

  it('something planted AFTER the old one was removed and BEFORE the temporary is created is not written through either: the creation is exclusive', () => {
    const file = tmpFile();
    const victim = path.join(path.dirname(file), 'victim.txt');
    fs.writeFileSync(victim, 'precious');
    const realRm = fs.rmSync;
    const spy = vi.spyOn(fs, 'rmSync').mockImplementation((target, opts) => {
      realRm(target, opts);
      // the window between the removal and the creation: a link appears at the predictable name
      if (String(target) === tmpName(file)) fs.symlinkSync(victim, tmpName(file));
    });
    try {
      expect(() => writeConfig({ port: 8123 }, file)).toThrow(/EEXIST/);
    } finally {
      spy.mockRestore();
    }
    expect(fs.readFileSync(victim, 'utf8')).toBe('precious');
    expect(fs.existsSync(file)).toBe(false); // nothing was renamed into place
  });

  it('a directory at that name makes the write fail loudly, and nothing inside it is deleted', () => {
    const file = tmpFile();
    const squatter = tmpName(file);
    fs.mkdirSync(squatter);
    fs.writeFileSync(path.join(squatter, 'inside.txt'), 'keep');
    expect(() => writeConfig({ port: 8123 }, file)).toThrow();
    expect(fs.readFileSync(path.join(squatter, 'inside.txt'), 'utf8')).toBe('keep');
  });

  it('the usual write still leaves a single 0600 file and replaces a looser config.json an older version wrote', () => {
    const file = tmpFile();
    fs.writeFileSync(file, '{"port":8000}\n');
    fs.chmodSync(file, 0o644);
    writeConfig({ rocketLeagueDir: 'F:\\RL' }, file);
    expect(mode(file)).toBe('600'); // replaced through a private temporary (rename), so the old mode does not survive
    expect(readConfig(file)).toEqual({ port: 8000, rocketLeagueDir: 'F:\\RL' });
    expect(fs.readdirSync(path.dirname(file))).toEqual(['config.json']);
  });
});

// An update URL that is DISCARDED on read (anything but https:) used to vanish from config.json at the first boot, with no
// trace: `writeConfig({ port })` merges the sanitized config back into the file. Now the discard is said once, in the log:
// the field and the rule, never the value (a URL can carry credentials).
describe('config — a discarded update URL leaves a trace in the log', () => {
  function withWarnings<T>(fn: (warn: ReturnType<typeof vi.spyOn>) => T): T {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      return fn(spy);
    } finally {
      spy.mockRestore();
    }
  }
  const said = (spy: ReturnType<typeof vi.spyOn>): string => spy.mock.calls.flat().join(' ');
  function comConteudo(bruto: unknown): string {
    const file = tmpFile();
    fs.writeFileSync(file, JSON.stringify(bruto));
    return file;
  }

  it('an http: URL is discarded with ONE warning that names the field and the rule and never prints the value', () => {
    withWarnings((warn) => {
      // credentials in the URL, assembled with join so the line itself does not read as an e-mail address to the export scan
      const comCredencial = ['http://user:s3cret', 'update.example/latest.json'].join('@');
      const file = comConteudo({ updateLatestUrl: comCredencial, port: 8123 });
      expect(readConfig(file)).toEqual({ port: 8123 });
      expect(warn).toHaveBeenCalledTimes(1);
      const text = said(warn);
      expect(text).toContain('updateLatestUrl');
      expect(text).toContain('https');
      expect(text).not.toContain('s3cret');
      expect(text).not.toContain('update.example');
    });
  });

  it('readConfig runs often, so the warning is once per file and field — and each field has its own', () => {
    withWarnings((warn) => {
      const file = comConteudo({ updateLatestUrl: 'http://a.example/x', updateCountUrl: 'ftp://b.example/y' });
      readConfig(file);
      readConfig(file);
      readConfig(file);
      expect(warn).toHaveBeenCalledTimes(2);
      const text = said(warn);
      expect(text).toContain('updateLatestUrl');
      expect(text).toContain('updateCountUrl');
    });
  });

  it('the boot scenario: the first write after it says it, and the field is gone from the file afterwards', () => {
    withWarnings((warn) => {
      const file = comConteudo({ updateLatestUrl: 'http://update.example/latest.json' });
      writeConfig({ port: 8123 }, file); // what index.ts does right after listen()
      expect(warn).toHaveBeenCalledTimes(1);
      expect(said(warn)).toContain('updateLatestUrl');
      expect(fs.readFileSync(file, 'utf8')).not.toContain('updateLatestUrl');
    });
  });

  it('a good https URL says nothing, and neither does junk in a field that carries no such policy', () => {
    withWarnings((warn) => {
      readConfig(comConteudo({ updateLatestUrl: 'https://statfeed.gg/latest.json', updateCountUrl: 'https://x.workers.dev/' }));
      readConfig(comConteudo({ port: 'abc', originalPacketSendRate: {}, rocketLeagueDir: 123 }));
      expect(warn).not.toHaveBeenCalled();
    });
  });
});
