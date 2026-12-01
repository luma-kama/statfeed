// site/build.test.mjs — validates the build output. Run: node site/build.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, mkdtempSync, rmSync, utimesSync, statSync, cpSync, symlinkSync, lstatSync, realpathSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LANGS, PAGES, EN_ONLY_PAGES, checkParity } from './src/langs.mjs';

const SITE = dirname(fileURLToPath(import.meta.url));

// CLEAN EXIT ON EVERY PATH. This file seeds garbage into tracked outputs (sitemap.xml,
// latest.json) and rewrites live-preview.html over fixtures; it also makes temporary folders. A failing assertion or a SIGINT used
// to leave tracked files dirty and `statfeed-site-live-*` in the tmp. Snapshot those outputs before the first build and put the
// bytes back ONLY when the exit is NOT clean (exit code != 0, or a signal): on the green path what the last build of this file
// wrote stands, exactly as before — a restore there would silently revert a merge/checkout/`--deploy` done in another terminal
// during the run, and would leave the tracked derivatives stale next to freshly built pages after a source change. A SIGKILL
// leaves garbage behind (nothing can catch it) but the next run rewrites everything, as it always did.
// Temporary folders are removed on every exit. Not covered: SIGKILL, and `site/app/` (derived and gitignored; the build clears it
// before every copy). A signal sent only to THIS process while it is inside a synchronous spawn is seen when the spawn returns
// (`spawnChecked` below, for a child killed by the signal) or at the next top-level `await tick()` between sections.
// Never snapshotted: site/live/ (no build here writes to it; every build has its own STATFEED_SITE_LIVE_DIR).
const TEMPS = [];
const mk = (prefix) => { const d = mkdtempSync(join(tmpdir(), prefix)); TEMPS.push(d); return d; };
const SNAPSHOT = ['sitemap.xml', 'latest.json', 'robots.txt', 'live-preview.html']
  .map((rel) => [join(SITE, rel), existsSync(join(SITE, rel)) ? readFileSync(join(SITE, rel)) : null]);
// Known and accepted: on a non-zero exit this handler rewrites up to four TRACKED files from the snapshot above. The window is the
// ~100 ms between the snapshot and the exit, and it only matters if another build runs in the SAME checkout meanwhile.
// server/test/sync-spawn-timeouts.test.ts runs this file with a 1 ms child limit to prove the wrapper below (it exits 1 on purpose), so
// the handler runs on every `npm test` of the server; that is why the window is written down here.
process.on('exit', (code) => {
  if (code !== 0) {
    for (const [file, bytes] of SNAPSHOT) {
      try { if (bytes && !readFileSync(file).equals(bytes)) writeFileSync(file, bytes); } catch { /* best effort on the way out */ }
    }
  }
  for (const d of TEMPS) rmSync(d, { recursive: true, force: true, maxRetries: 3 });
});
const SIGNALS = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 }; // 128 + signal number
for (const [sig, code] of Object.entries(SIGNALS)) process.on(sig, () => process.exit(code));
// every spawn goes through here: a child killed by a signal (Ctrl+C reaches the whole foreground group) ends this run too.
// A synchronous wait has no time limit unless it carries one, and this file is plain `node` - no test runner to give up on a child that
// never ends - so a stuck build would be a CI step that sits there for hours with no log (sync-spawn-timeouts.test.ts keeps it so).
// A normal child here takes a few seconds; the limit only turns "never" into a named failure.
// (STATFEED_TEST_CHILD_LIMIT_MS only exists so that server/test/sync-spawn-timeouts.test.ts can prove this wrapper by giving it 1 ms.)
const CHILD_LIMIT_MS = Number(process.env.STATFEED_TEST_CHILD_LIMIT_MS) || 180_000;
const spawnChecked = (command, args, options = {}) => {
  // the options come FIRST: a caller cannot turn the limit off (a spread after the key could put it back to nothing)
  const r = spawnSync(command, args, { ...options, timeout: CHILD_LIMIT_MS, killSignal: 'SIGKILL' });
  if (r.error?.code === 'ETIMEDOUT') {
    console.error(`a child did not end within ${CHILD_LIMIT_MS / 1000} s and was killed: ${command} ${args.join(' ')}`);
    process.exit(1);
  }
  if (r.signal) process.exit(SIGNALS[r.signal] ?? 128 + 2);
  return r;
};
const tick = () => new Promise((resolve) => setImmediate(resolve)); // lets a pending signal handler run

// Every tape in this file is named like the recorder names it (`session-<epoch>.ndjson`) with the epoch taken from THIS test's
// clock, never a fixed one: lock 6 refuses a tape 90 days old by the epoch in its name, and a fixed epoch would turn the suite
// red the day it expires. `tapeAt(k)` = k minutes before the start of the run (larger k = older tape).
const NOW0 = Date.now();
const MIN = 60_000;
const DAY_MS = 24 * 60 * MIN;
const tapeAt = (minutesAgo) => `session-${NOW0 - minutesAgo * MIN}.ndjson`;
const epochOf = (name) => Number(name.match(/^session-(\d+)\.ndjson$/)[1]);
// The ZERO state of the public pointer: no tape that every lock accepts. The iframe asks the HUD for the showcase (no `fita=`,
// no `me=`), and latest.json says so instead of naming a recording.
const ZERO_LATEST = { fita: null };
const ZERO_SRC = 'src="/app/hud?vitrine=loop"';
// the iframe's own src (the template's comments talk about `?fita=` too, so a whole-page search proves nothing)
const iframeSrc = (html) => html.match(/<iframe id="live-frame" src="([^"]*)"/)?.[1] ?? assert.fail('iframe#live-frame not found in live-preview.html');

// EVERY build this file runs reads a temporary STATFEED_SITE_LIVE_DIR, never the checkout's site/live/: that folder holds the
// author's recording between deploys (gitignored) and a build over it relabels it and rewrites the tracked pointer. `liveVazia` is
// an empty folder (the zero state, which is also what the tracked site/live-preview.html says); `liveComFita` holds one valid tape.
const liveVazia = mk('statfeed-site-live-vazia-');
// Every `--deploy` this file runs assembles the folder to upload (site/deploy-out.mjs). Left alone it would be <repo>/dist/site, and a
// run over a FAKE web/dist would leave that folder behind for someone to upload: every child gets its own throwaway folder instead.
// (A child that is not under the test opt-in is refused for it, which these cases never reach: the older guards fire first.)
const deployOutDefault = mk('statfeed-site-out-');
process.env.STATFEED_SITE_OUT = deployOutDefault;
const liveComFita = mk('statfeed-site-live-fita-');

// 1c. Same WEB_DIST as build.mjs — comes before everything because 1d and §4c depend on it. §4c
// can only require site/app/ when the bundle is obtainable: the root's `npm test` (and ci.yml)
// runs BEFORE `npm run build`, and site/app/ is no longer versioned — requiring the artifact
// there would break CI on the first push for lack of a file git legitimately no longer has. The
// deploy guard lives in build.mjs --deploy (1b).
const WEB_DIST = process.env.STATFEED_WEB_DIST || join(SITE, '..', 'web', 'dist');
const TEM_BUNDLE = existsSync(join(WEB_DIST, 'index.html'));
if (!TEM_BUNDLE) {
  console.warn('warning: web/dist missing — §4c (site/app) skipped; the deploy guard is build.mjs --deploy');
}

// 1d. The COPY itself, with a fake web/dist (§4c alone proves nothing: section 1 just ran the
// build and recreated site/app/). Here the bundle is controlled: an index that references
// /assets/FAKE-abc.js and nothing else. Proves three things at once — the index gets rewritten to
// /app/assets/, the asset travels along with it, and site/app/assets does NOT keep an orphan from
// the previous copy (the build cleans up before copying).
const fakeDist = mk('rlstats-fake-dist-');
mkdirSync(join(fakeDist, 'assets'));
writeFileSync(join(fakeDist, 'index.html'), '<script src="/assets/FAKE-abc.js"></script>\n');
writeFileSync(join(fakeDist, 'assets', 'FAKE-abc.js'), '');
// SEEDS the orphan: on a clean checkout site/app/ doesn't even exist, cpSync creates it from
// scratch and the deepEqual below would pass even without the rmSync — an empty ruler. With the
// seed, it fails in EVERY state.
mkdirSync(join(SITE, 'app', 'assets'), { recursive: true });
writeFileSync(join(SITE, 'app', 'assets', 'ORFAO-do-build-anterior.js'), '');
// The `--deploy` below runs over an ISOLATED site/live/ (STATFEED_SITE_LIVE_DIR) holding one VALID tape — the shape the
// gate writes today — instead of whatever sits in the real folder: the checkout the author deploys from keeps the author's
// real tape there between deploys (gitignored), and lock 4b rightly refuses one recorded before the field table. Testing
// against the real folder would make this suite depend on it. The name follows the real recorder's (`session-<epoch>.ndjson`) with the
// epoch taken from THIS test's clock, never a fixed one.
const liveIsolada = mk('statfeed-site-live-1d-');
const escreverFitaBoa = (dir, nome) => writeFileSync(join(dir, nome), [
  { type: 'status', phase: 'match', newMatch: true },
  { type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false, lastGoal: null, matchGoals: [],
    players: [{ primaryId: 'Steam|me|0', name: 'You', team: 0, rating: 6.5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: 33, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {} }] },
].map((msg) => `${JSON.stringify({ dt: 0, msg })}\n`).join(''));
escreverFitaBoa(liveIsolada, `session-${Date.now()}.ndjson`);
escreverFitaBoa(liveComFita, `session-${Date.now()}.ndjson`);
try {
  const fake = spawnChecked(process.execPath, [join(SITE, 'build.mjs'), '--deploy'], {
    encoding: 'utf8',
    env: { ...process.env, STATFEED_WEB_DIST: fakeDist, STATFEED_WEB_DIST_TESTE: '1', STATFEED_SITE_LIVE_DIR: liveIsolada },
  });
  assert.equal(fake.status, 0, `build.mjs --deploy with web/dist present should exit 0:\n${fake.stderr}`);
  assert.match(readFileSync(join(SITE, 'app', 'index.html'), 'utf8'), /src="\/app\/assets\/FAKE-abc\.js"/,
    'site/app/index.html: the bundle\'s /assets/ had to become /app/assets/');
  assert.ok(existsSync(join(SITE, 'app', 'assets', 'FAKE-abc.js')), 'site/app/assets/FAKE-abc.js was not copied');
  assert.deepEqual(readdirSync(join(SITE, 'app', 'assets')), ['FAKE-abc.js'],
    'site/app/assets was left with an orphan from the previous copy — the build has to clear site/app/ before copying');

  // 1e. Seam GUARD: the same fake bundle above, WITHOUT the explicit opt-in,
  // is an ERROR under --deploy. Without the guard, a `--deploy` with STATFEED_WEB_DIST inherited
  // from the shell would publish a bundle that isn't the checkout's web/dist. The guard fires BEFORE any write, so this case
  // doesn't dirty anything for the rest of the suite.
  const semOptIn = spawnChecked(process.execPath, [join(SITE, 'build.mjs'), '--deploy'], {
    encoding: 'utf8',
    env: { ...process.env, STATFEED_WEB_DIST: fakeDist, STATFEED_WEB_DIST_TESTE: '', STATFEED_SITE_LIVE_DIR: liveVazia },
  });
  assert.notEqual(semOptIn.status, 0,
    `--deploy with STATFEED_WEB_DIST and WITHOUT opt-in had to exit != 0 (stdout: ${semOptIn.stdout})`);
  assert.match(semOptIn.stderr, /STATFEED_WEB_DIST_TESTE/,
    `--deploy without opt-in: the error has to cite the opt-in env -> ${semOptIn.stderr}`);
  assert.match(semOptIn.stderr, /build\.test\.mjs/,
    `--deploy without opt-in: the error has to say the seam is test-only -> ${semOptIn.stderr}`);

  // 1f. bundle OLDER than web/src: --deploy has to fail citing the staleness.
  // utimes on the fake bundle's index (year 2000) — no file in web/src is that old.
  const velho = new Date('2000-01-01T00:00:00Z');
  utimesSync(join(fakeDist, 'index.html'), velho, velho);
  // SEEDS garbage into sitemap.xml (same pattern as the --deploy-without-a-bundle case below): sitemap.xml is versioned and already
  // exists in the checkout, so an existsSync alone would pass even if the build crashed BEFORE
  // writing it — an empty ruler. Only by overwriting it with something that isn't valid XML does
  // regenerating it in the SAME run prove anything.
  writeFileSync(join(SITE, 'sitemap.xml'), 'LIXO-DO-RUN-ANTERIOR (nao e xml)\n');
  const bundleVelho = spawnChecked(process.execPath, [join(SITE, 'build.mjs'), '--deploy'], {
    encoding: 'utf8', env: { ...process.env, STATFEED_WEB_DIST: fakeDist, STATFEED_WEB_DIST_TESTE: '1', STATFEED_SITE_LIVE_DIR: liveIsolada },
  });
  assert.notEqual(bundleVelho.status, 0, `--deploy with web/dist older than web/src had to exit != 0 (stdout: ${bundleVelho.stdout})`);
  assert.match(bundleVelho.stderr, /is older than web\/src/, `--deploy: the error has to mention staleness -> ${bundleVelho.stderr}`);
  assert.match(readFileSync(join(SITE, 'sitemap.xml'), 'utf8'), /<urlset/,
    'even when failing on staleness, sitemap.xml has to be regenerated in the SAME run (deferred-error pattern)');
} finally {
  rmSync(fakeDist, { recursive: true, force: true, maxRetries: 3 });
  rmSync(liveIsolada, { recursive: true, force: true, maxRetries: 3 });
  // without a real web/dist, section 1 below does NOT restore the real bundle (nor clear the
  // seed) — don't leave a fake bundle or a planted orphan on disk, even if an assertion above blows up.
  if (!TEM_BUNDLE) rmSync(join(SITE, 'app'), { recursive: true, force: true, maxRetries: 3 });
}

await tick();
// 1. build runs clean
const run = spawnChecked(process.execPath, [join(SITE, 'build.mjs')], { encoding: 'utf8', env: { ...process.env, STATFEED_SITE_LIVE_DIR: liveVazia } });
assert.equal(run.status, 0, `build failed:\n${run.stderr}`);

// 1b. site/app/ is a DERIVED ARTIFACT (gitignored): the HUD bundle never comes from the
// checkout, only from `npm run build -w web`. Publishing without it serves /app with a 404 — so
// `--deploy` without web/dist is an ERROR (exit 1), while the normal build just warns (otherwise
// section 1 above and the gate would break). STATFEED_WEB_DIST points at a folder that doesn't
// exist: it's the clean checkout, without touching web/dist.
const semBundle = (args, env = {}) => spawnChecked(process.execPath, [join(SITE, 'build.mjs'), ...args], {
  encoding: 'utf8',
  env: {
    ...process.env,
    STATFEED_WEB_DIST: join(SITE, 'web-dist-que-nao-existe'),
    STATFEED_WEB_DIST_TESTE: '', // the seam under --deploy only passes with the explicit opt-in (1e)
    STATFEED_SITE_LIVE_DIR: liveVazia, // never the checkout's site/live/ (the author's recording lives there)
    ...env,
  },
});

// Old-name ALARM: the seam used to be called RLSTATS_WEB_DIST and has no fallback —
// silently ignoring it would let a `--deploy` publish a bundle that isn't the checkout's. Runs
// WITHOUT --deploy on purpose: that's the path that normally exits 0 and rewrites everything, so
// the seeded garbage still being there is proof the alarm cut in before ANY write (it's the top
// of build.mjs, above the seam guards). The seeded garbage is `site/latest.json`.
const LIXO_ALARME = 'LIXO-DO-ALARME (nao e json)\n';
writeFileSync(join(SITE, 'latest.json'), LIXO_ALARME);
const nomeVelho = semBundle([], { RLSTATS_WEB_DIST: join(SITE, 'web-dist-que-nao-existe') });
assert.notEqual(nomeVelho.status, 0,
  `build.mjs with RLSTATS_WEB_DIST had to exit != 0 (stdout: ${nomeVelho.stdout})`);
assert.match(nomeVelho.stderr, /RLSTATS_WEB_DIST/,
  `the alarm has to NAME the variable it found -> ${nomeVelho.stderr}`);
assert.match(nomeVelho.stderr, /STATFEED_WEB_DIST/,
  `the alarm has to point at the replacement -> ${nomeVelho.stderr}`);
assert.equal(readFileSync(join(SITE, 'latest.json'), 'utf8'), LIXO_ALARME,
  'the alarm let the build write: site/latest.json was regenerated');

// Lowercase old name: a lowercase `rlstats_web_dist` must trip the alarm too. On Windows env reads are
// case-INSENSITIVE but `Object.keys()` returns the original casing, so an
// uppercase-only `startsWith` would let it slip through silently. Same
// ruler as the case above: seeded garbage that has to survive.
writeFileSync(join(SITE, 'latest.json'), LIXO_ALARME);
const nomeVelhoMinusculo = semBundle([], { rlstats_web_dist: join(SITE, 'web-dist-que-nao-existe') });
assert.notEqual(nomeVelhoMinusculo.status, 0,
  `build.mjs with rlstats_web_dist (lowercase) had to exit != 0 (stdout: ${nomeVelhoMinusculo.stdout})`);
assert.match(nomeVelhoMinusculo.stderr, /rlstats_web_dist/,
  `the alarm has to NAME the casing it found -> ${nomeVelhoMinusculo.stderr}`);
assert.match(nomeVelhoMinusculo.stderr, /STATFEED_WEB_DIST/,
  `the alarm has to point at the UPPERCASE replacement -> ${nomeVelhoMinusculo.stderr}`);
assert.equal(readFileSync(join(SITE, 'latest.json'), 'utf8'), LIXO_ALARME,
  'the lowercase alarm let the build write: site/latest.json was regenerated');

// --deploy without a bundle FAILS, but only AFTER regenerating ALL the
// derived files — exiting at the `existsSync` would leave site/live/latest.json,
// site/latest.json, sitemap.xml and robots.txt from the PREVIOUS run in the checkout, mixed with
// the i18n pages the run had just written. Dirtying both files beforehand proves the deferral in
// any state (a ruler that actually fails: without the seed they'd already be valid from section
// 1's build and the case would measure nothing). site/latest.json is build.mjs's LAST write:
// valid = the whole tail ran.
const LIXO = 'LIXO-DO-RUN-ANTERIOR (nao e json)\n';
writeFileSync(join(liveComFita, 'latest.json'), LIXO);
writeFileSync(join(SITE, 'latest.json'), LIXO);
const comDeploy = semBundle(['--deploy'], { STATFEED_WEB_DIST_TESTE: '1', STATFEED_SITE_LIVE_DIR: liveComFita });
assert.notEqual(comDeploy.status, 0, 'build.mjs --deploy without web/dist had to exit != 0');
assert.match(comDeploy.stderr, /npm run build -w web/,
  `--deploy: the error has to cite the web build -> ${comDeploy.stderr}`);
{
  const liveTxt = readFileSync(join(liveComFita, 'latest.json'), 'utf8');
  const latestTxt = readFileSync(join(SITE, 'latest.json'), 'utf8');
  assert.doesNotThrow(() => JSON.parse(liveTxt),
    `site/live/latest.json (isolated copy) was left with the garbage: --deploy exited before regenerating -> ${liveTxt.slice(0, 60)}`);
  assert.doesNotThrow(() => JSON.parse(latestTxt),
    `site/latest.json was left with the garbage: --deploy exited before regenerating -> ${latestTxt.slice(0, 60)}`);
  assert.ok(String(JSON.parse(liveTxt).fita).startsWith('/live/'),
    `site/live/latest.json: invalid "fita" after --deploy -> ${liveTxt}`);
  assert.equal(
    JSON.parse(latestTxt).version,
    JSON.parse(readFileSync(join(SITE, '..', 'package.json'), 'utf8')).version,
    'site/latest.json: version does not match the root package.json after --deploy',
  );
}
const semDeploy = semBundle([]);
assert.equal(semDeploy.status, 0,
  // without --deploy the seam stays FREE (no opt-in, see semBundle's STATFEED_WEB_DIST_TESTE:''):
  // the 1e guard belongs to publishing, not to the dev build.
  `build.mjs without --deploy and without web/dist had to exit 0 (warning only) -> ${semDeploy.stderr}`);

await tick();
// 2. only validates languages whose dictionary exists
const i18nFiles = readdirSync(join(SITE, 'src', 'i18n'));
const present = LANGS.filter((l) => i18nFiles.includes(`${l.code}.mjs`));
assert.ok(present.some((l) => l.code === 'en'), 'en.mjs is required');

// 3. key parity with en
const enDict = (await import(`./src/i18n/en.mjs`)).default;
const enKeys = Object.keys(enDict).sort();
for (const l of present) {
  const d = (await import(`./src/i18n/${l.code}.mjs`)).default;
  assert.deepEqual(Object.keys(d).sort(), enKeys, `${l.code} keys != en`);
}

// 3a. The "live" section of the Privacy page and the live page say what the product does TODAY. The phrases below were true once and
// are not any more (HUD "unfiltered", IDs "dropped entirely", "no setting", a promised date on the badge, "seconds", a tested inbox,
// a real match that may be the EXAMPLE demo, an author copy "untouched", "nothing about earlier matches", ...). A phrase listed
// here coming back is a regression in a public legal text: fix the TEXT, never this list. One list per language, because each
// dictionary says it its own way. The comparison ignores case, whitespace and HTML entities/tags (see normalizeText).
// The guard is the block between the two markers: plain functions, no side effects, so a throwaway script can run it over any
// dictionary (for instance one from another checkout) and show that it rejects the old text.
// BEGIN LIVE_TEXT_GUARD
const OLD_CLAIMS = {
  // 'kept for 90 days and then dropped' is listed because `privacy.live.note` carries the sentence about a recording being left out when
  // the site is updated: a change that swaps that key back to this sentence must delete this single entry in the same change; the header rule stays intact.
  en: ['unfiltered', 'no setting that turns one on', 'dropped entirely', 'kept for 90 days and then dropped', 'takes seconds', 'takes only seconds', 'stamped with the date', 'answers within 72 hours',
    'nothing there is touched', 'nothing about earlier matches', 'one file per session', 'no server to send anything to', 'besides being shown on this page', 'one person reads that inbox', '(steam, epic)',
    'nothing on the page links', 'time of day', 'from the day they were played', "it's one file per recording"],
  de: ['ungefiltert', 'keine Einstellung, die eine einschaltet', 'komplett verworfen', 'dann gelöscht', 'dauert also Sekunden', 'mit dem Datum versehen', 'und antwortet innerhalb von 72 Stunden'],
  es: ['sin filtrar', 'ni un ajuste que active una', 'se descartan por completo', 'luego se eliminan', 'toma segundos', 'con la fecha en que se jugó', 'y responde dentro de 72 horas'],
  fr: ['sans filtre', 'aucun réglage pour en activer une', 'entièrement supprimés', 'puis supprimés', 'prend quelques secondes', 'datée du jour où', 'et répond sous 72 heures'],
  it: ['senza filtri', 'nessuna impostazione che ne attivi una', 'scartati del tutto', 'poi eliminate', 'richiede pochi secondi', 'con la data in cui è stata giocata', 'e risponde entro 72 ore'],
  'pt-BR': ['sem filtro', 'não tem configuração que ligue um', 'descartados inteiros', 'depois somem', 'leva segundos', 'com a data em que foi jogada', 'e responde em até 72 horas'],
  ru: ['без фильтров', 'нет настройки, которая бы её включала', 'полностью отбрасываются', 'а затем удаляются', 'занимает секунды', 'с датой, когда она была сыграна', 'и отвечает в течение 72 часов'],
  ja: ['フィルターなし', 'それをオンにする設定もなく', '完全に破棄', '削除されます', '数秒しかかかりません', '日付が刻印', '72時間以内に返信します'],
  zh: ['未经过滤', '没有能打开这种功能的设置', '完全丢弃', '然后被删除', '只需要几秒钟', '标注了打的日期', '会在 72 小时内回复'],
  he: ['ללא סינון', 'אין הגדרה שמפעילה אחת', 'נמחקים לגמרי', 'ולאחר מכן נמחקות', 'לוקחת שניות', 'מתוארך ליום', 'ועונה תוך 72 שעות'],
  ar: ['بلا تصفية', 'ولا إعدادًا يُفعّل واحدة', 'تُحذَف معرّفات منصّاتهم بالكامل', 'ثم تُحذَف', 'تستغرق إزالة واحد ثوانٍ', 'مختومة بتاريخ', 'ويردّ خلال 72 ساعة'],
};
// The text may speak of deleting in ONE way only: the sanctioned sentence of `privacy.live.note` ("the original recording ... is never
// deleted by the site"). Per language: SANCTIONED is that sentence; it is cut out of the normalized text, and any "delete/erase/wipe"
// stem left over is a violation, wherever it sits (a search for negation words fails open: "never" inside "whenever", "not" inside
// "nothing", "ne " inside "une "). Taking a copy off the site is NOT deleting, so "remove" is not in the stems. The stems are written
// lowercase, with the diacritics a language uses and, where a writer may omit them, a second form without (the normalization
// strips soft hyphens, zero-width characters and Arabic marks, not accents), and are matched as substrings, on purpose: a false alarm is fixed by
// rewording the text, a miss is a public false claim.
const DELETION = {
  en: { sanctioned: 'is never deleted by the site', stems: ['delet', 'eras', 'wip', 'purg', 'destroy', 'destruct', 'scrub', 'shred', 'obliterat', 'vanish', 'disappear', 'discard'] },
  de: { sanctioned: 'wird von der website nie gelöscht', stems: ['lösch', 'vernicht', 'tilg', 'zerstör', 'entsorg'] },
  es: { sanctioned: 'el sitio nunca la borra', stems: ['borr', 'elimin', 'destru', 'suprim', 'borra'] },
  fr: { sanctioned: "n'est jamais supprimé par le site", stems: ['supprim', 'effac', 'détrui', 'detrui', 'éradiqu', 'purg'] },
  it: { sanctioned: 'non viene mai eliminata dal sito', stems: ['elimin', 'cancell', 'distrugg', 'azzer'] },
  'pt-BR': { sanctioned: 'nunca é apagada pelo site', stems: ['apag', 'exclu', 'delet', 'elimin', 'destru', 'somem'] },
  ru: { sanctioned: 'никогда не удаляется сайтом', stems: ['удал', 'стёр', 'стер', 'стира', 'уничтож', 'сотр'] },
  ja: { sanctioned: 'サイトによって削除されることはありません', stems: ['削除', '消去', '消され', '消さ', '消える', '消し', '破棄', '抹消', '廃棄', '消え', '消滅'] },
  zh: { sanctioned: '网站绝不会删除它', stems: ['删', '删除', '删掉', '清除', '销毁', '抹去', '抹除', '清空', '擦除', '擦掉', '消除'] },
  he: { sanctioned: 'האתר לעולם לא מוחק אותה', stems: ['מחק', 'מחוק', 'מוחק', 'מחיק', 'השמד', 'יושמד', 'שמד'] },
  ar: { sanctioned: 'ولا يحذفه الموقع أبدا', stems: ['حذف', 'تحذف', 'محذوف', 'مسح', 'تمح', 'محو', 'اتلاف', 'تتلف', 'يمح', 'ممسوح'] },
};
// Arabic: harakat, shadda and tatweel are stripped, hamza forms and alef maqsura are unified, so the stems match however the text is typed.
const ENTITIES = { '&mdash;': '—', '&nbsp;': ' ', '&laquo;': '«', '&raquo;': '»', '&bdquo;': '„', '&ldquo;': '“', '&rdquo;': '”', '&amp;': '&', '&quot;': '"', '&rsquo;': '’', '&lsquo;': '‘', '&shy;': '' };
const normalizeText = (s) => s
  .replace(/<\/?[a-z][^>]*>/gi, '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&[a-z]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? e)
  .replace(/[\u00AD\u200B-\u200D\u064B-\u0652\u0670\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي')
  .normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
// every dictionary key of the Privacy section that a promise lives in; `privacy.live.note` is the one that may carry the 90 days
const LIVE_SECTION_KEYS = ['privacy.hero.lede', 'privacy.live.p1', 'privacy.live.p2', 'privacy.live.p3', 'privacy.live.p4', 'privacy.live.p5', 'privacy.live.note', 'privacy.questions.contact', 'privacy.language.note', 'privacy.changed.note'];
// returns the list of violations of one dictionary ([] = clean); `code` picks the language's lists. Each message starts with the
// rule that fired: [old-claim], [deletion-stem], [ninety-days] or [missing].
function liveTextViolations(d, code) {
  const out = [];
  const { sanctioned, stems } = DELETION[code];
  const cut = normalizeText(sanctioned);
  for (const k of LIVE_SECTION_KEYS) {
    if (typeof d[k] !== 'string') { out.push(`[missing] ${k}`); continue; }
    const text = normalizeText(d[k]);
    for (const old of OLD_CLAIMS[code]) if (text.includes(normalizeText(old))) out.push(`[old-claim] ${k}: the old claim came back -> "${old}"`);
    for (const clause of text.split(cut).join(' ').split(/[.;:!?؛؟。；：！？]/)) {
      const hit = stems.find((st) => clause.includes(normalizeText(st)));
      if (hit) out.push(`[deletion-stem] ${k}: "${hit}" outside the sanctioned sentence -> "${clause.trim()}"`);
    }
  }
  // the 90 days live in ONE key (`privacy.live.note`): a change to what the page says about them is made in that key alone.
  // No other `privacy.*` key may repeat the number, or a change would leave a stale copy. (No key has an exception today;
  // a legitimate 90 elsewhere would need a named exception here, with the reason.)
  if (typeof d['privacy.live.note'] === 'string' && !d['privacy.live.note'].includes('90')) out.push('[ninety-days] privacy.live.note must carry the 90 days');
  for (const k of Object.keys(d).filter((x) => x.startsWith('privacy.') && x !== 'privacy.live.note')) if (typeof d[k] === 'string' && d[k].includes('90')) out.push(`[ninety-days] ${k}: repeats the 90 days; they live only in privacy.live.note`);
  return out;
}
// END LIVE_TEXT_GUARD
// the name of "English" in each language: the language clause has to say WHICH version prevails
const ENGLISH_WORD = { en: 'English', de: 'englisch', es: 'inglés', fr: 'anglais', it: 'inglese', 'pt-BR': 'inglês', ru: 'английск', ja: '英語', zh: '英文', he: 'אנגלית', ar: 'الإنجليزية' };
for (const l of present) {
  const d = (await import(`./src/i18n/${l.code}.mjs`)).default;
  assert.ok(OLD_CLAIMS[l.code], `${l.code}: add the language to OLD_CLAIMS`);
  assert.ok(DELETION[l.code], `${l.code}: add the language to DELETION`);
  assert.ok(ENGLISH_WORD[l.code], `${l.code}: add the language to ENGLISH_WORD`);
  assert.deepEqual(liveTextViolations(d, l.code), [], `${l.code}: the live section of the Privacy page broke the guard`);
  // the language clause: ONE key, in all 11, that names the English version as the one that prevails
  assert.ok(d['privacy.language.note'].includes(ENGLISH_WORD[l.code]), `${l.code}: privacy.language.note must name the English version`);
}
// the guard itself, on fixtures: case, entities, whitespace and a wider list of "delete" words are what a plain comparison would miss
{
  const clean = (code) => ({ ...Object.fromEntries(LIVE_SECTION_KEYS.map((k) => [k, 'Fine.'])), 'privacy.live.note': `90. ${DELETION[code].sanctioned}.` });
  const withNote = (code, note) => ({ ...clean(code), 'privacy.live.note': note });
  const rules = (v) => [...new Set(v.map((x) => x.match(/^\[([a-z-]+)\]/)?.[1]))];
  for (const l of present) {
    assert.deepEqual(liveTextViolations(clean(l.code), l.code), [], `${l.code}: guard fixture: the sanctioned sentence alone is clean`);
    // the table is alive in every language: the sanctioned sentence itself holds a stem (so a cut that leaves a stem is meaningful)
    assert.ok(DELETION[l.code].stems.some((st) => normalizeText(DELETION[l.code].sanctioned).includes(normalizeText(st))), `${l.code}: DELETION stems must match the language's own sanctioned sentence`);
  }
  // an AFFIRMATIVE claim of deletion per language: each one has to fire the deletion rule, and only it
  const AFFIRMATIVE = {
    en: ['Recordings older than 90 days are deleted whenever the site is updated.', 'Recordings older than 90 days are deleted and nothing of them stays online.', 'Recordings are wiped after 90 days.', 'Recordings vanish after 90 days.'],
    fr: ['Une copie de plus de 90 jours est supprimée.'],
    zh: ['超过 90 天的录像会被删除，不再提供。', '超过 90 天的录像会被删。'],
    es: ['A los 90 días cada uno se borra.'],
    'pt-BR': ['As gravações com mais de 90 dias são eliminadas do site.'],
    ru: ['Записи старше 90 дней стёрты.'],
    he: ['הקלטות בנות יותר מ-90 יום יימחקו.', 'האתר נוהג למחוק הקלטות אחרי 90 יום.', 'הקלטות ישנות מחוקות אחרי 90 יום.'],
    ar: ['تُمحى التسجيلات بعد 90 يومًا.', 'يُمحى التسجيل بعد 90 يومًا.'],
    ja: ['90日を超えた録画は消されます。', '90日を超えた録画は消えます。'],
    de: ['Aufnahmen, die älter als 90 Tage sind, werden gelöscht.'],
    it: ['Le registrazioni di più di 90 giorni vengono cancellate.'],
  };
  for (const [code, sentences] of Object.entries(AFFIRMATIVE)) {
    for (const sentence of sentences) assert.deepEqual(rules(liveTextViolations(withNote(code, sentence), code)), ['deletion-stem'], `${code}: "${sentence}" must fire the deletion-stem rule (and only it)`);
  }
  // controls: the sanctioned negative sentence passes (also with entities and odd spacing), the plain affirmative one fails
  assert.deepEqual(liveTextViolations(withNote('en', 'Older than 90 days: left out. The original recording is never deleted by the site.'), 'en'), [], 'control: the sanctioned sentence passes');
  assert.deepEqual(liveTextViolations(withNote('en', 'The original recording  is never&nbsp;deleted by the&#32;site.&#32;90'), 'en'), [], 'control: the sanctioned sentence passes through entities and spacing');
  assert.deepEqual(rules(liveTextViolations(withNote('en', 'Recordings older than 90 days are deleted.'), 'en')), ['deletion-stem'], 'control: a plain "deleted" fires the deletion-stem rule');
  assert.deepEqual(rules(liveTextViolations(withNote('en', 'Older than 90 days: left out. The original is never deleted by the site, and the copy is deleted too.'), 'en')), ['deletion-stem'], 'a second "deleted" next to the sanctioned sentence still fires');
  assert.deepEqual(rules(liveTextViolations({ ...clean('en'), 'privacy.live.p1': 'The recording is dele&shy;ted at 90&#8203; days.' }, 'en')).sort(), ['deletion-stem', 'ninety-days'], 'a soft hyphen inside the word does not hide it');
  // the other guards
  assert.deepEqual(rules(liveTextViolations({ ...clean('en'), 'privacy.live.p1': 'The whole HUD, Unfiltered.' }, 'en')), ['old-claim'], 'a capitalised old claim fires old-claim');
  assert.deepEqual(rules(liveTextViolations({ ...clean('en'), 'privacy.live.p2': 'Taking one down\ntakes   only seconds.' }, 'en')), ['old-claim'], 'whitespace inside an old claim does not hide it');
  assert.deepEqual(rules(liveTextViolations({ ...clean('en'), 'privacy.live.p2': 'Taking one down takes&nbsp;seconds.' }, 'en')), ['old-claim'], 'an entity inside an old claim does not hide it');
  assert.deepEqual(rules(liveTextViolations({ ...clean('en'), 'privacy.live.p3': 'Nothing about earlier matches&nbsp;&mdash; nothing at all.' }, 'en')), ['old-claim'], 'an old claim next to entities is caught');
  assert.deepEqual(rules(liveTextViolations({ ...clean('en'), 'privacy.live.p4': 'Nothing on the page links one play session to the next.' }, 'en')), ['old-claim'], '"nothing on the page links" is gone for good');
  assert.deepEqual(rules(liveTextViolations({ ...clean('en'), 'privacy.live.p5': 'Kept for 90 days.' }, 'en')), ['ninety-days'], 'a second copy of the 90 days is caught');
  assert.deepEqual(rules(liveTextViolations({ ...clean('en'), 'privacy.update.li1': 'Every 90 minutes.' }, 'en')), ['ninety-days'], 'the 90 guard covers every privacy.* key, not only the live section');
}
{
  // Full-bleed bands and the page background. 100vw (and dvw/svw/lvw/vi) include a classic scrollbar and make the page scroll
  // sideways; a size-contained <body> stops handing its background to the canvas. Everything below reads the whole sheet with
  // the comments stripped (a commented-out declaration must not satisfy an assertion) and looks at every rule, not at one spelling.
  const css = readFileSync(join(SITE, 'statfeed.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/^@supports[^{]*\{\s*/, ''), body: m[2] }));
  const selectors = (r) => r.sel.split(',').map((s) => s.trim());
  const VW = /\d(?:\.\d+)?(?:[dsl]?vw|[dsl]?vi)\b/;
  const BG = /(?:^|[;\s])background(?:-[a-z-]+)?\s*:/;

  // 1. the rule whose selector is exactly .bleed (nested inside @supports too): no viewport width, sized in cqw
  const bleed = rules.filter((r) => selectors(r).includes('.bleed'));
  assert.ok(bleed.length > 0, 'statfeed.css still has a .bleed rule');
  for (const r of bleed) assert.doesNotMatch(r.body, VW, '.bleed does not use a viewport width (the scrollbar is inside 100vw)');
  assert.ok(bleed.some((r) => /100cqw/.test(r.body)), '.bleed is sized in container query width');

  // 2. the whole sheet: the only 100vw (and relatives) left belongs to the fullscreen rule, where there is no scrollbar
  const full = [...css.matchAll(/\b100(?:[dsl]?vw|[dsl]?vi)\b/g)].map((m) => {
    const open = css.lastIndexOf('{', m.index);
    return css.slice(css.lastIndexOf('}', open) + 1, open).trim();
  });
  assert.deepEqual(full, ['.live-frame-wrap:fullscreen, .live-frame-wrap:-webkit-full-screen'], 'no new 100vw: a full-width band is .bleed, in cqw');

  // 3. <body> is the size container that cqw resolves against, and it is the FIRST plain `body {` rule
  const bodyRule = (css.match(/(?:^|\n)body\s*\{([^}]*)\}/) ?? [])[1] ?? '';
  const rootRule = (css.match(/(?:^|\n)html\s*\{([^}]*)\}/) ?? [])[1] ?? '';
  assert.match(bodyRule, /container-type:\s*inline-size/, '<body> is the size container that cqw resolves against');

  // 4. while <body> is a container the page color and glow live on <html>, and no rule ending in `body` declares a background
  assert.match(rootRule, /background:\s*var\(--bg\)/, 'the page color is on <html>');
  assert.match(rootRule, /background-image:/, 'the page glow/hatching is on <html>');
  const bodyRules = rules.filter((r) => selectors(r).some((s) => /body$/.test(s)));
  if (bodyRules.some((r) => /container-type:\s*(?!none)/.test(r.body))) {
    for (const r of bodyRules) assert.doesNotMatch(r.body, BG, `no background on "${r.sel}" while <body> is a size container`);
  }
}
{
  // Phone widths: the build marks the chips too long for one line and the titles with a very long word, and the stylesheet
  // treats only those, on a narrow page. Markup only: no word of a page changes.
  const { markLongChips, markLongTitles, LONG_CHIP, LONG_WORD, MIN_PIECE } = await import('./src/mark.mjs');
  const chip = (n, attrs = '') => `<code${attrs}>${'x'.repeat(n)}</code>`;
  assert.equal(markLongChips(chip(LONG_CHIP - 1)), chip(LONG_CHIP - 1), 'a chip under the threshold is left alone');
  assert.equal(markLongChips(chip(LONG_CHIP)), chip(LONG_CHIP, ' class="chip-long"'), 'a chip at the threshold is marked');
  assert.equal(markLongChips(chip(LONG_CHIP, ' dir="ltr"')), chip(LONG_CHIP, ' dir="ltr" class="chip-long"'), 'a chip with an attribute is marked too, the attribute kept');
  assert.equal(markLongChips(chip(LONG_CHIP, ' class="a"')), chip(LONG_CHIP, ' class="a chip-long"'), 'an existing class is joined, not duplicated');
  assert.equal(markLongChips(`<code>${'&amp;'.repeat(LONG_CHIP - 1)}</code>`), `<code>${'&amp;'.repeat(LONG_CHIP - 1)}</code>`, 'an entity counts as one character');
  // the threshold with literal numbers on both sides: a mutated constant (27 or 29) fails one of these
  assert.equal(LONG_CHIP, 28, 'a chip is long from 28 characters');
  assert.equal(markLongChips('<code>' + 'x'.repeat(27) + '</code>'), '<code>' + 'x'.repeat(27) + '</code>', '27 characters: not marked');
  assert.equal(markLongChips('<code>' + 'x'.repeat(28) + '</code>'), '<code class="chip-long">' + 'x'.repeat(28) + '</code>', '28 characters: marked');
  assert.equal(markLongChips('<code>' + 'x'.repeat(29) + '</code>'), '<code class="chip-long">' + 'x'.repeat(29) + '</code>', '29 characters: marked');
  // a marked chip breaks between the segments of a path: a <wbr> after each run of separators, never before one, never at the end
  assert.equal(markLongChips('<code>%LOCALAPPDATA%\\statfeed\\config.json</code>'), '<code class="chip-long">%LOCALAPPDATA%\\<wbr>statfeed\\<wbr>config.json</code>', 'a backslash path breaks after each backslash');
  assert.equal(markLongChips('<code>http://localhost:8123/overlay/score-long</code>'), '<code class="chip-long">http://<wbr>localhost:8123/<wbr>overlay/<wbr>score-long</code>', 'a run of separators takes one <wbr>, after the run');
  assert.equal(markLongChips('<code>' + 'x'.repeat(30) + '/</code>'), '<code class="chip-long">' + 'x'.repeat(30) + '/</code>', 'a trailing separator has nothing after it to break before');
  assert.equal(markLongChips('<pre><code>' + 'a/'.repeat(20) + 'b</code></pre>'), '<pre><code class="chip-long">' + 'a/'.repeat(20) + 'b</code></pre>', 'a <pre> block is marked but gets no <wbr> (it wraps by itself)');
  assert.equal(markLongChips('<code>' + 'abc&amp;/'.repeat(8) + 'bbbbb</code>'), '<code class="chip-long">' + 'abc&amp;/<wbr>'.repeat(8) + 'bbbbb</code>', 'an entity is never split by a break opportunity');
  // a break leaves at least MIN_PIECE (5) visible characters on both sides; the four stray pieces, and the boundary
  assert.equal(MIN_PIECE, 5, 'a piece keeps at least 5 visible characters');
  const tail = 'y'.repeat(30);
  assert.equal(markLongChips(`<code>~/.config/${tail}</code>`), `<code class="chip-long">~/.config/<wbr>${tail}</code>`, 'no break after "~/" (2 left on top); the next separator is far enough');
  assert.equal(markLongChips(`<code>C:\\Temp\\you\\${tail}</code>`), `<code class="chip-long">C:\\Temp\\<wbr>you\\<wbr>${tail}</code>`, 'no break after "C:\\" (3 left on top)');
  assert.equal(markLongChips(`<code>/overlay/${tail}</code>`), `<code class="chip-long">/overlay/<wbr>${tail}</code>`, 'no break after a lone leading "/"');
  assert.equal(markLongChips(`<code>${tail}\\a</code>`), `<code class="chip-long">${tail}\\a</code>`, 'no break before a lone trailing "a"');
  assert.equal(markLongChips(`<code>aaa\\${tail}</code>`), `<code class="chip-long">aaa\\${tail}</code>`, '4 visible characters before (three letters and the separator): no break');
  assert.equal(markLongChips(`<code>aaaa\\${tail}</code>`), `<code class="chip-long">aaaa\\<wbr>${tail}</code>`, '5 visible characters before: break');
  assert.equal(markLongChips(`<code>${tail}\\bbbb</code>`), `<code class="chip-long">${tail}\\bbbb</code>`, '4 visible characters after: no break');
  assert.equal(markLongChips(`<code>${tail}\\bbbbb</code>`), `<code class="chip-long">${tail}\\<wbr>bbbbb</code>`, '5 visible characters after: break');
  assert.equal(markLongChips(`<code>&amp;&amp;&amp;\\${tail}</code>`), `<code class="chip-long">&amp;&amp;&amp;\\${tail}</code>`, 'an entity counts as one visible character (3 + the separator = 4: no break)');
  assert.equal(markLongChips(`<code>&amp;&amp;&amp;&amp;\\${tail}</code>`), `<code class="chip-long">&amp;&amp;&amp;&amp;\\<wbr>${tail}</code>`, 'four entities and the separator = 5: break');
  // a chip that ends in a run of separators never gets a break between two of them
  assert.equal(markLongChips(`<code>${'x'.repeat(10)}/${tail}//</code>`), `<code class="chip-long">${'x'.repeat(10)}/<wbr>${tail}//</code>`, 'a trailing run of separators takes no break');
  // two <pre> blocks with an inline chip between them: the chip is outside both, so it gets its break (a greedy match would swallow it)
  assert.equal(markLongChips(`<pre><code>a</code></pre><p><code>%LOCALAPPDATA%\\statfeed\\config.json</code></p><pre><code>b</code></pre>`),
    `<pre><code>a</code></pre><p><code class="chip-long">%LOCALAPPDATA%\\<wbr>statfeed\\<wbr>config.json</code></p><pre><code>b</code></pre>`, 'a chip between two <pre> blocks still breaks');
  assert.equal(markLongChips('<PRE><code>' + 'a/'.repeat(20) + 'b</code></PRE>'), '<PRE><code class="chip-long">' + 'a/'.repeat(20) + 'b</code></PRE>', 'a <PRE> in capitals is a <pre> too: no break');
  for (const text of ['%LOCALAPPDATA%\\statfeed\\config.json', 'TAGame\\Config\\DefaultStatsAPI.ini', 'http://localhost:8123/overlay/score-long', 'a&amp;/'.repeat(10) + 'b']) {
    assert.equal(markLongChips(`<code>${text}</code>`).replace(/<[^>]*>/g, ''), text, 'the characters of a chip are exactly the same after the mark (what a visitor copies)');
  }
  const h1 = (word, attrs = '') => `<h1${attrs}>${word} plain words</h1>`;
  assert.equal(markLongTitles(h1('x'.repeat(LONG_WORD - 1))), h1('x'.repeat(LONG_WORD - 1)), 'a title under the threshold is left alone');
  assert.equal(markLongTitles(h1('x'.repeat(LONG_WORD), ' style="font-size:clamp(2rem,6vw,3rem);"')),
    h1('x'.repeat(LONG_WORD), ' style="--h1-max:clamp(2rem,6vw,3rem);font-size:clamp(2rem,6vw,3rem);" class="h1-long-word"'), 'a long word marks the title and hands the page size to the stylesheet');
  assert.equal((markLongTitles(h1('x'.repeat(LONG_WORD), ' class="hero"')).match(/class=/g) ?? []).length, 1, 'a title that already has a class gets one class attribute');
  assert.equal(markLongTitles('<h1>' + '字'.repeat(LONG_WORD + 4) + '</h1>'), '<h1>' + '字'.repeat(LONG_WORD + 4) + '</h1>', 'a run of ideographs is not a long word');

  const page = (rel) => readFileSync(join(SITE, rel), 'utf8');
  // the chip's text as a visitor selects it: a <wbr> (the break opportunity the build adds) holds no text
  const marked = (html) => [...html.matchAll(/<code[^>]*class="[^"]*chip-long[^"]*"[^>]*>((?:[^<]|<wbr>)*)<\/code>/g)].map((m) => m[1].replace(/<wbr>/g, ''));
  for (const rel of ['obs.html', ...LANGS.filter((l) => l.folder).map((l) => `${l.folder}/obs.html`)]) {
    const html = page(rel);
    // by name, outside <pre>: the <pre><code> blocks are marked too and must not satisfy this
    const inline = html.replace(/<pre>[\s\S]*?<\/pre>/g, '');
    assert.ok(marked(inline).includes('%LOCALAPPDATA%\\statfeed\\config.json'), `${rel}: the config path chip is marked`);
    // the delivered page itself (the helper above drops the <wbr>): the break opportunities are really there
    assert.ok(html.includes('<code class="chip-long">%LOCALAPPDATA%\\<wbr>statfeed\\<wbr>config.json</code>'), `${rel}: the config path chip carries its break opportunities`);
    assert.ok(html.includes('<code class="chip-long">TAGame\\<wbr>Config\\<wbr>DefaultStatsAPI.ini</code>'), `${rel}: the ini path chip carries its break opportunities`);
    assert.ok(marked(inline).includes('TAGame\\Config\\DefaultStatsAPI.ini'), `${rel}: the ini path chip is marked`);
    assert.doesNotMatch(inline, /<code[^>]*chip-long[^>]*>(?:PacketSendRate|top-left|facecam-left)</, `${rel}: a short chip is not marked`);
  }
  for (const rel of [...readdirSync(SITE).filter((f) => f.endsWith('.html')), ...LANGS.filter((l) => l.folder).flatMap((l) => readdirSync(join(SITE, l.folder)).filter((f) => f.endsWith('.html')).map((f) => `${l.folder}/${f}`))]) {
    for (const block of page(rel).matchAll(/<pre[\s>][\s\S]*?<\/pre>/gi)) assert.doesNotMatch(block[0], /<wbr/i, `${rel}: no <pre> block carries a <wbr>`);
  }
  assert.match(page('ru/privacy.html'), /<h1 style="--h1-max:clamp\(2rem,6vw,3rem\);font-size:clamp\(2rem,6vw,3rem\);" class="h1-long-word">/, 'the Russian Privacy title (an 18-letter word) is marked and carries the size the page asked for');
  assert.doesNotMatch(page('privacy.html'), /h1-long-word/, 'the English title is not');
  const css = readFileSync(join(SITE, 'statfeed.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // The sheet read as nested blocks (brace by brace), so an expression can never run on from one block into the next.
  const blocksOf = (text, header) => {
    const out = [];
    for (let at = text.indexOf(header); at !== -1; at = text.indexOf(header, at + 1)) {
      const open = text.indexOf('{', at);
      if (text.slice(at, open).trim() !== header) continue; // the header is the WHOLE prelude, not the tail of a longer one
      let depth = 0, end = open;
      for (; end < text.length; end++) { if (text[end] === '{') depth++; else if (text[end] === '}' && --depth === 0) break; }
      out.push(text.slice(open + 1, end));
    }
    return out;
  };
  const flat = (block) => [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
  const phoneContainer = blocksOf(css, '@container (max-width: 480px)');
  const phoneMedia = blocksOf(css, '@media (max-width: 480px)');
  assert.equal(phoneContainer.length, 1, 'the phone chip rules are read from exactly one @container (max-width: 480px) block: a second legitimate block at 480px must be read here too (extend this test to every block it finds), not deleted');
  assert.equal(phoneMedia.length, 1, 'the phone title rules are read from exactly one @media (max-width: 480px) block: a second legitimate block at 480px must be read here too (extend this test to every block it finds), not deleted');
  const chipPhone = flat(phoneContainer[0]).find((r) => r.sel === ':not(pre) > code.chip-long');
  assert.ok(chipPhone && /white-space:\s*normal;/.test(chipPhone.body) && /overflow-wrap:\s*anywhere;/.test(chipPhone.body), 'a long chip breaks inside the text flow on a phone');
  const titlePhone = flat(phoneMedia[0]).find((r) => r.sel === 'h1.h1-long-word');
  assert.ok(titlePhone && /var\(--h1-max[^)]*\)/.test(titlePhone.body) && /!important/.test(titlePhone.body), 'the marked title is sized to fit on a phone, never above the size the page asked for');
  assert.ok(flat(phoneMedia[0]).some((r) => r.sel === 'h1' && /overflow-wrap:\s*break-word/.test(r.body)), 'a title breaks inside a word on a phone, only when the word does not fit');
  // no title rule outside the phone block asks for a mid-word break
  assert.doesNotMatch(css.replace(phoneMedia[0], ''), /overflow-wrap:\s*break-word/, 'no title rule outside a phone query');

  // On a phone only a chip marked long changes: a short chip (`?view=score`, `top-left`) stays a plain inline box that never
  // splits. Every rule in a phone block that reaches a <code> must name .chip-long (or be a <pre>, which has its own rules), and
  // no rule anywhere gives a plain inline chip another box (inline-block would make it atomic: the narrow line it cannot leave).
  for (const block of [...phoneContainer, ...phoneMedia]) {
    for (const r of flat(block)) for (const sel of r.sel.split(',').map((x) => x.trim()).filter((x) => /(?:^|[^\w-])code(?![\w-])/.test(x)))
      assert.ok(/chip-long/.test(sel) || /^pre\b/.test(sel), `a phone rule that reaches <code> must name .chip-long: "${sel}"`);
  }
  for (const r of flat(css.replace(/@(?:container|media|supports)[^{]*\{/g, ''))) {
    for (const sel of r.sel.split(',').map((x) => x.trim()).filter((x) => /(?:^|[^\w-])code(?![\w-])/.test(x) && !/wbr$/.test(x) && !/^pre\b/.test(x))) {
      assert.doesNotMatch(r.body, /(?:^|[;\s])display\s*:/, `a chip rule does not change the box of a plain inline chip: "${sel}"`);
    }
  }
  // On a phone the ONLY chip selectors are the marked chip and its <wbr>: a selector that names .chip-long to exclude it
  // (`code:not(.chip-long)`) would reach every short chip.
  for (const block of [...phoneContainer, ...phoneMedia]) for (const r of flat(block)) for (const sel of r.sel.split(',').map((x) => x.trim()).filter((x) => /(?:^|[^\w-])code(?![\w-])/.test(x) && !/^pre\b/.test(x)))
    assert.ok([':not(pre) > code.chip-long', ':not(pre) > code.chip-long wbr'].includes(sel), `on a phone only a marked chip (or its <wbr>) is reached: "${sel}"`);
  // The wrapping of a plain inline chip has ONE owner: the top-level `:not(pre) > code { white-space: nowrap }`. No other rule, in
  // any block or outside, sets white-space, overflow-wrap or word-break on a chip but the marked chip's rule inside the phone container.
  const withoutAtBlocks = (text) => { let out = text; for (let m; (m = /@[^{;]*\{/.exec(out)); ) { let depth = 0, end = m.index + m[0].length - 1; for (; end < out.length; end++) { if (out[end] === '{') depth++; else if (out[end] === '}' && --depth === 0) break; } out = out.slice(0, m.index) + out.slice(end + 1); } return out; };
  const topLevel = flat(withoutAtBlocks(css));
  const wrapProp = /(?:^|[;\s])(?:white-space|overflow-wrap|word-wrap|word-break|line-break)\s*:/;
  const chipSel = (r) => r.sel.split(',').map((x) => x.trim()).filter((x) => /(?:^|[^\w-])code(?![\w-])/.test(x) && !/\bpre\s+(?:>\s*)?code/.test(x) && !/wbr$/.test(x)); // a <pre><code> block has its own rules
  const base = topLevel.filter((r) => r.sel === ':not(pre) > code');
  assert.equal(base.length, 1, 'one top-level rule for the plain inline chip');
  assert.match(base[0].body, /white-space:\s*nowrap\s*;/, 'a plain inline chip does not wrap (nowrap), on every page width');
  const wrapRules = flat(css).filter((r) => wrapProp.test(r.body) && chipSel(r).length);
  assert.deepEqual(wrapRules.map((r) => r.sel).sort(), [':not(pre) > code', ':not(pre) > code.chip-long'], 'only the base chip rule and the phone rule of the marked chip set how a chip wraps');
  assert.ok(flat(phoneContainer[0]).some((r) => r.sel === ':not(pre) > code.chip-long' && wrapProp.test(r.body)), 'the marked chip wraps only inside the phone container');
  // The <wbr> switch: off in a rule at the TOP LEVEL (no block around it, so no condition can lift it), no !important (the
  // phone rule must be able to win), and BEFORE the phone block (same specificity: the later rule wins).
  const wbrSel = ':not(pre) > code.chip-long wbr';
  const wbrOff = topLevel.filter((r) => r.sel === wbrSel);
  assert.equal(wbrOff.length, 1, 'one top-level rule switches the <wbr> of a chip');
  assert.match(wbrOff[0].body, /display:\s*none\s*(?:;|$)/, 'the top-level rule turns the <wbr> off');
  assert.doesNotMatch(wbrOff[0].body, /!important/, 'the switch-off is not !important: the phone rule has to turn it back on');
  assert.ok(css.search(/:not\(pre\) > code\.chip-long wbr\s*\{[^}]*display:\s*none/) < css.indexOf('@container (max-width: 480px)'), 'the switch-off comes before the phone block: the later rule wins');
  assert.doesNotMatch(flat(phoneContainer[0]).find((r) => r.sel === wbrSel)?.body ?? '', /!important/, 'the phone switch-on is not !important either');
  // the break opportunity is off everywhere but a phone (Chrome honors a <wbr> even under nowrap)
  assert.ok(flat(css.replace(/@(?:container|media)[^{]*\{/g, '')).some((r) => r.sel === ':not(pre) > code.chip-long wbr' && /display:\s*none/.test(r.body)), 'the <wbr> of a chip is switched off outside a phone');
  assert.ok(flat(phoneContainer[0]).some((r) => r.sel === ':not(pre) > code.chip-long wbr' && /display:\s*inline/.test(r.body)), 'the <wbr> of a chip is switched on in a phone container');

  // The title formula, by the numbers, with everything the CSS and the page decide read FROM the CSS and the page. A Russian title
  // word of 18 letters is 11.97em wide (measured: 11.96-11.97em at 19.6, 23.9 and 32px, Noto Sans) plus the h1 letter-spacing a
  // letter; the line is the page width minus the container's side padding twice. At 320 and 375 the word must fit whole with
  // 7% to spare for the other fonts a system may pick (the stylesheet comment says the same), and where the phone query ends
  // (480) the formula must ask for the full size the page asked for, so the phone rule starts exactly where the word stops
  // fitting. Together the two pin the divisor to 12.88-12.94 (12.9 today): a smaller one lets the word overflow, a larger one
  // makes the title smaller than it needs to be at 480.
  const formula = /calc\(\(100cqw\s*-\s*([\d.]+)rem\)\s*\/\s*([\d.]+)\)/.exec(titlePhone.body);
  assert.ok(formula, 'the marked title size is (100cqw - offset) / divisor');
  const offsetPx = Number(formula[1]) * 16, divisor = Number(formula[2]);
  const padding = /padding:\s*0\s+([\d.]+)rem\s*;/.exec(topLevel.find((r) => r.sel === '.container')?.body ?? '');
  assert.ok(padding, 'the .container rule gives the side padding in rem');
  const spacing = /letter-spacing:\s*([\d.]+)px/.exec(topLevel.find((r) => r.sel === 'h1')?.body ?? '');
  assert.ok(spacing, 'the h1 rule gives its letter-spacing in px');
  const asked = /--h1-max:clamp\(([\d.]+)rem,/.exec(page('ru/privacy.html'));
  assert.ok(asked, 'the Russian Privacy title hands its size to the stylesheet');
  const maxPx = Number(asked[1]) * 16; // clamp(2rem, 6vw, 3rem) is 2rem on every page up to 533px
  const titleSize = (w) => Math.min(maxPx, (w - offsetPx) / divisor);
  const WORD_EM = 11.97, LETTERS = 18;
  for (const w of [320, 375]) {
    const word = titleSize(w) * WORD_EM + LETTERS * Number(spacing[1]), line = w - 2 * Number(padding[1]) * 16;
    assert.ok(word <= line * 0.93, `at ${w}px the 18-letter title word (${word.toFixed(1)}px) fits the ${line}px line with 7% to spare`);
  }
  assert.ok(Math.abs(titleSize(480) - maxPx) < 0.1, 'at 480px the formula asks for the full size, so the phone rule starts exactly where the word stops fitting');
}
{
  const privTpl = readFileSync(join(SITE, 'src', 'templates', 'privacy.html'), 'utf8');
  assert.equal((privTpl.match(/\{\{privacy\.language\.note\}\}/g) ?? []).length, 1, 'privacy.html renders the language clause exactly once');
  for (const k of ['privacy.live.p5', 'privacy.changed.note']) assert.equal(privTpl.split(`{{${k}}}`).length - 1, 1, `privacy.html renders ${k} exactly once`);
  assert.ok(!/NOT PUBLISHED|gate F0|level 3|not registered/i.test(privTpl), 'the privacy.html header comment is published in all 11 pages: no internal process, nothing about publication status');
  assert.ok(privTpl.indexOf('{{privacy.language.note}}') > privTpl.indexOf('{{privacy.questions.contact}}'), 'the language clause sits at the end, right after Questions');
  // the person responsible for the page is not named yet: ONE named place for the name to land in, nobody invented
  const named = readdirSync(join(SITE, 'src', 'i18n')).filter((f) => readFileSync(join(SITE, 'src', 'i18n', f), 'utf8').includes('PAGE_RESPONSIBLE'));
  assert.deepEqual(named, ['en.mjs'], 'PAGE_RESPONSIBLE (the single place where the responsible person will be named) must live only in en.mjs');
  // en: what the sections say, in the words the code backs up
  const en = enDict;
  assert.ok(/EXAMPLE/.test(en['privacy.live.p1']) && /no recording/i.test(en['privacy.live.p1']), 'en p1 says the zero state is a demo marked EXAMPLE');
  assert.ok(/hidden option/i.test(en['privacy.live.p3']) && /disk/.test(en['privacy.live.p3']) && /sends nothing/i.test(en['privacy.live.p3']), 'en p3 names the hidden option: it writes to disk, sends nothing');
  assert.ok(/numbered code/.test(en['privacy.live.p4']) && /for example Steam or Epic/.test(en['privacy.live.p4']), 'en p4: the ID becomes a numbered code that keeps the platform name, with examples that do not read as a closed list');
  assert.ok(/left out/.test(en['privacy.live.note']) && /stays on his PC/.test(en['privacy.live.note']), 'en note: left out of the site; the author copy stays on his PC');
  assert.ok(/commits to/.test(en['privacy.questions.contact']) && /72 hours/.test(en['privacy.questions.contact']), 'en contact: 72 hours is a commitment of the author');
  assert.ok(/prevails/.test(en['privacy.language.note']), 'en clause: the English version prevails');
  // the live page (EN only) and the description that Open Graph/Twitter copy: true in BOTH states (recording / EXAMPLE demo)
  const lpTpl = readFileSync(join(SITE, 'src', 'templates', 'live-preview.html'), 'utf8');
  const buildSrc = readFileSync(join(SITE, 'build.mjs'), 'utf8');
  const desc = buildSrc.match(/desc: ("[^\n]*"|'[^\n]*'),\n/)?.[1] ?? assert.fail('EN_ONLY_META desc not found in build.mjs');
  for (const old of ['Real matches from my own PC', 'including live', "live when he's actually playing", 'NOW &#9656;', 'NOW ▸', "today's tally and records, live", 'what it changed in his career', 'who he’s faced before', 'WHILE IT\'S LIVE', 'touch map', 'with who touched it before']) {
    assert.ok(!lpTpl.toLowerCase().includes(old.toLowerCase()), `live-preview.html template: the old claim came back -> ${old}`);
  }
  // the touch map exists only in the EXAMPLE demo (a recording carries no touch points), so no card or strip may promise it
  assert.ok(!/touch[ -]?map|heat ?map/i.test(lpTpl), 'live-preview.html template: no card or strip may promise the touch map');
  // the 90 days live in ONE dictionary key; the published HTML comments of the template are no second home for the number
  assert.ok(!/90/.test(lpTpl) && !/90/.test(readFileSync(join(SITE, 'src', 'templates', 'privacy.html'), 'utf8')), 'the templates must not repeat the 90 days (they live only in privacy.live.note)');
  assert.ok(!/\blive\b/i.test(desc.replace(/not a live stream/i, '')), `the EN_ONLY_META desc promises "live" -> ${desc}`);
  assert.ok(/EXAMPLE/.test(desc) && /recording/.test(desc), 'the desc must be true with and without a recording');
  assert.ok(/marked EXAMPLE/.test(lpTpl) && /no\s+recording/i.test(lpTpl), 'the live page lede names the demo state');
  assert.ok(/<a href="privacy#recording-carries">what a recording carries<\/a>/.test(lpTpl) && /id="recording-carries"/.test(privTpl), 'the live page lede links to the paragraph of the Privacy page that says what a recording carries');
  assert.ok(/GOAL — replay of the play, with the touches that led to it/.test(lpTpl), 'the goal strip says what a recording carries (the touches), not who');
  assert.ok(!/\bhis\b|\bhe\b|\bhe’s\b|\bhim\b/.test(lpTpl.replace(/<script>[\s\S]*<\/script>/, '') + desc), 'no gendered pronoun for the author in the live page text or its description');
  const scriptPart = lpTpl.match(/<script>[\s\S]*<\/script>/)?.[0] ?? '';
  assert.ok(!/strip: '[^']*\blive\b[^']*'/i.test(scriptPart), 'phase strip texts (set by script) must not say "live"');
  assert.ok(!/\bhe’s|\bhis\b/.test(scriptPart), 'phase strip texts must not carry a gendered pronoun');
}

// 3b. isolated checkParity: negative path (missing key / extra key)
assert.throws(
  () => checkParity([{ code: 'en', dict: { a: '1', b: '2' } }, { code: 'xx', dict: { a: '1' } }]),
  /xx: missing \[b\] extra \[\]/,
  'checkParity should have flagged the missing key'
);
assert.throws(
  () => checkParity([{ code: 'en', dict: { a: '1' } }, { code: 'xx', dict: { a: '1', c: '2' } }]),
  /xx: missing \[\] extra \[c\]/,
  'checkParity should have flagged the extra key'
);

// 4. every generated page: exists, correct lang/dir/data-script, no {{leftovers}}
for (const l of present) {
  for (const page of PAGES) {
    const file = join(SITE, l.folder, page);
    assert.ok(existsSync(file), `missing ${l.folder}/${page}`);
    const html = readFileSync(file, 'utf8');
    assert.ok(html.includes(`lang="${l.code}"`), `${file}: wrong lang`);
    assert.ok(html.includes(`dir="${l.dir}"`), `${file}: wrong dir`);
    if (l.script) assert.ok(html.includes(`data-script="${l.script}"`), `${file}: data-script`);
    else assert.ok(!html.includes('data-script='), `${file}: unexpected data-script`);
    const leftover = html.match(/\{\{[\w.]+\}\}/);
    assert.equal(leftover, null, `${file}: leftover placeholder ${leftover}`);
    // redirect: only on ROOT pages
    assert.equal(html.includes('location.replace('), l.folder === '',
      `${file}: redirect ${l.folder === '' ? 'missing' : 'unexpected'}`);
    // hreflang points to all 11, always (a language without a dictionary yet is still in the list)
    assert.equal((html.match(/hreflang=/g) || []).length, 12, `${file}: hreflang (11 + x-default)`);
    // pretty-URL: Pages serves /obs.html -> 308 -> /obs, so no indexable URL (canonical,
    // hreflang alternate, og:url) can point at the .html form — otherwise it goes through a redirect.
    const prettyPage = page === 'index.html' ? '' : page.replace(/\.html$/, '');
    const canonicalUrl = `https://statfeed.gg/${l.folder ? l.folder + '/' : ''}${prettyPage}`;
    assert.ok(html.includes(`rel="canonical" href="${canonicalUrl}"`), `${file}: wrong canonical`);
    for (const m of html.matchAll(/(?:href|content)="(https:\/\/statfeed\.gg\/[^"]*)"/g)) {
      assert.ok(!m[1].endsWith('.html'), `${file}: indexable URL can't end in .html -> ${m[1]}`);
    }
    // internal nav/links (relative, inside the site itself) can't point at the .html filename —
    // that's what pays the Pages 308 (the canonical fix already handled the indexable URL; this
    // one is about the navigation itself).
    for (const m of html.matchAll(/href="([^"]+)"/g)) {
      const clean = m[1].split(/[?#]/)[0];
      if (/^(https?:|mailto:)/.test(clean)) continue; // external, outside the scope of the Pages 308
      assert.ok(!clean.endsWith('.html'), `${file}: internal link pays an avoidable 308 -> ${m[1]}`);
      // inside a language folder, a root-absolute href to a page that HAS a
      // translation takes the reader out of their language — and the broken-link check right
      // below doesn't catch it, because root-relative resolves against SITE and
      // `site/score.html` exists.
      // EN_ONLY_PAGES can still be root-absolute: /live-preview only lives at the root and has no
      // translated copy, so a relative link to it inside /pt-br/ would resolve to the wrong place.
      if (l.folder && clean.startsWith('/')) {
        const alvo = clean.slice(1);
        assert.ok(
          !PAGES.includes(`${alvo}.html`),
          `${file}: root-absolute link switches the reader's language -> ${m[1]} (use "${alvo}", relative)`,
        );
      }
    }
    // JSON-LD SoftwareApplication only on the home page, one block per language
    if (page === 'index.html') {
      const ldMatch = html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/);
      assert.ok(ldMatch, `${file}: missing JSON-LD SoftwareApplication`);
      const ld = JSON.parse(ldMatch[1]);
      assert.equal(ld['@type'], 'SoftwareApplication', `${file}: wrong JSON-LD @type`);
      assert.ok(typeof ld.name === 'string' && ld.name.length > 0, `${file}: JSON-LD missing name`);
      assert.equal(ld.operatingSystem, 'Windows', `${file}: wrong JSON-LD operatingSystem`);
      assert.ok(typeof ld.applicationCategory === 'string' && ld.applicationCategory.length > 0,
        `${file}: JSON-LD missing applicationCategory`);
      assert.equal(ld.offers && ld.offers.price, '0', `${file}: JSON-LD offers.price != 0`);
      assert.equal(ld.url, canonicalUrl, `${file}: JSON-LD url != canonical`);
    }
    // og:*/twitter:card, one complete block per page
    for (const tag of ['og:type', 'og:title', 'og:description', 'og:image', 'og:url', 'og:locale']) {
      assert.ok(html.includes(`property="${tag}"`), `${file}: missing ${tag}`);
    }
    assert.ok(html.includes('content="website"'), `${file}: og:type != website`);
    assert.ok(html.includes(`content="${canonicalUrl}"`), `${file}: og:url != canonical`);
    assert.ok(html.includes(`content="${l.og}"`), `${file}: og:locale != ${l.og}`);
    assert.ok(html.includes('name="twitter:card" content="summary_large_image"'), `${file}: missing twitter:card`);
    // local links/assets exist. Root-relative (e.g. /live-preview, in privacy.html — the
    // documented exception: EN-only, lives at the root, and a relative link inside /pt-br/ would
    // resolve to the wrong place) resolves against SITE, not against l.folder, and accepts the
    // pretty form (no extension) if the .html exists — the same rewrite Pages does at runtime.
    for (const m of html.matchAll(/(?:href|src|poster)="([^"]+)"/g)) {
      const url = m[1];
      if (/^(https?:|mailto:|data:|#)/.test(url)) continue;
      const clean = url.split(/[?#]/)[0];
      let target = clean.startsWith('/') ? join(SITE, clean.slice(1)) : resolve(join(SITE, l.folder), clean);
      if (!existsSync(target) && !/\.[a-z0-9]+$/i.test(clean) && existsSync(`${target}.html`)) target += '.html';
      assert.ok(existsSync(target), `${file}: broken link -> ${url}`);
    }
    for (const m of html.matchAll(/srcset="([^"]+)"/g)) {
      for (const part of m[1].split(',')) {
        const target = resolve(join(SITE, l.folder), part.trim().split(/\s+/)[0]);
        assert.ok(existsSync(target), `${file}: broken srcset -> ${part.trim()}`);
      }
    }
  }
}

// 4b. every language folder (except root) contains exactly the PAGES, nothing else
for (const l of present) {
  if (!l.folder) continue;
  const files = readdirSync(join(SITE, l.folder)).sort();
  assert.deepEqual(files, [...PAGES].sort(), `${l.folder}/: should contain only the PAGES`);
}

// 4c. EN_ONLY_PAGES: an explicit exception to the standard i18n — the page exists only at
// the root, in English, WITHOUT hreflang (not even x-default), no language redirect, and outside
// checkParity (it isn't part of any dictionary).
for (const page of EN_ONLY_PAGES) {
  const file = join(SITE, page);
  assert.ok(existsSync(file), `missing EN-only: ${page}`);
  const html = readFileSync(file, 'utf8');
  assert.ok(html.includes('lang="en"'), `${file}: wrong lang`);
  assert.ok(html.includes('dir="ltr"'), `${file}: wrong dir`);
  assert.ok(!html.includes('data-script='), `${file}: unexpected data-script (EN-only has no CJK/RTL script)`);
  assert.equal(html.match(/\{\{[\w.]+\}\}/), null, `${file}: leftover placeholder`);
  assert.equal(html.includes('location.replace('), false, `${file}: unexpected language redirect on an EN-only page`);
  assert.equal((html.match(/hreflang=/g) || []).length, 0, `${file}: EN-only can't have hreflang`);
  // no other language can get a nav entry for this page ("no nav entry in the other
  // languages" is the requirement) — the cheap way to prove it is checking that the file doesn't even show up in
  // any language folder, which section 4b already guarantees (readdirSync == PAGES,
  // EN_ONLY_PAGES isn't in it).
  const prettyPage = page.replace(/\.html$/, '');
  const canonicalUrl = `https://statfeed.gg/${prettyPage}`;
  assert.ok(html.includes(`rel="canonical" href="${canonicalUrl}"`), `${file}: wrong canonical`);
  assert.ok(!canonicalUrl.endsWith('.html'), `${file}: canonical can't end in .html`);
  for (const tag of ['og:type', 'og:title', 'og:description', 'og:image', 'og:url', 'og:locale']) {
    assert.ok(html.includes(`property="${tag}"`), `${file}: missing ${tag}`);
  }
  assert.ok(html.includes(`content="${canonicalUrl}"`), `${file}: og:url != canonical`);
  assert.ok(html.includes('content="en_US"'), `${file}: og:locale != en_US`);
  assert.ok(html.includes('name="twitter:card" content="summary_large_image"'), `${file}: missing twitter:card`);
  // same no-.html nav ruler from section 4, applied to the EN-only page
  for (const m of html.matchAll(/href="([^"]+)"/g)) {
    const clean = m[1].split(/[?#]/)[0];
    if (/^(https?:|mailto:)/.test(clean)) continue;
    assert.ok(!clean.endsWith('.html'), `${file}: internal link pays an avoidable 308 -> ${m[1]}`);
  }
  // local links/assets exist (same root-relative resolution as section 4)
  for (const m of html.matchAll(/(?:href|src|poster)="([^"]+)"/g)) {
    const url = m[1];
    if (/^(https?:|mailto:|data:|#)/.test(url)) continue;
    const clean = url.split(/[?#]/)[0];
    if (clean.startsWith('/app/') && !/\.[a-z0-9]+$/i.test(clean)) {
      // the HUD's SPA route (web/dist), rewritten at runtime by the Pages _redirects —
      // it's not a literal file, so what can be checked here is (a) the bundle exists on disk
      // and only points at assets that came with it, and (b) the rewrite RULE actually exists.
      // site/app/ is derived and not versioned: (a) only holds when web/dist exists (1c); the
      // proof of the copy itself is case 1d. _redirects is versioned, so (b) is checked in both states.
      if (TEM_BUNDLE) {
        const appIndex = join(SITE, 'app', 'index.html');
        assert.ok(existsSync(appIndex), `${file}: site/app/index.html missing (web/ bundle not copied)`);
        // mechanized: the index can't reference an asset that didn't come
        // with the copy (that would be /app with a 404).
        for (const a of readFileSync(appIndex, 'utf8').matchAll(/(?:src|href)="(\/app\/assets\/[^"]+)"/g)) {
          assert.ok(existsSync(join(SITE, a[1].slice(1))),
            `site/app/index.html references ${a[1]}, which doesn't exist on disk (inconsistent bundle)`);
        }
      }
      // a bare `includes('/app/*')` would match the _redirects COMMENTS (which cite /app/* as the
      // FORBIDDEN form, discarded by Pages as a loop). The ruler requires BOTH real rules, on an
      // uncommented line — otherwise deleting just the second one would pass green and break
      // /app/hud/editor on Pages.
      assert.ok(existsSync(join(SITE, '_redirects')), `${file}: site/_redirects doesn't exist`);
      const rewrites = readFileSync(join(SITE, '_redirects'), 'utf8');
      assert.match(rewrites, /^\/app\/hud\s.*\b200\b/m,
        `${file}: missing the real rewrite rule (/app/hud -> /app/ 200) in site/_redirects`);
      assert.match(rewrites, /^\/app\/hud\/\*\s.*\b200\b/m,
        `${file}: missing the SPA rule (/app/hud/* -> /app/ 200) — without it /app/hud/editor 404s`);
      continue;
    }
    let target = clean.startsWith('/') ? join(SITE, clean.slice(1)) : resolve(SITE, clean);
    if (!existsSync(target) && !/\.[a-z0-9]+$/i.test(clean) && existsSync(`${target}.html`)) target += '.html';
    assert.ok(existsSync(target), `${file}: broken link -> ${url}`);
  }
}
// no language folder received the EN-only pages (4b skips the root, where they belong; 4c checks them there) —
// proves they don't leak into the standard i18n.
for (const l of present) {
  if (!l.folder) continue;
  for (const page of EN_ONLY_PAGES) {
    assert.ok(!existsSync(join(SITE, l.folder, page)), `${l.folder}/${page}: EN-only leaked into the language`);
  }
}

await tick();
// 4d. site/live/latest.json: always exists after the build. The builds above ran over an EMPTY isolated site/live/, so this is the
// ZERO state: no highlight to announce, so the pointer says `{ "fita": null }` and the /live-preview iframe asks the
// HUD for the showcase (`?vitrine=loop`), with no `fita=` and no `me=`. Zero has to say zero. The states with a tape
// ("me=" present/absent, warnings) are covered ISOLATED in 4e below.
const liveLatestPath = join(liveVazia, 'latest.json');
assert.ok(existsSync(liveLatestPath), 'site/live/latest.json was not generated');
assert.deepEqual(JSON.parse(readFileSync(liveLatestPath, 'utf8')), ZERO_LATEST, 'with no tape the pointer had to be { "fita": null }');
{
  const lpHtml = readFileSync(join(SITE, 'live-preview.html'), 'utf8');
  assert.ok(lpHtml.includes(ZERO_SRC), 'live-preview.html: with no tape the iframe had to ask for the showcase (?vitrine=loop)');
  const frame = iframeSrc(lpHtml);
  assert.ok(!frame.includes('fita=') && !frame.includes('me='), `live-preview.html: the zero state has no \`fita=\` and no \`me=\` in the iframe -> ${frame}`);
  // zero state: the same two-state text, and the demo the frame plays is named as such (never "Real matches", never "including live")
  assert.ok(/marked EXAMPLE instead of a real match/.test(lpHtml) && !/Real matches|including live/.test(lpHtml), 'zero state: the lede is the two-state one');
  assert.ok(/not a live stream/i.test(lpHtml) && /marked EXAMPLE when there is no recording/.test(lpHtml), 'zero state: the og/twitter description is the two-state one');
}

// 4e. `me=` is always the FIXED label (`OWNER_LABEL`), never a nick taken from the tape or typed into the code, and
// a tape only becomes the /live highlight when a `|me|` player can be found in it (without this /live would show
// "Which player are you?" over a real match).
//
// ISOLATED in a TEMPORARY site/live/ (STATFEED_SITE_LIVE_DIR), never in the real directory: the
// checkout the author deploys from keeps a real tape between deploys, so testing against the real
// site/live/ would depend on whatever tape happened to be sitting there. The isolation also closes the risk of the fixture written here "leaking" into
// the real site/live/ and a deploy accidentally publishing it, if the process died before cleanup.
function linhaLiveFixture(players) {
  return `${JSON.stringify({ dt: 0, msg: { type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false, players } })}\n`;
}
function jogadorFixture(over) {
  return { team: 0, rating: 6.5, score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0, carTouches: 0, boost: 33, bBoosting: false, bDemolished: false, attacker: null, boostSpent: 0, eventCounts: {}, ...over };
}
function buildComLiveDirIsolado(preparar, verificarAntesDeLimpar) {
  const dir = mk('statfeed-site-live-');
  try {
    preparar(dir);
    const r = spawnChecked(process.execPath, [join(SITE, 'build.mjs')], {
      encoding: 'utf8', env: { ...process.env, STATFEED_SITE_LIVE_DIR: dir },
    });
    assert.equal(r.status, 0, `isolated build (${dir}) failed:\n${r.stderr}`);
    // runs BEFORE the temp dir is wiped below — the only hook that can still inspect files the
    // build wrote/rewrote on disk (e.g. the tape itself, masked in place).
    verificarAntesDeLimpar?.(dir);
    return {
      latest: JSON.parse(readFileSync(join(dir, 'latest.json'), 'utf8')),
      lpHtml: readFileSync(join(SITE, 'live-preview.html'), 'utf8'),
      stderr: r.stderr,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
try {
  // (a) EMPTY isolated directory: no tape to derive from — the zero state, no "me=".
  {
    const { latest, lpHtml } = buildComLiveDirIsolado(() => {});
    assert.deepEqual(latest, ZERO_LATEST, 'with no real tape, latest.json had to be { "fita": null }');
    assert.ok(lpHtml.includes(ZERO_SRC) && !iframeSrc(lpHtml).includes('fita=') && !iframeSrc(lpHtml).includes('me='),
      'live-preview.html: with no tape the iframe asks for the showcase, with neither `fita=` nor `me=`');
  }
  // (b) tape with a `|me|0` player (the gate's token, live-publish.ts): "me=" is a FIXED label,
  // never the real nick (the author's own nick stays off the published site too).
  // The fixture nick must not survive into ANY file the build touches, INCLUDING the tape itself —
  // wrangler publishes site/live/ whole, so masking only the HTML would still leak the real nick
  // through the .ndjson a browser can fetch directly.
  {
    const NICK_FIXTURE = 'Fixture_Dono_123';
    const NOME_B = tapeAt(1);
    const { latest, lpHtml } = buildComLiveDirIsolado(
      (dir) => {
        writeFileSync(join(dir, NOME_B),
          linhaLiveFixture([jogadorFixture({ primaryId: 'Steam|me|0', name: NICK_FIXTURE })]));
        // the copy's mtime (a day AFTER the name's epoch) must not leak into the published date: it comes from the NAME
        const copiada = new Date(epochOf(NOME_B) + DAY_MS);
        utimesSync(join(dir, NOME_B), copiada, copiada);
      },
      (dir) => {
        const tapeAposBuild = readFileSync(join(dir, NOME_B), 'utf8');
        assert.ok(!tapeAposBuild.includes(NICK_FIXTURE),
          'the published .ndjson still contains the real nick — masking has to happen ON DISK, before deploy');
        assert.ok(tapeAposBuild.includes('"You"'),
          'the published .ndjson lost the "|me|0" player after masking instead of relabeling it');
      },
    );
    assert.equal(latest.fita, `/live/${NOME_B}`, 'latest.json did not point at the freshly written fixture');
    assert.equal(latest.gravadaEm, new Date(epochOf(NOME_B)).toISOString(),
      'gravadaEm has to come from the epoch in the NAME, not from the mtime (a copy rejuvenates a tape)');
    assert.ok(lpHtml.includes(`src="/app/hud?fita=${latest.fita}&amp;me=You"`),
      '"me=" did not carry the fixed label — masking broke');
    assert.ok(!lpHtml.includes(NICK_FIXTURE), 'live-preview.html leaked the real nick');
  }
  // (c) tape WITHOUT a `|me|` player (only third parties): never silently becomes
  // the highlight. Warns in the build and falls back to the SAME fallback as case (a), instead
  // of publishing a match without knowing which one is the real player (/live would show "Which player are
  // you?" over it).
  {
    const { latest, lpHtml, stderr } = buildComLiveDirIsolado((dir) => {
      writeFileSync(join(dir, tapeAt(1)),
        linhaLiveFixture([jogadorFixture({ primaryId: 'Epic|s1|0', name: 'Terceiro_Sem_Dono' })]));
    });
    // the whole phrase, not just 'has no': a looser check would also pass on an
    // unrelated "has no" warning (e.g. "cache has no entries for |me|0") — proven right below.
    assert.ok(stderr.includes('has no "|me|0" player'),
      `build with no "|me|0" in the tape had to warn on stderr -> ${stderr}`);
    assert.ok('x has no "|me|0" player (y)'.includes('has no "|me|0" player'),
      'sanity: the real missing-player diagnostic must still match the check above');
    assert.ok(!'cache has no entries for |me|0'.includes('has no "|me|0" player'),
      'sanity: an unrelated "has no" message must NOT match the check above');
    assert.deepEqual(latest, ZERO_LATEST, 'a tape where the real player could not be identified became the highlight instead of falling back to the zero state');
    assert.ok(lpHtml.includes(ZERO_SRC) && !iframeSrc(lpHtml).includes('me='),
      'live-preview.html: a tape without "|me|0" should not leave "me=" behind');
  }
  // (d) WHICH tape is the highlight (decided by the NAME, never the mtime). The epoch in the name is the
  // recording's own clock; the mtime is whatever a copy or the relabel write left. Two valid tapes whose mtimes are the REVERSE of
  // their epochs: the highlight is the one with the larger epoch, whatever the filesystem says or lists first.
  {
    const dir = mk('statfeed-site-live-');
    try {
      const velha = tapeAt(120);
      const nova = tapeAt(60);
      for (const nome of [velha, nova]) {
        writeFileSync(join(dir, nome), linhaLiveFixture([jogadorFixture({ primaryId: 'Steam|me|0', name: 'Fixture_Mtime_Bug' })]));
      }
      assert.equal(readdirSync(dir).filter((f) => f.endsWith('.ndjson')).length, 2, 'expected exactly 2 fixture tapes');
      const agoraS = Date.now() / 1000;
      utimesSync(join(dir, velha), agoraS, agoraS); // the OLDER recording has the NEWER mtime
      utimesSync(join(dir, nova), agoraS - 3600, agoraS - 3600);
      const r = spawnChecked(process.execPath, [join(SITE, 'build.mjs')], {
        encoding: 'utf8', env: { ...process.env, STATFEED_SITE_LIVE_DIR: dir },
      });
      assert.equal(r.status, 0, `isolated build (${dir}) failed:\n${r.stderr}`);
      const latest = JSON.parse(readFileSync(join(dir, 'latest.json'), 'utf8'));
      assert.equal(latest.fita, `/live/${nova}`,
        `latest.json pointed at "${latest.fita}", but the tape with the larger epoch in its name was "${nova}" — the highlight must come from the name, not the mtime`);
      assert.equal(latest.gravadaEm, new Date(epochOf(nova)).toISOString());
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  }
  // (e) cross-build idempotency: the build runs over the SAME site/live/ across many separate
  // invocations (every dev build, every --deploy, with a tape sitting there between deploys). Masking an ALREADY-masked tape
  // must write nothing: it would still bump mtime, and the mtime is what a copy or a backup tool reads. (It does not decide
  // the highlight — the name does — but a rewrite of byte-identical content is still a write to the author's file.)
  {
    const dir = mk('statfeed-site-live-');
    try {
      const nomeA = tapeAt(1); // the larger epoch: the highlight
      const nomeB = tapeAt(61);
      writeFileSync(join(dir, nomeA),
        linhaLiveFixture([jogadorFixture({ primaryId: 'Steam|me|0', name: 'Fixture_Build_Duplo' })]));
      writeFileSync(join(dir, nomeB),
        linhaLiveFixture([jogadorFixture({ primaryId: 'Steam|me|0', name: 'Fixture_Build_Duplo' })]));
      const agoraS = Date.now() / 1000;
      utimesSync(join(dir, nomeA), agoraS, agoraS);
      utimesSync(join(dir, nomeB), agoraS - 3600, agoraS - 3600); // 1h "ago"
      const mtimeOriginal = (nome) => statSync(join(dir, nome)).mtimeMs;
      const antes = { a: mtimeOriginal(nomeA), b: mtimeOriginal(nomeB) };
      const rodarBuild = () => {
        const r = spawnChecked(process.execPath, [join(SITE, 'build.mjs')], {
          encoding: 'utf8', env: { ...process.env, STATFEED_SITE_LIVE_DIR: dir },
        });
        assert.equal(r.status, 0, `isolated build (${dir}) failed:\n${r.stderr}`);
        return JSON.parse(readFileSync(join(dir, 'latest.json'), 'utf8'));
      };
      const latest1 = rodarBuild();
      const latest2 = rodarBuild(); // SAME directory, no new tape
      assert.equal(latest1.fita, `/live/${nomeA}`,
        'build 1: latest.json did not point at the tape with the larger epoch');
      assert.deepEqual(latest2, latest1,
        `build 2 (same directory, no new tape) produced a DIFFERENT latest.json than build 1 -> ` +
        `${JSON.stringify(latest2)} vs ${JSON.stringify(latest1)}`);
      assert.equal(mtimeOriginal(nomeA), antes.a,
        `${nomeA}: mtime changed after 2 builds — masking an already-masked tape must not touch mtime`);
      assert.equal(mtimeOriginal(nomeB), antes.b,
        `${nomeB}: mtime changed after 2 builds — masking an already-masked tape must not touch mtime`);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  }
  // (f) EVERY account of the author is relabeled, and --deploy refuses a tape
  // that could still carry a real nick. Fixture nicks below are invented, never a real player's;
  // third parties carry the public synthetic call-signs, which is what the gate really publishes.
  {
    const line = (msg, dt = 0) => `${JSON.stringify({ dt, msg })}\n`;
    const NICK_X = 'Fixture_Account_X';
    const NICK_Y = 'Fixture_Account_Y';
    const twoAccountTape = (idX, idY) =>
      line({ type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false,
        players: [jogadorFixture({ primaryId: idX, name: NICK_X }), jogadorFixture({ primaryId: 'Epic|s1|0', name: 'Halcyon' })],
        lastGoal: null, matchGoals: [] }) +
      // second account only shows up in the MIDDLE of the tape
      line({ type: 'live', phase: 'live', score: [1, 0], clock: 200, overtime: false,
        players: [jogadorFixture({ primaryId: idX, name: NICK_X }), jogadorFixture({ primaryId: idY, name: NICK_Y, attacker: NICK_X }),
          jogadorFixture({ primaryId: 'Epic|s1|0', name: 'Halcyon' })],
        lastGoal: { playerName: NICK_Y }, matchGoals: [{ playerName: NICK_X }] }, 100) +
      line({ type: 'feed', playerName: NICK_Y }, 10) +
      line({ type: 'goal', goal: { playerName: NICK_X }, history: [{ playerName: NICK_Y }, { playerName: 'Halcyon' }] }, 10) +
      // (no `reencontro` line here: the gate does not publish that type by default and lock 4b refuses
      // it; the second account still shows up in live/feed/goal/match-ended above. Reencontro relabeling stays unit-tested.)
      line({ type: 'match-ended', scores: [{ name: NICK_X }, { name: NICK_Y }, { name: 'Halcyon' }] }, 10);
    const ownerLive = (name, id = 'Steam|me|0') => line({ type: 'live', phase: 'live', players: [jogadorFixture({ primaryId: id, name })] });
    const thirdLive = (name, id = 'Epic|s1|0') => line({ type: 'live', phase: 'live', players: [jogadorFixture({ primaryId: id, name })] });
    const fakeDistF = mk('statfeed-fake-dist-t6-');
    writeFileSync(join(fakeDistF, 'index.html'), '<script src="/assets/FAKE.js"></script>\n');
    mkdirSync(join(fakeDistF, 'assets'));
    writeFileSync(join(fakeDistF, 'assets', 'FAKE.js'), '');
    const run = (dir, { deploy = false } = {}) => spawnChecked(process.execPath,
      [join(SITE, 'build.mjs'), ...(deploy ? ['--deploy'] : [])],
      { encoding: 'utf8', env: { ...process.env, STATFEED_SITE_LIVE_DIR: dir, STATFEED_WEB_DIST: fakeDistF, STATFEED_WEB_DIST_TESTE: '1' } });
    const inTmpDir = (fn) => {
      const dir = mk('statfeed-site-live-');
      try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
    };
    // tape names: `session-<epoch>.ndjson` (lock 6), one memoized minutes-ago per label so every case can say "the tape called X"
    // and the file keeps the same name across builds; the ages below matter where a test needs an ORDER (old-dirty < old-good < new-bad)
    const tnAges = { 'old-good': 120, 'new-bad': 60, 'old-dirty': 180 };
    const tnMemo = new Map();
    const tn = (label) => {
      if (!tnMemo.has(label)) tnMemo.set(label, tnAges[label] ?? 200 + tnMemo.size);
      return tapeAt(tnMemo.get(label));
    };
    const latestOf = (dir) => JSON.parse(readFileSync(join(dir, 'latest.json'), 'utf8'));
    const previewHtml = () => readFileSync(join(SITE, 'live-preview.html'), 'utf8');
    try {
      // mid-tape: two accounts (different platforms; same platform, index 0 and 1).
      for (const [idX, idY] of [['Steam|me|0', 'Epic|me|0'], ['Steam|me|0', 'Steam|me|1']]) {
        inTmpDir((dir) => {
          writeFileSync(join(dir, tn('two')), twoAccountTape(idX, idY));
          const r = run(dir, { deploy: true }); // a clean two-account tape also passes every lock
          assert.equal(r.status, 0, `${idX}+${idY}: --deploy over a clean two-account tape failed:\n${r.stderr}`);
          const pub = readFileSync(join(dir, tn('two')), 'utf8');
          assert.ok(!pub.includes(NICK_X) && !pub.includes(NICK_Y), `${idX}+${idY}: a real nick survived in the published tape`);
          assert.ok(pub.includes('Halcyon'), 'a third party must keep its synthetic name');
          assert.ok(previewHtml().includes(`fita=/live/${tn('two')}&amp;me=You`), 'me= must be the label');
          // the text of the page is the SAME in both states and true in both: with a recording the frame plays it, without one it plays the
          // EXAMPLE demo, and the lede says so; no promise of a real or live match anywhere in the generated page
          assert.ok(/marked EXAMPLE instead of a real match/.test(previewHtml()) && !/Real matches|including live/.test(previewHtml()), 'with a tape: the lede is the two-state one');
          assert.ok(/not a live stream/i.test(previewHtml()) && /marked EXAMPLE when there is no recording/.test(previewHtml()), 'with a tape: the og/twitter description is the two-state one');
          // idempotency: a second build changes neither content nor mtime of the relabeled tape
          const before = { txt: pub, mtime: statSync(join(dir, tn('two'))).mtimeMs };
          assert.equal(run(dir, { deploy: true }).status, 0);
          assert.equal(readFileSync(join(dir, tn('two')), 'utf8'), before.txt, 'second build changed the content');
          assert.equal(statSync(join(dir, tn('two'))).mtimeMs, before.mtime, 'second build changed the mtime');
        });
      }
      // lock 2: no `|me|` + --deploy -> refuse, file named, name NOT printed; without the tape it passes.
      inTmpDir((dir) => {
        const LEAK = 'Fixture_Feed_InTheClear';
        writeFileSync(join(dir, tn('no-owner')), thirdLive('Halcyon') + line({ type: 'feed', playerName: LEAK }, 5));
        const r = run(dir, { deploy: true });
        assert.notEqual(r.status, 0, 'lock 2: --deploy with a tape without "|me|" had to fail');
        assert.ok(r.stderr.includes(tn('no-owner')), `lock 2: the message must name the file -> ${r.stderr}`);
        assert.ok(!r.stderr.includes(LEAK) && !r.stdout.includes(LEAK), 'lock 2: the message leaked a name');
        // a tape the allow-list (lock 3) alone would let through is still refused by lock 2:
        // the two locks are independent, this is the one only lock 2 catches
        writeFileSync(join(dir, tn('no-owner')), thirdLive('Halcyon') + line({ type: 'feed', playerName: 'Halcyon' }, 5));
        const r2 = run(dir, { deploy: true });
        assert.notEqual(r2.status, 0, 'lock 2 alone: a tape with no "|me|" had to fail even when every name is allowed');
        assert.ok(r2.stderr.includes(tn('no-owner')));
        // without --deploy: today's warning and fallback, exit 0
        const dev = run(dir);
        assert.equal(dev.status, 0, `lock 2 must not exist without --deploy:\n${dev.stderr}`);
        assert.ok(dev.stderr.includes('has no "|me|0" player'));
        rmSync(join(dir, tn('no-owner')));
        assert.equal(run(dir, { deploy: true }).status, 0, 'with the tape removed the deploy build must pass');
      });
      // lock 3 (allow-list): a real-looking name outside the allow-list refuses; the label, a
      // synthetic call-sign, an id-less player and null/empty/absent names pass.
      inTmpDir((dir) => {
        const LOOSE = 'Fixture_Loose_Name';
        writeFileSync(join(dir, tn('loose')), ownerLive('Fixture_Owner') + line({ type: 'feed', playerName: LOOSE }, 5));
        const r = run(dir, { deploy: true });
        assert.notEqual(r.status, 0, 'lock 3: a loose name had to refuse --deploy');
        assert.ok(r.stderr.includes(tn('loose')) && !r.stderr.includes(LOOSE), `lock 3: file yes, name no -> ${r.stderr}`);
        assert.equal(run(dir).status, 0, 'lock 3 must not exist without --deploy');
        // a REAL nick in players[].name wearing a synthetic token: consistent, but not on the allow-list
        writeFileSync(join(dir, tn('loose')), ownerLive('Fixture_Owner') + thirdLive(LOOSE) + line({ type: 'feed', playerName: LOOSE }, 5));
        assert.notEqual(run(dir, { deploy: true }).status, 0, 'lock 3: a real nick under a gate token had to refuse');
        // a real id (not a gate token) refuses even with an allowed name
        writeFileSync(join(dir, tn('loose')), ownerLive('Fixture_Owner') + thirdLive('Comet', 'Steam|76561100000000001|0'));
        assert.notEqual(run(dir, { deploy: true }).status, 0, 'lock 3: a non-token primaryId had to refuse');
        // clean: synthetic names with token, a lobby player WITHOUT id, null/empty/absent playerName
        writeFileSync(join(dir, tn('loose')), ownerLive('Fixture_Owner') + thirdLive('Comet') +
          line({ type: 'live', phase: 'intro', players: [{ name: 'Cinder', team: 1 }] }, 5) +
          line({ type: 'feed', playerName: 'Cinder' }, 5) + line({ type: 'feed', playerName: null }, 5) +
          line({ type: 'feed', playerName: '' }, 5) + line({ type: 'feed' }, 5));
        assert.equal(run(dir, { deploy: true }).status, 0, 'lock 3: synthetic names (with or without a token), null/empty/absent must pass');
      });
      // fail closed: the relabel cannot reach a `|me|` name written with a JSON escape (the file has
      // é, the substitution looks for the literal character) -> exit != 0, even WITHOUT --deploy,
      // and the message never carries the nick.
      inTmpDir((dir) => {
        writeFileSync(join(dir, tn('escaped')),
          '{"dt":0,"msg":{"type":"live","phase":"live","players":[{"primaryId":"Steam|me|0","name":"Fixture_Account_\\u00e9"}]}}\n');
        for (const deploy of [false, true]) {
          const r = run(dir, { deploy });
          assert.notEqual(r.status, 0, `fail closed (deploy=${deploy}): a surviving "|me|" name had to stop the build`);
          assert.ok(r.stderr.includes(tn('escaped')) && !r.stderr.includes('Fixture_Account_'), `message must name the file, not the nick -> ${r.stderr}`);
        }
      });
      // a refused tape never becomes the highlight; every tape is checked, not just the newest.
      inTmpDir((dir) => {
        const nowS = Date.now() / 1000;
        writeFileSync(join(dir, tn('old-good')), ownerLive('Fixture_Owner'));
        writeFileSync(join(dir, tn('new-bad')), ownerLive('Fixture_Owner') + line({ type: 'feed', playerName: 'Fixture_Loose_Name' }, 5));
        utimesSync(join(dir, tn('old-good')), nowS - 3600, nowS - 3600);
        utimesSync(join(dir, tn('new-bad')), nowS, nowS);
        const r = run(dir, { deploy: true });
        assert.notEqual(r.status, 0, 'a refused newest tape had to fail the build');
        assert.equal(latestOf(dir).fita, `/live/${tn('old-good')}`, 'latest.json must skip the refused tape and take the older good one');
        assert.ok(previewHtml().includes(`fita=/live/${tn('old-good')}`), 'the preview iframe pointed at a refused tape');
        // only tape refused -> the zero state, never the refused one
        rmSync(join(dir, tn('old-good')));
        assert.notEqual(run(dir, { deploy: true }).status, 0);
        assert.deepEqual(latestOf(dir), ZERO_LATEST, 'with the only tape refused latest.json must be the zero state');
        assert.ok(!previewHtml().includes(tn('new-bad')) && !previewHtml().includes('&amp;me='), 'the preview must not carry a refused tape');
        // two tapes, the OLDER one dirty and the newer one clean -> refused, naming the old one
        writeFileSync(join(dir, tn('new-bad')), ownerLive('Fixture_Owner'));
        writeFileSync(join(dir, tn('old-dirty')), thirdLive('Halcyon') + line({ type: 'feed', playerName: 'Halcyon' }, 5));
        utimesSync(join(dir, tn('old-dirty')), nowS - 7200, nowS - 7200);
        const r2 = run(dir, { deploy: true });
        assert.notEqual(r2.status, 0, 'an older dirty tape must refuse the deploy too');
        assert.ok(r2.stderr.includes(tn('old-dirty')) && !r2.stderr.includes(tn('new-bad')), `wrong file named -> ${r2.stderr}`);
        assert.equal(latestOf(dir).fita, `/live/${tn('new-bad')}`, 'the clean newest tape stays the highlight');
      });
      // lock 1 does not abort in the middle of the loop — every OTHER tape is still relabeled.
      inTmpDir((dir) => {
        const NICK = 'Fixture_Account_Z';
        writeFileSync(join(dir, tn('a-escaped')),
          '{"dt":0,"msg":{"type":"live","phase":"live","players":[{"primaryId":"Steam|me|0","name":"Fixture_Esc_\\u00e9"}]}}\n');
        writeFileSync(join(dir, tn('b-plain')), ownerLive(NICK));
        writeFileSync(join(dir, tn('c-plain')), ownerLive(NICK));
        assert.notEqual(run(dir).status, 0);
        for (const f of [tn('b-plain'), tn('c-plain')]) {
          assert.ok(!readFileSync(join(dir, f), 'utf8').includes(NICK), `${f} was left unrelabeled because another tape stopped the build`);
        }
        assert.notEqual(latestOf(dir).fita, `/live/${tn('a-escaped')}`, 'a tape that failed lock 1 became the highlight');
      });
      // an unparseable non-empty line is refused under --deploy (a recording cut mid-write).
      inTmpDir((dir) => {
        const NICK = 'Fixture_Account_Cut';
        const head = ownerLive(NICK);
        const cuts = {
          [tn('cut-open')]: `${head}{"dt":5,"msg":{"type":"feed","playerName":"${NICK}`,
          [tn('cut-closed')]: `${head}{"dt":5,"msg":{"type":"feed","playerName":"${NICK}"`,
          [tn('cut-loose')]: `${head}{"dt":5,"msg":{"type":"feed","playerName":"Fixture_Loose_Cut"`,
        };
        for (const [file, body] of Object.entries(cuts)) {
          writeFileSync(join(dir, file), body);
          const r = run(dir, { deploy: true });
          assert.notEqual(r.status, 0, `${file}: --deploy over a tape with a partial line had to fail`);
          assert.ok(r.stderr.includes(file) && !r.stderr.includes('Fixture_'), `${file}: file yes, content no -> ${r.stderr}`);
          const dev = run(dir); // without --deploy: a warning, not an error
          assert.equal(dev.status, 0, `${file}: the dev build must not fail on a partial line:\n${dev.stderr}`);
          assert.ok(dev.stderr.includes('not valid JSON'), `${file}: the dev build must warn`);
          rmSync(join(dir, file));
        }
      });
      // the gate does not publish `reencontro` (it carried the history of earlier sessions), so
      // lock 4b refuses a tape that has one. File named, nick never printed.
      // (The relabel of a reencontro-only author name is still unit-tested below, for the day the card comes back.)
      inTmpDir((dir) => {
        const NICK = 'Fixture_Reencontro_Only';
        writeFileSync(join(dir, tn('reencontro')), thirdLive('Halcyon') + line({ type: 'reencontro', primaryId: 'Epic|me|1', name: NICK }, 5));
        const r = run(dir, { deploy: true });
        assert.notEqual(r.status, 0, 'a tape with a reencontro had to be refused by lock 4b');
        assert.ok(r.stderr.includes(tn('reencontro')) && r.stderr.includes('does not publish'), `lock 4b: file and reason -> ${r.stderr}`);
        // the tape is the author's recording — the message says MOVE it out, never remove it
        assert.ok(r.stderr.includes('move it out of site/live/') && !r.stderr.includes('Remove it'), `lock 4b: move, never delete -> ${r.stderr}`);
        assert.ok(!r.stderr.includes(NICK) && !r.stdout.includes(NICK), 'lock 4b: the message leaked a name');
        // the protection this case asserts: the build relabels the author ON DISK before any lock runs, and
        // a refused tape stays in site/live/ — so the nick must not survive in it
        assert.ok(!readFileSync(join(dir, tn('reencontro')), 'utf8').includes(NICK), 'the reencontro-only owner nick survived');
      });
      // a `|me|` carrier with no name has no nick to relabel — not a lock-1 error; the tape is
      // simply "no author" (fallback in the dev build, refused by lock 2 under --deploy).
      inTmpDir((dir) => {
        writeFileSync(join(dir, tn('nameless')),
          line({ type: 'live', phase: 'live', players: [{ primaryId: 'Steam|me|0', name: null, team: 0 }, { primaryId: 'Epic|s1|0', name: 'Halcyon', team: 1 }] }));
        const dev = run(dir);
        assert.equal(dev.status, 0, `a nameless "|me|" carrier must not break the dev build:\n${dev.stderr}`);
        assert.deepEqual(latestOf(dir), ZERO_LATEST, 'a tape with only a nameless "|me|" is not a highlight');
        assert.notEqual(run(dir, { deploy: true }).status, 0, 'under --deploy that tape has no usable owner: lock 2');
      });
      // the live-dir seam is only for tests under --deploy — same guard as STATFEED_WEB_DIST.
      inTmpDir((dir) => {
        const r = spawnChecked(process.execPath, [join(SITE, 'build.mjs'), '--deploy'], {
          encoding: 'utf8', env: { ...process.env, STATFEED_SITE_LIVE_DIR: dir, STATFEED_WEB_DIST: '', STATFEED_WEB_DIST_TESTE: '' },
        });
        assert.notEqual(r.status, 0, '--deploy with STATFEED_SITE_LIVE_DIR and without opt-in had to fail');
        assert.ok(r.stderr.includes('STATFEED_SITE_LIVE_DIR'), `the message must name the env -> ${r.stderr}`);
      });
      // wrangler uploads site/live/ whole — any entry that is not *.ndjson/latest.json is refused.
      inTmpDir((dir) => {
        const NICK = 'Fixture_Backup_Nick';
        writeFileSync(join(dir, tn('good')), ownerLive('Fixture_Owner'));
        assert.equal(run(dir, { deploy: true }).status, 0, 'only *.ndjson + latest.json must pass');
        for (const stray of [`${tn('good')}.bak`, `${tn('good')}.orig`, tn('good').toUpperCase(), `${tn('good')}~`]) {
          writeFileSync(join(dir, stray), ownerLive(NICK));
          const r = run(dir, { deploy: true });
          assert.notEqual(r.status, 0, `${stray}: a stray copy had to refuse --deploy`);
          assert.ok(r.stderr.includes(stray) && !r.stderr.includes(NICK), `${stray}: entry named, nick not -> ${r.stderr}`);
          const dev = run(dir);
          assert.equal(dev.status, 0, `${stray}: the dev build must only warn:\n${dev.stderr}`);
          assert.ok(dev.stderr.includes(stray), `${stray}: the dev build must warn`);
          rmSync(join(dir, stray));
        }
        mkdirSync(join(dir, 'strange-folder'));
        const r = run(dir, { deploy: true });
        assert.notEqual(r.status, 0, 'a folder in site/live/ had to refuse --deploy');
        assert.ok(r.stderr.includes('strange-folder'));
        rmSync(join(dir, 'strange-folder'), { recursive: true });
        assert.equal(run(dir, { deploy: true }).status, 0, 'back to only tapes: must pass again');
      });
      // lines the name checks never inspect are refused under --deploy.
      inTmpDir((dir) => {
        const NICK = 'Fixture_Novel_Type_Nick';
        const bad = {
          [tn('unknown-type')]: line({ type: 'brand-new-event', playerName: NICK }, 5),
          [tn('no-msg')]: '{"dt":5}\n',
          [tn('no-type')]: `${JSON.stringify({ dt: 5, msg: { playerName: NICK } })}\n`,
        };
        for (const [file, extra] of Object.entries(bad)) {
          writeFileSync(join(dir, file), ownerLive('Fixture_Owner') + extra);
          const r = run(dir, { deploy: true });
          assert.notEqual(r.status, 0, `${file}: had to refuse --deploy`);
          assert.ok(r.stderr.includes(file) && !r.stderr.includes(NICK), `${file}: file yes, nick no -> ${r.stderr}`);
          if (file === tn('unknown-type')) assert.ok(r.stderr.includes('brand-new-event'), 'the unknown TYPE name must be in the message');
          assert.equal(run(dir).status, 0, `${file}: the dev build must not fail`);
          rmSync(join(dir, file));
        }
        // the published relayed types that carry no player field (status, phase, session-ended) are accepted; the others are covered by the
        // field-table tests (`tournament-advance` is refused by lock 4b below)
        writeFileSync(join(dir, tn('relayed')), ownerLive('Fixture_Owner') +
          ['status', 'phase', 'session-ended'].map((type) => line({ type }, 5)).join(''));
        assert.equal(run(dir, { deploy: true }).status, 0, 'status/phase/session-ended must pass');
        // ...and the types the gate does not publish are refused (lock 4b)
        writeFileSync(join(dir, tn('relayed')), ownerLive('Fixture_Owner') + line({ type: 'tournament-advance' }, 5));
        const rt = run(dir, { deploy: true });
        assert.notEqual(rt.status, 0, 'tournament-advance had to be refused by lock 4b');
        assert.ok(rt.stderr.includes(tn('relayed')) && rt.stderr.includes('tournament-advance'), `lock 4b: file and type -> ${rt.stderr}`);
      });
      // ---- lock 6 (age by the epoch in the name), the zero state and the dev build that warns ----
      const atAge = (ageMs) => `session-${Date.now() - ageMs}.ndjson`; // the build's clock is the test's: a few seconds of slack, never more
      const textOf = (r) => `${r.stdout}\n${r.stderr}`;
      // zero tapes: --deploy passes, the pointer says zero, the iframe asks for the showcase with no `me=`
      inTmpDir((dir) => {
        const r = run(dir, { deploy: true });
        assert.equal(r.status, 0, `zero tapes: --deploy had to pass:\n${r.stderr}`);
        assert.deepEqual(latestOf(dir), ZERO_LATEST);
        assert.ok(previewHtml().includes(ZERO_SRC) && !iframeSrc(previewHtml()).includes('fita=') && !iframeSrc(previewHtml()).includes('me='));
      });
      // the only tape is expired: refused, never the highlight; --deploy fails closed naming the FILE and nothing of the content;
      // nothing is deleted or moved, and the only rewrite is the relabel of the author's nick; the dev build warns and falls to the zero state
      inTmpDir((dir) => {
        const OLD = atAge(90 * DAY_MS + 6 * 60 * MIN);
        writeFileSync(join(dir, OLD), ownerLive('Fixture_Owner_Expired'));
        const before = { txt: readFileSync(join(dir, OLD), 'utf8') };
        const r = run(dir, { deploy: true });
        assert.notEqual(r.status, 0, 'an expired tape had to fail --deploy');
        assert.ok(r.stderr.includes(OLD) && r.stderr.includes('90 days'), `file and reason -> ${r.stderr}`);
        assert.ok(!textOf(r).includes('Fixture_Owner_Expired') && !textOf(r).includes('Fixture_'), 'the message leaked content');
        assert.deepEqual(latestOf(dir), ZERO_LATEST, 'an expired tape became the highlight');
        assert.ok(previewHtml().includes(ZERO_SRC) && !previewHtml().includes(OLD), 'the preview pointed at an expired tape');
        assert.deepEqual(readdirSync(dir).filter((f) => f !== 'latest.json'), [OLD], 'the build moved or deleted a tape that is the author\'s');
        // the only change the build may make to the tape is the relabel of the author's nick (done before the locks, as always)
        assert.equal(readFileSync(join(dir, OLD), 'utf8'), before.txt.replace('Fixture_Owner_Expired', 'You'));
        const dev = run(dir);
        assert.equal(dev.status, 0, `the dev build must only warn:\n${dev.stderr}`);
        assert.ok(dev.stderr.includes(`warning: ${OLD}`) && dev.stderr.includes('90 days'), `the dev build must warn with file and reason -> ${dev.stderr}`);
        assert.ok(!textOf(dev).includes('Fixture_'));
        assert.deepEqual(latestOf(dir), ZERO_LATEST, 'dev build: an expired tape became the highlight');
        assert.ok(previewHtml().includes(ZERO_SRC));
      });
      // a tape 90 days minus 6 hours old still publishes; a tape from the future and names without an epoch never do
      inTmpDir((dir) => {
        const EDGE = atAge(90 * DAY_MS - 6 * 60 * MIN); // hours of margin: ten serial builds under `nice 19` must not cross the edge (the exact edge is the pure function's test)
        writeFileSync(join(dir, EDGE), ownerLive('Fixture_Owner'));
        assert.equal(run(dir, { deploy: true }).status, 0, '90 days minus 6 h had to publish');
        assert.equal(latestOf(dir).fita, `/live/${EDGE}`);
        for (const [bad, why] of [[atAge(-DAY_MS), 'future'], ['tape-a.ndjson', 'no epoch'], ['session-abc.ndjson', 'letters'], [`${atAge(MIN)}.json`, 'stray']]) {
          writeFileSync(join(dir, bad), ownerLive('Fixture_Owner'));
          const r = run(dir, { deploy: true });
          assert.notEqual(r.status, 0, `${why}: had to fail --deploy`);
          assert.ok(r.stderr.includes(bad), `${why}: the file must be named -> ${r.stderr}`);
          const dev = run(dir);
          assert.equal(dev.status, 0, `${why}: the dev build must only warn:\n${dev.stderr}`);
          assert.ok(dev.stderr.includes(bad), `${why}: the dev build must warn naming the file`);
          assert.equal(latestOf(dir).fita, `/live/${EDGE}`, `${why}: a refused tape became the highlight`);
          rmSync(join(dir, bad));
        }
        // the only tape has an unreadable name: zero, whatever its content and mtime say
        rmSync(join(dir, EDGE));
        writeFileSync(join(dir, 'tape-a.ndjson'), ownerLive('Fixture_Owner'));
        run(dir);
        assert.deepEqual(latestOf(dir), ZERO_LATEST, 'a name without an epoch never becomes the highlight');
      });
      // two valid tapes: the larger epoch wins whatever the mtimes say (and also under --deploy)
      inTmpDir((dir) => {
        const [oldE, newE] = [tn('v-old'), tn('v-new')].sort();
        writeFileSync(join(dir, oldE), ownerLive('Fixture_Owner'));
        writeFileSync(join(dir, newE), ownerLive('Fixture_Owner'));
        const nowS = Date.now() / 1000;
        utimesSync(join(dir, oldE), nowS, nowS);
        utimesSync(join(dir, newE), nowS - 7200, nowS - 7200);
        assert.equal(run(dir, { deploy: true }).status, 0);
        assert.equal(latestOf(dir).fita, `/live/${newE}`, 'the highlight is the larger epoch, not the newer mtime');
        assert.equal(latestOf(dir).gravadaEm, new Date(epochOf(newE)).toISOString());
        assert.ok(previewHtml().includes(`fita=/live/${newE}&amp;me=You`));
      });
      // the dev build warns for a tape lock 3 refuses (a loose name) and never highlights it; the dev warnings of the other locks are
      // asserted in their own blocks (the age warning in the block above this one, the no-`|me|` warning in the block below it)
      inTmpDir((dir) => {
        const GOOD = tn('dev-good'); // older, clean
        const BAD = atAge(MIN); // the NEWEST, but a loose name (lock 3): a missing exclusion would make it the highlight
        writeFileSync(join(dir, GOOD), ownerLive('Fixture_Owner'));
        writeFileSync(join(dir, BAD), ownerLive('Fixture_Owner') + line({ type: 'feed', playerName: 'Fixture_Loose_Name' }, 5));
        const dev = run(dir);
        assert.equal(dev.status, 0, `the dev build must only warn:\n${dev.stderr}`);
        assert.ok(dev.stderr.includes(`warning: ${BAD}`), `the dev build must warn about the loose-name tape -> ${dev.stderr}`);
        assert.ok(!dev.stderr.includes('Fixture_Loose_Name'), 'the dev warning leaked a value');
        assert.equal(latestOf(dir).fita, `/live/${GOOD}`, 'dev build: a tape lock 3 refuses became the highlight');
      });
      // a NEWER valid tape with no `|me|` player: refused (warning in dev, error under --deploy); the highlight falls to the OLDER valid one
      inTmpDir((dir) => {
        const OLDER = tn('older-with-owner');
        const NEWER = atAge(MIN);
        writeFileSync(join(dir, OLDER), ownerLive('Fixture_Owner'));
        writeFileSync(join(dir, NEWER), thirdLive('Halcyon'));
        const dev = run(dir);
        assert.equal(dev.status, 0, `the dev build must only warn:\n${dev.stderr}`);
        assert.ok(dev.stderr.includes(`warning: ${NEWER} has no "|me|0" player`), `the dev build must warn about the newer tape -> ${dev.stderr}`);
        assert.equal(latestOf(dir).fita, `/live/${OLDER}`, 'the highlight must fall to the older valid tape');
        assert.ok(previewHtml().includes(`fita=/live/${OLDER}&amp;me=You`));
        const r = run(dir, { deploy: true });
        assert.notEqual(r.status, 0, '--deploy still refuses the tape without an owner');
        assert.ok(r.stderr.includes(NEWER) && !r.stderr.includes(OLDER), `only the newer tape is named -> ${r.stderr}`);
        assert.equal(latestOf(dir).fita, `/live/${OLDER}`);
      });
      // lock 4b in the dev build: an old-format tape (a reencounter with history) warns and is not the highlight
      inTmpDir((dir) => {
        const OLDFMT = atAge(MIN);
        writeFileSync(join(dir, OLDFMT), ownerLive('Fixture_Owner') + line({ type: 'reencontro', primaryId: 'Epic|s1|0', name: 'Comet', encounters: 2, history: [{ matchGuid: 'REAL-GUID-1' }] }, 5));
        const dev = run(dir);
        assert.equal(dev.status, 0);
        assert.ok(dev.stderr.includes(OLDFMT) && dev.stderr.includes('move it out of site/live/') && !dev.stderr.includes('REAL-GUID'), `dev must warn, file yes, content no -> ${dev.stderr}`);
        assert.deepEqual(latestOf(dir), ZERO_LATEST, 'dev build: an old-format tape became the highlight');
        const r = run(dir, { deploy: true });
        assert.notEqual(r.status, 0, '--deploy still refuses it');
        assert.ok(r.stderr.includes('move it out of site/live/'));
      });
    } finally {
      rmSync(fakeDistF, { recursive: true, force: true, maxRetries: 3 });
    }
  }
} finally {
  // the isolated builds above left site/live-preview.html pointing at their fixtures — rebuild it over the EMPTY isolated
  // folder: the zero state, which is what is versioned, so the tree is not dirty after the suite. The checkout's site/live/
  // (the author's recording) is never written by this file and its tapes are never opened: every build has its own temporary folder, and the scan of section 9 skips *.ndjson (it does read the tracked pointer site/live/latest.json, a few bytes).
  const restaurar = spawnChecked(process.execPath, [join(SITE, 'build.mjs')], { encoding: 'utf8', env: { ...process.env, STATFEED_SITE_LIVE_DIR: liveVazia } });
  assert.equal(restaurar.status, 0, `restore build (empty isolated site/live/) failed:\n${restaurar.stderr}`);
}

await tick();
// 5. the old privacidade.html can't come back
assert.ok(!existsSync(join(SITE, 'privacidade.html')), 'privacidade.html should have disappeared');

await tick();
// 6. sitemap.xml: (11 languages x 8 pages) + the EN-only ones (1 <url> each, no xhtml:link —
// there's no alternate in any other language for them), each i18n block with 12 xhtml:link
const sitemapPath = join(SITE, 'sitemap.xml');
assert.ok(existsSync(sitemapPath), 'sitemap.xml was not generated');
const sitemapXml = readFileSync(sitemapPath, 'utf8');
const urlCount = (sitemapXml.match(/<url>/g) || []).length;
const expectedUrls = LANGS.length * PAGES.length + EN_ONLY_PAGES.length;
assert.equal(urlCount, expectedUrls, `sitemap.xml: ${urlCount} <url>, expected ${expectedUrls}`);
const enOnlyLocs = EN_ONLY_PAGES.map((p) => `https://statfeed.gg/${p.replace(/\.html$/, '')}`);
for (const block of sitemapXml.split('<url>').slice(1)) {
  const links = (block.match(/<xhtml:link /g) || []).length;
  const isEnOnly = enOnlyLocs.some((loc) => block.includes(`<loc>${loc}</loc>`));
  assert.equal(links, isEnOnly ? 0 : LANGS.length + 1,
    `sitemap.xml: <url> block with ${links} xhtml:link, expected ${isEnOnly ? 0 : LANGS.length + 1}`);
}
assert.ok(sitemapXml.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"'), 'sitemap.xml: missing xmlns:xhtml');
// pretty-URL: no <loc> or xhtml:link can end in .html (same rule as canonical/og:url)
for (const m of sitemapXml.matchAll(/(?:<loc>|href=")([^<"]*)/g)) {
  assert.ok(!m[1].endsWith('.html'), `sitemap.xml: URL can't end in .html -> ${m[1]}`);
}

// 6b. site/latest.json: canonical version source for update-check (worker/update-check) —
// static, generated from the monorepo ROOT's package.json (server/package.json has no "version").
const latestJsonPath = join(SITE, 'latest.json');
assert.ok(existsSync(latestJsonPath), 'site/latest.json was not generated');
const latestJson = JSON.parse(readFileSync(latestJsonPath, 'utf8'));
const rootPkg = JSON.parse(readFileSync(join(SITE, '..', 'package.json'), 'utf8'));
assert.equal(Object.keys(latestJson).length, 1, 'site/latest.json: only "version", nothing else (by design)');
assert.equal(latestJson.version, rootPkg.version, 'site/latest.json: version does not match the root package.json');

// 7. robots.txt
const robotsPath = join(SITE, 'robots.txt');
assert.ok(existsSync(robotsPath), 'robots.txt was not generated');
const robotsTxt = readFileSync(robotsPath, 'utf8');
assert.ok(robotsTxt.includes('Allow: /'), 'robots.txt: missing Allow: /');
assert.ok(robotsTxt.includes('Sitemap: https://statfeed.gg/sitemap.xml'), 'robots.txt: missing Sitemap:');

// 8. _redirects rewrites /app/* to the HUD bundle (a single-route SPA — App.tsx picks
// the screen by pathname, there's no physical file per route) and _headers restricts frame-src
// on the page that embeds this bundle in an <iframe>.
const redirectsPath = join(SITE, '_redirects');
assert.ok(existsSync(redirectsPath), '_redirects does not exist — missing the /app/* rewrite');
const redirectsTxt = readFileSync(redirectsPath, 'utf8');
assert.match(redirectsTxt, /^\/app\/hud\s.*\b200\b/m,
  '_redirects: missing the real rewrite rule (/app/hud -> /app/ 200) — a comment citing /app/* doesn\'t count');
assert.match(redirectsTxt, /^\/app\/hud\/\*\s.*\b200\b/m,
  '_redirects: missing the SPA rule (/app/hud/* -> /app/ 200) — without it /app/hud/editor 404s');
const headersPath = join(SITE, '_headers');
assert.ok(existsSync(headersPath), '_headers does not exist — missing frame-src for /live-preview');
const headersTxt = readFileSync(headersPath, 'utf8');
assert.ok(headersTxt.includes('/live-preview') && headersTxt.includes("frame-src 'self'"),
  "_headers: missing \"frame-src 'self'\" for /live-preview");

await tick();
// 9. `docs/` doesn't ship in the public repo at all, so a link from Privacy to the traction-criteria ADR
// would be a 404: the page's own text is the only public source for the traction criteria, and the
// site can't cite the ADR or its docs folder. Its name is ASSEMBLED
// (not written out), same reason as REPO_ANTIGO right below: the literal appearing in this file
// would make a `git grep` for it (and publicar.mjs) flag a false positive inside
// the test that proves its absence. Scans EVERY generated site file — not just privacy.html —
// because the string could leak in more than one place; site/app is excluded (derived from
// web/, same exception as §4c). The files are found by walking site/ (every language folder), not from a list of languages;
// src/, node_modules/, this test file, media and tapes are skipped.
const BINARY_EXT = /\.(jpe?g|png|webp|mp4|gif|ico|woff2?|ttf)$/i;
function arquivosGerados(dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'src' || ent.name === 'app' || ent.name === 'node_modules' || ent.name === 'build.test.mjs') continue;
    // a tape in the checkout's site/live/ is the author's recording: this file never opens it (not even to scan it)
    if (ent.name.endsWith('.ndjson')) continue;
    const full = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...arquivosGerados(full));
    else if (!BINARY_EXT.test(ent.name)) out.push(full);
  }
  return out;
}
// Every GitHub account and repository the generated site links to is on this list: ours, and the third-party project the
// comparison page cites. A link anywhere else — an old private repository, a personal account — fails here, and this file
// never has to name it.
const GITHUB_OK = { 'luma-kama': ['statfeed'], lucassabena: ['rl-stats'] };
const ADR_TAG = ['ADR', '0004'].join(' ');
const DOCS_ADR = ['docs', 'adr'].join('/');
let githubLinks = 0;
for (const f of arquivosGerados(SITE)) {
  const txt = readFileSync(f, 'utf8');
  for (const m of txt.matchAll(/github\.com\/([\w.-]+)(?:\/([\w.-]+))?/gi)) {
    const owner = m[1].toLowerCase();
    const repo = m[2]?.toLowerCase().replace(/\.git$/, '');
    githubLinks++;
    assert.ok(Object.hasOwn(GITHUB_OK, owner) && (repo === undefined || GITHUB_OK[owner].includes(repo)),
      `${f}: links github.com/${m[1]}${m[2] ? `/${m[2]}` : ''}, neither ours nor a project the site cites — a private repository gives the public a 404, a personal account shows a name it must not see`);
  }
  assert.ok(!txt.includes(DOCS_ADR) && !txt.includes(ADR_TAG),
    `${f}: cites the traction-criteria ADR — it is not in the public repo, Privacy can't link or cite it`);
}
assert.ok(githubLinks > 0, 'no github.com link found in the generated site — the scan above went blind');

// 4f. tape-locks.mjs, unit level (pure functions) + the copies of lists derived from the mask source.
{
  const T = await import('./tape-locks.mjs');
  const l = (msg) => `${JSON.stringify({ dt: 0, msg })}\n`;
  const t = l({ type: 'live', players: [{ primaryId: 'Steam|me|0', name: 'A_fix' }, { primaryId: 'Epic|me|1', name: 'B_fix' }, { primaryId: 'Epic|s1|0', name: 'Comet' }] });
  assert.deepEqual(T.ownerNames(t).sort(), ['A_fix', 'B_fix']);
  assert.deepEqual(T.ownerNames(T.relabel(t, T.ownerNames(t))), [], 'already-relabeled tape has no real name left');
  assert.equal(T.relabel(T.relabel(t, ['A_fix', 'B_fix']), ['A_fix', 'B_fix']), T.relabel(t, ['A_fix', 'B_fix']));
  assert.equal(T.relabel(t, []), t, 'no names -> same string (caller skips the write)');
  // the author's names are read from EVERY message type that carries a token, not only `live`
  assert.deepEqual(T.ownerNames(l({ type: 'sfs-ledger', players: [{ primaryId: 'Epic|me|0', name: 'L_fix' }] })), ['L_fix'], 'sfs-ledger players must count');
  assert.deepEqual(T.ownerNames(l({ type: 'reencontro', primaryId: 'Epic|me|2', name: 'R_fix' })), ['R_fix'], 'reencontro must count');
  assert.equal(T.hasOwner(l({ type: 'reencontro', primaryId: 'Epic|me|2', name: 'R_fix' })), true);
  assert.equal(T.ownersWithoutLabel(l({ type: 'reencontro', primaryId: 'Epic|me|2', name: 'R_fix' })), 1);
  // a nameless or empty-named `|me|` carrier is neither an author nor a survivor
  const nameless = l({ type: 'live', players: [{ primaryId: 'Steam|me|0', name: null }, { primaryId: 'Steam|me|1' }, { primaryId: 'Steam|me|2', name: '' }] });
  assert.equal(T.ownersWithoutLabel(nameless), 0);
  assert.equal(T.hasOwner(nameless), false);
  assert.equal(T.lockNoOwner('x.ndjson', nameless).includes('x.ndjson'), true);
  assert.equal(T.lockNoOwner('x.ndjson', t), null);
  // unparseable lines: counted, content never in the message; blank lines are not lines
  assert.equal(T.parseTape('\n  \n').badLines, 0);
  const cut = `${t}{"dt":1,"msg":{"type":"feed","playerName":"Secret_fix`;
  assert.equal(T.parseTape(cut).badLines, 1);
  assert.ok(T.lockUnparseable('c.ndjson', cut).includes('c.ndjson') && !T.lockUnparseable('c.ndjson', cut).includes('Secret_fix'));
  assert.equal(T.lockUnparseable('c.ndjson', t), null);
  // lock 3 is blind to nothing the mask touches: a loose name in EACH field of each message type trips it
  const owner = { primaryId: 'Steam|me|0', name: 'You' };
  const cases = [
    { type: 'live', players: [owner, { primaryId: 'Epic|s1|0', name: 'Comet', attacker: 'Loose_fix' }] },
    { type: 'live', players: [owner, { primaryId: 'Epic|s1|0', name: 'Loose_fix' }] }, // real name under a synthetic token
    { type: 'live', players: [owner], lastGoal: { playerName: 'Loose_fix' } },
    { type: 'live', players: [owner], matchGoals: [{ playerName: 'Loose_fix' }] },
    { type: 'feed', playerName: 'Loose_fix' },
    { type: 'reencontro', name: 'Loose_fix' },
    { type: 'goal', goal: { playerName: 'Loose_fix' } },
    { type: 'goal', history: [{ playerName: 'Loose_fix' }] },
    { type: 'match-ended', scores: [{ name: 'Loose_fix' }] },
    { type: 'sfs-ledger', players: [{ name: 'Loose_fix' }] },
    { type: 'live', players: [{ primaryId: 'Steam|76561100000000001|0', name: 'Comet' }] }, // real id
    { type: 'reencontro', primaryId: 'Steam|76561100000000001|0', name: 'Comet' },
  ];
  for (const c of cases) {
    const txt = l({ type: 'live', players: [owner] }) + l(c);
    const msg = T.lockLooseName('y.ndjson', txt);
    assert.ok(msg?.includes('y.ndjson'), `lock 3 missed ${JSON.stringify(c)}`);
    assert.ok(!msg.includes('Loose_fix') && !msg.includes('76561198'), 'lock 3 message leaked a value');
  }
  // allow-list: the label and EVERY synthetic call-sign pass in every name field; id-less players pass
  for (const name of ['You', ...T.SYNTHETIC_NAMES]) {
    const txt = l({ type: 'live', players: [{ primaryId: 'Steam|me|0', name }, { name, attacker: name }], lastGoal: { playerName: name }, matchGoals: [{ playerName: name }] }) +
      l({ type: 'feed', playerName: name }) + l({ type: 'goal', goal: { playerName: name }, history: [{ playerName: name }] }) +
      l({ type: 'match-ended', scores: [{ name }] }) + l({ type: 'reencontro', primaryId: 'Epic|s3|0', name });
    assert.equal(T.lockLooseName('z.ndjson', txt), null, `${name} must be allowed`);
  }
  // the allow-list and the field lists are COPIES of shared/mask-names.ts: derive them from the source
  const source = readFileSync(join(SITE, '..', 'shared', 'mask-names.ts'), 'utf8');
  const noComments = source.split('\n').filter((x) => !/^\s*\/\//.test(x)).join('\n');
  const fromSource = (noComments.match(/export const SYNTHETIC_NAMES = \[([\s\S]*?)\];/)?.[1] ?? assert.fail('SYNTHETIC_NAMES not found in mask-names.ts'))
    .match(/'([^']+)'/g).map((q) => q.slice(1, -1));
  assert.deepEqual([...T.SYNTHETIC_NAMES], fromSource, 'SYNTHETIC_NAMES in site/tape-locks.mjs diverged from shared/mask-names.ts — lock 3 would refuse clean tapes or let a name through');
  // the generator may only hand out names from that list (it cycles, it never invents "Player N"):
  // if a second way to produce names appears, the allow-list is no longer the whole pattern.
  assert.equal((noComments.match(/SYNTHETIC_NAMES\[/g) ?? []).length, 2, 'mask-names.ts changed how synthetic names are produced — review the lock 3 allow-list');
  assert.ok(!/`Player\s*\$\{/.test(noComments) && !/'Player\s*'\s*\+/.test(noComments), 'mask-names.ts started generating "Player N" names — lock 3 would refuse them');
  // RELAYED_TYPES is a COPY of `RELAYED` in server/src/server.ts — derive it from the source
  const serverSource = readFileSync(join(SITE, '..', 'server', 'src', 'server.ts'), 'utf8');
  const relayed = (serverSource.match(/^const RELAYED = \[([^\]]*)\]/m)?.[1] ?? assert.fail('RELAYED not found in server.ts'))
    .match(/'([^']+)'/g).map((q) => q.slice(1, -1));
  assert.deepEqual([...T.RELAYED_TYPES].sort(), [...relayed].sort(), 'RELAYED_TYPES in site/tape-locks.mjs diverged from RELAYED in server/src/server.ts');
  assert.equal(T.lockUnknownShape('s.ndjson', t), null);
  assert.ok(T.lockUnknownShape('s.ndjson', `${t}{"dt":1}\n`).includes('1 line(s)'));
  assert.ok(T.lockUnknownShape('s.ndjson', `${t}${l({ type: 'nope-type', playerName: 'Secret_fix' })}`).includes('nope-type'));
  assert.ok(!T.lockUnknownShape('s.ndjson', `${t}${l({ type: 'nope-type', playerName: 'Secret_fix' })}`).includes('Secret_fix'));
  assert.deepEqual(T.lockStrayEntries([{ name: 'a.ndjson', isFile: true }, { name: 'latest.json', isFile: true }]), []);
  assert.equal(T.lockStrayEntries([{ name: 'a.ndjson', isFile: false }, { name: 'a.NDJSON', isFile: true }, { name: 'b.bak', isFile: true }]).length, 3);
  const body = (name) => noComments.match(new RegExp(`interface ${name}[^{]*\\{([^}]*)\\}`))?.[1] ?? assert.fail(`interface ${name} not found in mask-names.ts`);
  const keys = (b) => [...b.matchAll(/^\s*(\w+)\??:/gm)].map((m) => m[1]);
  const maskFields = keys(body('ComNome')).filter((k) => k !== 'primaryId').sort();
  const maskContainers = keys(body('MsgMascaravel')).filter((k) => k !== 'type').sort();
  const maskTypes = [...noComments.matchAll(/^\s*case '([\w-]+)':/gm)].map((m) => m[1]).sort();
  const paths = Object.values(T.NAME_FIELDS).flat();
  const siteFields = [...new Set(paths.map((c) => c.split('.').pop()))].sort();
  const siteContainers = [...new Set(paths.filter((c) => c.includes('.')).map((c) => c.split('.')[0].replace('[]', '')))].sort();
  assert.deepEqual(siteFields, maskFields, 'name fields in site/tape-locks.mjs diverged from shared/mask-names.ts (ComNome) — lock 3 would go blind');
  assert.deepEqual(siteContainers, maskContainers.filter((k) => !maskFields.includes(k)), 'containers diverged from shared/mask-names.ts (MsgMascaravel)');
  assert.deepEqual(Object.keys(T.NAME_FIELDS).sort(), maskTypes, 'message types diverged from the `case` list of maskNames()');

  // lock 6: the age of a tape, told by the `epoch` in its NAME (`session-<epoch>.ndjson`), never by mtime or
  // content. Pure function, `now` injected: the boundary is proven without a clock. The test clock is the only epoch source
  // here: a fixed epoch would expire 90 days after it was written and break this suite.
  {
    const DAY = 86_400_000;
    const now = Date.now();
    const at = (ageMs) => `session-${now - ageMs}.ndjson`;
    assert.equal(T.RETENTION_DAYS, 90);
    assert.equal(T.RETENTION_MS, 90 * DAY);
    // parity of the number with its single source (server/src/live-tape.ts), by TEXT, like RELAYED_TYPES and the 4b table
    const tapeSource = readFileSync(join(SITE, '..', 'server', 'src', 'live-tape.ts'), 'utf8');
    const sourceDays = tapeSource.match(/^export const RETENCAO_DIAS = (\d+);/m)?.[1] ?? assert.fail('RETENCAO_DIAS not found in live-tape.ts');
    assert.equal(T.RETENTION_DAYS, Number(sourceDays), 'RETENTION_DAYS in site/tape-locks.mjs diverged from RETENCAO_DIAS in server/src/live-tape.ts');
    // ...and so does the shape of the name the age is read from
    assert.ok(tapeSource.includes('`session-${epoch}.ndjson`'), 'the recorder changed the tape name — review the epoch pattern of lock 6');
    // publishable while 0 <= age < 90 days
    assert.equal(T.lockAge(at(0), now), null, 'age 0 publishes');
    assert.equal(T.lockAge(at(1), now), null, 'age 1 ms publishes');
    assert.equal(T.lockAge(at(29 * DAY), now), null);
    assert.equal(T.lockAge(at(90 * DAY - 1), now), null, '90 days minus 1 ms publishes');
    assert.ok(T.lockAge(at(90 * DAY), now), '90 days on the dot is refused');
    assert.ok(T.lockAge(at(90 * DAY + 1), now), '90 days plus 1 ms is refused');
    assert.ok(T.lockAge(at(400 * DAY), now), 'a year-old tape is refused');
    assert.ok(T.lockAge(at(-1), now), 'an epoch 1 ms in the future is refused');
    assert.ok(T.lockAge(at(-DAY), now), 'an epoch a day in the future is refused');
    // names the age cannot be read from: refused, whatever else they look like
    for (const bad of ['tape-a.ndjson', 'session-abc.ndjson', 'session-.ndjson', 'session-12abc.ndjson', 'session--5.ndjson',
      `session-${now}.ndjson.bak`, `Session-${now}.ndjson`, `session-${now}.NDJSON`, `x-session-${now}.ndjson`, `session-0${now}.ndjson`,
      `session-${now}.5.ndjson`, `session-${now} .ndjson`, `session-${'9'.repeat(30)}.ndjson`, 'session-0.ndjson', '.ndjson', '']) {
      assert.ok(T.lockAge(bad, now), `a name without a readable epoch had to be refused: "${bad}"`);
    }
    // a `now` that is not a number refuses too: when in doubt, refuse
    for (const badNow of [NaN, undefined, String(now), Infinity]) assert.ok(T.lockAge(at(0), badNow), `now=${String(badNow)} had to refuse`);
    // the verdict is the same function with a reason; the epoch comes from the name alone
    assert.equal(T.tapeAge(at(5 * DAY), now).ok, true);
    assert.equal(T.tapeAge(at(5 * DAY), now).epoch, now - 5 * DAY);
    assert.equal(T.tapeAge(at(90 * DAY), now).reason, 'expired');
    assert.equal(T.tapeAge(at(-1), now).reason, 'future');
    assert.equal(T.tapeAge('tape-a.ndjson', now).reason, 'unreadable');
    // the message names the FILE and the rule, never a value from inside the tape (the function does not even receive the content)
    for (const [name, word] of [[at(90 * DAY), '90'], [at(-DAY), 'future'], ['tape-a.ndjson', 'epoch']]) {
      const msg = T.lockAge(name, now);
      assert.ok(msg.startsWith('error: ') && msg.includes(name) && msg.includes(word), `message must name the file and the reason: ${msg}`);
      // the practice is to COPY a recording into site/live/ and take out only the copy; the message says so
      assert.ok(msg.includes('take the copy out of site/live/') && msg.includes('COPY') && msg.includes('the original stays on the author\'s PC'), `lock 6: take out the copy, the original stays -> ${msg}`);
      assert.ok(!msg.includes('move it out'), `lock 6 no longer tells the author to move the file itself -> ${msg}`);
      assert.ok(!/remove|delete/i.test(msg.replace('never delete the original', '')), `the message must not suggest deleting ("never delete the original" is the only allowed mention) -> ${msg}`);
    }
  }

  // lock 4b: the public FIELD table is a COPY of `GATE_FIELDS` in server/src/live-publish.ts. The source block is
  // plain JavaScript between two marker comments; evaluate it by TEXT and compare. Drift = a tape the gate would publish is
  // refused, or (worse) a field the gate cut is let through.
  const gateSource = readFileSync(join(SITE, '..', 'server', 'src', 'live-publish.ts'), 'utf8');
  const block = (gateSource.match(/\/\/ BEGIN GATE_FIELDS\n([\s\S]*?)\n\/\/ END GATE_FIELDS/)?.[1] ?? assert.fail('GATE_FIELDS block not found in live-publish.ts'));
  const literal = block.slice(block.indexOf('= {') + 2).trim().replace(/;$/, '');
  const gateFields = new Function(`return ${literal}`)();
  assert.deepEqual(T.GATE_FIELDS, gateFields, 'GATE_FIELDS in site/tape-locks.mjs diverged from live-publish.ts — lock 4b would refuse clean tapes or let a cut field through');
  assert.deepEqual(Object.keys(T.GATE_FIELDS).sort(), [...relayed].sort(), 'the field table must have a row for exactly the types of RELAYED');
  const mode = gateSource.match(/export const REENCONTRO_ON_TAPE:[^=]*=\s*'(none|count)'/)?.[1] ?? assert.fail('REENCONTRO_ON_TAPE not found in live-publish.ts');
  assert.equal(T.REENCONTRO_ON_TAPE, mode, 'REENCONTRO_ON_TAPE diverged between live-publish.ts and site/tape-locks.mjs');
  const always = (gateSource.match(/export const ALWAYS_UNPUBLISHED_TYPES:[^=]*=\s*\[([^\]]*)\]/)?.[1] ?? assert.fail('ALWAYS_UNPUBLISHED_TYPES not found'))
    .match(/'([^']+)'/g).map((q) => q.slice(1, -1));
  assert.deepEqual([...T.ALWAYS_UNPUBLISHED_TYPES], always, 'ALWAYS_UNPUBLISHED_TYPES diverged');

  // behavior of the lock on tapes shaped like what the gate emits today, and on tapes shaped like the old gate's
  const O = { primaryId: 'Steam|me|0', name: 'You' };
  const goalOk = { playerName: 'Comet', team: 0, speedKmh: 90, shotFrom: { x: 1, y: 2, z: 3, team: 0 }, via: [{ x: 1, y: 2, z: 3, team: null }], impact: { x: 1, y: 2, z: 3 }, wallClock: 5 };
  const clean =
    l({ type: 'status', phase: 'match', newMatch: true }) +
    l({ type: 'phase', phase: 'intro', session: { wins: 0, losses: 0, streak: 0, form: [], goalDiff: 0, mvps: 0, avgRating: 0, since: null } }) +
    l({ type: 'live', phase: 'live', score: [0, 0], clock: 300, overtime: false, teams: [{ num: 0, colorPrimary: '#0af' }], lastGoal: null, matchGoals: [goalOk], possession: [0.5, 0.5],
      players: [{ ...O, team: 0, eventCounts: { Goal: 1 }, boost: null, attacker: null }] }) +
    l({ type: 'feed', eventType: 'Goal', playerName: 'You', team: 0, gameTime: 20, overtime: false, wallClock: 5, leverage: 1.2, diffAntes: 0, esteveAtras: false, goalSpeed: 80 }) +
    l({ type: 'goal', goal: goalOk, history: [goalOk] }) +
    l({ type: 'sfs-ledger', matchId: 1, players: [{ ...O, nota: 6, linhas: [{ id: 1, gameTime: 1, overtime: false, type: 'Goal', peso: 1, nota: 6 }] }] }) +
    l({ type: 'match-ended', result: 'win', team0: 1, team1: 0, scores: [{ name: 'You', isMe: true, mvp: true }], session: { wins: 1 }, tempo: { wallSeconds: 1, possession: null } }) +
    l({ type: 'session-ended' });
  assert.equal(T.lockUnknownShape('new.ndjson', clean), null, 'a tape made of what the gate emits must pass lock 4b');
  const refused = (extra, why) => {
    const msg = T.lockUnknownShape('old.ndjson', clean + l(extra));
    assert.ok(msg && msg.includes('old.ndjson'), `lock 4b missed: ${why}`);
    assert.ok(!msg.includes('SECRET_fix') && !msg.includes('REAL-GUID'), `lock 4b leaked a value: ${why}`);
    return msg;
  };
  const oldReencontro = { type: 'reencontro', primaryId: 'Epic|s1|0', name: 'Comet', encounters: 2,
    history: [{ matchGuid: 'REAL-GUID-1', startedAt: '2026-09-01T20:00:00Z', team0: 2, team1: 4, result: 'loss', wasAlly: false, goals: 2, assists: 0, saves: 0, shots: 3 }] };
  assert.ok(refused(oldReencontro, 'a reencounter with history').includes('reencontro'));
  refused({ type: 'tournament-advance', round: 'QF', seriesScore: { mine: 1, theirs: 0 }, status: 'em_andamento', event: 'advance' }, 'tournament-advance');
  assert.ok(refused({ type: 'live', matchGoals: [{ ...goalOk, speedRecord: true }] }, 'a personal-record flag in a goal').includes('live:matchGoals[].speedRecord'));
  assert.ok(refused({ type: 'goal', goal: { ...goalOk, distRecord: false }, history: [] }, 'distRecord').includes('goal:goal.distRecord'));
  assert.ok(refused({ type: 'feed', eventType: 'Goal', lastTouchId: 4821 }, 'a database id in a feed').includes('feed:lastTouchId'));
  assert.ok(refused({ type: 'match-ended', result: 'win', careerMvps: 7 }, 'career numbers').includes('match-ended:careerMvps'));
  assert.ok(refused({ type: 'live', teams: [{ num: 0, name: 'SECRET_fix' }] }, 'TeamInfo.name').includes('live:teams[].name'));
  refused({ type: 'live', players: [{ ...O, hidden: 'SECRET_fix' }] }, 'an unclassified player field');
  refused({ type: 'live', players: [{ ...O, eventCounts: { Goal: 'SECRET_fix' } }] }, 'a non-numeric eventCounts value');
  refused({ type: 'phase', phase: { evil: 'SECRET_fix' } }, 'an object where a scalar is expected');
  refused({ type: 'status', phase: 'match', zz: 'SECRET_fix' }, 'an invented field in a type that spread whole before');
  // ledger ids: the gate renumbers `matchId` and `linhas[].id` per tape (dense, from 1, by order of first appearance); a REAL
  // database row id in an old tape is not dense, so lock 4b refuses it
  const ledger = (matchId, ids) => ({ type: 'sfs-ledger', matchId, players: [{ ...O, nota: 6, linhas: ids.map((id) => ({ id, gameTime: 1, overtime: false, type: 'Goal', peso: 1, nota: 6 })) }] });
  assert.equal(T.lockUnknownShape('d.ndjson', l(ledger(1, [1, 2])) + l(ledger(1, [3, 1, 2])) + l(ledger(2, [4]))), null, 'dense ordinals must pass');
  assert.ok(refused(ledger(48213, [1]), 'a real matchId').includes('sfs-ledger:matchId'));
  assert.ok(T.lockUnknownShape('d.ndjson', l(ledger(1, [900001, 900002]))).includes('sfs-ledger:players[].linhas[].id'), 'real line ids');
  assert.ok(T.lockUnknownShape('d.ndjson', l(ledger(2, [1]))).includes('sfs-ledger:matchId'), 'a tape that does not start at 1');
  assert.ok(T.lockUnknownShape('d.ndjson', l(ledger(1, [1, 3]))).includes('linhas[].id'), 'a gap in the line ordinals');
  // the two judges agree on a null item in a list of objects (the gate drops it; the lock refuses a tape that has one)
  assert.ok(refused({ type: 'live', players: [null] }, 'a null item in players[]'));
  // the 'empty' rule (the reencounter's history in 'count' mode): the branch the default mode never reaches
  assert.deepEqual(T.unlistedPaths({ type: 'reencontro', primaryId: 'Epic|s1|0', name: 'Comet', encounters: 2, history: [] }, T.GATE_FIELDS.reencontro), []);
  assert.deepEqual(T.unlistedPaths({ type: 'reencontro', history: [{ matchGuid: 'X' }] }, T.GATE_FIELDS.reencontro), ['history']);
  assert.deepEqual(T.unlistedPaths({ type: 'reencontro', history: 'x' }, T.GATE_FIELDS.reencontro), ['history']);
  // the message names the offending paths and never a value; the unknown-type behavior of lock 4 is unchanged
  // a refused file is the author's recording: every lock but the age lock says to MOVE it out of site/live/, never "Remove" (the age
  // lock says to take out the COPY, see below), and none prints the studio's capitalized role word (the loop below checks only that spelling; the lock 1 and lock 3 messages do use its lowercase form)
  {
    const gone = T.lockUnknownShape('s.ndjson', `${t}${l({ type: 'tournament-advance' })}`);
    const msgs = {
      'lock 0': T.lockUnparseable('c.ndjson', cut),
      'lock 1': T.errorOwnerSurvived('o.ndjson', 1),
      'lock 2': T.lockNoOwner('x.ndjson', nameless),
      'lock 3': T.lockLooseName('y.ndjson', l({ type: 'live', players: [owner] }) + l({ type: 'feed', playerName: 'Loose_fix' })),
      'lock 4': T.lockUnknownShape('s.ndjson', `${t}${l({ type: 'nope-type' })}`),
      'lock 4b': gone,
      'lock 5': T.lockStrayEntries([{ name: 'b.bak', isFile: true }])[0],
      'lock 6': T.lockAge('tape-a.ndjson', Date.now()),
    };
    for (const [name, msg] of Object.entries(msgs)) {
      assert.ok(msg, `${name}: no message`);
      // lock 6 speaks of the COPY in site/live/; every other lock says to move the file out
      const phrase = name === 'lock 6' ? /take the copy out of site\/live\//i : /move it out of site\/live\//i;
      assert.ok(phrase.test(msg), `${name}: must say ${phrase} -> ${msg}`);
      const allowedMention = name === 'lock 6' ? 'never delete the original' : 'never delete it';
      assert.ok(!/remove|delete/i.test(msg.replace(allowedMention, '')), `${name}: must not say remove/delete ("${allowedMention}" is the only mention allowed) -> ${msg}`);
      assert.ok(!msg.includes('Owner'), `${name}: "Owner" is the studio's word, not the public repo's -> ${msg}`);
    }
  }
  // a refused tape is the author's data — 4b says MOVE it out of site/live/, never "Remove it"
  assert.ok(T.lockUnknownShape('s.ndjson', `${t}${l({ type: 'tournament-advance' })}`).includes('move it out of site/live/'));
  assert.ok(!T.lockUnknownShape('s.ndjson', `${t}${l({ type: 'tournament-advance' })}`).includes('Remove it'));
  assert.ok(T.lockUnknownShape('s.ndjson', `${t}{"dt":1}\n`).includes('1 line(s)'));
}

// ---------------------------------------------------------------------------------------------------------------------------
// The tape gate: the one edge program of the site. It only stops serving an expired recording under /live/.
// Everything below runs in-process (a fake ASSETS binding, no emulator). Every epoch comes from this test's clock (`NOW0`), never a fixed one.
{
  const G = await import('./tape-gate.mjs');
  const TL = await import('./tape-locks.mjs');
  const worker = (await import('./_worker.js')).default;
  const name = (ageMs, at = NOW0) => `session-${at - ageMs}.ndjson`;
  const FAKE_TAPE = '{"dt":0,"msg":{"type":"status"}}\n';

  // 1. THE DECISION TABLE, by a pure function with `now` injected. The same cases are run through lock 6 (tapeAge) so the two
  // callers cannot drift: the gate has no age rule of its own, it asks tape-locks.mjs.
  const table = [
    [`/live/${name(0)}`, true, 'age 0'],
    [`/live/${name(1)}`, true, 'age 1 ms'],
    [`/live/${name(29 * DAY_MS)}`, true, '29 days'],
    [`/live/${name(90 * DAY_MS - 1)}`, true, '90 days minus 1 ms delivers'],
    [`/live/${name(90 * DAY_MS)}`, false, '90 days on the dot is refused'],
    [`/live/${name(90 * DAY_MS + 1)}`, false, '90 days plus 1 ms is refused'],
    [`/live/${name(400 * DAY_MS)}`, false, 'a year old'],
    [`/live/${name(-1)}`, false, 'epoch 1 ms in the future'],
    [`/live/${name(-DAY_MS)}`, false, 'epoch a day in the future'],
    ['/live/tape-a.ndjson', false, 'no epoch in the name'],
    ['/live/session-abc.ndjson', false, 'unreadable epoch'],
    [`/live/session-${NOW0}.ndjson.bak`, false, 'extra suffix'],
    [`/live/Session-${NOW0}.ndjson`, false, 'wrong case'],
    [`/live/session-%31${String(NOW0).slice(1)}.ndjson`, false, 'percent-encoded digit: the name is read as it came'],
    [`/live/session-${NOW0}.ndjson\n`, false, 'trailing newline'],
    ['/live/latest.json', true, 'the pointer'],
    ['/live/latest.json/', false, 'the pointer with a trailing slash'],
    ['/live/Latest.json', false, 'the pointer in another case'],
    ['/live/latest.json.bak', false, 'the pointer with a suffix'],
    ['/live/', false, 'the folder'],
    ['/live', false, 'no trailing slash'],
    ['/live/nope', false, 'any other entry under /live/'],
    ['/live/sub/latest.json', false, 'a nested path'],
    [`/live/session-${NOW0}%2f.ndjson`, false, 'an encoded slash inside the name'],
    [`/live/session-${NOW0}%2F.ndjson`, false, 'an encoded slash inside the name, capitals'],
    [`/live/..%2fsession-${NOW0}.ndjson`, false, 'an encoded slash after dots'],
    [`/live/%2e%2e%2fsession-${NOW0}.ndjson`, false, 'an encoded parent folder'],
    [`/live/session-${NOW0}%5c.ndjson`, false, 'an encoded backslash inside the name'],
    [`/live/..%5csession-${NOW0}.ndjson`, false, 'an encoded backslash after dots'],
    [`/live/session-${NOW0}.ndjson%00`, false, 'an encoded NUL at the end'],
    [`/live/session-${NOW0}.ndjson%00.png`, false, 'an encoded NUL in the middle of the extension'],
    [`/live/session-${NOW0}%00.ndjson`, false, 'an encoded NUL inside the name'],
    ['/live/latest.json%00', false, 'the pointer with an encoded NUL'],
    ['/live/latest%2ejson', false, 'the pointer with an encoded dot'],
    ['/live//latest.json', false, 'a doubled slash'],
    [`/live/./session-${NOW0}.ndjson`, false, 'a dot segment that was not normalized'],
    ['//live/latest.json', false, 'a leading doubled slash'],
    ['/%6Cive/latest.json', false, 'an encoded prefix'],
    ['/LIVE/latest.json', false, 'the prefix in another case'],
    ['/privacy', false, 'outside /live/'],
    ['', false, 'empty'],
    [undefined, false, 'not a string'],
    [null, false, 'null'],
    [42, false, 'a number'],
  ];
  for (const [path, want, why] of table) {
    assert.equal(G.liveGate(path, NOW0), want, `liveGate(${JSON.stringify(path)}) — ${why}`);
  }
  for (const badNow of [NaN, undefined, null, String(NOW0), Infinity, -Infinity]) {
    assert.equal(G.liveGate(`/live/${name(0)}`, badNow), false, `a tape with now=${String(badNow)} must be refused`);
    assert.equal(G.liveGate('/live/latest.json', badNow), true, 'the pointer does not depend on the clock');
  }
  // one rule, one source: for every file name in the table the gate and lock 6 give the same verdict
  for (const [path] of table) {
    if (typeof path !== 'string' || !path.startsWith('/live/') || path === '/live/latest.json') continue;
    const file = path.slice('/live/'.length);
    assert.equal(G.liveGate(path, NOW0), TL.tapeAge(file, NOW0).ok, `the gate and tapeAge disagree about ${JSON.stringify(file)}`);
    assert.equal(TL.lockAge(file, NOW0) === null, G.liveGate(path, NOW0), `the gate and lockAge disagree about ${JSON.stringify(file)}`);
  }

  // 2. THE PROGRAM, with a fake ASSETS binding (what Pages hands a _worker.js). `files` is what the "static layer" holds.
  const SPA = () => new Response('<!doctype html><title>home</title>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  const makeEnv = (files) => {
    const calls = [];
    return {
      calls,
      ASSETS: {
        fetch: async (req) => {
          calls.push(req);
          const f = files[new URL(req.url).pathname];
          if (f === undefined) return SPA(); // Pages answers 200 with the home page for a name that does not exist
          return new Response(f.body, { status: 200, headers: { 'content-type': f.type } });
        },
      },
    };
  };
  const get = (path, env, init) => worker.fetch(new Request(`https://site.test${path}`, init), env);
  const youngName = name(5 * MIN);
  const goodFiles = {
    [`/live/${youngName}`]: { body: FAKE_TAPE, type: 'application/octet-stream' },
    [`/live/${name(90 * DAY_MS)}`]: { body: FAKE_TAPE, type: 'application/octet-stream' }, // present on disk, and still refused
    [`/live/${name(91 * DAY_MS)}`]: { body: FAKE_TAPE, type: 'application/octet-stream' },
    [`/live/${name(-DAY_MS)}`]: { body: FAKE_TAPE, type: 'application/octet-stream' },
    '/live/latest.json': { body: '{"fita":null}\n', type: 'application/json' },
  };
  {
    const env = makeEnv(goodFiles);
    const ok = await get(`/live/${youngName}`, env);
    assert.equal(ok.status, 200, 'a valid tape is delivered');
    assert.equal(await ok.text(), FAKE_TAPE, 'what is delivered is the file, untouched');
    const ptr = await get('/live/latest.json', env);
    assert.equal(ptr.status, 200);
    assert.equal(await ptr.text(), '{"fita":null}\n');
    // HEAD is delivered like GET
    assert.equal((await get(`/live/${youngName}`, env, { method: 'HEAD' })).status, 200);
    // a conditional request the static layer answers 304 to goes through: the gate only refuses what the static layer would
    // answer with the home page, not what it answers with "not modified"
    const env304 = { ASSETS: { fetch: async () => new Response(null, { status: 304 }) } };
    assert.equal((await get(`/live/${youngName}`, env304)).status, 304);
  }
  {
    const env = makeEnv(goodFiles);
    const refusedPaths = [
      // the program reads its own clock, a little after NOW0: these names are made from the clock at the moment of the request
      // (a "1 ms in the future" taken from NOW0 would be in the past by the time this runs). 90 days, on the dot or later: refused.
      `/live/${name(90 * DAY_MS, Date.now())}`, `/live/${name(90 * DAY_MS + 1, Date.now())}`, `/live/${name(91 * DAY_MS, Date.now())}`,
      `/live/${name(-DAY_MS, Date.now())}`, `/live/${name(-30_000, Date.now())}`,
      '/live/tape-a.ndjson', '/live/session-abc.ndjson', '/live/nope', '/live/', '/live', '/live/sub/latest.json',
      '//live/latest.json', '/%6Cive/latest.json', '/live/%73ession-1.ndjson',
    ];
    for (const path of refusedPaths) {
      const r = await get(path, env);
      assert.equal(r.status, 404, `${path} must be 404`);
      assert.equal(await r.text(), '', `${path}: the refusal has no body (and no header of ours beyond the status)`);
      assert.equal([...r.headers].length, 0, `${path}: the refusal sets no header`);
    }
    assert.equal(env.calls.length, 0, 'a refused address never reaches the static layer: the file is not even asked for');
    // a young name that does not exist: the static layer answers the home page, the gate turns it into a 404
    assert.equal((await get(`/live/${name(10 * MIN)}`, env)).status, 404, 'a nonexistent young name must be 404, not the home page');
    // methods the static layer does not serve
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      assert.equal((await get(`/live/${youngName}`, env, { method, body: 'x' })).status, 404, `${method} is refused`);
    }
    // the query string is not part of what was judged, and is not what the static layer is asked for
    env.calls.length = 0;
    const q = await get(`/live/${youngName}?x=${'a'.repeat(50)}`, env);
    assert.equal(q.status, 200);
    assert.equal(env.calls.length, 1);
    assert.equal(new URL(env.calls[0].url).search, '', 'the static layer is asked for exactly the path that was judged, with no query');
    assert.equal(new URL(env.calls[0].url).pathname, `/live/${youngName}`);
    // dot segments are resolved BEFORE the judgement, and the judged path is the one the static layer is asked for
    env.calls.length = 0;
    const dots = await get(`/live/${youngName}/../${name(91 * DAY_MS)}`, env);
    assert.equal(dots.status, 404, 'a young name used to walk to an old one is judged as the old one');
    assert.equal(env.calls.length, 0);
  }

  // 3. FAILS CLOSED: when the program breaks inside, the answer is an error, never the file.
  {
    const boom = { ASSETS: { fetch: async () => { throw new Error('boom'); } } };
    const r = await get(`/live/${youngName}`, boom);
    assert.equal(r.status, 500, 'a failure inside answers with an error');
    assert.equal(await r.text(), '', 'the error carries nothing of the file');
    assert.equal((await get('/live/latest.json', boom)).status, 500);
    // no binding at all
    assert.equal((await get(`/live/${youngName}`, {})).status, 500, 'a missing ASSETS binding is an error, not a delivery');
    assert.equal((await get(`/live/${youngName}`, undefined)).status, 500, 'a missing env is an error, not a delivery');
    // a request whose URL cannot be read
    assert.equal((await worker.fetch({ url: 'not a url', method: 'GET' }, makeEnv(goodFiles))).status, 500);
    // an age function that breaks inside would also fail closed: simulate by a request object whose `method` getter throws
    const hostile = { url: `https://site.test/live/${youngName}`, get method() { throw new Error('method'); } };
    const env = makeEnv(goodFiles);
    assert.equal((await worker.fetch(hostile, env)).status, 500);
    assert.equal(env.calls.length, 0);
  }

  // 4. NOTHING COMES IN, NOTHING STAYS. Three layers, none of which guesses the shape of a bad edit:
  //  (a) a WHITE list over the source of the worker and the gate: comments and strings are removed by a scan (never by a line regex), what is left may use
  //      only the identifiers the program needs, with each sensitive one only in its one allowed form, and only the allowed imports
  //      (tape-locks.mjs gets a black list of globals plus a ban on top-level let/var instead);
  //  (b) the same words tried as mutations of the real text (the eight that a black list let through, and more);
  //  (c) a proof by BEHAVIOR: the program runs with an env that blows up on anything but ASSETS, a request that records what is
  //      read, and global fetch/console replaced by spies.
  const tokenize = (src) => {
    const toks = [];
    const n = src.length;
    let i = 0;
    let depth = 0; // braces
    const tpl = []; // depths at which a template expression was opened
    const regexAllowed = () => {
      const t = toks[toks.length - 1];
      if (!t) return true;
      if (t.t === 'id') return ['return', 'typeof', 'case', 'in', 'of', 'void', 'delete', 'throw', 'new', 'else', 'do'].includes(t.v);
      if (t.t === 'num' || t.t === 'str' || t.t === 're') return false;
      return !(t.v === ')' || t.v === ']' || t.v === '}');
    };
    const readTemplate = () => { // from just after a backtick or a closing brace of an expression, up to the next ${ or backtick
      let j = i;
      while (j < n && src[j] !== '`' && !(src[j] === '$' && src[j + 1] === '{')) { if (src[j] === '\\') j += 1; j += 1; }
      toks.push({ t: 'str', v: src.slice(i, j) });
      if (src[j] === '`') { i = j + 1; return; }
      i = j + 2; tpl.push(depth); toks.push({ t: 'p', v: '${' });
    };
    while (i < n) {
      const c = src[i];
      if (/\s/.test(c)) { i += 1; continue; }
      // a line comment ends at ANY of the four terminators the language knows (LF, CR, U+2028, U+2029)
      if (c === '/' && src[i + 1] === '/') { while (i < n && !'\n\r\u2028\u2029'.includes(src[i])) i += 1; continue; }
      if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
      if (c === "'" || c === '"') {
        let j = i + 1;
        while (j < n && src[j] !== c) { if (src[j] === '\\') j += 1; j += 1; }
        toks.push({ t: 'str', v: src.slice(i + 1, j) }); i = j + 1; continue;
      }
      if (c === '`') { toks.push({ t: 'p', v: '`' }); i += 1; readTemplate(); continue; }
      if (c === '/' && regexAllowed()) {
        let j = i + 1; let cls = false;
        while (j < n && (src[j] !== '/' || cls)) { if (src[j] === '\\') j += 1; else if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; j += 1; }
        j += 1; while (/[a-z]/.test(src[j] || '')) j += 1;
        toks.push({ t: 're', v: src.slice(i, j) }); i = j; continue;
      }
      const id = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 80));
      if (id) { toks.push({ t: 'id', v: id[0], d: depth }); i += id[0].length; continue; }
      const num = /^\d[\w.]*/.exec(src.slice(i, i + 40));
      if (num) { toks.push({ t: 'num', v: num[0] }); i += num[0].length; continue; }
      if (c === '{') depth += 1;
      if (c === '}') {
        if (tpl.length && tpl[tpl.length - 1] === depth) { tpl.pop(); i += 1; readTemplate(); continue; }
        depth -= 1;
      }
      toks.push({ t: 'p', v: c }); i += 1;
    }
    return toks;
  };
  // HOW TO EXTEND THESE LISTS (a deliberate edit to this test): add the new word to the list of the file that
  // needs it, add the only FORM it may take to whitelistViolations below, and add a `mutate(...)` line below that proves a wrong
  // use of that word is caught. Punctuation is a list too (WORKER_PUNCT / GATE_PUNCT): a new character needs the same three steps.
  const WORKER_PUNCT = '{}();=>,.!&+|';
  const GATE_PUNCT = '{};=(),!|.';
  const WORKER_IDS = ['import', 'liveGate', 'from', 'const', 'refuse', 'status', 'new', 'Response', 'null', 'export', 'default', 'async', 'fetch',
    'request', 'env', 'try', 'url', 'URL', 'method', 'if', 'return', 'catch', 'pathname', 'Date', 'now', 'res', 'await', 'ASSETS', 'Request', 'origin',
    'headers', 'get', 'startsWith'];
  const GATE_IDS = ['import', 'tapeAge', 'from', 'const', 'PREFIX', 'export', 'function', 'liveGate', 'pathname', 'now', 'typeof', 'return', 'if',
    'startsWith', 'name', 'slice', 'length', 'ok', 'true', 'false'];
  const LOCKS_DENIED = ['fetch', 'console', 'process', 'require', 'globalThis', 'self', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'caches', 'localStorage',
    'sessionStorage', 'indexedDB', 'navigator', 'eval', 'Function', 'Deno', 'Bun', 'env', 'Date', 'import', 'setTimeout', 'setInterval', 'queueMicrotask'];
  // `which` = 'worker' | 'gate' | 'locks'. Returns the list of reasons (empty = clean).
  const whitelistViolations = (src, which) => {
    const toks = tokenize(src);
    const bad = [];
    const at = (k) => toks[k] || { t: 'end', v: '' };
    const idx = toks.map((t, k) => (t.t === 'id' ? k : -1)).filter((k) => k >= 0);
    if (which === 'locks') {
      for (const k of idx) if (LOCKS_DENIED.includes(toks[k].v)) bad.push(`tape-locks.mjs uses ${toks[k].v}`);
      // no state at the top of the module that could outlive a call (let/var at depth zero)
      for (const k of idx) if ((toks[k].v === 'let' || toks[k].v === 'var') && toks[k].d === 0) bad.push('tape-locks.mjs has a top-level let/var');
      return bad;
    }
    const allowed = which === 'worker' ? WORKER_IDS : GATE_IDS;
    for (const k of idx) if (!allowed.includes(toks[k].v)) bad.push(`identifier not on the list: ${toks[k].v}`);
    // punctuation: only what the real sources use (no brackets, backtick, backslash, `++`, nor any character outside ASCII)
    const punct = which === 'worker' ? WORKER_PUNCT : GATE_PUNCT;
    for (const t of toks) if (t.t === 'p' && !punct.includes(t.v)) bad.push(`punctuation not on the list: ${JSON.stringify(t.v)}`);
    for (let k = 0; k + 1 < toks.length; k += 1) if (toks[k].v === '+' && toks[k + 1].v === '+') bad.push('++');
    // state that could outlive a request, and destructuring (the way a field gets read without its name)
    for (let k = 0; k < toks.length; k += 1) {
      const t = toks[k];
      if (t.t === 'id' && ['let', 'var', 'class', 'this', 'static'].includes(t.v)) bad.push(`${t.v} is not allowed`);
      if (t.t === 'id' && t.v === 'const' && (at(k + 1).v === '{' || at(k + 1).v === '[')) bad.push('destructuring');
      if (t.t === 'p' && t.v === '${') bad.push('a template expression');
    }
    // imports: exactly the allowed ones, in the one form `import { x } from 'module'`
    const wantImport = which === 'worker' ? { names: ['liveGate'], from: './tape-gate.mjs' } : { names: ['tapeAge'], from: './tape-locks.mjs' };
    const imports = idx.filter((k) => toks[k].v === 'import');
    if (imports.length !== 1) bad.push(`expected exactly 1 import, found ${imports.length}`);
    for (const k of imports) {
      const okForm = at(k + 1).v === '{' && at(k + 2).v === wantImport.names[0] && at(k + 3).v === '}' && at(k + 4).v === 'from' && at(k + 5).t === 'str' && at(k + 5).v === wantImport.from;
      if (!okForm) bad.push('an import that is not the allowed one');
    }
    if (which === 'gate') return bad;
    // worker: each sensitive identifier in its one allowed form
    for (const k of idx) {
      const v = toks[k].v;
      const prev = at(k - 1); const next = at(k + 1); const next2 = at(k + 2);
      if (v === 'request' && !(next.v === '.' && ['url', 'method'].includes(next2.v)) && !(next.v === ',' || next.v === ')')) bad.push('request used in a form that is not .url/.method/handed over');
      if (v === 'env' && !(next.v === '.' && next2.v === 'ASSETS' && at(k + 3).v === '.' && at(k + 4).v === 'fetch') && next.v !== ')') bad.push('env used for something other than env.ASSETS.fetch');
      if (v === 'fetch' && !(prev.v === 'async' || (prev.v === '.' && at(k - 2).v === 'ASSETS'))) bad.push('a fetch that is not the file layer');
      if (v === 'headers' && !(prev.v === '.' && at(k - 2).v === 'res' && next.v === '.' && next2.v === 'get' && at(k + 3).v === '(' && at(k + 4).t === 'str' && at(k + 4).v === 'content-type')) {
        bad.push('a header that is not the file layer\'s content-type');
      }
      if (v === 'url' && !(prev.v === '.' || next.v === '=' || (next.v === '.' && ['pathname', 'origin'].includes(next2.v)))) bad.push('url used for something other than pathname/origin');
      if (v === 'Date' && !(next.v === '.' && next2.v === 'now')) bad.push('Date used for something other than Date.now()');
      if (v === 'new' && !['Response', 'URL', 'Request'].includes(next.v)) bad.push(`new ${next.v}`);
      if (v === 'Response' && prev.v === 'new' && !(at(k + 1).v === '(' && at(k + 2).v === 'null' && at(k + 3).v === ',' && at(k + 4).v === '{' && at(k + 5).v === 'status' && at(k + 6).v === '}' && at(k + 7).v === ')')) bad.push('a Response that is not new Response(null, { status })');
    }
    return bad;
  };
  const read = (f) => readFileSync(join(SITE, f), 'utf8');
  const SRC = { worker: read('_worker.js'), gate: read('tape-gate.mjs'), locks: read('tape-locks.mjs') };
  for (const which of Object.keys(SRC)) assert.deepEqual(whitelistViolations(SRC[which], which), [], `the ${which} source must stay inside the list`);
  // the scan itself: comments and strings are removed, code inside a template expression is not
  assert.deepEqual(tokenize("a /* b */ 'c//d' // e\nf").map((t) => t.v), ['a', 'c//d', 'f']);
  assert.ok(tokenize('x `a ${console.log(1)} b`').some((t) => t.v === 'console'), 'code in a template expression is seen');
  assert.ok(tokenize("const s = 'a//'; console.log(1);").some((t) => t.v === 'console'), 'a string with // does not blind the scan');
  assert.deepEqual(tokenize('x = /a\\/b[/]/g.test(y)').filter((t) => t.t === 're').length, 1, 'a regex literal is one token');
  // (b) mutations of the real text: each of these must be caught (they are applied to the text, never to the file)
  const mutate = (which, add, why) => assert.notDeepEqual(whitelistViolations(SRC[which] + add, which), [], `the guard missed: ${why}`);
  mutate('gate', "\nfetch('https://elsewhere.test/hit?p=' + pathname);", 'a fetch to the outside in tape-gate.mjs');
  mutate('worker', "\nconst send = fetch; await send('https://elsewhere.test/hit');", 'an alias of fetch');
  mutate('worker', '\nconst { cf } = request;', 'destructuring of request (cf)');
  mutate('worker', "\nconst { headers } = request; const c = headers.get('cf-ipcountry');", 'the visitor country by destructured headers');
  mutate('worker', "\nconst { DB } = env; await DB.prepare('insert').run();", 'a database by destructuring env');
  mutate('worker', "\nimport './anything.mjs';", 'an import for its side effect');
  mutate('worker', "\nnew Response(null, { status, headers: { 'x-seen': '1' } });", 'a new header on the refusal');
  mutate('worker', "\nconst s = 'a//'; console.log(request.url);", 'console.log after a string with //');
  mutate('worker', '\nconsole.log(request.url);', 'console.log');
  mutate('worker', '\nawait env.KV.put("k", "v");', 'a KV write');
  mutate('worker', '\nawait caches.default.put(request, res);', 'the Cache API');
  mutate('worker', '\nconst ip = request.headers.get("cf-connecting-ip");', 'the IP header');
  mutate('worker', '\nconst c = request.cf.country;', 'the country');
  mutate('worker', '\nconst b = await request.text();', 'the request body');
  mutate('worker', '\nlet seen = 0; seen += 1;', 'state that survives a request (let)');
  mutate('worker', '\nconst seen = new Map(); seen.set(1, 1);', 'state that survives a request (Map)');
  mutate('worker', '\nconst q = url.search;', 'the query string');
  mutate('worker', '\nconst h = url.host;', 'the host');
  mutate('worker', '\nconst h = new URL(request.url).hostname;', 'the host by a second URL');
  mutate('worker', '\nlocalStorage.setItem("a", "b");', 'localStorage');
  mutate('worker', '\nnew Response("hello", { status: 200 });', 'a response with a body');
  mutate('worker', '\nimport { x } from "https://elsewhere.test/x.js";', 'a second import, from the outside');
  mutate('worker', '\nawait import("./x.mjs");', 'a dynamic import');
  mutate('worker', '\nconst t = `${console.log(1)}`;', 'code inside a template');
  mutate('worker', '\nexport const waitUntilLater = (ctx) => ctx.waitUntil(1);', 'background work');
  // four more edits the scan must reject: a line comment ended by U+2028, one ended by a lone CR, an identifier outside ASCII, and bracket access with a string key
  mutate('worker', '\n// a comment ended by a line separator\u2028console.log(request.url);', 'a line comment ended by U+2028, then a statement');
  mutate('worker', '\n// a comment ended by a carriage return\rconsole.log(request.url);', 'a line comment ended by a lone CR, then a statement');
  mutate('worker', '\nrefuse\u00e9;', 'an identifier outside ASCII (a listed name with an accent)');
  mutate('worker', "\nrefuse['constructor'];", 'bracket access with a string key on refuse');
  mutate('locks', '\nlet counter = 0;', 'a top-level let in tape-locks.mjs');
  mutate('worker', '\nconst t = `x`;', 'a template literal');
  mutate('worker', '\nconst b = refuse\\u0063;', 'a backslash');
  mutate('worker', '\nlet i = 0; i++;', 'a counter by ++');
  mutate('gate', '\nconsole.log(pathname);', 'console in tape-gate.mjs');
  mutate('gate', '\nlet counter = 0;', 'state in tape-gate.mjs');
  mutate('gate', "\nimport { x } from './elsewhere.mjs';", 'a second import in tape-gate.mjs');
  mutate('locks', '\nconsole.log(1);', 'console in tape-locks.mjs');
  mutate('locks', "\nawait fetch('https://elsewhere.test');", 'fetch in tape-locks.mjs');
  mutate('locks', "\nimport fs from 'node:fs';", 'an import in tape-locks.mjs');
  mutate('locks', '\nconst t = Date.now();', 'a clock in tape-locks.mjs');
  // the same words in comments or strings are free text
  assert.deepEqual(whitelistViolations(`${SRC.worker}\n// console.log(request.headers) env.KV caches\n/* localStorage */\n`, 'worker'), []);

  // (c) BEHAVIOR. env that blows up on anything but ASSETS (and ASSETS on anything but fetch); a request that records what is read;
  // global fetch and console replaced by spies; the global scope compared before and after.
  {
    const trail = [];
    const strictAssets = new Proxy({ fetch: async (req) => { trail.push(`layer ${new URL(req.url).pathname}`); return new Response('x', { status: 200, headers: { 'content-type': 'application/octet-stream' } }); } },
      { get(t, k) { if (k !== 'fetch') throw new Error(`ASSETS.${String(k)} was touched`); return t[k]; }, ownKeys() { throw new Error('ASSETS keys were listed'); } });
    const strictEnv = new Proxy({ ASSETS: strictAssets }, {
      get(t, k) { if (k !== 'ASSETS') throw new Error(`env.${String(k)} was touched`); return t[k]; },
      ownKeys() { throw new Error('env keys were listed'); }, has() { throw new Error('env was probed'); },
    });
    const reads = [];
    const spyRequest = (url, init) => {
      const real = new Request(url, init);
      return new Proxy(real, { get(t, k) { reads.push(String(k)); const v = Reflect.get(t, k, t); return typeof v === 'function' ? v.bind(t) : v; } });
    };
    const young2 = `session-${Date.now() - 60_000}.ndjson`;
    const outside = [];
    const savedFetch = globalThis.fetch;
    const savedConsole = {};
    for (const m of Object.keys(console)) if (typeof console[m] === 'function') { savedConsole[m] = console[m]; console[m] = () => outside.push(`console.${m}`); }
    globalThis.fetch = () => { outside.push('fetch'); throw new Error('network'); };
    const scopeBefore = Object.getOwnPropertyNames(globalThis).sort().join(',');
    const results = [];
    try {
      for (const path of [`/live/${young2}`, '/live/latest.json', `/live/session-${Date.now() - 91 * DAY_MS}.ndjson`, '/live/nope', '/%6Cive/latest.json', '/live', '//live/latest.json']) {
        for (const [url, method] of [[`https://a.test${path}`, 'GET'], [`https://b.test:8443${path}?z=1&y=2`, 'GET'], [`https://a.test${path}`, 'HEAD'], [`https://a.test${path}`, 'POST']]) {
          reads.length = 0;
          const r = await worker.fetch(spyRequest(url, { method }), strictEnv);
          results.push([path, method, url.includes('b.test') ? 'b' : 'a', r.status, reads.slice()]);
        }
      }
    } finally {
      globalThis.fetch = savedFetch;
      for (const [m, f] of Object.entries(savedConsole)) console[m] = f;
    }
    assert.deepEqual(outside, [], 'the program called global fetch or console');
    assert.equal(Object.getOwnPropertyNames(globalThis).sort().join(','), scopeBefore, 'the program left something in the global scope');
    for (const [path, method, host, status, seen] of results) {
      assert.ok(status !== 500, `${path} ${method} broke inside (a 500 would hide a touched env key)`);
      for (const k of seen) assert.ok(!['cf', 'clone', 'text', 'json', 'arrayBuffer', 'formData', 'blob', 'bytes', 'cookies'].includes(k), `${path} ${method}: the program read request.${k}`);
      if (status === 404) assert.deepEqual(seen.filter((k) => !['url', 'method'].includes(k)), [], `${path} ${method}: a refusal read something besides the url and the method (${seen})`);
    }
    // the host and the query do not change the verdict (same path, same method, another host and a query)
    for (const [path, method, host, status] of results) {
      if (host === 'b') assert.equal(status, results.find((r) => r[0] === path && r[1] === method && r[2] === 'a')[3], `${path} ${method}: the verdict depends on the host or the query`);
    }
    // nothing carried over from one request to the next: the same request twice, with a different request in between
    const twice = async () => (await worker.fetch(new Request(`https://a.test/live/${young2}`), { ASSETS: { fetch: async () => new Response('x', { status: 200 }) } })).status;
    const first = await twice();
    await worker.fetch(new Request('https://a.test/live/nope'), { ASSETS: { fetch: async () => new Response('x', { status: 500 }) } });
    assert.equal(await twice(), first);
    assert.ok(trail.length >= 2, 'the layer was reached for the young recording and the pointer');
  }

  // 5. THE CONFIG THE PAGES ROUTER READS: the program runs under /live/, under any <folder>/live/ and for any address
  // with a percent sign (the spellings that the static layer normalizes into /live/), never for an ordinary page, and the redirect/header files keep their meaning.
  {
    const F = await import('./gate-fence.mjs');
    const routes = JSON.parse(readFileSync(join(SITE, '_routes.json'), 'utf8'));
    assert.deepEqual(routes, F.ROUTES, 'site/_routes.json must be exactly the routes the build fence expects');
    assert.equal(readFileSync(join(SITE, '_routes.json'), 'utf8').trim(), F.ROUTES_TEXT, 'and its TEXT is what the fence compares');
    assert.equal(routes.version, 1);
    assert.deepEqual(routes.exclude, []);
    assert.ok(routes.include.includes('/live/*'));
    // no include rule may reach an ordinary page: not one of these paths is matched by a rule (`*` matches any run of characters)
    // measured on the emulator's router: a trailing `/*` also matches the bare prefix (`/live/*` matches `/live`, `/*/live/*` matches
    // `/pt-br/live`), and every address with a percent sign matches `/*%*` — they all reach the program, only to be refused
    const globToRe = (rule) => new RegExp(`^${rule.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    const matches = (rule, path) => globToRe(rule).test(path) || (rule.endsWith('/*') && globToRe(rule.slice(0, -2)).test(path));
    for (const page of ['/', '/privacy', '/privacy.html', '/download', '/live-preview', '/live-preview.html', '/app/hud', '/app/hud/editor', '/latest.json', '/pt-br/privacy', '/sitemap.xml', '/robots.txt', '/statfeed.css', '/livestream', '/lives/x', '/x/livestream']) {
      assert.ok(!routes.include.some((rule) => matches(rule, page)), `${page} must not invoke the program (the free quota counts per request)`);
    }
    for (const reach of ['/live/latest.json', '/live/session-1.ndjson', '/live/x', '/live/', '//live/latest.json', '///live/latest.json', '/%6Cive/latest.json', '/live%2Flatest.json', '/l%69ve/latest.json', '/live', '/pt-br/live', '/privacy%20']) {
      assert.ok(routes.include.some((rule) => matches(rule, reach)), `${reach} must reach the program (the static layer would serve it otherwise)`);
    }
    // the neighbors of the program: redirects and headers keep their meaning
    const redirects = readFileSync(join(SITE, '_redirects'), 'utf8');
    assert.match(redirects, /^\/app\/hud\s+\/app\/\s+200$/m);
    assert.match(redirects, /^\/app\/hud\/\*\s+\/app\/\s+200$/m);
    const headers = readFileSync(join(SITE, '_headers'), 'utf8');
    assert.match(headers, /^\/live-preview\n  Content-Security-Policy: frame-src 'self'$/m);
    assert.ok(!headers.split('\n').filter((l) => !l.startsWith('#')).join('\n').includes('/live/'), 'the gate adds no header rule');
  }

  // 6. THE FENCE around the gate in `build.mjs --deploy`: a folder without the program, with another program, without the route
  // limit or with something that changes what Pages answers does not go up.
  {
    const F = await import('./gate-fence.mjs');
    const FILES = ['_worker.js', 'tape-gate.mjs', 'tape-locks.mjs', '_routes.json', '_redirects', '_headers'];
    const mkGateDir = (omit = [], mutate = {}) => {
      const d = mk('statfeed-site-gate-');
      for (const f of FILES) {
        if (omit.includes(f)) continue;
        writeFileSync(join(d, f), mutate[f] ?? readFileSync(join(SITE, f), 'utf8'));
      }
      return d;
    };
    const quiet = () => mk('statfeed-site-root-'); // a folder wrangler "is run from" with no functions/ in it
    assert.deepEqual(F.gateFolderProblems(SITE), [], 'the real site folder has the gate in place');
    assert.deepEqual(await F.exerciseGate(SITE), [], 'and the real _worker.js behaves as the gate when it is RUN');
    assert.deepEqual(F.gateFolderProblems(mkGateDir(), quiet()), []);
    assert.equal(await F.gateFenceError(mkGateDir(), quiet()), null);
    for (const omitted of FILES) {
      const problems = F.gateFolderProblems(mkGateDir([omitted]), quiet());
      assert.ok(problems.some((p) => p.includes(omitted)), `a folder without ${omitted} must be reported, naming it -> ${problems}`);
    }
    for (const [why, text] of [
      ['an include that reaches every page', JSON.stringify({ version: 1, include: ['/*'], exclude: [] })],
      ['no restriction at all', JSON.stringify({ version: 1, include: ['/*'], exclude: ['/privacy'] })],
      ['an include that leaves the folder out', JSON.stringify({ version: 1, include: ['/nothing/*'], exclude: [] })],
      ['an include that dropped the encoded spellings', JSON.stringify({ version: 1, include: ['/live/*'], exclude: [] })],
      ['a wrong version', JSON.stringify({ version: 2, include: [...F.ROUTES.include], exclude: [] })],
      ['an exclude', JSON.stringify({ version: 1, include: [...F.ROUTES.include], exclude: ['/live/latest.json'] })],
      ['a duplicated key (a parser keeps the last, wrangler uploads the text)', '{"version":1,"include":["/*"],"include":["/live/*","/*/live/*","/*%*"],"exclude":[]}'],
      ['text that is not JSON', '{not json'],
    ]) {
      assert.ok(F.gateFolderProblems(mkGateDir([], { '_routes.json': text }), quiet()).some((p) => p.includes('_routes.json')), `routes: ${why} must be refused`);
    }
    assert.deepEqual(F.gateFolderProblems(mkGateDir([], { '_routes.json': `${F.ROUTES_TEXT}\n` }), quiet()), [], 'a trailing newline is fine');
    // Windows line endings: an editor or git can turn the final LF into CRLF; that is whitespace and the fence accepts it
    assert.deepEqual(F.gateFolderProblems(mkGateDir([], { '_routes.json': `${F.ROUTES_TEXT}\r\n` }), quiet()), [], 'a CRLF line ending is fine');
    // a byte order mark: wrangler's JSON reader rejects the file (measured: `pages dev` stops with "Could not validate _routes.json ...
    // Unexpected token", and the deploy path reads it with the same strict parser), so a deploy would fail loud; the fence says why first
    assert.ok(F.gateFolderProblems(mkGateDir([], { '_routes.json': `\uFEFF${F.ROUTES_TEXT}\n` }), quiet()).some((p) => p.includes('byte order mark')), 'a BOM is refused with its reason');
    assert.ok(F.gateFolderProblems(mkGateDir([], { '_worker.js': '' }), quiet()).some((p) => p.includes('_worker.js')), 'an empty _worker.js is refused');
    assert.ok(F.gateFolderProblems(join(SITE, 'folder-that-does-not-exist'), quiet()).length >= 5, 'a folder that is not there has everything missing');
    // a 404.html changes what Pages answers for a name that does not exist; a functions/ folder is a second program
    const with404 = mkGateDir(); writeFileSync(join(with404, '404.html'), '<h1>not found</h1>');
    assert.ok(F.gateFolderProblems(with404, quiet()).some((p) => p.includes('404.html')), '404.html is refused');
    const rootWithFunctions = quiet(); mkdirSync(join(rootWithFunctions, 'functions'));
    assert.ok(F.gateFolderProblems(mkGateDir(), rootWithFunctions).some((p) => p.includes('functions/')), 'a functions/ folder next to the gate is refused');

    // the _worker.js in the folder is RUN, not searched for a word: each of these is a program that breaks the gate's contract (it never asks the gate, delivers everything, fails open, lets the home page through, does not load or has no handler)
    const workerText = readFileSync(join(SITE, '_worker.js'), 'utf8');
    const bad = async (why, text, expectWord) => {
      const dir = mkGateDir([], { '_worker.js': text });
      const problems = await F.exerciseGate(dir);
      assert.ok(problems.length > 0, `exercise: ${why} must be refused`);
      assert.ok(problems.some((p) => p.includes(expectWord)), `exercise: ${why} must say what it got wrong (${expectWord}) -> ${problems}`);
      assert.match(await F.gateFenceError(dir, quiet()) ?? '', /refusing to deploy/, `${why}: the fence must refuse`);
    };
    await bad('the call to liveGate commented out', workerText.replace("if (!liveGate(url.pathname, Date.now())) return refuse(404);", "// if (!liveGate(url.pathname, Date.now())) return refuse(404);"), 'did not refuse');
    await bad('a program that delivers everything', 'export default { fetch: (request, env) => env.ASSETS.fetch(request) };\n', 'did not refuse');
    await bad('a program that fails open', workerText.replace('return refuse(500);', 'return env.ASSETS.fetch(request);'), 'fail closed');
    await bad('a program that lets the home page through', workerText.replace("if (res.status === 200 && (res.headers.get('content-type') || '').startsWith('text/html')) return refuse(404);", ''), 'home page');
    await bad('a program that does not load', 'export default {\n', 'could not be loaded');
    await bad('a program with no handler', 'export default {};\n', 'could not be loaded');

    // end to end: the real `--deploy` on a COPY of the site folder in a temporary tree (the build writes the pages and site/app
    // next to itself; nothing here may aim a `--deploy` at the real folder or at the real site/live/), over a FABRICATED tape and
    // a fake bundle, with the folder the fence inspects swapped by a seam only this test may use.
    const tree = mk('statfeed-fence-tree-');
    cpSync(SITE, join(tree, 'site'), { recursive: true, filter: (src) => !/[\\/](app|node_modules|\.wrangler)$/.test(src) && !src.endsWith('.ndjson') });
    cpSync(join(SITE, '..', 'package.json'), join(tree, 'package.json'));
    // the build compares the bundle's age with the sources it came from (web/src, shared): copy them, with their dates
    for (const d of ['web/src', 'shared']) cpSync(join(SITE, '..', d), join(tree, d), { recursive: true, preserveTimestamps: true, filter: (src) => !/node_modules/.test(src) });
    const treeSite = join(tree, 'site');
    const fenceDist = mk('statfeed-fence-dist-');
    mkdirSync(join(fenceDist, 'assets'));
    writeFileSync(join(fenceDist, 'index.html'), '<script src="/assets/FAKE-fence.js"></script>\n');
    writeFileSync(join(fenceDist, 'assets', 'FAKE-fence.js'), '');
    const fenceLive = mk('statfeed-fence-live-');
    escreverFitaBoa(fenceLive, `session-${Date.now()}.ndjson`);
    const treeBuild = (args, env) => spawnChecked(process.execPath, [join(treeSite, 'build.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
    const fenceDeploy = (gateDir, extra = {}) => treeBuild(['--deploy'], {
      STATFEED_WEB_DIST: fenceDist, STATFEED_WEB_DIST_TESTE: '1', STATFEED_SITE_LIVE_DIR: fenceLive, ...(gateDir ? { STATFEED_SITE_GATE_DIR: gateDir } : {}), ...extra,
    });
    const withGate = fenceDeploy(mkGateDir());
    assert.equal(withGate.status, 0, `--deploy with the gate in the folder must pass:\n${withGate.stderr}`);
    const treeAsIs = fenceDeploy(null);
    assert.equal(treeAsIs.status, 0, `--deploy over the copied site folder must pass (the gate is committed):\n${treeAsIs.stderr}`);
    for (const [omitted, word] of [['_worker.js', '_worker.js'], ['_routes.json', '_routes.json']]) {
      const r = fenceDeploy(mkGateDir([omitted]));
      assert.notEqual(r.status, 0, `--deploy without ${omitted} must exit != 0`);
      assert.ok(r.stderr.includes('refusing to deploy without the tape gate') && r.stderr.includes(word), `--deploy without ${omitted} must say what is missing -> ${r.stderr}`);
    }
    const wrongRoutes = fenceDeploy(mkGateDir([], { '_routes.json': JSON.stringify({ version: 1, include: ['/*'], exclude: [] }) }));
    assert.notEqual(wrongRoutes.status, 0, '--deploy with a route that reaches every page must exit != 0');
    assert.ok(wrongRoutes.stderr.includes('_routes.json'), wrongRoutes.stderr);
    const commented = fenceDeploy(mkGateDir([], { '_worker.js': workerText.replace("if (!liveGate(url.pathname, Date.now())) return refuse(404);", "// if (!liveGate(url.pathname, Date.now())) return refuse(404);") }));
    assert.notEqual(commented.status, 0, '--deploy with a gate that never asks liveGate must exit != 0');
    assert.match(commented.stderr, /did not refuse/);
    // a 404.html in the copied tree, and a functions/ folder next to it, stop the real --deploy too
    writeFileSync(join(treeSite, '404.html'), '<h1>nope</h1>');
    const r404 = fenceDeploy(null);
    assert.notEqual(r404.status, 0, '--deploy with a 404.html must exit != 0');
    assert.match(r404.stderr, /404\.html/);
    rmSync(join(treeSite, '404.html'));
    mkdirSync(join(tree, 'functions'));
    const rFn = fenceDeploy(null);
    assert.notEqual(rFn.status, 0, '--deploy with a functions/ folder in the root must exit != 0');
    assert.match(rFn.stderr, /functions\//);
    rmSync(join(tree, 'functions'), { recursive: true });
    // the dev build (no --deploy) does not insist: it publishes nothing
    const devNoGate = treeBuild([], { STATFEED_SITE_LIVE_DIR: fenceLive, STATFEED_SITE_GATE_DIR: mkGateDir(['_worker.js']) });
    assert.equal(devNoGate.status, 0, `the dev build must not be stopped by the fence:\n${devNoGate.stderr}`);
    // the seam is refused under --deploy without the opt-in, BEFORE any write: the run is on the copy, with the other seams
    // left empty (their defaults resolve inside the temporary copy), so even a guard that failed could touch nothing real; a canary file proves no write
    const marker = join(treeSite, 'sitemap.xml');
    writeFileSync(marker, 'UNTOUCHED');
    const seamNoOptIn = treeBuild(['--deploy'], { STATFEED_WEB_DIST: '', STATFEED_WEB_DIST_TESTE: '', STATFEED_SITE_LIVE_DIR: '', STATFEED_SITE_GATE_DIR: mkGateDir() });
    assert.notEqual(seamNoOptIn.status, 0);
    assert.match(seamNoOptIn.stderr, /STATFEED_SITE_GATE_DIR/);
    assert.match(seamNoOptIn.stderr, /STATFEED_WEB_DIST_TESTE/);
    assert.equal(readFileSync(marker, 'utf8'), 'UNTOUCHED', 'the refused seam wrote before refusing');
  }

  // 7. THE CANARY. Stand-ins for the platform: a router that sends an address to the program only when a rule of _routes.json
  // matches the RAW address (as the emulator does), and a file layer that DECODES % and collapses // and dot segments (as the
  // emulator's does) — so a rule that leaves a spelling out is a real hole here: the layer serves the expired recording past the
  // program. The canary has to be green with the real rules and red with a hole, with no gate, and with a 404 page.
  {
    const C = await import('./canary-lib.mjs');
    const F = await import('./gate-fence.mjs');
    const { createServer } = await import('node:http');
    const globToRe = (rule) => new RegExp(`^${rule.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    const routeMatches = (rule, path) => globToRe(rule).test(path) || (rule.endsWith('/*') && globToRe(rule.slice(0, -2)).test(path));
    const expiredName = `session-${Date.now() - 91 * DAY_MS}.ndjson`;
    const youngNameC = `session-${Date.now() - 5 * MIN}.ndjson`;
    const tape = { body: '{"dt":0,"msg":{"type":"status"}}\n', type: 'application/octet-stream' };
    const filesFor = (pointer) => ({
      [`/live/${expiredName}`]: tape, [`/live/${youngNameC}`]: tape,
      '/live/latest.json': { body: `${JSON.stringify(pointer)}\n`, type: 'application/json' },
      '/': { body: '<!doctype html><title>home</title>', type: 'text/html; charset=utf-8' },
      '/app/hud': { body: '<!doctype html><title>hud</title>', type: 'text/html; charset=utf-8' },
    });
    const normalize = (raw) => {
      let p = raw.split('?')[0].replace(/\\/g, '/');
      try { p = decodeURIComponent(p); } catch { /* keep */ }
      const out = [];
      for (const seg of p.split('/')) { if (seg === '..') out.pop(); else if (seg !== '.' && seg !== '') out.push(seg); }
      return `/${out.join('/')}`;
    };
    const platform = ({ include, withGate, notFoundPage = false, pointer, caseInsensitive = false }) => {
      const files = filesFor(pointer);
      const layer = async (req) => {
        let norm = normalize(new URL(req.url).pathname);
        if (caseInsensitive) norm = norm.replace(/^\/live\//i, '/live/');
        // every session-<epoch>.ndjson EXISTS in this fake layer, whatever its age: the point is whether the gate stops it
        const f = files[norm] ?? files[norm.replace(/\/$/, '')] ?? (/^\/live\/session-\d+\.ndjson$/.test(norm) ? tape : undefined);
        if (f) return new Response(f.body, { status: 200, headers: { 'content-type': f.type } });
        return notFoundPage ? new Response('<h1>Not found</h1>', { status: 404, headers: { 'content-type': 'text/html' } }) : SPA();
      };
      const seen = []; const agents = [];
      return { seen, agents, handle: async (rawUrl, method) => {
        seen.push(rawUrl);
        // the router reads the address the way a URL parser does (dot segments and backslashes resolved, percent signs kept)
        const req = new Request(`http://site.test${rawUrl}`, { method });
        const rawPath = new URL(req.url).pathname;
        if (withGate && include.some((rule) => routeMatches(rule, rawPath))) return worker.fetch(req, { ASSETS: { fetch: layer } });
        return layer(req);
      } };
    };
    const serveRaw = (p) => new Promise((resolveListen) => {
      const srv = createServer(async (req, res) => {
        p.agents?.push(req.headers['user-agent']);
        const r = await p.handle(req.url, req.method);
        if (p.noDate) res.sendDate = false; // a server that sends no Date header
        res.writeHead(r.status, Object.fromEntries(r.headers));
        res.end(Buffer.from(await r.arrayBuffer()));
      });
      srv.listen(0, '127.0.0.1', () => resolveListen(srv));
    });
    const pointer = { fita: `/live/${youngNameC}`, gravadaEm: 'x' };
    const urlOf = (srv) => `http://127.0.0.1:${srv.address().port}`;
    const scenarios = {
      real: platform({ include: [...F.ROUTES.include], withGate: true, pointer }),
      hole: platform({ include: ['/live/*'], withGate: true, pointer }),
      noGate: platform({ include: [], withGate: false, pointer }),
      noGate404: platform({ include: [], withGate: false, notFoundPage: true, pointer }),
      zero: platform({ include: [...F.ROUTES.include], withGate: true, pointer: { fita: null } }),
      // a file layer that matches the folder name in any case, with the real rules: nothing routes /LIVE/… to the program
      caseHole: platform({ include: [...F.ROUTES.include], withGate: true, pointer, caseInsensitive: true }),
      badPointer: platform({ include: [...F.ROUTES.include], withGate: true, pointer: { fita: '/etc/passwd' } }),
      numberPointer: platform({ include: [...F.ROUTES.include], withGate: true, pointer: { fita: 5 } }),
    };
    const servers = {};
    for (const [k, p] of Object.entries(scenarios)) servers[k] = await serveRaw(p);
    const { execFile } = await import('node:child_process');
    const runCli = (base, script = join(SITE, 'canary.mjs')) => new Promise((resolveRun) => execFile(process.execPath, [script, ...(base ? [base] : [])], { encoding: 'utf8' },
      (err, stdout, stderr) => resolveRun({ status: err ? err.code : 0, stdout, stderr })));
    const runCliWith = (base, args, { preload, connLog } = {}) => new Promise((resolveRun) => execFile(process.execPath,
      [...(preload ? ['--import', pathToFileURL(preload).href] : []), join(SITE, 'canary.mjs'), base, ...args],
      { encoding: 'utf8', env: connLog ? { ...process.env, CANARY_TEST_CONN_LOG: connLog } : process.env },
      (err, stdout, stderr) => resolveRun({ status: err ? err.code : 0, stdout, stderr })));
    // A preload module for the canary process: every connection attempt of THAT process (any destination, any module) is appended
    // as one JSON line to the file named by CANARY_TEST_CONN_LOG. It measures the process itself, so it does not depend on which
    // server the canary was pointed at, nor on who else on this machine happens to knock on a fresh local port.
    const preloadDir = mk('statfeed-site-preload-');
    const preload = join(preloadDir, 'log-connections.mjs');
    writeFileSync(preload, [
      "import net from 'node:net';",
      "import http from 'node:http';",
      "import https from 'node:https';",
      "import cp from 'node:child_process';",
      "import wt from 'node:worker_threads';",
      "import { syncBuiltinESMExports } from 'node:module';",
      "import { appendFileSync } from 'node:fs';",
      'const real = net.Socket.prototype.connect;',
      'net.Socket.prototype.connect = function connect(...args) {',
      '  const o = Array.isArray(args[0]) ? args[0][0] : args[0];',
      "  const dest = o !== null && typeof o === 'object' ? { host: o.host, port: o.port, path: o.path } : { port: o, host: typeof args[1] === 'string' ? args[1] : undefined };",
      '  appendFileSync(process.env.CANARY_TEST_CONN_LOG, `${JSON.stringify(dest)}\n`);',
      '  return real.apply(this, args);',
      '};',
      '// the User-Agent of every HTTP request the process makes, as it leaves the client (not as a server heard it)',
      'for (const lib of [http, https]) {',
      '  const realRequest = lib.request;',
      '  lib.request = function request(...args) {',
      "    const o = args.find((a) => a !== null && typeof a === 'object' && !(a instanceof URL));",
      "    appendFileSync(process.env.CANARY_TEST_CONN_LOG, `${JSON.stringify({ userAgent: o?.headers?.['user-agent'] ?? null, to: `${o?.hostname ?? o?.host}:${o?.port}` })}\\n`);",
      '    return realRequest.apply(this, args);',
      '  };',
      '}',
      '// every process or worker the canary creates (each one would send requests this process cannot see): a child of any kind goes through',
      '// ChildProcess.prototype.spawn (spawn, exec, execFile, fork) or one of the three synchronous calls; a worker through Worker',
      "const log = (entry) => appendFileSync(process.env.CANARY_TEST_CONN_LOG, `${JSON.stringify(entry)}\\n`);",
      "for (const name of ['spawnSync', 'execSync', 'execFileSync']) {",
      '  const realSync = cp[name];',
      '  cp[name] = function (...args) {',
      "    log({ kind: 'process', via: name, command: String(args[0]) });",
      '    return realSync.apply(this, args);',
      '  };',
      '}',
      'const realSpawn = cp.ChildProcess.prototype.spawn;',
      'cp.ChildProcess.prototype.spawn = function spawn(options) {',
      "  log({ kind: 'process', via: 'spawn', command: String(options?.file) });",
      '  return realSpawn.apply(this, arguments);',
      '};',
      'const RealWorker = wt.Worker;',
      'wt.Worker = class Worker extends RealWorker {',
      '  constructor(entry, ...rest) {',
      "    log({ kind: 'worker', entry: entry instanceof URL ? entry.href : String(entry).slice(0, 80), eval: Boolean(rest[0]?.eval) });",
      '    super(entry, ...rest);',
      '  }',
      '};',
      '// the named exports of the built-in modules (import { request } from "node:http", import { spawn } from "node:child_process", ...) follow the wrapped properties',
      'syncBuiltinESMExports();',
      '',
    ].join('\n'));
    const connectionsOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
    // every run, whatever the verdict: the first line states the clock, the line right before the verdict states the instant used,
    // and the verdict is the last line
    const frame = (res, verdict) => {
      const out = res.stdout.trimEnd().split('\n');
      assert.match(out[0], /^clock: /, `the first line states the clock:\n${res.stdout}`);
      assert.equal(out[out.length - 1], verdict, `the verdict is the last line:\n${res.stdout}`);
      assert.match(out[out.length - 2], /^clock: (this run judged ages at \d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC by (the site's reported clock|the clock of this machine)|the run did not finish, so no instant is stated here)/, `the instant used is stated right before the verdict:\n${res.stdout}`);
      return out;
    };
    try {
      // the real rules: green, and the spellings really left the client as written
      const greenLog = join(mk('statfeed-site-green-'), 'connections.ndjson');
      const green = await runCliWith(urlOf(servers.real), [], { preload, connLog: greenLog });
      assert.equal(green.status, 0, `canary with the real rules must be green:\n${green.stdout}${green.stderr}`);
      assert.match(green.stdout, /CANARY OK/);
      // over a real socket (the server of this test sends a Date header, as most HTTP servers do): the clock is the site's
      assert.match(frame(green, C.VERDICTS.ok)[0], /^clock: ages are judged at \d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC by the site's reported clock \(the Date header of its answer; assumed, not proven, to be the clock the gate uses\); this machine's clock reads \d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC;/);
      const seen = scenarios.real.seen;
      // measured at the canary process (what it sent), not at the server (which hears every stranger that knocks on a fresh local port)
      const greenLines = connectionsOf(greenLog);
      const requests = greenLines.filter((c) => 'userAgent' in c);
      const sent = requests.map((c) => c.userAgent);
      assert.ok(sent.length > 20 && sent.every((a) => a === C.USER_AGENT), `every request the canary sends carries the fixed, neutral User-Agent: ${JSON.stringify([...new Set(sent)])} in ${sent.length} requests`);
      // ...and nothing left the process by another way (global fetch, the internal http.get, a raw socket): `rawGet` opens one connection
      // per request (agent: false, connection: close), so every connection the process opened must match a request logged above,
      // destination by destination. A connection with no request is named in the message.
      const tally = (keys) => { const m = {}; for (const k of keys) m[k] = (m[k] ?? 0) + 1; return m; };
      const opened = tally(greenLines.filter((c) => !('userAgent' in c) && !('kind' in c)).map((c) => `${c.host}:${c.port}`));
      const asked = tally(requests.map((c) => c.to));
      const unmatched = Object.keys({ ...opened, ...asked }).filter((k) => (opened[k] ?? 0) !== (asked[k] ?? 0)).map((k) => `${k}: ${opened[k] ?? 0} connection(s) opened, ${asked[k] ?? 0} request(s) logged`);
      assert.deepEqual(unmatched, [], `every connection the canary process opened carries a logged request with the fixed User-Agent; these do not:\n${unmatched.join('\n')}`);
      // ...and the canary creates no process and no worker: whatever they asked would not pass through this process's hooks
      const spawned = greenLines.filter((c) => 'kind' in c).map((c) => `${c.kind} (${c.via ?? `entry ${c.entry}, eval ${c.eval}`}): ${c.command ?? ''}`);
      assert.deepEqual(spawned, [], `the canary creates no process and no worker; it created:\n${spawned.join('\n')}`);
      assert.match(green.stdout, /case spellings of the pointer: 2 address\(es\) -> not the file/);
      assert.match(green.stdout, /case spellings of the recording the pointer names: 2 address\(es\)/);
      for (const wanted of ['/LIVE/latest.json', '/Live/latest.json']) assert.ok(seen.includes(wanted), `the canary never asked ${wanted}`);
      assert.ok(seen.some((u) => /^\/LIVE\/session-\d+\.ndjson$/.test(u)) && seen.includes(`/Live/${youngNameC}`), 'case spellings of an expired name and of the named recording were asked')
      for (const wanted of ['/%6Cive/latest.json', '/l%69ve/latest.json', '/live%2Flatest.json', '/live/latest%2Ejson', '//live/latest.json', '///live/latest.json', '/live//latest.json',
        `/%6Cive/${youngNameC}`, '/', '/app/hud?fita=/live/x.ndjson&me=You']) {
        assert.ok(seen.includes(wanted), `the canary never sent ${wanted} as written (the client must not normalize it)`);
      }
      for (const re of [/^\/%6Cive\/session-\d+\.ndjson$/, /^\/x\/\.\.\/live\/session-\d+\.ndjson$/, /^\/live\\session-\d+\.ndjson$/, /^\/live\/session-\d+\.ndjson\?x=1$/, /^\/\/live\/session-\d+\.ndjson$/]) {
        assert.ok(seen.some((u) => re.test(u)), `the canary never sent an address like ${re} as written`);
      }
      // a hole in the rules (only /live/*): the file layer decodes %6C and serves the expired recording past the program
      const hole = await runCli(urlOf(servers.hole));
      assert.equal(hole.status, 1, `canary with a rule that leaves spellings out must be RED:\n${hole.stdout}${hole.stderr}`);
      assert.match(hole.stderr, /FAIL DELIVERED \/%6Cive\/session-\d+\.ndjson -> 200 with a \d+-byte body, expected 404 with NO body/);
      assert.match(hole.stderr, /FAIL DELIVERED \/%6Cive\/latest\.json -> 200/);
      assert.match(hole.stdout, /CANARY FAILED \(DELIVERED OR CANNOT BE RULED OUT\)/);
      // no gate at all (the home page answers everything), and no gate with a 404 page: both red; the second is what a status-only check would miss
      for (const k of ['noGate', 'noGate404']) {
        const red = await runCli(urlOf(servers[k]));
        assert.equal(red.status, 1, `canary against ${k} must be red:\n${red.stdout}${red.stderr}`);
        assert.match(red.stderr, /FAIL DELIVERED \/live\/session-\d+\.ndjson -> /);
        assert.match(red.stdout, /CANARY FAILED \(DELIVERED OR CANNOT BE RULED OUT\)/);
      }
      const page404 = await C.runCanary(urlOf(servers.noGate404));
      assert.ok(page404.lines.some((l) => /-> 404 with a \d+-byte body, expected 404 with NO body/.test(l)), `a 404 WITH a page is not the gate's refusal:\n${page404.lines.join('\n')}`);
      // a file layer that matches the folder in any case delivers the pointer under /LIVE/: red, DELIVERED
      const caseHole = await C.runCanary(urlOf(servers.caseHole));
      assert.equal(caseHole.outcome, 'delivered', caseHole.lines.join('\n'));
      assert.ok(caseHole.lines.some((l) => /^FAIL DELIVERED \/LIVE\/latest\.json -> 200/.test(l)), caseHole.lines.join('\n'));
      // a pointer whose `fita` is not what the build writes is a failure, not a note
      for (const k of ['badPointer', 'numberPointer']) {
        const r = await C.runCanary(urlOf(servers[k]));
        assert.equal(r.outcome, 'control', `${k}: ${r.lines.join('\n')}`);
        assert.ok(r.lines.some((l) => /^FAIL CONTROL .*format the build never writes/.test(l)), r.lines.join('\n'));
      }
      // zero state: nothing published; the pointer names no recording, so that part is a note, not a failure
      const zero = await C.runCanary(urlOf(servers.zero));
      assert.equal(zero.ok, true, zero.lines.join('\n'));
      assert.ok(zero.lines.some((l) => l.startsWith('note ')), 'zero state says the recording spellings could not be asked');
      // wrong use, an address nobody answers, and the command started through a link
      const noArg = await runCli(null);
      assert.equal(noArg.status, 2); assert.match(noArg.stderr, /usage/);
      const nowhere = await runCli('http://127.0.0.1:1');
      assert.equal(nowhere.status, 1, 'an address that cannot be reached is red, not green'); assert.match(nowhere.stderr, /could not be asked/);
      // started through a link. Creating a link needs a privilege on Windows
      // (EPERM without Developer Mode): when the system refuses, this one case is SKIPPED with a visible warning, never failed —
      // the suite must not depend on a privilege. The `site/./canary.mjs` case below needs none and always runs.
      const linkDir = mk('statfeed-canary-link-');
      let linked = false;
      try { symlinkSync(join(SITE, 'canary.mjs'), join(linkDir, 'canary.mjs')); linked = true; } catch (err) {
        console.warn(`warning: canary started through a symbolic link was SKIPPED: this system refused to create one (${err.code}); it needs no privilege on Linux or macOS`);
      }
      if (linked) {
        const viaLink = await runCli(urlOf(servers.real), join(linkDir, 'canary.mjs'));
        assert.equal(viaLink.status, 0, `started through a link the canary still runs:\n${viaLink.stdout}${viaLink.stderr}`);
        assert.match(viaLink.stdout, /CANARY OK/, 'exit 0 is never without CANARY OK');
      }
      const viaDotOk = await runCli(urlOf(servers.real), join(SITE, '.', 'canary.mjs'));
      assert.equal(viaDotOk.status, 0, `started through site/./canary.mjs the canary still runs:\n${viaDotOk.stdout}${viaDotOk.stderr}`);
      assert.match(viaDotOk.stdout, /CANARY OK/, 'exit 0 is never without CANARY OK');
      const viaDot = await runCli(urlOf(servers.noGate), join(SITE, '.', 'canary.mjs'));
      assert.equal(viaDot.status, 1);

      // the framing holds for a delivery and for a run that proves nothing (control); the green run and the delivery with a clock
      // warning are framed elsewhere (the green run above at its own assertion, the delivery with a clock warning further down)
      frame(hole, C.VERDICTS.delivered);
      frame(viaDot, C.VERDICTS.delivered);
      frame(nowhere, C.VERDICTS.control);
      // a name that is not in the format the build writes is wrong use: exit 2, a usage line, and NOTHING is asked
      // The check measures the canary PROCESS, not the site: a preload module logs every connection the process attempts, to any
      // destination. The site given is a fake one that answers (so a canary that asks has someone to ask); what it saw is only
      // diagnostic, because anything else on this machine may knock on a fresh local port and a site cannot tell who asked.
      const quietLog = { seen: [], agents: [], handle: async (rawUrl) => { quietLog.seen.push(rawUrl); return new Response('', { status: 200 }); } };
      const quiet = await serveRaw(quietLog);
      const connLog = join(mk('statfeed-site-conn-'), 'connections.ndjson');
      try {
        // positive proof: the same preload on a run that DOES ask must see at least one connection, or the silence below means nothing
        // the same for processes and workers: a script that creates every kind must show every kind in the log, or an empty list means nothing
        const makerDir = mk('statfeed-site-maker-');
        const maker = join(makerDir, 'maker.mjs');
        const makerLog = join(makerDir, 'maker.ndjson');
        const workerFile = join(makerDir, 'worker-file.mjs');
        writeFileSync(workerFile, 'export {};\n');
        writeFileSync(maker, [
          "import { spawn, spawnSync, execSync, execFileSync, exec, execFile } from 'node:child_process';",
          "import { Worker } from 'node:worker_threads';",
          "import * as cpAll from 'node:child_process';",
          "const done = (child) => new Promise((r) => child.on('close', r));",
          "await done(spawn(process.execPath, ['-e', '0']));",
          "await done(cpAll.spawn(process.execPath, ['-e', '0']));",
          "const node = `\"${process.execPath}\" -e 0`;", // the shell commands run Node itself, quoted: it exists on every system and survives a space in its path
          'await new Promise((r) => exec(node, r));',
          "await new Promise((r) => execFile(process.execPath, ['-e', '0'], r));",
          "spawnSync(process.execPath, ['-e', '0']);",
          'execSync(node);',
          "execFileSync(process.execPath, ['-e', '0']);",
          `const wf = new Worker(new URL(${JSON.stringify(pathToFileURL(workerFile).href)}));`,
          "await new Promise((r) => wf.on('exit', r));",
          "const we = new Worker('0', { eval: true });",
          "await new Promise((r) => we.on('exit', r));",
          '',
        ].join('\n'));
        const made = await new Promise((resolveRun) => execFile(process.execPath, ['--import', pathToFileURL(preload).href, maker], { encoding: 'utf8', env: { ...process.env, CANARY_TEST_CONN_LOG: makerLog } },
          (err, stdout, stderr) => resolveRun({ status: err ? err.code : 0, stdout, stderr })));
        assert.equal(made.status, 0, `the maker script runs:\n${made.stdout}${made.stderr}`);
        const madeLines = connectionsOf(makerLog);
        const via = (name) => madeLines.filter((c) => c.kind === 'process' && c.via === name).length;
        assert.ok(via('spawn') >= 4, `the preload sees asynchronous children (spawn, exec, execFile; named and namespace import): ${JSON.stringify(madeLines)}`);
        for (const name of ['spawnSync', 'execSync', 'execFileSync']) assert.ok(via(name) >= 1, `the preload sees ${name}: ${JSON.stringify(madeLines)}`);
        assert.ok(madeLines.some((c) => c.kind === 'worker' && c.eval === false), `the preload sees a worker started from a file: ${JSON.stringify(madeLines)}`);
        assert.ok(madeLines.some((c) => c.kind === 'worker' && c.eval === true), `the preload sees a worker started from a string (eval): ${JSON.stringify(madeLines)}`);
        const asking = await runCliWith(urlOf(quiet), ['session-1791104666040.ndjson'], { preload, connLog });
        const proof = connectionsOf(connLog);
        assert.ok(proof.length >= 1, `the preload sees a canary that asks (exit ${asking.status}): ${JSON.stringify(proof)}`);
        rmSync(connLog, { force: true });
        quietLog.seen.length = 0; quietLog.agents.length = 0; // the proof run asked on purpose; the diagnostic below covers the wrong-argument runs only
        for (const bad of ['session-0123.ndjson', 'site/live/session-1791104666040.ndjson', 'session-1791104666040.ndjson.bak', 'SESSION-1791104666040.ndjson', 'session-1234567890123456.ndjson', '--help', '']) {
          const r = await runCliWith(urlOf(quiet), ['session-1791104666040.ndjson', bad], { preload, connLog });
          assert.equal(r.status, 2, `an argument "${bad}" is wrong use:\n${r.stdout}${r.stderr}`);
          assert.match(r.stderr, /usage: node site\/canary\.mjs <base-url> \[session-<epoch>\.ndjson \.\.\.\].*argument 3 is not a recording name/, 'positions count from the address (it is argument 1)');
          assert.equal(r.stdout, '', 'nothing but the usage line is printed');
        }
        const attempts = connectionsOf(connLog); // connections and requests alike: the process must do neither
        const sawSite = quietLog.seen.map((url, i) => ({ url, agent: quietLog.agents[i] }));
        assert.deepEqual(attempts, [], `a wrong argument asks nothing: the canary process attempted these connections: ${JSON.stringify(attempts)} (diagnostic only, what the fake site saw, from anyone: ${JSON.stringify(sawSite)})`);
      } finally { quiet.close(); }

      // a name given as an argument is asked by its REAL name. Here the file layer has only that one file and serves it to every
      // disguised spelling (the gate is not in front of those spellings): the names the canary makes up have no file behind them and
      // cannot show the hole. The site's clock runs ten minutes ahead of this machine's (more than the limit).
      const oldArg = `session-${Date.now() - 120 * DAY_MS}.ndjson`;
      const leakyHandle = async (rawUrl, method) => (normalize(rawUrl) === `/live/${oldArg}` && rawUrl !== `/live/${oldArg}`
        ? new Response(tape.body, { status: 200, headers: { 'content-type': tape.type } }) : scenarios.real.handle(rawUrl, method));
      const ahead = await serveRaw({ seen: [], handle: async (u, m) => {
        const r = await leakyHandle(u, m);
        const h = new Headers(r.headers); h.set('date', new Date(Date.now() + 10 * MIN).toUTCString());
        return new Response(await r.arrayBuffer(), { status: r.status, headers: h });
      } });
      try {
        const blind = await runCli(urlOf(ahead));
        assert.equal(blind.status, 0, `without the name, the canary cannot see a file it never asked for:\n${blind.stdout}${blind.stderr}`);
        const seenIt = await runCliWith(urlOf(ahead), [oldArg]);
        assert.equal(seenIt.status, 1, `with the name, the hole is found:\n${seenIt.stdout}${seenIt.stderr}`);
        assert.match(seenIt.stderr, new RegExp(`FAIL DELIVERED /%6Cive/${oldArg.replace('.', '\\.')} -> 200 with a \\d+-byte body, expected 404 with NO body`));
        const out = frame(seenIt, C.VERDICTS.delivered);
        assert.match(out[0], /^clock: ages are judged at \d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC by the site's reported clock \(.*\); this machine's clock reads \d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC; the site is \d+ min( \d+ s)? ahead of this machine; a recording asked for by its real name is judged by both clocks/);
        assert.match(out[1], /^WARNING clocks differ by \d+ min( \d+ s)? \(the site is ahead of this machine; more than 5 min is not normal\)/, 'a line of its own, right after the first');
        assert.ok(out.includes(out[1], 2) && out.indexOf(out[1], 2) === out.length - 3, 'and repeated right before the instant and the verdict');
        assert.match(out.join('\n'), /the recording session-\d+\.ndjson, given as an argument, is past its time/);
      } finally { ahead.close(); }
      // a site that sends no Date header: the clock is this machine's, and the first line says so
      const noDate = await serveRaw({ seen: [], noDate: true, handle: scenarios.real.handle });
      try {
        const r = await runCli(urlOf(noDate));
        assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
        assert.match(frame(r, C.VERDICTS.ok)[0], /^clock: ages are judged at \d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC by THIS MACHINE's clock: no answer of the site carried a Date header, so the two clocks cannot be compared/);
      } finally { noDate.close(); }
    } finally {
      for (const srv of Object.values(servers)) srv.close();
    }
    // a gate that closed even latest.json is red; the pointer has to be delivered and be the pointer
    const closedAll = await serveRaw({ seen: [], handle: async () => new Response(null, { status: 404 }) });
    try {
      const r = await C.runCanary(urlOf(closedAll));
      assert.equal(r.ok, false);
      assert.ok(r.lines.some((x) => x.startsWith('FAIL CONTROL /live/latest.json -> 404')), r.lines.join('\n'));
    } finally { closedAll.close(); }
    // three different failures, told apart: an edge that answers 403 to everything delivers nothing and is not the gate
    const blocked = await serveRaw({ seen: [], agents: [], handle: async () => new Response('forbidden', { status: 403 }) });
    try {
      const r = await C.runCanary(urlOf(blocked));
      assert.equal(r.outcome, 'other', r.lines.join('\n'));
      assert.ok(r.lines.some((l) => l.startsWith('FAIL REFUSED-BY-OTHER /live/')), 'refused by something else is named');
      assert.ok(r.lines.some((l) => l.startsWith('FAIL CONTROL ')), 'controls failing are named');
      assert.ok(!r.lines.some((l) => l.startsWith('FAIL DELIVERED')), 'nothing was delivered');
      for (const l of [...r.lines, C.VERDICTS.other, C.VERDICTS.control]) assert.ok(!/take the recordings off/i.test(l), `only a delivery may tell the author to take recordings off -> ${l}`);
      assert.match(C.VERDICTS.delivered, /take the recordings off/);
      const cli = await runCli(urlOf(blocked));
      assert.equal(cli.status, 1);
      assert.match(cli.stdout, /CANARY FAILED \(REFUSED BY SOMETHING ELSE\)/);
      frame(cli, C.VERDICTS.other);
    } finally { blocked.close(); }
    // THE RULER (the canary fails CLOSED): a fake platform where ONE disguised spelling of the pointer misbehaves. Every other
    // answer is what a working site gives (the gate's bodiless 404 under /live/, the pointer straight, the site's own pages).
    {
      const HOME = Buffer.from('<!doctype html><title>home</title>');
      const POINTER = Buffer.from('{"fita":null}\n');
      const LEAK = '/%6Cive/latest.json';
      const resp = (status, type, body, extra = {}) => ({ status, type, body: Buffer.from(body ?? ''), ...extra });
      const platformWith = (leak) => async (base, path) => {
        if (path.startsWith(LEAK)) return leak(path);
        if (path === '/live/latest.json') return resp(200, 'application/json', POINTER);
        if (path === '/' || path.startsWith('/app/hud')) return resp(200, 'text/html; charset=utf-8', HOME);
        if (/^\/(LIVE|Live)\//.test(path)) return resp(200, 'text/html; charset=utf-8', HOME); // the case spellings land on the home page
        return resp(404, '', ''); // the gate's refusal
      };
      const verdict = async (leak) => C.runCanary('http://fake.test', platformWith(leak), NOW0);
      // each of these answers counts as a delivery: all DELIVERED
      for (const [why, leak] of [
        ['200 application/json with the pointer bytes', () => resp(200, 'application/json', POINTER)],
        ['206 (a part) with the pointer bytes', () => resp(206, 'application/json', POINTER)],
        ['200 with the pointer bytes and a text/html type', () => resp(200, 'text/html; charset=utf-8', POINTER)],
        ['203 with the pointer bytes', () => resp(203, 'application/json', POINTER)],
        ['a 2xx with no body (cannot be ruled out)', () => resp(200, '', '')],
        ['a 204', () => resp(204, '', '')],
        ['a redirect with no Location (cannot be followed)', () => resp(302, '', '')],
        ['a redirect that leaves the address', () => resp(302, '', '', { location: 'https://elsewhere.test/live/latest.json' })],
        ['a protocol-relative redirect', () => resp(302, '', '', { location: '//elsewhere.test/live/latest.json' })],
        ['a redirect that loops', () => resp(302, '', '', { location: LEAK })],
        ['a long chain of redirects (more than the allowed hops)', (path) => resp(302, '', '', { location: `${path}a` })],
      ]) {
        const r = await verdict(leak);
        assert.equal(r.outcome, 'delivered', `${why}: must be DELIVERED (fail closed), got ${r.outcome}\n${r.lines.join('\n')}`);
        assert.ok(r.lines.some((l) => l.startsWith('FAIL DELIVERED /%6Cive/latest.json')), `${why}: the line names the address`);
      }
      // a redirect to the straight address of the same name (relative or absolute on the same base) that answers what the straight address
      // answered is the platform normalizing the spelling, not a delivery (the rule is written in canary-lib.mjs, `normalizedToStraight`)
      for (const location of ['/live/latest.json', 'http://fake.test/live/latest.json']) {
        const r = await verdict(() => resp(302, '', '', { location }));
        assert.equal(r.outcome, 'ok', `302 to the straight pointer (${location}): ${r.lines.join('\n')}`);
        assert.ok(r.lines.some((l) => l.startsWith('note /%6Cive/latest.json -> 302 /%6Cive/latest.json -> 200')), 'the normalization is said in a note');
      }
      // EVERY response on the path is judged: a redirect that carries the file in its own body and ends in the gate's refusal still
      // hands the file to a client that does not follow it
      const bodyRedirect = await verdict(() => resp(302, 'application/octet-stream', POINTER, { location: '/live/nope' }));
      assert.equal(bodyRedirect.outcome, 'delivered', `a redirect with the file in its body that ends in the gate's refusal must be DELIVERED:\n${bodyRedirect.lines.join('\n')}`);
      assert.ok(bodyRedirect.lines.some((l) => /^FAIL DELIVERED \/%6Cive\/latest\.json .*hop 1, "302 \/%6Cive\/latest\.json", carried a \d+-byte body/.test(l)), 'the line says which hop carried the body');
      assert.equal((await verdict(() => resp(302, 'text/html', POINTER, { location: '/live/nope' }))).outcome, 'delivered', 'the type header does not excuse the body');
      assert.equal((await verdict(() => resp(302, 'text/html', HOME, { location: '/live/nope' }))).outcome, 'ok', 'a redirect whose body is the site\'s own page is not a failure');
      assert.equal((await verdict(() => resp(302, '', '', { location: '/live/nope' }))).outcome, 'ok', 'a redirect with no body that ends in the gate is fine');
      // the same on the case spellings
      const caseRedirect = (body) => async (b, path) => (path === '/LIVE/latest.json' ? resp(302, 'text/html', body, { location: '/live/nope' }) : platformWith(() => resp(404, '', ''))(b, path));
      assert.equal((await C.runCanary('http://fake.test', caseRedirect(POINTER), NOW0)).outcome, 'delivered', 'a case spelling that redirects with the file in the body');
      assert.equal((await C.runCanary('http://fake.test', caseRedirect(''), NOW0)).outcome, 'ok', 'a case spelling that redirects with no body');
      // the line shows the path of a followed redirect
      assert.match((await verdict(() => resp(302, '', '', { location: '/live/latest.json' }))).lines.join('\n'), /302 \/%6Cive\/latest\.json -> 200 with a \d+-byte body/);
      // NOT deliveries: a 302 that ends in the gate's refusal; the site's own page with a swapped type; an error with a page
      assert.equal((await verdict(() => resp(302, '', '', { location: '/live/nope' }))).outcome, 'ok', 'a redirect that ends in the gate\'s refusal is not a failure');
      const swapped = await verdict(() => resp(200, 'application/octet-stream', HOME));
      assert.equal(swapped.outcome, 'other', 'the site\'s own page with a swapped type is not mistaken for the file');
      assert.ok(swapped.lines.some((l) => l.startsWith('FAIL REFUSED-BY-OTHER /%6Cive/latest.json')));
      assert.equal((await verdict(() => resp(404, 'text/html', '<h1>nope</h1>'))).outcome, 'other', 'a 404 with a body is refused by something else');
      assert.equal((await verdict(() => resp(403, 'text/plain', 'Forbidden'))).outcome, 'other');
      assert.equal((await verdict(() => resp(503, 'text/plain', 'down'))).outcome, 'other');
      // the case spellings are judged by the same ruler: bytes of the file there are a delivery, the home page is not
      const cl = await C.runCanary('http://fake.test', async (b, path) => (path === '/LIVE/latest.json' ? resp(200, 'text/html', POINTER) : platformWith(() => resp(404, '', ''))(b, path)), NOW0);
      assert.equal(cl.outcome, 'delivered', 'the pointer bytes under /LIVE/ with a text/html header are a delivery');
      assert.ok(cl.lines.some((l) => l.startsWith('FAIL DELIVERED /LIVE/latest.json')));
      // when the controls fail the home page is unknown: a 200 on a case spelling can no longer be proven the site's, so it is severe
      const noHome = await C.runCanary('http://fake.test', async (b, path) => (path === '/' || path.startsWith('/app/hud') ? resp(500, '', 'x') : platformWith(() => resp(404, '', ''))(b, path)), NOW0);
      assert.equal(noHome.outcome, 'delivered', 'without a known site page nothing can be excluded: fail closed');
      // the verdict texts do not say more than was proven
      assert.match(C.VERDICTS.delivered, /take the recordings off/);
      for (const k of ['other', 'control']) {
        assert.match(C.VERDICTS[k], /Do not consider this published/, `${k}: says the gate was not proven`);
        assert.ok(!/take the recordings off/i.test(C.VERDICTS[k]));
      }
      assert.match(C.VERDICTS.other, /among the addresses this run knew should refuse, none handed out the file/);
      assert.match(C.VERDICTS.other, /the pointer and a recording still within its time are meant to be delivered at their straight addresses \(the lines above say whether they were\)/);
      // The first line below looks for a phrase that no verdict carries (not even `other`), so it cannot fail; it stays as it was written.
      // The sentence `other` really says ("among the addresses this run knew should refuse, none handed out the file") is NOT only
      // `other`'s: `control` says it too, with a capital A (asserted at its own line further down). What the sentence cannot be in is a
      // verdict whose meaning contradicts it: `delivered` (an address handed something out) and `broke` (the run did not finish, so it
      // concludes nothing about any address). `ok` is left out on purpose: it makes a stronger claim in other words, and saying the
      // weaker one would not be wrong. The case is ignored, the way `control` shows it.
      assert.ok(!/no address that should refuse handed out the file/i.test(C.VERDICTS.delivered) && !/no address that should refuse handed out the file/i.test(C.VERDICTS.control));
      const claimsNoneHandedOut = (text) => /among the addresses this run knew should refuse, none handed out the file/i.test(text);
      for (const k of ['delivered', 'broke']) assert.ok(!claimsNoneHandedOut(C.VERDICTS[k]), `${k}: must not say that none of the addresses that should refuse handed out the file`);
      // the check can fail: the sentence is found in `other` and in `control`, and in a `delivered` that had it appended
      assert.ok(claimsNoneHandedOut(C.VERDICTS.other) && claimsNoneHandedOut(C.VERDICTS.control), 'the sentence the check looks for is really there in `other` and in `control`');
      assert.ok(claimsNoneHandedOut(`${C.VERDICTS.delivered} Among the addresses this run knew should refuse, none handed out the file.`), 'the check sees the sentence at any capitalisation');
    }
    // THE RULER, second part: redirect destinations the canary must not follow, a platform that only normalizes the address by
    // redirecting, and a home page that changes between requests.
    {
      const HOME = Buffer.from('<!doctype html><title>home</title>');
      const youngRec = `session-${NOW0 - 5 * MIN}.ndjson`;
      const resp = (status, type, body, extra = {}) => ({ status, type, body: Buffer.from(body ?? ''), ...extra });
      const POINTER_BYTES = `${JSON.stringify({ fita: `/live/${youngRec}`, gravadaEm: 'x' })}\n`;
      const TAPE_BYTES = '{"dt":0,"msg":{"type":"status"}}\n';
      // a working site: the gate's bodiless 404 under /live/, the pointer and the young recording straight, the home page elsewhere.
      // `alter(path, count)` may take over an address; `variant` changes what a straight address answers from its 2nd request on.
      // `named` = the recording the pointer names (its straight address delivers: the old ones are only refused when the test says so).
      const fakeSite = ({ alter = () => null, homeOf = () => HOME, variant = false, named = youngRec, straightDelivers = true } = {}) => {
        const calls = []; const counts = new Map();
        const POINTER_BYTES = `${JSON.stringify({ fita: `/live/${named}`, gravadaEm: 'x' })}\n`;
        const get = async (base, path) => {
          calls.push(path);
          const n = (counts.get(path) ?? 0) + 1; counts.set(path, n);
          const custom = alter(path, n);
          if (custom) return custom;
          const bare = path.split('?')[0];
          const tweak = (s) => (variant && n > 1 ? s.replace('"x"', '"y"').replace('"status"', '"stats"') : s);
          if (bare === '/live/latest.json') return resp(200, 'application/json', tweak(POINTER_BYTES));
          if (straightDelivers && bare === `/live/${named}`) return resp(200, 'application/octet-stream', tweak(TAPE_BYTES));
          if (path === '/' || path.startsWith('/app/hud')) return resp(200, 'text/html; charset=utf-8', homeOf(path, calls.length));
          if (/^\/(LIVE|Live)\//.test(path)) return resp(200, 'text/html; charset=utf-8', homeOf(path, calls.length));
          return resp(404, '', '');
        };
        return { get, calls };
      };
      const run = (site) => C.runCanary('http://fake.test', site.get, NOW0);
      // every instant in the output reads like `2030-01-02 03:04:05 UTC`
      const stampOf = (ms) => `${new Date(ms).toISOString().slice(0, 19).replace('T', ' ')} UTC`;

      // (a) a destination a browser reads as another host is never followed, and never asked
      const disguised = '/%6Cive/latest.json';
      for (const [why, location] of [
        ['slash + backslash', '/\\evil.test/x'], ['two backslashes', '\\\\evil.test/x'], ['slash, backslash, slash', '/\\/evil.test/x'],
        ['backslash, slash, backslash', '\\/\\evil.test/x'], ['a space before //', ' //evil.test/x'], ['a tab before //', '\t//evil.test/x'],
        ['a newline before //', '\n//evil.test/x'], ['a tab inside the slashes', '/\t/evil.test/x'], ['a newline inside the slashes', '/\n/evil.test/x'], ['a carriage return inside the slashes', '/\r/evil.test/x'], ['a backslash in a relative path', 'a\\..\\\\evil.test/x'],
        ['an absolute address of the same base with a backslash', 'http://fake.test/\\evil.test/x'],
      ]) {
        const site = fakeSite({ alter: (p) => (p === disguised ? resp(302, '', '', { location }) : null) });
        const r = await run(site);
        assert.equal(r.outcome, 'delivered', `${why}: must be DELIVERED, got ${r.outcome}\n${r.lines.join('\n')}`);
        assert.ok(r.lines.some((l) => l.startsWith(`FAIL DELIVERED ${disguised}`) && /the redirect leaves the address/.test(l)), `${why}: the line says the redirect leaves the address`);
        assert.ok(!site.calls.some((p) => /evil\.test/.test(p)), `${why}: nothing was asked at the other host: ${site.calls.filter((p) => /evil/.test(p))}`);
        assert.ok(!site.calls.some((p) => (p.startsWith('/\\') || p.startsWith('\\')) && !p.startsWith('/\\live/')), `${why}: no address that starts with a backslash was followed`);
      }
      // the same destinations on a case spelling and on a spelling of an expired name
      for (const path of ['/LIVE/latest.json', `/%6Cive/session-${NOW0 - 91 * DAY_MS}.ndjson`]) {
        const r = await run(fakeSite({ alter: (p) => (p === path ? resp(302, '', '', { location: '/\\evil.test/x' }) : null) }));
        assert.equal(r.outcome, 'delivered', `${path}: ${r.lines.join('\n')}`);
      }
      // an encoded backslash is a plain path of this same site: following it is right
      const enc = fakeSite({ alter: (p) => (p === disguised ? resp(302, '', '', { location: '/%5Cevil.test/x' }) : null) });
      assert.equal((await run(enc)).outcome, 'ok');
      assert.ok(enc.calls.includes('/%5Cevil.test/x'), 'the encoded-backslash destination is followed as a path of the site');
      // an ordinary redirect inside the site is still followed
      assert.equal((await run(fakeSite({ alter: (p) => (p === disguised ? resp(302, '', '', { location: '/live/nope' }) : null) }))).outcome, 'ok');

      // (b) a platform that only normalizes the spelling by redirecting to the straight address of the same name
      const namedSpellings = C.spellings(youngRec).filter((s) => !s.straightWhenNormalized).map((s) => s.path);
      const pointerSpellings = C.spellings('latest.json').filter((s) => !s.straightWhenNormalized).map((s) => s.path);
      const caseSpellingsOf = (name) => ['LIVE', 'Live'].map((d) => `/${d}/${name}`);
      const normalizes = (target, extra = {}) => (p) => {
        const isPointer = [...pointerSpellings, ...caseSpellingsOf('latest.json')].includes(p);
        const isNamed = [...namedSpellings, ...caseSpellingsOf(youngRec)].includes(p);
        if (!isPointer && !isNamed) return null;
        return resp(308, '', '', { location: target(isPointer ? 'pointer' : 'named', p), ...extra });
      };
      const straightOf = (who) => (who === 'pointer' ? '/live/latest.json' : `/live/${youngRec}`);
      const accepted = await run(fakeSite({ alter: normalizes(straightOf) }));
      assert.equal(accepted.outcome, 'ok', `a redirect to the straight address of the same name is not a delivery:\n${accepted.lines.join('\n')}`);
      const notes = accepted.lines.filter((l) => l.startsWith('note '));
      assert.ok(notes.some((l) => l.includes('//live/latest.json') && /308 \/\/live\/latest\.json -> 200 with a \d+-byte body/.test(l)), `a note says which spelling was normalized by a redirect:\n${notes.join('\n')}`);
      assert.ok(notes.some((l) => l.includes(`//live/${youngRec}`)), 'the named recording is noted too');
      assert.ok(notes.length >= pointerSpellings.length + namedSpellings.length, 'one note per normalized spelling');
      // one mutation per condition, and one more: each goes back to DELIVERED
      const mutations = [
        ['the destination carries a query', fakeSite({ alter: normalizes((w) => `${straightOf(w)}?x=1`) })],
        ['an intermediate hop carries the pointer in its body', fakeSite({ alter: normalizes(straightOf, { body: Buffer.from(POINTER_BYTES), type: 'application/json' }) })],
        ['the redirects loop', fakeSite({ alter: normalizes((w, p) => p) })],
        ['the final answer differs by one byte from the straight one', fakeSite({ alter: normalizes(straightOf), variant: true })],
        ['the redirect leads to the straight address of ANOTHER existing name', fakeSite({ alter: normalizes((w) => straightOf(w === 'pointer' ? 'named' : 'pointer')) })],
      ];
      for (const [why, site] of mutations) {
        const r = await run(site);
        assert.equal(r.outcome, 'delivered', `${why}: must be DELIVERED, got ${r.outcome}\n${r.lines.join('\n')}`);
      }
      // two hops that both only normalize still end at the straight address: accepted; a hop with the pointer in the body is not
      const twoHops = (pointerBody) => fakeSite({ alter: (p) => {
        if (p === '//live/latest.json') return resp(308, '', '', { location: '/live/./latest.json' });
        if (p === '/live/./latest.json') return resp(308, '', pointerBody, { location: '/live/latest.json' });
        return null;
      } });
      assert.equal((await run(twoHops(''))).outcome, 'ok');
      assert.equal((await run(twoHops(POINTER_BYTES))).outcome, 'delivered');

      // (c) the home page changes between two requests: the proof by equality does not hold, which is said in one line; nothing gets milder
      const churn = await run(fakeSite({ homeOf: (p, n) => Buffer.concat([HOME, Buffer.from(`<!-- ${n} -->`)]) }));
      assert.ok(churn.lines.includes('note the site\'s page changes between requests: a success that is the site\'s page cannot be told from a delivery here'), churn.lines.join('\n'));
      assert.equal(churn.outcome, 'delivered', `a case spelling that answers a page that is not byte for byte the one asked first is DELIVERED, as before:\n${churn.lines.join('\n')}`);
      const sameCase = await run(fakeSite({ alter: (p) => (p === '/LIVE/latest.json' ? resp(200, 'text/html; charset=utf-8', HOME) : null) }));
      assert.equal(sameCase.outcome, 'ok', 'with a stable home page, a case spelling that answers the site\'s page is fine');
      assert.deepEqual(sameCase.lines.filter((l) => l.startsWith('note ')), [], 'a stable home page adds no line');
      // state zero: the pointer names nothing; the output is what it was
      const zeroSite = (() => { const s = fakeSite({ alter: (p) => (p === '/live/latest.json' ? resp(200, 'application/json', '{"fita":null}\n') : null) }); return s; })();
      const zeroRun = await run(zeroSite);
      assert.equal(zeroRun.outcome, 'ok', zeroRun.lines.join('\n'));
      assert.deepEqual(zeroRun.lines.filter((l) => l.startsWith('note ')), ['note the pointer names no recording (nothing is published): the spellings of a recording could not be asked']);
      // the whole output of a stable run
      assert.deepEqual(sameCase.lines, [
        'ok   straight spellings: 3 address(es) -> 404, no body',
        'ok   /live/latest.json -> 200 (the pointer is delivered)',
        'ok   disguised spellings of the pointer: 16 address(es) -> 404, no body',
        'ok   case spellings of the pointer: 2 address(es) -> not the file',
        'ok   disguised spellings of an expired recording: 22 address(es) -> 404, no body',
        'ok   case spellings of an expired recording: 2 address(es) -> not the file',
        `ok   /live/${youngRec} -> 200 (the recording the pointer names is delivered; within its time until ${stampOf(NOW0 - 5 * MIN + 90 * DAY_MS)})`,
        'ok   disguised spellings of the recording the pointer names: 16 address(es) -> 404, no body',
        'ok   case spellings of the recording the pointer names: 2 address(es) -> not the file',
        'ok   / -> 200 html (control)',
        'ok   /app/hud?fita=/live/x.ndjson&me=You -> 200 html (control)',
      ]);
      // state zero in full: the output is the one of a run with nothing published (one note, no new line)
      assert.deepEqual(zeroRun.lines, [
        'ok   straight spellings: 3 address(es) -> 404, no body',
        'ok   /live/latest.json -> 200 (the pointer is delivered)',
        'ok   disguised spellings of the pointer: 16 address(es) -> 404, no body',
        'ok   case spellings of the pointer: 2 address(es) -> not the file',
        'ok   disguised spellings of an expired recording: 22 address(es) -> 404, no body',
        'ok   case spellings of an expired recording: 2 address(es) -> not the file',
        'note the pointer names no recording (nothing is published): the spellings of a recording could not be asked',
        'ok   / -> 200 html (control)',
        'ok   /app/hud?fita=/live/x.ndjson&me=You -> 200 html (control)',
      ]);

      // the AGE of the recording the pointer names (the pointer is a static file: after day 90 it can name a recording the gate refuses)
      const spellingsAndCases = (name) => [...C.spellings(name).map((s) => s.path), ...caseSpellingsOf(name)];
      for (const [label, ms] of [['120 days old', 120 * DAY_MS], ['exactly 90 days old', 90 * DAY_MS], ['an epoch in the future', -DAY_MS]]) {
        const oldName = `session-${NOW0 - ms}.ndjson`;
        // A: the straight address delivers it and a spelling redirects there
        const a = await run(fakeSite({ named: oldName, alter: (p) => (spellingsAndCases(oldName).includes(p) ? resp(308, '', '', { location: `/live/${oldName}` }) : null) }));
        assert.equal(a.outcome, 'delivered', `${label}, redirect to a straight address that delivers:\n${a.lines.join('\n')}`);
        assert.ok(!a.lines.some((l) => /not a delivery/.test(l) && l.includes(oldName)), `${label}: a redirect to a refused name is never excused`);
        // B: the straight address delivers it, no redirect
        const b = await run(fakeSite({ named: oldName }));
        assert.equal(b.outcome, 'delivered', `${label}, the straight address delivers:\n${b.lines.join('\n')}`);
        assert.ok(b.lines.some((l) => l.startsWith(`FAIL DELIVERED /live/${oldName} -> 200 with a`)), `${label}: the line names the straight address`);
        // refused everywhere: ok, with the note, and the five spellings listed below (the ones a platform may collapse too) were asked
        const refused = fakeSite({ named: oldName, straightDelivers: false });
        const r = await run(refused);
        assert.equal(r.outcome, 'ok', `${label}, everything refused:\n${r.lines.join('\n')}`);
        assert.ok(r.lines.some((l) => l.startsWith('note the pointer names a recording past its time') && /not a failure/.test(l)), `${label}: the note is there`);
        for (const path of [`/live/${oldName}`, `/x/../live/${oldName}`, `/live/${oldName}?x=1`, `/live\\${oldName}`, `/LIVE/${oldName}`]) assert.ok(refused.calls.includes(path), `${label}: ${path} was asked`);
      }
      // the same name a millisecond short of 90 days, and a day old: the rule of the redirect holds, and so do its mutations
      for (const [label, ms] of [['90 days minus 1 ms', 90 * DAY_MS - 1], ['1 day old', DAY_MS]]) {
        const name = `session-${NOW0 - ms}.ndjson`;
        const sp = [...C.spellings(name).filter((s) => !s.straightWhenNormalized).map((s) => s.path), ...caseSpellingsOf(name)];
        const normFor = (target, extra = {}) => (p) => {
          if (sp.includes(p)) return resp(308, '', '', { location: target('named'), ...extra });
          if ([...pointerSpellings, ...caseSpellingsOf('latest.json')].includes(p)) return resp(308, '', '', { location: target('pointer'), ...extra });
          return null;
        };
        const to = (who) => (who === 'pointer' ? '/live/latest.json' : `/live/${name}`);
        // the site sends a Date that agrees with this machine's clock (with only the machine's clock, a recording a day or less short of
        // its limit is not judged at all: see the tests of the border further down)
        const withDate = (s) => ({ calls: s.calls, get: async (b, p) => ({ ...(await s.get(b, p)), date: new Date(NOW0).toUTCString() }) });
        const ok = await run(withDate(fakeSite({ named: name, alter: normFor(to) })));
        assert.equal(ok.outcome, 'ok', `${label}:\n${ok.lines.join('\n')}`);
        assert.ok(ok.lines.some((l) => l.startsWith('note ') && l.includes(`//live/${name}`)), `${label}: noted`);
        for (const [why, site] of [
          ['query', fakeSite({ named: name, alter: normFor((w) => `${to(w)}?x=1`) })],
          ['intermediate body', fakeSite({ named: name, alter: normFor(to, { body: Buffer.from('x'), type: 'application/octet-stream' }) })],
          ['loop', fakeSite({ named: name, alter: (p) => normFor(() => p)(p) })],
          ['one byte', fakeSite({ named: name, alter: normFor(to), variant: true })],
          ['another name', fakeSite({ named: name, alter: normFor((w) => to(w === 'pointer' ? 'named' : 'pointer')) })],
        ]) assert.equal((await run(withDate(site))).outcome, 'delivered', `${label}, mutation ${why}`);
      }

      // the extension of the rule to the case spellings, isolated: only those redirect (and a mutation of it)
      const onlyCase = (target) => (p) => (['/LIVE/latest.json', '/Live/latest.json'].includes(p) ? resp(308, '', '', { location: target }) : null);
      const caseOk = await run(fakeSite({ alter: onlyCase('/live/latest.json') }));
      assert.equal(caseOk.outcome, 'ok', caseOk.lines.join('\n'));
      assert.ok(caseOk.lines.some((l) => l.startsWith('note /LIVE/latest.json -> 308 /LIVE/latest.json -> 200')), caseOk.lines.join('\n'));
      assert.equal((await run(fakeSite({ alter: onlyCase('/live/latest.json?x=1') }))).outcome, 'delivered', 'case spelling redirected to the pointer with a query');
      assert.equal((await run(fakeSite({ alter: onlyCase('/live/latest.json'), variant: true }))).outcome, 'delivered', 'case spelling whose final answer differs by one byte');

      // a Location that starts with ? or # is not followed (a browser would ask the same path with another query, which is never asked here)
      for (const location of ['?x=1', '#x']) {
        const site = fakeSite({ alter: (p) => (p === disguised ? resp(302, '', '', { location }) : null) });
        const r = await run(site);
        assert.equal(r.outcome, 'delivered', `Location ${location}:\n${r.lines.join('\n')}`);
        assert.ok(!site.calls.some((p) => /^\/%6Cive\/[?#]/.test(p)), `Location ${location}: the folder with that suffix was never asked`);
      }

      // the guard on the straight address: the rule applies only when it is a plain delivery (200, a body, no redirect)
      const toStraight = (p) => (p === `//live/${youngRec}` ? resp(308, '', '', { location: `/live/${youngRec}` }) : null);
      for (const [why, straight] of [
        ['a 200 with no body', () => resp(200, 'application/octet-stream', '')],
        ['a 206 with the same bytes', () => resp(206, 'application/octet-stream', TAPE_BYTES)],
        ['a redirect', () => resp(302, '', '', { location: '/live/other.bin' })],
      ]) {
        const r = await run(fakeSite({ alter: (p) => (p === `/live/${youngRec}` ? straight() : p === '/live/other.bin' ? resp(200, 'application/octet-stream', TAPE_BYTES) : toStraight(p)) }));
        assert.equal(r.outcome, 'delivered', `straight address is ${why}:\n${r.lines.join('\n')}`);
        assert.ok(!r.lines.some((l) => l.startsWith('note ') && l.includes(`//live/${youngRec}`)), `straight address is ${why}: no excuse`);
      }

      // the FAIL line of a followed redirect: the trail, then the last answer
      const fmt = await run(fakeSite({ alter: (p) => (p === disguised ? resp(302, '', '', { location: '/live/latest.json?x=1' }) : null) }));
      assert.ok(fmt.lines.some((l) => /^FAIL DELIVERED \/%6Cive\/latest\.json -> 302 \/%6Cive\/latest\.json -> 200 with a \d+-byte body, expected 404 with NO body \(/.test(l)), fmt.lines.join('\n'));

      // the summary line is true: refused by the gate and normalized by a redirect are counted apart
      const all = (await run(fakeSite({ alter: normalizes(straightOf) }))).lines;
      assert.ok(all.includes(`ok   disguised spellings of the pointer: ${pointerSpellings.length} address(es) redirected to the straight address (see the notes)`), all.join('\n'));
      const some = (await run(fakeSite({ alter: (p) => (p === '//live/latest.json' ? resp(308, '', '', { location: '/live/latest.json' }) : null) }))).lines;
      assert.ok(some.includes(`ok   disguised spellings of the pointer: ${pointerSpellings.length - 1} address(es) -> 404, no body; 1 address(es) redirected to the straight address (see the notes)`), some.join('\n'));

      // the note about a pointer that names a recording past its time tells the truth, with the date the age was judged at
      const iso = `${new Date(NOW0).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
      const old120 = `session-${NOW0 - 120 * DAY_MS}.ndjson`;
      const delivering = await run(fakeSite({ named: old120 }));
      assert.equal(delivering.outcome, 'delivered');
      const noteD = delivering.lines.find((l) => l.startsWith('note the pointer names a recording past its time'));
      assert.ok(noteD && noteD.includes(iso) && !/falls back to the demonstration/.test(noteD) && /DELIVERED/.test(noteD), `a delivering address: the note does not reassure and shows the date:\n${noteD}`);
      const refusing = await run(fakeSite({ named: old120, straightDelivers: false }));
      assert.equal(refusing.outcome, 'ok');
      const noteR = refusing.lines.find((l) => l.startsWith('note the pointer names a recording past its time'));
      assert.ok(noteR && noteR.includes(iso) && /falls back to the demonstration/.test(noteR), `everything refused: the note reassures and shows the date:\n${noteR}`);
      // a spelling (not only the straight address) that delivers is also not reassured
      const spellingDelivers = await run(fakeSite({ named: old120, straightDelivers: false, alter: (p) => (p === `/live//${old120}` ? resp(200, 'application/octet-stream', TAPE_BYTES) : null) }));
      assert.equal(spellingDelivers.outcome, 'delivered');
      assert.ok(!/falls back to the demonstration/.test(spellingDelivers.lines.find((l) => l.startsWith('note the pointer names a recording past its time')) || ''), 'a delivering spelling: no reassurance');

      // a pointer naming a file the build never writes (leading zero, 16 digits) is a FAIL CONTROL; the address stays judged as "must refuse"
      for (const bad of ['session-0123.ndjson', 'session-1234567890123456.ndjson']) {
        const refused = fakeSite({ named: bad, straightDelivers: false });
        const rc = await run(refused);
        assert.equal(rc.outcome, 'control', `${bad}:\n${rc.lines.join('\n')}`);
        assert.ok(rc.lines.some((l) => /^FAIL CONTROL .*format the build never writes/.test(l)), `${bad}: ${rc.lines.join('\n')}`);
        assert.ok(refused.calls.includes(`/live/${bad}`) && refused.calls.includes(`/x/../live/${bad}`), `${bad}: its straight address and spellings were still asked`);
        const rd = await run(fakeSite({ named: bad }));
        assert.equal(rd.outcome, 'delivered', `${bad}, the straight address delivers:\n${rd.lines.join('\n')}`);
      }

      // a Location is asked the way a browser asks it: the fragment is cut; a folder is the folder of the PATH, never of the query
      const leak = fakeSite({ alter: (p) => (p === disguised ? resp(302, '', '', { location: '/leak#f' }) : p === '/leak' ? resp(200, 'application/json', POINTER_BYTES) : null) });
      assert.equal((await run(leak)).outcome, 'delivered', 'the address a browser asks (/leak) delivered the pointer');
      assert.ok(leak.calls.includes('/leak') && !leak.calls.includes('/leak#f'), `asked: ${leak.calls.filter((c) => c.startsWith('/leak'))}`);
      const hud = '/app/hud?fita=/live/x.ndjson&me=You';
      const rel1 = fakeSite({ alter: (p) => (p === hud ? resp(302, '', '', { location: 'hud2' }) : null) });
      assert.equal((await run(rel1)).outcome, 'ok');
      assert.ok(rel1.calls.includes('/app/hud2') && !rel1.calls.includes('/app/hud?fita=/live/hud2'), `asked: ${rel1.calls.filter((c) => c.startsWith('/app/hud'))}`);
      const rel2 = fakeSite({ alter: (p) => (p === disguised ? resp(302, '', '', { location: '/a/b?u=/c/d' }) : p === '/a/b?u=/c/d' ? resp(302, '', '', { location: 'e' }) : null) });
      assert.equal((await run(rel2)).outcome, 'ok');
      assert.ok(rel2.calls.includes('/a/e') && !rel2.calls.includes('/a/b?u=/c/e'), `asked: ${rel2.calls.filter((c) => c.startsWith('/a/'))}`);

      // ---- the clock of the edge, recordings named by the caller, a young recording that must come out, the summary ----
      const EDGE = Math.floor(NOW0 / 1000) * 1000; // a Date header has a resolution of one second
      const httpDate = (ms) => new Date(ms).toUTCString();
      const isoOf = stampOf;
      const SITE_CLOCK = 'the site\'s reported clock (the Date header of its answer; assumed, not proven, to be the clock the gate uses)';
      const BOTH = 'a recording asked for by its real name is judged by both clocks, and is not judged at all when they disagree about it';
      const hudPath = '/app/hud?fita=/live/x.ndjson&me=You';
      // the same site, every answer (or only the ones listed by path) carrying a Date header
      const dated = (site, header) => ({ calls: site.calls, get: async (b, p) => ({ ...(await site.get(b, p)), date: header }) });
      const datedBy = (site, byPath) => ({ calls: site.calls, get: async (b, p) => { const r = await site.get(b, p); return Object.hasOwn(byPath, p) ? { ...r, date: byPath[p] } : r; } });
      const runAt = (site, machine = NOW0, names = []) => C.runCanary('http://fake.test', site.get, machine, { names });
      const failLines = (r) => r.lines.filter((l) => l.startsWith('FAIL '));

      // the Date header is read strictly: one format, a date that exists, a weekday that matches
      assert.equal(C.parseHttpDate('Sun, 06 Nov 1994 08:49:37 GMT'), Date.UTC(1994, 10, 6, 8, 49, 37));
      for (const bad of ['', 'Sunday, 06-Nov-94 08:49:37 GMT', '1994-11-06T08:49:37Z', 'Mon, 06 Nov 1994 08:49:37 GMT', 'Sun, 31 Feb 1994 08:49:37 GMT',
        'Sun, 06 Nov 1994 08:49:60 GMT', 'Sun, 06 Nov 1994 24:00:00 GMT', 'sun, 06 nov 1994 08:49:37 gmt', 'Sun, 06 Nov 1994 08:49:37 GMT ', 'Sun, 6 Nov 1994 08:49:37 GMT',
        'Sun, 06 Nov 1994 08:49:37 +0000', 'Sun, 06 Nov 94 08:49:37 GMT', 'not a date']) assert.equal(C.parseHttpDate(bad), null, `"${bad}" is not a Date header`);
      assert.equal(C.parseHttpDate(undefined), null);

      // the first line states the instant and whose clock it is, and the difference between the two clocks when both exist
      const onTime = await runAt(dated(fakeSite(), httpDate(EDGE)), EDGE);
      assert.equal(onTime.outcome, 'ok', onTime.lines.join('\n'));
      assert.equal(onTime.clockLine, `clock: ages are judged at ${isoOf(EDGE)} by ${SITE_CLOCK}; this machine's clock reads ${isoOf(EDGE)}; the two clocks agree to the second; ${BOTH}`);
      assert.equal(onTime.warning, null);
      assert.deepEqual(onTime.closing, [`clock: this run judged ages at ${isoOf(EDGE)} by the site's reported clock; this machine's clock read ${isoOf(EDGE)}`]);
      const noDateRun = await runAt(fakeSite());
      assert.equal(noDateRun.outcome, 'ok', noDateRun.lines.join('\n'));
      assert.equal(noDateRun.clockLine, `clock: ages are judged at ${isoOf(NOW0)} by THIS MACHINE's clock: no answer of the site carried a Date header, so the two clocks cannot be compared and a wrong clock on this machine would go unnoticed`);
      assert.deepEqual(noDateRun.closing, [`clock: this run judged ages at ${isoOf(NOW0)} by the clock of this machine`]);
      const garbled = await runAt(dated(fakeSite(), 'yesterday, about noon'));
      assert.equal(garbled.clock.source, 'machine');
      assert.match(garbled.clockLine, new RegExp(`^clock: ages are judged at ${isoOf(NOW0)} by THIS MACHINE's clock: the Date header of the site could not be read \\(21 characters\\)`));
      const tooEarly = await runAt(dated(fakeSite(), httpDate(0)));
      assert.equal(tooEarly.clock.source, 'machine');
      assert.match(tooEarly.clockLine, /the Date header of the site is a date that cannot be right \(1970-01-01 00:00:00 UTC\)/);
      // one clock for the whole run: the FIRST answer that carries a Date decides, a garbled one included
      const onlyHud = await runAt(datedBy(fakeSite(), { [hudPath]: httpDate(EDGE) }), EDGE);
      assert.equal(onlyHud.clock.source, 'site', 'a Date on the second control answer is read');
      const garbledFirst = await runAt(datedBy(fakeSite(), { '/': 'garbage', [hudPath]: httpDate(EDGE) }), EDGE);
      assert.equal(garbledFirst.clock.source, 'machine', 'the first Date decides: when it is garbled the machine clock judges, and the line says so');
      assert.match(garbledFirst.clockLine, /could not be read \(7 characters\)/);
      // two answers with different dates: the first one is the one used, whatever the later ones say
      let homeCalls = 0;
      const drifting = fakeSite();
      const twoDates = await runAt({ calls: drifting.calls, get: async (b, p) => { const r = await drifting.get(b, p); if (p !== '/') return r; homeCalls += 1; return { ...r, date: httpDate(EDGE + (homeCalls - 1) * 3600_000) }; } }, EDGE);
      assert.equal(twoDates.clock.ms, EDGE, 'the first Date decides');

      // with a readable Date the age is judged by it. The same site, the Date of the edge fixed, the clock of this machine moved
      // three days back and three days forward: the same addresses asked, the same lines, the same verdict; only the first line (and the warning) differ
      // (the recording the pointer names is 20 days old: within its time by every clock used here. A recording 5 minutes old would be "not
      // yet recorded" for a machine 3 days behind, the two clocks would disagree, and it would not be judged: see the tests below)
      const mid = `session-${EDGE - 20 * DAY_MS}.ndjson`;
      const runs = [];
      for (const [label, machine] of [['3 days behind', EDGE - 3 * DAY_MS], ['on time', EDGE], ['3 days ahead', EDGE + 3 * DAY_MS]]) {
        const site = fakeSite({ named: mid });
        runs.push({ label, machine, r: await runAt(dated(site, httpDate(EDGE)), machine), calls: site.calls });
      }
      for (const { label, r, calls } of runs) {
        assert.equal(r.outcome, 'ok', `${label}: ${r.lines.join('\n')}`);
        assert.deepEqual(r.lines, runs[1].r.lines, `${label}: the same lines`);
        // the same addresses in the same order, except for the names made up for the run, which come from the EARLIER of the two clocks
        const shape = (cs) => cs.map((p) => p.replace(/session-\d+/g, (m) => (m === mid.replace('.ndjson', '') ? m : 'session-<made up>')));
        assert.deepEqual(shape(calls), shape(runs[1].calls), `${label}: the same addresses, in the same order`);
        const earlier = Math.min(EDGE, runs.find((x) => x.label === label).machine);
        assert.ok(calls.includes(`/live/session-${earlier - 91 * DAY_MS}.ndjson`), `${label}: the made-up names are past their time by both clocks`);
        assert.equal(r.clock.ms, EDGE, `${label}: the age is judged at the instant of the edge`);
        assert.ok(r.clockLine.includes(`reads ${isoOf(r.clock.machineMs)}`), `${label}: the first line shows the clock of this machine`);
      }
      assert.ok(runs[0].r.clockLine.endsWith(`the site is 3 d ahead of this machine; ${BOTH}`));
      assert.ok(runs[2].r.clockLine.endsWith(`the site is 3 d behind this machine; ${BOTH}`));
      // a green run in which the clocks differ by three days but agree about everything that was asked for by name: the warning is there
      assert.ok(runs[0].r.warning && runs[2].r.warning, 'green with a warning');
      assert.equal(runs[1].r.warning, null);

      // the limit of divergence is 5 minutes; beyond it a line of its own is printed up front and again before the verdict
      assert.equal(C.CLOCK_LIMIT_MS, 5 * MIN);
      assert.equal((await runAt(dated(fakeSite(), httpDate(EDGE)), EDGE - 5 * MIN)).warning, null, 'exactly at the limit: no warning');
      assert.equal((await runAt(dated(fakeSite(), httpDate(EDGE)), EDGE + 5 * MIN)).warning, null, 'exactly at the limit (the other side): no warning');
      for (const [label, machine, side] of [['a second beyond, behind', EDGE - 5 * MIN - 1000, 'ahead of'], ['3 days ahead', EDGE + 3 * DAY_MS, 'behind']]) {
        const r = await runAt(dated(fakeSite({ named: mid }), httpDate(EDGE)), machine);
        assert.ok(r.warning && r.warning.startsWith('WARNING clocks differ by ') && r.warning.includes(`the site is ${side} this machine`), `${label}: ${r.warning}`);
        assert.deepEqual(r.closing, [r.warning, `clock: this run judged ages at ${isoOf(EDGE)} by the site's reported clock; this machine's clock read ${isoOf(machine)}`], `${label}: repeated right before the verdict`);
        assert.equal(r.outcome, 'ok', `${label}: the clocks differ but agree about everything asked for by name`);
      }
      // a Date that is wrong never turns a site that is open into CANARY OK. Nothing refuses anything here (every name is delivered).
      const openSite = () => {
        const calls = [];
        return { calls, get: async (b, path) => {
          calls.push(path);
          if (path === '/' || path.startsWith('/app/hud')) return resp(200, 'text/html; charset=utf-8', HOME);
          if (path === '/live/latest.json') return resp(200, 'application/json', `${JSON.stringify({ fita: `/live/${youngRec}`, gravadaEm: 'x' })}\n`);
          return resp(200, 'application/octet-stream', TAPE_BYTES);
        } };
      };
      // the last column is the exact number of addresses the run asks in that row (measured, not a floor): 68 when the recording the
      // pointer names is judged and its spellings are asked; 50 when the two clocks disagree about it and it is asked only once.
      // The sum: 3 controls (`/`, the player page, `/` again) + 3 straight spellings + 1 pointer = 7; the pointer's spellings 16 + 2 case = 18;
      // an expired made-up name 16 + 5 + 1 query + 2 case = 24; the recording the pointer names, judged: its straight address 1 + 16 + 2 = 19.
      // 7 + 18 + 24 + 19 = 68. Not judged: it is asked once (1 instead of 19), 7 + 18 + 24 + 1 = 50 (the same as 68 without its 18 spellings).
      const wrongDates = [
        ['no Date at all', undefined, 'machine', 68], ['a garbled Date', 'soon', 'machine', 68], ['an ISO spelling', '2030-01-02T03:04:05Z', 'machine', 68],
        ['a day that does not exist', 'Sat, 31 Feb 2026 10:00:00 GMT', 'machine', 68], ['the epoch itself', httpDate(0), 'machine', 68],
        ['a Date in 1971 (a name 400 days back would not be a name)', httpDate(Date.UTC(1971, 0, 1)), 'machine', 68],
        ['a Date in the far past', httpDate(Date.UTC(2000, 0, 1)), 'site', 50], ['a Date in the far future', httpDate(Date.UTC(9999, 11, 31, 23, 59, 59)), 'site', 50],
        ['a Date 3 days ahead', httpDate(EDGE + 3 * DAY_MS), 'site', 68], ['a Date 3 days behind', httpDate(EDGE - 3 * DAY_MS), 'site', 50],
      ];
      for (const [label, header, source, asked] of wrongDates) {
        const site = openSite();
        const r = await runAt(header === undefined ? site : dated(site, header), EDGE);
        assert.equal(r.clock.source, source, label);
        assert.notEqual(r.outcome, 'ok', `${label}: an open site must never be CANARY OK`);
        assert.equal(r.outcome, 'delivered', `${label}: ${r.lines.join('\n')}`);
        assert.equal(site.calls.length, asked, `${label}: the run asked exactly the addresses of its table row (${site.calls.length} addresses, ${asked} expected)`);
        if (source === 'site' && Math.abs(r.clock.diffMs) > C.CLOCK_LIMIT_MS) assert.ok(r.warning, `${label}: the divergence is said`);
        if (source === 'machine' && header !== undefined) assert.ok(/THIS MACHINE/.test(r.clockLine) && /Date header of the site/.test(r.clockLine), `${label}: the first line says why the Date was not used`);
      }
      // and on a site whose gate works, a Date far from the truth puts the two clocks on different sides of the limit of the recording the
      // pointer names: it is NOT judged (no green, no DELIVERED, no order to take anything off), with both instants written
      for (const [label, header] of [['far past', httpDate(Date.UTC(2000, 0, 1))], ['far future', httpDate(Date.UTC(9999, 11, 31, 23, 59, 59))], ['30 days old (as a cache would send)', httpDate(EDGE - 30 * DAY_MS)]]) {
        const r = await runAt(dated(fakeSite(), header), EDGE);
        assert.equal(r.outcome, 'control', `${label}: the recording the pointer names cannot be judged:\n${r.lines.join('\n')}`);
        assert.ok(!r.lines.some((l) => l.startsWith('FAIL DELIVERED')), `${label}: nothing is accused`);
        assert.ok(r.lines.some((l) => l.startsWith(`FAIL CONTROL /live/${youngRec} -> 200 with a `) && l.includes('cannot be judged') && l.includes(`this machine's clock (${isoOf(EDGE)})`)), `${label}:\n${r.lines.join('\n')}`);
        assert.ok(r.warning && r.closing.includes(r.warning), `${label}: the divergence is said up front and again before the verdict`);
      }
      // a Date that cannot be read is not used: the machine clock judges and the run is green on a site that works
      assert.equal((await runAt(dated(fakeSite(), httpDate(0)), EDGE)).outcome, 'ok');

      // nothing that orders a recording off the site comes without the date right before it (the CLI tests above check the printed framing)
      assert.match(C.VERDICTS.delivered, /What to do: first read the clock lines/);
      for (const r of [onTime, noDateRun, await runAt(openSite()), await runAt(dated(openSite(), httpDate(EDGE)), EDGE)]) {
        assert.match(r.closing[r.closing.length - 1], /^clock: this run judged ages at \d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC by (the site's reported clock; this machine's clock read \d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC|the clock of this machine)$/);
      }

      // names given by the caller are asked by their real names. First, the format: nothing else is accepted, and nothing is asked
      assert.deepEqual(C.parseTapeNames(['session-1791104666040.ndjson', 'session-5.ndjson', 'session-1791104666040.ndjson']), { names: ['session-1791104666040.ndjson', 'session-5.ndjson'], bad: [] });
      assert.deepEqual(C.parseTapeNames(['session-0123.ndjson', 'a/session-5.ndjson', 'session-5.ndjson', 'session-5.ndjson.bak', 'session-1234567890123456.ndjson', 'SESSION-5.ndjson', '', 7]).bad, [1, 2, 4, 5, 6, 7, 8]);
      const refusedSite = fakeSite();
      await assert.rejects(() => runAt(refusedSite, NOW0, ['session-5.ndjson', 'session-0123.ndjson']), /argument 2: not a recording name/);
      assert.equal(refusedSite.calls.length, 0, 'nothing is asked for a run that was wrongly used');
      // a recording past its time is refused in the straight spelling and in every disguised one and every case; the file layer has ONLY
      // that file and serves it to every disguised spelling, so the names the canary makes up cannot show the hole
      const oldArgName = `session-${NOW0 - 120 * DAY_MS}.ndjson`;
      const canon = (p) => normalize(p);
      const leaksFor = (name) => ({ alter: (p) => (canon(p) === `/live/${name}` && p !== `/live/${name}` ? resp(200, 'application/octet-stream', TAPE_BYTES) : null) });
      const blindSpot = await runAt(fakeSite(leaksFor(oldArgName)));
      assert.equal(blindSpot.outcome, 'ok', 'without the name nothing asks for the file that leaks');
      const holeSite = fakeSite(leaksFor(oldArgName));
      const found = await runAt(holeSite, NOW0, [oldArgName]);
      assert.equal(found.outcome, 'delivered', found.lines.join('\n'));
      for (const wanted of [`/%6Cive/${oldArgName}`, `/x/../live/${oldArgName}`, `/live//${oldArgName}`, `/live/${oldArgName}?x=1`]) {
        assert.ok(found.lines.some((l) => l.startsWith(`FAIL DELIVERED ${wanted} -> 200 with a `)), `${wanted} delivered the file:\n${failLines(found).join('\n')}`);
      }
      for (const p of [`/live/${oldArgName}`, ...C.spellings(oldArgName).map((s) => s.path), `/LIVE/${oldArgName}`, `/Live/${oldArgName}`]) assert.ok(holeSite.calls.includes(p), `${p} was asked`);
      assert.ok(found.lines.some((l) => l.startsWith(`note the recording ${oldArgName}, given as an argument, is past its time (it is 90 days old or older; judged at ${isoOf(NOW0)} by the clock of this machine) and an address of it DELIVERED the file`)), found.lines.join('\n'));
      // refused everywhere: green, with the title that says it was asked
      const refusedArg = await runAt(fakeSite(), NOW0, [oldArgName]);
      assert.equal(refusedArg.outcome, 'ok', refusedArg.lines.join('\n'));
      assert.ok(refusedArg.lines.includes(`ok   the straight address of the recording ${oldArgName} (given as an argument): 1 address(es) -> 404, no body`), refusedArg.lines.join('\n'));
      assert.ok(refusedArg.lines.includes(`ok   disguised spellings of the recording ${oldArgName} (given as an argument, past its time): 22 address(es) -> 404, no body`), refusedArg.lines.join('\n'));
      assert.ok(refusedArg.lines.includes(`ok   case spellings of the recording ${oldArgName} (given as an argument, past its time): 2 address(es) -> not the file`), refusedArg.lines.join('\n'));
      assert.ok(refusedArg.lines.some((l) => l.startsWith(`note the recording ${oldArgName}, given as an argument, is past its time (it is 90 days old or older; judged at ${isoOf(NOW0)} by the clock of this machine): it was judged like any expired recording, with no redirect exception; this alone is not a failure`)));
      // no redirect exception for a name past its time: the straight address delivers and a spelling redirects to it; the case spelling delivers
      const redirOld = await runAt(fakeSite({ alter: (p) => (p === `/live/${oldArgName}` ? resp(200, 'application/octet-stream', TAPE_BYTES) : p === `//live/${oldArgName}` ? resp(308, '', '', { location: `/live/${oldArgName}` }) : null) }), NOW0, [oldArgName]);
      assert.equal(redirOld.outcome, 'delivered');
      assert.ok(redirOld.lines.some((l) => l.startsWith(`FAIL DELIVERED //live/${oldArgName} -> 308 //live/${oldArgName} -> 200`)) && !redirOld.lines.some((l) => /not a delivery/.test(l) && l.includes(oldArgName)), redirOld.lines.join('\n'));
      const caseOld = await runAt(fakeSite({ alter: (p) => (p === `/LIVE/${oldArgName}` ? resp(200, 'application/octet-stream', TAPE_BYTES) : null) }), NOW0, [oldArgName]);
      assert.equal(caseOld.outcome, 'delivered', 'a case spelling that hands out the file');
      assert.ok(caseOld.lines.some((l) => l.startsWith(`FAIL DELIVERED /LIVE/${oldArgName} -> 200`)));
      // an epoch in the future is not a recording within its time either
      const futureName = `session-${NOW0 + 2 * DAY_MS}.ndjson`;
      const futureRun = await runAt(fakeSite({ alter: (p) => (p === `/live/${futureName}` ? resp(200, 'application/octet-stream', TAPE_BYTES) : null) }), NOW0, [futureName]);
      assert.equal(futureRun.outcome, 'delivered');
      assert.ok(futureRun.lines.some((l) => l.includes('its name carries an epoch in the future')));
      // within its time: it has to come out at its straight address, and its spellings are judged like the pointer's (a redirect to the straight address is fine)
      const youngArg = `session-${NOW0 - 10 * DAY_MS}.ndjson`;
      const comes = (extra = () => null) => ({ alter: (p) => (p.split('?')[0] === `/live/${youngArg}` ? resp(200, 'application/octet-stream', TAPE_BYTES) : extra(p)) });
      const youngOk = await runAt(fakeSite(comes()), NOW0, [youngArg]);
      assert.equal(youngOk.outcome, 'ok', youngOk.lines.join('\n'));
      assert.ok(youngOk.lines.includes(`ok   /live/${youngArg} -> 200 (the recording ${youngArg} (given as an argument) is delivered; within its time until ${isoOf(NOW0 - 10 * DAY_MS + 90 * DAY_MS)})`), youngOk.lines.join('\n'));
      assert.ok(youngOk.lines.includes(`ok   disguised spellings of the recording ${youngArg} (given as an argument): 16 address(es) -> 404, no body`), youngOk.lines.join('\n'));
      const youngSp = C.spellings(youngArg).filter((s) => !s.straightWhenNormalized).map((s) => s.path);
      const youngNorm = await runAt(fakeSite(comes((p) => (youngSp.includes(p) ? resp(308, '', '', { location: `/live/${youngArg}` }) : null))), NOW0, [youngArg]);
      assert.equal(youngNorm.outcome, 'ok', youngNorm.lines.join('\n'));
      assert.ok(youngNorm.lines.some((l) => l.startsWith(`note //live/${youngArg} -> 308`)), 'noted, like the recording the pointer names');
      assert.equal((await runAt(fakeSite(comes((p) => (youngSp.includes(p) ? resp(308, '', '', { location: `/live/${youngArg}?x=1` }) : null))), NOW0, [youngArg])).outcome, 'delivered');
      // two names, and a name that is the one the pointer names is asked once
      const twoSite = fakeSite(comes());
      const two = await runAt(twoSite, NOW0, [oldArgName, youngArg, youngRec, oldArgName]);
      assert.equal(two.outcome, 'ok', two.lines.join('\n'));
      for (const name of [oldArgName, youngArg]) assert.ok(twoSite.calls.includes(`/live/${name}`), `${name} was asked`);
      assert.equal(twoSite.calls.filter((p) => p === `/live/${youngRec}`).length, 1, 'a name the pointer already names is asked once');
      assert.equal(twoSite.calls.filter((p) => p === `/live/${oldArgName}`).length, 1, 'a name given twice is asked once');

      // the recording the pointer names, within its time, has to come out at its straight address
      const youngGone = (status, body = '', extra = {}) => fakeSite({ alter: (p) => (p === `/live/${youngRec}` ? resp(status, status === 200 ? 'application/octet-stream' : '', body, extra) : null) });
      for (const [why, site] of [
        ['the gate refuses it (404, no body)', youngGone(404)], ['an error with a page', youngGone(404, '<h1>nope</h1>')], ['a server error', youngGone(500, 'x')],
        ['200 with no body', youngGone(200)], ['200 with the site\'s own page', youngGone(200, HOME.toString())], ['a redirect', youngGone(302, '', { location: '/live/elsewhere' })],
      ]) {
        for (const [clockLabel, wrap, machine] of [['the clock of the edge', (s) => dated(s, httpDate(EDGE)), EDGE], ['the clock of this machine', (s) => s, NOW0]]) {
          const r = await runAt(wrap(site), machine);
          assert.equal(r.outcome, 'control', `${why} (${clockLabel}) must not be green:\n${r.lines.join('\n')}`);
          assert.ok(r.lines.some((l) => l.startsWith(`FAIL CONTROL /live/${youngRec} -> `) && /expected 200 with the recording: the recording the pointer names is within its time at \d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC by (the site's reported clock|the clock of this machine), and it did not come out at its straight address; either the gate refuses what it should deliver, or the date used here is wrong, or the file is not in the published folder \(a mistyped name, a copy already taken off\)$/.test(l)), `${why}: the line says what and why, with the three causes:\n${r.lines.join('\n')}`);
        }
      }
      // the border (no clock from the site, only this machine's): a bodiless 404 on a recording a day or less short of the limit (exactly 89 days old is the youngest one) cannot
      // be judged (the gate right and the machine behind, or the gate wrong). It is NOT green, nothing is accused, and its spellings are not
      // asked. Anything further from the limit is a plain failure of a recording that had to come out.
      for (const [label, age, unjudged] of [['exactly 89 days', 89 * DAY_MS, true], ['89 days and a minute', 89 * DAY_MS + MIN, true], ['89 days minus a millisecond', 89 * DAY_MS - 1, false], ['5 minutes', 5 * MIN, false], ['a day', DAY_MS, false]]) {
        const edgeAge = Math.floor((NOW0 - age) / 1000) * 1000;
        const refused = (named) => fakeSite({ named, alter: (p) => (p === `/live/${named}` ? resp(404, '', '') : null) });
        const nm = `session-${NOW0 - age}.ndjson`;
        const border = refused(nm);
        const viaMachine = await runAt(border);
        assert.equal(viaMachine.outcome, 'control', `${label} by the clock of this machine is never green:\n${viaMachine.lines.join('\n')}`);
        const line = viaMachine.lines.find((l) => l.startsWith(`FAIL CONTROL /live/${nm} -> `));
        assert.ok(line, viaMachine.lines.join('\n'));
        if (unjudged) {
          const limit = NOW0 - age + 90 * DAY_MS;
          assert.ok(line.startsWith(`FAIL CONTROL /live/${nm} -> 404 with no body (what its straight address answered; no conclusion is drawn from it): cannot be judged: by this machine's clock (${isoOf(NOW0)}) the recording the pointer names is within its time until ${isoOf(limit)}, less than a day from then`), `${label}: ${line}`);
          assert.ok(line.includes(`Run again after ${isoOf(limit)}, `) && line.includes('neither cleared nor accused'), `${label}: ${line}`);
          assert.ok(!border.calls.includes(`/%6Cive/${nm}`), `${label}: the spellings of a recording that cannot be judged are not asked`);
        } else {
          assert.ok(/expected 200 with the recording/.test(line) && !/cannot be judged/.test(line), `${label}: a plain failure: ${line}`);
        }
        const nmEdge = `session-${edgeAge}.ndjson`;
        const viaEdge = await runAt(dated(refused(nmEdge), httpDate(EDGE)), EDGE);
        assert.equal(viaEdge.outcome, 'control', `${label} with the clock of the edge is a failure:\n${viaEdge.lines.join('\n')}`);
        assert.ok(viaEdge.lines.some((l) => /expected 200 with the recording/.test(l)) && !viaEdge.lines.some((l) => /cannot be judged/.test(l)), `${label}: both clocks agree, so it is a plain failure`);
      }
      // only a bodiless 404 is "cannot be judged": an error at the same age is a plain failure
      const nm89 = `session-${NOW0 - 89 * DAY_MS - MIN}.ndjson`;
      const err89 = await runAt(fakeSite({ named: nm89, alter: (p) => (p === `/live/${nm89}` ? resp(500, 'text/plain', 'x') : null) }));
      assert.equal(err89.outcome, 'control');
      assert.ok(err89.lines.some((l) => /^FAIL CONTROL \/live\/\S+ -> 500 with a 1-byte body \(what its straight address answered; no conclusion is drawn from it\): cannot be judged/.test(l)), 'with only this machine\'s clock, near the limit, whatever the address answers: not judged');
      // an unreadable Date does not count as a site clock: the border applies, and it is not green
      const garbledBorder = `session-${NOW0 - 89 * DAY_MS - MIN}.ndjson`;
      const gb = await runAt(dated(fakeSite({ named: garbledBorder, alter: (p) => (p === `/live/${garbledBorder}` ? resp(404, '', '') : null) }), 'soon'));
      assert.equal(gb.outcome, 'control');
      assert.ok(gb.lines.some((l) => /cannot be judged: by this machine's clock/.test(l)));
      // a DELIVERED recording near the limit with only this machine's clock is not judged either (the same doubt as a refused one): not green
      const nearOk = `session-${NOW0 - 89 * DAY_MS - MIN}.ndjson`;
      const nearMachine = await runAt(fakeSite({ named: nearOk, alter: (p) => (p === `/live/${nearOk}` ? resp(200, 'application/octet-stream', TAPE_BYTES) : null) }));
      assert.equal(nearMachine.outcome, 'control', nearMachine.lines.join('\n'));
      assert.ok(nearMachine.lines.some((l) => /^FAIL CONTROL \/live\/\S+ -> 200 with a \d+-byte body \(what its straight address answered; no conclusion is drawn from it\): cannot be judged: by this machine's clock/.test(l) && l.includes('First check this machine\'s date')), nearMachine.lines.join('\n'));
      assert.ok(!nearMachine.lines.some((l) => l.startsWith('ok   /live/session-')),'no line says it was delivered');
      // with a site clock that agrees, the same recording is judged, delivered, and the line says until when
      const nearSite = await runAt(dated(fakeSite({ named: nearOk, alter: (p) => (p === `/live/${nearOk}` ? resp(200, 'application/octet-stream', TAPE_BYTES) : null) }), httpDate(EDGE)), EDGE);
      assert.equal(nearSite.outcome, 'ok', nearSite.lines.join('\n'));
      // the line with "until when" for a single clock, far from the limit (the test of the line itself, not only of the outcome)
      const farMachine = `session-${NOW0 - 20 * DAY_MS}.ndjson`;
      const farRun = await runAt(fakeSite({ named: farMachine }));
      assert.equal(farRun.outcome, 'ok', farRun.lines.join('\n'));
      assert.ok(farRun.lines.includes(`ok   /live/${farMachine} -> 200 (the recording the pointer names is delivered; within its time until ${isoOf(NOW0 - 20 * DAY_MS + 90 * DAY_MS)})`), farRun.lines.join('\n'));
      // the same for a recording given as an argument
      const argRefused = await runAt(dated(fakeSite({ alter: (p) => (p === `/live/${youngArg}` ? resp(404, '', '') : null) }), httpDate(EDGE)), EDGE, [youngArg]);
      assert.equal(argRefused.outcome, 'control');
      assert.ok(argRefused.lines.some((l) => l.startsWith(`FAIL CONTROL /live/${youngArg} -> 404 with no body, expected 200 with the recording: the recording ${youngArg} (given as an argument)`)), argRefused.lines.join('\n'));

      // the texts of the verdicts stand on their own: what was proven, what was not, what to do; nothing internal
      for (const [k, text] of Object.entries(C.VERDICTS)) {
        assert.ok(!/publishing procedure|procedure|ticket|step \d|Owner|Direction/i.test(text), `${k}: nothing internal`);
      }
      assert.match(C.VERDICTS.ok, /Proven here/); assert.match(C.VERDICTS.ok, /Not proven/);
      assert.match(C.VERDICTS.delivered, /Proven:/); assert.match(C.VERDICTS.delivered, /Not proven:/); assert.match(C.VERDICTS.delivered, /What to do:/);
      assert.match(C.VERDICTS.delivered, /take the recordings off \(only the copies in the published folder, never the originals\), publish again without them and run this check again/);
      assert.match(C.VERDICTS.other, /NOT proven/); assert.match(C.VERDICTS.other, /Report this output/);
      assert.match(C.VERDICTS.control, /proves nothing about the tape gate/); assert.match(C.VERDICTS.control, /What to do: read the clock lines/);
      assert.match(C.VERDICTS.control, /Check the address and the publication/); assert.match(C.VERDICTS.control, /an address that could not be asked/);
      assert.match(C.VERDICTS.control, /the cause may be the gate refusing it/); assert.ok(!/the cause is /.test(C.VERDICTS.control), 'the list of causes is not closed');
      assert.match(C.VERDICTS.control, /check this machine's date first and correct it if it is wrong; run again after the time the line gives only if both clocks are right as they are; and if the line says this address handed out a file that THIS MACHINE's clock calls past its time, and this machine's date and time are right, that recording may be coming out past its time: tell whoever maintains the site on the same day/);
      assert.match(C.VERDICTS.control, /does not ask for that warning as long as this machine's date and time are right: check them first\)/);
      assert.ok(!/does not say that/.test(C.VERDICTS.control), 'the exemption always carries its condition');
      // `other` does not point at a verdict this run does not print; `delivered` proves only the FAIL DELIVERED lines
      assert.ok(!/CONTROLS verdict/.test(C.VERDICTS.other) && /follow what that line says \(about the clocks and about telling whoever maintains the site\)/.test(C.VERDICTS.other));
      assert.match(C.VERDICTS.delivered, /\(each line shows what the address answered\)/);
      assert.ok(!/each line says whether/.test(C.VERDICTS.delivered));
      assert.match(C.VERDICTS.delivered, /Proven: the addresses on the FAIL DELIVERED lines above/);
      assert.match(C.VERDICTS.delivered, /The FAIL REFUSED-BY-OTHER and FAIL CONTROL lines, if there are any, are not part of what is proven here/);
      assert.ok(!/Proven: the addresses on the FAIL lines/.test(C.VERDICTS.delivered));
      assert.match(C.VERDICTS.control, /a recording within its time that did not come out/);
      assert.match(C.VERDICTS.control, /a mistyped name, a copy already taken off/);
      assert.ok(!/ \.|undefined|null/.test(Object.values(C.VERDICTS).join(' ')));
      // the green says nothing false: it does not claim that every spelling of an expired name came back 404, nor that each recording asked
      // by name came out (the case spellings are only required not to hand out the file), and what it does not prove is listed
      assert.ok(!/every spelling asked of an expired name came back 404 with no body/.test(C.VERDICTS.ok));
      assert.ok(!/each recording asked by name that is within its time came out/.test(C.VERDICTS.ok));
      assert.match(C.VERDICTS.ok, /The spellings in another letter case were only required not to hand out the file, for every name/);
      for (const unproven of ['the bytes are gone', 'they stay stored in the publication', 'copies kept elsewhere in the platform', 'the addresses of other publications and previews',
        'a name made up for this run has no file behind it and gets the same bodiless 404 as any name that does not exist', 'that the site\'s clock is what the gate uses']) {
        assert.ok(C.VERDICTS.ok.includes(unproven), `the green lists what it does not prove: ${unproven}`);
      }
      // the delivered text has a way out for each clock, and says that publishing again does not close the matter
      assert.match(C.VERDICTS.delivered, /If that clock is this machine's, correct it and run again/);
      assert.match(C.VERDICTS.delivered, /If it is the site's own \(there is nothing to correct here\), do not take anything off because of this run alone/);
      assert.match(C.VERDICTS.delivered, /the earlier publication may stay reachable at its own address and may still hand the recording out until whoever maintains the site deletes it/);
      assert.match(C.VERDICTS.delivered, /or the FAIL DELIVERED lines do not depend on them \(names made up for this run, or a disguised spelling of the pointer or of a recording within its time\)/);
      assert.ok(!/take nothing off\./.test(C.VERDICTS.delivered), 'no unconditional "take nothing off"');
      assert.match(C.VERDICTS.other, /A recording that cannot be judged is neither cleared nor accused \(its straight address may have handed it out: its line says what it answered, and no conclusion is drawn\), and a recording this run did not ask for by name was not judged/);
      assert.ok(!/Nothing was handed out/.test(C.VERDICTS.other), 'the red `other` no longer claims that nothing was handed out');
      // the ok text does not read as if both kinds of recording always exist
      assert.match(C.VERDICTS.ok, /any one within its time was delivered at its straight address/); assert.match(C.VERDICTS.ok, /if there are any/);
      assert.match(C.VERDICTS.ok, /a name whose epoch is in the future counts as past its time/);
      assert.match(C.VERDICTS.ok, /as the final answer \(a spelling that redirects and ends in a bodiless 404 counts\)/);
      assert.ok(!/this alone is no reason to take anything off/.test(C.VERDICTS.other));
      assert.ok(!/found no sign of a delivery/.test(C.VERDICTS.control), 'no reassurance without proof');
      assert.match(C.VERDICTS.control, /Among the addresses this run knew should refuse, none handed out the file/);
      assert.match(C.VERDICTS.broke, /nothing can be concluded/);
      assert.ok(C.VERDICTS.broke.startsWith('CANARY FAILED (DID NOT FINISH)') && !/no sign of a delivery/.test(C.VERDICTS.broke));

      // the realistic open site: only the real file of the recording comes out (the made-up names get the bodiless 404 any name without a
      // file gets). The recording is past its time by the clock of this machine and NOT by the Date of the site (three days behind), or
      // the other way round: the two clocks disagree about it, so it is not judged: red, with no green and no DELIVERED, and no order to take it off
      const realisticOpen = (recName, { pointerNames = true } = {}) => {
        const calls = [];
        return { calls, get: async (b, path) => {
          calls.push(path);
          if (path === '/' || path.startsWith('/app/hud')) return resp(200, 'text/html; charset=utf-8', HOME);
          if (path === '/live/latest.json') return resp(200, 'application/json', `${JSON.stringify(pointerNames ? { fita: `/live/${recName}`, gravadaEm: 'x' } : { fita: null })}\n`);
          if (normalize(path) === `/live/${recName}`) return resp(200, 'application/octet-stream', TAPE_BYTES);
          if (/^\/(LIVE|Live)\//.test(path)) return resp(200, 'text/html; charset=utf-8', HOME);
          return resp(404, '', '');
        } };
      };
      const out91 = `session-${EDGE - 91 * DAY_MS}.ndjson`;
      const out89 = `session-${EDGE - 89 * DAY_MS}.ndjson`;
      for (const [label, recName, header, machine, expect] of [
        ['91 days old, the site 3 days behind', out91, httpDate(EDGE - 3 * DAY_MS), EDGE, 'unjudged'],
        ['89 days old, the site 3 days ahead', out89, httpDate(EDGE + 3 * DAY_MS), EDGE, 'unjudged'],
        ['91 days old, the site 3 days ahead (both clocks say past its time)', out91, httpDate(EDGE + 3 * DAY_MS), EDGE, 'delivered'],
        ['91 days old, the right Date', out91, httpDate(EDGE), EDGE, 'delivered'],
      ]) {
        for (const via of ['the pointer', 'an argument']) {
          const site = via === 'the pointer' ? realisticOpen(recName) : realisticOpen(recName, { pointerNames: false });
          const r = await runAt(dated(site, header), machine, via === 'the pointer' ? [] : [recName]);
          assert.notEqual(r.outcome, 'ok', `${label} (${via}) must never be green:\n${r.lines.join('\n')}`);
          assert.ok(!r.lines.some((l) => l.startsWith('ok   ') && l.includes(`/live/${recName}`)), `${label} (${via}): no line says the recording was delivered`);
          if (expect === 'unjudged') {
            assert.equal(r.outcome, 'control', `${label} (${via}):\n${r.lines.join('\n')}`);
            assert.ok(!r.lines.some((l) => l.startsWith('FAIL DELIVERED')), `${label} (${via}): nothing is accused and nothing is ordered off`);
            const line = r.lines.find((l) => l.startsWith(`FAIL CONTROL /live/${recName} -> 200 with a `));
            assert.ok(line && line.includes('cannot be judged') && line.includes('(what its straight address answered; no conclusion is drawn from it)'), `${label} (${via}):\n${r.lines.join('\n')}`);
            assert.ok(line.includes(`the site's reported clock (${isoOf(r.clock.ms)})`) && line.includes(`this machine's clock (${isoOf(machine)})`), `${label} (${via}): both instants`);
            assert.ok(line.includes('The two clocks will agree about it once the earlier one reads ') && line.includes('from now: run again after that'), `${label} (${via}): from when they agree`);
            assert.ok(r.warning && r.closing.includes(r.warning), `${label} (${via}): the divergence is said`);
          } else {
            assert.equal(r.outcome, 'delivered', `${label} (${via}): a recording past its time by both clocks that comes out is a delivery:\n${r.lines.join('\n')}`);
            assert.ok(r.lines.some((l) => l.startsWith(`FAIL DELIVERED /live/${recName} -> 200 with a `)), `${label} (${via})`);
          }
        }
      }
      // from when the clocks agree: with the site 3 days behind a recording of 91 days (88 days by the site), the earlier clock (the site's)
      // reads the limit 2 days from now (the limit is EDGE - 1 day, the site's clock says EDGE - 3 days)
      const when = await runAt(dated(realisticOpen(out91), httpDate(EDGE - 3 * DAY_MS)), EDGE);
      assert.ok(when.lines.some((l) => l.includes(`once the earlier one reads ${isoOf(EDGE - DAY_MS)}, 2 d from now: run again after that`)), when.lines.join('\n'));
      // a recording that is within its time by both clocks and comes out, with the clocks three days apart: green, with the warning
      const young3 = `session-${EDGE - 20 * DAY_MS}.ndjson`;
      const greenWarn = await runAt(dated(fakeSite({ named: young3 }), httpDate(EDGE - 3 * DAY_MS)), EDGE);
      assert.equal(greenWarn.outcome, 'ok', greenWarn.lines.join('\n'));
      assert.ok(greenWarn.warning && greenWarn.closing.includes(greenWarn.warning));
      assert.ok(greenWarn.lines.some((l) => l === `ok   /live/${young3} -> 200 (the recording the pointer names is delivered; within its time until ${isoOf(EDGE - 20 * DAY_MS + 90 * DAY_MS)})`));

      // with many failures, a short summary before the verdict: how many of each kind and the first address of each
      const many = await runAt(openSite());
      const kinds = { DELIVERED: [], 'REFUSED-BY-OTHER': [], CONTROL: [] };
      for (const l of many.lines) { const m = /^FAIL (DELIVERED|REFUSED-BY-OTHER|CONTROL) (\S+)/.exec(l); if (m) kinds[m[1]].push(m[2]); }
      assert.ok(kinds.DELIVERED.length > 5, 'the open site fails a lot');
      assert.equal(many.closing[0], `summary: ${kinds.DELIVERED.length} failing addresses: ${kinds.DELIVERED.length} DELIVERED (first: ${kinds.DELIVERED[0]})`);
      const blockedSite = { calls: [], get: async (b, p) => resp(403, 'text/plain', 'Forbidden') };
      const mixed = await runAt(blockedSite);
      const otherPaths = mixed.lines.filter((l) => l.startsWith('FAIL REFUSED-BY-OTHER ')).map((l) => l.split(' ')[2]);
      const controlPaths = mixed.lines.filter((l) => l.startsWith('FAIL CONTROL ')).map((l) => l.split(' ')[2]);
      assert.equal(mixed.closing[0], `summary: ${otherPaths.length + controlPaths.length} failing addresses: ${otherPaths.length} REFUSED-BY-OTHER (first: ${otherPaths[0]}); ${controlPaths.length} CONTROL (first: ${controlPaths[0]})`);
      assert.ok(otherPaths.length > 1 && controlPaths.length >= 3);
      // few failures: no summary, nothing but the instant
      const one = await runAt(fakeSite({ alter: (p) => (p === '/%6Cive/latest.json' ? resp(200, 'application/json', POINTER_BYTES) : null) }));
      assert.equal(one.outcome, 'delivered');
      assert.equal(failLines(one).length, 1);
      assert.deepEqual(one.closing, [`clock: this run judged ages at ${isoOf(NOW0)} by the clock of this machine`]);
      const five = await runAt(fakeSite({ alter: (p) => (['/%6Cive/latest.json', '/%6cive/latest.json', '/l%69ve/latest.json', '/live%2Flatest.json', '/live%2flatest.json'].includes(p) ? resp(200, 'application/json', POINTER_BYTES) : null) }));
      assert.equal(failLines(five).length, 5);
      assert.ok(!five.closing.some((l) => l.startsWith('summary:')), 'five failures are not "many"');
      const six = await runAt(fakeSite({ alter: (p) => (['/%6Cive/latest.json', '/%6cive/latest.json', '/l%69ve/latest.json', '/live%2Flatest.json', '/live%2flatest.json', '/%2Flive/latest.json'].includes(p) ? resp(200, 'application/json', POINTER_BYTES) : null) }));
      assert.equal(failLines(six).length, 6);
      assert.equal(six.closing[0], 'summary: 6 failing addresses: 6 DELIVERED (first: /%6Cive/latest.json)');
      // summary AND warning together: the order of the last lines is the summary, the warning, the instants, the verdict
      const both = await runAt(dated(openSite(), httpDate(EDGE + 3 * DAY_MS)), EDGE);
      assert.equal(both.closing.length, 3, both.closing.join('\n'));
      assert.ok(both.closing[0].startsWith('summary: ') && both.closing[1] === both.warning && both.closing[2].startsWith('clock: this run judged ages at '), both.closing.join('\n'));

      // the command when the canary itself breaks: its own closing and its own verdict, never "no sign of a delivery"
      const { pathToFileURL } = await import('node:url');
      const brokenDir = mk('statfeed-canary-broke-');
      writeFileSync(join(brokenDir, 'canary.mjs'), readFileSync(join(SITE, 'canary.mjs'), 'utf8'));
      writeFileSync(join(brokenDir, 'canary-lib.mjs'), `export { parseTapeNames, VERDICTS } from ${JSON.stringify(pathToFileURL(join(SITE, 'canary-lib.mjs')).href)};\nexport async function runCanary() { throw new Error('boom'); }\n`);
      const broke = await runCli('http://127.0.0.1:1', join(brokenDir, 'canary.mjs'));
      assert.equal(broke.status, 1);
      const brokeOut = frame(broke, C.VERDICTS.broke);
      assert.equal(brokeOut[brokeOut.length - 2], 'clock: the run did not finish, so no instant is stated here: nothing can be concluded');
      // the handler cannot know whether the clock had been decided when the run broke: it says nothing about an instant "used"
      assert.ok(brokeOut[0] === 'clock: the run did not finish, so no instant is stated here' && !/was used|UTC/.test(broke.stdout), `the broken run asserts nothing about the instant:\n${broke.stdout}`);
      assert.match(broke.stderr, /^FAIL DID-NOT-FINISH the canary itself broke: boom/m);
      assert.ok(!/no sign of a delivery|CONTROLS/.test(broke.stdout), 'a run that broke is not a CONTROLS run and reassures nothing');
      // wrong use with two bad arguments: the sentence is right, and the positions count from the address
      const twoBad = await runCliWith('http://127.0.0.1:1', ['bad-one', 'session-1791104666040.ndjson', 'bad-two']);
      assert.equal(twoBad.status, 2);
      assert.match(twoBad.stderr, /\(arguments 2 and 4 are not recording names: give the file name only/);

      // `other` AND a recording that cannot be judged and whose straight address handed it out: the verdict is `other` (it beats CONTROLS)
      // and it must not claim that nothing was handed out. A site without the gate, with a 404 page of its own; the site's Date three days
      // behind; the recording of 91 days that the pointer names comes out
      const pageSite = (recName) => ({ calls: [], get: async (b, path) => {
        if (path === '/' || path.startsWith('/app/hud')) return resp(200, 'text/html; charset=utf-8', HOME);
        if (path === '/live/latest.json') return resp(200, 'application/json', `${JSON.stringify({ fita: `/live/${recName}`, gravadaEm: 'x' })}\n`);
        if (normalize(path) === `/live/${recName}`) return resp(200, 'application/octet-stream', TAPE_BYTES);
        return resp(404, 'text/html', '<h1>Not found</h1>');
      } });
      const otherRun = await runAt(dated(pageSite(out91), httpDate(EDGE - 3 * DAY_MS)), EDGE);
      assert.equal(otherRun.outcome, 'other', otherRun.lines.join('\n'));
      assert.ok(otherRun.lines.some((l) => l.startsWith(`FAIL CONTROL /live/${out91} -> 200 with a `) && l.includes('cannot be judged')), 'the recording that cannot be judged and came out is reported');
      assert.ok(!otherRun.lines.some((l) => l.startsWith('FAIL DELIVERED')));
      assert.ok(!/Nothing was handed out/.test(C.VERDICTS.other) && /neither cleared nor accused/.test(C.VERDICTS.other) && /its straight address may have handed it out/.test(C.VERDICTS.other));

      // what to do when it cannot be judged: this machine's date first; the instant only when it means something; a handed-out file that a
      // clock calls past its time is to be reported the same day
      const handed = otherRun.lines.find((l) => l.startsWith(`FAIL CONTROL /live/${out91} -> 200`));
      assert.ok(handed.includes('First check this machine\'s date and correct it if it is wrong: that settles it at once.'));
      assert.ok(handed.includes('run again after that, but only if both clocks are right as they are.'));
      assert.ok(handed.includes('This address handed out a file that this machine\'s clock calls past its time: if this machine\'s date and time are right, tell whoever maintains the site on the same day; if they are not, correct them and run again.'));
      // the dangerous quadrant with a REDIRECT: this machine's clock calls it past its time, the site's clock says within its time, and the
      // straight address answers 301 and ends in a 200 with the file. The same-day warning applies to ANY final 200 with a body that is
      // not the site's page, with or without a redirect on the way
      const redirecting = { calls: [], get: async (b, path) => {
        if (path === `/live/${out91}`) return resp(301, '', '', { location: `/live/moved-${out91}` });
        if (path === `/live/moved-${out91}`) return resp(200, 'application/octet-stream', TAPE_BYTES);
        return pageSite(out91).get(b, path);
      } };
      const redirRun = await runAt(dated(redirecting, httpDate(EDGE - 3 * DAY_MS)), EDGE);
      const redirLine = redirRun.lines.find((l) => l.startsWith(`FAIL CONTROL /live/${out91} -> 301`));
      assert.ok(redirLine && redirLine.includes('-> 200 with a ') && redirLine.includes('cannot be judged'), redirRun.lines.join('\n'));
      assert.ok(redirLine.includes('tell whoever maintains the site on the same day'), `the redirect does not hide the warning:\n${redirLine}`);
      // the same-day warning only when THIS MACHINE's clock calls it past its time. Two cases where the line must not contradict itself:
      // (1) no usable site clock, a recording 89.5 days old that its straight address delivers: by this machine's clock it is within its
      // time, delivered by right; the line must not raise the alarm
      const out895 = `session-${EDGE - 89 * DAY_MS - 12 * 3600_000}.ndjson`;
      const noClockRun = await runAt(realisticOpen(out895), EDGE);
      assert.equal(noClockRun.outcome, 'control', noClockRun.lines.join('\n'));
      const noClockLine = noClockRun.lines.find((l) => l.startsWith(`FAIL CONTROL /live/${out895} -> 200`));
      assert.ok(noClockLine && noClockLine.includes('delivered by right until that instant; if they are not, correct them and run again') && noClockLine.includes('date and time are right') && !noClockLine.includes('tell whoever maintains'), `${noClockRun.lines.join('\n')}`);
      // (2) the site's clock 10 minutes ahead calls it past its time, this machine's clock says it is within its time, and the straight
      // address delivers: it is delivered by right if this machine's date and time are right, and the line says so instead of "tell whoever maintains"
      const outEdge = `session-${EDGE - 90 * DAY_MS + 5 * MIN}.ndjson`;
      const siteAhead = await runAt(dated(realisticOpen(outEdge), httpDate(EDGE + 10 * MIN)), EDGE);
      assert.equal(siteAhead.outcome, 'control', siteAhead.lines.join('\n'));
      const siteAheadLine = siteAhead.lines.find((l) => l.startsWith(`FAIL CONTROL /live/${outEdge} -> 200`));
      assert.ok(siteAheadLine && siteAheadLine.includes('cannot be judged') && !siteAheadLine.includes('tell whoever maintains'), siteAhead.lines.join('\n'));
      assert.ok(siteAheadLine.includes(`This address handed out a file that only the site's reported clock calls past its time; this machine's clock says it is within its time until ${isoOf(EDGE - 90 * DAY_MS + 5 * MIN + 90 * DAY_MS)}, so if this machine's date and time are right the file is delivered by right; if they are not, correct them and run again.`), siteAheadLine);
      // refused instead of handed out: no "tell whoever maintains the site"
      const refusedOut = await runAt(dated(fakeSite({ named: out91, alter: (p) => (p === `/live/${out91}` ? resp(404, '', '') : null) }), httpDate(EDGE - 3 * DAY_MS)), EDGE);
      assert.ok(refusedOut.lines.some((l) => l.includes('cannot be judged') && !l.includes('tell whoever maintains')), refusedOut.lines.join('\n'));
      // the rare branch: the clocks are 90 days or more apart, only the site's clock calls it past its time, and the file came out: the
      // last sentence does not say "delivered by right" (that would be a guess); it says the clocks are too far apart and to check both
      const outNear = `session-${EDGE - 5 * DAY_MS}.ndjson`;
      const farAhead = await runAt(dated(realisticOpen(outNear), httpDate(EDGE + 200 * DAY_MS)), EDGE);
      const farAheadLine = farAhead.lines.find((l) => l.startsWith(`FAIL CONTROL /live/${outNear} -> 200`));
      assert.ok(farAheadLine && farAheadLine.includes('only the site\'s reported clock calls past its time') && farAheadLine.endsWith('too far apart to say which of them is right: check both.') && !farAheadLine.includes('by right'), farAhead.lines.join('\n'));
      // clocks 90 days or more apart: no instant is promised
      const out130 = `session-${EDGE - 130 * DAY_MS}.ndjson`; // 30 days old by a site clock 100 days behind, 130 by this machine's
      const farApart = await runAt(dated(realisticOpen(out130), httpDate(EDGE - 100 * DAY_MS)), EDGE);
      const farLine = farApart.lines.find((l) => l.startsWith(`FAIL CONTROL /live/${out130} -> 200`));
      assert.ok(farLine && farLine.includes('check both clocks; no time to run again is given') && !farLine.includes('from now'), farApart.lines.join('\n'));
      // the other direction: this machine says "not yet recorded" and the site says "within its time" (the start of its time, not the end)
      const early = `session-${EDGE - 5 * MIN}.ndjson`;
      const machineBehind = await runAt(dated(fakeSite({ named: early }), httpDate(EDGE)), EDGE - 3 * DAY_MS);
      const earlyLine = machineBehind.lines.find((l) => l.startsWith(`FAIL CONTROL /live/${early} -> 200`));
      assert.ok(earlyLine, machineBehind.lines.join('\n'));
      assert.ok(earlyLine.includes(`this machine's clock (${isoOf(EDGE - 3 * DAY_MS)}) says it is not yet recorded`) && earlyLine.includes(`once the earlier one reads ${isoOf(EDGE - 5 * MIN)}, 2 d 23 h 55 min from now`), earlyLine);
      assert.ok(!earlyLine.includes('tell whoever maintains'), 'a recording that nobody calls past its time does not get the same-day warning');
      // the note when the clocks give different reasons says what each concluded
      const split = `session-${EDGE + 2 * DAY_MS}.ndjson`;
      const splitRun = await runAt(dated(fakeSite({ named: split, straightDelivers: false }), httpDate(EDGE + 200 * DAY_MS)), EDGE);
      const splitNote = splitRun.lines.find((l) => l.startsWith('note the pointer names a recording past its time'));
      assert.ok(splitNote && splitNote.includes('which says it is past its time since') && splitNote.includes(`this machine's clock (${isoOf(EDGE)}) says it is not yet recorded`) && splitNote.includes('neither puts it within its time'), splitRun.lines.join('\n'));
      assert.ok(!/agrees/.test(splitNote), 'the clocks are not said to agree when they give different reasons');
      // the summary is right before the warning in the output of the COMMAND (the verdict last, then the instants, then the warning, then the summary)
      const oldArg = `session-${Date.now() - 120 * DAY_MS}.ndjson`;
      const leakAhead = await serveRaw({ seen: [], handle: async (u, m) => {
        const r = await (normalize(u) === `/live/${oldArg}` && u !== `/live/${oldArg}` ? new Response(tape.body, { status: 200, headers: { 'content-type': tape.type } }) : scenarios.real.handle(u, m));
        const h = new Headers(r.headers); h.set('date', new Date(Date.now() + 10 * MIN).toUTCString());
        return new Response(await r.arrayBuffer(), { status: r.status, headers: h });
      } });
      try {
        const cmd = await runCliWith(urlOf(leakAhead), [oldArg]);
        const o = frame(cmd, C.VERDICTS.delivered);
        assert.ok(o[o.length - 4].startsWith('summary: ') && o[o.length - 3].startsWith('WARNING clocks differ'), `summary, warning, instants, verdict:\n${o.slice(-5).join('\n')}`);
      } finally { leakAhead.close(); }
    }
    // the two canary files ship in the public repository: no internal roles or step numbers; the verdict names do not change
    for (const f of ['canary-lib.mjs', 'canary.mjs']) {
      const src = readFileSync(join(SITE, f), 'utf8');
      assert.ok(!/Direction|procedure step|Owner/.test(src), `${f} must not name internal roles or procedure steps`);
    }
    assert.match(C.VERDICTS.other, /may not be published at this address/, 'the verdict says the tape gate may be absent');
    assert.match(C.VERDICTS.other, /may not have been called/);
    for (const [k, name] of [['delivered', 'DELIVERED OR CANNOT BE RULED OUT'], ['other', 'REFUSED BY SOMETHING ELSE'], ['control', 'CONTROLS']]) assert.ok(C.VERDICTS[k].includes(`CANARY FAILED (${name})`), `${k}: the verdict name stays`);
    assert.ok(C.VERDICTS.ok.startsWith('CANARY OK'));
    // a request that throws, or a get that rejects, is a failed control and never an exception
    const thrown = await C.runCanary('http://x.test', async () => { throw new Error('boom'); });
    assert.equal(thrown.outcome, 'control');
    // the clock is injected: an expired name stays expired whatever day the check runs, and a trailing slash on the base does not double up
    const asked = [];
    await C.runCanary('http://x.test/', async (base, path) => { asked.push([base, path]); return { status: 404, body: Buffer.alloc(0), type: '' }; }, NOW0);
    const expiredAsk = asked.map(([, p]) => p).filter((p) => /session-\d+/.test(p)).map((p) => Number(p.match(/session-(\d+)/)[1]));
    assert.ok(expiredAsk.length >= 2 && expiredAsk.every((e) => NOW0 - e >= 90 * DAY_MS), 'the canary asks only for names past 90 days');
    assert.ok(asked.every(([b]) => b === 'http://x.test'), 'a trailing slash on the base does not double up');
    // the spellings list: every one is under /live/ in some disguise, the pointer skips the ones the platform may collapse to the straight address
    assert.ok(C.spellings('latest.json').length >= 20);
    assert.ok(C.spellings(expiredName).some((s) => s.path === `/live/${expiredName}?x=1`) && !C.spellings('latest.json').some((s) => s.path.includes('?')));
  }
}

// 10. A TRIPWIRE FOR THE CARELESS THIRD-PARTY SNIPPET: a font, a script, a pixel, an embed pasted into a page or the stylesheet without
// thinking. This test is NOT a proof that a browser opening these pages talks to nobody else: it does not model how a browser reads
// HTML, CSS and JavaScript, and a reader built from regular expressions never will (that proof is another tool: open the pages in a
// browser with the network intercepted). What it does is catch the forms listed in the tables below, and the suite RUNS those tables:
//   MUTATIONS      a real page, the stylesheet, a script, `_headers`, `_redirects` or a script file with ONE form planted: refused.
//   KNOWN_UNSEEN   forms a browser reads as a load (or reads differently) and this test does NOT see: the suite asserts that they pass
//                  today, so the day a change makes the test see one, its row breaks and moves to MUTATIONS.
//   ALLOWED        forms that look like a reference to outside and are not a load: left alone.
//   KNOWN_OVER_REFUSALS  forms that are not a load and are refused anyway (the site has none; refusing is the safe side).
// What it reads, in the 89 built pages (every language), in site/statfeed.css, in `_headers` and `_redirects`, and in every script file a
// page loads (`<script src>`, `rel=modulepreload`, and what those files import by a relative path):
//   HTML   src, srcset, imagesrcset, poster, background, action, formaction, ping, manifest, archive, codebase, lowsrc, dynsrc on any
//          element (every occurrence of a repeated attribute); `data` on <object>; `href` / `xlink:href` on every element except <a> and
//          <area>; on a <link> only when its rel is not one that loads nothing (canonical, alternate, author, license, help, prev, bookmark,
//          me, tag, external, nofollow, noopener, noreferrer, opener, privacy-policy, terms-of-service; `next` and `search` are NOT among
//          them); the target of <meta http-equiv="refresh">; the text of `srcdoc` (read as HTML); every attribute that starts with `on` is
//          read as a script; `style="..."` and any attribute that holds `url(` are read as CSS. A `data:` address is accepted only where it
//          cannot fetch more (img, source, video, audio, track, input, svg image, an icon link, `background`, and CSS `url()`); in a
//          script src, a stylesheet link, an iframe, an object, a form action or an @import it is refused.
//          Comments end at `-->`, `--!>`, `<!-->` and `<!--->`; the body of script, style, textarea, title, iframe, xmp, noembed and noframes
//          is raw text (not read as tags).
//   CSS    `url(...)`, `@import "..."` / `@import url(...)`, and the strings inside image-set(), cross-fade(), image(), src() — in the
//          stylesheet, in <style> blocks and in attributes; CSS comments are dropped and CSS escapes (`\75rl(`) resolved first.
//   JS     the inline <script> bodies (JSON blocks are data and are skipped), event-handler attributes and script files: a scheme address
//          (http, https, ws, wss, ftp followed by two slashes, letters possibly split by white space) anywhere in the text; a text literal
//          that STARTS with `//` and a dotted host name in any position (an argument, a variable, setAttribute, location=, a string handed to
//          document.write); and `//` as the first argument of fetch/import/WebSocket/sendBeacon/EventSource/importScripts/Worker/Request,
//          after `from`/`import`, as the second argument of open(), or assigned to .src/.href/.action/.data/.poster/.srcset.
//   FILES  `_headers`: an address in a Link, Refresh, Location, Content-Location, Report-To or Reporting-Endpoints header, or after
//          `report-uri` in a Content-Security-Policy (a CSP that only names origins to allow is a restriction, not a load);
//          `_redirects`: any address of another origin anywhere in a rule. Not read there: any other header.
// An address counts as "another origin" the way a browser reads it: HTML entities decoded, tabs and line breaks removed, leading and
// trailing spaces and control characters trimmed, backslashes read as slashes, the scheme in any case. Only a relative path, `data:` (where
// allowed above) and `about:` are accepted. An ABSOLUTE ADDRESS OF THE SITE ITSELF in a loading position is refused too (today there is
// none: the site's own address appears only in <link rel=canonical>, <link rel=alternate>, og:/twitter: meta tags and the JSON-LD, none
// of which loads anything; a page served from a preview or a local folder would otherwise fetch from production).
// What is NOT a load and stays allowed (rows in ALLOWED): <a href> and <area href> to anywhere (a click, not a fetch), the rel values
// listed above, <meta property="og:..."/"twitter:..."> (read by other sites' crawlers), the JSON-LD block (data, not code), `mailto:`, text
// that merely shows an address, and anything inside an HTML comment, a <title> or a <textarea>.
// Out of scope: the HUD bundle in site/app/ (derived from web/dist and gitignored; it is the product, not the site, and has its own
// checks), site/_worker.js (runs at the edge, never in a browser), and every browser parsing corner the KNOWN_UNSEEN table does not list.
{
  const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", sol: '/', bsol: '\\', colon: ':', period: '.', lpar: '(', rpar: ')', num: '#',
    quest: '?', semi: ';', comma: ',', equals: '=', lowbar: '_', Tab: '\t', NewLine: '\n' };
  const codePoint = (n) => (Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '\u{fffd}');
  const decodeEntities = (s) => s.replace(/&(?:#[xX]([0-9a-fA-F]+);?|#(\d+);?|([A-Za-z][A-Za-z0-9]*);)/g,
    (all, hex, dec, name) => (hex ? codePoint(parseInt(hex, 16)) : dec ? codePoint(Number(dec)) : name in NAMED ? NAMED[name] : all));
  // the address as the browser reads it: tabs and line breaks dropped, edge spaces and controls trimmed, backslash = slash, lower case
  const readAddress = (v) => v.replace(/[\t\n\r]/g, '').replace(/^[\u{0}-\u{20}]+|[\u{0}-\u{20}]+$/gu, '').replace(/\\/g, '/').toLowerCase();
  const ALLOWED_SCHEMES = ['data', 'about'];
  const isOtherOrigin = (v) => {
    const a = readAddress(v);
    if (a.startsWith('//')) return true;
    const scheme = /^([a-z][a-z0-9+.\-]*):/.exec(a);
    return scheme ? !ALLOWED_SCHEMES.includes(scheme[1]) : false;
  };
  const isDataAddress = (v) => readAddress(v).startsWith('data:');
  const shown = (v) => JSON.stringify(v.length > 70 ? `${v.slice(0, 70)}...` : v);

  // ---- CSS: the text -> the references it would fetch
  const cssUnescape = (s) => s.replace(/\\([0-9a-fA-F]{1,6})[ \t\n\r\f]?|\\([^\n])/g, (all, hex, ch) => (hex ? codePoint(parseInt(hex, 16)) : ch));
  const stringsInside = (c, open) => { // the quoted strings of one balanced (...) group that starts at c[open] === '('
    const out = [];
    for (let i = open, depth = 0; i < c.length; i++) {
      const ch = c[i];
      if (ch === '(') depth++;
      else if (ch === ')') { if (--depth === 0) break; }
      else if (ch === '"' || ch === "'") { const end = c.indexOf(ch, i + 1); const stop = end < 0 ? c.length : end; out.push(c.slice(i + 1, stop)); i = stop; }
    }
    return out;
  };
  const cssRefs = (css) => {
    const c = cssUnescape(css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ''));
    const refs = [];
    // a data: address is fine as a font or an image, but an @import of one can pull in anything: it is reported as "import-of-data:..."
    const asRef = (value, isImport) => (isImport && isDataAddress(value) ? `import-of-${value}` : value);
    for (const m of c.matchAll(/url\(\s*/gi)) {
      const at = m.index + m[0].length;
      const isImport = /@import\s*$/i.test(c.slice(Math.max(0, m.index - 12), m.index));
      if (c[at] === '"' || c[at] === "'") { const end = c.indexOf(c[at], at + 1); refs.push(asRef(c.slice(at + 1, end < 0 ? c.length : end), isImport)); }
      else { const end = c.indexOf(')', at); refs.push(asRef(c.slice(at, end < 0 ? c.length : end), isImport)); }
    }
    for (const m of c.matchAll(/@import\s*(["'])/gi)) { const at = m.index + m[0].length; const end = c.indexOf(m[1], at); refs.push(asRef(c.slice(at, end < 0 ? c.length : end), true)); }
    for (const m of c.matchAll(/(?:^|[^\w-])((?:-webkit-)?(?:image-set|cross-fade)|image|src)\(/gi)) refs.push(...stringsInside(c, m.index + m[0].length - 1));
    return refs;
  };

  // ---- JS: the text -> the other origins it names
  // a scheme address: the scheme with its letters possibly split by white space (a browser drops tabs and line breaks inside an address),
  // then `:` and two slashes. The two slashes are what keep `{ rows: 3, ws: 2 }` from being read as an address.
  const spaced = (word) => word.split('').join('\\s*');
  const SCHEME_ADDRESS = new RegExp(`(?:${['https', 'http', 'wss', 'ws', 'ftp'].map(spaced).join('|')})\\s*:\\s*[/\\\\]\\s*[/\\\\]`, 'i');
  // a text literal that STARTS with `//` and a dotted host name, wherever it sits (an argument, a variable, setAttribute, location=, a string
  // handed to document.write)
  const SCHEMELESS_HOST_LITERAL = /['"`]\s*\/\/[a-z0-9-]+\.[a-z0-9]/i;
  const RELATIVE_PROTOCOL_ADDRESS = [
    /\b(?:fetch|import|WebSocket|sendBeacon|EventSource|importScripts|Worker|SharedWorker|Request)\s*\(\s*['"`]\s*\/\//i,
    /\b(?:from|import)\s*['"`]\s*\/\//i,
    /\bopen\s*\(\s*['"`]\w+['"`]\s*,\s*['"`]\s*\/\//i,
    /\.(?:src|href|action|data|poster|srcset)\s*=\s*['"`]\s*\/\//i,
  ];
  const jsOrigins = (js) => {
    const text = js.replace(/\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})/g, (all, a, b, c) => codePoint(parseInt(a ?? b ?? c, 16)))
      .replace(/\\([nrt])/g, (all, k) => ({ n: '\n', r: '\r', t: '\t' })[k])
      .replace(/\\\//g, '/');
    const found = [];
    const scheme = SCHEME_ADDRESS.exec(text);
    if (scheme) found.push(`a ${scheme[0].replace(/\s+/g, '')} address near ${shown(text.slice(Math.max(0, scheme.index - 20), scheme.index + 40))}`);
    const literal = SCHEMELESS_HOST_LITERAL.exec(text);
    if (literal) found.push(`a text literal that starts with // and a host name near ${shown(text.slice(Math.max(0, literal.index - 20), literal.index + 40))}`);
    for (const re of RELATIVE_PROTOCOL_ADDRESS) { const m = re.exec(text); if (m) found.push(`a protocol-relative address in ${shown(m[0])}`); }
    return found;
  };

  // ---- HTML: the page -> every reference it would fetch, and every one that points to another origin
  // `next` and `search` are NOT here: a browser may prefetch the next page, and the search description is fetched by some of them
  const NOT_A_LOAD_REL = new Set(['canonical', 'alternate', 'author', 'license', 'help', 'prev', 'bookmark', 'me', 'tag',
    'external', 'nofollow', 'noopener', 'noreferrer', 'opener', 'privacy-policy', 'terms-of-service']);
  // where a `data:` address is fine (it can only be an image, a media file or an icon); anywhere else it can fetch more (a stylesheet that
  // @imports, a script, a frame, an object, a form target)
  const DATA_OK_TAGS = ['img', 'source', 'video', 'audio', 'track', 'input', 'image', 'feimage'];
  const ICON_REL = new Set(['icon', 'shortcut', 'apple-touch-icon', 'apple-touch-icon-precomposed', 'mask-icon']);
  const LOADING_ATTRS = ['src', 'srcset', 'imagesrcset', 'poster', 'background', 'action', 'formaction', 'ping', 'manifest', 'archive', 'codebase', 'lowsrc', 'dynsrc'];
  const RAW_TEXT = ['script', 'style', 'textarea', 'title', 'iframe', 'xmp', 'noembed', 'noframes'];
  const TAG = /<([a-zA-Z][^\s/>]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/y;
  const ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  // -> { loads: [{ tag, attr, value }], problems: [text], scripts: [the relative addresses of the script files the page loads] }
  const inspectHtml = (html) => {
    const loads = [];
    const problems = [];
    const scripts = [];
    const check = (tag, attr, value, dataOk = false) => {
      loads.push({ tag, attr, value });
      if (isOtherOrigin(value)) problems.push(`<${tag} ${attr}> ${shown(value)}`);
      else if (!dataOk && isDataAddress(value)) problems.push(`<${tag} ${attr}> ${shown(value)} (a data: address where it can fetch more)`);
    };
    const checkCss = (where, css) => { for (const ref of cssRefs(css)) check(where, 'css-url', ref, true); };
    for (let i = html.indexOf('<'); i >= 0 && i < html.length;) {
      if (html.startsWith('<!--', i)) { // a comment ends at `-->` or `--!>`, and `<!-->` / `<!--->` are comments that end at once
        let end;
        if (html[i + 4] === '>') end = i + 5;
        else if (html.startsWith('->', i + 4)) end = i + 6;
        else { const close = /--!?>/.exec(html.slice(i + 4)); end = close ? i + 4 + close.index + close[0].length : html.length; }
        i = end >= html.length ? html.length : html.indexOf('<', end);
        continue;
      }
      TAG.lastIndex = i;
      const m = TAG.exec(html);
      if (!m) { i = html.indexOf('<', i + 1); continue; }
      const tag = m[1].toLowerCase();
      const attrs = {}; // name -> EVERY value the tag gives it (a repeated attribute is checked in all its occurrences)
      for (const a of m[2].matchAll(ATTR)) (attrs[a[1].toLowerCase()] ??= []).push(decodeEntities(a[2] ?? a[3] ?? a[4] ?? ''));
      const values = (name) => attrs[name] ?? [];
      const mediaOk = DATA_OK_TAGS.includes(tag);
      for (const name of LOADING_ATTRS) {
        for (const value of values(name)) {
          if (name === 'srcset' || name === 'imagesrcset') for (const part of value.split(/[\s,]+/)) { if (part && !/^\d+(?:\.\d+)?[wxh]$/i.test(part)) check(tag, name, part, mediaOk); }
          else if (name === 'ping') for (const part of value.split(/\s+/)) { if (part) check(tag, name, part); }
          else check(tag, name, value, mediaOk || name === 'background');
        }
      }
      for (const value of values('src')) if (tag === 'script' && !isOtherOrigin(value) && !isDataAddress(value)) scripts.push(value);
      if (tag === 'object') for (const value of values('data')) check(tag, 'data', value);
      if (tag === 'meta' && values('http-equiv').some((v) => v.trim().toLowerCase() === 'refresh')) { // sends the whole page elsewhere
        for (const content of values('content')) {
          // both readings of the content are checked: the text after `url=` and the text right after the delay (`0;https://x`, `0 https://x`)
          for (const target of [/(?:^|[;,\s])url\s*=\s*['"]?([^'"]*)/i.exec(content), /^\s*[\d.]*\s*[;,\s]\s*['"]?([^'"\s;,]+)/.exec(content)]) if (target) check(tag, 'refresh-url', target[1]);
        }
      }
      const rel = values('rel').join(' ').toLowerCase().split(/\s+/).filter(Boolean); // the rel tokens of EVERY rel attribute
      for (const name of ['href', 'xlink:href']) {
        if (tag === 'a' || tag === 'area') continue;
        if (tag === 'link' && rel.length && rel.every((t) => NOT_A_LOAD_REL.has(t)) && !rel.includes('stylesheet')) continue;
        const iconOnly = tag === 'link' && rel.length > 0 && rel.every((t) => ICON_REL.has(t));
        for (const value of values(name)) {
          check(tag, name, value, mediaOk || iconOnly);
          if (tag === 'link' && rel.includes('modulepreload') && !isOtherOrigin(value) && !isDataAddress(value)) scripts.push(value);
        }
      }
      for (const name of Object.keys(attrs)) {
        for (const value of attrs[name]) {
          if (/^on[a-z]+$/.test(name)) { loads.push({ tag, attr: name, value: '' }); for (const found of jsOrigins(value)) problems.push(`<${tag} ${name}> ${found}`); } // an event handler is a script
          else if (name === 'style' || /url\s*\(/i.test(value)) checkCss(`${tag} ${name}=`, value); // url( is read in EVERY attribute (fill, filter, mask, ...)
        }
      }
      for (const value of values('srcdoc')) { const inner = inspectHtml(value); loads.push(...inner.loads); problems.push(...inner.problems.map((p) => `srcdoc > ${p}`)); }
      let next = i + m[0].length;
      if (RAW_TEXT.includes(tag)) {
        const close = new RegExp(`</${tag}[\\s/>]`, 'i').exec(html.slice(next));
        const body = html.slice(next, close ? next + close.index : html.length);
        next = close ? next + close.index : html.length;
        if (tag === 'style') { loads.push({ tag: 'style', attr: 'block', value: '' }); checkCss('style block', body); }
        if (tag === 'script' && !values('type').some((v) => /json/i.test(v))) {
          loads.push({ tag: 'script', attr: 'inline', value: '' });
          for (const found of jsOrigins(body)) problems.push(`<script> ${found}`);
        } else if (tag === 'script') loads.push({ tag: 'script', attr: 'data-block', value: '' });
      }
      i = html.indexOf('<', next);
    }
    return { loads, problems, scripts };
  };

  // the script files a page loads (`<script src>`, `modulepreload`) and, recursively, the files they import by a relative path: each is read
  // for another origin. -> { read: [the files read], problems: [text] }
  let scriptFilesOfCalls = 0;
  const scriptFilesOf = (root, pageRel, html) => {
    scriptFilesOfCalls++;
    const read = new Set();
    const problems = [];
    const queue = inspectHtml(html).scripts.map((ref) => [dirname(pageRel), ref]);
    while (queue.length) {
      const [fromDir, ref] = queue.shift();
      const clean = ref.replace(/[?#].*$/, '').trim();
      if (!clean) continue;
      const target = clean.startsWith('/') ? clean.slice(1) : join(fromDir, clean);
      const abs = resolve(root, target);
      if (!abs.startsWith(`${resolve(root)}/`)) { problems.push(`${pageRel}: ${shown(ref)} leaves the site folder`); continue; }
      if (read.has(target)) continue;
      if (!existsSync(abs)) { problems.push(`${pageRel}: the script file ${shown(target)} does not exist, so it cannot be read`); continue; }
      read.add(target);
      const src = readFileSync(abs, 'utf8');
      for (const found of jsOrigins(src)) problems.push(`${target}: ${found}`);
      for (const imp of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])([^'"]+)\1/g)) if (/^(?:\.{1,2}\/|\/)/.test(imp[2])) queue.push([dirname(target), imp[2]]);
    }
    return { read: [...read], problems };
  };

  // ---- the platform's two plain-text files, `_headers` and `_redirects`
  const withoutComments = (text) => text.split('\n').filter((l) => !/^\s*#/.test(l));
  const redirectsProblems = (text) => withoutComments(text).flatMap((l) => l.trim().split(/\s+/).filter((t) => t && isOtherOrigin(t)).map((t) => `_redirects names ${shown(t)}`));
  const ADDRESS_IN_TEXT = /(?:[a-z][a-z0-9+.-]*:)?\/\/[^\s,;>"']+/gi;
  const HEADERS_THAT_NAME_AN_ADDRESS = ['link', 'refresh', 'location', 'content-location', 'report-to', 'reporting-endpoints'];
  const headersProblems = (text) => withoutComments(text).flatMap((l) => {
    const header = /^\s+([A-Za-z-]+)\s*:(.*)$/.exec(l);
    if (!header) return [];
    const name = header[1].toLowerCase();
    const value = header[2];
    const addresses = HEADERS_THAT_NAME_AN_ADDRESS.includes(name) ? value.match(ADDRESS_IN_TEXT) ?? []
      : name.startsWith('content-security-policy') ? [...value.matchAll(/report-uri\s+(\S+)/gi)].map((r) => r[1]).filter(isOtherOrigin) : [];
    return addresses.map((a) => `_headers ${name} names ${shown(a)}`);
  });

  // ---- the files the site serves
  const pageFiles = [...readdirSync(SITE).filter((f) => f.endsWith('.html')),
    ...LANGS.filter((l) => l.folder).flatMap((l) => readdirSync(join(SITE, l.folder)).filter((f) => f.endsWith('.html')).map((f) => `${l.folder}/${f}`))].sort();
  assert.equal(pageFiles.length, present.length * PAGES.length + EN_ONLY_PAGES.length,
    `the pages found on disk are every page the build makes (${PAGES.length} pages x ${present.length} languages + ${EN_ONLY_PAGES.length} English-only), none left out of the scan`);
  const cssFiles = readdirSync(SITE).filter((f) => f.endsWith('.css'));
  assert.ok(cssFiles.includes('statfeed.css'), 'the stylesheet is among the files scanned');

  // 1. today's pages, stylesheet, script files and platform files give no sign of another origin
  const seen = {};
  const scriptFilesRead = new Set();
  for (const rel of pageFiles) {
    const html = readFileSync(join(SITE, rel), 'utf8');
    const { loads, problems } = inspectHtml(html);
    assert.deepEqual(problems, [], `${rel} loads something from another origin:\n${problems.join('\n')}`);
    for (const l of loads) seen[`${l.tag}[${l.attr}]`] = (seen[`${l.tag}[${l.attr}]`] ?? 0) + 1;
    // the scan is not an empty ruler, PAGE BY PAGE (a parser that stopped seeing tags would pass everything): this page's own stylesheet
    // link was read, and the scan found as many <script> and <style> blocks as a plain count of the tags does
    assert.ok(loads.some((l) => l.tag === 'link' && l.attr === 'href' && /\.css(?:[?#]|$)/.test(l.value)), `${rel}: the scan did not find a <link href> ending in .css (a query or fragment after it is fine) in this page`);
    const count = (re) => (html.match(re) ?? []).length;
    assert.equal(loads.filter((l) => l.tag === 'script' && ['inline', 'data-block'].includes(l.attr)).length, count(/<\/script\s*>/gi), `${rel}: the scan read a different number of <script> blocks than the page has`);
    assert.equal(loads.filter((l) => l.tag === 'style' && l.attr === 'block').length, count(/<\/style\s*>/gi), `${rel}: the scan read a different number of <style> blocks than the page has`);
    const files = scriptFilesOf(SITE, rel, html);
    assert.deepEqual(files.problems, [], `${rel}: a script file it loads names another origin or cannot be read:\n${files.problems.join('\n')}`);
    for (const f of files.read) scriptFilesRead.add(f);
  }
  assert.equal(scriptFilesOfCalls, pageFiles.length, 'every page had the script files it loads looked up, once (the table below has not run yet)');
  // No page loads a script FILE today (every script is inline). When one does, it is read here (and what it imports by a relative path);
  // this line then has to say so, which is the moment to look at the file.
  assert.deepEqual([...scriptFilesRead], [], 'no page loads a script file today: a page that does must have the file read for other origins (update this line when that is on purpose)');
  for (const rel of cssFiles) assert.deepEqual(cssRefs(readFileSync(join(SITE, rel), 'utf8')).filter(isOtherOrigin), [], `${rel} loads something from another origin`);
  // the kinds of load the pages have were seen somewhere (the counts also say how much was read)
  for (const kind of ['link[href]', 'img[src]', 'source[srcset]', 'video[src]', 'video[poster]', 'iframe[src]', 'style[block]', 'script[inline]', 'script[data-block]']) {
    assert.ok(seen[kind] > 0, `the scan saw no ${kind} in any page (a parser that sees nothing proves nothing)`);
  }
  assert.ok(cssRefs(readFileSync(join(SITE, 'statfeed.css'), 'utf8')).length > 0, 'the scan read the url(...) references of the stylesheet (its inline fonts are data: addresses)');
  // the platform's plain-text files: `_headers` (the Link/Refresh/Location family and report-uri) and `_redirects` (any address in a rule)
  assert.deepEqual(redirectsProblems(readFileSync(join(SITE, '_redirects'), 'utf8')), [], '_redirects names another origin');
  assert.deepEqual(headersProblems(readFileSync(join(SITE, '_headers'), 'utf8')), [], '_headers names another origin');

  // 2. the mutation table: a real built page (English home) plus ONE forbidden form must be refused; the page itself, and the allowed
  // forms, must not. Each row: name, where the text goes (html: before </body>; css: after the stylesheet; js: a script file), the text.
  const HOME = readFileSync(join(SITE, 'index.html'), 'utf8');
  assert.ok(HOME.includes('</body>'), 'the English home page has a </body> to plant text before');
  const HOST = 'cdn.example.test';
  const MUTATIONS = [
    // images and media
    ['img src absolute', 'html', `<img src="https://${HOST}/x.png">`],
    ['img src protocol-relative //host/x', 'html', `<img src="//${HOST}/x.png">`],
    ['img src in capitals HTTPS://HOST/X', 'html', `<img src="HTTPS://${HOST.toUpperCase()}/X.PNG">`],
    ['img src with a space before', 'html', `<img src="   https://${HOST}/x.png">`],
    ['img src with a line break and tab before', 'html', `<img src="\n\thttps://${HOST}/x.png">`],
    ['img src with a line break inside the scheme', 'html', `<img src="ht\ntps://${HOST}/x.png">`],
    ['img src plain http: address', 'html', `<img src="http://${HOST}/x.png">`],
    ['img src with a carriage return inside the scheme', 'html', `<img src="ht\rtps://${HOST}/x.png">`],
    ['img src with an entity for a carriage return inside the scheme', 'html', `<img src="ht&#13;tps://${HOST}/x.png">`],
    ['img src with a tab inside //', 'html', `<img src="/\t/${HOST}/x.png">`],
    ['img src with backslashes \\\\host\\x', 'html', `<img src="\\\\${HOST}\\x.png">`],
    ['img src with /\\host', 'html', `<img src="/\\${HOST}/x.png">`],
    ['img src with a numeric entity (&#104;ttps)', 'html', `<img src="&#104;ttps://${HOST}/x.png">`],
    ['img src with a hex entity for // (&#x2F;&#x2F;)', 'html', `<img src="&#x2F;&#x2F;${HOST}/x.png">`],
    ['img src with a named entity for the colon (&colon;)', 'html', `<img src="https&colon;//${HOST}/x.png">`],
    ['img src with https:\\\\host (backslashes after the scheme)', 'html', `<img src="https:\\\\${HOST}\\x.png">`],
    ['img src with a &Tab; entity inside the scheme', 'html', `<img src="ht&Tab;tps://${HOST}/x.png">`],
    ['img src with a line break before the = sign', 'html', `<img src\n=\n"//${HOST}/x.png">`],
    ['img attribute name in capitals', 'html', `<IMG SRC="//${HOST}/x.png">`],
    ['meta refresh to another site', 'html', `<meta http-equiv="refresh" content="0;url=https://${HOST}/">`],
    ['meta refresh, capitals and protocol-relative', 'html', `<META HTTP-EQUIV="Refresh" CONTENT="5; URL=//${HOST}/">`],
    ['meta refresh with the address and no url= key', 'html', `<meta http-equiv="refresh" content="0; https://${HOST}/">`],
    ['img src unquoted', 'html', `<img src=//${HOST}/x.png>`],
    ['img src single-quoted', 'html', `<img src='https://${HOST}/x.png'>`],
    ['img with a slash instead of a space before src', 'html', `<img/src="//${HOST}/x.png">`],
    ['img with a > inside an earlier attribute value', 'html', `<img alt="a>b" src="//${HOST}/x.png">`],
    ['img src on the site\'s own absolute address', 'html', '<img src="https://statfeed.gg/hud-live.jpg">'],
    ['img srcset, one entry', 'html', `<img src="hud-live.jpg" srcset="//${HOST}/x.png 2x">`],
    ['img srcset, two entries (second is outside)', 'html', `<img src="hud-live.jpg" srcset="hud-live.jpg 1x, //${HOST}/x.png 2x">`],
    ['img srcset, two entries, no space after the comma', 'html', `<img src="hud-live.jpg" srcset="hud-live.jpg 1x,https://${HOST}/x.png 2x">`],
    ['img srcset, width descriptors, outside first', 'html', `<img src="hud-live.jpg" srcset="HTTPS://${HOST}/a.png 480w, hud-live.jpg 960w">`],
    ['picture source srcset', 'html', `<picture><source srcset="//${HOST}/x.webp" type="image/webp"><img src="hud-live.jpg"></picture>`],
    ['video poster', 'html', `<video poster="https://${HOST}/p.jpg" src="hero-kickoff-goal.mp4"></video>`],
    ['video src', 'html', `<video src="https://${HOST}/v.mp4"></video>`],
    ['video source src', 'html', `<video><source src="//${HOST}/v.mp4" type="video/mp4"></video>`],
    ['audio src', 'html', `<audio src="https://${HOST}/a.mp3"></audio>`],
    ['track src', 'html', `<video><track src="//${HOST}/t.vtt"></video>`],
    ['input type=image src', 'html', `<input type="image" src="//${HOST}/b.png">`],
    ['body background attribute', 'html', `<table background="//${HOST}/b.png"></table>`],
    // <link> that loads
    ['link stylesheet', 'html', `<link rel="stylesheet" href="https://${HOST}/a.css">`],
    ['link stylesheet, protocol-relative, unquoted', 'html', `<link rel=stylesheet href=//${HOST}/a.css>`],
    ['link stylesheet, attribute names in capitals', 'html', `<LINK REL="STYLESHEET" HREF="https://${HOST}/a.css">`],
    ['link stylesheet with a space before the address', 'html', `<link rel="stylesheet" href=" https://${HOST}/a.css">`],
    ['link alternate stylesheet', 'html', `<link rel="alternate stylesheet" href="https://${HOST}/a.css">`],
    ['link preload', 'html', `<link rel="preload" as="font" href="https://${HOST}/f.woff2" crossorigin>`],
    ['link modulepreload', 'html', `<link rel="modulepreload" href="//${HOST}/m.mjs">`],
    ['link prefetch', 'html', `<link rel="prefetch" href="https://${HOST}/n.html">`],
    ['link preconnect', 'html', `<link rel="preconnect" href="https://${HOST}">`],
    ['link dns-prefetch', 'html', `<link rel="dns-prefetch" href="//${HOST}">`],
    ['link icon', 'html', `<link rel="icon" href="https://${HOST}/i.png">`],
    ['link shortcut icon', 'html', `<link rel="shortcut icon" href="//${HOST}/i.ico">`],
    ['link apple-touch-icon', 'html', `<link rel="apple-touch-icon" href="https://${HOST}/i.png">`],
    ['link mask-icon', 'html', `<link rel="mask-icon" href="https://${HOST}/i.svg">`],
    ['link manifest', 'html', `<link rel="manifest" href="https://${HOST}/m.webmanifest">`],
    ['link with an unknown rel', 'html', `<link rel="x-something" href="https://${HOST}/a">`],
    ['link without rel', 'html', `<link href="https://${HOST}/a">`],
    ['link preload with imagesrcset', 'html', `<link rel="preload" as="image" imagesrcset="//${HOST}/a.png 1x" href="hud-live.jpg">`],
    // frames, plugins, forms, scripts, beacons
    ['iframe src', 'html', `<iframe src="https://${HOST}/f"></iframe>`],
    ['iframe src protocol-relative', 'html', `<iframe src="//${HOST}/f"></iframe>`],
    ['iframe srcdoc with an image', 'html', `<iframe srcdoc="&lt;img src=&quot;https://${HOST}/x.png&quot;&gt;"></iframe>`],
    ['object data', 'html', `<object data="https://${HOST}/o.swf"></object>`],
    ['embed src', 'html', `<embed src="//${HOST}/e.swf">`],
    ['form action', 'html', `<form action="https://${HOST}/post" method="post"></form>`],
    ['form action protocol-relative', 'html', `<form method="post" action="//${HOST}/post"></form>`],
    ['button formaction', 'html', `<form><button formaction="https://${HOST}/post">go</button></form>`],
    ['input formaction', 'html', `<form><input type="submit" formaction="//${HOST}/post"></form>`],
    ['script src', 'html', `<script src="https://${HOST}/a.js"></script>`],
    ['script src, module, protocol-relative', 'html', `<script type="module" src="//${HOST}/a.mjs"></script>`],
    ['a ping', 'html', `<a href="/" ping="https://${HOST}/p">x</a>`],
    ['a ping with two addresses (second outside)', 'html', `<a href="/" ping="/ok https://${HOST}/p">x</a>`],
    ['base href', 'html', `<base href="https://${HOST}/">`],
    ['svg use href', 'html', `<svg><use href="//${HOST}/s.svg#a"></use></svg>`],
    ['svg use xlink:href', 'html', `<svg><use xlink:href="https://${HOST}/s.svg#a"></use></svg>`],
    ['svg image href', 'html', `<svg><image href="https://${HOST}/x.png"></image></svg>`],
    // CSS in the page
    ['style attribute url()', 'html', `<div style="background:url(//${HOST}/x.png)"></div>`],
    ['style attribute url() quoted', 'html', `<div style="background:url('https://${HOST}/x.png')"></div>`],
    ['style attribute url() in capitals', 'html', `<div style="background:URL(HTTPS://${HOST.toUpperCase()}/X.PNG)"></div>`],
    ['style attribute url() with a space and a line break inside', 'html', `<div style="background:url(  \n //${HOST}/x.png )"></div>`],
    ['style attribute url() with entities', 'html', `<div style="background:url(&#47;&#47;${HOST}/x.png)"></div>`],
    ['style attribute url() with a CSS escape (\\75rl)', 'html', `<div style="background:\\75rl(//${HOST}/x.png)"></div>`],
    ['style attribute image-set with a string', 'html', `<div style="background-image:image-set('//${HOST}/x.png' 1x)"></div>`],
    ['style block url()', 'html', `<style>.x{background:url("https://${HOST}/x.png")}</style>`],
    ['style block @import string', 'html', `<style>@import "//${HOST}/a.css";</style>`],
    ['style block @import url()', 'html', `<style>@import url(https://${HOST}/a.css);</style>`],
    ['style block @font-face src', 'html', `<style>@font-face{font-family:x;src:url(https://${HOST}/f.woff2) format("woff2")}</style>`],
    ['style block in capitals, with attributes', 'html', `<STYLE media="all">.x{background:url(//${HOST}/x.png)}</STYLE>`],
    // scripts in the page
    ['inline script fetch https', 'html', `<script>fetch('https://${HOST}/x');</script>`],
    ['inline script fetch protocol-relative', 'html', `<script>fetch("//${HOST}/x");</script>`],
    ['inline script fetch template literal', 'html', `<script>fetch(\`https://${HOST}/x\`);</script>`],
    ['inline script fetch with spaces and a line break', 'html', `<script>fetch (\n  ' \n //${HOST}/x');</script>`],
    ['inline script fetch in capitals', 'html', `<script>fetch('HTTPS://${HOST.toUpperCase()}/X');</script>`],
    ['inline script dynamic import', 'html', `<script>import('https://${HOST}/m.mjs');</script>`],
    ['inline script module import ... from', 'html', `<script type="module">import x from "//${HOST}/m.mjs";</script>`],
    ['inline script bare import', 'html', `<script type="module">import '//${HOST}/m.mjs';</script>`],
    ['inline script new WebSocket', 'html', `<script>new WebSocket('wss://${HOST}/s');</script>`],
    ['inline script sendBeacon', 'html', `<script>navigator.sendBeacon('//${HOST}/b', 'x');</script>`],
    ['inline script XMLHttpRequest open', 'html', `<script>var r = new XMLHttpRequest(); r.open('GET', '//${HOST}/x');</script>`],
    ['inline script EventSource', 'html', `<script>new EventSource('https://${HOST}/e');</script>`],
    ['inline script importScripts', 'html', `<script>importScripts('//${HOST}/w.js');</script>`],
    ['inline script Worker', 'html', `<script>new Worker('//${HOST}/w.js');</script>`],
    ['inline script image src assignment', 'html', `<script>var i = new Image(); i.src = '//${HOST}/p.gif';</script>`],
    ['inline script address with \\u escapes', 'html', `<script>fetch('\\u0068ttps://${HOST}/x');</script>`],
    ['inline script address with \\x escapes', 'html', `<script>fetch('\\x68ttps://${HOST}/x');</script>`],
    ['inline script address with a \\n inside the scheme', 'html', `<script>fetch('ht\\ntps://${HOST}/x');</script>`],
    ['inline script address split by spaces', 'html', `<script>fetch('h t t p s ://${HOST}/x');</script>`],
    ['importmap pointing outside', 'html', `<script type="importmap">{"imports":{"x":"https://${HOST}/x.mjs"}}</script>`],
    // the stylesheet
    ['stylesheet url()', 'css', `.x{background:url(https://${HOST}/x.png)}`],
    ['stylesheet url() protocol-relative, unquoted', 'css', `.x{background:url(//${HOST}/x.png)}`],
    ['stylesheet url() in capitals', 'css', `.x{background:URL("HTTPS://${HOST.toUpperCase()}/X.PNG")}`],
    ['stylesheet url() with a space and a line break', 'css', `.x{background:url(\n  //${HOST}/x.png  )}`],
    ['stylesheet url() with a CSS escape (\\75rl)', 'css', `.x{background:\\75rl(//${HOST}/x.png)}`],
    ['stylesheet url() with a hex-escaped colon', 'css', `.x{background:url("https\\3a //${HOST}/x.png")}`],
    ['stylesheet url() with a hex-escaped first letter (\\68ttps)', 'css', `.x{background:url("\\68ttps://${HOST}/x.png")}`],
    ['stylesheet @import string', 'css', `@import "//${HOST}/a.css";`],
    ['stylesheet @import single-quoted https', 'css', `@import 'https://${HOST}/a.css';`],
    ['stylesheet @import url()', 'css', `@import url(https://${HOST}/a.css);`],
    ['stylesheet @font-face src', 'css', `@font-face{font-family:x;src:url("https://${HOST}/f.woff2") format("woff2")}`],
    ['stylesheet cursor url()', 'css', `.x{cursor:url(//${HOST}/c.cur),auto}`],
    ['stylesheet image-set with a string', 'css', `.x{background-image:-webkit-image-set("//${HOST}/x.png" 1x, url(x.png) 2x)}`],
    ['stylesheet url() on the site\'s own absolute address', 'css', '.x{background:url(https://statfeed.gg/x.png)}'],
    // a script file the site serves
    ['script file fetch', 'js', `fetch('https://${HOST}/x');`],
    ['script file protocol-relative import', 'js', `import('//${HOST}/m.mjs');`],
    ['script file WebSocket', 'js', `const s = new WebSocket("wss://${HOST}/s");`],
    ['script file sendBeacon', 'js', `navigator.sendBeacon('//${HOST}/b');`],
    ['script file new WebSocket with ws:', 'js', `new WebSocket("ws://${HOST}/s");`],
    ['script file new WebSocket with a spaced scheme', 'js', `new WebSocket("w s s ://${HOST}/s");`],
    ['script file plain http: address', 'js', `fetch('http://${HOST}/x');`],
    ['script file ftp: address', 'js', `var u = "ftp://${HOST}/x";`],
    // the accident forms: what a person pastes without thinking (third-party snippets); each is refused
    ['analytics, classic snippet (address without scheme as a plain argument)', 'html', `<script>(function(i,s,o,g,r,a,m){i['GoogleAnalyticsObject']=r;i[r]=i[r]||function(){(i[r].q=i[r].q||[]).push(arguments)},i[r].l=1*new Date();a=s.createElement(o),m=s.getElementsByTagName(o)[0];a.async=1;a.src=g;m.parentNode.insertBefore(a,m)})(window,document,'script','//www.google-analytics.com/analytics.js','ga');</script>`],
    ['analytics, tag snippet (script src with scheme)', 'html', '<script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXX"></script>'],
    ['font service, link', 'html', '<link href="https://fonts.googleapis.com/css2?family=Inter&display=swap" rel="stylesheet">'],
    ['font service, preconnect only', 'html', '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'],
    ['font service, @import in a style block', 'html', "<style>@import url('https://fonts.googleapis.com/css2?family=Inter');</style>"],
    ['video embed', 'html', '<iframe width="560" height="315" src="https://www.youtube-nocookie.com/embed/xxxx" allowfullscreen></iframe>'],
    ['widget, address without scheme built into a tag', 'html', "<script>var s=document.createElement('script');s.src='//platform.twitter.com/widgets.js';document.head.appendChild(s);</script>"],
    ['widget, address without scheme through setAttribute', 'html', "<script>var s=document.createElement('script');s.setAttribute('src','//cdn.jsdelivr.net/npm/x@1/x.min.js');document.head.appendChild(s);</script>"],
    ['pixel, noscript image', 'html', '<noscript><img height="1" width="1" src="https://www.facebook.com/tr?id=1&ev=PageView&noscript=1"/></noscript>'],
    ['pixel, image built in script without scheme', 'html', "<script>(new Image()).src='//stats.example.test/p.gif?u='+encodeURIComponent(location.href);</script>"],
    ['pixel, image built in script, address in a variable', 'html', "<script>var u='//stats.example.test/p.gif';var i=new Image();i.src=u;</script>"],
    ['badge image from another site', 'html', '<img src="https://img.shields.io/badge/x-y-green" alt="badge">'],
    ['cdn library, script src without scheme', 'html', '<script src="//cdnjs.cloudflare.com/ajax/libs/x/1.0/x.min.js"></script>'],
    ['error handler fallback to a cdn', 'html', `<img src="hud-live.jpg" onerror="this.src='https://cdn.example.test/fallback.jpg'">`],
    ['beacon on unload', 'html', "<script>addEventListener('pagehide',function(){navigator.sendBeacon('https://stats.example.test/b')});</script>"],
    // an address without a protocol, as a text literal in any position of a script
    ['inline script location assignment, address without scheme', 'html', `<script>location="//${HOST}/"</script>`],
    ['inline script document.write with an image', 'html', `<script>document.write('<img src="//${HOST}/x.png">')</script>`],
    ['inline script setAttribute, address without scheme', 'html', `<script>el.setAttribute('src','//${HOST}/x.png')</script>`],
    ['inline script address with an escaped slash', 'html', `<script>fetch("/\\/${HOST}/x");</script>`],
    ['inline script comment before the string', 'html', `<script>fetch(/**/"//${HOST}/x");</script>`],
    ['importmap pointing outside without a scheme', 'html', `<script type="importmap">{"imports":{"x":"//${HOST}/m.js"}}</script>`],
    ['speculationrules pointing outside', 'html', `<script type="speculationrules">{"prefetch":[{"source":"list","urls":["//${HOST}/p"]}]}</script>`],
    // event handlers are scripts
    ['on* handler onerror with a pixel', 'html', `<img src="hud-live.jpg" onerror="new Image().src='//${HOST}/p'">`],
    ['on* handler onload on body', 'html', `<body onload="fetch('//${HOST}/p')">`],
    ['on* handler onerror with fetch https', 'html', `<img src="hud-live.jpg" onerror="fetch('https://${HOST}/p')">`],
    ['on* handler in capitals', 'html', `<img src="hud-live.jpg" ONERROR="fetch('https://${HOST}/p')">`],
    // url( in any attribute
    ['svg attribute url() fill', 'html', `<svg><rect fill="url(//${HOST}/p.svg#g)"/></svg>`],
    ['svg attribute url() filter', 'html', `<svg><rect filter="url(https://${HOST}/f.svg#f)"/></svg>`],
    ['svg attribute url() mask', 'html', `<svg><rect mask="url('//${HOST}/m.svg#m')"/></svg>`],
    // a repeated attribute: every occurrence is checked
    ['repeated attribute src, the outside one second', 'html', `<img src="hud-live.jpg" src="//${HOST}/x.png">`],
    ['repeated attribute src, the outside one first', 'html', `<img src="//${HOST}/x.png" src="hud-live.jpg">`],
    ['repeated attribute rel, stylesheet second', 'html', `<link rel="canonical" href="//${HOST}/a.css" rel="stylesheet">`],
    ['repeated attribute href on a link', 'html', `<link rel="stylesheet" href="statfeed.css" href="//${HOST}/a.css">`],
    // rel values that may be fetched
    ['link rel=next', 'html', `<link rel="next" href="https://${HOST}/p2">`],
    ['link rel=search', 'html', `<link rel="search" type="application/opensearchdescription+xml" href="https://${HOST}/osd.xml">`],
    // data: where it can fetch more
    ['data: stylesheet link with an @import inside', 'html', `<link rel="stylesheet" href="data:text/css,@import url(//${HOST}/a.css);">`],
    ['data: script src', 'html', `<script src="data:text/javascript,fetch('//${HOST}/x')"></script>`],
    ['data: iframe', 'html', `<iframe src="data:text/html,<img src=//${HOST}/x.png>"></iframe>`],
    ['data: object', 'html', `<object data="data:text/html,x"></object>`],
    ['data: form action', 'html', `<form action="data:text/html,x"></form>`],
    ['data: @import in a style block', 'html', `<style>@import url("data:text/css,@import url(//${HOST}/a.css);");</style>`],
    ['data: @import string in the stylesheet', 'css', `@import "data:text/css,@import url(//${HOST}/a.css);";`],
    // comments that end early, and raw text the page cannot hide a tag in
    ['<!--> closes the comment at once', 'html', `<!--><img src="//${HOST}/x.png">`],
    ['--!> closes a comment', 'html', `<!-- x --!><img src="//${HOST}/x.png">`],
    ['iframe body is raw text, so the tag after it is read', 'html', `<iframe><!--</iframe><img src="//${HOST}/x.png">`],
    ['xmp body is raw text, so the tag after it is read', 'html', `<xmp><textarea></xmp><img src="//${HOST}/x.png">`],
    ['meta refresh with a space as separator', 'html', `<meta http-equiv="refresh" content="0 https://${HOST}/">`],
    ['meta refresh with a url= decoy after the address', 'html', `<meta http-equiv="refresh" content="0;https://${HOST}/?a=1 url=obs.html">`],
    // the platform's plain-text files and a page that loads a script file
    ['_headers Link header with a preload', 'headers', `/*\n  Link: <https://${HOST}/a.css>; rel=preload; as=style`],
    ['_headers Link header, protocol-relative', 'headers', `/*\n  Link: <//${HOST}/a.js>; rel=modulepreload`],
    ['_headers Refresh header', 'headers', `/*\n  Refresh: 0; url=https://${HOST}/`],
    ['_headers Location header', 'headers', `/old\n  Location: //${HOST}/new`],
    ['_headers Content-Security-Policy report-uri', 'headers', `/*\n  Content-Security-Policy: default-src 'self'; report-uri https://${HOST}/r`],
    ['_redirects rule to another site', 'redirects', `/old https://${HOST}/new 301`],
    ['_redirects rule to a protocol-relative address', 'redirects', `/old //${HOST}/new 302`],
    ['script file loaded by a page (module src) names another origin', 'files', { page: '<script type="module" src="x.mjs"></script>', files: { 'x.mjs': `fetch('https://${HOST}/x');` } }],
    ['script file loaded by a page, in capitals and with a query', 'files', { page: '<SCRIPT SRC="/x.js?v=2"></SCRIPT>', files: { 'x.js': `new WebSocket('//${HOST}/s');` } }],
    ['script file loaded by a page imports a file that names another origin', 'files', { page: '<script type="module" src="x.mjs"></script>', files: { 'x.mjs': "import './sub/y.mjs';", 'sub/y.mjs': `import('//${HOST}/m.mjs');` } }],
    ['script file loaded by a page through modulepreload', 'files', { page: '<link rel="modulepreload" href="x.mjs">', files: { 'x.mjs': `navigator.sendBeacon('https://${HOST}/b');` } }],
    ['script file loaded by a page does not exist', 'files', { page: '<script src="gone.js"></script>', files: {} }],
    ['script file loaded by a page leaves the site folder', 'files', { page: '<script src="../outside.js"></script>', files: {} }],
    // the loading attributes that no other row names
    ['html manifest attribute', 'html', `<html manifest="//${HOST}/a.appcache"></html>`],
    ['object archive attribute', 'html', `<object archive="https://${HOST}/a.jar"></object>`],
    ['object codebase attribute', 'html', `<object codebase="https://${HOST}/"></object>`],
    ['img lowsrc attribute', 'html', `<img src="hud-live.jpg" lowsrc="//${HOST}/l.png">`],
    ['img dynsrc attribute', 'html', `<img src="hud-live.jpg" dynsrc="//${HOST}/l.avi">`],
    ['link rel=icon data: is fine but rel=stylesheet data: is not', 'html', '<link rel="icon stylesheet" href="data:text/css,a{}">'],
    // comments, and raw text
    ['<!---> closes the comment at once', 'html', `<!---><img src="//${HOST}/x.png">`],
    ['noembed body is raw text, so the tag after it is read', 'html', `<noembed><!--</noembed><img src="//${HOST}/x.png">`],
    ['noframes body is raw text, so the tag after it is read', 'html', `<noframes><!--</noframes><img src="//${HOST}/x.png">`],
    // an address without a dot (an intranet or local name) as the first argument of each call: only the call-anchored patterns see these
    ['dotless host: fetch', 'js', "fetch('//intranet/x');"],
    ['dotless host: dynamic import', 'js', "import('//intranet/m.mjs');"],
    ['dotless host: import ... from', 'js', "import x from '//intranet/m.mjs';"],
    ['dotless host: new WebSocket', 'js', "new WebSocket('//intranet/s');"],
    ['dotless host: sendBeacon', 'js', "navigator.sendBeacon('//intranet/b');"],
    ['dotless host: new EventSource', 'js', "new EventSource('//intranet/e');"],
    ['dotless host: importScripts', 'js', "importScripts('//intranet/w.js');"],
    ['dotless host: new Worker', 'js', "new Worker('//intranet/w.js');"],
    ['dotless host: new SharedWorker', 'js', "new SharedWorker('//intranet/w.js');"],
    ['dotless host: new Request', 'js', "new Request('//intranet/x');"],
    ['dotless host: XMLHttpRequest open', 'js', "r.open('GET', '//intranet/x');"],
    ['dotless host: image src assignment', 'js', "i.src = '//intranet/p.gif';"],
    ['dotless host: form action assignment', 'js', "f.action = '//intranet/post';"],
    // the other headers that name an address
    ['_headers Content-Location header', 'headers', `/x\n  Content-Location: https://${HOST}/y`],
    ['_headers Report-To header', 'headers', `/x\n  Report-To: {"group":"a","endpoints":[{"url":"https://${HOST}/r"}]}`],
    ['_headers Reporting-Endpoints header', 'headers', `/x\n  Reporting-Endpoints: main="https://${HOST}/r"`],  ];
  // KNOWN UNSEEN: a browser loads these (or reads the page differently) and this test does not see them. See the header.
  const KNOWN_UNSEEN = [
    ['svg style holds markup, not raw text', 'html', `<svg><style><img src="//${HOST}/x.png"></style></svg>`],
    ['svg title holds markup, not raw text', 'html', `<svg><title><img src="//${HOST}/x.png"></title></svg>`],
    ['svg textarea holds markup, not raw text', 'html', `<svg><textarea><img src="//${HOST}/x.png"></textarea></svg>`],
    ['svg script with entities in its text', 'html', `<svg><script>fetch(&quot;//${HOST}/x&quot;)</script></svg>`],
    ['svg style with entities in its text', 'html', `<svg><style>@import url(&#x68;ttps://${HOST}/a.css);</style></svg>`],
    ['css string holding /* hides the rest of the sheet (style block)', 'html', `<style>.a::after{content:"/*"}html{background:url(//${HOST}/x.png)}</style>`],
    ['css string holding /* hides the rest of the sheet (style attribute)', 'html', `<div style="content:'/*';background:url(//${HOST}/x.png)"></div>`],
    ['css string holding /* hides the rest of the sheet (stylesheet)', 'css', `.a::after{content:"/*"}html{background:url(//${HOST}/x.png)}`],
    ['css string with a line continuation', 'css', `.x{background:url("ht\\\ntps://${HOST}/x.png")}`],
    ['script identity escape inside the scheme', 'js', `fetch('htt\\ps://${HOST}/x');`],
    ['script string with a line continuation', 'js', `fetch('ht\\\ntps://${HOST}/x');`],
    ['script address with two escaped backslashes', 'js', `fetch('\\\\\\\\${HOST}/x');`],
    ['script address with a tab between the slashes', 'js', `fetch('/\\t/${HOST}/x');`],
    ['script address built by concatenation', 'js', `fetch('ht' + 'tps://${HOST}/x');`],
    ['script style.backgroundImage with url(//...)', 'html', `<script>el.style.backgroundImage="url(//${HOST}/x.png)"</script>`],
    ['script inside a script comment opener', 'html', `<script><!--<script></script>\nfetch("https://${HOST}/x")</script>`],
    ['</script followed by a no-break space is not a closing tag for the test', 'html', `<script>var a=1;</script\u{a0}>\nfetch("https://${HOST}/x")</script>`],
    ['SMIL set that points an image at another site', 'html', `<svg><image><set attributeName="href" to="//${HOST}/x.png"/></image></svg>`],
    ['an attribute whose quote is never closed', 'html', `<img src="//${HOST}/x.png`],
    ['a stylesheet file a page links, other than the site stylesheet, is not read', 'files', { page: '<link rel="stylesheet" href="sub/a.css">', files: { 'sub/a.css': `@import "//${HOST}/b.css";` } }],
  ];
  // KNOWN OVER-REFUSALS: not a load, and the test refuses it anyway (the site has none today; refusing is the safe side)
  const KNOWN_OVER_REFUSALS = [
    ['css @namespace with url(http://...)', 'css', '@namespace svg url(http://www.w3.org/2000/svg);'],
    ['a <template> body is read as live markup', 'html', `<template><img src="//${HOST}/x.png"></template>`],
    ['css url/**/( is read as url(', 'css', `.x{background:url/**/(//${HOST}/x.png)}`],
    ['a scheme address named in a script comment', 'html', `<script>// see https://${HOST}/docs for the details</script>`],
  ];
  // the forms the header says the test reads: each must be NAMED, whole, by at least one row of the table above
  const FORMS_READ = ['img src', 'srcset', 'poster', 'link stylesheet', 'link preload', 'link modulepreload', 'link prefetch', 'link preconnect', 'link dns-prefetch', 'link icon', 'link manifest',
    'link rel=next', 'link rel=search', 'iframe src', 'iframe srcdoc', 'object data', 'embed src', 'form action', 'formaction', 'script src', 'ping', 'base href', 'svg use',
    'svg image href', 'style attribute url()', 'svg attribute url()', 'style block @import', 'style block @font-face', 'stylesheet @import', 'stylesheet url()', 'meta refresh',
    'on* handler', 'repeated attribute', 'data: stylesheet link', 'data: script src', 'data: iframe', 'inline script fetch', 'inline script dynamic import', 'inline script new WebSocket',
    'inline script sendBeacon', 'inline script XMLHttpRequest', 'inline script EventSource', 'inline script importScripts', 'inline script Worker', 'script file loaded by a page',
    '_headers Link header', '_headers Refresh header', '_headers Location header', '_headers Content-Location header', '_headers Report-To header', '_headers Reporting-Endpoints header',
    '_headers Content-Security-Policy report-uri', '_redirects rule to another site', 'script file new WebSocket with ws:', 'script file plain http: address', 'script file ftp: address',
    'html manifest attribute', 'object archive attribute', 'object codebase attribute', 'img lowsrc attribute', 'img dynsrc attribute', 'body background attribute', 'link preload with imagesrcset',
    '<!--> closes the comment', '--!> closes a comment', '<!---> closes the comment', 'iframe body is raw text', 'xmp body is raw text', 'noembed body is raw text', 'noframes body is raw text',
    'dotless host: fetch', 'dotless host: dynamic import', 'dotless host: import ... from', 'dotless host: new WebSocket', 'dotless host: sendBeacon', 'dotless host: new EventSource',
    'dotless host: importScripts', 'dotless host: new Worker', 'dotless host: new SharedWorker', 'dotless host: new Request', 'dotless host: XMLHttpRequest open',
    'dotless host: image src assignment', 'inline script document.write', 'inline script setAttribute', 'inline script location assignment', 'importmap pointing outside', 'speculationrules pointing outside'];
  const ALLOWED = [ // forms that look like a reference to outside but are not a load; the page plus each of these must stay clean
    ['a href to another site', `<a href="https://${HOST}/page">x</a>`],
    ['a href protocol-relative', `<a href="//${HOST}/page">x</a>`],
    ['area href', `<map name="m"><area href="https://${HOST}/p" shape="rect" coords="0,0,1,1"></map>`],
    ['link rel=canonical', `<link rel="canonical" href="https://${HOST}/p">`],
    ['link rel=alternate hreflang', `<link rel="alternate" hreflang="de" href="https://${HOST}/de/p">`],
    ['og:image meta', `<meta property="og:image" content="https://${HOST}/og.png">`],
    ['twitter:image meta', `<meta name="twitter:image" content="https://${HOST}/og.png">`],
    ['JSON-LD block', `<script type="application/ld+json">{"@context":"https://schema.org","url":"https://${HOST}/"}</script>`],
    ['mailto link', '<a href="mailto:someone@example.test">mail</a>'],
    ['an address shown as text', `<p>Open <code>https://${HOST}/x</code> in a browser; <code>//${HOST}/x</code></p>`],
    ['an img inside a textarea', `<textarea><img src="https://${HOST}/x.png"></textarea>`],
    ['an example image tag shown as escaped text in pre/code', `<pre><code>&lt;img src="https://${HOST}/x.png"&gt;</code></pre>`],
    ['meta refresh to a relative page', '<meta http-equiv="refresh" content="0;url=obs.html">'],
    ['meta refresh with only a delay', '<meta http-equiv="refresh" content="30">'],
    ['an img inside an HTML comment', `<!-- <img src="https://${HOST}/x.png"> -->`],
    ['an address in a title', `<title>https://${HOST}/x</title>`],
    ['a data: image', '<img src="data:image/png;base64,AAAA">'],
    ['a relative path', '<img src="hud-live.jpg"><img src="/x.png"><img src="sub/x.png"><img src="x.png?u=https://a.test">'],
    ['a form that posts to the same site', '<form action="/post" method="post"></form><form method="dialog"></form>'],
    ['css url() to a relative path in a style attribute', '<div style="background:url(x.png)"></div>'],
    ['css url() inside a comment', '<style>/* url(//cdn.example.test/x.png) */ .x{color:red}</style>'],
    ['css url() to a data: address', '<div style="background:url(data:image/png;base64,AAAA)"></div>'],
    ['an xmlns attribute', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>'],
    ['a script that only navigates to a relative page', '<script>location.href = "obs.html";</script>'],
    ['an object literal with keys that end in ws: and http:', '<script>const o = { rows: 3, views: 2, http: 1, ws: 2 };</script>'],
    ['a comment right after a string', "<script>var a = 'x'; // note about a.b usage\nvar c = 'y' // another\n</script>"],
    ['a data: icon link', '<link rel="icon" href="data:image/svg+xml,<svg xmlns=%27http://www.w3.org/2000/svg%27/>">'],
    ['a data: video poster and image srcset', '<video poster="data:image/png;base64,AAAA"></video><img src="hud-live.jpg" srcset="data:image/png;base64,AAAA 2x">'],
    ['a data: font in a style block', '<style>@font-face{font-family:x;src:url(data:font/woff2;base64,AAAA) format("woff2")}</style>'],
    ['an on* word that is not an attribute of the tag', '<p data-one="https://cdn.example.test/x">text</p>'],
    ['rel values that do not load', '<link rel="author license help prev bookmark me tag external" href="https://cdn.example.test/x">'],
    ['more rel values that do not load', '<link rel="nofollow noopener noreferrer opener privacy-policy terms-of-service" href="https://cdn.example.test/x">'],
    ['data: where it can only be an image or media', '<audio src="data:audio/wav;base64,AAAA"></audio><video><source src="data:video/mp4;base64,AAAA"><track src="data:text/vtt,x"></video><input type="image" src="data:image/png;base64,AAAA"><svg><image href="data:image/png;base64,AAAA"/></svg><table background="data:image/png;base64,AAAA"></table>'],
    ['a comment that ends the ordinary way', '<!-- <img src="//cdn.example.test/x.png"> --><p>after</p>'],
    ['_headers: a Content-Security-Policy that only restricts', "/x\n  Content-Security-Policy: frame-src 'self' https://cdn.example.test", 'headers'],
    ['_headers: a comment that names an address', '# see https://cdn.example.test/docs\n/x\n  X-Frame-Options: DENY', 'headers'],
    ['_redirects: a rewrite inside the site, and a comment that names an address', '# https://cdn.example.test/docs\n/a /b 301', 'redirects'],
    ['a script FILE a page loads that stays inside the site', { page: '<script type="module" src="x.mjs"></script>', files: { 'x.mjs': "import './y.mjs'; const rows = 3;", 'y.mjs': 'export const ws = 1;' } }, 'files'],
    ['a script with only a relative fetch', "fetch('latest.json'); fetch('/live/latest.json');", 'js'],
    ['a js object with rows: and views:', 'const o = { rows: 3, views: 2 };', 'js'],
  ];
  // what a row plants: html = text before </body> of the real home page; css = after the real stylesheet; js = a script text on its own;
  // headers / redirects = after the real files; files = { page, files: { path: text } } written to a temporary folder (a page that loads
  // a script file, and the file beside it)
  const plant = (kind, text) => {
    if (kind === 'html') return inspectHtml(HOME.replace('</body>', `${text}</body>`)).problems;
    if (kind === 'css') return cssRefs(`${readFileSync(join(SITE, 'statfeed.css'), 'utf8')}\n${text}`).filter(isOtherOrigin).map((v) => `css ${shown(v)}`);
    if (kind === 'js') return jsOrigins(text);
    if (kind === 'headers') return headersProblems(`${readFileSync(join(SITE, '_headers'), 'utf8')}\n${text}`);
    if (kind === 'redirects') return redirectsProblems(`${readFileSync(join(SITE, '_redirects'), 'utf8')}\n${text}`);
    assert.equal(kind, 'files', `unknown kind of row: ${kind}`);
    const dir = mk('statfeed-site-files-');
    for (const [rel, body] of Object.entries(text.files)) { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), body); }
    return scriptFilesOf(dir, 'index.html', text.page).problems;
  };
  const textOf = (text) => shown(typeof text === 'string' ? text : JSON.stringify(text));
  assert.deepEqual(inspectHtml(HOME).problems, [], 'the home page itself is clean before it is adulterated');

  // Table 1 — REFUSES: each row is refused by the test. A row that passes is a hole.
  const verdicts = [];
  for (const [name, kind, text] of MUTATIONS) {
    const problems = plant(kind, text);
    assert.ok(problems.length > 0, `the test let through: ${name}  (${kind}: ${textOf(text)})`);
    verdicts.push([name, kind, problems[0]]);
  }
  // Table 2 — KNOWN UNSEEN: each row is something a browser loads (or reads differently from this test) and the test does NOT see. The suite
  // asserts that it passes today. When a later change makes the test see one, its row breaks here: move it to the table above.
  for (const [name, kind, text] of KNOWN_UNSEEN) {
    assert.deepEqual(plant(kind, text), [], `a form the test did not see is now seen: ${name}; move its row from KNOWN_UNSEEN to MUTATIONS`);
  }
  // Table 3 — NOT A LOAD: what looks like a reference to outside and is not, or is only a click. The test must leave each alone.
  for (const [name, text, kind = 'html'] of ALLOWED) assert.deepEqual(plant(kind, text), [], `the test refused something that is not a load: ${name}`);
  // and the one thing the other way round that is known: the test refuses what is not a load here (the site has none)
  for (const [name, kind, text] of KNOWN_OVER_REFUSALS) assert.ok(plant(kind, text).length > 0, `a known over-refusal is no longer refused: ${name}; remove its row from KNOWN_OVER_REFUSALS`);
  if (process.env.STATFEED_PRINT_MUTATION_TABLE) {
    for (const [name, kind, first] of verdicts) console.log(`| ${name} | ${kind} | ${first.replace(/\|/g, '\\|')} |`);
    for (const [name, kind, text] of KNOWN_UNSEEN) console.log(`| U | ${name} | ${kind} | ${textOf(text).replace(/\|/g, '\\|')} |`);
  }
  // Every form the header says the test reads has a row that names it, WHOLE (a row about "link prefetch" does not stand for `fetch`,
  // and "@import" is not `import`).
  const wholeName = (form) => new RegExp(`(?<![\\w@-])${form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w@-])`);
  for (const form of FORMS_READ) assert.ok(MUTATIONS.some(([n]) => wholeName(form).test(n)), `no mutation row names the form "${form}"`);
}

// 11. THE FOLDER THAT GETS UPLOADED. The site folder holds sources next to what it serves; `--deploy` assembles a
// separate folder from an allowlist and the deploy command uploads that one. A source that falls into it is a published source.
{
  const D = await import('./deploy-out.mjs');
  const F = await import('./gate-fence.mjs');
  const tree = (dir, base = dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tree(join(dir, e.name), base) : [join(dir, e.name).slice(base.length + 1)]));
  const SOURCES = ['build.mjs', 'build.test.mjs', 'tape-locks.mjs', 'tape-gate.mjs', 'gate-fence.mjs', 'canary.mjs', 'canary-lib.mjs', 'deploy-out.mjs'];

  // 11a. THE REAL BUILD: run `--deploy` over a fake bundle and read the tree it wrote.
  const outReal = mk('statfeed-site-out-real-');
  const distOut = mk('statfeed-site-dist-out-');
  mkdirSync(join(distOut, 'assets'));
  writeFileSync(join(distOut, 'index.html'), '<script type="module" src="/assets/FAKE-out.js"></script>\n');
  writeFileSync(join(distOut, 'assets', 'FAKE-out.js'), '');
  const liveOut = mk('statfeed-site-live-out-');
  const tapeOut = tapeAt(5);
  escreverFitaBoa(liveOut, tapeOut);
  const real = spawnChecked(process.execPath, [join(SITE, 'build.mjs'), '--deploy'], {
    encoding: 'utf8',
    env: { ...process.env, STATFEED_WEB_DIST: distOut, STATFEED_WEB_DIST_TESTE: '1', STATFEED_SITE_LIVE_DIR: liveOut, STATFEED_SITE_OUT: outReal },
  });
  assert.equal(real.status, 0, `--deploy must assemble the folder:\n${real.stderr}`);
  assert.ok(real.stdout.includes(D.DEPLOY_COMMAND), '--deploy prints the exact command that uploads the allowlist folder');
  assert.match(D.DEPLOY_COMMAND, /pages deploy dist\/site /, 'and that command uploads dist/site, never site/');
  assert.match(D.DEPLOY_COMMAND, /--no-install/);
  assert.ok(!D.DEPLOY_COMMAND.includes('@latest'));
  // (that tools folder is not part of the public export, where this check has nothing to read)
  if (existsSync(join(SITE, '..', D.DEPLOY_TOOLS_REL, 'package.json'))) {
    assert.equal(JSON.parse(readFileSync(join(SITE, '..', D.DEPLOY_TOOLS_REL, 'package.json'), 'utf8')).devDependencies.wrangler, D.WRANGLER_VERSION, 'the tools folder pins the exact wrangler version the command is written for');
  }
  const files = tree(outReal);
  assert.deepEqual(D.deployDirProblems(outReal), [], 'the assembled folder passes its own independent check');
  assert.deepEqual(files.filter((f) => /\.mjs$/.test(f) || /\.test\./.test(f) || f.split('/').includes('src') || f.startsWith('.')), [],
    'no build/test/source file (.mjs, *.test.*, src/) is in the folder that gets uploaded');
  for (const src of SOURCES) assert.ok(!files.includes(src), `${src} must not be uploaded`);
  for (const l of LANGS) for (const page of PAGES) assert.ok(files.includes(l.folder ? `${l.folder}/${page}` : page), `${l.code}/${page} is uploaded`);
  for (const f of ['live-preview.html', 'statfeed.css', 'latest.json', 'robots.txt', 'sitemap.xml', 'llms.txt', '_headers', '_redirects', '_routes.json', '_worker.js', 'live/latest.json', `live/${tapeOut}`, 'app/index.html']) {
    assert.ok(files.includes(f), `${f} is uploaded`);
  }
  // exactly the root names of the allowlist, the language folders, live/ and app/: nothing else
  const rootNames = new Set(files.map((f) => f.split('/')[0]));
  const allowedRoot = new Set([...D.SERVED_ROOT_FILES, '_worker.js', 'live', 'app', 'live-preview.html', ...PAGES, ...LANGS.filter((l) => l.folder).map((l) => l.folder)]);
  for (const n of rootNames) assert.ok(allowedRoot.has(n) || D.MEDIA_EXT.test(n), `unexpected root entry in the upload: ${n}`);
  // every media file uploaded is named by a page (and every media file a page names is there)
  const html = files.filter((f) => /\.(?:html|css)$/.test(f)).map((f) => readFileSync(join(outReal, f), 'utf8')).join('\n');
  for (const n of rootNames) if (D.MEDIA_EXT.test(n)) assert.ok(html.includes(n), `${n} is uploaded but no page names it`);
  assert.ok(!existsSync(join(SITE, 'statfeed-final-score.png')), 'the orphan capture is gone');
  // the edge program is one self-contained module that does what the gate does
  const worker = readFileSync(join(outReal, '_worker.js'), 'utf8');
  assert.doesNotMatch(worker, /^\s*import\s/m, '_worker.js imports nothing');
  assert.equal(await F.gateFenceError(outReal, outReal, { bundled: true }), null, 'the bundled worker passes the gate fence (behavior, not text)');
  // it is the same age rule as the source (one number, not two)
  assert.match(worker, new RegExp(`const RETENTION_DAYS = ${String(90)};`));

  // 11b. A failed build leaves NO folder to upload (the deploy command is chained with &&, and this is the second lock)
  const outFail = mk('statfeed-site-out-fail-');
  writeFileSync(join(outFail, 'stale.html'), '<p>from an earlier run</p>');
  const failed = spawnChecked(process.execPath, [join(SITE, 'build.mjs'), '--deploy'], {
    encoding: 'utf8',
    env: { ...process.env, STATFEED_WEB_DIST: join(outFail, 'no-such-bundle'), STATFEED_WEB_DIST_TESTE: '1', STATFEED_SITE_LIVE_DIR: liveVazia, STATFEED_SITE_OUT: outFail },
  });
  assert.equal(failed.status, 1, 'a --deploy without a bundle fails');
  assert.ok(!existsSync(outFail), 'and the folder of an earlier run is gone, so nothing stale can be uploaded');

  // 11c. THE ALLOWLIST, with sources planted in the site folder: none of them travels
  // The fake site sits one level down inside its own throwaway parent: 11e asks the builder to wipe "the folder above the site", and that
  // must never be the system temp folder if the guard under test is ever broken.
  const fakeParent = mk('statfeed-site-src-parent-');
  const fakeSite = join(fakeParent, 'site');
  mkdirSync(fakeSite);
  const w = (rel, text = 'x') => { mkdirSync(dirname(join(fakeSite, rel)), { recursive: true }); writeFileSync(join(fakeSite, rel), text); };
  for (const f of ['_worker.js', 'tape-gate.mjs', 'tape-locks.mjs']) w(f, readFileSync(join(SITE, f), 'utf8'));
  for (const f of SOURCES.filter((n) => !['tape-gate.mjs', 'tape-locks.mjs'].includes(n))) w(f, 'export {};');
  w('index.html', '<img src="used.jpg">'); w('statfeed.css', 'a{}'); w('used.jpg'); w('orphan.png'); w('orphan.mp4'); w('notes.md'); w('.env', 'SECRET=1');
  w('src/i18n/en.mjs', 'export default {};'); w('src/templates/index.html'); w('package.json', '{}'); w('latest.json', '{}'); w('_headers'); w('_redirects'); w('_routes.json', F.ROUTES_TEXT);
  w('app/index.html'); w('live/latest.json', '{"fita":null}'); w('live/secret.ndjson', 'private'); w('live/notes.txt');
  const liveFake = join(fakeSite, 'live');
  const outFake = join(mk('statfeed-site-out-fake-'), 'o');
  const built = D.buildDeployDir({ siteDir: fakeSite, outDir: outFake, testFolder: true, folders: [''], pages: ['index.html'], enOnlyPages: [], liveDir: liveFake, tapes: [], appDir: join(fakeSite, 'app') });
  assert.deepEqual(tree(outFake).sort(), ['_headers', '_redirects', '_routes.json', '_worker.js', 'app/index.html', 'index.html', 'latest.json', 'live/latest.json', 'statfeed.css', 'used.jpg'],
    'only the allowlist is copied: no source, no tooling, no orphan media, no unlisted recording, no hidden file');
  assert.deepEqual(built.skippedMedia, ['orphan.mp4', 'orphan.png']);
  assert.deepEqual(D.deployDirProblems(outFake), []);

  // 11d. The independent check, one plant per kind: each is refused. A row that passes is a hole.
  const plantInOut = (rel, text = 'x') => {
    const d = join(mk('statfeed-site-out-plant-'), 'o');
    cpSync(outFake, d, { recursive: true });
    mkdirSync(dirname(join(d, rel)), { recursive: true });
    writeFileSync(join(d, rel), text);
    return D.deployDirProblems(d);
  };
  for (const rel of ['build.mjs', 'build.test.mjs', 'tape-locks.mjs', 'canary.mjs', 'src/i18n/en.mjs', 'pt-br/build.mjs', 'x/y/z.test.mjs', 'notes.md', 'package.json', 'foo.ts', '.env', '.git/config', 'tape.json', 'run.ps1', 'x.js', 'x.js.map', 'live/other.txt', 'live/sub/session-1.ndjson', 'live/session-1.ndjson.bak', 'live/session-abc.ndjson']) {
    assert.ok(plantInOut(rel).length > 0, `a ${rel} in the upload must be refused`);
  }
  assert.ok(plantInOut('_worker.js', "import { x } from './tape-gate.mjs';\n").length > 0, 'a _worker.js that imports is refused');
  assert.ok(plantInOut('deep/_worker.js').length > 0, 'a _worker.js outside the root is refused');
  assert.deepEqual(plantInOut('live/session-123.ndjson'), [], 'a recording by its recorder name is allowed in live/ (the locks judge it elsewhere)');
  assert.deepEqual(plantInOut('hud.jpg'), [], 'media is allowed');
  assert.deepEqual(plantInOut('app/assets/index-abc.js'), [], 'the HUD bundle (app/): a hashed script of the web build is allowed');
  // `app/` is a copy of the web build's output folder, and it is checked like the rest: only what that build produces may be in it
  for (const rel of ['app/secret.ndjson', 'app/live/session-1.ndjson', 'app/assets/index-abc.js.map', 'app/notes.txt', 'app/robots.txt', 'app/favicon.ico', 'app/assets/x.mjs', 'app/assets/x.json', 'app/assets/x.png',
    'app/assets/sub/x.js', 'app/sub/index.html', 'app/index.html.bak', 'app/.env', 'app/assets/.hidden.js', 'app/x.js', 'app/assets/x.js.map', 'app/assets/x.woff2.map']) {
    assert.ok(plantInOut(rel).some((p) => p.includes(rel)), `a ${rel} in app/ must be refused (it is not something the web build produces)`);
  }
  for (const rel of ['app/index.html', 'app/assets/index-abc.js', 'app/assets/a-b_c.css', 'app/assets/rajdhani-latin-500-normal-BPH8g_s8.woff2', 'app/assets/rajdhani-latin-500-normal-DfvNI-Td.woff']) {
    assert.deepEqual(plantInOut(rel), [], `${rel}: what the web build produces is allowed in app/`);
  }
  assert.ok(D.deployDirProblems(join(outFake, 'no-such-folder')).length > 0, 'a missing folder is a problem, not a pass');

  // 11e. THE FOLDER IT IS ALLOWED TO WIPE: never the site folder, never the repository, never a stranger
  const base = { siteDir: fakeSite, folders: [''], pages: ['index.html'], enOnlyPages: [], liveDir: liveFake, tapes: [], appDir: null };
  for (const [why, outDir, testFolder] of [['the site folder itself', fakeSite, true], ['the folder above the site', join(fakeSite, '..'), true], ['a folder inside the site', join(fakeSite, 'live'), true], ['a stranger without the test opt-in', join(mk('statfeed-site-out-stranger-'), 'o'), false]]) {
    assert.throws(() => D.buildDeployDir({ ...base, outDir, testFolder }), D.DeployOutError, `must refuse to wipe ${why}`);
  }
  assert.ok(existsSync(join(fakeSite, 'index.html')) && existsSync(join(fakeSite, 'live', 'latest.json')), 'and refusing wiped nothing');

  // 11f. The generator of _worker.js fails loudly when its sources change shape (a silent half-bundle would open /live/)
  const srcWorker = readFileSync(join(SITE, '_worker.js'), 'utf8');
  const srcGate = readFileSync(join(SITE, 'tape-gate.mjs'), 'utf8');
  const srcLocks = readFileSync(join(SITE, 'tape-locks.mjs'), 'utf8');
  assert.doesNotThrow(() => D.bundleWorker({ worker: srcWorker, gate: srcGate, locks: srcLocks }));
  assert.throws(() => D.bundleWorker({ worker: srcWorker, gate: srcGate, locks: srcLocks.replace('export const RETENTION_DAYS', 'export const RETENTION') }), D.DeployOutError);
  assert.throws(() => D.bundleWorker({ worker: srcWorker, gate: srcGate.replace("import { tapeAge } from './tape-locks.mjs';", "import { tapeAge, x } from './tape-locks.mjs';"), locks: srcLocks }), D.DeployOutError);
  assert.throws(() => D.bundleWorker({ worker: srcWorker.replace("import { liveGate } from './tape-gate.mjs';", ''), gate: srcGate, locks: srcLocks }), D.DeployOutError);

  // 11k. THE FOLDER A FAILED `--deploy` REMOVES. The error path used to remove the output folder WITHOUT the guard the success path had: with
  // `STATFEED_SITE_OUT=site` (the seam the error message itself tells you to switch on) any failing `--deploy` wiped `site/`, and the
  // recording in `site/live/` with it, because the error path skipped the guard. Now ONE guard (`assertWipable`) stands before every removal.
  // SAFETY OF THIS TEST: it never aims at this checkout. It builds a throwaway repository in the system temp folder (a copy of the build's
  // own files, so the guard that runs is the one in this checkout), puts synthetic sentinels where a bad wipe would hit (the recordings'
  // folder, the production data folder, a source) and points the output at every place the guard must forbid. A broken guard can only
  // hurt that copy.
  {
    const D = await import('./deploy-out.mjs');
    const makeFakeRepo = () => {
      const root = realpathSync(mk('statfeed-site-guard-'));
      const repo = join(root, 'repo');
      const site = join(repo, 'site');
      mkdirSync(site, { recursive: true });
      for (const f of ['build.mjs', 'deploy-out.mjs', 'gate-fence.mjs', 'tape-locks.mjs', 'tape-gate.mjs', '_worker.js', '_headers', '_redirects', '_routes.json']) cpSync(join(SITE, f), join(site, f));
      cpSync(join(SITE, 'src'), join(site, 'src'), { recursive: true });
      writeFileSync(join(repo, 'package.json'), '{"name":"fake","version":"0.0.0"}\n');
      mkdirSync(join(site, 'live'));
      writeFileSync(join(site, 'live', 'sentinel.txt'), 'sentinel: the recordings folder\n');
      mkdirSync(join(repo, 'data'));
      writeFileSync(join(repo, 'data', 'sentinel.txt'), 'sentinel: the production data\n');
      return { root, repo, site };
    };
    const { root, repo, site } = makeFakeRepo();
    assert.ok(realpathSync(root).startsWith(realpathSync(tmpdir())) && root !== realpathSync(SITE), 'the throwaway repository is inside the system temp folder and is not this checkout');
    const emptyLive = mk('statfeed-site-guard-live-');
    const intact = (why) => {
      assert.equal(readFileSync(join(site, 'live', 'sentinel.txt'), 'utf8'), 'sentinel: the recordings folder\n', `${why}: the recordings folder lost its sentinel`);
      assert.equal(readFileSync(join(repo, 'data', 'sentinel.txt'), 'utf8'), 'sentinel: the production data\n', `${why}: the data folder lost its sentinel`);
      for (const f of ['build.mjs', 'deploy-out.mjs', 'tape-locks.mjs']) assert.ok(existsSync(join(site, f)), `${why}: site/${f} is gone`);
      assert.ok(existsSync(join(repo, 'package.json')), `${why}: package.json is gone`);
    };
    // a --deploy that FAILS (no HUD bundle), so the error path runs
    const failingDeploy = (outEnv) => {
      const env = { ...process.env, STATFEED_WEB_DIST_TESTE: '1', STATFEED_WEB_DIST: join(repo, 'no-such-bundle'), STATFEED_SITE_LIVE_DIR: emptyLive };
      delete env.STATFEED_SITE_OUT;
      if (outEnv !== undefined) env.STATFEED_SITE_OUT = outEnv;
      return spawnChecked(process.execPath, [join(site, 'build.mjs'), '--deploy'], { encoding: 'utf8', cwd: repo, env });
    };
    symlinkSync(site, join(root, 'link-to-site'));
    for (const [why, out] of [
      ['the site folder, relative', 'site'], ['the site folder', site], ['the repository, relative', '.'], ['the repository', repo], ['the folder above the repository, relative', '..'],
      ['the folder above the repository', root], ['the production data folder', join(repo, 'data')], ['the recordings folder', join(site, 'live')],
      ['a symlink to the site folder', join(root, 'link-to-site')], ['a new folder inside the site folder', join(site, 'dist')], ['a folder inside the repository', join(repo, 'elsewhere')],
      ['the default place, with the seam switched on (a test folder may not be inside the repository)', join(repo, 'dist', 'site')],
    ]) {
      const r = failingDeploy(out);
      assert.equal(r.status, 1, `${why}: a failing --deploy exits 1\n${r.stderr}`);
      assert.match(r.stderr, /nothing was removed/, `${why}: the build says the guard refused to remove`);
      intact(why);
    }
    assert.ok(lstatSync(join(root, 'link-to-site')).isSymbolicLink() && existsSync(join(site, 'build.mjs')), 'the symlink and what it leads to are still there');
    // and the guard is not simply refusing everything: a stale folder in a place it allows is still removed by a failing --deploy
    const okOut = join(mk('statfeed-site-guard-out-'), 'o');
    mkdirSync(okOut);
    writeFileSync(join(okOut, 'stale.html'), 'from an earlier run\n');
    const removedTestFolder = failingDeploy(okOut);
    assert.equal(removedTestFolder.status, 1);
    assert.ok(!existsSync(okOut), 'a stale test folder inside the temp folder is removed by a failing --deploy');
    intact('the allowed test folder');
    mkdirSync(join(repo, 'dist', 'site'), { recursive: true });
    writeFileSync(join(repo, 'dist', 'site', 'stale.html'), 'from an earlier run\n');
    const removedDefault = failingDeploy(undefined);
    assert.equal(removedDefault.status, 1);
    assert.ok(!existsSync(join(repo, 'dist', 'site')), 'the default folder <repo>/dist/site is removed by a failing --deploy');
    assert.match(removedDefault.stderr, /refusing to deploy without the pinned wrangler/, 'a real (default-folder) deploy of a checkout without the tools folder is refused for that too');
    intact('the default folder');

    // the guard itself, pure (it removes nothing, so these cannot hurt)
    const { root: root2, repo: repo2, site: site2 } = makeFakeRepo();
    const fresh = join(mk('statfeed-site-guard-fresh-'), 'o');
    const tmp = realpathSync(tmpdir());
    const forbidden = [
      [site2, {}], [repo2, {}], [root2, {}], [join(site2, 'live'), {}], [join(repo2, 'data'), {}], [join(repo2, 'dist'), {}], [join(repo2, 'dist', 'site', 'x'), {}], [join(repo2, 'elsewhere'), {}], [join(root2, 'x', 'dist', 'site'), {}],
      [site2, { testFolder: true }], [repo2, { testFolder: true }], [root2, { testFolder: true }], [join(repo2, 'data'), { testFolder: true }], [join(repo2, 'dist', 'site'), { testFolder: true }],
      [tmp, { testFolder: true }], ['/', { testFolder: true }], [homedir(), { testFolder: true }], [join(homedir(), 'x'), { testFolder: true }],
      [fresh, { testFolder: true, protect: [fresh] }], [join(fresh, 'inner'), { testFolder: true, protect: [fresh] }], [dirname(fresh), { testFolder: true, protect: [fresh] }],
    ];
    for (const [out, opts] of forbidden) assert.throws(() => D.assertWipable(out, site2, opts), D.DeployOutError, `must refuse ${out} ${JSON.stringify(opts)}`);
    symlinkSync(site2, join(root2, 'link'));
    for (const opts of [{}, { testFolder: true }]) assert.throws(() => D.assertWipable(join(root2, 'link'), site2, opts), D.DeployOutError, `must refuse a symlink to the site folder ${JSON.stringify(opts)}`);
    assert.throws(() => D.assertWipable(join(root2, 'link', 'new'), site2, { testFolder: true }), D.DeployOutError, 'a folder that does not exist yet, under a symlink into the site folder');
    D.assertWipable(fresh, site2, { testFolder: true });
    D.assertWipable(join(repo2, 'dist', 'site'), site2, {});
    assert.throws(() => D.removeDeployDir(site2, site2, {}), D.DeployOutError);
    assert.ok(existsSync(join(site2, 'build.mjs')), 'removeDeployDir refused and removed nothing');
  }

  // 11l. THE PINNED WRANGLER. The deploy command is `npx --no-install --prefix deploy-tools wrangler …`: with the tools folder missing or not
  // installed, `--no-install` does not stop npx from running a wrangler of ANOTHER version found elsewhere on the machine (it runs with the
  // hosting account's token). `--deploy` refuses unless the pinned version is installed there. The command text does not change.
  {
    const D = await import('./deploy-out.mjs');
    const dist = mk('statfeed-site-tools-dist-');
    mkdirSync(join(dist, 'assets'));
    writeFileSync(join(dist, 'index.html'), '<script type="module" src="/assets/FAKE-tools.js"></script>\n');
    writeFileSync(join(dist, 'assets', 'FAKE-tools.js'), '');
    // an EMPTY recordings folder: the last build of this file must leave the tracked derived pages in their zero state (live-preview.html names a
    // recording only when the build saw one), so no fixture recording may be the last thing the build reads
    const liveTools = mk('statfeed-site-tools-live-');
    const tools = ({ pin = D.WRANGLER_VERSION, installed = D.WRANGLER_VERSION, node_modules = true, bin = true, pkg = true, lock = false } = {}) => {
      const dir = mk('statfeed-site-tools-');
      if (pkg) writeFileSync(join(dir, 'package.json'), JSON.stringify({ private: true, devDependencies: { wrangler: pin } }));
      if (lock) writeFileSync(join(dir, 'package-lock.json'), '{}');
      if (node_modules) {
        mkdirSync(join(dir, 'node_modules', 'wrangler'), { recursive: true });
        writeFileSync(join(dir, 'node_modules', 'wrangler', 'package.json'), JSON.stringify({ name: 'wrangler', version: installed }));
        if (bin) { mkdirSync(join(dir, 'node_modules', '.bin'), { recursive: true }); writeFileSync(join(dir, 'node_modules', '.bin', 'wrangler'), '#!/bin/sh\n'); }
      }
      return dir;
    };
    const deployWith = (dir, extra = {}) => {
      const out = join(mk('statfeed-site-tools-out-'), 'o');
      const r = spawnChecked(process.execPath, [join(SITE, 'build.mjs'), '--deploy'], {
        encoding: 'utf8',
        env: { ...process.env, STATFEED_WEB_DIST: dist, STATFEED_WEB_DIST_TESTE: '1', STATFEED_SITE_LIVE_DIR: liveTools, STATFEED_SITE_OUT: out, STATFEED_DEPLOY_TOOLS_DIR: dir, ...extra },
      });
      return { r, out };
    };
    const good = deployWith(tools());
    assert.equal(good.r.status, 0, `the pinned wrangler, installed: --deploy goes on\n${good.r.stderr}`);
    assert.ok(good.r.stdout.includes(D.DEPLOY_COMMAND) && existsSync(join(good.out, '_worker.js')), 'and prints the unchanged command and leaves the folder');
    assert.equal(D.DEPLOY_COMMAND, 'npx --no-install --prefix deploy-tools wrangler pages deploy dist/site --project-name statfeed --branch master', 'the command text is what the permission rules of the repository match');
    // the messages name the pin: the expected text takes it from WRANGLER_VERSION (the fixture follows the pin, the check stays the same)
    const pinRe = D.WRANGLER_VERSION.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const [why, dir, expectMessage] of [
      ['no tools folder at all', join(mk('statfeed-site-tools-none-'), 'nope'), /package\.json is missing/],
      ['the folder has no package.json', tools({ pkg: false, node_modules: false }), /package\.json is missing/],
      ['wrangler is not installed', tools({ node_modules: false }), /wrangler is not installed/],
      ['another version is installed', tools({ installed: '4.100.0' }), new RegExp(`is "4\\.100\\.0", the pin is "${pinRe}"`)],
      ['the installed package has no version', tools({ installed: null }), /is null, the pin is/],
      ['the pin is a range', tools({ pin: '^4.125.0', installed: '4.125.0' }), /exact version/],
      ['the pin is not the one this build is written for', tools({ pin: '4.100.0', installed: '4.100.0' }), new RegExp(`pins wrangler 4\\.100\\.0, but this build is written for ${pinRe}`)],
      ['the bin link is missing', tools({ bin: false }), /\.bin[\\/]wrangler is missing/],
    ]) {
      const { r, out } = deployWith(dir);
      assert.equal(r.status, 1, `${why}: --deploy refuses (exit 1)`);
      assert.match(r.stderr, /refusing to deploy without the pinned wrangler/, `${why}: the refusal says what it is`);
      assert.match(r.stderr, expectMessage, `${why}: and why`);
      assert.ok(!existsSync(out), `${why}: no folder to upload is left behind`);
    }
    // the seam is for tests only, like the others
    const stray = spawnChecked(process.execPath, [join(SITE, 'build.mjs'), '--deploy'], { encoding: 'utf8', env: { ...process.env, STATFEED_DEPLOY_TOOLS_DIR: tools(), STATFEED_WEB_DIST_TESTE: '' } });
    assert.equal(stray.status, 1);
    assert.match(stray.stderr, /STATFEED_DEPLOY_TOOLS_DIR/, 'the seam without the test opt-in is refused');
    // the check itself, pure
    assert.deepEqual(D.wranglerProblems(tools()), []);
    assert.equal(D.wranglerProblems(tools({ installed: '9.9.9' })).length, 1);
    assert.ok(D.wranglerProblems(join(mk('statfeed-site-tools-none2-'), 'x')).length === 1, 'a missing folder is one clear problem');
    // the install command a refusal hands over: never with the packages' install scripts, and `npm ci` once the folder has its lockfile
    assert.equal(D.DEPLOY_TOOLS_INSTALL, 'npm install --prefix deploy-tools --ignore-scripts');
    assert.equal(D.DEPLOY_TOOLS_CI, 'npm ci --prefix deploy-tools --ignore-scripts');
    for (const [why, dir, cmd] of [
      ['not installed, no lockfile', tools({ node_modules: false }), D.DEPLOY_TOOLS_INSTALL],
      ['not installed, with the lockfile', tools({ node_modules: false, lock: true }), D.DEPLOY_TOOLS_CI],
      ['another version installed, no lockfile', tools({ installed: '9.9.9' }), D.DEPLOY_TOOLS_INSTALL],
      ['another version installed, with the lockfile', tools({ installed: '9.9.9', lock: true }), D.DEPLOY_TOOLS_CI],
    ]) {
      const problems = D.wranglerProblems(dir);
      const said = problems.filter((p) => /\bnpm (?:install|ci)\b/.test(p));
      assert.equal(said.length, 1, `${why}: one problem says what to install\n${problems.join('\n')}`);
      assert.ok(said[0].includes(`run \`${cmd}\``), `${why}: it says to run ${cmd}\n${said[0]}`);
      for (const p of problems) for (const m of p.matchAll(/\bnpm (?:install|ci)\b[^`]*/g)) assert.match(m[0], /--ignore-scripts/, `${why}: ${m[0]}`);
    }
    // ...the tools folder's own description gives the same two (that folder is not in the public export: there, nothing to read)
    const toolsPkg = join(SITE, '..', D.DEPLOY_TOOLS_REL, 'package.json');
    if (existsSync(toolsPkg)) {
      const desc = JSON.parse(readFileSync(toolsPkg, 'utf8')).description;
      assert.ok(desc.includes(`\`${D.DEPLOY_TOOLS_INSTALL}\``) && desc.includes(`\`${D.DEPLOY_TOOLS_CI}\``), `the tools folder says how it is installed: ${desc}`);
      for (const m of desc.matchAll(/\bnpm (?:install|ci)\b[^`]*/g)) assert.match(m[0], /--ignore-scripts/, `the tools folder's description: ${m[0]}`);
      // ...and what the first install also takes: `--before=` a date (that of the security evaluation), the lockfile checked against
      // the evaluation's list, and never `--omit=optional`
      assert.match(desc, /`--before=`[^`.]*\(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z\)/, 'the first install of the tools folder takes --before=<date of the evaluation>');
      assert.match(desc, /check the package-lock\.json it writes against the evaluation's list/);
      assert.match(desc, /Never with `--omit=optional`/);
    }
    // the update-check worker's README runs wrangler with the same Cloudflare token. Its recipe: the pinned version installed ONCE,
    // without the packages' install scripts, into a folder of its own; every command runs that copy with `--no-install`, so npx never
    // fetches. Every wrangler version the page names is the pin; no `npx --yes` / `-y`, no `@latest`.
    {
      const workerDir = join(SITE, '..', 'worker', 'update-check');
      const readme = readFileSync(join(workerDir, 'README.md'), 'utf8');
      const named = [...readme.matchAll(/wrangler[@ ]v?(\d+\.\d+\.\d+)/gi)].map((m) => m[1]);
      assert.ok(named.length >= 2, `the worker README's wrangler versions are not blind (${named.length})`);
      assert.deepEqual([...new Set(named)], [D.WRANGLER_VERSION], 'every wrangler version the worker README names is WRANGLER_VERSION');
      assert.doesNotMatch(readme, /wrangler@(?!\d+\.\d+\.\d+\b)/, 'a wrangler of the worker README without an exact version');
      assert.doesNotMatch(readme, /\bnpx\s+(?:[^\n`]*\s)?(?:--yes|-y)\b/, 'npx --yes installs and runs whatever it finds: not in the worker README');
      const cmds = readme.split('\n').map((l) => l.trim()).filter((l) => /^(?:npx|npm)\s/.test(l));
      const installs = cmds.filter((c) => /^npm\s+(?:install|i|ci|add)\b/.test(c));
      assert.equal(installs.length, 1, `one install of the pinned wrangler:\n${installs.join('\n')}`);
      const pinned = installs[0].match(/^npm install --prefix ("[^"]+"|\S+) --ignore-scripts wrangler@(\S+)$/);
      assert.ok(pinned, `the worker README installs the pinned wrangler without install scripts: ${installs[0]}`);
      assert.equal(pinned[2], D.WRANGLER_VERSION);
      const runs = cmds.filter((c) => /^npx\s/.test(c));
      assert.ok(runs.length >= 5, `the worker README's wrangler commands are not blind (${runs.length})`);
      for (const r of runs) assert.ok(r.startsWith(`npx --no-install --prefix ${pinned[1]} wrangler `), `a command of the worker README that is not the pinned copy: ${r}`);
      // the page does not call its commands ready to run while their syntax is unchecked: the Status line and Publish say the same
      // (both carry the caveat, or neither does - once someone checks the syntax with the pinned copy, both change together)
      const publishAt = readme.indexOf('\n## Publish');
      assert.ok(publishAt > 0, 'the worker README lost its Publish section');
      const caveat = /has not been checked against/;
      assert.equal(caveat.test(readme.slice(0, publishAt)), caveat.test(readme.slice(publishAt)), 'the Status line and Publish disagree on whether the syntax was checked');
      if (caveat.test(readme)) {
        for (const [name, text] of [['README.md', readme], ['wrangler.toml', readFileSync(join(workerDir, 'wrangler.toml'), 'utf8')]]) {
          assert.doesNotMatch(text, /ready[- ]to[- ]run/i, `worker/update-check/${name} calls the commands ready to run, with their syntax unchecked`);
        }
      }
    }
  }

  // 11m. MEDIA ENTERS BY THE EXACT PATH A PAGE CITES, never by a substring: `live.jpg` must not go up because a page cites `hud-live.jpg`, and a
  // file the root has must not go up because a page cites a file of that name in another folder. References are resolved from the file that holds them.
  {
    const D = await import('./deploy-out.mjs');
    const site = join(mk('statfeed-site-cite-parent-'), 'site');
    mkdirSync(site);
    const w = (rel, text = 'x') => { mkdirSync(dirname(join(site, rel)), { recursive: true }); writeFileSync(join(site, rel), text); };
    for (const f of ['_worker.js', 'tape-gate.mjs', 'tape-locks.mjs']) w(f, readFileSync(join(SITE, f), 'utf8'));
    w('index.html', '<!-- <img src="commented.jpg"> --><img src="hud-live.jpg"><video poster=hero.jpg src="clip.mp4"></video><link rel="icon" href="sub/inner.png">' +
      '<meta property="og:image" content="https://statfeed.gg/og.jpg"><script type="application/ld+json">{"image":"https://statfeed.gg/ld.jpg"}</script>' +
      '<a href="https://elsewhere.test/outside.jpg">x</a><img src="/abs-root.jpg?v=3#frag"><img src="with%20space.png">');
    w('pt-br/index.html', '<picture><source srcset="../a.webp 1x, ../b.webp 2x" type="image/webp"><img src="../hud-live.webp"></picture>');
    w('statfeed.css', 'a{background:url(bg.svg)} b{background:url("data:image/png;base64,AAAA")} c{background:url(\'bg2.svg\')}');
    const cited = ['hud-live.jpg', 'hud-live.webp', 'hero.jpg', 'clip.mp4', 'og.jpg', 'ld.jpg', 'a.webp', 'b.webp', 'bg.svg', 'bg2.svg', 'abs-root.jpg', 'with space.png'];
    const decoys = ['live.jpg', 'live.webp', 'ero.jpg', 'g.jpg', 'inner.png', 'commented.jpg', 'outside.jpg', 'orphan.png', 'clip.jpg', 'hud.jpg'];
    for (const f of [...cited, ...decoys]) w(f);
    mkdirSync(join(site, 'live'));
    writeFileSync(join(site, 'live', 'latest.json'), '{"fita":null}');
    const out = join(mk('statfeed-site-cite-out-'), 'o');
    const built = D.buildDeployDir({ siteDir: site, outDir: out, testFolder: true, folders: ['', 'pt-br'], pages: ['index.html'], enOnlyPages: [], liveDir: join(site, 'live'), tapes: [], appDir: null });
    const mediaOut = readdirSync(out).filter((f) => D.MEDIA_EXT.test(f)).sort();
    assert.deepEqual(mediaOut, [...cited].sort(), 'exactly the media a page cites is uploaded');
    assert.deepEqual(built.skippedMedia, [...decoys].sort(), 'and every decoy (a substring of a cited name, a file cited only from another folder or from a comment or another host) stays behind');
    // the references, resolved: the unit
    const fromLanguageFolder = D.citedPaths(out, ['pt-br/index.html']);
    for (const p of ['/a.webp', '/b.webp', '/hud-live.webp']) assert.ok(fromLanguageFolder.has(p), `\`../x\` from a language folder is \`/x\`: ${p}`);
    for (const p of ['/pt-br/hud-live.webp', '/live.webp', 'hud-live.webp', '../hud-live.webp']) assert.ok(!fromLanguageFolder.has(p), `${p} is not a cited path`);
    assert.ok(D.citedPaths(out, ['index.html']).has('/abs-root.jpg'), 'a query and a fragment are not part of the path');
    assert.ok(D.citedPaths(out, ['index.html']).has('/with space.png'), 'a percent-encoded name is decoded');
  }

  // 11n. THE FIRST-VISIT LANGUAGE REDIRECT never loops. Pages answers a name that does not exist with the home page itself (script included) and
  // a 200, so the script runs at ANY address. It used to send `/pt-br/xyz` to `/pt-br/pt-br/xyz`, which answered the home page again, and so on.
  // The script of the generated home page is run here in a bare context (a fake location, navigator and storage), the way a browser would.
  {
    const html = readFileSync(join(SITE, 'index.html'), 'utf8');
    const script = html.match(/<script>\s*(\(function \(\) \{\s*var P = [\s\S]*?)<\/script>/)?.[1] ?? assert.fail('the redirect script is not in the root home page');
    const visit = (pathname, { saved = null, languages = ['en-US'] } = {}) => {
      const calls = [];
      const ctx = { location: { pathname, replace: (u) => calls.push(u) }, navigator: { languages, language: languages[0] }, localStorage: { getItem: () => saved, setItem() {} } };
      vm.runInNewContext(script, ctx);
      return calls;
    };
    // follow the redirects the way a browser would, up to a limit; returns the addresses visited
    const follow = (start, opts) => {
      const visited = [start];
      for (let hop = 0; hop < 6; hop++) {
        const calls = visit(visited[visited.length - 1], opts);
        if (!calls.length) return visited;
        visited.push(new URL(calls[0], `https://site.test${visited[visited.length - 1]}`).pathname);
      }
      return visited;
    };
    for (const opts of [{ saved: 'pt-br' }, { languages: ['pt-BR', 'en'] }, { saved: 'ja' }]) {
      const folder = opts.saved ?? (opts.languages ? 'pt-br' : '');
      const dest = folder === 'ja' ? 'ja' : 'pt-br';
      assert.deepEqual(visit('/', opts), [`/${dest}/`], `the home page goes to its translation (${JSON.stringify(opts)})`);
      assert.deepEqual(visit('/index.html', opts), [`/${dest}/`]);
      for (const page of PAGES.filter((pg) => pg !== 'index.html')) {
        assert.deepEqual(visit(`/${page.replace(/\.html$/, '')}`, opts), [`/${dest}/${page.replace(/\.html$/, '')}`], `${page}, pretty URL`);
        assert.deepEqual(visit(`/${page}`, opts), [`/${dest}/${page}`], `${page}, with the extension`);
      }
      // every address that is NOT one of those: nothing happens, and so nothing can loop
      for (const path of ['/pt-br/xyz', '/pt-br/pt-br/xyz', '/pt-br/', '/pt-br', '/ja/privacy', '/zzz', '/zzz/', '/a/b/c', '/privacy/x', '/privacy/pt-br/privacy', '/app/hud', '/live/x.ndjson', '/%2e%2e/x', '/pt-br%2fxyz', '/index.html/x', '/pt-br/index.html']) {
        assert.deepEqual(visit(path, opts), [], `${path}: no redirect from an address the site does not have (${JSON.stringify(opts)})`);
        assert.deepEqual(follow(path, opts), [path], `${path} is where it ends`);
      }
      assert.deepEqual(follow('/privacy', opts), ['/privacy', `/${dest}/privacy`], 'a real page goes to its translation in ONE hop and stays there');
    }
    // English, or no preference that has a translation: never redirected
    for (const opts of [{ saved: 'en' }, { languages: ['en-GB'] }, { languages: ['sv'] }, { languages: [] }]) for (const path of ['/', '/privacy', '/zzz']) assert.deepEqual(visit(path, opts), [], `${path} ${JSON.stringify(opts)}: no redirect`);
    assert.ok(!script.includes("location.replace(dest + '/'"), 'no redirect relative to the current address (that is what looped)');
  }

  // 11o. WHAT THE TEXT OF THE SITE ADMITS. The site says who made it (one player with a team of AI agents), that the other ten languages are
  // machine translations no native speaker has reviewed (on every translated page, not only in the Privacy note), that the pictures and the clip
  // are a SIMULATED demo match (invented players; nothing in them is a real match or a real name), and the exact facts of the Privacy page (where the Linux files live, when
  // the audit log is trimmed, what the host and GitHub see). One row per language where the wording is the language's own.
  {
    const dict = {};
    for (const l of LANGS) dict[l.code] = (await import(`./src/i18n/${l.code}.mjs`)).default;
    const pageText = (l, page) => readFileSync(join(SITE, l.folder, page), 'utf8');
    const footerOf = (html) => html.match(/<footer[\s\S]*<\/footer>/)[0];
    const FRAGMENT = {
      // [made with a team of AI agents, machine translation (privacy note), audit log trimmed when it starts]
      en: ['made by one player with a team of AI agents', 'machine translations', 'each time Statfeed starts'],
      'pt-BR': ['equipe de agentes de IA', 'traduções automáticas', 'cada vez que o Statfeed sobe'],
      es: ['equipo de agentes de IA', 'traducciones automáticas', 'cada vez que Statfeed arranca'],
      de: ['Team aus KI-Agenten', 'maschinelle Übersetzungen', 'bei jedem Start von Statfeed'],
      it: ['team di agenti IA', 'traduzioni automatiche', 'a ogni avvio di Statfeed'],
      fr: ["équipe d'agents IA", 'traductions automatiques', 'à chaque démarrage de Statfeed'],
      ru: ['командой ИИ-агентов', 'машинные переводы', 'при каждом запуске Statfeed'],
      ja: ['AIエージェントのチーム', '機械翻訳', 'Statfeed を起動するたびに'],
      zh: ['AI 智能体团队', '机器翻译', '每次启动 Statfeed 时'],
      he: ['סוכני בינה מלאכותית', 'תרגומי מכונה', 'בכל הפעלה של Statfeed'],
      ar: ['وكلاء الذكاء الاصطناعي', 'ترجمات آلية', 'وفي كل مرة يبدأ فيها Statfeed'],
    };
    // the claims this text used to make and must not make again (the edited media, the audit log trimmed "always", the browser-only GitHub line)
    const RETIRED = {
      en: ['not touched up', 'One take, no editing', "Other players' names are replaced", 'shows GitHub your IP address and your browser'],
      'pt-BR': ['nada encenado, nada retocado', 'sem edição', 'Os nomes dos outros jogadores'],
      es: ['no está montada ni retocada', 'sin edición', 'Los nombres de los demás jugadores'],
      de: ['nicht gestellt, nicht nachbearbeitet', 'ohne Schnitt', 'Die Namen der anderen Spieler'],
      it: ['non messa in scena, non ritoccata', 'nessun montaggio', 'I nomi degli altri giocatori'],
      fr: ['ni mis en scène, ni retouché', 'aucun montage', 'Les pseudos des autres joueurs'],
      ru: ['без ретуши.', 'без монтажа', 'Имена других игроков'],
      ja: ['演出も加工もありません', '編集なし', '他のプレイヤーの名前は'],
      zh: ['也没有后期修图', '没有剪辑', '其他玩家的名字'],
      he: ['לא מבוים, לא משופר', 'בלי עריכה', 'שמות שאר השחקנים'],
      ar: ['بلا تلفيق وبلا تعديل', 'بلا أي مونتاج', 'أسماء اللاعبين الآخرين'],
    };
    // The pictures and the clip are a SIMULATED demo match, not a real one. These are the sentences the text used to say
    // ("a real match, played live, not staged"): they must not come back, in any language, on any key about the media. Fix the TEXT, never this list.
    const RETIRED_REAL = {
      en: ['Straight out of a real match', 'Real match, real numbers', 'One real clip, not a render', 'over real gameplay', 'not staged', 'Match #'],
      'pt-BR': ['Direto de uma partida real', 'Partida real, números reais', 'Um clipe real, não um render', 'sobre uma partida real', 'nada encenado', 'Partida #'],
      es: ['Directo de una partida real', 'Partida real, números reales', 'Un clip real, no un render', 'sobre una partida real', 'no está montada', 'Partida #'],
      de: ['Direkt aus einer echten Partie', 'Echte Partie, echte Zahlen', 'Ein echter Clip, kein Render', 'über echtem Gameplay', 'nicht gestellt', 'Partie #'],
      it: ['Direttamente da una partita vera', 'Partita vera, numeri veri', 'Una clip vera, non un render', 'su una partita reale', 'non messa in scena', 'Partita #'],
      fr: ["Tout droit sorti d'un vrai match", 'Vrai match, vrais chiffres', 'Un vrai clip, pas un rendu', 'sur une vraie partie', 'pas mis en scène', 'Match n°'],
      ru: ['Прямо из настоящего матча', 'Настоящий матч, настоящие цифры', 'Один настоящий клип, не рендер', 'поверх настоящей игры', 'не постановка', 'Матч №'],
      ja: ['実際の試合そのまま', '本物の試合、本物の数字', 'レンダリングではなく、実際の1クリップ', '実際のプレイ上で', '演出はなく', '試合番号'],
      zh: ['直接取材于真实比赛', '真实比赛，真实数据', '一段真实录屏，不是渲染动画', '真实比赛画面上', '没有摆拍', '第 261 场', '第 269 场'],
      he: ['ישר ממשחק אמיתי', 'משחק אמיתי, מספרים אמיתיים', 'קליפ אמיתי אחד, לא רינדור', 'מעל משחק אמיתי', 'לא מבוים', 'משחק #'],
      ar: ['مباشرة من مباراة حقيقية', 'مباراة حقيقية، أرقام حقيقية', 'مقطع حقيقي واحد، لا مشهد مُركَّب', 'فوق لعب حقيقي', 'بلا تلفيق', 'المباراة رقم'],
    };
    // and what they say now. One stem per language (case-insensitive substring), on every key about the media: "simulated" (or the simulator that
    // played it) everywhere, and "invented" wherever the text speaks of the players.
    const SIMULATED = { en: ['simul'], 'pt-BR': ['simul'], es: ['simul'], de: ['simul'], it: ['simul'], fr: ['simul'], ru: ['симул', 'смоделир'], ja: ['シミュレ'], zh: ['模拟'], he: ['מדומ', 'סימולטור'], ar: ['محاك'] };
    // the keys that exist to say "this is not a real match" must carry the ADJECTIVE: a text that only mentions "the simulator" passes the stem above
    // (in Portuguese and Spanish "simulado" is even a piece of "simulador"). One pattern per language, case-insensitive; the Latin-script ones end on a
    // lookahead so that "simulador"/"simulatore"/"simulateur" never count.
    const SIMULATED_ADJ = { en: /simulated/i, 'pt-BR': /simulad[oa]s?(?![a-zà-ÿ])/i, es: /simulad[oa]s?(?![a-zà-ÿ])/i, de: /simuliert/i, it: /simulat[aeio](?![a-zà-ÿ])/i, fr: /simulé/i, ru: /симулирован/i,
      ja: /シミュレートされ/, zh: /模拟演示|模拟比赛|模拟的/, he: /מדומ/, ar: /محاكاة/ };
    const STRICT_KEYS = ['idx.proof1.eyebrow', 'idx.proof1.note', 'idx.proof1.alt', 'idx.features.hud.alt', 'idx.features.goal.alt', 'idx.features.portal.alt', 'idx.proof2.video_aria', 'idx.proof2.figcaption'];
    const INVENTED = { en: ['invented'], 'pt-BR': ['inventad'], es: ['inventad'], de: ['erfunden'], it: ['inventat'], fr: ['fictif'], ru: ['вымышл'], ja: ['架空'], zh: ['虚构'], he: ['בדוי'], ar: ['مختلق'] };
    const MEDIA_KEYS = ['idx.features.hud.alt', 'idx.features.goal.alt', 'idx.features.portal.alt', 'idx.obs.alt', 'idx.obs.figcaption', 'idx.proof1.eyebrow', 'idx.proof1.lede', 'idx.proof1.alt',
      'idx.proof1.figcaption', 'idx.proof1.note', 'idx.proof2.lede', 'idx.proof2.video_aria', 'idx.proof2.figcaption'];
    const INVENTED_KEYS = ['idx.features.hud.alt', 'idx.features.goal.alt', 'idx.obs.alt', 'idx.obs.figcaption', 'idx.proof1.lede', 'idx.proof1.figcaption', 'idx.proof1.note',
      'idx.proof2.lede', 'idx.proof2.video_aria', 'idx.proof2.figcaption'];
    // The home page now shows a SIMULATED match, so the Privacy sentence "the only matches on this website are the author's own" must say REAL matches
    // (the author's recordings on the live page), or it would read as a claim about the pictures too.
    const REAL_MATCHES = { en: 'real matches', 'pt-BR': 'partidas reais', es: 'partidas reales', de: 'echten Partien', it: 'partite reali', fr: 'vrais matchs', ru: 'настоящие матчи', ja: '実際の試合', zh: '真实比赛', he: 'המשחקים האמיתיים', ar: 'المباريات الحقيقية' };
    for (const l of LANGS) {
      const d = dict[l.code];
      const [ai, machine, startup] = FRAGMENT[l.code];
      assert.ok(d['common.footer.legal'].includes(ai) && d['idx.footer.legal'].includes(ai), `${l.code}: the footer says it was made with a team of AI agents`);
      for (const page of PAGES) assert.ok(footerOf(pageText(l, page)).includes(ai), `${l.code}/${page}: the footer of the generated page says it`);
      assert.ok(d['privacy.language.note'].includes(machine), `${l.code}: the Privacy language note says the other languages are machine translations`);
      assert.ok(d['privacy.stays.li5'].includes(startup), `${l.code}: the audit log is trimmed when Statfeed starts`);
      // the visible notice: every page of every translated language, in the footer; the English pages carry none
      for (const page of PAGES) {
        const footer = footerOf(pageText(l, page));
        if (l.code === 'en') assert.ok(!footer.includes('translation-note'), `en/${page}: the English pages carry no translation notice`);
        else assert.ok(footer.includes(`<p class="translation-note">${d['common.footer.translation']}</p>`), `${l.code}/${page}: the footer says this page is a machine translation`);
      }
      assert.ok(d['common.footer.translation'].length > 20, `${l.code}: the notice is a sentence`);
      // Linux: config.json and the skins live in two different places
      assert.ok(d['privacy.stays.body'].includes('~/.config/statfeed') && d['privacy.stays.body'].includes('~/.local/share/statfeed/skins') && d['privacy.stays.body'].includes('XDG_DATA_HOME'), `${l.code}: the Linux folders of config.json and of the skins`);
      // GitHub sees an IP address and the User-Agent of the program that downloads (PowerShell for the one-line install)
      for (const key of ['dl.net.body', 'privacy.source.body']) assert.ok(d[key].includes('User-Agent') && d[key].includes('PowerShell'), `${l.code} ${key}: GitHub sees the User-Agent, which is PowerShell's for the one-line install`);
      assert.ok(d['privacy.update.li3'].includes('Cloudflare'), `${l.code}: the host measures and logs requests on its own`);
      for (const key of ['idx.proof1.lede', 'idx.proof1.note', 'idx.proof2.lede', 'idx.features.hud.alt', 'idx.proof1.figcaption', 'idx.proof2.figcaption', 'idx.proof2.video_aria']) {
        for (const old of RETIRED[l.code]) assert.ok(!d[key].includes(old), `${l.code} ${key} still says "${old}" about media that were edited`);
      }
      for (const key of [...MEDIA_KEYS, 'idx.proof2.eyebrow']) {
        for (const old of RETIRED_REAL[l.code]) assert.ok(!d[key].includes(old), `${l.code} ${key} still says "${old}" about a match that is simulated`);
      }
      for (const key of MEDIA_KEYS) assert.ok(SIMULATED[l.code].some((stem) => d[key].toLowerCase().includes(stem)), `${l.code} ${key} must say the match is simulated`);
      for (const key of STRICT_KEYS) assert.match(d[key], SIMULATED_ADJ[l.code], `${l.code} ${key} must say the match is SIMULATED (the adjective, not only the simulator)`);
      for (const key of INVENTED_KEYS) assert.ok(INVENTED[l.code].some((stem) => d[key].toLowerCase().includes(stem)), `${l.code} ${key} must say the players are invented`);
      assert.ok(d['privacy.meta.description'].includes(REAL_MATCHES[l.code]), `${l.code} privacy.meta.description must say the only REAL matches on the site are the author's`);
    }
    // the English wording, exactly (the README says the same sentence)
    assert.match(dict.en['common.footer.legal'], /^Statfeed is a free, independent tool made by one player with a team of AI agents\. /);
    assert.ok(readFileSync(join(SITE, 'live-preview.html'), 'utf8').match(/<footer[\s\S]*<\/footer>/)[0].includes('made by one player with a team of AI agents'), 'the English-only page says it too');
    assert.match(dict.en['idx.proof1.lede'], /invented players, not a game anyone played/);
    assert.match(dict.en['idx.proof2.lede'], /A demo match from Statfeed's own game simulator, played in real time/);
    assert.match(dict.en['idx.features.hud.alt'], /during a simulated demo match/);
    assert.match(dict.en['idx.proof1.note'], /Simulated demo match, not a real game/);
    assert.match(dict.en['privacy.language.note'], /not yet reviewed by a native speaker/);
    // llms.txt
    const llmsText = readFileSync(join(SITE, 'llms.txt'), 'utf8');
    assert.match(llmsText, /designed, written, tested and reviewed by a team of AI agents directed by one person/);
    assert.match(llmsText, /10 machine translations that no native speaker has reviewed yet/);
    assert.match(llmsText, /no telemetry\. The one optional update check ships turned off\./);
    assert.ok(!/AI assistance/.test(llmsText), 'llms.txt no longer says "AI assistance"');
  }

  // 11p. THE LOOK OF THE DOWNLOAD BANNER AND THE TRACKING IN ARABIC, and WHO IS RESPONSIBLE for the data.
  // (a) The banner announces the release: it is amber (the house's highlight), never red, because red means danger in this identity.
  // (b) Arabic is connected cursive and letter-spacing breaks its joins: the tracking that is hardcoded outside the token goes to zero as a
  //     block, and the footer paragraph (which carries the translation notice) is in that block.
  // (c) The Privacy page names the person responsible for the data BY POINTER: the holder named in the repository's TRADEMARK.md, with a link
  //     that does not name a branch, in every language, and the name itself is written nowhere on the site.
  {
    const css = readFileSync(join(SITE, 'statfeed.css'), 'utf8');
    const blockOf = (selector) => {
      const m = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
      return m ? m[1] : assert.fail(`statfeed.css has no rule for ${selector}`);
    };
    for (const sel of ['.banner', '.banner .eyebrow', '.banner .eyebrow::before']) {
      const body = blockOf(sel);
      assert.ok(body.includes('var(--accent-score)'), `${sel}: the banner is amber`);
      assert.ok(!/--negative|--danger|--positive/.test(body), `${sel}: the banner is not red (danger), nor green`);
    }
    // the label is text: amber on the banner's own background must stay readable (WCAG AAA is 7:1)
    const token = (name) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? assert.fail(`--${name} is not a hex token in statfeed.css`);
    const luminance = (hex) => {
      const n = parseInt(hex.slice(1), 16);
      const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
    };
    const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const ratio = contrast(token('accent-score'), token('surface-1'));
    assert.ok(ratio >= 7, `the amber label on the banner background is ${ratio.toFixed(2)}:1, under 7:1`);
    // Arabic: the footer paragraph is in the block that zeroes the hardcoded tracking
    const arabic = css.match(/html\[data-script='arabic'\] :is\(([^)]*)\)\s*\{([^}]*)\}/) ?? assert.fail('no block that zeroes the tracking in Arabic');
    assert.ok(arabic[1].split(',').map((x) => x.trim()).includes('footer.site p'), 'the footer paragraph (with the translation notice) is in the Arabic block');
    assert.match(arabic[2], /letter-spacing:\s*0\s*;/, 'the block sets the tracking to zero');
    assert.ok(/footer\.site p \{[^}]*letter-spacing/.test(css), 'the footer paragraph does carry a tracking of its own (so the test above is about something)');
    assert.ok(!/\.translation-note\s*\{[^}]*letter-spacing/.test(css), 'the translation notice takes its tracking from the footer paragraph, so one block covers both');

    // (c) the responsible person, by pointer
    const TRADEMARK_LINK = 'https://github.com/luma-kama/statfeed/blob/HEAD/TRADEMARK.md';
    const holder = readFileSync(join(SITE, '..', 'TRADEMARK.md'), 'utf8').match(/trademarks of ([^\n]+?) and are/)?.[1] ?? assert.fail('TRADEMARK.md does not name its holder in the expected sentence');
    assert.ok(holder.split(/\s+/).length >= 2, 'the holder is named in TRADEMARK.md');
    for (const l of LANGS) {
      const d = (await import(`./src/i18n/${l.code}.mjs`)).default;
      assert.ok(d['privacy.questions.responsible']?.includes(`<a href="${TRADEMARK_LINK}">TRADEMARK.md</a>`), `${l.code}: the Questions sentence points at TRADEMARK.md without naming a branch`);
      const page = readFileSync(join(SITE, l.folder, 'privacy.html'), 'utf8');
      const questions = page.slice(page.indexOf(`<h2>${d['privacy.questions.title']}</h2>`));
      assert.ok(questions.includes(d['privacy.questions.responsible']), `${l.code}/privacy.html: the sentence is in the Questions block`);
      assert.ok(questions.indexOf(d['privacy.questions.responsible']) > questions.indexOf(d['privacy.questions.contact']) && questions.indexOf(d['privacy.questions.responsible']) < questions.indexOf(d['privacy.language.note']), `${l.code}: after the contact line, before the language note`);
    }
    // the name is written nowhere: not in a dictionary, a template, a generated page or llms.txt
    const everything = [['llms.txt', readFileSync(join(SITE, 'llms.txt'), 'utf8')]];
    for (const l of LANGS) everything.push([`src/i18n/${l.code}.mjs`, readFileSync(join(SITE, 'src', 'i18n', `${l.code}.mjs`), 'utf8')]);
    for (const page of [...PAGES, ...EN_ONLY_PAGES]) everything.push([`src/templates/${page}`, readFileSync(join(SITE, 'src', 'templates', page), 'utf8')]);
    for (const l of LANGS) for (const page of PAGES) everything.push([`${l.folder ? `${l.folder}/` : ''}${page}`, readFileSync(join(SITE, l.folder, page), 'utf8')]);
    for (const page of EN_ONLY_PAGES) everything.push([page, readFileSync(join(SITE, page), 'utf8')]);
    for (const [name, text] of everything) {
      assert.ok(!text.includes(holder), `${name} writes the name of the holder: the site points at TRADEMARK.md instead`);
      assert.ok(!new RegExp(`\\b${holder.split(/\s+/).pop()}\\b`).test(text), `${name} writes the surname of the holder`);
    }
    // the Portuguese is a machine translation like the other nine: it keeps the notice until a native speaker has reviewed it
    assert.ok(readFileSync(join(SITE, 'pt-br', 'privacy.html'), 'utf8').includes('<p class="translation-note">'), 'pt-BR keeps the machine-translation notice');
  }

  // 11i. THE HEADERS: every page and the HUD get a Content-Security-Policy that says the site loads nothing from outside,
  // and the three plain headers. Parsed the way Pages reads the file (a rule = a path line, then indented `Name: value` lines).
  {
    const rules = [];
    let cur = null;
    for (const line of readFileSync(join(SITE, '_headers'), 'utf8').split('\n')) {
      if (!line.trim() || line.startsWith('#')) continue;
      if (!line.startsWith(' ')) { cur = { path: line.trim(), headers: [] }; rules.push(cur); } else cur.headers.push(line.trim());
    }
    assert.ok(rules.length <= 100, 'Pages accepts at most 100 header rules');
    const value = (rule, name) => rule.headers.find((h) => h.toLowerCase().startsWith(`${name.toLowerCase()}:`))?.slice(name.length + 1).trim();
    const directives = (csp) => Object.fromEntries(csp.split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const [k, ...v] = d.split(/\s+/); return [k, v]; }));
    const all = rules.find((r) => r.path === '/*') ?? assert.fail('_headers has no catch-all rule');
    const app = rules.find((r) => r.path === '/app/*') ?? assert.fail('_headers has no /app/* rule');
    for (const [rule, label] of [[all, '/*'], [app, '/app/*']]) {
      const d = directives(value(rule, 'Content-Security-Policy') ?? assert.fail(`${label} has no Content-Security-Policy`));
      assert.deepEqual(d['default-src'], ["'self'"], `${label}: default-src 'self'`);
      assert.deepEqual(d['connect-src'], ["'self'"], `${label}: connect-src 'self' (the HUD fetches only the recording of its own origin)`);
      assert.deepEqual(d['img-src'], ["'self'", 'data:'], `${label}: img-src`);
      assert.deepEqual(d['font-src'], ["'self'", 'data:'], `${label}: font-src`);
      assert.deepEqual(d['frame-ancestors'], ["'self'"], `${label}: nobody else may embed the site`);
      assert.deepEqual(d['base-uri'], ["'none'"], `${label}: base-uri`);
      assert.deepEqual(d['form-action'], ["'self'"], `${label}: form-action`);
      assert.deepEqual(d['object-src'], ["'none'"], `${label}: object-src`);
      const text = JSON.stringify(d);
      assert.ok(!/unsafe-eval|https?:|\*|wss?:/.test(text.replace(/"/g, '')), `${label}: no wildcard, no outside address, no eval in the policy`);
    }
    assert.deepEqual(directives(value(app, 'Content-Security-Policy'))['script-src'], ["'self'"], '/app/*: the HUD bundle runs external scripts only, no unsafe-inline');
    assert.ok(directives(value(all, 'Content-Security-Policy'))['script-src'].includes("'unsafe-inline'"), 'the generated pages have inline scripts (language picker, first-visit redirect): the catch-all allows them, and /app/* stricter rule wins for the HUD');
    assert.equal(value(all, 'X-Content-Type-Options'), 'nosniff');
    assert.match(value(all, 'Referrer-Policy') ?? '', /^(no-referrer|strict-origin-when-cross-origin|same-origin|strict-origin)$/);
    const pp = value(all, 'Permissions-Policy') ?? assert.fail('no Permissions-Policy');
    for (const feature of ['camera', 'microphone', 'geolocation', 'payment']) assert.ok(pp.includes(`${feature}=()`), `Permissions-Policy turns ${feature} off`);
    // HSTS is a setting of the zone, not of this file: a header here would be sent by the preview addresses too
    assert.ok(!/strict-transport-security/i.test(readFileSync(join(SITE, '_headers'), 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('\n')), 'HSTS lives in the zone setting (see the roteiro), not here');
  }

  // 11h. THE DOWNLOAD PAGE says what the release gives: the install line of the release contract (a release's own install.ps1),
  // the form with options, the release page, SHA256SUMS, the attestation check and the source, in every language; the Privacy page and every
  // footer point at the source. A language that lost one of them is a page that tells people to run something else.
  {
    const VERSION = JSON.parse(readFileSync(join(SITE, '..', 'package.json'), 'utf8')).version;
    const REL = `https://github.com/luma-kama/statfeed/releases/download/v${VERSION}/install.ps1`;
    const ONE = `irm ${REL} | iex`;
    const OPTS = `&amp; ([scriptblock]::Create((irm ${REL}))) -Autostart`;
    const REPO = 'https://github.com/luma-kama/statfeed';
    // Windows PowerShell 5.1 loads Get-FileHash and Expand-Archive from script modules (.psm1), and the default execution policy of a
    // client Windows (Restricted) refuses to load those: a page that teaches either one teaches a command that fails there. `certutil`
    // and `tar` are programs and run under any policy. Nothing generated, in any language, may bring them back.
    for (const l of LANGS) {
      for (const page of PAGES) {
        const html = readFileSync(join(l.folder ? join(SITE, l.folder) : SITE, page), 'utf8');
        assert.doesNotMatch(html, /Get-FileHash|Expand-Archive/, `${l.code}/${page} teaches a PowerShell command the default execution policy refuses (use certutil / tar)`);
      }
    }
    for (const page of EN_ONLY_PAGES) assert.doesNotMatch(readFileSync(join(SITE, page), 'utf8'), /Get-FileHash|Expand-Archive/, `${page} teaches a PowerShell command the default execution policy refuses`);
    for (const l of LANGS) {
      const dir = l.folder ? join(SITE, l.folder) : SITE;
      const dl = readFileSync(join(dir, 'download.html'), 'utf8');
      for (const [what, needle] of [['the one-line install', ONE], ['the install with options', OPTS], ['the latest release', `${REPO}/releases/latest"`], ['SHA256SUMS', `${REPO}/releases/latest/download/SHA256SUMS`],
        ['the attestation check', `gh attestation verify .\\Statfeed-${VERSION}-win-x64.zip -R luma-kama/statfeed`], ['the hash command', `certutil -hashfile .\\Statfeed-${VERSION}-win-x64.zip SHA256`], ['the source', `${REPO}"`], ['the install guide', `${REPO}/blob/HEAD/INSTALL.md`]]) {
        assert.ok(dl.includes(needle), `${l.code}/download.html lost ${what}`);
      }
      assert.ok(!/coming soon|coming to windows/i.test(dl), `${l.code}/download.html still says it is coming`);
      assert.doesNotMatch(readFileSync(join(dir, 'index.html'), 'utf8'), /\(coming soon\)/i, `${l.code}/index.html: the hero button still says coming soon`);
      assert.ok(readFileSync(join(dir, 'privacy.html'), 'utf8').match(/<main[\s\S]*<\/main>/)[0].includes(`href="${REPO}"`), `${l.code}/privacy.html does not link the source in the page itself (the footer does not count)`);
      for (const page of PAGES) assert.ok(readFileSync(join(dir, page), 'utf8').match(/<footer[\s\S]*<\/footer>/)[0].includes(`href="${REPO}"`), `${l.code}/${page}: the footer does not link the source`);
    }
    assert.ok(readFileSync(join(SITE, 'live-preview.html'), 'utf8').match(/<footer[\s\S]*<\/footer>/)[0].includes(`href="${REPO}"`), 'live-preview footer links the source');
    // llms.txt: what it is in a few lines and the links to the docs
    const llms = readFileSync(join(SITE, 'llms.txt'), 'utf8');
    assert.match(llms, /^# Statfeed\n/);
    for (const link of [`${REPO}/blob/HEAD/README.md`, `${REPO}/blob/HEAD/INSTALL.md`, `${REPO}/blob/HEAD/AGENTS.md`, 'https://statfeed.gg/obs', 'https://statfeed.gg/score', `${REPO}/releases/latest`]) assert.ok(llms.includes(link), `llms.txt lacks ${link}`);
    assert.ok(llms.split('\n').filter((x) => x.startsWith('- ')).length >= 5, 'llms.txt says what it is in at least five lines');
    // a stale site must not ship the old copy
    const en = (await import('./src/i18n/en.mjs')).default;
    assert.ok(!/coming soon/i.test(en['idx.hero.cta_download']) && !/coming soon/i.test(en['dl.meta.description']));
    // the translation comments no longer say "agent translation": machine-translated, not yet reviewed by a native speaker
    for (const l of LANGS) assert.ok(!/agent translation|factory translation|TO BE REVIEWED/i.test(readFileSync(join(SITE, 'src', 'i18n', `${l.code}.mjs`), 'utf8')), `${l.code}.mjs: old translation comment`);
    // the edited captures: the site text says every name, the author's included, is synthetic (not "other players' names")
    for (const l of LANGS) {
      const d = (await import(`./src/i18n/${l.code}.mjs`)).default;
      // the fragment each language uses for "the OTHER players'" in the old sentence (note and captions alike); compared without case
      const old = { en: "other players'", 'pt-BR': 'dos outros jogadores', es: 'de los demás jugadores', de: 'der anderen Spieler', it: 'degli altri giocatori', fr: 'des autres joueurs', ru: 'других игроков', ja: '他のプレイヤー', zh: '其他玩家', he: 'שאר השחקנים', ar: 'اللاعبين الآخرين' }[l.code];
      for (const k of ['idx.proof1.note', 'idx.proof1.figcaption', 'idx.proof2.video_aria', 'idx.proof2.figcaption']) assert.ok(!d[k].toLowerCase().includes(old.toLowerCase()), `${l.code} ${k} still says only the other players' names are changed`);
    }
  }

  // 11j. THE LINKS INTO THE REPOSITORY name no branch. The export publishes whatever branch the destination clone is on
  // (`symbolic-ref HEAD`): in a recreated, empty `luma-kama/statfeed` that can be `master`, and every `/blob/main/…` link would be a 404 on
  // launch day. GitHub resolves `blob/HEAD/<path>` and `tree/HEAD/<path>` to the default branch whatever its name. Release and tag links
  // (`releases/latest/download`, `releases/download/v…`, `tree/v<version>`) are not branches and stay. Checked on the sources (the
  // dictionaries, the templates, llms.txt) AND on everything generated from them, in every language.
  {
    const BRANCH_LINK = /luma-kama\/statfeed\/(?:blob|tree)\/(?:main|master)(?![\w.-])/;
    const texts = [['llms.txt', readFileSync(join(SITE, 'llms.txt'), 'utf8')]];
    for (const l of LANGS) texts.push([`src/i18n/${l.code}.mjs`, readFileSync(join(SITE, 'src', 'i18n', `${l.code}.mjs`), 'utf8')]);
    for (const page of [...PAGES, ...EN_ONLY_PAGES]) texts.push([`src/templates/${page}`, readFileSync(join(SITE, 'src', 'templates', page), 'utf8')]);
    for (const l of LANGS) for (const page of PAGES) texts.push([`${l.folder ? `${l.folder}/` : ''}${page}`, readFileSync(join(SITE, l.folder, page), 'utf8')]);
    for (const page of EN_ONLY_PAGES) texts.push([page, readFileSync(join(SITE, page), 'utf8')]);
    assert.ok(texts.length >= 1 + 11 + 9 + 88 + 1, 'the scan covers llms.txt, the 11 dictionaries, the templates and every generated page');
    for (const [name, text] of texts) assert.doesNotMatch(text, BRANCH_LINK, `${name} links into the repository by a branch name (use blob/HEAD/ or tree/HEAD/, which GitHub resolves to the default branch)`);
    // and the links that exist are the HEAD ones (the scan above would also pass on a page with no link at all)
    const INSTALL_HEAD = 'luma-kama/statfeed/blob/HEAD/INSTALL.md';
    for (const l of LANGS) {
      assert.ok(readFileSync(join(SITE, l.folder, 'download.html'), 'utf8').includes(INSTALL_HEAD), `${l.code}/download.html links the install guide by blob/HEAD`);
      assert.ok(readFileSync(join(SITE, l.folder, 'privacy.html'), 'utf8').includes(INSTALL_HEAD), `${l.code}/privacy.html links the install guide by blob/HEAD`);
    }
    // the pattern itself: what it must refuse and what it must leave alone
    for (const bad of ['luma-kama/statfeed/blob/main/INSTALL.md', 'luma-kama/statfeed/tree/main/server', 'luma-kama/statfeed/blob/master/README.md', 'luma-kama/statfeed/tree/master', 'luma-kama/statfeed/tree/main"']) assert.match(bad, BRANCH_LINK, bad);
    for (const ok of ['luma-kama/statfeed/blob/HEAD/INSTALL.md', 'luma-kama/statfeed/tree/HEAD/server', 'luma-kama/statfeed/tree/v0.2.0', 'luma-kama/statfeed/releases/latest/download/install.ps1', 'luma-kama/statfeed/releases/download/v0.2.0/install.ps1', 'luma-kama/statfeed/blob/main-fix/x', 'someone-else/statfeed/blob/main/x']) assert.doesNotMatch(ok, BRANCH_LINK, ok);
  }

  // 11q. THE LEGEND OF THE END-OF-MATCH PICTURE AND THE LINK AFTER IT ARE NOT GLUED. The template puts the link to the score page right after
  // `idx.proof1.figcaption`; a legend that ends in a full stop used to render "...are invented.How the Statfeed Score works" in every language
  // whose string has no space of its own at the end. Checked on every generated page: what stands between the <figcaption> and that link
  // ends in whitespace.
  {
    for (const l of LANGS) {
      const html = readFileSync(join(SITE, l.folder, 'index.html'), 'utf8');
      const m = /<figcaption>((?:(?!<\/figcaption>)[\s\S])*?)<a href="score">/.exec(html);
      assert.ok(m, `${l.code}/index.html: the legend of the end-of-match picture is followed by the link to the score page`);
      assert.match(m[1], /\s$/, `${l.code}/index.html: the legend and the link to the score page are glued (...${m[1].trim().slice(-24)}<a>)`);
    }
  }

  // 11g. The six captures that once showed the author's own nick were REPLACED by a simulated match; these SHA-256 pin that the old files never
  // come back (hashes only: they say nothing about their content).
  const BEFORE_EDIT = [
    ['hero-kickoff-goal-poster.jpg', 'd6bd67bf310ee299feb9f43ad1a073bd4800ec61765c9ca5328eaf0deda22ca3'],
    ['hero-kickoff-goal.mp4', 'b1ceb8e6750db4556a53b8d06c5aa59229c953bfc0016607bdc73f1b30967c75'],
    ['hud-live.jpg', 'f1b97cb46d294041cf5122794b97523c3beae0d5fe0eac6935804c241a56f6b7'],
    ['hud-live.webp', '41a4aad360d0f98868b1b715da767125ca190eb67c21608b558d17607726eee7'],
    ['statfeed-final-score.jpg', 'cf860fe1f7bab3aa20e6f63c491c17c4c7479b5caf96bd88e5b9b94273072844'],
    ['statfeed-final-score.webp', '66811a110dd810b49e0b63ee8c7ff326767ecf35b854c2dee1e5947b685bf575'],
  ];
  const sha = (f) => createHash('sha256').update(readFileSync(join(SITE, f))).digest('hex');
  for (const [name, hash] of BEFORE_EDIT) assert.notEqual(sha(name), hash, `${name} is the capture from before the nick was replaced: the author's nick must not be published`);
}

console.log(`build.test OK — ${present.length} language(s), ${present.length * PAGES.length} pages`);
