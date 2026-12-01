// server/test/install-policy.test.ts - the repository's install policy, DERIVED from the lockfile instead of copied
// by hand: which dependencies run install scripts and how each is approved, that every dependency is pinned to an
// exact version and locked at exactly that version, and that the lockfile only points at the npm registry with a
// hash. These are the properties that keep `npm install` on a fresh machine ending with a working SQLite addon
// (npm is moving to "install scripts blocked unless approved") and keep a vulnerable range from creeping back in.
// It also keeps the product version in step: one number, in the three manifests and in the lockfile.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { appVersion } from '../src/update-check.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(here, '..', '..');
const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(path.join(REPO, file), 'utf8')) as T;

interface LockEntry {
  version?: string;
  hasInstallScript?: boolean;
  optional?: boolean;
  os?: string[];
  cpu?: string[];
  resolved?: string;
  integrity?: string;
  link?: boolean;
}
interface Manifest {
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  allowScripts?: Record<string, boolean>;
}

const lock = readJson<{ lockfileVersion: number; version?: string; packages: Record<string, LockEntry> }>('package-lock.json');
const manifests: Record<string, Manifest> = {
  '': readJson<Manifest>('package.json'),
  server: readJson<Manifest>(path.join('server', 'package.json')),
  web: readJson<Manifest>(path.join('web', 'package.json')),
};

/** `node_modules/a/node_modules/@s/b` -> `@s/b` */
const nameOf = (key: string): string => key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length);
const installed = Object.entries(lock.packages).filter(([key, entry]) => key !== '' && !entry.link);

describe('install scripts (allowScripts)', () => {
  // an optional package restricted to another platform (fsevents: macOS only) is never installed on Linux or
  // Windows, so no install script of it can run there and the policy has nothing to say about it
  const runs = installed.filter(([, e]) => e.hasInstallScript && !(e.optional && (e.os || e.cpu)));

  it('has an entry for exactly the packages whose install scripts run, pinned to the locked version', () => {
    const wanted = runs.map(([key, e]) => `${nameOf(key)}@${e.version}`).sort();
    expect(Object.keys(manifests[''].allowScripts ?? {}).sort()).toEqual(wanted);
  });

  it('approves them (true): a denial or a name-only entry is not what this repository ships', () => {
    for (const [entry, value] of Object.entries(manifests[''].allowScripts ?? {})) {
      expect(value, entry).toBe(true);
      expect(entry, 'pinned to a version').toMatch(/^(@[^/@]+\/)?[^/@]+@\d+\.\d+\.\d+$/);
    }
  });

  it('the SQLite addon and the bundler are among them (the two the project needs)', () => {
    const names = Object.keys(manifests[''].allowScripts ?? {}).map((e) => e.slice(0, e.lastIndexOf('@')));
    expect(names).toContain('better-sqlite3');
    expect(names).toContain('esbuild');
  });
});

describe('dependency pins', () => {
  const rows = Object.entries(manifests).flatMap(([workspace, manifest]) =>
    Object.entries({ ...manifest.dependencies, ...manifest.devDependencies }).map(([name, range]) => ({ workspace, name, range })),
  );

  it('every dependency of the three manifests is an exact version (no ^, ~, ranges or tags)', () => {
    expect(rows.length).toBeGreaterThan(10);
    for (const { workspace, name, range } of rows) expect(range, `${workspace || 'root'}: ${name}`).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('and the lockfile holds exactly that version for each', () => {
    for (const { workspace, name, range } of rows) {
      // npm puts a dependency in the workspace's own node_modules when it differs from the hoisted copy
      const own = lock.packages[`${workspace ? `${workspace}/` : ''}node_modules/${name}`];
      const entry = own ?? lock.packages[`node_modules/${name}`];
      expect(entry?.version, `${workspace || 'root'}: ${name}`).toBe(range);
    }
  });
});

describe('the product version', () => {
  // The product has ONE version. Tools that read a single workspace (`npm sbom`) want one in every manifest, so the
  // three say the same number; the lockfile records those same fields and must agree, or the next `npm install`
  // rewrites it.
  const declared = Object.entries(manifests).map(([workspace, manifest]) => ({ workspace: workspace || 'root', version: manifest.version }));

  it('is an exact version, written in the root manifest and in both workspaces', () => {
    expect(declared.length).toBe(3);
    for (const { workspace, version } of declared) expect(version, workspace).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('is the same number in all three', () => {
    expect(declared.map((d) => `${d.workspace}=${d.version}`).join(' ')).toBe(declared.map((d) => `${d.workspace}=${manifests[''].version}`).join(' '));
  });

  it('is what the lockfile records at its top, for the root and for each workspace', () => {
    expect(lock.version, 'lockfile top level').toBe(manifests[''].version);
    for (const key of ['', 'server', 'web']) expect(lock.packages[key]?.version, key || 'root').toBe(manifests[''].version);
  });

  it('is the one the app reports (the only content of the update-check ping)', () => {
    const injected = process.env.STATFEED_VERSION;
    delete process.env.STATFEED_VERSION; // a release build injects it; here the app reads the file
    try {
      expect(appVersion()).toBe(manifests[''].version);
    } finally {
      if (injected !== undefined) process.env.STATFEED_VERSION = injected;
    }
  });

  it('the app takes the number from the ROOT manifest: where a workspace says another one, the root wins', () => {
    const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'version-tree-'));
    const injected = process.env.STATFEED_VERSION;
    delete process.env.STATFEED_VERSION;
    try {
      fs.mkdirSync(path.join(tree, 'server', 'src'), { recursive: true });
      fs.writeFileSync(path.join(tree, 'package.json'), JSON.stringify({ version: '1.2.3' }));
      fs.writeFileSync(path.join(tree, 'server', 'package.json'), JSON.stringify({ version: '9.9.9' }));
      expect(appVersion(path.join(tree, 'server', 'src'))).toBe('1.2.3');
    } finally {
      if (injected !== undefined) process.env.STATFEED_VERSION = injected;
      fs.rmSync(tree, { recursive: true, force: true }); // the folder this test made, by its exact path
    }
  });
});

describe('the lockfile', () => {
  it('is lockfile v3', () => {
    expect(lock.lockfileVersion).toBe(3);
  });

  it('points only at the npm registry, each package with a sha512 hash', () => {
    for (const [key, entry] of installed) {
      if (!entry.resolved) continue; // a workspace folder has nothing to download
      expect(entry.resolved, key).toMatch(/^https:\/\/registry\.npmjs\.org\//);
      expect(entry.integrity, key).toMatch(/^sha512-/);
    }
  });
});
