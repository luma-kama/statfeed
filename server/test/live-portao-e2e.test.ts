// server/test/live-portao-e2e.test.ts
// THE EXIT GATE — the test the unit-level gate checks can't pass without.
//
// `live-publish.test.ts` proves `passarPeloPortao` masks what it RECEIVES. This one
// proves the other half, the one that actually protects: **that everything that leaves
// the machine goes through it**. A new side path — an event added to `RELAYED`, a field
// the Recorder starts emitting — isn't caught by any unit test; it's caught here.
//
// That's why this test runs the WHOLE real pipeline: simulator (the same
// `criarSimulador` from `npm run sim`) → Collector over TCP → Recorder → `buildServer`
// with the real `onRelay` → publisher. Nothing is hand-assembled in the middle.
//
// The fixture plants what must NOT leave, with real people-shaped formatting: two
// third-party nicks, `PrimaryId` from three platforms (17-digit Steam, Epic, PS4), and a
// human-typed `TeamInfo.name`. If any of them shows up in the output, in any field and
// at any depth, the test fails.
//
// Port: requested from the OS (`port: 0`) — contract §1.4. Nothing hardcoded.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Collector } from '../src/collector.js';
import { openDb } from '../src/db.js';
import { criarPublisher, type Fita, type LiveEnvelope } from '../src/live-publish.js';
import { Recorder } from '../src/recorder.js';
import { buildServer } from '../src/server.js';
import { criarSimulador } from '../src/simulator.js';
import { SYNTHETIC_NAMES } from '../../shared/mask-names.js';

/** What the fixture plants and the public output must never contain.
 *  All INVENTED (names, ids, team): they only "look like" real people so the mask has something to chew on. */
const PLANTADOS = {
  owner: { nome: 'diegoplays', id: 'Steam|10000000000000001|0' },
  terceiros: [
    { nome: 'Marlene_do_Chute', id: 'Epic|9f2c4b7e1a3d4e5f8a9b0c1d2e3f4a5b|0' },
    { nome: 'xX_Anacleto_Xx', id: 'PS4|SonyEnt_9911223344|0' },
  ],
  timeDigitado: 'Os Brabo da Vila Alta',
};

const SEGREDOS = [
  ...PLANTADOS.terceiros.map((t) => t.nome),
  ...PLANTADOS.terceiros.map((t) => t.id),
  PLANTADOS.owner.id, // the Owner's NAME can leave (it's their page); their ID can't
  PLANTADOS.timeDigitado,
];

const jogador = (p: { nome: string; id: string }, team: 0 | 1, extra: Record<string, unknown> = {}) => ({
  PrimaryId: p.id,
  Name: p.nome,
  TeamNum: team,
  Score: 0,
  Goals: 0,
  Assists: 0,
  Saves: 0,
  Shots: 0,
  Demos: 0,
  Boost: 33,
  ...extra,
});

/** NDJSON fixture in the format the simulator plays back — one short, complete match. */
function fixture(): string[] {
  const guid = 'SIM-PORTAO-0001';
  const elenco = (extra: Record<string, unknown>[] = [{}, {}, {}]) => [
    jogador(PLANTADOS.owner, 0, extra[0]),
    jogador(PLANTADOS.terceiros[0], 0, extra[1]),
    jogador(PLANTADOS.terceiros[1], 1, extra[2]),
  ];
  const estado = (clock: number, t0: number, t1: number, extra?: Record<string, unknown>[]) => ({
    event: 'UpdateState',
    data: {
      MatchGuid: guid,
      Game: { TimeSeconds: clock, Teams: [{ Score: t0 }, { Score: t1 }] },
      // the only piece of third-party free text that would reach the public screen unmoderated
      Teams: [
        { Num: 0, Name: PLANTADOS.timeDigitado, ColorPrimary: '#0af' },
        { Num: 1, Name: 'ORANGE', ColorPrimary: '#fa0' },
      ],
      Arena: 'EuroStadium_Night_P',
      Players: elenco(extra),
    },
  });
  return [
    { event: 'MatchCreated', data: { MatchGuid: guid } },
    estado(300, 0, 0),
    estado(280, 0, 0, [{ Score: 120 }, { Score: 40 }, { Score: 10 }]),
    // goal by the THIRD PARTY, assisted by the other one: event linking is by NAME, so
    // this is where a mask applied too early would break the attribution
    {
      event: 'GoalScored',
      data: {
        MatchGuid: guid,
        GoalTime: 20,
        Scorer: { Name: PLANTADOS.terceiros[0].nome, TeamNum: 0 },
        Assister: { Name: PLANTADOS.owner.nome, TeamNum: 0 },
        Ball: { Location: { X: 0, Y: 5100, Z: 100 }, Speed: 4200 },
      },
    },
    estado(260, 1, 0, [{ Score: 130 }, { Score: 140 }, { Score: 10 }]),
    // feed: one more path a name can travel through
    {
      event: 'StatfeedEvent',
      data: {
        MatchGuid: guid,
        EventName: 'Save',
        MainTarget: { Name: PLANTADOS.terceiros[1].nome, TeamNum: 1 },
      },
    },
    estado(240, 1, 0),
    { event: 'MatchEnded', data: { MatchGuid: guid } },
  ].map((m) => JSON.stringify(m));
}

