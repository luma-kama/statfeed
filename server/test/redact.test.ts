// server/test/redact.test.ts - the rule `--share` applies to the output of `doctor` and `setup`: the home folder
// becomes `~` and the OS user name becomes `<user>`. The rule itself, on text; what each program does with it is
// tested next to the program.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localIdentity, redactForSharing, type Identity } from '../src/redact.js';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const posix: Identity = { homes: ['/home/jdoe'], users: ['jdoe'], caseInsensitive: false };
// Windows paths are assembled from parts on purpose: the export scan refuses a literal personal-profile
// path in any public file, even an invented one, and a test fixture is a public file.
const win = (...parts: string[]): string => parts.join('\\');
const WIN_HOME = win('C:', 'Users', 'jdoe');
const windows: Identity = { homes: [WIN_HOME], users: ['jdoe'], caseInsensitive: true };

describe('redactForSharing (the rule)', () => {
  it('the home folder becomes ~ (every occurrence)', () => {
    expect(redactForSharing('config at /home/jdoe/.config/statfeed/config.json', posix)).toBe('config at ~/.config/statfeed/config.json');
    expect(redactForSharing('/home/jdoe/a and /home/jdoe/b', posix)).toBe('~/a and ~/b');
    expect(redactForSharing('write access to /home/jdoe.', posix)).toBe('write access to ~.');
    expect(redactForSharing('(/home/jdoe)', posix)).toBe('(~)');
  });

  it('the home is only the folder itself: a longer name is not "~..." (the user name inside it is hidden, see below)', () => {
    expect(redactForSharing('/home/jdoe2/x', posix)).toBe('/home/jdoe2/x'); // another, longer name: not the user at all
    expect(redactForSharing('/home/jdoe.bak/x', posix)).toBe('/home/<user>.bak/x');
    expect(redactForSharing('/home/jdoe-old/x', posix)).toBe('/home/<user>-old/x');
    expect(redactForSharing('/home/jdoe_/x', posix)).toBe('/home/<user>_/x');
  });

  it('the OS user name becomes <user> where it shows up outside the home, as a path component', () => {
    expect(redactForSharing('/run/media/jdoe/Games/SteamLibrary', posix)).toBe('/run/media/<user>/Games/SteamLibrary');
    expect(redactForSharing('/srv/jdoe', posix)).toBe('/srv/<user>');
  });

  it('the user name as a word in a sentence is not touched, and neither is a piece of another word', () => {
    expect(redactForSharing('the jdoe setting', posix)).toBe('the jdoe setting');
    expect(redactForSharing('/srv/jdoes/x /srv/xjdoe/x', posix)).toBe('/srv/jdoes/x /srv/xjdoe/x');
  });

  it('the home goes first; a later folder named like the user is hidden too', () => {
    expect(redactForSharing('/home/jdoe/jdoe/x', posix)).toBe('~/<user>/x');
  });

  it('Windows: either slash style, and the drive letter and folder names in any case', () => {
    const local = win(WIN_HOME, 'AppData', 'Local', 'statfeed');
    expect(redactForSharing(local, windows)).toBe(win('~', 'AppData', 'Local', 'statfeed'));
    expect(redactForSharing(local.replace(/\\/g, '/'), windows)).toBe('~/AppData/Local/statfeed');
    expect(redactForSharing(win('c:', 'users', 'JDOE', 'x'), windows)).toBe(win('~', 'x'));
  });

  it('Windows, simulated: the user name outside the home (a profile redirected to another drive) becomes <user>', () => {
    const redirected: Identity = { homes: [win('D:', 'profiles', 'jdoe')], users: ['jdoe'], caseInsensitive: true };
    expect(redactForSharing(win(WIN_HOME, 'AppData', 'Local', 'statfeed', 'config.json'), redirected)).toBe(
      win('C:', 'Users', '<user>', 'AppData', 'Local', 'statfeed', 'config.json'),
    );
    expect(redactForSharing(win('D:', 'profiles', 'jdoe', 'Documents'), redirected)).toBe(win('~', 'Documents'));
  });

  it('Windows home on a network share (UNC)', () => {
    const unc: Identity = { homes: ['\\\\server\\home\\jdoe'], users: ['jdoe'], caseInsensitive: true };
    expect(redactForSharing('\\\\server\\home\\jdoe\\x', unc)).toBe('~\\x');
  });

  it('a name with regular-expression characters is matched literally', () => {
    const odd: Identity = { homes: ['/home/j.doe+x'], users: ['j.doe+x'], caseInsensitive: false };
    expect(redactForSharing('/home/j.doe+x/a', odd)).toBe('~/a');
    expect(redactForSharing('/home/jXdoe+x/a', odd)).toBe('/home/jXdoe+x/a');
    expect(redactForSharing('/srv/j.doe+x/a', odd)).toBe('/srv/<user>/a');
  });

  it('accented names work', () => {
    const accented: Identity = { homes: ['/home/jos\u00e9'], users: ['jos\u00e9'], caseInsensitive: false };
    expect(redactForSharing('/home/jos\u00e9/x /srv/jos\u00e9/y /home/jos\u00e9s/z', accented)).toBe('~/x /srv/<user>/y /home/jos\u00e9s/z');
  });

  it('every spelling of the home is covered, the longest first', () => {
    const both: Identity = { homes: ['/home/jdoe', '/var/home/jdoe'], users: [], caseInsensitive: false };
    expect(redactForSharing('/var/home/jdoe/a /home/jdoe/b', both)).toBe('~/a ~/b');
  });

  it('a root is not a home: it would eat every path', () => {
    for (const root of ['/', 'C:\\', 'C:', '']) {
      const odd: Identity = { homes: [root], users: [], caseInsensitive: true };
      expect(redactForSharing('/usr/local/x C:\\Windows\\y', odd)).toBe('/usr/local/x C:\\Windows\\y');
    }
  });

  it('with nobody to hide it changes nothing', () => {
    const nobody: Identity = { homes: [], users: [], caseInsensitive: false };
    expect(redactForSharing('/home/jdoe/x', nobody)).toBe('/home/jdoe/x');
  });
});

