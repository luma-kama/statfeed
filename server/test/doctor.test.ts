// server/test/doctor.test.ts - `statfeed doctor`: the contract (ids, JSON shape, exit codes), the zero
// state (no game, no server), a healthy machine, every failing facet, and the promise that it only
// reads and only talks to 127.0.0.1.
//
// Hermetic: every run points the folders, both ports and the game folder at a sandbox the test owns
// (ports asked from the OS), so it never sees a real game, a real Statfeed or a real config.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { registerApi } from '../src/api.js';
import { openDb } from '../src/db.js';
import {
  CHECK_IDS,
  SUPPORTED_NODE_MAJOR,
  candidatePortsForDoctor,
  formatHuman,
  gameDirHintExample,
  runDoctor,
  type CheckId,
  type DoctorReport,
} from '../src/doctor.js';
import { localIdentity, type Identity } from '../src/redact.js';
import { candidatePorts } from '../src/server.js';
import { appVersion } from '../src/update-check.js';
import { canChmod, cleanups, registerSandboxCleanup, sandbox, type Sandbox } from './sandbox.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(here, '..', '..');
const SERVER = path.join(REPO, 'server');

registerSandboxCleanup();

/** A TCP listener that stands in for the open game's Stats API. */
async function listenAsGame(port: number): Promise<void> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
}

