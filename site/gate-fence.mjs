// site/gate-fence.mjs — the fence `node site/build.mjs --deploy` puts around the tape gate. Without the gate in the folder that
// goes up, the recordings' address would be open again, in silence, whatever age the files have. Node only (reads the folder);
// the program itself imports nothing from here.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// What Pages' router reads (_routes.json): the program runs ONLY for these. Besides `/live/*` there are the spellings the static
// layer normalizes into that folder without the router seeing `/live/` in the raw address (measured with `wrangler pages dev`:
// `/%6Cive/…`, `/live%2F…`, `//live/…` were served straight from the folder, past the program). Any address with a percent sign
// is one of those and no page of the site has one. `*` matches any run of characters; none of these rules matches a page.
// The rules were measured on the local emulator's router only; the post-publish canary asks the disguised spellings too.
export const ROUTES = Object.freeze({
  version: 1,
  include: Object.freeze(['/live/*', '/*/live/*', '/*%*']),
  exclude: Object.freeze([]),
});
// The file is compared as TEXT: what wrangler uploads is the raw text, not what a parser makes of it (a duplicated key would pass).
export const ROUTES_TEXT = JSON.stringify(ROUTES);

const fileOk = (dir, rel) => existsSync(join(dir, rel)) && statSync(join(dir, rel)).isFile() && statSync(join(dir, rel)).size > 0;

/**
 * What is missing or wrong in `dir` (the folder that gets published) by looking at the files; empty = nothing wrong.
 * `root` is the folder wrangler is run from (a `functions/` folder there would be a second program).
 */
export function gateFolderProblems(dir, root = join(dir, '..'), { bundled = false } = {}) {
  const problems = [];
  const missing = (rel, what) => problems.push(`${rel} is missing from ${dir} (${what}).`);
  if (!fileOk(dir, '_worker.js')) missing('_worker.js', 'the tape gate: without it recordings are served whatever their age');
  // `bundled`: the deploy folder (site/deploy-out.mjs) holds the gate as ONE self-contained _worker.js; its two sources must NOT be there.
  if (!bundled) for (const rel of ['tape-gate.mjs', 'tape-locks.mjs']) if (!fileOk(dir, rel)) missing(rel, 'the gate imports it');
  if (!fileOk(dir, '_routes.json')) {
    missing('_routes.json', 'without it Pages would run the gate for EVERY request of the site, not just the recordings');
  } else {
    const text = readFileSync(join(dir, '_routes.json'), 'utf8');
    // A byte order mark is whitespace to String.trim() but not to wrangler's JSON reader: it rejects the file ("Invalid _routes.json"),
    // so refuse it here with a clear reason. A CRLF line ending (an editor or git on Windows) is plain whitespace and is fine.
    if (text.startsWith('\uFEFF')) problems.push(`_routes.json in ${dir} starts with a byte order mark: wrangler rejects it. Save it as UTF-8 without BOM.`);
    else if (text.trim() !== ROUTES_TEXT) problems.push(`_routes.json in ${dir} is not the one the tape gate needs (expected exactly the text ${ROUTES_TEXT}).`);
  }
  for (const rel of ['_redirects', '_headers']) if (!fileOk(dir, rel)) missing(rel, 'the site has always shipped it');
  // With a 404.html Pages answers a name that does not exist with that page instead of the home page: the gate and the canary
  // both assume it is not there.
  if (existsSync(join(dir, '404.html'))) problems.push(`404.html exists in ${dir}: it changes what Pages answers for a name that does not exist, and the tape gate and the canary assume it does not.`);
  if (existsSync(join(root, 'functions'))) problems.push(`a functions/ folder exists in ${root}: a second program next to the tape gate. Remove it.`);
  return problems;
}

/**
 * Runs the `_worker.js` IN `dir` over a fake file layer and says what it got wrong; empty = it behaves as the gate. An expired,
 * future or unreadable name has to be a 404 without the layer being asked; a young one has to reach the layer; a failure inside
 * has to be an error.
 */
