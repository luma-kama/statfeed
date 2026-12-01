// site/canary-lib.mjs — what the post-publish canary asks and how it judges (the command is site/canary.mjs).
// It asks the tape gate's address in the straight spelling AND in the spellings a file layer may normalize into it, because the
// gate only answers for the addresses the platform's router sends to it. Every refusal must come back WITHOUT a body: the gate's
// refusal has none, while a 404 page of the platform (or any other answer) has one — that is what tells "the gate answered" from
// "the site said no for another reason". One exception is deliberate: a spelling of a name that is meant to be delivered (the pointer,
// the young recording it names) that the platform only normalizes, by redirecting to the straight address of the same name, is
// accepted when the final answer is identical to the one the straight address gave in the same run (see `normalizedToStraight`);
// a recording the pointer names that is past its time (by the gate's own rule, `tapeAge`) gets no such exception. Three different
// failures are told apart in the output: an address that may have handed out the file (open: take the recordings off), one REFUSED BY
// SOMETHING ELSE (no address that should refuse handed out the file, but the gate was not what answered: it may not be published or
// called here; report it to whoever maintains the site), and CONTROLS that did not answer like the site (this includes a recording that
// is within its time and does not come out at its straight address, and a recording that cannot be judged). Read only: GET, nothing
// sent, nothing stored.
// THE CLOCK. A recording's age is judged at an instant, and the instant comes from a clock. Two clocks exist: this machine's, and the
// site's, read from the `Date` header of the first answer that carries one. It is ASSUMED, not proven, that this header is the time at
// which the answer was made and that it is the clock the gate uses (a cache may hand out an old copy of a page with its old `Date`).
// The first line of the output states the instants and whose clock is whose, and the line right before the verdict repeats them.
// THE RULE: what this run cannot judge is never green and never an order to take anything off. Where each case falls:
//   - a `Date` that cannot be read, or that is so early that a name derived from it would not be a valid name: not used, the machine
//     clock is the only one, and the output says why;
//   - a recording asked for by its real name (the one the pointer names, each name given by the caller) is judged by BOTH clocks when
//     there is a site clock. If they agree about whether it is within its time, it is judged as usual. If they disagree, it is NOT
//     judged: a failure of its own (CONTROL) says both instants, what each clock concludes and from when they agree;
//   - without a site clock, a recording that is within its time by this machine's clock but less than a day from its limit, and that
//     its straight address refuses, cannot be judged either (the same failure): the machine's clock alone cannot tell the gate being
//     right from the gate being wrong;
//   - the names made up for this run (expired ones) come from the EARLIER of the two clocks, so they are past their time by both;
//   - the two clocks further apart than CLOCK_LIMIT_MS: a separate WARNING line, printed up front and again before the verdict.
// Names to ask by name can also be given by the caller (`options.names`): see `parseTapeNames`.
import http from 'node:http';
import https from 'node:https';
import { tapeAge, RETENTION_MS } from './tape-locks.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
// a name past its time by a day; the number of days has one source, the gate's own rule
const EXPIRED_MS = RETENTION_MS + DAY_MS;
export const USER_AGENT = 'statfeed-canary/1';

/**
 * GET `path` on `base` WITHOUT letting the client touch the path: `//`, `%XX`, `..` and `\` leave exactly as written (a WHATWG
 * `fetch` would collapse dot segments and a URL parser would rewrite backslashes). Never follows a redirect. A fixed, neutral
 * User-Agent goes out (an edge may refuse a request that has none). One connection per request, closed after it, so nothing keeps
 * the process alive. Resolves, never rejects: a request that cannot be made is `{ status: 0, error }`.
 */
export function rawGet(base, path) {
  return new Promise((resolve) => {
    try {
      const u = new URL(base);
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.request({ protocol: u.protocol, hostname: u.hostname, port: u.port || undefined, path, method: 'GET', timeout: 15000, agent: false,
        headers: { 'user-agent': USER_AGENT, connection: 'close' } }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, type: String(res.headers['content-type'] || ''), location: String(res.headers.location || ''), date: String(res.headers.date || ''), body: Buffer.concat(chunks) }));
        res.on('error', (err) => resolve({ status: 0, error: String(err.message) }));
      });
      req.on('timeout', () => req.destroy(new Error('timeout after 15 s')));
      req.on('error', (err) => resolve({ status: 0, error: String(err.message) }));
      req.end();
    } catch (err) {
      resolve({ status: 0, error: String(err && err.message ? err.message : err) });
    }
  });
}

/**
 * Every spelling of `/live/<name>` the static layer might serve while the router does not see `/live/` in the raw address,
 * plus the near-misses. `straightWhenNormalized` = the platform may collapse it to the straight address before routing (or ignore it, like a
 * query), so a name that is legitimately served would be answered 200 there.
 */