describe('redactForSharing: the user name inside a folder name', () => {
  it('hides it wherever a letter or digit does not touch it: /mnt/<user>-games, D:/<user>_ssd, backup-<user>, <user>.bak', () => {
    expect(redactForSharing('/mnt/jdoe-games/steam/rocketleague', posix)).toBe('/mnt/<user>-games/steam/rocketleague');
    expect(redactForSharing('D:/jdoe_ssd/Games', posix)).toBe('D:/<user>_ssd/Games');
    expect(redactForSharing('/data/backup-jdoe/x', posix)).toBe('/data/backup-<user>/x');
    expect(redactForSharing('/data/old.jdoe.copy/x', posix)).toBe('/data/old.<user>.copy/x');
    expect(redactForSharing('/home/jdoe.bak/x /srv/jdoe.d/x', posix)).toBe('/home/<user>.bak/x /srv/<user>.d/x');
    expect(redactForSharing(win('E:', 'games-jdoe', 'steam'), windows)).toBe(win('E:', 'games-<user>', 'steam'));
  });

  it('but never a piece of a word: the name has to be bounded by non-alphanumerics on both sides', () => {
    expect(redactForSharing('/mnt/jdoes-games/x /mnt/xjdoe/x /mnt/jdoe2/x /mnt/2jdoe/x', posix)).toBe(
      '/mnt/jdoes-games/x /mnt/xjdoe/x /mnt/jdoe2/x /mnt/2jdoe/x',
    );
    const accented: Identity = { homes: [], users: ['jos\u00e9'], caseInsensitive: false };
    expect(redactForSharing('/mnt/jos\u00e9-games/x /mnt/jos\u00e9s/x /mnt/xjos\u00e9/x', accented)).toBe('/mnt/<user>-games/x /mnt/jos\u00e9s/x /mnt/xjos\u00e9/x');
  });

  it('a SHORT user name does not eat words: only a whole piece of a path token, never a word of a sentence', () => {
    const short: Identity = { homes: [], users: ['al'], caseInsensitive: false };
    // "all", "local", "share", "alice", "metal" keep their letters; only the folder named for the user changes
    expect(redactForSharing('/usr/local/share/al-games/x /home/alice/x /opt/metal/al', short)).toBe(
      '/usr/local/share/<user>-games/x /home/alice/x /opt/metal/<user>',
    );
    // in a sentence the name is just a word: all the local files, al, Al
    expect(redactForSharing('Close it, all the local files stay: al and metal', short)).toBe('Close it, all the local files stay: al and metal');
    // one letter is the extreme: still only inside a path
    const one: Identity = { homes: [], users: ['a'], caseInsensitive: false };
    expect(redactForSharing('Open a raw file at /srv/a/x and /srv/data/abc', one)).toBe('Open a raw file at /srv/<user>/x and /srv/data/abc');
  });

  it('a name made only of digits is left alone: it would eat port numbers and ids in URLs and paths', () => {
    const numeric: Identity = { homes: [], users: ['34531'], caseInsensitive: false };
    expect(redactForSharing('http://127.0.0.1:34531/api/ping and /srv/34531/x', numeric)).toBe('http://127.0.0.1:34531/api/ping and /srv/34531/x');
  });

  it('a name with a space is hidden inside a path, and stays when it is just two words', () => {
    const spaced: Identity = { homes: [], users: ['John Doe'], caseInsensitive: true };
    expect(redactForSharing(win('E:', 'profiles', 'John Doe', 'Games'), spaced)).toBe(win('E:', 'profiles', '<user>', 'Games'));
    expect(redactForSharing(win('E:', 'profiles', 'john doe-games', 'x'), spaced)).toBe(win('E:', 'profiles', '<user>-games', 'x'));
    expect(redactForSharing('John Doe wrote this', spaced)).toBe('John Doe wrote this');
  });

  it('a relative path that STARTS with the folder named after the user is hidden too (the separator is on its right)', () => {
    expect(redactForSharing('cd jdoe-games/data && ls jdoe_ssd/x', posix)).toBe('cd <user>-games/data && ls <user>_ssd/x');
  });
});

