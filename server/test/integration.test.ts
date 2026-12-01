// server/test/integration.test.ts
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { Collector } from '../src/collector.js';
import { openDb } from '../src/db.js';
import { Recorder } from '../src/recorder.js';
import { removeTree } from './remove-tree.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// the raw folder the test creates, removed by its exact path whether the test passes or not (it used to stay in /tmp)
let rawDir: string | undefined;
afterEach(() => {
  if (rawDir) removeTree(rawDir);
  rawDir = undefined;
});

it('a full fixture becomes a recorded match with final stats', async () => {
  const lines = fs
    .readFileSync(path.join(__dirname, '..', 'fixtures', 'sample-session.ndjson'), 'utf8')
    .split('\n')
    .filter(Boolean);

  const server = net.createServer((sock) => {
    for (const line of lines) sock.write(line);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as net.AddressInfo).port;

  const db = openDb(':memory:');
  const recorder = new Recorder(db);
  rawDir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-integration-'));
  const collector = new Collector({
    port,
    retryMs: 50,
    rawDir,
  });
  collector.on('connected', (p: string) => recorder.sessionStarted(p));
  collector.on('message', (m) => recorder.handle(m));
  collector.on('disconnected', () => recorder.sessionEnded());
  collector.start();

  await new Promise((r) => setTimeout(r, 500));
  collector.stop();
  server.close();

  const m = db.prepare('SELECT * FROM matches').get() as Record<string, unknown>;
  expect(m.match_guid).toBe('SIM-0001');
  expect(m.team0_score).toBe(2);
  expect(m.team1_score).toBe(1);
  expect(m.ended_at).toBeTruthy();

  const me = db
    .prepare(
      `SELECT goals, assists, saves, shots FROM match_players mp
       JOIN players p ON p.id = mp.player_id WHERE p.primary_id = 'steam:me'`,
    )
    .get();
  expect(me).toEqual({ goals: 1, assists: 1, saves: 1, shots: 1 });

  const goals = db.prepare("SELECT COUNT(*) AS n FROM stat_events WHERE type = 'Goal'").get();
  expect(goals).toEqual({ n: 3 });
});
