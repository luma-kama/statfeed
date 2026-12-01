// server/test/skins.test.ts
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { ALLOWED_SKIN_EXTENSIONS, findRemoteUrls, isAllowedSkinExtension, listInstalledSkins } from '../src/skins.js';

const FIXTURES = join(fileURLToPath(import.meta.url), '..', '..', 'fixtures', 'skins');
const REPO = join(fileURLToPath(import.meta.url), '..', '..', '..');

describe('isAllowedSkinExtension (skins folder allowlist)', () => {
  it('accepts the allowlisted extensions', () => {
    expect(isAllowedSkinExtension('tokens.css')).toBe(true);
    expect(isAllowedSkinExtension('manifest.json')).toBe(true);
    expect(isAllowedSkinExtension('assets/car.PNG')).toBe(true); // case-insensitive
    expect(isAllowedSkinExtension('font.woff2')).toBe(true);
  });

  it('refuses .html and .js — never serves third-party script or markup', () => {
    expect(isAllowedSkinExtension('index.html')).toBe(false);
    expect(isAllowedSkinExtension('evil.js')).toBe(false);
    expect(isAllowedSkinExtension('sneaky.HTML')).toBe(false);
  });

  it('refuses SVG (recorded decision: out of the allowlist until the S7 linter)', () => {
    expect(isAllowedSkinExtension('ball.svg')).toBe(false);
  });

  it('the allowlist is only what a community skin needs — no zip/exe/etc', () => {
    expect(ALLOWED_SKIN_EXTENSIONS).toEqual(['.css', '.json', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.woff2']);
  });
});

describe('findRemoteUrls (refusing a remote url())', () => {
  it('detects http/https and protocol-relative', () => {
    expect(findRemoteUrls('a{background:url(http://evil.example/x.png)}').length).toBe(1);
    expect(findRemoteUrls("a{background:url('https://evil.example/x.png')}").length).toBe(1);
    expect(findRemoteUrls('a{background:url("//evil.example/x.png")}').length).toBe(1);
  });

  it('does not flag data:, relative, or same-origin absolute', () => {
    expect(findRemoteUrls('a{background:url(data:image/png;base64,AAA)}')).toEqual([]);
    expect(findRemoteUrls('a{background:url(assets/car.png)}')).toEqual([]);
    expect(findRemoteUrls('a{background:url(/skins/exemplo/assets/car.png)}')).toEqual([]);
    expect(findRemoteUrls('a{color:var(--x)}')).toEqual([]);
  });
});

describe('listInstalledSkins (manifest parsing + integrity)', () => {
  let dir: string;

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const skinDir = (id: string) => {
    const d = join(dir, id);
    mkdirSync(d, { recursive: true });
    return d;
  };

  it('nonexistent folder returns an empty list (no server crash on first boot)', () => {
    expect(listInstalledSkins(join(tmpdir(), 'statfeed-skins-nao-existe-' + Date.now()))).toEqual([]);
  });

  it('loads the real fixture (example-external): manifest + tokens.css + skin.css', () => {
    const entries = listInstalledSkins(FIXTURES);
    const entry = entries.find((e) => e.id === 'example-external');
    expect(entry).toBeDefined();
    expect(entry).toMatchObject({
      id: 'example-external',
      name: 'External Example',
      author: 'Studio',
      apiVersion: '1',
      css: ['tokens.css', 'skin.css'],
      valid: true,
    });
  });

  it('the fixture folder SKINS.md points the reader to exists (the doc and the folder are renamed together)', () => {
    const doc = readFileSync(join(REPO, 'SKINS.md'), 'utf8');
    const cited = [...doc.matchAll(/server\/fixtures\/skins\/([\w.-]+)\//g)].map((m) => m[1]);
    expect(cited, 'SKINS.md no longer names a fixture folder').not.toEqual([]);
    for (const name of cited) expect(existsSync(join(FIXTURES, name, 'manifest.json')), `SKINS.md cites ${name}/`).toBe(true);
  });

  it('the fixture CSS scopes itself to the skin id: every data-theme in it is the folder name', () => {
    for (const file of ['tokens.css', 'skin.css']) {
      const css = readFileSync(join(FIXTURES, 'example-external', file), 'utf8');
      const themes = [...css.matchAll(/data-theme=['"]([^'"]+)['"]/g)].map((m) => m[1]);
      expect(themes.length, `${file} names no data-theme`).toBeGreaterThan(0);
      expect(new Set(themes), file).toEqual(new Set(['example-external']));
    }
  });

  it('manifest.json missing → invalid with a clear reason', () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-skins-'));
    skinDir('sem-manifest');
    const [e] = listInstalledSkins(dir);
    expect(e.valid).toBe(false);
    expect(e.reason).toMatch(/manifest\.json not found/);
  });

  it('corrupted manifest.json → invalid, does not derail the scan of the others', () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-skins-'));
    const d = skinDir('quebrada');
    writeFileSync(join(d, 'manifest.json'), '{ isso não é json', 'utf8');
    const [e] = listInstalledSkins(dir);
    expect(e.valid).toBe(false);
    expect(e.reason).toMatch(/valid JSON/);
  });

  it('manifest id different from the folder name → invalid (integrity)', () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-skins-'));
    const d = skinDir('pasta-x');
    writeFileSync(join(d, 'manifest.json'), JSON.stringify({ id: 'outro-id', name: 'X' }), 'utf8');
    writeFileSync(join(d, 'tokens.css'), ':root[data-theme="outro-id"]{}', 'utf8');
    const [e] = listInstalledSkins(dir);
    expect(e.valid).toBe(false);
    expect(e.reason).toMatch(/doesn't match/);
  });

  it('tokens.css missing → invalid (required even with a valid manifest)', () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-skins-'));
    const d = skinDir('sem-tokens');
    writeFileSync(join(d, 'manifest.json'), JSON.stringify({ id: 'sem-tokens', name: 'Sem tokens' }), 'utf8');
    const [e] = listInstalledSkins(dir);
    expect(e.valid).toBe(false);
    expect(e.reason).toMatch(/tokens\.css not found/);
  });

  it('remote url() in tokens.css → refused with a clear warning', () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-skins-'));
    const d = skinDir('com-url-remota');
    writeFileSync(join(d, 'manifest.json'), JSON.stringify({ id: 'com-url-remota', name: 'Remota' }), 'utf8');
    writeFileSync(
      join(d, 'tokens.css'),
      ":root[data-theme='com-url-remota']{--bg:url(https://evil.example/bg.png)}",
      'utf8',
    );
    const [e] = listInstalledSkins(dir);
    expect(e.valid).toBe(false);
    expect(e.reason).toMatch(/remote url\(\)/);
  });

  it('remote url() in skin.css is also caught, not just tokens.css', () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-skins-'));
    const d = skinDir('skin-css-remoto');
    writeFileSync(join(d, 'manifest.json'), JSON.stringify({ id: 'skin-css-remoto', name: 'X' }), 'utf8');
    writeFileSync(join(d, 'tokens.css'), ":root[data-theme='skin-css-remoto']{}", 'utf8');
    writeFileSync(join(d, 'skin.css'), "[data-theme='skin-css-remoto'] .logo{background:url(//evil.example/x.png)}", 'utf8');
    const [e] = listInstalledSkins(dir);
    expect(e.valid).toBe(false);
    expect(e.reason).toMatch(/skin\.css has a remote url\(\)/);
  });

  it('two skins in the same folder: an invalid one does not contaminate the other', () => {
    dir = mkdtempSync(join(tmpdir(), 'statfeed-skins-'));
    skinDir('sem-manifest');
    const ok = skinDir('valida');
    writeFileSync(join(ok, 'manifest.json'), JSON.stringify({ id: 'valida', name: 'Válida' }), 'utf8');
    writeFileSync(join(ok, 'tokens.css'), ":root[data-theme='valida']{}", 'utf8');
    const entries = listInstalledSkins(dir).sort((a, b) => a.id.localeCompare(b.id));
    expect(entries.map((e) => ({ id: e.id, valid: e.valid }))).toEqual([
      { id: 'sem-manifest', valid: false },
      { id: 'valida', valid: true },
    ]);
  });
});