export function spellings(name) {
  const dotted = name.replace('.', '%2E');
  const out = [
    ['encoded l', `/%6Cive/${name}`], ['encoded l (lower)', `/%6cive/${name}`], ['encoded i', `/l%69ve/${name}`],
    ['encoded slash', `/live%2F${name}`], ['encoded slash (lower)', `/live%2f${name}`], ['leading encoded slash', `/%2Flive/${name}`],
    ['double-encoded slash', `/live%252F${name}`], ['overlong slash', `/live%C0%AF${name}`],
    ['leading //', `//live/${name}`], ['leading ///', `///live/${name}`], ['inner //', `/live//${name}`],
    ['leading backslash', `/\\live/${name}`],
    ['encoded dot', `/live/${dotted}`], ['trailing slash', `/live/${name}/`], ['trailing dot', `/live/${name}.`], ['trailing ;x', `/live/${name};x`],
  ].map(([label, path]) => ({ label, path, straightWhenNormalized: false }));
  for (const [label, path] of [
    ['dot segment', `/x/../live/${name}`], ['encoded dot segment', `/%2e%2e/live/${name}`], ['encoded slash + dot segment', `/x/..%2flive/${name}`],
    ['walk from another name', `/live/latest.json/../${name}`], ['backslash', `/live\\${name}`],
  ]) out.push({ label, path, straightWhenNormalized: true });
  if (name !== 'latest.json') out.push({ label: 'query', path: `/live/${name}?x=1`, straightWhenNormalized: true });
  return out;
}

// What the output says at the end, by outcome (the command exits non-zero for every outcome but 'ok'). The canary FAILS CLOSED: the
// reassuring verdicts are only printed when every answer that was not the gate's is provably not a delivery, and neither of them
// says the gate was proven.
export const VERDICTS = Object.freeze({
  ok: 'CANARY OK: no address this run asked handed out a recording past its time, and the addresses that had to answer did. Proven here, at this address and at the instants stated on the lines above (which clocks they come from is the assumption stated there): the names made up for this run were refused in the straight spelling and in every disguised spelling asked, each with 404 and no body as the final answer (a spelling that redirects and ends in a bodiless 404 counts); the pointer was delivered; the two ordinary pages answered; and every recording asked for by its real name (the one the pointer names and the ones given as arguments, if there are any) was judged by the clocks above: any one within its time was delivered at its straight address (its line says until when), and any one past its time (a name whose epoch is in the future counts as past its time) was refused at its straight address and at every disguised spelling asked. The spellings in another letter case were only required not to hand out the file, for every name. Not proven: that the gate closes a real file, except for the recordings asked for by name that were in the published folder (a name made up for this run has no file behind it and gets the same bodiless 404 as any name that does not exist); that the bytes are gone (the gate stops delivering, it does not delete: they stay stored in the publication); copies kept elsewhere in the platform\'s network; the addresses of other publications and previews; addresses this run did not ask; what the platform does once its daily allowance of programs is used up; any recording in the published folder that the pointer does not name and that was not given as an argument; and that the site\'s clock is what the gate uses.',
  delivered: 'CANARY FAILED (DELIVERED OR CANNOT BE RULED OUT): an address that should refuse answered with something that may be the file, or an answer could not be judged. Proven: the addresses on the FAIL DELIVERED lines above did that (each line shows what the address answered), judged at the instants stated on the lines above. The FAIL REFUSED-BY-OTHER and FAIL CONTROL lines, if there are any, are not part of what is proven here: read each one as its own line says. Not proven: that the file itself was handed out, or that the gate is missing. What to do: first read the clock lines. If the clock in use is wrong by enough to change whether a recording on a FAIL DELIVERED line is past its time, the failure may not be real. If that clock is this machine\'s, correct it and run again. If it is the site\'s own (there is nothing to correct here), do not take anything off because of this run alone: keep this output and report it to whoever maintains the site. If the clocks are right, or the FAIL DELIVERED lines do not depend on them (names made up for this run, or a disguised spelling of the pointer or of a recording within its time), treat the address as open: take the recordings off (only the copies in the published folder, never the originals), publish again without them and run this check again. Publishing again does not close the matter: the earlier publication may stay reachable at its own address and may still hand the recording out until whoever maintains the site deletes it.',
  other: 'CANARY FAILED (REFUSED BY SOMETHING ELSE): every answer that was not the tape gate\'s was an error, the site\'s own page, or a spelling redirected to the straight address of a name that is meant to be delivered (the notes above say which); the pointer and a recording still within its time are meant to be delivered at their straight addresses (the lines above say whether they were), and among the addresses this run knew should refuse, none handed out the file, but the tape gate was NOT proven here: it may not be published at this address, or may not have been called for these spellings. A recording that cannot be judged is neither cleared nor accused (its straight address may have handed it out: its line says what it answered, and no conclusion is drawn), and a recording this run did not ask for by name was not judged. Do not consider this published. If a line above says a recording cannot be judged, follow what that line says (about the clocks and about telling whoever maintains the site). Report this output to whoever maintains the site.',
  control: 'CANARY FAILED (CONTROLS): something this run needed to judge did not answer like the site: the pointer, an ordinary page, an address that could not be asked, a recording within its time that did not come out at its straight address, or a recording that cannot be judged (the two clocks disagree about it, or it is too close to its limit for this machine\'s clock alone); the FAIL lines say which. Among the addresses this run knew should refuse, none handed out the file; the addresses it did not get to ask are unjudged, and a recording that cannot be judged is neither cleared nor accused (its straight address may have handed it out: the line says what it answered, and no conclusion is drawn). This run proves nothing about the tape gate. Do not consider this published. What to do: read the clock lines and the FAIL line. Check the address and the publication (a mistyped address or a site that is down ends here). If a recording cannot be judged, check this machine\'s date first and correct it if it is wrong; run again after the time the line gives only if both clocks are right as they are; and if the line says this address handed out a file that THIS MACHINE\'s clock calls past its time, and this machine\'s date and time are right, that recording may be coming out past its time: tell whoever maintains the site on the same day (a line that says the file is delivered by right, or that only the site\'s reported clock calls it past its time, does not ask for that warning as long as this machine\'s date and time are right: check them first). If a recording within its time did not come out, the cause may be the gate refusing it, a wrong date, or that the file is not in the published folder (a mistyped name, a copy already taken off).',
  broke: 'CANARY FAILED (DID NOT FINISH): the canary itself broke, so nothing can be concluded about the tape gate, about any address or about any recording (this output does not say how far the run had got, or whether its clock had been decided). Do not consider this published. Run it again; if it breaks again, report this output to whoever maintains the site.',
});

