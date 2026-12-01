// site/build.mjs — generates the site's pages from site/src/templates/ × site/src/i18n/.
// Root = en (x-default); each translated language is one folder. Languages without a
// dictionary yet don't generate a folder, but hreflang already points to all 11.
import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync, rmSync, readdirSync, statSync, utimesSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS, PAGES, EN_ONLY_PAGES, PREFIX_TO_FOLDER, checkParity } from './src/langs.mjs';
import { markLongChips, markLongTitles } from './src/mark.mjs';
import { gateFenceError } from './gate-fence.mjs';
import { buildDeployDir, deployDirProblems, removeDeployDir, wranglerProblems, DeployOutError, DEPLOY_COMMAND, DEPLOY_OUT_REL, DEPLOY_TOOLS_REL } from './deploy-out.mjs';
import { OWNER_LABEL, ownerNames, ownersWithoutLabel, relabel, lockUnparseable, lockUnknownShape, lockStrayEntries, lockNoOwner, lockLooseName, lockAge, tapeAge, errorOwnerSurvived } from './tape-locks.mjs';

// OLD-NAME ALARM, twin of server/src/env.ts — and before EVERYTHING, including
// the --deploy seam guards below: the seam used to be called RLSTATS_WEB_DIST, and silently ignoring an old
// name here would mean `--deploy` publishing a bundle that isn't the checkout's. No
// fallback on purpose: the old name gets no free pass, it aborts the build.
// UPPERCASE comparison, same reason as env.ts: on Windows `process.env.RLSTATS_WEB_DIST`
// reads a `rlstats_web_dist`, but `Object.keys()` returns the original casing — comparing
// it against a hardcoded uppercase prefix would let the lowercase name slip through silently.
const envVelha = Object.keys(process.env).find((k) => k.toUpperCase().startsWith('RLSTATS_WEB_DIST'));
if (envVelha) {
  console.error(
    `error: ${envVelha} no longer exists — use STATFEED_${envVelha.toUpperCase().slice('RLSTATS_'.length)}. ` +
      'The old name has no fallback: honoring it silently would publish a bundle that is not the checkout\'s.',
  );
  process.exit(1);
}

const SITE = dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://statfeed.gg';
// The product version lives in the monorepo ROOT's package.json (see site/latest.json below). The download page names the release
// that matches it: the install line is the release contract's (a release's own install.ps1, at releases/download/v<version>/),
// written once here so the page cannot drift from it.
const ROOT_PKG = JSON.parse(readFileSync(join(SITE, '..', 'package.json'), 'utf8'));
const RELEASE_URL = `https://github.com/luma-kama/statfeed/releases/download/v${ROOT_PKG.version}`;
const DOWNLOAD_VARS = {
  __version__: ROOT_PKG.version,
  // `irm | iex` cannot pass options; the second form is the documented way to pass them. `&` is escaped for HTML.
  __install_cmd__: `irm ${RELEASE_URL}/install.ps1 | iex`,
  __install_cmd_opts__: `&amp; ([scriptblock]::Create((irm ${RELEASE_URL}/install.ps1))) -Autostart`,
  __verify_cmds__: `certutil -hashfile .\\Statfeed-${ROOT_PKG.version}-win-x64.zip SHA256\ngh attestation verify .\\Statfeed-${ROOT_PKG.version}-win-x64.zip -R luma-kama/statfeed`,
};

// largest mtime in a tree (recursive, sync)
function mtimeMax(dir) {
  let max = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    // ponytail: a file can disappear between readdirSync and this statSync (e.g. a concurrent
    // watcher/save) — tolerate it with mtime 0 instead of crashing the whole build.
    max = Math.max(max, e.isDirectory() ? mtimeMax(p) : (statSync(p, { throwIfNoEntry: false })?.mtimeMs ?? 0));
  }
  return max;
}

// SEAM GUARD: STATFEED_WEB_DIST exists only so site/build.test.mjs can
// simulate a web/dist. Under --deploy it would publish a bundle that is NOT the checkout's, so it
// requires an explicit opt-in — and the check lives here, before any write: an invocation error
// doesn't dirty the checkout. Without --deploy the seam stays free (it's a dev build, it publishes nothing).
const DEPLOY = process.argv.includes('--deploy');
if (DEPLOY && process.env.STATFEED_WEB_DIST && process.env.STATFEED_WEB_DIST_TESTE !== '1') {
  console.error(
    `error: --deploy with STATFEED_WEB_DIST=${process.env.STATFEED_WEB_DIST} — this seam is only for site/build.test.mjs. ` +
      'To publish, clear the env and run "npm run build -w web"; to test, set STATFEED_WEB_DIST_TESTE=1.',
  );
  process.exit(1);
}

