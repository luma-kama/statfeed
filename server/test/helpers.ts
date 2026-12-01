// server/test/helpers.ts
import { openDb, type Db } from '../src/db.js';
import { Recorder } from '../src/recorder.js';

export function makeRecorder(): { db: Db; rec: Recorder } {
  const db = openDb(':memory:');
  const rec = new Recorder(db);
  rec.sessionStarted('raw.json');
  return { db, rec };
}
