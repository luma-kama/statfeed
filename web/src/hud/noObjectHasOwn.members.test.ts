// web/src/hud/noObjectHasOwn.members.test.ts
// The source guard next door (`noObjectHasOwn.test.ts`) only sees `Object.hasOwn(` — the call, spelled with a dot.
// An alias (`const ho = Object.hasOwn;`), a destructuring (`const { hasOwn } = Object`), a bracket (`Object['hasOwn'](`), a
// `.call`/`.bind`, a `Reflect.get(Object, 'hasOwn')` or a spelled-out key slipped through, and so did the test that removes the
// function (it captures the alias before it swaps the function). `Object.hasOwn` is Chromium 93+; an OBS with an older embedded
// browser blanks the HUD on the first call.
// This guard reads the SYNTAX TREE (so comments and strings that merely talk about it are not mentioned) and refuses ANY
// `hasOwn` used as a member name, a property key, a destructured name or a string, in shipped code (web/src and shared, not
// tests). It cannot see a name built at run time (`Object['has' + 'Own']`); the test next door (hasOwnMissing.test.tsx) runs
// the screens with the function absent for that.
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');

/** The `hasOwn` mentions of a source: line numbers of every way of naming the member. */
export function hasOwnMentions(source: string, fileName = 'x.ts'): number[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines: number[] = [];
  const at = (n: ts.Node) => lines.push(sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1);
  const visit = (n: ts.Node): void => {
    // Object.hasOwn, globalThis.Object.hasOwn.call, anyAlias.hasOwn
    if (ts.isPropertyAccessExpression(n) && n.name.text === 'hasOwn') at(n);
    // Object['hasOwn'], Object[`hasOwn`]
    else if (ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression) && n.argumentExpression.text === 'hasOwn') at(n);
    // const { hasOwn } = Object / const { hasOwn: ho } = Object / function f({ hasOwn }) {}
    else if (ts.isBindingElement(n) && ((n.propertyName && ts.isIdentifier(n.propertyName) && n.propertyName.text === 'hasOwn') || (!n.propertyName && ts.isIdentifier(n.name) && n.name.text === 'hasOwn'))) at(n);
    // Reflect.get(Object, 'hasOwn'), { hasOwn } passed along, Object.getOwnPropertyDescriptor(Object, 'hasOwn')
    else if (ts.isStringLiteralLike(n) && n.text === 'hasOwn' && !(n.parent && ts.isElementAccessExpression(n.parent))) at(n);
    else if (ts.isShorthandPropertyAssignment(n) && n.name.text === 'hasOwn') at(n);
    // ({ hasOwn: ho } = Object): an assignment destructuring is parsed as an object LITERAL with a property named hasOwn
    else if (ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteralLike(n.name)) && n.name.text === 'hasOwn') at(n);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return lines;
}

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' || e.name === 'dist' ? [] : sources(p);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

describe('the scanner sees every way of naming Object.hasOwn', () => {
  const mentioned: [string, string][] = [
    ['the call with a dot', 'export const f = (o: object, k: string) => Object.hasOwn(o, k);'],
    ['spaces around the dot', 'const r = Object\n  .hasOwn(o, k);'],
    ['the call with a bracket and quotes', "const r = (Object as any)['hasOwn'](o, k);"],
    ['a bracket with backticks', 'const r = (Object as any)[`hasOwn`](o, k);'],
    ['an assignment destructuring with a rename', 'let ho: any;\n({ hasOwn: ho } = Object);'],
    ['an assignment destructuring', 'let hasOwn: any;\n({ hasOwn } = Object);'],
    ['an alias at the top of the module', 'const ho = Object.hasOwn;\nexport const f = (o: object, k: string) => ho(o, k);'],
    ['destructured', 'const { hasOwn } = Object;\nexport const f = (o: object, k: string) => hasOwn(o, k);'],
    ['destructured with a rename', 'const { hasOwn: ho } = Object;'],
    ['destructured in a parameter', 'export function f({ hasOwn }: ObjectConstructor) { return hasOwn; }'],
    ['.call', 'const r = Object.hasOwn.call(null, o, k);'],
    ['.bind', 'const ho = Object.hasOwn.bind(Object);'],
    ['through globalThis', 'const r = globalThis.Object.hasOwn(o, k);'],
    ['Reflect.get with the name as a string', "const ho = Reflect.get(Object, 'hasOwn');"],
    ['the name as a key of a descriptor lookup', "Object.getOwnPropertyDescriptor(Object, 'hasOwn');"],
    ['an alias of Object', 'const O = Object;\nconst r = O.hasOwn(o, k);'],
    ['a shorthand property', 'const { hasOwn } = Object;\nconst api = { hasOwn };'],
  ];
  it.each(mentioned)('refuses: %s', (_name, src) => {
    expect(hasOwnMentions(src).length).toBeGreaterThan(0);
  });

  const fine: [string, string][] = [
    ['a line comment', '// Object.hasOwn is Chromium 93+\nconst a = 1;'],
    ['a block comment', '/* const ho = Object.hasOwn; */\nconst a = 1;'],
    ['a doc comment', '/** `Object.hasOwn(` is not used */\nexport const a = 1;'],
    ['hasOwnProperty, the old way', 'const r = Object.prototype.hasOwnProperty.call(o, k);'],
    ['a text that only contains the word', "const t = 'Object.hasOwn is not here';"],
    ['an identifier of another name', 'const hasOwnKey = (m: object, k: string) => Object.prototype.hasOwnProperty.call(m, k);'],
  ];
  it.each(fine)('lets through: %s', (_name, src) => {
    expect(hasOwnMentions(src)).toEqual([]);
  });
});

describe('shipped code does not name Object.hasOwn in any form', () => {
  it('web/src and shared (outside tests) have no mention', () => {
    const files = [...sources(path.join(ROOT, 'web', 'src')), ...sources(path.join(ROOT, 'shared'))];
    expect(files.length).toBeGreaterThan(100);
    const offenders = files.flatMap((f) => hasOwnMentions(fs.readFileSync(f, 'utf8'), f).map((line) => `${path.relative(ROOT, f)}:${line}`));
    expect(offenders, 'Object.hasOwn is Chromium 93+; an older OBS browser would blank the HUD. Use hasOwnKey / Object.prototype.hasOwnProperty.call.').toEqual([]);
  });
});