// Same guard for STATFEED_SITE_LIVE_DIR: with the env left in the shell, the tape locks would run
// over ANOTHER folder, exit 0, and wrangler would then upload the real site/live/ unchecked.
if (DEPLOY && process.env.STATFEED_SITE_LIVE_DIR && process.env.STATFEED_WEB_DIST_TESTE !== '1') {
  console.error(
    `error: --deploy with STATFEED_SITE_LIVE_DIR=${process.env.STATFEED_SITE_LIVE_DIR} — this seam is only for site/build.test.mjs; ` +
      'the locks would check a folder that is not the one wrangler uploads. To publish, clear the env; to test, set STATFEED_WEB_DIST_TESTE=1.',
  );
  process.exit(1);
}

// Same guard for STATFEED_SITE_GATE_DIR (the folder the tape-gate fence inspects, see the end of this file): with the env left in
// the shell the fence would bless a folder that is not the one wrangler uploads.
if (DEPLOY && process.env.STATFEED_SITE_GATE_DIR && process.env.STATFEED_WEB_DIST_TESTE !== '1') {
  console.error(
    `error: --deploy with STATFEED_SITE_GATE_DIR=${process.env.STATFEED_SITE_GATE_DIR} — this seam is only for site/build.test.mjs; ` +
      'the fence would inspect a folder that is not the one wrangler uploads. To publish, clear the env; to test, set STATFEED_WEB_DIST_TESTE=1.',
  );
  process.exit(1);
}

// Same guard for STATFEED_DEPLOY_TOOLS_DIR (where the check of the pinned wrangler looks): with the env left in the shell, the check
// would bless a wrangler that is not the one the printed command runs.
if (DEPLOY && process.env.STATFEED_DEPLOY_TOOLS_DIR && process.env.STATFEED_WEB_DIST_TESTE !== '1') {
  console.error(
    `error: --deploy with STATFEED_DEPLOY_TOOLS_DIR=${process.env.STATFEED_DEPLOY_TOOLS_DIR} — this seam is only for site/build.test.mjs; ` +
      'the check would look at a folder that is not the one the deploy command runs wrangler from. To publish, clear the env; to test, set STATFEED_WEB_DIST_TESTE=1.',
  );
  process.exit(1);
}

// Same guard for STATFEED_SITE_OUT (where --deploy assembles the folder that gets uploaded): a stray env would send the upload
// somewhere else than the folder the deploy command names.
if (DEPLOY && process.env.STATFEED_SITE_OUT && process.env.STATFEED_WEB_DIST_TESTE !== '1') {
  console.error(
    `error: --deploy with STATFEED_SITE_OUT=${process.env.STATFEED_SITE_OUT} — this seam is only for site/build.test.mjs; ` +
      'the folder to upload is <repo>/dist/site. To publish, clear the env; to test, set STATFEED_WEB_DIST_TESTE=1.',
  );
  process.exit(1);
}

const present = [];
for (const l of LANGS) {
  const p = join(SITE, 'src', 'i18n', `${l.code}.mjs`);
  if (existsSync(p)) present.push({ ...l, dict: (await import(`./src/i18n/${l.code}.mjs`)).default });
}
checkParity(present);

// Pages serves pretty URLs (obs.html -> 308 -> obs); the indexable URL (canonical/og:url/sitemap)
// has to already point at the final destination, not at the .html file that redirects.
const url = (folder, page) => `${ORIGIN}/${folder ? folder + '/' : ''}${page === 'index.html' ? '' : page.replace(/\.html$/, '')}`;

// alternates: the 11 languages + x-default for ONE page — reused by <head> (headI18n) and
// by sitemap.xml (hreflang via xhtml:link). One single function, so the two don't drift apart.
function alternates(page) {
  const list = LANGS.map((l) => ({ hreflang: l.code, href: url(l.folder, page) }));
  list.push({ hreflang: 'x-default', href: url('', page) });
  return list;
}

function headI18n(self, page) {
  const lines = [`<link rel="canonical" href="${url(self.folder, page)}">`];
  for (const a of alternates(page)) lines.push(`<link rel="alternate" hreflang="${a.hreflang}" href="${a.href}">`);
  return lines.join('\n');
}