/** Walks any structure and returns ALL strings, with the path where they appeared. */
function todasAsStrings(v: unknown, caminho = '', saida: { caminho: string; valor: string }[] = []): { caminho: string; valor: string }[] {
  if (typeof v === 'string') saida.push({ caminho, valor: v });
  else if (Array.isArray(v)) v.forEach((x, i) => todasAsStrings(x, `${caminho}[${i}]`, saida));
  else if (v !== null && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) todasAsStrings(x, caminho ? `${caminho}.${k}` : k, saida);
  }
  return saida;
}

let sim: net.Server | null = null;
let collector: Collector | null = null;
afterEach(async () => {
  collector?.stop();
  collector = null;
  await new Promise<void>((r) => (sim ? sim.close(() => r()) : r()));
  sim = null;
});

describe('the exit gate, with the real pipeline', () => {
  it('nothing third-party leaves the machine: not the nick, not the platform primaryId, not TeamInfo.name', async () => {
    const rawDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-portao-'));
    const db = openDb(':memory:');
    const recorder = new Recorder(db);

    // the Owner has to be flagged BEFORE this: they're the one the gate does NOT mask
    db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES (?, ?, 1, '', '')").run(
      PLANTADOS.owner.id,
      PLANTADOS.owner.nome,
    );

    const linhas: string[] = [];
    const fita: Fita = { linha: (t) => linhas.push(t), fechar: () => {} };
    const aoVivo: LiveEnvelope[] = [];
    const publisher = criarPublisher({
      owner: { primaryId: PLANTADOS.owner.id, name: PLANTADOS.owner.nome },
      fita,
      aoVivo: (env) => aoVivo.push(env),
      intervaloLiveMs: 0, // the test wants EVERY frame, not the 4 Hz sampling
    });

    const relaiados: string[] = [];
    // the pipe is the real server's — the same `onRelay` that index.ts wires up
    await buildServer({
      db,
      recorder,
      webDist: null,
      skinsDir: path.join(rawDir, 'skins'),
      onRelay: (evento, payload) => {
        relaiados.push(evento);
        publisher.handle(payload);
      },
    });

    // simulator on whatever port the OS hands out (contract §1.4)
    sim = criarSimulador({ lines: fixture(), port: 0, delayMs: 2, log: () => {} });
    await new Promise((r) => sim!.once('listening', r));
    const port = (sim.address() as net.AddressInfo).port;

    collector = new Collector({ port, retryMs: 20, rawDir });
    collector.on('connected', (p: string) => recorder.sessionStarted(p));
    collector.on('message', (m) => recorder.handle(m));
    collector.start();

    // wait for the end of the match to reach the relay (the fixture ends in MatchEnded)
    await new Promise<void>((ok, err) => {
      const limite = setTimeout(() => err(new Error(`match-ended never arrived; relaiados: ${relaiados.join(',')}`)), 8000);
      const olho = setInterval(() => {
        if (relaiados.includes('match-ended')) {
          clearInterval(olho);
          clearTimeout(limite);
          ok();
        }
      }, 20);
    });
    publisher.fechar();

    const saida = [...linhas.map((l) => JSON.parse(l) as { msg: unknown }), ...aoVivo];
    const strings = todasAsStrings(saida);

    // --- 1. the test has to have actually measured something (otherwise it passes empty) ---
    expect(saida.length).toBeGreaterThan(5);
    expect(relaiados).toContain('goal');
    expect(relaiados).toContain('feed');

    // ledger sentinel (finding A-M5, QA lot of 02/09): the secret sweep below proves that
    // what LEFT is clean, never that the ledger left — deleting the recorder's `emitLedger()`
    // used to leave this e2e green. Requires the payload on the tape AND a MASKED third
    // party inside it, which is what actually exercises the `sfs-ledger` mask (shared/mask-names.ts).
    expect(relaiados).toContain('sfs-ledger');
    const ledgers = saida.filter((s) => (s.msg as { type?: string })?.type === 'sfs-ledger');
    expect(ledgers.length).toBeGreaterThan(0);
    const nomesNoLedger = todasAsStrings(ledgers)
      .filter((s) => /players\[\d+\]\.name$/.test(s.caminho))
      .map((s) => s.valor);
    expect(nomesNoLedger.filter((n) => SYNTHETIC_NAMES.includes(n)).length).toBeGreaterThan(0);

    // --- 2. no secret, in no field, at no depth ---
    // Comes BEFORE the synthetics guard on purpose: with the gate off, both checks fail,
    // and this is the one that says WHAT leaked and WHERE. A useful failure beats an early one.
    const vazamentos = strings.filter((s) => SEGREDOS.some((seg) => s.valor.includes(seg)));
    expect(vazamentos.map((v) => `${v.caminho} = ${v.valor}`)).toEqual([]);

    // and the synthetics HAVE to show up: proof there was someone to mask
    const texto = JSON.stringify(saida);
    expect(SYNTHETIC_NAMES.some((n) => texto.includes(n))).toBe(true);

    // --- 3. the three claims of the exit gate, one by one and explicit ---
    const nomes = strings.filter((s) => /(^|\.)(name|playerName|scorer|assist|mainTarget)$/i.test(s.caminho));
    const permitidos = new Set([...SYNTHETIC_NAMES, PLANTADOS.owner.nome, 'ORANGE', 'BLUE', '']);
    expect(nomes.filter((n) => !permitidos.has(n.valor)).map((n) => `${n.caminho}="${n.valor}"`)).toEqual([]);

    // the token PRESERVES the original id's platform prefix (decision of 29/08, after the
    // 1st tape went out with everything as `Steam|`): the card's platform icon stays correct
    // without anything resolving to a profile. What the test locks down is the SHAPE —
    // known platform + `me`/`sN` + `0` — and that the platform is one the fixture planted.
    const PLATAFORMAS = ['Steam', 'Epic', 'PS4', 'XboxOne', 'Switch', 'Player'];
    const TOKEN = new RegExp(`^(${PLATAFORMAS.join('|')})\|(me|s\d+)\|0$`);
    const ids = strings.filter((s) => /primaryId$/i.test(s.caminho)).map((s) => s.valor);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((i) => !TOKEN.test(i))).toEqual([]);
    // and the token's platform has to be that person's REAL id, not a guess
    const platsPlantadas = new Set([PLANTADOS.owner.id, ...PLANTADOS.terceiros.map((t) => t.id)].map((i) => i.split('|')[0]));
    expect([...new Set(ids.map((i) => i.split('|')[0]))].filter((p) => !platsPlantadas.has(p))).toEqual([]);

    const nomesDeTime = strings.filter((s) => /teams\[\d+\]\.name$/i.test(s.caminho) && s.valor !== '');
    expect(nomesDeTime.map((t) => `${t.caminho}="${t.valor}"`)).toEqual([]);
  }, 20_000);

  // the reencounter, end to end through the REAL pipeline. The second match brings the same
  // two third parties back, so the recorder emits `reencontro` WITH the history of the first one (a real matchGuid, its
  // start date, its score, wasAlly, the third party's numbers).
  describe.each([['none'], ['count']] as const)('reencontro end to end (REENCONTRO_ON_TAPE = %s)', (modo) => {
    it('enters with a full history on the local pipe and leaves without any of it', async () => {
      const rawDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-portao-reenc-'));
      const db = openDb(':memory:');
      const recorder = new Recorder(db);
      db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES (?, ?, 1, '', '')").run(
        PLANTADOS.owner.id,
        PLANTADOS.owner.nome,
      );
      const linhas: string[] = [];
      const aoVivo: LiveEnvelope[] = [];
      const publisher = criarPublisher({
        owner: { primaryId: PLANTADOS.owner.id, name: PLANTADOS.owner.nome },
        fita: { linha: (t) => linhas.push(t), fechar: () => {} },
        aoVivo: (env) => aoVivo.push(env),
        intervaloLiveMs: 0,
        reencontro: modo,
      });
      const locais: { evento: string; payload: any }[] = [];
      await buildServer({
        db,
        recorder,
        webDist: null,
        skinsDir: path.join(rawDir, 'skins'),
        onRelay: (evento, payload) => {
          locais.push({ evento, payload: JSON.parse(JSON.stringify(payload)) });
          publisher.handle(payload);
        },
      });
      const segunda = fixture().map((l) => l.split('SIM-PORTAO-0001').join('SIM-PORTAO-0002'));
      sim = criarSimulador({ lines: [...fixture(), ...segunda], port: 0, delayMs: 2, log: () => {} });
      await new Promise((r) => sim!.once('listening', r));
      const port = (sim.address() as net.AddressInfo).port;
      collector = new Collector({ port, retryMs: 20, rawDir });
      collector.on('connected', (p: string) => recorder.sessionStarted(p));
      collector.on('message', (m) => recorder.handle(m));
      collector.start();
      await new Promise<void>((ok, err) => {
        const limite = setTimeout(() => err(new Error(`second match never ended; saw: ${locais.map((l) => l.evento).join(',')}`)), 10000);
        const olho = setInterval(() => {
          if (locais.filter((l) => l.evento === 'match-ended').length >= 2) {
            clearInterval(olho);
            clearTimeout(limite);
            ok();
          }
        }, 20);
      });
      publisher.fechar();

      // local pipe (what the Owner's HUD gets): the whole history, real guid and all
      const reencontros = locais.filter((l) => l.evento === 'reencontro').map((l) => l.payload);
      expect(reencontros.length).toBeGreaterThan(0);
      expect(reencontros[0].history[0]).toMatchObject({ matchGuid: 'SIM-PORTAO-0001' });
      expect(Object.keys(reencontros[0].history[0])).toEqual(expect.arrayContaining(['startedAt', 'team0', 'team1', 'wasAlly', 'goals', 'assists', 'saves', 'shots']));

      // public output (tape AND relay): no matchGuid, no date, no score, no wasAlly, no numbers of the third party
      const publico = JSON.stringify([...linhas.map((l) => JSON.parse(l)), ...aoVivo]);
      expect(publico).not.toContain('SIM-PORTAO'); // zero occurrences of any real matchGuid
      // (the VALUE of the first match's startedAt can legitimately appear as `session.since`: it is this session's first match)
      for (const chave of ['"startedAt"', '"wasAlly"', '"matchGuid"']) expect(publico).not.toContain(chave);
      const publicos = [...linhas.map((l) => JSON.parse(l).msg), ...aoVivo.map((e) => e.msg)].filter((m) => m.type === 'reencontro');
      if (modo === 'none') {
        expect(publicos).toEqual([]);
      } else {
        expect(publicos.length).toBeGreaterThan(0);
        for (const m of publicos) {
          expect(Object.keys(m).sort()).toEqual(['encounters', 'history', 'name', 'primaryId', 'type']);
          expect(m.history).toEqual([]);
          expect(SYNTHETIC_NAMES).toContain(m.name);
        }
      }
      // the SITE's lock 4b (site/tape-locks.mjs, a copy of the table) accepts what the gate really wrote in the shipped mode.
      // In 'count' mode the site's copy of REENCONTRO_ON_TAPE is still 'none', so it refuses the tape: flipping the decision
      // takes the second line too, and site/build.test.mjs compares the two constants to make sure nobody flips only one.
      const locks = (await import('../../site/tape-locks.mjs')) as { lockUnknownShape(file: string, text: string): string | null };
      const veredito = locks.lockUnknownShape('e2e.ndjson', linhas.join('\n'));
      if (modo === 'none') expect(veredito).toBeNull();
      else expect(veredito).toMatch(/does not publish \[reencontro\]/);
      // and the rest of the tape is still there (the cut did not eat the match)
      expect(linhas.some((l) => JSON.parse(l).msg.type === 'match-ended')).toBe(true);
    }, 25_000);
  });

  it('the list of relayed events is frozen — a new event on the pipe doesn\'t sneak out silently', () => {
    // The gate covers the WHOLE `RELAYED` list: whatever enters this list starts LEAVING
    // the machine. This test freezes the list so adding an event is a conscious decision —
    // whoever adds one has to come here and say the gate covers the new one.
    //
    // Reads from the SOURCE on purpose: `RELAYED` isn't exported, and exporting it just for
    // the test would mean touching production to satisfy QA. The file is the contract.
    const fonte = fs.readFileSync(path.join(import.meta.dirname, '..', 'src', 'server.ts'), 'utf8');
    const m = /const RELAYED = \[([^\]]+)\]/.exec(fonte);
    expect(m, 'the RELAYED constant changed shape — this test needs to be rewritten').not.toBeNull();
    const lista = [...m![1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    // sfs-ledger (20260902, dashboard ?view=score): the gate covers it — maskNames gained the
    // 'sfs-ledger' case (shared/mask-names.ts) and the test above already runs the fixture's
    // Save through the REAL path (recordStatEvent → emitLedger), so the ledger's names already
    // go through this same file's secret/synthetic sweep. Dedicated coverage in
    // live-publish.test.ts (unit) and event-visibility.contract.test.ts (shadow).
    expect(lista.sort()).toEqual(
      ['feed', 'goal', 'live', 'match-ended', 'phase', 'reencontro', 'session-ended', 'sfs-ledger', 'status', 'tournament-advance'].sort(),
    );
  });
});
