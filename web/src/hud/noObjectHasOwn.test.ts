// web/src/hud/noObjectHasOwn.test.ts
// The product declares no minimum OBS version, and the HUD has no error boundary: a function the embedded browser
// lacks, called without detection, blanks the whole screen. `Object.hasOwn` is Chromium 93+, so shipped code uses
// `hasOwnKey` (web/src/hud/maskNames.ts) or `Object.prototype.hasOwnProperty.call` instead.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' || e.name === 'dist' ? [] : sources(p);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

describe('shipped code does not call Object.hasOwn', () => {
  it('web/src and shared have no `Object.hasOwn(` outside tests', () => {
    const offenders = [...sources(path.join(ROOT, 'web', 'src')), ...sources(path.join(ROOT, 'shared'))].filter((f) =>
      /Object\s*\.\s*hasOwn\s*\(/.test(fs.readFileSync(f, 'utf8')),
    );
    expect(
      offenders.map((f) => path.relative(ROOT, f)),
      'Object.hasOwn is Chromium 93+; an older OBS browser would blank the HUD. Use hasOwnKey / Object.prototype.hasOwnProperty.call.',
    ).toEqual([]);
  });
});
