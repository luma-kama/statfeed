// server/src/redact.ts - what `--share` hides in the output of `doctor` and `setup`, so it can be pasted into a
// public issue. One rule for both programs:
//   - the user's home folder becomes `~`;
//   - the OS user name becomes `<user>` wherever it shows up INSIDE A PATH: as a whole folder name or as part of
//     one (`/mnt/jdoe-games`, `D:/jdoe_ssd`, `jdoe.bak`), but never as a piece of another word (`jdoes`, `xjdoe`,
//     `al` inside `local`) and never as a word of a sentence;
//   - this machine's name becomes `<host>` as the machine of a network path (`\\<host>\share`, `//<host>/share`).
// It changes what is SHOWN; the programs never change what they DO because of it.
import fs from 'node:fs';
import os from 'node:os';

/** What identifies the person running the program, as far as the text it prints is concerned. */
export interface Identity {
  /** The home folder, in every spelling this machine uses for it (env, resolved, symlink target). */
  homes: string[];
  /** The OS account name. */
  users: string[];
  /** This machine's name, in the spellings it is known by (its network name and the short form). */
  hosts?: string[];
  /** Windows paths ignore case. */
  caseInsensitive: boolean;
}

export function localIdentity(): Identity {
  const homes = new Set<string>();
  const addHome = (home: string | undefined): void => {
    if (!home) return;
    homes.add(home);
    try {
      homes.add(fs.realpathSync(home));
    } catch {
      // a home that cannot be resolved is still redacted by the spelling we have
    }
  };
  try {
    addHome(os.homedir());
  } catch {
    // no home folder to speak of
  }
  addHome(process.env.HOME);
  addHome(process.env.USERPROFILE);
  const users = new Set<string>();
  try {
    users.add(os.userInfo().username);
  } catch {
    // no passwd entry (a container with an arbitrary uid): the environment is all there is
  }
  for (const name of [process.env.USER, process.env.USERNAME, process.env.LOGNAME]) if (name) users.add(name);
  const hosts = new Set<string>();
  const addHost = (name: string | undefined): void => {
    const full = name?.trim();
    // "localhost" names no machine: hiding it would only damage URLs
    if (!full || /^localhost(\.|$)/i.test(full)) return;
    hosts.add(full);
    const short = full.split('.')[0];
    if (short) hosts.add(short);
  };
  try {
    addHost(os.hostname());
  } catch {
    // no name to hide
  }
  addHost(process.env.COMPUTERNAME);
  addHost(process.env.HOSTNAME);
  return { homes: [...homes], users: [...users], hosts: [...hosts], caseInsensitive: process.platform === 'win32' };
}

const escapeForRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ALNUM = '\\p{L}\\p{N}';
/** After a HOME folder: it must not run on into a longer name (`jdoe` is not `jdoe2` or `jdoe.bak`). */
const NAME_ENDS = '(?![\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}_-])';
const longestFirst = (a: string, b: string): number => b.length - a.length;

function homePattern(home: string): RegExp | null {
  const trimmed = home.replace(/[\\/]+$/, '');
  // a root ("/", "C:") is not a home: replacing it would eat every path
  if (!trimmed || /^[A-Za-z]:$/.test(trimmed)) return null;
  const windowsLike = /^[A-Za-z]:/.test(trimmed) || trimmed.startsWith('\\\\');
  // either slash style matches either style: the same folder is written both ways on Windows
  const source = trimmed.split(/[\\/]/).map(escapeForRegExp).join('[\\\\/]');
  return new RegExp(`${source}${NAME_ENDS}`, windowsLike ? 'giu' : 'gu');
}

/** The machine of a network path: `\\HOST\share`, `//HOST/share`, with or without the domain after the name. */
function hostPattern(host: string): RegExp | null {
  const name = host.trim();
  if (!name) return null;
  // two slashes that start the token (not the `//` after `https:`), the whole name, an optional domain, then a slash;
  // a machine's name is not case-sensitive anywhere
  return new RegExp(`(?<![${ALNUM}:/\\\\])([\\\\/]{2})${escapeForRegExp(name)}(?:\\.[A-Za-z0-9][A-Za-z0-9.-]*)?(?=[\\\\/])`, 'giu');
}

function userPattern(user: string, caseInsensitive: boolean): RegExp | null {
  // a name made of digits only would eat port numbers and ids in URLs and paths, and says nothing about a person
  if (!user || /^\p{N}+$/u.test(user)) return null;
  return new RegExp(`(?<![${ALNUM}])${escapeForRegExp(user)}(?![${ALNUM}])`, caseInsensitive ? 'giu' : 'gu');
}

/** Is the text from `start` to `end` part of a run of non-blank characters that holds a path separator? */
function insidePathToken(text: string, start: number, end: number): boolean {
  let from = start;
  while (from > 0 && !/\s/.test(text[from - 1])) from--;
  let to = end;
  while (to < text.length && !/\s/.test(text[to])) to++;
  return /[\\/]/.test(text.slice(from, to));
}

export function redactForSharing(text: string, who: Identity = localIdentity()): string {
  let out = text;
  // the home first (a home can live on a network share), then the machine of a network path (a machine's name can
  // contain the user's), then the user name wherever it is inside a path
  for (const home of [...who.homes].sort(longestFirst)) {
    const pattern = homePattern(home);
    if (pattern) out = out.replace(pattern, () => '~');
  }
  for (const host of who.hosts ?? []) {
    const pattern = hostPattern(host);
    if (pattern) out = out.replace(pattern, (_match: string, slashes: string) => `${slashes}<host>`);
  }
  for (const user of who.users) {
    const pattern = userPattern(user, who.caseInsensitive);
    if (!pattern) continue;
    out = out.replace(pattern, (match: string, offset: number, whole: string) =>
      insidePathToken(whole, offset, offset + match.length) ? '<user>' : match,
    );
  }
  return out;
}