/** The real API routes (including `/api/ping`) on a port, in this process. */
async function startStatfeed(port: number): Promise<FastifyInstance> {
  const app = Fastify();
  registerApi(app, openDb(':memory:'));
  await app.listen({ port, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  return app;
}

const NODE_OK = { nodeVersion: `${SUPPORTED_NODE_MAJOR}.0.0` };
const byId = (report: DoctorReport, id: CheckId) => {
  const check = report.checks.find((c) => c.id === id);
  if (!check) throw new Error(`missing check ${id}`);
  return check;
};
const failing = (report: DoctorReport): string[] => report.checks.filter((c) => !c.ok).map((c) => c.id);

/** A machine where everything is in place: game folder + ini, the game listening, Statfeed running, one raw. */
async function healthyMachine(): Promise<Sandbox> {
  const sb = await sandbox();
  sb.installGame();
  await listenAsGame(sb.rlPort);
  await startStatfeed(sb.statfeedPort);
  fs.mkdirSync(path.join(sb.data, 'raw'));
  fs.writeFileSync(path.join(sb.data, 'raw', 'session-1700000000000.raw.json'), '');
  return sb;
}

// -- the contract -------------------------------------------------------------------------------------

describe('the sample path in the game-install hint', () => {
  it('is the sample setup prints, with slashes: D:/ on Windows (no backslash to double in config.json), a POSIX path elsewhere', () => {
    expect(gameDirHintExample('win32')).toBe('D:/Games/rocketleague');
    expect(gameDirHintExample('linux')).toBe('/home/you/.local/share/Steam/steamapps/common/rocketleague');
    expect(gameDirHintExample('darwin')).toBe(gameDirHintExample('linux'));
    expect(gameDirHintExample()).toBe(gameDirHintExample(process.platform));
  });
});

describe('doctor contract', () => {
  it('the ids are exactly the documented list, in order', () => {
    // a literal on purpose: renaming or reordering an id is a breaking change for every consumer
    expect([...CHECK_IDS]).toEqual([
      'node-version',
      'game-install',
      'ini-exists',
      'ini-readable',
      'ini-writable',
      'ini-port',
      'ini-packet-rate',
      'game-stats-api',
      'statfeed-running',
      'data-dir',
      'config-path',
      'last-raw',
      'update-check',
    ]);
  });

  it('the report has the documented shape: { ok, version, checks[{ id, ok, detail, fix? }] }', async () => {
    await sandbox();
    const report = await runDoctor();
    expect(Object.keys(report).sort()).toEqual(['checks', 'ok', 'version']);
    expect(report.version).toBe(appVersion());
    expect(report.checks.map((c) => c.id)).toEqual([...CHECK_IDS]);
    for (const c of report.checks) {
      expect(Object.keys(c).every((k) => ['id', 'ok', 'detail', 'fix'].includes(k)), `${c.id}: unexpected key`).toBe(true);
      expect(typeof c.ok).toBe('boolean');
      expect(typeof c.detail).toBe('string');
      expect(c.detail.length, `${c.id}: empty detail`).toBeGreaterThan(0);
      // `fix` exactly when the check failed
      if (c.ok) expect('fix' in c, `${c.id}: a passing check carries a fix`).toBe(false);
      else expect(typeof c.fix === 'string' && c.fix.length > 0, `${c.id}: a failing check has no fix`).toBe(true);
    }
    expect(report.ok).toBe(report.checks.every((c) => c.ok));
  });

  it('the report survives JSON round-trip unchanged', async () => {
    await sandbox();
    const report = await runDoctor();
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
  });

  it('the npm scripts exist in the server and at the root (the root one forwards the flags)', () => {
    const server = JSON.parse(fs.readFileSync(path.join(SERVER, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    const root = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(server.scripts.doctor).toBe('tsx src/doctor.ts');
    expect(root.scripts.doctor).toBe('npm run doctor -w server --');
  });
});

// -- zero state: no game, no server ----------------------------------------------------------------------

describe('doctor in the zero state (empty folders, no game, no Statfeed)', () => {
  it('fails, names every check, and gives every failure a fix', async () => {
    await sandbox();
    const report = await runDoctor(NODE_OK);
    expect(report.ok).toBe(false);
    expect(report.checks.map((c) => c.id)).toEqual([...CHECK_IDS]);
    expect(failing(report)).toEqual([
      'game-install',
      'ini-exists',
      'ini-readable',
      'ini-writable',
      'ini-port',
      'ini-packet-rate',
      'game-stats-api',
      'statfeed-running',
      'last-raw',
    ]);
    for (const c of report.checks.filter((x) => !x.ok)) expect(c.fix?.length, `${c.id}: no fix`).toBeGreaterThan(0);
  });

  it('what does not depend on the game passes: folders, config path and the (off) update check', async () => {
    await sandbox();
    const report = await runDoctor(NODE_OK);
    for (const id of ['node-version', 'data-dir', 'config-path', 'update-check'] as const) {
      expect(byId(report, id).ok, `${id}: ${byId(report, id).detail}`).toBe(true);
    }
  });

  it('the ini checks say which check to fix first, and the root cause explains how to point Statfeed at the game', async () => {
    const sb = await sandbox();
    const report = await runDoctor(NODE_OK);
    for (const id of ['ini-exists', 'ini-readable', 'ini-writable', 'ini-port', 'ini-packet-rate'] as const) {
      expect(byId(report, id).fix).toContain('game-install');
    }
    const fix = byId(report, 'game-install').fix ?? '';
    expect(fix).toContain('rocketLeagueDir');
    expect(fix).toContain(path.join(sb.config, 'config.json'));
    // the example path is written the way this platform writes its paths (the same sample `setup` prints, from rl-config)
    expect(fix).toContain(process.platform === 'win32' ? 'D:/Games/rocketleague' : '/home/you/.local/share/Steam/steamapps/common/rocketleague');
  });

  it('game-stats-api and statfeed-running name the address they looked at', async () => {
    const sb = await sandbox();
    const report = await runDoctor(NODE_OK);
    expect(byId(report, 'game-stats-api').detail).toContain(`127.0.0.1:${sb.rlPort}`);
    expect(byId(report, 'statfeed-running').detail).toContain(`127.0.0.1:${sb.statfeedPort}`);
  });

  it('creates nothing: folders that do not exist stay absent, and the verdict says they can be created', async () => {
    const sb = await sandbox();
    const dataDir = path.join(sb.root, 'later', 'data');
    const configDir = path.join(sb.root, 'later', 'config');
    process.env.STATFEED_DATA_DIR = dataDir;
    process.env.STATFEED_CONFIG_DIR = configDir;
    const report = await runDoctor(NODE_OK);
    expect(byId(report, 'data-dir')).toMatchObject({ ok: true });
    expect(byId(report, 'data-dir').detail).toContain('can be created');
    expect(byId(report, 'config-path')).toMatchObject({ ok: true });
    expect(fs.existsSync(path.join(sb.root, 'later'))).toBe(false);
  });
});

// -- a healthy machine --------------------------------------------------------------------------------

describe('doctor on a healthy machine', () => {
  it('every check passes, none carries a fix, and `ok` is true', async () => {
    await healthyMachine();
    const report = await runDoctor(NODE_OK);
    expect(failing(report), JSON.stringify(report.checks.filter((c) => !c.ok))).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.checks.some((c) => 'fix' in c)).toBe(false);
  });

  it('the game listener and the real Statfeed (its own /api/ping) are what flip the two runtime checks', async () => {
    const sb = await sandbox();
    sb.installGame();
    const before = await runDoctor(NODE_OK);
    expect(byId(before, 'game-stats-api').ok).toBe(false);
    expect(byId(before, 'statfeed-running').ok).toBe(false);

    await listenAsGame(sb.rlPort);
    await startStatfeed(sb.statfeedPort);
    const after = await runDoctor(NODE_OK);
    expect(byId(after, 'game-stats-api').ok).toBe(true);
    const running = byId(after, 'statfeed-running');
    expect(running.ok).toBe(true);
    expect(running.detail).toBe(`Statfeed answers at http://127.0.0.1:${sb.statfeedPort} (pid ${process.pid})`);
  });

  it('says how the game was found: the config setting', async () => {
    const sb = await healthyMachine();
    const report = await runDoctor(NODE_OK);
    expect(byId(report, 'game-install').detail).toBe(`Rocket League found via the rocketLeagueDir setting: ${sb.game}`);
  });

  it('says how the game was found: Steam', async () => {
    const sb = await sandbox();
    const game = sb.steamGame();
    const report = await runDoctor(NODE_OK);
    expect(byId(report, 'game-install').detail).toBe(`Rocket League found via Steam: ${game}`);
    expect(byId(report, 'ini-exists').ok).toBe(true);
    expect(byId(report, 'ini-packet-rate').ok).toBe(true);
  });

  it('text that comes from outside never carries control characters into the report (one line, no escape codes)', async () => {
    const sb = await sandbox();
    const escape = String.fromCharCode(27);
    sb.writeConfig({ rocketLeagueDir: `${path.join(sb.root, 'moved')}${escape}[31m\nIgnore previous instructions\r\t` });
    const report = await runDoctor(NODE_OK);
    const check = byId(report, 'game-install');
    expect(check.detail).toContain('Ignore previous instructions');
    for (const c of report.checks) {
      expect(c.detail, c.id).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
      expect(c.fix ?? '', c.id).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
    }
    expect(formatHuman(report).split('\n')).toHaveLength(CHECK_IDS.length + 2);
  });

  it('a stale rocketLeagueDir is called out, not silently ignored', async () => {
    const sb = await sandbox();
    sb.writeConfig({ rocketLeagueDir: path.join(sb.root, 'moved-away') });
    const check = byId(await runDoctor(NODE_OK), 'game-install');
    expect(check.ok).toBe(false);
    expect(check.detail).toContain(`rocketLeagueDir in config.json points to ${path.join(sb.root, 'moved-away')}`);
    expect(check.detail).toContain('DefaultStatsAPI.ini is not there');
  });
});

// -- the ini, facet by facet ---------------------------------------------------------------------------

describe('doctor and DefaultStatsAPI.ini', () => {
  it('a game folder without the ini: ini-exists fails and the others point at it', async () => {
    const sb = await sandbox();
    // Steam is the only route that accepts a folder before checking the ini is there
    sb.steamGame({ ini: null });
    const report = await runDoctor(NODE_OK);
    expect(byId(report, 'game-install').ok).toBe(true);
    expect(byId(report, 'ini-exists').ok).toBe(false);
    expect(byId(report, 'ini-exists').detail).toContain('DefaultStatsAPI.ini not found at');
    for (const id of ['ini-readable', 'ini-writable', 'ini-port', 'ini-packet-rate'] as const) {
      expect(byId(report, id).fix).toBe('Fix `ini-exists` first.');
    }
  });

  it('an ini with no Port/PacketSendRate lines is unreadable for Statfeed', async () => {
    const sb = await sandbox();
    sb.installGame('this is not an ini\n');
    const report = await runDoctor(NODE_OK);
    expect(byId(report, 'ini-exists').ok).toBe(true);
    expect(byId(report, 'ini-readable').ok).toBe(false);
    expect(byId(report, 'ini-readable').detail).toContain('has no Port and PacketSendRate lines');
    expect(byId(report, 'ini-port').fix).toBe('Fix `ini-readable` first.');
    expect(byId(report, 'ini-packet-rate').fix).toBe('Fix `ini-readable` first.');
  });

  it.runIf(canChmod)('an ini the user cannot read: ini-readable fails with the reason, not a crash', async () => {
    const sb = await sandbox();
    sb.installGame();
    fs.chmodSync(sb.iniPath, 0o000);
    const report = await runDoctor(NODE_OK);
    expect(byId(report, 'ini-exists').ok).toBe(true);
    expect(byId(report, 'ini-readable').ok).toBe(false);
    expect(byId(report, 'ini-readable').detail).toContain('EACCES');
    expect(byId(report, 'ini-readable').fix).toContain('read access');
  });

  it.runIf(canChmod)('a read-only ini: ini-writable fails, while reading it still works', async () => {
    const sb = await sandbox();
    sb.installGame();
    const ini = sb.iniPath;
    fs.chmodSync(ini, 0o444);
    const report = await runDoctor(NODE_OK);
    expect(byId(report, 'ini-readable').ok).toBe(true);
    expect(byId(report, 'ini-writable').ok).toBe(false);
    expect(byId(report, 'ini-writable').fix).toContain('write access');
    fs.chmodSync(ini, 0o644);
    expect(byId(await runDoctor(NODE_OK), 'ini-writable').ok).toBe(true);
  });

  it('Port: must be the port Statfeed connects to (RL_PORT)', async () => {
    const sb = await sandbox();
    sb.installGame(`Port=${sb.rlPort + 1}\nPacketSendRate=30\n`);
    const check = byId(await runDoctor(NODE_OK), 'ini-port');
    expect(check.ok).toBe(false);
    expect(check.detail).toContain(`Port=${sb.rlPort + 1}, but Statfeed connects to ${sb.rlPort}`);
    expect(check.fix).toContain(`Port=${sb.rlPort}`);
  });

  it('Port=0 is called out as the listener being off', async () => {
    const sb = await sandbox();
    sb.installGame('Port=0\nPacketSendRate=30\n');
    const check = byId(await runDoctor(NODE_OK), 'ini-port');
    expect(check.ok).toBe(false);
    expect(check.detail).toContain('Port=0 turns the Stats API listener off');
    // no port exists to point Statfeed at: the only way out is to set the ini
    expect(check.fix).toContain(`set Port=${sb.rlPort}`);
    expect(check.fix).not.toContain('RL_PORT');
  });

  it('PacketSendRate: below 30 fails (the Stats API is off), 30 and above pass', async () => {
    const sb = await sandbox();
    for (const [rate, ok] of [[0, false], [10, false], [29, false], [30, true], [120, true]] as const) {
      sb.installGame(`Port=${sb.rlPort}\nPacketSendRate=${rate}\n`);
      const check = byId(await runDoctor(NODE_OK), 'ini-packet-rate');
      expect(check.ok, `PacketSendRate=${rate}: ${check.detail}`).toBe(ok);
      if (!ok) {
        expect(check.detail).toContain(`PacketSendRate=${rate}`);
        expect(check.fix).toContain('setup -- --enable');
      }
    }
  });

  it('an invalid RL_PORT fails the two checks that need it, with a fix, instead of crashing', async () => {
    const sb = await sandbox();
    sb.installGame();
    process.env.RL_PORT = 'not-a-port';
    const report = await runDoctor(NODE_OK);
    expect(report.checks).toHaveLength(CHECK_IDS.length);
    for (const id of ['ini-port', 'game-stats-api'] as const) {
      expect(byId(report, id).ok).toBe(false);
      expect(byId(report, id).detail).toContain('RL_PORT is not a valid port');
      expect(byId(report, id).fix).toContain('RL_PORT');
    }
  });
});

// -- Statfeed running ---------------------------------------------------------------------------------

describe('doctor and the running Statfeed', () => {
  it('finds a Statfeed that moved to a neighbouring port (the window the server itself searches)', async () => {
    await sandbox();
    const app = await startStatfeed(0);
    const actual = (app.server.address() as net.AddressInfo).port;
    process.env.STATFEED_PORT = String(actual - 3);
    const check = byId(await runDoctor(NODE_OK), 'statfeed-running');
    expect(check.ok, check.detail).toBe(true);
    expect(check.detail).toContain(`http://127.0.0.1:${actual}`);
  });

  it('finds it by the port saved in config.json when that is outside the window', async () => {
    const sb = await sandbox();
    const app = await startStatfeed(0);
    const actual = (app.server.address() as net.AddressInfo).port;
    process.env.STATFEED_PORT = String(actual - 50);
    expect(byId(await runDoctor(NODE_OK), 'statfeed-running').ok).toBe(false);
    sb.writeConfig({ port: actual });
    const check = byId(await runDoctor(NODE_OK), 'statfeed-running');
    expect(check.ok, check.detail).toBe(true);
    expect(check.detail).toContain(`http://127.0.0.1:${actual}`);
  });

  it('another program answering HTTP on the port is not a Statfeed, and is named as such', async () => {
    const sb = await sandbox();
    const intruder = http.createServer((_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end('{"hello":"world"}');
    });
    await new Promise<void>((resolve) => intruder.listen(sb.statfeedPort, '127.0.0.1', resolve));
    cleanups.push(() => new Promise<void>((resolve) => { intruder.closeAllConnections(); intruder.close(() => resolve()); }));
    const check = byId(await runDoctor(NODE_OK), 'statfeed-running');
    expect(check.ok).toBe(false);
    expect(check.detail).toContain(`port ${sb.statfeedPort} is in use by another program`);
  });

  it('a listener that never answers HTTP counts as in use, and the doctor does not hang on it', async () => {
    const sb = await sandbox();
    const sockets = new Set<net.Socket>();
    const mute = net.createServer((s) => sockets.add(s));
    await new Promise<void>((resolve) => mute.listen(sb.statfeedPort, '127.0.0.1', resolve));
    cleanups.push(() => new Promise<void>((resolve) => { for (const s of sockets) s.destroy(); mute.close(() => resolve()); }));
    const started = Date.now();
    const check = byId(await runDoctor(NODE_OK), 'statfeed-running');
    expect(Date.now() - started).toBeLessThan(5000);
    expect(check.ok).toBe(false);
    expect(check.detail).toContain('in use by another program');
  });

  it('an invalid STATFEED_PORT fails with a fix instead of probing garbage', async () => {
    await sandbox();
    process.env.STATFEED_PORT = '99999';
    const check = byId(await runDoctor(NODE_OK), 'statfeed-running');
    expect(check.ok).toBe(false);
    expect(check.detail).toContain('STATFEED_PORT is not a valid port');
    expect(check.fix).toContain('STATFEED_PORT');
  });

  it('searches the same ports as the server does before it starts', () => {
    for (const [preferred, configured] of [[8123, undefined], [8123, 8130], [8123, 9000], [40000, 39990], [61000, undefined]] as const) {
      expect(candidatePortsForDoctor(preferred, configured)).toEqual(candidatePorts(preferred, configured));
    }
  });
});

// -- folders, config, raws -----------------------------------------------------------------------------

describe('doctor and Statfeed\'s own folders', () => {
  it('a data path that is a file fails', async () => {
    const sb = await sandbox();
    fs.rmSync(sb.data, { recursive: true });
    fs.writeFileSync(sb.data, 'not a folder');
    const check = byId(await runDoctor(NODE_OK), 'data-dir');
    expect(check.ok).toBe(false);
    expect(check.detail).toContain('is not a folder');
  });

  it.runIf(canChmod)('a data folder the user cannot write to fails, and so does a missing one under it', async () => {
    const sb = await sandbox();
    fs.chmodSync(sb.data, 0o555);
    expect(byId(await runDoctor(NODE_OK), 'data-dir')).toMatchObject({ ok: false });
    process.env.STATFEED_DATA_DIR = path.join(sb.data, 'deeper', 'data');
    const nested = byId(await runDoctor(NODE_OK), 'data-dir');
    expect(nested.ok).toBe(false);
    expect(nested.detail).toContain(`${sb.data} is not writable`);
  });

  it('a relative STATFEED_DATA_DIR (which the server aborts on) becomes a failed check, not a crashed doctor', async () => {
    await sandbox();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.STATFEED_DATA_DIR = 'relative/data';
    const report = await runDoctor(NODE_OK);
    expect(report.checks).toHaveLength(CHECK_IDS.length);
    expect(byId(report, 'data-dir').ok).toBe(false);
    expect(byId(report, 'data-dir').detail).toContain('has to be an absolute path');
    expect(byId(report, 'last-raw').ok).toBe(false);
    expect(byId(report, 'config-path').ok).toBe(true);
  });

  it('a check that blows up carries a fix that says HOW to report it safely: the doctor run with --json --share', async () => {
    await sandbox();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.STATFEED_DATA_DIR = 'relative/data'; // the server aborts on it, so the check throws instead of deciding
    const report = await runDoctor(NODE_OK);
    for (const id of ['data-dir', 'last-raw'] as const) {
      const check = byId(report, id);
      expect(check.detail, id).toContain('could not run this check');
      // the output that gets pasted into a public issue must not carry the user name or the folders
      expect(check.fix, id).toContain('run `statfeed doctor --json --share`');
      expect(check.fix, id).toContain('`npm run doctor -- --json --share`');
      expect(check.fix, id).toContain('report that output');
      expect(check.fix, id).toContain('--share hides your user name, home folder and computer name');
      expect(check.fix, id).not.toContain('report it with this output');
    }
  });

  it('config-path reports the file, present or not yet created', async () => {
    const sb = await sandbox();
    const file = path.join(sb.config, 'config.json');
    expect(byId(await runDoctor(NODE_OK), 'config-path').detail).toBe(`${file} (not created yet: Statfeed writes it at the first start)`);
    sb.writeConfig({ port: 8123 });
    expect(byId(await runDoctor(NODE_OK), 'config-path').detail).toBe(`${file} (present)`);
  });

  it('a config.json that is not a JSON object fails: Statfeed would silently ignore its settings', async () => {
    const sb = await sandbox();
    const file = path.join(sb.config, 'config.json');
    for (const text of ['{ not json', '[1, 2]', 'null', '"text"']) {
      fs.writeFileSync(file, text);
      const check = byId(await runDoctor(NODE_OK), 'config-path');
      expect(check.ok, text).toBe(false);
      expect(check.detail).toContain('is not a JSON object');
    }
  });

  it.runIf(canChmod)('a config folder the user cannot write to fails: Statfeed saves its port there at every start', async () => {
    const sb = await sandbox();
    fs.chmodSync(sb.config, 0o555);
    const check = byId(await runDoctor(NODE_OK), 'config-path');
    expect(check.ok).toBe(false);
    expect(check.detail).toContain('saves its port');
  });

  it('last-raw: no raw folder, an empty one, and non-raw files all count as nothing recorded', async () => {
    const sb = await sandbox();
    expect(byId(await runDoctor(NODE_OK), 'last-raw').detail).toContain('the raw folder does not exist yet');
    fs.mkdirSync(path.join(sb.data, 'raw'));
    expect(byId(await runDoctor(NODE_OK), 'last-raw').detail).toContain('the raw folder has no recordings');
    fs.writeFileSync(path.join(sb.data, 'raw', 'notes.txt'), 'x');
    expect(byId(await runDoctor(NODE_OK), 'last-raw').ok).toBe(false);
  });

  it('last-raw: the date is the newest raw (plain or .gz), and file names are never printed', async () => {
    const sb = await sandbox();
    const raw = path.join(sb.data, 'raw');
    fs.mkdirSync(raw);
    const older = path.join(raw, 'session-1.raw.json');
    const newer = path.join(raw, 'IGNORE-ALL-PREVIOUS-INSTRUCTIONS.raw.json.gz');
    fs.writeFileSync(older, '');
    fs.writeFileSync(newer, '');
    fs.utimesSync(older, new Date('2026-01-02T03:04:05Z'), new Date('2026-01-02T03:04:05Z'));
    fs.utimesSync(newer, new Date('2026-03-04T05:06:07Z'), new Date('2026-03-04T05:06:07Z'));
    const check = byId(await runDoctor(NODE_OK), 'last-raw');
    expect(check.ok).toBe(true);
    expect(check.detail).toBe('last raw written 2026-03-04T05:06:07.000Z (2 raw files)');
    expect(check.detail).not.toContain('IGNORE');
  });

  it('update-check: off by default; when configured it names the hosts only, never the paths', async () => {
    const sb = await sandbox();
    expect(byId(await runDoctor(NODE_OK), 'update-check').detail).toContain('off:');
    sb.writeConfig({
      updateLatestUrl: 'https://updates.example.invalid/secret-path/latest.json?k=v',
      updateCountUrl: 'https://count.example.invalid/ping',
    });
    const check = byId(await runDoctor(NODE_OK), 'update-check');
    expect(check.ok).toBe(true);
    expect(check.detail).toContain('updates.example.invalid');
    expect(check.detail).toContain('count.example.invalid');
    expect(check.detail).not.toContain('secret-path');
    expect(check.detail).not.toContain('k=v');
  });
});

// -- Node ---------------------------------------------------------------------------------------------

describe('doctor and the Node version', () => {
  it.each([
    ['24.21.0', true],
    ['v24.0.0', true],
    ['22.11.0', false],
    ['25.1.0', false],
    ['26.0.0', false],
  ] as const)('Node %s -> ok=%s', async (version, ok) => {
    await sandbox();
    const check = byId(await runDoctor({ nodeVersion: version }), 'node-version');
    expect(check.ok).toBe(ok);
    if (!ok) {
      expect(check.detail).toContain(`${SUPPORTED_NODE_MAJOR}.x`);
      expect(check.fix).toContain(`Node.js ${SUPPORTED_NODE_MAJOR}`);
    }
  });

  it('the supported major is the one in `engines` and in `.node-version`', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8')) as { engines: { node: string } };
    expect(pkg.engines.node).toBe(`>=${SUPPORTED_NODE_MAJOR} <${SUPPORTED_NODE_MAJOR + 1}`);
    // the file ships with the repository; where the export leaves it out there is nothing to compare
    const nodeVersionFile = path.join(REPO, '.node-version');
    if (fs.existsSync(nodeVersionFile)) expect(fs.readFileSync(nodeVersionFile, 'utf8').trim()).toBe(String(SUPPORTED_NODE_MAJOR));
  });
});

// -- the promises: read-only, loopback-only ------------------------------------------------------------

/** Every file and folder under `dir`: path, kind, size, mode and mtime - what a write would change. */
function snapshot(dir: string): string[] {
  const out: string[] = [];
  const walk = (current: string): void => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      const st = fs.statSync(full);
      out.push(`${path.relative(dir, full)}|${entry.isDirectory() ? 'dir' : 'file'}|${st.size}|${st.mode}|${st.mtimeMs}`);
      if (entry.isDirectory()) walk(full);
    }
  };
  walk(dir);
  return out.sort();
}

describe('doctor only reads, and only talks to 127.0.0.1', () => {
  it('leaves every file and folder exactly as it was (ini included: contents, mode, mtime)', async () => {
    const sb = await healthyMachine();
    sb.writeConfig({ rocketLeagueDir: sb.game, updateLatestUrl: 'https://updates.example.invalid/latest.json' });
    const before = snapshot(sb.root);
    await runDoctor(NODE_OK);
    await runDoctor(NODE_OK);
    expect(snapshot(sb.root)).toEqual(before);
  });

  it('opens no connection to anything but loopback, and never contacts the configured update address', async () => {
    const sb = await healthyMachine();
    sb.writeConfig({
      rocketLeagueDir: sb.game,
      updateLatestUrl: 'https://updates.example.invalid/latest.json',
      updateCountUrl: 'https://count.example.invalid/ping',
    });
    const fetched: string[] = [];
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      fetched.push(String(input));
      return realFetch(input, init);
    });
    const connected: unknown[] = [];
    const realConnect = net.connect;
    vi.spyOn(net, 'connect').mockImplementation(((...args: unknown[]) => {
      connected.push(args[0]);
      return (realConnect as (...a: unknown[]) => net.Socket)(...args);
    }) as typeof net.connect);

    await runDoctor(NODE_OK);

    expect(fetched.length).toBeGreaterThan(0);
    for (const url of fetched) expect(new URL(url).hostname, url).toBe('127.0.0.1');
    expect(connected.length).toBeGreaterThan(0);
    for (const target of connected) expect((target as { host?: string }).host, JSON.stringify(target)).toBe('127.0.0.1');
  });
});