describe('redactForSharing: the machine name in a network path', () => {
  const host: Identity = { homes: [], users: ['jdoe'], hosts: ['DESKTOP-ABC123'], caseInsensitive: true };

  it('\\\\<host>\\share becomes \\\\<host>\\share with the name hidden, in either slash style and any case', () => {
    expect(redactForSharing('\\\\DESKTOP-ABC123\\games\\rocketleague', host)).toBe('\\\\<host>\\games\\rocketleague');
    expect(redactForSharing('//DESKTOP-ABC123/games/rocketleague', host)).toBe('//<host>/games/rocketleague');
    expect(redactForSharing('\\\\desktop-abc123\\games', host)).toBe('\\\\<host>\\games');
  });

  it('the domain that follows the name goes with it (\\\\<host>.corp.example\\share), and so does the user inside the path', () => {
    expect(redactForSharing('\\\\desktop-abc123.corp.example\\share\\jdoe\\x', host)).toBe('\\\\<host>\\share\\<user>\\x');
  });

  it('it is found after a quote, a parenthesis or a command, and in several places of one text', () => {
    expect(redactForSharing('del "\\\\DESKTOP-ABC123\\share\\a.lnk" (see \\\\DESKTOP-ABC123\\share)', host)).toBe(
      'del "\\\\<host>\\share\\a.lnk" (see \\\\<host>\\share)',
    );
  });

  it('only as the machine of a network path: not in a URL, not inside a longer name, not as a folder name', () => {
    expect(redactForSharing('https://desktop-abc123/x and http://DESKTOP-ABC123:8123/hud', host)).toBe('https://desktop-abc123/x and http://DESKTOP-ABC123:8123/hud');
    expect(redactForSharing('\\\\DESKTOP-ABC123-NAS\\share \\\\XDESKTOP-ABC123\\share', host)).toBe('\\\\DESKTOP-ABC123-NAS\\share \\\\XDESKTOP-ABC123\\share');
    expect(redactForSharing('/srv/DESKTOP-ABC123/x', host)).toBe('/srv/DESKTOP-ABC123/x');
  });

  it('the short and the long spelling of the name are both found, and no name means nothing is hidden', () => {
    const both: Identity = { homes: [], users: [], hosts: ['box', 'box.corp.example'], caseInsensitive: true };
    expect(redactForSharing('\\\\box.corp.example\\s \\\\box\\s', both)).toBe('\\\\<host>\\s \\\\<host>\\s');
    const none: Identity = { homes: [], users: [], caseInsensitive: true };
    expect(redactForSharing('\\\\box\\s', none)).toBe('\\\\box\\s');
  });

  it('a home on a network share is still "~" (the home rule goes first)', () => {
    const unc: Identity = { homes: ['\\\\DESKTOP-ABC123\\home\\jdoe'], users: ['jdoe'], hosts: ['DESKTOP-ABC123'], caseInsensitive: true };
    expect(redactForSharing('\\\\DESKTOP-ABC123\\home\\jdoe\\x \\\\DESKTOP-ABC123\\other', unc)).toBe('~\\x \\\\<host>\\other');
  });
});

describe('redactForSharing: the order of the rules', () => {
  it('a machine named after the user is ONE <host>, not "<user>-PC": the machine is hidden before the user name', () => {
    const same: Identity = { homes: [], users: ['jdoe'], hosts: ['jdoe-PC'], caseInsensitive: true };
    expect(redactForSharing('\\\\jdoe-PC\\share\\jdoe\\x', same)).toBe('\\\\<host>\\share\\<user>\\x');
  });
});

describe('localIdentity', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('never hides "localhost", whatever the environment says the machine is called (it would damage every URL)', () => {
    vi.stubEnv('HOSTNAME', 'localhost');
    vi.stubEnv('COMPUTERNAME', 'LOCALHOST.localdomain');
    expect((localIdentity().hosts ?? []).filter((h) => /^localhost(\.|$)/i.test(h))).toEqual([]);
  });

  it('knows the short form of a dotted name too (box.corp.example is also box)', () => {
    vi.stubEnv('HOSTNAME', 'box.corp.example');
    expect(localIdentity().hosts).toEqual(expect.arrayContaining(['box.corp.example', 'box']));
  });

  it('knows the name of this machine (and its short form), but never "localhost"', () => {
    const name = os.hostname();
    const who = localIdentity();
    if (/^localhost/i.test(name)) expect(who.hosts ?? []).not.toContain(name);
    else {
      expect(who.hosts).toContain(name);
      expect(who.hosts).toContain(name.split('.')[0]);
    }
    expect((who.hosts ?? []).some((h) => /^localhost$/i.test(h))).toBe(false);
  });

  it('the contract header of the doctor says what the rule does: inside a name, and the machine name', () => {
    const header = fs.readFileSync(path.join(SERVER, 'src', 'doctor.ts'), 'utf8').split('\n').slice(0, 24).join('\n');
    expect(header).toContain('<host>');
    expect(header).toMatch(/inside/);
    expect(header).toMatch(/--share/);
  });
});
