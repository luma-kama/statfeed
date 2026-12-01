// server/test/english-messages.test.ts - the text the local API and the server put in front of a person is English.
//
// Public code is written in English: that includes the `error` of every API response. The `code` next to it is the
// contract with the web (it picks the translated text by `code`, see web/src/portal/api.ts) and never changes with the
// wording; only the fallback `error` text is covered here.
//
// Three guards, from the smallest to the widest:
//  1. `looksPortuguese` itself, with samples of both languages. A detector that is always false would let everything through,
//     so the messages this API used to send in Portuguese are written down below and must all be caught;
//  2. a RULER over every string literal in server/src (read with the TypeScript parser, so a comment never counts): none may be
//     Portuguese. The one exemption is written down where it is declared. And, with NO exemption, every `error:` value in
//     every file (stats.ts included) has to pass;
//  3. the exchanges themselves: the messages no other test pins (the layout and period validators, the tournament routes)
//     are asked for over HTTP and compared whole, with their `code`. The ones the other tests already pin - unknown route,
//     host and origin not allowed, player and match not found - are pinned in server.test.ts and api.test.ts.
//
// WHAT THE RULER DOES NOT COVER (so nobody reads more into a green run than is there): a message built from pieces that are
// each English-looking, text outside server/src (the web has its own dictionaries), and a Portuguese sentence with no accent
// and none of the words listed in PT_WORDS. A single word is read as an identifier or an enum value, never as a message.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import ts from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';
import { registerApi } from '../src/api.js';
import { openDb } from '../src/db.js';
import { MAX_DOC_BYTES } from '../src/layouts.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '..', 'src');

// -- the detector ----------------------------------------------------------------------------------------------------------

/** Latin-1 letters with a diacritic (a-tilde, c-cedilla, e-acute...): no English message has one. */
const ACCENTED = /[\u{C0}-\u{D6}\u{D8}-\u{F6}\u{F8}-\u{FF}]/u;

/**
 * Portuguese words that are not English words, spelled without accents (the accented ones are caught by ACCENTED). The list is
 * the vocabulary of the messages this API sent in Portuguese plus the function words a new one would most likely use. Words
 * that are also English (do, no, com, ser...) are left out on purpose.
 */
const PT_WORDS = new Set(
  (
    'nao sao esta estao muito muita muitos deve devem pode podem foi foram tem ja ainda tambem mas ou uma uns umas pelo pela ' +
    'pelos pelas para dos das aos sem seu sua seus suas isso esse essa aqui agora quando onde como entao ' +
    'partida partidas jogador jogadores periodo obrigatorio obrigatoria obrigatorios invalido invalida invalidos encontrado ' +
    'encontrada permitido permitida desconhecido desconhecida campo chave chaves limite conexao conexoes torneio andamento ' +
    'existe nenhum nenhuma erro falha falhou arquivo arquivos pasta caminho servidor rota valor sessao porta'
  ).split(' '),
);

/**
 * true when `text` reads as Portuguese. A string with no space is an identifier or an enum value and only the accents count; and
 * inside a sentence a snake_case token (the persisted `em_andamento` of the tournament table, say) is one identifier, not words.
 */
function looksPortuguese(text: string): boolean {
  if (ACCENTED.test(text)) return true;
  if (!/\s/.test(text.trim())) return false;
  return text.toLowerCase().split(/[^a-z_]+/).some((word) => PT_WORDS.has(word));
}

/** Every message that used to leave this API in Portuguese, with what it says now. `<n>` stands for a number. */
const TRANSLATED: Array<[before: string, after: string]> = [
  ['partida não encontrada', 'match not found'],
  ['jogador não encontrado', 'player not found'],
  ['name e startsOn são obrigatórios', 'name and startsOn are required'],
  ['id inválido', 'invalid id'],
  ['período não encontrado', 'period not found'],
  ['playlist, rank e recordedAt são obrigatórios', 'playlist, rank and recordedAt are required'],
  ['value (string) é obrigatório', 'value (string) is required'],
  ['chave não permitida', 'key not allowed'],
  ['value muito grande (máx. <n> bytes)', 'value too large (max <n> bytes)'],
  ['limite de chaves atingido (máx. <n>)', 'key limit reached (max <n>)'],
  ['preset não encontrado', 'preset not found'],
  ['name é obrigatório', 'name is required'],
  ['name muito longo (máx. <n>)', 'name too long (max <n>)'],
  ['doc é obrigatório', 'doc is required'],
  ['doc muito grande (máx. <n> bytes)', 'doc too large (max <n> bytes)'],
  ['startsOn deve ser uma data válida (YYYY-MM-DD)', 'startsOn must be a valid date (YYYY-MM-DD)'],
  ['endsOn deve ser uma data válida (YYYY-MM-DD) ou null', 'endsOn must be a valid date (YYYY-MM-DD) or null'],
  ['endsOn não pode ser anterior a startsOn', 'endsOn cannot be before startsOn'],
  ['campo desconhecido: extra', 'unknown field: extra'],
  ['playlist inválida', 'invalid playlist'],
  ['rank inválido', 'invalid rank'],
  ['division deve ser 1-4 ou null', 'division must be 1-4 or null'],
  ['recordedAt inválida', 'invalid recordedAt'],
  ['host não permitido', 'host not allowed'],
  ['origin não permitida', 'origin not allowed'],
  ['limite de conexões atingido', 'connection limit reached'],
  ['rota não encontrada', 'route not found'],
  ['já existe um torneio em andamento', 'a tournament is already in progress'],
  ['nenhum torneio em andamento', 'no tournament in progress'],
];

