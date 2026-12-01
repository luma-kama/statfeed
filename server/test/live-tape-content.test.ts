// server/test/live-tape-content.test.ts
// What is ON DISK in a tape is the gate's output — the line the publisher hands to the tape (`passado.msg`) — and nothing
// else. Every other player is already masked inside the file itself: there is no unmasked copy next to it, and the file
// says nothing the page would not already say. What the folder and the file are on top of that is the Owner's alone on
// disk (0700 and 0600 on POSIX), because publishing a tape is the Owner's act.
//
// The end-to-end gate test (live-portao-e2e) proves that nothing third-party reaches the tape through the real pipeline;
// this one proves the other half of the sentence, with the REAL tape writer: what the publisher emits is what the file holds,
// byte for byte.
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarPublisher, type Fita } from '../src/live-publish.js';
import { abrirFita } from '../src/live-tape.js';
import { SYNTHETIC_NAMES } from '../../shared/mask-names.js';

const OWNER = { primaryId: 'Steam|10000000000000000|0', name: 'Vantage' };
const THIRD = { primaryId: 'Epic|third-party-id-0042|0', name: 'Third_Party_Nick_X9' };

const jogador = (primaryId: string, name: string, score: number): Record<string, unknown> => ({ primaryId, name, team: 0, score });
const live = (score: number): Record<string, unknown> => ({
  type: 'live',
  phase: 'live',
  score: [score, 0],
  players: [jogador(OWNER.primaryId, OWNER.name, 100 + score), jogador(THIRD.primaryId, THIRD.name, 90 + score)],
  teams: [
    { num: 0, name: 'Free Text Team Name', colorPrimary: '#0af' },
    { num: 1, name: 'ORANGE', colorPrimary: '#fa0' },
  ],
  arena: 'EuroStadium_Night_P',
});

let dir: string | undefined;
afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

async function waitFor(cond: () => boolean, ms = 5000): Promise<void> {
  const limite = Date.now() + ms;
  while (!cond() && Date.now() < limite) await new Promise((r) => setTimeout(r, 15));
}

describe('the tape file is the gate output', () => {
  it('holds exactly the lines the publisher emitted: a third party is masked IN the file, the Owner is not, nothing else is in there', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-tape-content-'));
    const liveDir = path.join(dir, 'live');
    const fita = abrirFita(liveDir, { now: () => 1_760_000_000_000 });
    const emitidas: string[] = [];
    const tee: Fita = {
      linha: (texto) => {
        emitidas.push(texto);
        fita.linha(texto);
      },
      fechar: () => fita.fechar(),
    };
    let t = 1000;
    const pub = criarPublisher({ owner: OWNER, fita: tee, now: () => (t += 250), intervaloLiveMs: 0 });

    pub.handle({ type: 'status', phase: 'match', newMatch: true }); // the cut: the tape starts here
    pub.handle(live(0));
    pub.handle({ type: 'feed', eventType: 'Save', playerName: THIRD.name });
    pub.handle(live(1));
    pub.fechar();

    // the test has to have measured something: the cut, two frames and the feed event were written
    expect(emitidas.length).toBe(4);

    const esperado = emitidas.map((l) => `${l}\n`).join('');
    await waitFor(() => fs.existsSync(fita.arquivo) && fs.readFileSync(fita.arquivo, 'utf8') === esperado);
    const texto = fs.readFileSync(fita.arquivo, 'utf8');

    // exactly what was emitted, byte for byte — no second copy, no extra line, no field added on the way to the disk
    expect(texto).toBe(esperado);
    for (const linha of texto.split('\n').filter(Boolean)) {
      const obj = JSON.parse(linha) as Record<string, unknown>;
      expect(Object.keys(obj).sort()).toEqual(['dt', 'msg']);
      expect(typeof obj.dt).toBe('number');
    }

    // the third party's nick and platform id are NOT in the file, in any field; a synthetic name is
    expect(texto).not.toContain(THIRD.name);
    expect(texto).not.toContain('third-party-id-0042');
    expect(texto).not.toContain('Free Text Team Name');
    expect(SYNTHETIC_NAMES.some((n) => texto.includes(n))).toBe(true);
    // the Owner passes through whole, with the reserved token (what makes the tape theirs to publish)
    expect(texto).toContain(OWNER.name);
    expect(texto).toContain('Steam|me|0');
  });

  it.skipIf(process.platform === 'win32')('and on disk it is the Owner\'s alone: the live folder is 0700 and the tape is 0600', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statfeed-tape-content-'));
    const liveDir = path.join(dir, 'live');
    const fita = abrirFita(liveDir, { now: () => 1_760_000_000_000 });
    fita.linha('{"dt":0,"msg":{}}');
    await waitFor(() => fs.existsSync(fita.arquivo));
    fita.fechar();
    expect((fs.statSync(liveDir).mode & 0o777).toString(8)).toBe('700');
    expect((fs.statSync(fita.arquivo).mode & 0o777).toString(8)).toBe('600');
  });
});