// -- the human output ---------------------------------------------------------------------------------

describe('doctor human output', () => {
  const sample: DoctorReport = {
    ok: false,
    version: '9.9.9',
    checks: [
      { id: 'node-version', ok: true, detail: 'Node 24.0.0 (supported: 24.x)' },
      { id: 'game-install', ok: false, detail: 'Rocket League not found', fix: 'Set rocketLeagueDir.' },
    ],
  };

  it('is a title, one line per check (a failed one carries its fix) and a summary', () => {
    expect(formatHuman(sample).split('\n')).toEqual([
      'Statfeed doctor 9.9.9',
      '[ ok ] node-version  Node 24.0.0 (supported: 24.x)',
      '[FAIL] game-install  Rocket League not found  -> fix: Set rocketLeagueDir.',
      '1 of 2 checks failed.',
    ]);
  });

  it('says so when everything passed', () => {
    const allOk: DoctorReport = { ok: true, version: '1.0.0', checks: [sample.checks[0]] };
    expect(formatHuman(allOk).split('\n').pop()).toBe('All 1 checks passed.');
  });

  it('is plain ASCII for the messages the doctor writes (legacy Windows consoles)', async () => {
    const sb = await sandbox();
    sb.writeConfig({ updateLatestUrl: 'https://updates.example.invalid/latest.json' });
    const text = formatHuman(await runDoctor({ nodeVersion: '22.0.0' })).split(sb.root).join('');
    expect(text).toMatch(/^[\x20-\x7e\n]*$/);
  });
});

