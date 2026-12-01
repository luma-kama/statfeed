// server/test/fixtures/boot-env.ts — only exists for the ALARM test (env.test.ts).
//
// Mimics boot order: imports the env helper and only THEN writes to disk, the way
// index.ts does (`fs.mkdirSync(dataDir)` in the body, after the import). If the alarm
// works, the process dies while the import is loading and this file never runs — its
// absence is the proof that it "aborts BEFORE opening the database, port, or ini file".
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from '../../src/env.js';

fs.mkdirSync(dataDir(), { recursive: true });
fs.writeFileSync(path.join(dataDir(), 'passou-do-alarme.txt'), 'o alarme deixou passar');
console.log('ALARM BYPASSED');