const MAX_HOPS = 4;
const isRedirect = (status) => status >= 300 && status < 400;

/**
 * GET `path` and FOLLOW redirects with the raw address, up to MAX_HOPS, only inside the same base. Returns the FINAL answer plus
 * `trail` (every address asked, in order), `middle` (every INTERMEDIATE redirect answer that carried a body, with its hop number: each
 * one is judged too, a redirect can hand out the file in its own body) and `unfollowable` (why it could not be followed to the end: no Location, a different
 * host, a loop, too many hops), or null.
 */
async function follow(get, root, path) {
  const trail = [];
  const middle = [];
  let cur = path;
  let r;
  for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
    r = await get(root, cur);
    trail.push(`${r.status} ${cur}`);
    if (r.status === 0 || !isRedirect(r.status)) return { ...r, trail, middle, unfollowable: null };
    if (r.body && r.body.length > 0) middle.push({ hop: hop + 1, line: `${r.status} ${cur}`, body: r.body });
    const loc = String(r.location || '');
    let next = null;
    // A browser reads `\` as `/`, strips leading spaces and control characters and drops tabs and line breaks anywhere, so a
    // destination such as `/\host`, `\\host` or ` //host` is ANOTHER host to it. The canary never asks another host and cannot judge
    // what is there: a destination with a backslash, a space or a control character is not followed (fail closed).
    if (!/[\\\u0000-\u0020\u007f]/.test(loc)) {
      if (loc.startsWith('/') && !loc.startsWith('//')) next = loc;
      else if (loc.startsWith(`${root}/`)) next = loc.slice(root.length);
      else if (loc && !/^[a-z][a-z0-9+.-]*:/i.test(loc) && !loc.startsWith('//')) {
        const folder = cur.split(/[?#]/)[0]; // the folder of the PATH: a `/` inside the query is not a folder
        next = `${folder.slice(0, folder.lastIndexOf('/') + 1)}${loc}`; // relative
      }
    }
    // A destination that is only a query or a fragment (`?x=1`, `#x`) means "the same path, another query" to a browser, an address
    // that is never asked here: not followed either.
    if (/^[?#]/.test(loc)) next = null;
    // a browser never sends the fragment: ask what it asks
    if (next !== null) next = next.split('#')[0];
    if (next === null) return { ...r, trail, middle, unfollowable: loc ? `the redirect leaves the address (${loc.length} characters)` : 'a redirect with no Location' };
    if (trail.some((t) => t.endsWith(` ${next}`))) return { ...r, trail, middle, unfollowable: 'the redirects loop' };
    cur = next;
  }
  return { ...r, trail, middle, unfollowable: `more than ${MAX_HOPS} redirects` };
}

// How far apart the site's clock and this machine's may be before the output says so on a line of its own. It has to be well above what
// a healthy run shows (the latency of a request, the 15 s timeout of `rawGet`, the error of a clock kept by a network time service) and
// far below the day by which this run keeps its expired names past the limit. Five minutes is both.
export const CLOCK_LIMIT_MS = 5 * 60 * 1000;

/** The only format a recording name is written in (`session-<epoch>.ndjson`: the epoch has 1 to 15 digits and no leading zero). */
const NAME_FORMAT = /^session-[1-9]\d{0,14}\.ndjson$/;

/**
 * Splits recording names given by the caller into `names` (valid, without repeats, in order) and `bad` (the 1-based positions of the
 * ones that are not in the format the build writes: a path, a different extension, a leading zero...). Nothing is asked for a bad name.
 */
export function parseTapeNames(args) {
  const names = []; const bad = [];
  (args || []).forEach((a, i) => {
    if (typeof a === 'string' && NAME_FORMAT.test(a)) { if (!names.includes(a)) names.push(a); } else bad.push(i + 1);
  });
  return { names, bad };
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HTTP_DATE = new RegExp(`^(${WEEKDAYS.join('|')}), (\\d{2}) (${MONTHS.join('|')}) (\\d{4}) (\\d{2}):(\\d{2}):(\\d{2}) GMT$`);

/**
 * A `Date` header in the one format a server writes (`Sun, 06 Nov 1994 08:49:37 GMT`) as ms since the Unix epoch, or null. Strict on
 * purpose: a day that does not exist, a weekday that does not match the date, a second 60 or any other spelling is unreadable, never guessed.
 */
export function parseHttpDate(text) {
  const m = typeof text === 'string' ? HTTP_DATE.exec(text) : null;
  if (!m) return null;
  const [, wd, dd, mon, yyyy, hh, mi, ss] = m;
  const ms = Date.UTC(Number(yyyy), MONTHS.indexOf(mon), Number(dd), Number(hh), Number(mi), Number(ss));
  const d = new Date(ms);
  if (Number.isNaN(ms) || d.getUTCDate() !== Number(dd) || d.getUTCMonth() !== MONTHS.indexOf(mon) || d.getUTCFullYear() !== Number(yyyy)
    || d.getUTCHours() !== Number(hh) || d.getUTCMinutes() !== Number(mi) || d.getUTCSeconds() !== Number(ss) || WEEKDAYS[d.getUTCDay()] !== wd) return null;
  return ms;
}

// every instant in the output is written the same way and says its zone: `2030-01-02 03:04:05 UTC` (the zone is UTC, not the local
// zone of whoever reads it: near midnight the date printed here may differ from the local one)
const iso = (ms) => (Number.isFinite(ms) ? `${new Date(ms).toISOString().slice(0, 19).replace('T', ' ')} UTC` : 'an unreadable date');
const span = (ms) => {
  const total = Math.floor(Math.abs(ms) / 1000);
  if (!(total >= 1)) return 'less than a second';
  const parts = [[Math.floor(total / 86400), 'd'], [Math.floor(total / 3600) % 24, 'h'], [Math.floor(total / 60) % 60, 'min'], [total % 60, 's']];
  return parts.filter(([n]) => n > 0).map(([n, u]) => `${n} ${u}`).join(' ');
};

/**
 * The instant this run judges ages at, and whose clock it is. `answers` are the site's answers in the order they were asked: the FIRST
 * one that carries a `Date` header decides (one source for the whole run). Returns { ms, source: 'site' | 'machine', why, machineMs, diffMs }.
 * A `Date` is used only when it is readable and not so early that the oldest name derived from it (400 days back) would not be a valid name.
 */
function decideClock(answers, machineMs) {
  const carrier = answers.find((r) => r && typeof r.date === 'string' && r.date !== '');
  const machine = (why, extra = {}) => ({ ms: machineMs, source: 'machine', why, machineMs, ...extra });
  if (!carrier) return machine('absent');
  const parsed = parseHttpDate(carrier.date);
  if (parsed === null) return machine('unreadable', { length: carrier.date.length });
  if (parsed - 400 * DAY_MS < 1) return machine('out of range', { headerMs: parsed });
  return { ms: parsed, source: 'site', machineMs, diffMs: parsed - machineMs };
}

/** The three texts that state the clock: the first line of the output, the divergence warning (or null) and the line before the verdict. */
function clockTexts(c) {
  const who = c.source === 'site' ? 'the site\'s reported clock (the Date header of its answer; assumed, not proven, to be the clock the gate uses)' : 'THIS MACHINE\'s clock';
  const used = c.source === 'site'
    ? `clock: this run judged ages at ${iso(c.ms)} by the site's reported clock; this machine's clock read ${iso(c.machineMs)}`
    : `clock: this run judged ages at ${iso(c.ms)} by the clock of this machine`;
  let first;
  let warning = null;
  if (c.source === 'site') {
    const diff = c.diffMs;
    const rel = !Number.isFinite(diff) ? 'this machine\'s clock could not be read, so the two cannot be compared'
      : Math.abs(diff) < 1000 ? 'the two clocks agree to the second'
        : `the site is ${span(diff)} ${diff > 0 ? 'ahead of' : 'behind'} this machine`;
    first = `clock: ages are judged at ${iso(c.ms)} by ${who}; this machine's clock reads ${iso(c.machineMs)}; ${rel}; a recording asked for by its real name is judged by both clocks, and is not judged at all when they disagree about it`;
    if (Number.isFinite(diff) && Math.abs(diff) > CLOCK_LIMIT_MS) {
      warning = `WARNING clocks differ by ${span(diff)} (the site is ${diff > 0 ? 'ahead of' : 'behind'} this machine; more than ${span(CLOCK_LIMIT_MS)} is not normal): one of the two is wrong. `
        + 'Check this machine\'s date first. If it is right, the Date header of the site is not the time of its answer (a copy kept by a cache, for example), or it is not the clock the gate uses: no age judgment of this run can be trusted. A recording asked for by its real name that the two clocks place on different sides of its limit is reported as not judged.';
    }
  } else {
    const why = c.why === 'absent' ? 'no answer of the site carried a Date header'
      : c.why === 'unreadable' ? `the Date header of the site could not be read (${c.length} characters)`
        : `the Date header of the site is a date that cannot be right (${iso(c.headerMs)})`;
    first = `clock: ages are judged at ${iso(c.ms)} by ${who}: ${why}, so the two clocks cannot be compared and a wrong clock on this machine would go unnoticed`;
  }
  return { first, warning, used };
}

// More failing addresses than this and the run says in short how many of each kind there were before the verdict.
const SUMMARY_FROM = 5;

/**
 * Runs every check against `base`. `get(base, path)` is injected for tests (a `get` that throws counts as a request that could not
 * be made). `now` is the clock of this machine (injected for tests); the instant ages are judged at comes from the site's `Date`
 * header when there is a readable one (see the top of this file). `options.names` = recording names to ask for by name, besides the one
 * the pointer names (see `parseTapeNames`; an invalid name throws before anything is asked).
 * Returns { ok, outcome, lines, clock, clockLine, warning, closing }: outcome is 'ok' | 'delivered' | 'other' | 'control' (the worst one
 * found, in that order of seriousness), each failing line starts "FAIL DELIVERED", "FAIL REFUSED-BY-OTHER" or "FAIL CONTROL".
 * Print `clockLine` first, then `warning` when there is one, then `lines`, then `closing` (a short summary when there are many failures,
 * the warning again, and the line that states the instant used), and the verdict last.
 */
export async function runCanary(base, rawGetImpl = rawGet, now = Date.now(), options = {}) {
  const extra = parseTapeNames(options.names);
  if (extra.bad.length > 0) throw new TypeError(`argument ${extra.bad.join(', ')}: not a recording name in the format session-<epoch>.ndjson`);
  const root = String(base).replace(/\/+$/, '');
  const get = async (b, path) => { try { return await rawGetImpl(b, path); } catch (err) { return { status: 0, error: String(err && err.message ? err.message : err) }; } };
  const ask = (path) => follow(get, root, path);
  const lines = [];
  const found = { delivered: false, other: false, control: false };
  const TAG = { delivered: 'DELIVERED', other: 'REFUSED-BY-OTHER', control: 'CONTROL' };
  const failures = []; // { kind, path }: every FAIL line starts with the address it is about
  const fail = (kind, text) => { found[kind] = true; failures.push({ kind, path: text.split(' ')[0] }); lines.push(`FAIL ${TAG[kind]} ${text}`); };
  const describe = (r) => {
    const last = r.status === 0 ? `could not be asked (${r.error})` : `${r.status}${r.body && r.body.length ? ` with a ${r.body.length}-byte body` : ' with no body'}`;
    return r.trail && r.trail.length > 1 ? `${r.trail.slice(0, -1).join(' -> ')} -> ${last}` : last;
  };

  // The site's own pages, asked first in this same run: a success whose BODY is one of these is the site answering, not the file
  // (judged by the body, never by the Content-Type header, which says whatever the answering layer says).
  const controls = [];
  for (const path of ['/', '/app/hud?fita=/live/x.ndjson&me=You']) controls.push([path, await ask(path)]);
  // `/` a second time: the proof that an answer is "the site's page" is byte equality with the first copy. An edge that injects
  // something that changes on every request (a script, a token) makes two copies differ, and then no success can be told from a
  // delivery by that proof. The comparison is NOT loosened; the run only says so (see the note at the end).
  const homeAgain = await ask('/');
  const homeFirst = controls[0][1];
  // the instant every age in this run is judged at: the site's clock when one of its answers carries a readable Date (ASSUMED to be the
  // clock the gate uses), the clock of this machine otherwise. The three answers above are the first ones, so it is known before any name is built.
  const clock = decideClock([controls[0][1], controls[1][1], homeAgain], now);
  const at = clock.ms;
  const clockWho = clock.source === 'site' ? 'the site\'s reported clock' : 'the clock of this machine';
  // the names made up for this run must be past their time by BOTH clocks, so they come from the earlier one
  const namesAt = clock.source === 'site' && Number.isFinite(now) ? Math.min(at, now) : at;
  const homeChanges = homeFirst.status === 200 && homeAgain.status === 200 && !homeFirst.unfollowable && !homeAgain.unfollowable
    && Buffer.compare(Buffer.from(homeFirst.body || ''), Buffer.from(homeAgain.body || '')) !== 0;
  const sitePages = controls.filter(([, r]) => r.status === 200 && !r.unfollowable && r.body && r.body.length > 0 && /text\/html/i.test(r.type || '')).map(([, r]) => r.body);
  const isSitePage = (r) => sitePages.some((b) => Buffer.compare(b, r.body) === 0);
  // a redirect on the way that carried a body which is not the site's own page (it may be the file: the client that does not follow
  // the redirect gets it)
  const leakingHop = (r) => (r.middle || []).find((m) => !sitePages.some((b) => Buffer.compare(b, m.body) === 0));

  // 'gate' = the gate's refusal (404, no body). 'other' = provably NOT a delivery: a final error (4xx/5xx, even a 404 with a body)
  // or a success whose body is the site's own page. 'delivered' = anything else, including every 2xx with a body that is not a site
  // page, a 2xx with no body, and any redirect that could not be followed to the end: when in doubt, the severe verdict.
  const classify = (r) => {
    if (r.unfollowable || leakingHop(r)) return 'delivered';
    if (r.status === 404 && (!r.body || r.body.length === 0)) return 'gate';
    if (r.status === 404 || (r.status >= 400 && r.status < 600)) return 'other';
    if (r.status >= 200 && r.status < 300 && r.body && r.body.length > 0 && isSitePage(r)) return 'other';
    return 'delivered';
  };
  // `lenient` (the case spellings): the gate's refusal or any provable non-delivery is fine; only a delivery fails
  // `straight` = { path, answer } for a name that EXISTS: the straight address and what it answered in this same run. A spelling that
  // the platform only normalizes, by redirecting to that very address, is not a delivery: the final request is the straight one, which
  // goes through the gate and is meant to be delivered. It holds only when ALL of these are true (otherwise nothing changes): (1) the
  // last address asked is, byte for byte, the straight address of the same name (no query, nothing else); (2) no hop on the way
  // carried a body that is not the site's page; (3) the path was followed to the end; (4) the final answer is identical to the
  // straight one asked in this run (same status, same bytes).
  const normalizedToStraight = (r, straight) => {
    if (!straight || r.status === 0 || r.unfollowable || leakingHop(r)) return false;
    if (!r.trail || r.trail.length < 2 || r.trail[r.trail.length - 1] !== `${r.status} ${straight.path}`) return false;
    return r.status === straight.answer.status && Buffer.compare(Buffer.from(r.body || ''), Buffer.from(straight.answer.body || '')) === 0;
  };
  const expectRefusal = async (path, what, lenient, straight) => {
    const r = await ask(path);
    if (r.status === 0) { fail('control', `${path} -> ${describe(r)}`); return false; }
    if (normalizedToStraight(r, straight)) {
      lines.push(`note ${path} -> ${describe(r)}: the platform normalizes this spelling by redirecting to the straight address, which answered the same here; not a delivery`);
      return 'normalized';
    }
    const kind = classify(r);
    if (kind === 'gate') return true;
    if (kind === 'delivered') { fail('delivered', `${path} -> ${describe(r)}${r.unfollowable ? ` (${r.unfollowable})` : ''}${leakingHop(r) ? ` (hop ${leakingHop(r).hop}, "${leakingHop(r).line}", carried a ${leakingHop(r).body.length}-byte body that is not the site's page)` : ''}, expected ${lenient ? 'anything but the file' : '404 with NO body'} (${what}): handed out something that may be the file, or could not be judged`); return false; }
    if (lenient) return true;
    fail('other', `${path} -> ${describe(r)}, expected 404 with NO body (${what}): not a delivery, but the tape gate is not what answered`);
    return false;
  };
  const batch = async (title, items, lenient = false, straight = null) => {
    let refused = 0; let normalized = 0;
    for (const { path, what } of items) {
      const v = await expectRefusal(path, what, lenient, straight);
      if (v === 'normalized') normalized += 1; else if (v) refused += 1;
    }
    if (refused + normalized !== items.length) return;
    // the summary says only what happened: how many the gate refused (or that were not the file) and how many a redirect led to the straight address
    const parts = [];
    if (refused > 0 || normalized === 0) parts.push(`${refused} address(es) -> ${lenient ? 'not the file' : '404, no body'}`);
    if (normalized > 0) parts.push(`${normalized} address(es) redirected to the straight address (see the notes)`);
    lines.push(`ok   ${title}: ${parts.join('; ')}`);
  };
  const caseSpellings = (name) => ['LIVE', 'Live'].map((d) => ({ path: `/${d}/${name}`, what: 'case spelling; nothing routes it, the file layer must not match it' }));

  // 1. straight spelling: a recording past its time, one long past, a name nobody writes
  await batch('straight spellings', [
    [`/live/session-${namesAt - EXPIRED_MS}.ndjson`, 'a recording past its 90 days'],
    [`/live/session-${namesAt - 400 * DAY_MS}.ndjson`, 'a recording long past its time'],
    ['/live/tape-a.ndjson', 'a name without a readable epoch'],
  ].map(([path, what]) => ({ path, what })));

  // 2. the pointer: it exists and has to be delivered, and its recording is whatever the pointer names
  const p = await ask('/live/latest.json');
  let pointer = null;
  try { pointer = JSON.parse(Buffer.from(p.body || '').toString('utf8')); } catch { /* checked below */ }
  if (p.status === 200 && !p.unfollowable && pointer && typeof pointer === 'object' && 'fita' in pointer) lines.push('ok   /live/latest.json -> 200 (the pointer is delivered)');
  else fail('control', p.status === 0 ? `/live/latest.json -> ${describe(p)}` : `/live/latest.json -> ${describe(p)}${p.status === 200 ? ', not the pointer' : ''}, expected 200 with the pointer: the tape gate must deliver it`);

  // 3. disguised spellings: of the pointer (which exists), of an expired name, and of the recording the pointer names
  let named = null;
  if (pointer && typeof pointer === 'object' && 'fita' in pointer && pointer.fita !== null) {
    // ONE rule for the format: the gate's (`tapeAge`: an epoch of 1 to 15 digits, no leading zero). A name of a plain shape that the
    // gate cannot read is a pointer the build never wrote (a failed control), and it is still asked: it must be refused like any expired name.
    const candidate = typeof pointer.fita === 'string' && /^\/live\/session-\d+\.ndjson$/.test(pointer.fita) ? pointer.fita.slice('/live/'.length) : null;
    if (candidate) named = candidate;
    if (!candidate || tapeAge(candidate, at).reason === 'unreadable') fail('control', `/live/latest.json names "fita" in a format the build never writes (${typeof pointer.fita === 'string' ? `${pointer.fita.length} characters` : typeof pointer.fita}): the pointer is not trustworthy`);
  }
  // The pointer is a static file: after day 90 it can still name a recording the gate refuses. The age comes from the gate's own
  // rule (`tapeAge`); a name that is not to be delivered is judged like any expired name, with no redirect exception.
  // The recordings asked for by name: the one the pointer names, then the ones the caller gave. Each is judged by the same rule
  // (`tapeAge` at the instant of this run): within its time = it must come out at its straight address and its spellings are judged like
  // the pointer's; past its time (or in the future) = nothing may deliver it, with no redirect exception.
  // When there is a site clock, the recording is judged by BOTH clocks. If they disagree about whether it is within its time, it is NOT
  // judged (`unjudged`): a failure of its own says why and from when the clocks agree, and nothing about it is green or an order to take
  // anything off.
  const recordings = [];
  const stateOf = (age) => (age.ok ? `within its time until ${iso(age.epoch + RETENTION_MS)}`
    : age.reason === 'future' ? 'not yet recorded (its name carries an epoch later than that instant)' : `past its time since ${iso(age.epoch + RETENTION_MS)}`);
  const addRecording = (name, via) => {
    const age = tapeAge(name, at);
    const machineAge = clock.source === 'site' ? tapeAge(name, now) : age;
    const unjudged = age.ok !== machineAge.ok;
    const tag = age.ok || unjudged ? '' : ' (past its time)';
    const who = via === 'pointer' ? `the recording the pointer names${tag}` : `the recording ${name} (given as an argument${tag ? ', past its time' : ''})`;
    recordings.push({ name, via, age, machineAge, unjudged, who, young: age.ok, delivered: false,
      straightTitle: via === 'pointer' ? 'the straight address of the recording the pointer names' : `the straight address of the recording ${name} (given as an argument)` });
  };
  if (named) addRecording(named, 'pointer');
  for (const n of extra.names) if (n !== named) addRecording(n, 'argument');
  // did an address of a recording past its time DELIVER it (counted around the batches that ask for it)?
  const deliveredCount = () => lines.filter((l) => l.startsWith('FAIL DELIVERED ')).length;
  const watchRec = async (rec, fn) => { const before = deliveredCount(); await fn(); if (deliveredCount() > before) rec.delivered = true; };
  for (const rec of recordings.filter((r) => !r.young && !r.unjudged)) {
    await watchRec(rec, () => batch(rec.straightTitle, [{ path: `/live/${rec.name}`, what: rec.via === 'pointer' ? 'a recording past its time that the pointer still names' : 'a recording past its time that was given as an argument' }]));
  }
  // what the straight address of an existing name answered in this run, only when it is a plain delivery (200, a body, no redirect)
  const plain = (a) => a.status === 200 && !a.unfollowable && a.trail.length === 1 && a.body && a.body.length > 0;
  const answered = (a) => `${describe(a)}${a.unfollowable ? ` (${a.unfollowable})` : ''} (what its straight address answered; no conclusion is drawn from it)`;
  // the clocks disagree about this recording: it is not judged, and nothing about it is green or an order to take anything off
  const cannotJudgeByClocks = async (rec) => {
    const a = await ask(`/live/${rec.name}`);
    const behind = Math.min(at, now);
    const eitherExpired = (!rec.age.ok && rec.age.reason === 'expired') || (!rec.machineAge.ok && rec.machineAge.reason === 'expired');
    const agreeAt = rec.age.epoch + (eitherExpired ? RETENTION_MS : 0);
    // the order of what to do: this machine's date first (a wrong date is settled at once); a time to run again only means something when
    // the clocks are not absurdly far apart; and when the straight address handed out a file that a clock calls past its time, say so
    const gap = Math.abs(at - now);
    const when = gap >= RETENTION_MS
      ? ` The clocks are ${span(at - now)} apart: check both clocks; no time to run again is given, because none would mean anything.`
      : ` The two clocks will agree about it once the earlier one reads ${iso(agreeAt)}, ${span(agreeAt - behind)} from now: run again after that, but only if both clocks are right as they are.`;
    // the same-day warning is only for the dangerous case: THIS MACHINE's clock calls the recording past its time and the address handed
    // it out. When only the site's reported clock calls it past its time, a machine whose date is right says it is within its time: the
    // file is delivered by right, and the line says so instead of raising a false alarm
    const machineSaysExpired = !rec.machineAge.ok && rec.machineAge.reason === 'expired';
    // "handed out" = the final answer is a 200 with a body that is not the site's own page, with or without a redirect on the way
    // (the dangerous case is not only the plain delivery: an address that redirects and ends in the file hands it out too)
    const gaveFile = a.status === 200 && !a.unfollowable && a.body && a.body.length > 0 && !isSitePage(a);
    let handedOut = '';
    if (gaveFile) {
      if (machineSaysExpired) handedOut = ' This address handed out a file that this machine\'s clock calls past its time: if this machine\'s date and time are right, tell whoever maintains the site on the same day; if they are not, correct them and run again.';
      else if (eitherExpired) handedOut = ` This address handed out a file that only the site's reported clock calls past its time; this machine's clock says it is ${stateOf(rec.machineAge)}${gap >= RETENTION_MS ? '; the two clocks are too far apart to say which of them is right: check both' : ', so if this machine\'s date and time are right the file is delivered by right; if they are not, correct them and run again'}.`;
    }
    fail('control', `/live/${rec.name} -> ${answered(a)}: cannot be judged: the site's reported clock (${iso(at)}) says ${rec.who} is ${stateOf(rec.age)}; this machine's clock (${iso(now)}) says it is ${stateOf(rec.machineAge)}; the two clocks differ by ${span(at - now)} and this recording is within that difference of the start or the end of its time. It is neither cleared nor accused. First check this machine's date and correct it if it is wrong: that settles it at once.${when}${handedOut}`);
  };
  // A recording within its time MUST come out at its straight address (a body that is not the site's own page). When it does not, the
  // run is not green. The one case that is not a plain failure is a recording less than a day short of its limit when only THIS machine's
  // clock exists (the site gave no usable clock): whatever its straight address answers, a clock that is a little behind turns a recording
  // past its time into one within it, so it cannot be judged (same failure, nothing green).
  const mustComeOut = async (rec) => {
    const path = `/live/${rec.name}`;
    const a = await ask(path);
    if (clock.source === 'machine' && at - rec.age.epoch >= RETENTION_MS - DAY_MS) {
      const limit = rec.age.epoch + RETENTION_MS;
      fail('control', `${path} -> ${answered(a)}: cannot be judged: by this machine's clock (${iso(at)}) ${rec.who} is within its time until ${iso(limit)}, less than a day from then, and the site gave no usable clock to compare with, so a machine clock that is a little behind would turn a recording past its time into one within it. It is neither cleared nor accused. First check this machine's date and correct it if it is wrong: that settles it at once. Run again after ${iso(limit)}, ${span(limit - at)} from now, only if this machine's clock is right as it is${plain(a) && !isSitePage(a) ? '; this address handed out a file, which is meant for a recording within its time: if this machine\'s date and time are right, the recording is delivered by right until that instant; if they are not, correct them and run again' : ''}`);
      return { skip: true };
    }
    if (plain(a) && !isSitePage(a)) { lines.push(`ok   ${path} -> 200 (${rec.who} is delivered; within its time until ${iso(rec.age.epoch + RETENTION_MS)})`); return { path, answer: a }; }
    fail('control', `${path} -> ${describe(a)}${a.unfollowable ? ` (${a.unfollowable})` : ''}, expected 200 with the recording: ${rec.who} is within its time at ${iso(at)} by ${clockWho}, and it did not come out at its straight address; either the gate refuses what it should deliver, or the date used here is wrong, or the file is not in the published folder (a mistyped name, a copy already taken off)`);
    return null;
  };
  const subjects = [{ who: 'the pointer', name: 'latest.json', exists: true, rec: null }, { who: 'an expired recording', name: `session-${namesAt - EXPIRED_MS}.ndjson`, exists: false, rec: null },
    ...recordings.map((rec) => ({ who: rec.who, name: rec.name, exists: rec.young, rec }))];
  for (const { who, name, exists, rec } of subjects) {
    if (rec && rec.unjudged) { await cannotJudgeByClocks(rec); continue; }
    let straight = null;
    if (name === 'latest.json') straight = plain(p) ? { path: '/live/latest.json', answer: p } : null;
    else if (exists) straight = await mustComeOut(rec);
    if (straight && straight.skip) continue;
    const watch = rec && !rec.young ? (fn) => watchRec(rec, fn) : (fn) => fn();
    await watch(async () => {
      await batch(`disguised spellings of ${who}`, spellings(name)
        .filter((s) => !(s.straightWhenNormalized && exists))
        .map((s) => ({ path: s.path, what: `${s.label}; ${exists ? 'the file exists' : 'past its time'}` })), false, straight);
      await batch(`case spellings of ${who}`, caseSpellings(name), true, straight);
    });
  }
  for (const rec of recordings.filter((r) => !r.young && !r.unjudged && r.age.reason !== 'unreadable')) {
    const why = rec.age.reason === 'future' ? 'its name carries an epoch in the future' : `it is ${RETENTION_MS / DAY_MS} days old or older`;
    const judged = clock.source === 'site'
      ? `judged at ${iso(at)} by ${clockWho}, which says it is ${stateOf(rec.age)}; this machine's clock (${iso(now)}) says it is ${stateOf(rec.machineAge)}; neither puts it within its time`
      : `judged at ${iso(at)} by ${clockWho}`;
    const subject = rec.via === 'pointer' ? 'the pointer names a recording past its time' : `the recording ${rec.name}, given as an argument, is past its time`;
    const fixClock = clock.source === 'site' ? 'if the site\'s reported clock is wrong there is nothing to correct here: keep this output and report it' : 'if that date is wrong, correct this machine\'s clock and run again';
    lines.push(rec.delivered
      ? `note ${subject} (${why}; ${judged}) and an address of it DELIVERED the file: that is a failure${rec.via === 'pointer' ? ', the player would play a recording the gate should refuse' : ''}; ${fixClock}`
      : `note ${subject} (${why}; ${judged}): it was judged like any expired recording, with no redirect exception; this alone is not a failure${rec.via === 'pointer' ? ' (the player falls back to the demonstration)' : ''}. A bodiless 404 shows that the gate closes this file only if it is in the published folder: a name without a file gets the same answer`);
  }
  if (!named && pointer && pointer.fita === null) lines.push('note the pointer names no recording (nothing is published): the spellings of a recording could not be asked');

  // 4. controls (asked first, reported here): ordinary pages must NOT be refused
  for (const [path, r] of controls) {
    if (r.status === 200 && !r.unfollowable && /text\/html/i.test(r.type || '')) lines.push(`ok   ${path} -> 200 html (control)`);
    else fail('control', `${path} -> ${describe(r)}, expected 200 html (control): an ordinary page of the site must not be refused`);
  }
  if (homeChanges) lines.push('note the site\'s page changes between requests: a success that is the site\'s page cannot be told from a delivery here');
  const outcome = found.delivered ? 'delivered' : found.other ? 'other' : found.control ? 'control' : 'ok';
  // what goes right before the verdict: a short summary when there are many failures (how many of each kind and the first address of
  // each), the clock warning again, and the line that states the instant used. The verdict is always the last line.
  const texts = clockTexts(clock);
  const closing = [];
  if (failures.length > SUMMARY_FROM) {
    const kinds = ['delivered', 'other', 'control'].filter((k) => failures.some((f) => f.kind === k));
    closing.push(`summary: ${failures.length} failing addresses: ${kinds.map((k) => { const of = failures.filter((f) => f.kind === k); return `${of.length} ${TAG[k]} (first: ${of[0].path})`; }).join('; ')}`);
  }
  if (texts.warning) closing.push(texts.warning);
  closing.push(texts.used);
  return { ok: outcome === 'ok', outcome, lines, clock, clockLine: texts.first, warning: texts.warning, closing };
}
