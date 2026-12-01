import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { StringDecoder } from 'node:string_decoder';
import { JsonStreamFramer } from '../src/framer.js';
import { listRawFiles, readRawMessages } from '../src/raw-files.js';

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-raw-files-'));
}

describe('raw-files', () => {
  it('lists .raw.json and .raw.json.gz, ignores other files', () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'session-1.raw.json'), 'a');
    fs.writeFileSync(path.join(dir, 'session-2.raw.json.gz'), zlib.gzipSync('b'));
    fs.writeFileSync(path.join(dir, 'statfeed.db'), 'nao é raw');
    expect(listRawFiles(dir).sort()).toEqual(['session-1.raw.json', 'session-2.raw.json.gz']);
  });

  it('frames messages from a .raw.json as plain text', () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'session-1.raw.json'), '{"event":"A"}{"event":"B"}');
    expect(readRawMessages(dir, 'session-1.raw.json')).toEqual([{ event: 'A' }, { event: 'B' }]);
  });

  it('decompresses .raw.json.gz transparently', () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'session-1.raw.json.gz'), zlib.gzipSync('{"event":"A"}'));
    expect(readRawMessages(dir, 'session-1.raw.json.gz')).toEqual([{ event: 'A' }]);
  });

  it('a message with multi-byte UTF-8 cut at the decoding chunk boundary does not corrupt (ERR_STRING_TOO_LONG fix)', () => {
    // can't fabricate >512MB in a test; validates the mechanism — StringDecoder holds
    // the boundary — decoding byte by byte (the worst possible cut case)
    const dir = tmpDir();
    // synthetic and multibyte on purpose: 2-byte letters, a 3-byte symbol and a 4-byte emoji (a surrogate pair),
    // so the 1-byte cut lands inside every kind of sequence
    const name = 'Ünïcödé-Ñandú⚽🚀';
    const msg = `{"event":"Goal","Scorer":{"Name":"${name}"}}`;
    fs.writeFileSync(path.join(dir, 'session-1.raw.json'), msg);
    const buf = fs.readFileSync(path.join(dir, 'session-1.raw.json'));
    // decodes in 1-byte chunks through the same path (StringDecoder + framer)
    const dec = new StringDecoder('utf8');
    const framer = new JsonStreamFramer();
    const out: unknown[] = [];
    for (let i = 0; i < buf.length; i++) out.push(...framer.push(dec.write(buf.subarray(i, i + 1))));
    out.push(...framer.push(dec.end()));
    expect(out).toEqual([{ event: 'Goal', Scorer: { Name: name } }]);
    // and the whole public path gives the same result
    expect(readRawMessages(dir, 'session-1.raw.json')).toEqual(out);
  });
});

describe('raw-files — volume (found during SFS-2.1 QA)', () => {
  it('a dense chunk with >130k small messages does not blow the call stack (spread forbidden)', () => {
    // regression reproduced by QA: out.push(...msgs) expands each message as an
    // argument and V8 blows up around ~130k args; 200k messages of ~30 bytes fit
    // in a SINGLE 64MB chunk, forcing the worst case
    const dir = tmpDir();
    const msg = '{"e":"BallHit","t":1}';
    fs.writeFileSync(path.join(dir, 'session-1.raw.json'), msg.repeat(200_000));
    const out = readRawMessages(dir, 'session-1.raw.json');
    expect(out).toHaveLength(200_000);
    expect(out[199_999]).toEqual({ e: 'BallHit', t: 1 });
  });
});