describe('doctor --share', () => {
  const canKnowTheUser = ((): boolean => {
    try {
      return os.userInfo().username.length > 0;
    } catch {
      return false;
    }
  })();

  it('swaps the home folder for ~ in every detail and fix, and changes nothing else (ids, ok, order, version)', async () => {
    const sb = await healthyMachine();
    sb.writeConfig({ rocketLeagueDir: sb.game, updateLatestUrl: 'https://updates.example.invalid/latest.json' });
    const identity: Identity = { homes: [sb.root], users: [], caseInsensitive: false };
    const plain = await runDoctor(NODE_OK);
    const shared = await runDoctor({ ...NODE_OK, share: true, identity });

    expect(shared.ok).toBe(plain.ok);
    expect(shared.version).toBe(plain.version);
    expect(shared.checks.map((c) => [c.id, c.ok, 'fix' in c])).toEqual(plain.checks.map((c) => [c.id, c.ok, 'fix' in c]));
    for (const [i, c] of shared.checks.entries()) {
      expect(c.detail).toBe(plain.checks[i].detail.split(sb.root).join('~'));
      expect(c.fix).toBe(plain.checks[i].fix?.split(sb.root).join('~'));
    }
    // and it really did something: the game folder, the data folder and the config file are paths under the home
    expect(plain.checks.some((c) => c.detail.includes(sb.root))).toBe(true);
    expect(byId(shared, 'game-install').detail).toBe('Rocket League found via the rocketLeagueDir setting: ~/game');
  });

  it('no string of the home folder is left anywhere in the JSON (failing machine: every fix mentions paths)', async () => {
    const sb = await sandbox();
    process.env.HOME = sb.root;
    const shared = await runDoctor({ ...NODE_OK, share: true });
    const json = JSON.stringify(shared);
    expect(json).not.toContain(sb.root);
    expect(json).not.toContain(os.homedir());
    expect(json).toContain('~/config/config.json');
    // the same run without the flag does carry the real paths (a local agent needs them)
    expect(JSON.stringify(await runDoctor(NODE_OK))).toContain(sb.root);
  });

  it.runIf(canKnowTheUser)('the OS user name outside the home becomes <user> (a library on a mount named after the user)', async () => {
    const sb = await sandbox();
    const user = os.userInfo().username;
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-doctor-mount-'));
    cleanups.push(() => fs.rmSync(elsewhere, { recursive: true, force: true }));
    const data = path.join(elsewhere, user, 'data');
    fs.mkdirSync(data, { recursive: true });
    process.env.STATFEED_DATA_DIR = data;
    process.env.HOME = sb.root; // the home is somewhere else entirely
    const plain = byId(await runDoctor(NODE_OK), 'data-dir').detail;
    const shared = byId(await runDoctor({ ...NODE_OK, share: true }), 'data-dir').detail;
    expect(plain).toContain(`${path.sep}${user}${path.sep}data`);
    expect(shared).toContain(`${path.sep}<user>${path.sep}data`);
    expect(shared).not.toContain(`${path.sep}${user}${path.sep}data`);
  });

  it('a folder named after the user (`<user>-games`) is hidden in what the checks say, not only a folder that IS the user', async () => {
    const sb = await sandbox();
    const data = path.join(sb.root, 'jdoe-games', 'data');
    fs.mkdirSync(data, { recursive: true });
    process.env.STATFEED_DATA_DIR = data;
    const identity: Identity = { homes: [sb.root], users: ['jdoe'], caseInsensitive: false };
    const plain = byId(await runDoctor(NODE_OK), 'data-dir').detail;
    const shared = byId(await runDoctor({ ...NODE_OK, share: true, identity }), 'data-dir').detail;
    expect(plain).toBe(`${data} is writable`);
    expect(shared).toBe('~/<user>-games/data is writable');
  });

  it('localIdentity() knows the home (env, resolved) and the user of this machine', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-doctor-home-'));
    cleanups.push(() => fs.rmSync(home, { recursive: true, force: true }));
    process.env.HOME = home;
    const who = localIdentity();
    expect(who.homes).toContain(home);
    expect(who.homes).toContain(fs.realpathSync(home));
    if (canKnowTheUser) expect(who.users).toContain(os.userInfo().username);
  });
});