// SEO/link preview: og:*/twitter:card on every page.
const OG_IMAGE = `${ORIGIN}/hero-kickoff-goal-poster.jpg`; // 1920x1080 (the og:image:width/height below)
const SEO_KEYS = {
  'index.html': { title: 'idx.title', desc: 'idx.meta.description' },
  'score.html': { title: 'score.title', desc: 'score.meta.description' },
  'privacy.html': { title: 'privacy.title', desc: 'privacy.meta.description' },
  'download.html': { title: 'dl.title', desc: 'dl.meta.description' },
  'obs.html': { title: 'obs.title', desc: 'obs.meta.description' },
  'compare.html': { title: 'compare.title', desc: 'compare.meta.description' },
  'what-is-statfeed-score.html': { title: 'whatis.title', desc: 'whatis.meta.description' },
  'changelog.html': { title: 'chg.title', desc: 'chg.meta.description' },
};
function headSeo(self, page) {
  const k = SEO_KEYS[page];
  const title = self.dict[k.title];
  const desc = self.dict[k.desc];
  return [
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${desc}">`,
    `<meta property="og:image" content="${OG_IMAGE}">`,
    `<meta property="og:image:width" content="1920">`,
    `<meta property="og:image:height" content="1080">`,
    `<meta property="og:url" content="${url(self.folder, page)}">`,
    `<meta property="og:locale" content="${self.og}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join('\n');
}

// Structured data (SoftwareApplication) only on the home page, one block per language — same
// facts already published in og:*/idx.meta.description, zero new claims. name stays "Statfeed"
// (brand, not translated).
function jsonLdHome(self) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Statfeed',
    description: self.dict['idx.meta.description'],
    url: url(self.folder, 'index.html'),
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Windows',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    image: OG_IMAGE,
    screenshot: OG_IMAGE,
    inLanguage: self.code,
  };
  return `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
}

function sitemap() {
  const urls = [];
  for (const l of LANGS) {
    for (const page of PAGES) {
      const links = alternates(page)
        .map((a) => `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${a.href}"/>`)
        .join('\n');
      urls.push(`  <url>\n    <loc>${url(l.folder, page)}</loc>\n${links}\n  </url>`);
    }
  }
  // EN-only pages: go into the sitemap for SEO/Reddit, but without xhtml:link — there's no
  // alternate in any other language, and a fake alternate would be worse than none.
  for (const page of EN_ONLY_PAGES) urls.push(`  <url>\n    <loc>${url('', page)}</loc>\n  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
    `${urls.join('\n')}\n</urlset>\n`;
}

const ROBOTS = `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`;

function switcher(self) {
  const opts = LANGS.map((l) => {
    const v = l.folder || 'en';
    return `<option value="${v}"${l.code === self.code ? ' selected' : ''}>${l.name}</option>`;
  }).join('');
  return `<select class="lang-picker" id="lang-picker" aria-label="Language">${opts}</select>`;
}

// script for EVERY page: wires up the picker (saves the choice + navigates to the equivalent page)
function pageScript(page, base) {
  const target = page === 'index.html' ? '' : page;
  return `<script>
document.getElementById('lang-picker').addEventListener('change', function () {
  try { localStorage.setItem('statfeed.lang', this.value); } catch (e) {}
  location.href = '${base}' + (this.value === 'en' ? '' : this.value + '/') + '${target}';
});
</script>`;
}

// script ONLY for the root pages: first visit lands on the browser's language.
// saved choice > navigator.languages in order (en counts!) > falls back to en.
const FOLDERS = LANGS.filter((l) => l.folder).map((l) => l.folder);
// The root pages this script may send somewhere: `/`, and each page of the site with and without `.html` (Pages serves the pretty URL).
// Pages answers a name that does not exist with the home page itself, script included, so the script runs at ANY address: it must do
// nothing there, and nothing under a language folder, or `/pt-br/xyz` is sent to `/pt-br/pt-br/xyz`, then `/pt-br/pt-br/pt-br/xyz`, forever.
const ROOT_PAGES = ['', ...PAGES.flatMap((pg) => (pg === 'index.html' ? [pg] : [pg, pg.replace(/\.html$/, '')]))];
const REDIRECT = `<script>
(function () {
  var P = ${JSON.stringify(PREFIX_TO_FOLDER)}, F = ${JSON.stringify(FOLDERS)}, K = ${JSON.stringify(ROOT_PAGES)};
  var dest = null, saved = null;
  try { saved = localStorage.getItem('statfeed.lang'); } catch (e) {}
  if (saved === 'en' || F.indexOf(saved) > -1) dest = saved;
  else {
    var ls = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ''];
    for (var i = 0; i < ls.length && !dest; i++) {
      var c = String(ls[i]).toLowerCase();
      if (c === 'en' || c.indexOf('en-') === 0) dest = 'en';
      else dest = P[c] || P[c.split('-')[0]] || null;
    }
  }
  if (dest && dest !== 'en') {
    var segs = location.pathname.split('/').filter(Boolean);
    var page = segs.length ? segs[0] : '';
    if (segs.length < 2 && K.indexOf(page) > -1) location.replace('/' + dest + '/' + (page === 'index.html' ? '' : page));
  }
})();
</script>`;

for (const l of present) {
  const outDir = join(SITE, l.folder);
  if (l.folder) mkdirSync(outDir, { recursive: true });
  const base = l.folder ? '../' : '';
  for (const page of PAGES) {
    let html = readFileSync(join(SITE, 'src', 'templates', page), 'utf8');
    const map = {
      __lang__: l.code, __dir__: l.dir,
      __script_attr__: l.script ? ` data-script="${l.script}"` : '',
      base, __head_i18n__: headI18n(l, page), __head_seo__: headSeo(l, page),
      __json_ld__: page === 'index.html' ? jsonLdHome(l) : '',
      __lang_switcher__: switcher(l), ...DOWNLOAD_VARS,
      // every page that is not English says, in its own footer, that it is a machine translation (the English pages carry nothing)
      __translation_note__: l.code === 'en' ? '' : `<p class="translation-note">${l.dict['common.footer.translation']}</p>`,
      __page_script__: pageScript(page, base), __redirect__: l.folder === '' ? REDIRECT : '',
      ...l.dict,
    };
    // single-pass: just one scan over the template, with a replacer function — a dictionary value
    // containing {{...}} stays literal instead of being silently substituted on a second pass.
    html = html.replace(/\{\{([\w.]+)\}\}/g, (m, k) => (k in map ? map[k] : m));
    // markup for the phone rules (site/src/mark.mjs): chips and titles too long for one line
    html = markLongTitles(markLongChips(html));
    const leftover = html.match(/\{\{[\w.]+\}\}/);
    if (leftover) throw new Error(`${l.code}/${page}: placeholder with no value ${leftover[0]}`);
    writeFileSync(join(outDir, page), html);
  }
  console.log(`ok ${l.code} (${l.folder || 'root'})`);
}

// The HUD bundle (web/dist) gets published to site/app/, so /live-preview can mount the iframe
// on Pages WITHOUT Fastify. The SITE build copies what's already built — it doesn't call
// "npm --prefix web run build" itself, because that would chain the web/ toolchain (tsc+vite,
// needs web/node_modules) into every `node site/build.mjs`, even for someone only touching the
// other pages. Run the web build first; if it's missing, this warns and continues without
// site/app/ (with --deploy, it's an error and exit 1: site/app/ is derived/gitignored,
// deploying without a bundle gives a 404) — with a better message than crashing the whole
// build here. build.test.mjs proves the copy in case 1d (fake bundle via STATFEED_WEB_DIST:
// index rewritten to /app/assets/, the asset copied along with it, and no orphan left behind),
// and requires site/app/ only when web/dist exists.
// --deploy: the build becomes a pre-deploy step and a missing bundle is an ERROR (exit 1), not a
// warning — publishing without web/dist serves /app with a 404. STATFEED_WEB_DIST: the seam
// build.test.mjs uses to simulate this (guarded above). The error for the missing bundle is
// DEFERRED to the end of the file — see erroDeploy.
const WEB_DIST = process.env.STATFEED_WEB_DIST || join(SITE, '..', 'web', 'dist');
const APP_DIR = join(SITE, 'app');
let erroDeploy = null;
if (existsSync(join(WEB_DIST, 'index.html'))) {
  // A stale bundle would otherwise pass with exit 0 and publish an old HUD. Compares
  // the newest mtime of web/src/** OR shared/** (the bundle re-exports, e.g.
  // maskNames.ts -> shared/mask-names.ts) against the bundle's index; under --deploy it's a
  // deferred error (same deferred-error pattern used above: derived files still get regenerated).
  // Without --deploy it only warns.
  const srcMais = Math.max(mtimeMax(join(SITE, '..', 'web', 'src')), mtimeMax(join(SITE, '..', 'shared')));
  const distMtime = statSync(join(WEB_DIST, 'index.html')).mtimeMs;
  if (srcMais > distMtime) {
    const msg = `web/dist (${new Date(distMtime).toISOString()}) is older than web/src or shared/ (${new Date(srcMais).toISOString()}) — run "npm run build -w web" again.`;
    if (DEPLOY) erroDeploy = erroDeploy ?? msg; else console.warn(`warning: ${msg}`);
  }
  // cpSync does a MERGE, not a replace: without clearing first, the PREVIOUS bundle is left as an
  // orphan in site/app/assets/ and wrangler uploads it too (deploy has no .gitignore). site/app/
  // is derived, deleting it is safe — that's what case 1d of build.test.mjs checks.
  rmSync(APP_DIR, { recursive: true, force: true, maxRetries: 3 });
  cpSync(WEB_DIST, APP_DIR, { recursive: true });
  // web/vite.config.ts uses base '/' (the default) because the HUD is served from the root by
  // the local Fastify (server.ts) — but on Pages it lives at /app/. Rewriting it here, in the
  // copy, is cheaper than touching vite.config.ts and doesn't
  // change the artifact the local Fastify serves at all, only the published copy.
  const appIndexPath = join(APP_DIR, 'index.html');
  const rewritten = readFileSync(appIndexPath, 'utf8').replace(/((?:src|href)=")\/assets\//g, '$1/app/assets/');
  writeFileSync(appIndexPath, rewritten);
  console.log('ok app/ (web/dist copied to site/app/, /assets/ -> /app/assets/)');
} else {
  const falta = `${WEB_DIST} does not exist — run "npm run build -w web" first. ` +
    'The /live-preview page will reference /app/hud without the bundle existing (site/app/ missing).';
  // DEFERRED EXIT: exiting here would abort the build halfway through — the
  // i18n pages already rewritten, but site/live/latest.json, the EN-only pages, sitemap.xml,
  // robots.txt and site/latest.json were left over from the PREVIOUS run. The checkout came out
  // mixed, which is exactly the state someone would later commit. Holds the error and raises it
  // at the end, with everything regenerated.
  if (DEPLOY) erroDeploy = `error: ${falta}`;
  else console.warn(`warning: ${falta}`);
}

// site/live/latest.json: the real tape lives OUTSIDE git (it's the author's own recorded
// data) — site/live/*.ndjson is in the root .gitignore, only this pointer
// (~150 bytes) gets published. The pointer names the NEWEST tape that every lock accepts, newest by the
// `epoch` in its NAME (`session-<epoch>.ndjson`), never by mtime: a copy rejuvenates a file, the name does not.
// With none (no tape, or every tape refused — expired, unreadable name, a lock) it says `{ "fita": null }` and the
// /live-preview iframe asks the HUD for the showcase (`?vitrine=loop`, no `me=`).
// Zero has to say zero: a fixed example pointer would, once its recording passed the 90-day limit (lock 6), announce it as "the latest".
//
// STATFEED_SITE_LIVE_DIR: the checkout the author deploys from keeps a real tape between one deploy
// and the next (*.ndjson is gitignored, git never cleans it up), so a test run against the real
// site/live/ would depend on whatever tape happened to be sitting there. The seam lets the test
// isolate into its own directory; a real build never passes the env, so its behavior doesn't change.
const LIVE_DIR = process.env.STATFEED_SITE_LIVE_DIR || join(SITE, 'live');
// The zero state of the pointer (see above).
const ZERO_LATEST = { fita: null };

// Tape author: the gate (server/src/live-publish.ts, `tokenDe`) tokenizes every account of the real
// player as `<platform>|me|<n>` — never a third party. The REAL nicks are derived from the FILE
// ITSELF instead of hardcoded in the code: the nick stays out of the code.
// ALL distinct names of `|me|` players are collected (`ownerNames`), over the WHOLE tape, not just the first
// frame that has one: with two accounts under different nicks, relabeling only one would publish
// the other. The pure logic lives in site/tape-locks.mjs (unit-tested); a tape with no `|me|`
// player is the caller's decision (see the `lockNoOwner` check below).

// The real nick gets masked everywhere site/ can publish it, not only in the `&me=` query string —
// wrangler uploads the WHOLE site/live/ directory, so
// the .ndjson content itself has to stop naming the author too. Fixed label, same role `?me=<name>`
// already plays for `useFita.ts` (web/src/hud/fita/fita.ts#parseMeQuery): it resolves "which player
// is the author" by an exact string match against `players[].name` in the tape. Relabeling the tape's OWN
// copy of the name to this same constant keeps that match working with ZERO changes to the HUD —
// both sides of the comparison become the identical literal.
// (`OWNER_LABEL` = 'You', imported from ./tape-locks.mjs.)

// Swaps every occurrence of each real name for `OWNER_LABEL` in the tape file ON DISK, as a plain
// text substitution (`relabel`, tape-locks.mjs) — not a JSON.parse/re-stringify round trip,
// which would reformat whitespace no other code here relies on. `JSON.stringify` wraps both sides
// in matching quotes, so this only ever hits an EXACT quoted-string match, never a coincidental
// substring in an unrelated field. Catches every field the name can land in (players[].name, and
// the attacker/goal/feed/score copies `shared/mask-names.ts` also touches).
//
// Never touches the file when nothing changes on disk: build.mjs runs over the SAME site/live/ across
// many separate invocations (every dev build, every --deploy). An ALREADY-masked tape has no real name left, so a naive rewrite would
// write byte-identical content and still bump the mtime of the author's file. (The mtime does not pick the
// highlight or the date — the epoch in the name does — but a copy or backup tool still reads it.) Two guards, both cheap: skip the
// write outright when there's nothing to replace, and — belt and suspenders — restore the original mtime/atime on the rare write
// that DOES change content (a real, still-unmasked tape's first build), so masking is invisible to mtime on every run.
function mascararDonoNaFita(caminho, nomesReais) {
  const texto = readFileSync(caminho, 'utf8');
  const novoTexto = relabel(texto, nomesReais);
  if (novoTexto === texto) return; // no occurrence of a real name in this tape
  const { atime, mtime } = statSync(caminho);
  writeFileSync(caminho, novoTexto);
  utimesSync(caminho, atime, mtime);
}

mkdirSync(LIVE_DIR, { recursive: true });
const tapes = readdirSync(LIVE_DIR, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.ndjson')).map((e) => e.name);
// Lock 6 and the choice of the highlight read the NAME only (`tapeAge`, tape-locks.mjs): masking rewrites a tape (mtime = now) and a
// copy rejuvenates it, so the mtime tells nothing about when the recording was made.
const NOW = Date.now();
// Mask every tape in the directory, not only the newest — wrangler publishes the whole thing, so a
// tape left behind between deploys is still a public URL even when latest.json points elsewhere.
// Exact-case match only (whatever `ownerNames` returns, verbatim): the recorder already links every
// event to the same player by an exact `name`/`playerName` string (shared/mask-names.ts's `maskName`
// compares by strict `===`, never case-folded) — a nick echoed in more than one casing within a
// single match would already break that upstream linkage, before masking ever runs.
//
// Tape locks (fail closed — see tape-locks.mjs). Relabel EVERY tape first (the checks never leave a
// tape half-processed on disk), then check each one. Lock 1 always runs: a `|me|` name that survives
// relabeling is an error. EVERY lock runs in both modes and a tape any of them refuses is never the
// highlight: under --deploy each message is an error (all collected, the build fails ONCE at the end through the deferred
// `erroDeploy`); in the dev build each is a warning (file and reason, never a value) and the build goes on.
// Nothing here deletes, moves or rewrites a tape beyond the
// relabel above: a refused tape stays in site/live/ for its author to move out.
for (const f of tapes) {
  const nomes = ownerNames(readFileSync(join(LIVE_DIR, f), 'utf8'));
  if (nomes.length) mascararDonoNaFita(join(LIVE_DIR, f), nomes);
}
const refused = new Set();
const tapeErrors = [];
const refuse = (f, msg) => {
  refused.add(f);
  if (DEPLOY) tapeErrors.push(msg); else console.warn(`warning: ${msg.replace(/^error: /, '')}`);
};
// Lock 5: wrangler uploads site/live/ whole, so any entry that is not a *.ndjson tape or latest.json
// (a `.bak` copy, a folder, a link) would go out unchecked. Warning in the dev build.
for (const msg of lockStrayEntries(readdirSync(LIVE_DIR, { withFileTypes: true }).map((e) => ({ name: e.name, isFile: e.isFile() })))) {
  if (DEPLOY) tapeErrors.push(msg); else console.warn(`warning: ${msg.replace(/^error: /, '')}`);
}
for (const f of tapes) {
  const after = readFileSync(join(LIVE_DIR, f), 'utf8');
  const survivors = ownersWithoutLabel(after);
  // lock 1 is an ERROR in both modes: a real nick still in the tape means the relabel could not reach it
  if (survivors) { refused.add(f); tapeErrors.push(errorOwnerSurvived(f, survivors)); }
  // lock 6: age by the epoch in the name
  const old = lockAge(f, NOW);
  if (old) refuse(f, old);
  for (const msg of [lockUnparseable(f, after), lockUnknownShape(f, after), lockLooseName(f, after)]) if (msg) refuse(f, msg);
  if (lockNoOwner(f, after)) {
    if (DEPLOY) refuse(f, lockNoOwner(f, after));
    else {
      // with no `|me|` player in the roster, `me=` would silently disappear and the public
      // /live would show the "Which player are you?" banner over a real match — worse than the zero state.
      refused.add(f);
      console.warn(`warning: ${f} has no "|me|0" player (the gate's token, live-publish.ts) — without knowing which one is the real player, /live can't highlight this tape (it would show "Which player are you?" over the match). It is not the highlight.`);
    }
  }
}
if (tapeErrors.length) erroDeploy = [erroDeploy, ...tapeErrors].filter(Boolean).join('\n');
// "Newest" = the larger epoch in the NAME, among the tapes no lock refused (so every one has a readable, in-window epoch).
const newest = tapes.filter((f) => !refused.has(f))
  .map((f) => ({ f, epoch: tapeAge(f, NOW).epoch }))
  .sort((a, b) => b.epoch - a.epoch)[0] ?? null;
let meRotulo = null;
let liveLatest = ZERO_LATEST;
let motivoLatest = 'zero state, no tape every lock accepts';
if (newest) {
  // every tape that got here has at least one named `|me|` player (lock 2) and, after the relabel above, only OWNER_LABEL there
  meRotulo = OWNER_LABEL;
  liveLatest = { fita: `/live/${newest.f}`, gravadaEm: new Date(newest.epoch).toISOString() };
  motivoLatest = liveLatest.fita;
}
writeFileSync(join(LIVE_DIR, 'latest.json'), `${JSON.stringify(liveLatest, null, 2)}\n`);
console.log(`ok site/live/latest.json (${motivoLatest})`);

// EN-only pages: rendered ONCE at the root, outside the language loop above — no
// {{dict.*}}, no __head_i18n__ (zero hreflang), no __redirect__/__lang_switcher__. The text
// lives hardcoded in the template itself (there's no 11-language dictionary to keep in sync);
// title/description live here too, a single source also for the og:*/twitter:card block, so
// <title> and og:title don't drift apart.
const EN_ONLY_META = {
  'live-preview.html': {
    title: 'Live preview — Statfeed',
    desc: "The Statfeed HUD replaying a recording of the author's own matches, or a demo marked EXAMPLE when there is no recording. Not a live stream.",
  },
};
for (const page of EN_ONLY_PAGES) {
  const meta = EN_ONLY_META[page];
  let html = readFileSync(join(SITE, 'src', 'templates', page), 'utf8');
  const map = {
    __title__: meta.title,
    __meta_description__: meta.desc,
    // `me=`: the FIXED label (`OWNER_LABEL` above), never the real nick.
    // It still has to match exactly what's recorded in the .ndjson so "which one is real" resolves
    // by name (useFita.ts): the tape's own `|me|0` player was already relabeled to the SAME
    // constant by `mascararDonoNaFita()` above, so the two sides of that comparison agree. With no
    // real tape (the zero state, `meRotulo` null), the iframe asks for the showcase (`?vitrine=loop`) and carries neither
    // `fita=` nor `me=`: there is no recording to ask for and nobody to single out.
    __fita_src__: liveLatest.fita
      ? `/app/hud?fita=${liveLatest.fita}&amp;me=${encodeURIComponent(meRotulo)}`
      : '/app/hud?vitrine=loop',
    __head_canonical__: `<link rel="canonical" href="${url('', page)}">`,
    __head_seo__: [
      `<meta property="og:type" content="website">`,
      `<meta property="og:title" content="${meta.title}">`,
      `<meta property="og:description" content="${meta.desc}">`,
      `<meta property="og:image" content="${OG_IMAGE}">`,
      `<meta property="og:image:width" content="1920">`,
      `<meta property="og:image:height" content="1080">`,
      `<meta property="og:url" content="${url('', page)}">`,
      `<meta property="og:locale" content="en_US">`,
      `<meta name="twitter:card" content="summary_large_image">`,
    ].join('\n'),
  };
  html = html.replace(/\{\{([\w.]+)\}\}/g, (m, k) => (k in map ? map[k] : m));
  html = markLongTitles(markLongChips(html));
  const leftover = html.match(/\{\{[\w.]+\}\}/);
  if (leftover) throw new Error(`${page}: placeholder with no value ${leftover[0]}`);
  writeFileSync(join(SITE, page), html);
}
console.log(`ok EN-only: ${EN_ONLY_PAGES.join(', ')}`);

writeFileSync(join(SITE, 'sitemap.xml'), sitemap());
writeFileSync(join(SITE, 'robots.txt'), ROBOTS);
console.log('ok sitemap.xml + robots.txt');

// site/latest.json: canonical source for "is there a new version?" for update-check
// (worker/update-check) — a STATIC file served straight by the CDN, no Worker, no KV, no
// counting. The product version lives in the monorepo ROOT's package.json (workspaces:
// server+web). The two workspaces repeat the same number, because tools that read a single
// workspace (`npm sbom`) want one there, and server/test/install-policy.test.ts keeps the
// three equal. This file says the root's number; worker/update-check/README.md shows the
// same {"version":"x.y.z"} shape.
writeFileSync(join(SITE, 'latest.json'), `{"version":"${ROOT_PKG.version}"}\n`);
console.log(`ok site/latest.json (version ${ROOT_PKG.version})`);

// The tape-gate fence: the site is only static files, and the program that stops serving a recording after 90 days
// (site/_worker.js + site/_routes.json) is what makes the address close by itself. A folder that goes up without them opens it
// again in silence, so --deploy refuses. The folder is the site itself; the seam exists only for build.test.mjs.
if (DEPLOY) {
  const gateError = await gateFenceError(process.env.STATFEED_SITE_GATE_DIR || SITE, process.env.STATFEED_SITE_GATE_DIR || join(SITE, '..'));
  if (gateError) erroDeploy = [erroDeploy, gateError].filter(Boolean).join('\n');
}

// The folder that gets uploaded. The site folder holds sources next to what it serves, and uploading it whole
// served build.mjs, build.test.mjs, tape-locks.mjs and src/i18n/*.mjs as JavaScript. --deploy now assembles <repo>/dist/site from
// an allowlist (site/deploy-out.mjs) and the deploy command uploads THAT folder. Not assembled when anything above failed, and a
// folder left by an earlier run is removed then, so a failed build can never be followed by an upload of stale files.
const DEPLOY_OUT = process.env.STATFEED_SITE_OUT || join(SITE, '..', DEPLOY_OUT_REL);
if (DEPLOY) {
  // The same guard decides every removal of the folder, in the success path and in the error path (see `assertWipable`): a folder it
  // refuses is left exactly as it was, and the build says so.
  const wipe = { testFolder: Boolean(process.env.STATFEED_SITE_OUT), protect: [LIVE_DIR] };
  const failWith = (extra) => { erroDeploy = [erroDeploy, extra].filter(Boolean).join('\n'); };
  const removeOut = () => {
    try { removeDeployDir(DEPLOY_OUT, SITE, wipe); } catch (err) {
      if (!(err instanceof DeployOutError)) throw err;
      failWith(`error: ${err.message}; nothing was removed`);
    }
  };
  // The printed command uploads <repo>/dist/site with whatever wrangler `npx --no-install` finds: a real deploy refuses unless the
  // pinned one is installed in the tools folder. With a test output folder nothing can be uploaded by that command, so the check runs
  // there only when the test says where its tools folder is.
  if (process.env.STATFEED_DEPLOY_TOOLS_DIR || !process.env.STATFEED_SITE_OUT) {
    const wr = wranglerProblems(process.env.STATFEED_DEPLOY_TOOLS_DIR || join(SITE, '..', DEPLOY_TOOLS_REL));
    if (wr.length) failWith(`error: refusing to deploy without the pinned wrangler:\n${wr.map((p) => `  - ${p}`).join('\n')}`);
  }
  try {
    if (erroDeploy) {
      removeOut();
    } else {
      const built = buildDeployDir({
        siteDir: SITE, outDir: DEPLOY_OUT, ...wipe,
        folders: present.map((l) => l.folder), pages: PAGES, enOnlyPages: EN_ONLY_PAGES,
        liveDir: LIVE_DIR, tapes: tapes.filter((f) => !refused.has(f)), appDir: existsSync(APP_DIR) ? APP_DIR : null,
      });
      const problems = deployDirProblems(DEPLOY_OUT);
      const gateError = await gateFenceError(DEPLOY_OUT, DEPLOY_OUT, { bundled: true });
      if (problems.length) failWith(`error: the deploy folder ${DEPLOY_OUT} holds what must not be published:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
      if (gateError) failWith(gateError);
      if (erroDeploy) removeOut();
      else {
        console.log(`ok deploy folder ${DEPLOY_OUT} (${built.files.length} files)`);
        console.log(`upload THIS folder, never site/ (from the repository root):\n  ${DEPLOY_COMMAND}`);
        if (built.skippedMedia.length) console.warn(`warning: not deployed (no page names them): ${built.skippedMedia.join(', ')}`);
      }
    }
  } catch (err) {
    if (!(err instanceof DeployOutError)) throw err;
    failWith(`error: ${err.message}`);
  }
}

// End of the line for --deploy without a bundle: all the derived files above have been
// regenerated, now it actually fails.
if (erroDeploy) { console.error(erroDeploy); process.exit(1); }