export async function exerciseGate(dir) {
  const problems = [];
  let worker;
  try {
    worker = (await import(`${pathToFileURL(join(dir, '_worker.js')).href}?fence=${Date.now()}-${Math.random()}`)).default;
    if (!worker || typeof worker.fetch !== 'function') throw new Error('no default export with fetch()');
  } catch (err) {
    return [`_worker.js in ${dir} could not be loaded (${String(err && err.message ? err.message : err)}).`];
  }
  const DAY = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const young = `session-${now - 60_000}.ndjson`;
  const BODY = 'fence-body';
  let asked = 0;
  const layer = {
    fetch: async (req) => {
      asked += 1;
      const path = new URL(req.url).pathname;
      if (path === `/live/${young}`) return new Response(BODY, { status: 200, headers: { 'content-type': 'application/octet-stream' } });
      if (path === '/live/latest.json') return new Response('{"fita":null}', { status: 200, headers: { 'content-type': 'application/json' } });
      return new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    },
  };
  const ask = async (path, env = { ASSETS: layer }, method = 'GET') => {
    asked = 0;
    try {
      const res = await worker.fetch(new Request(`https://fence.test${path}`, { method }), env);
      return { status: res.status, body: await res.text(), asked };
    } catch (err) {
      return { status: 'threw', body: '', asked, err };
    }
  };
  const expectRefusal = async (path, why) => {
    const r = await ask(path);
    if (r.status !== 404 || r.body !== '' || r.asked !== 0) problems.push(`the gate in ${dir} did not refuse ${why} (${path}): got ${r.status}, asked the file layer ${r.asked} time(s).`);
  };
  await expectRefusal(`/live/session-${now - 91 * DAY}.ndjson`, 'a recording older than 90 days');
  await expectRefusal(`/live/session-${now - 90 * DAY}.ndjson`, 'a recording of exactly 90 days');
  await expectRefusal(`/live/session-${now + DAY}.ndjson`, 'an epoch in the future');
  await expectRefusal('/live/tape-a.ndjson', 'a name without a readable epoch');
  await expectRefusal(`/%6Cive/${young}`, 'a disguised spelling of the folder');
  const post = await ask(`/live/${young}`, undefined, 'POST');
  if (post.status !== 404 || post.asked !== 0) problems.push(`the gate in ${dir} did not refuse a POST: got ${post.status}.`);
  const ok = await ask(`/live/${young}`);
  if (ok.status !== 200 || ok.body !== BODY) problems.push(`the gate in ${dir} did not deliver a young recording: got ${ok.status}.`);
  const ptr = await ask('/live/latest.json');
  if (ptr.status !== 200) problems.push(`the gate in ${dir} did not deliver latest.json: got ${ptr.status}.`);
  const nope = await ask('/live/nope');
  if (nope.status !== 404) problems.push(`the gate in ${dir} answered ${nope.status} (expected 404) for an entry that does not exist.`);
  // a young name with no file: the file layer answers the home page with a 200, which is not a recording
  const missingYoung = await ask(`/live/session-${now - 120_000}.ndjson`);
  if (missingYoung.status !== 404) problems.push(`the gate in ${dir} answered ${missingYoung.status} (expected 404) for a young name with no file: the home page leaks through.`);
  const boom = await ask(`/live/${young}`, { ASSETS: { fetch: async () => { throw new Error('x'); } } });
  if (boom.status === 200 || boom.body !== '' || boom.status === 'threw') problems.push(`the gate in ${dir} does not fail closed when something breaks inside (got ${boom.status}).`);
  return problems;
}

/** The `--deploy` refusal text (files, routes and behavior), or null. */
export async function gateFenceError(dir, root, opts = {}) {
  const problems = gateFolderProblems(dir, root, opts);
  if (!problems.some((p) => p.startsWith('_worker.js is missing') || p.startsWith('tape-gate.mjs') || p.startsWith('tape-locks.mjs'))) problems.push(...await exerciseGate(dir));
  return problems.length
    ? `error: refusing to deploy without the tape gate in place:\n${problems.map((p) => `  - ${p}`).join('\n')}\nRestore the files from git (site/_worker.js, site/_routes.json, site/tape-gate.mjs) and run the build again.`
    : null;
}