describe('looksPortuguese', () => {
  it.each(TRANSLATED)('catches the old message %j', (before) => {
    expect(looksPortuguese(before)).toBe(true);
  });

  it.each(TRANSLATED)('lets the new one through: %j -> %j', (_before, after) => {
    expect(looksPortuguese(after)).toBe(false);
  });

  it('catches an accent-free sentence that uses one of the listed words (the case an accent-only check missed)', () => {
    expect(looksPortuguese('campo desconhecido: x')).toBe(true);
    expect(looksPortuguese('nenhum jogador')).toBe(true);
  });

  it('does not take ordinary English for Portuguese', () => {
    for (const text of [
      'primaryId is required',
      'JSON body required',
      'a confirmed profile cannot be dismissed; remove it instead',
      'Do not touch the file; no database was opened',
      'Statfeed answers at http://127.0.0.1:8123 (example.com)',
      'the status column holds em_andamento while a run is open',
      '✅ Rocket League found at:',
    ]) {
      expect(looksPortuguese(text), text).toBe(false);
    }
  });

  it('reads a single word as an identifier or an enum value, not as a message', () => {
    for (const word of ['nenhuma', 'falhou', 'abandonada', 'nao-entra', 'sem-suporte']) expect(looksPortuguese(word), word).toBe(false);
    expect(looksPortuguese('inválido')).toBe(true); // ...unless it carries an accent
  });
});

// -- the ruler -------------------------------------------------------------------------------------------------------------

/**
 * Files whose string literals the ruler skips, with the reason. `stats.ts`: the `label` and `display` of the personal records
 * (the 'MAIS GOLS NUMA PARTIDA' family) are DTO text the web translates by the record's id (`recordLabel`) - that belongs to the
 * dictionaries, not to the error messages. The `error:` values of the file are still checked below, exemption or not.
 */
const EXEMPT_FROM_THE_RULER = new Map([['stats.ts', 'record labels: DTO text the web translates by id']]);

interface Literal { file: string; line: number; text: string; isErrorValue: boolean }

