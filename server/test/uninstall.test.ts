// server/test/uninstall.test.ts
// Uninstall cleanup. This runs on the machine of someone who GAVE UP on the product —
// it's the last impression Statfeed leaves, and it's where a bug has nobody to complain about it.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { writeConfig } from '../src/config.js';
import { readStatsApiIni } from '../src/rl-config.js';
import { cleanup } from '../src/uninstall.js';

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-uninstall-'));
}

function fakeInstall(rate: number, port: number): { dir: string; ini: string } {
  const dir = path.join(tmpDir(), 'rocketleague');
  const cfgDir = path.join(dir, 'TAGame', 'Config');
  fs.mkdirSync(cfgDir, { recursive: true });
  const ini = path.join(cfgDir, 'DefaultStatsAPI.ini');
  fs.writeFileSync(ini, `[TAGame.MatchStatsExporter_TA]\nPort=${port}\nWebPort=49124\nPacketSendRate=${rate}\n`);
  return { dir, ini };
}

async function portaMorta(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  server.close();
  return port;
}

const original = process.env.STATFEED_CONFIG_DIR;
afterEach(() => {
  if (original === undefined) delete process.env.STATFEED_CONFIG_DIR;
  else process.env.STATFEED_CONFIG_DIR = original;
});

describe('uninstall cleanup', () => {
  it('restores the PacketSendRate that existed before us', async () => {
    const port = await portaMorta();
    const { dir, ini } = fakeInstall(30, port); // 30 = the value WE set
    process.env.STATFEED_CONFIG_DIR = tmpDir();
    writeConfig({ rocketLeagueDir: dir, originalPacketSendRate: 10 });

    expect(await cleanup()).toContain('PacketSendRate restored to 10');
    expect(readStatsApiIni(ini)?.packetSendRate).toBe(10);
  });

  it('a CORRUPTED original value in the config does not turn into garbage inside the game ini', async () => {
    // measured before this validation: with `originalPacketSendRate: {}` uninstalling
    // used to literally write `PacketSendRate=[object Object]` to the Rocket League ini. The
    // product exists to fix that file — corrupting it on the way out is the worst outcome.
    const port = await portaMorta();
    const { dir, ini } = fakeInstall(30, port);
    const cfgDir = tmpDir();
    process.env.STATFEED_CONFIG_DIR = cfgDir;
    // written to the file by hand, because that's how a bad value arrives in real life
    fs.writeFileSync(
      path.join(cfgDir, 'config.json'),
      JSON.stringify({ rocketLeagueDir: dir, originalPacketSendRate: { qualquer: 'coisa' } }),
    );

    const feito = await cleanup();

    expect(fs.readFileSync(ini, 'utf8')).not.toContain('[object Object]');
    expect(readStatsApiIni(ini)?.packetSendRate).toBe(30); // untouched
    // invalid field = absent: there's nothing to restore, and no line about the rate comes out
    expect(feito.join(' ')).not.toContain('PacketSendRate');
  });

  it('with no original value stored, does not touch the ini (we never touched it)', async () => {
    const port = await portaMorta();
    const { dir, ini } = fakeInstall(45, port); // someone's manual value, not ours
    process.env.STATFEED_CONFIG_DIR = tmpDir();
    writeConfig({ rocketLeagueDir: dir });

    expect(await cleanup()).toEqual([]);
    expect(readStatsApiIni(ini)?.packetSendRate).toBe(45);
  });

  it('with the game OPEN, warns instead of writing', async () => {
    const server = net.createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as net.AddressInfo;
    try {
      const { dir, ini } = fakeInstall(30, port);
      process.env.STATFEED_CONFIG_DIR = tmpDir();
      writeConfig({ rocketLeagueDir: dir, originalPacketSendRate: 10 });

      expect(await cleanup()).toContain('Rocket League is open — PacketSendRate was not restored right now');
      expect(readStatsApiIni(ini)?.packetSendRate).toBe(30);
    } finally {
      server.close();
    }
  });

  it('rate already equal to the original: does not rewrite for no reason', async () => {
    const port = await portaMorta();
    const { dir, ini } = fakeInstall(10, port);
    process.env.STATFEED_CONFIG_DIR = tmpDir();
    writeConfig({ rocketLeagueDir: dir, originalPacketSendRate: 10 });
    const antes = fs.statSync(ini).mtimeMs;

    expect(await cleanup()).toEqual([]);
    expect(fs.statSync(ini).mtimeMs).toBe(antes);
  });
});