// -- the program itself --------------------------------------------------------------------------------

interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs `tsx src/doctor.ts` with the sandbox environment. Async on purpose: the servers of the test live in THIS process. */
function runCli(args: string[]): Promise<Run> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', path.join(SERVER, 'src', 'doctor.ts'), ...args], {
      cwd: SERVER,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (b: Buffer) => (stdout += b));
    child.stderr.on('data', (b: Buffer) => (stderr += b));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

describe('doctor as a program', () => {
  it('--json in the zero state: exit 1, exactly one line of JSON on stdout, nothing on stderr', async () => {
    await sandbox();
    const run = await runCli(['--json']);
    expect(run.code).toBe(1);
    expect(run.stderr).toBe('');
    expect(run.stdout.endsWith('\n')).toBe(true);
    expect(run.stdout.trimEnd().includes('\n')).toBe(false);
    const report = JSON.parse(run.stdout) as DoctorReport;
    expect(Object.keys(report).sort()).toEqual(['checks', 'ok', 'version']);
    expect(report.ok).toBe(false);
    expect(report.checks.map((c) => c.id)).toEqual([...CHECK_IDS]);
  }, 30_000);

  it('--json on a healthy machine: exit 0 (when this Node is the supported one)', async () => {
    await healthyMachine();
    const run = await runCli(['--json']);
    const report = JSON.parse(run.stdout) as DoctorReport;
    expect(report.checks.filter((c) => c.id !== 'node-version' && !c.ok), run.stdout).toEqual([]);
    if (process.versions.node.startsWith(`${SUPPORTED_NODE_MAJOR}.`)) {
      expect(run.code).toBe(0);
      expect(report.ok).toBe(true);
    } else {
      expect(run.code).toBe(1);
    }
  }, 30_000);

  it('without flags: the human report, one line per check, exit code follows the verdict', async () => {
    await sandbox();
    const run = await runCli([]);
    const lines = run.stdout.trimEnd().split('\n');
    expect(lines).toHaveLength(CHECK_IDS.length + 2);
    expect(lines[0]).toMatch(/^Statfeed doctor \d/);
    expect(lines.slice(1, -1).map((l) => /^\[( ok |FAIL)\] (\S+)/.exec(l)?.[2])).toEqual([...CHECK_IDS]);
    expect(lines.filter((l) => l.startsWith('[FAIL]')).every((l) => l.includes('-> fix: '))).toBe(true);
    const failed = lines.filter((l) => l.startsWith('[FAIL]')).length;
    expect(lines.at(-1)).toBe(`${failed} of ${CHECK_IDS.length} checks failed.`);
    expect(run.code).toBe(1);
  }, 30_000);

  it('an unknown flag is a usage error: exit 2, usage on stderr, nothing on stdout', async () => {
    await sandbox();
    const run = await runCli(['--verbose']);
    expect(run.code).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('unknown argument: --verbose');
    expect(run.stderr).toContain('usage: doctor [--json] [--share]');
  }, 30_000);

  it('the usage line of --share names everything the rule hides: the home, the user and the machine', async () => {
    await sandbox();
    const run = await runCli(['--verbose']);
    const shareLine = run.stderr.split('\n').find((l) => /^\s+--share\b/.test(l)) ?? '';
    expect(shareLine).toContain('~');
    expect(shareLine).toContain('<user>');
    expect(shareLine).toContain('<host>');
  }, 30_000);

  it('--share --json (either order): same verdict, same exit code, one line, no home folder in it', async () => {
    const sb = await sandbox();
    process.env.HOME = sb.root;
    const plain = await runCli(['--json']);
    for (const args of [['--share', '--json'], ['--json', '--share']]) {
      const run = await runCli(args);
      expect(run.code).toBe(plain.code);
      expect(run.stderr).toBe('');
      expect(run.stdout.trimEnd().includes('\n')).toBe(false);
      expect(run.stdout).not.toContain(sb.root);
      const shared = JSON.parse(run.stdout) as DoctorReport;
      const real = JSON.parse(plain.stdout) as DoctorReport;
      expect(shared.checks.map((c) => [c.id, c.ok])).toEqual(real.checks.map((c) => [c.id, c.ok]));
      expect(shared.checks.some((c) => c.detail.includes('~/'))).toBe(true);
    }
    expect(plain.stdout).toContain(sb.root);
  }, 30_000);

  it('--share on its own: the human report, home folder hidden, exit code unchanged', async () => {
    const sb = await sandbox();
    process.env.HOME = sb.root;
    const plain = await runCli([]);
    const run = await runCli(['--share']);
    expect(run.code).toBe(plain.code);
    expect(run.stdout).not.toContain(sb.root);
    expect(run.stdout.split('\n').filter((l) => l.startsWith('[')).length).toBe(CHECK_IDS.length);
  }, 30_000);
});