/** Every string literal of a file (template pieces included), and whether it is (part of) the value of an `error:` property. */
function literalsOf(file: string): Literal[] {
  const source = fs.readFileSync(path.join(SRC, file), 'utf8');
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out: Literal[] = [];
  const isErrorProperty = (n: ts.Node): boolean => {
    const parent = n.parent;
    return Boolean(parent) && ts.isPropertyAssignment(parent) && ts.isIdentifier(parent.name) && parent.name.text === 'error';
  };
  const add = (n: ts.Node, text: string, isErrorValue: boolean): void => {
    out.push({ file, line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, text, isErrorValue });
  };
  const visit = (n: ts.Node): void => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n, n.text, isErrorProperty(n));
    else if (ts.isTemplateExpression(n)) {
      // `error: \`... ${x}\``: the literal pieces of the template belong to the property
      const isError = isErrorProperty(n);
      add(n.head, n.head.text, isError);
      for (const span of n.templateSpans) add(span.literal, span.literal.text, isError);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

const SOURCE_FILES = fs.readdirSync(SRC).filter((f) => f.endsWith('.ts')).sort();
const show = (l: Literal): string => `server/src/${l.file}:${l.line}  ${JSON.stringify(l.text).slice(0, 120)}`;

describe('the ruler over server/src', () => {
  it('is not blind: it reads the files that carry the API messages and finds the `error:` values in them', () => {
    expect(SOURCE_FILES).toEqual(
      expect.arrayContaining(['api.ts', 'server.ts', 'owner.ts', 'doctor.ts', 'setup.ts', 'periods.ts', 'layouts.ts', 'ranks.ts', 'tournament.ts']),
    );
    const errorValues = SOURCE_FILES.flatMap(literalsOf).filter((l) => l.isErrorValue);
    expect(errorValues.length).toBeGreaterThan(30);
  });

  it('keeps its one exemption honest: the file exists and nothing else is exempt', () => {
    expect([...EXEMPT_FROM_THE_RULER.keys()]).toEqual(['stats.ts']);
    expect(SOURCE_FILES).toContain('stats.ts');
  });

  it('no string literal in server/src is Portuguese', () => {
    const found = SOURCE_FILES.filter((f) => !EXEMPT_FROM_THE_RULER.has(f))
      .flatMap(literalsOf)
      .filter((l) => looksPortuguese(l.text))
      .map(show);
    expect(found, `Portuguese text in the code that goes public - write it in English (the \`code\` next to it stays):\n${found.join('\n')}`).toEqual([]);
  });

  it('every `error:` value is English, in every file, the exempt one included', () => {
    const found = SOURCE_FILES.flatMap(literalsOf)
      .filter((l) => l.isErrorValue && looksPortuguese(l.text))
      .map(show);
    expect(found, `Portuguese \`error\` text:\n${found.join('\n')}`).toEqual([]);
  });
});

// -- the exchanges ---------------------------------------------------------------------------------------------------------

let app: FastifyInstance;
afterEach(async () => app?.close());

function apiOnly(): void {
  app = Fastify();
  registerApi(app, openDb(':memory:'));
}

describe('what the API answers when a request is refused', () => {
  it('layout validators: name, doc and size', async () => {
    apiOnly();
    const post = async (payload: object) => (await app.inject({ method: 'POST', url: '/api/layouts', payload })).json();
    expect(await post({ doc: {} })).toEqual({ error: 'name is required', code: 'name_required' });
    expect(await post({ name: 'x'.repeat(101), doc: {} })).toEqual({ error: 'name too long (max 100)', code: 'name_too_long' });
    expect(await post({ name: 'X' })).toEqual({ error: 'doc is required', code: 'doc_required' });
    expect(await post({ name: 'X', doc: { blob: 'x'.repeat(MAX_DOC_BYTES) } })).toEqual({
      error: `doc too large (max ${MAX_DOC_BYTES} bytes)`,
      code: 'doc_too_large',
    });
  });

  it('period validators: name, dates and order', async () => {
    apiOnly();
    const post = async (payload: object) => (await app.inject({ method: 'POST', url: '/api/periods', payload })).json();
    expect(await post({ name: 'x'.repeat(101), startsOn: '2026-06-01' })).toEqual({ error: 'name too long (max 100)', code: 'name_too_long' });
    expect(await post({ name: 'X', startsOn: '2026-02-30' })).toEqual({
      error: 'startsOn must be a valid date (YYYY-MM-DD)',
      code: 'invalid_starts_on',
    });
    expect(await post({ name: 'X', startsOn: '2026-06-01', endsOn: 'soon' })).toEqual({
      error: 'endsOn must be a valid date (YYYY-MM-DD) or null',
      code: 'invalid_ends_on',
    });
    expect(await post({ name: 'X', startsOn: '2026-06-10', endsOn: '2026-06-01' })).toEqual({
      error: 'endsOn cannot be before startsOn',
      code: 'period_end_before_start',
    });
  });

  it('PATCH /api/periods/:id with a field that is not a period field', async () => {
    apiOnly();
    const created = (await app.inject({ method: 'POST', url: '/api/periods', payload: { name: 'X', startsOn: '2026-06-01' } })).json();
    const res = await app.inject({ method: 'PATCH', url: `/api/periods/${created.id}`, payload: { extra: true } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'unknown field: extra', code: 'unknown_field' });
  });

  it('the tournament: nothing to abandon without one, and no second one while one is running', async () => {
    apiOnly();
    const abandonFirst = await app.inject({ method: 'POST', url: '/api/tournament/abandon' });
    expect(abandonFirst.statusCode).toBe(400);
    expect(abandonFirst.json()).toEqual({ error: 'no tournament in progress', code: 'tournament_not_active' });

    expect((await app.inject({ method: 'POST', url: '/api/tournament/start' })).statusCode).toBe(200);
    const startAgain = await app.inject({ method: 'POST', url: '/api/tournament/start' });
    expect(startAgain.statusCode).toBe(400);
    expect(startAgain.json()).toEqual({ error: 'a tournament is already in progress', code: 'tournament_already_active' });
  });
});
