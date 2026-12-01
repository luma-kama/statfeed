import { describe, expect, it, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb, MAX_SETTING_VALUE_BYTES, MAX_SETTINGS_ROWS } from '../src/db.js';
import { registerApi } from '../src/api.js';
import { MAX_DOC_BYTES } from '../src/layouts.js';

let app: FastifyInstance;
afterEach(async () => app?.close());

function build() {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO sessions (connected_at) VALUES ('t')").run();
  db.prepare("INSERT INTO players (primary_id, name, is_me, first_seen, last_seen) VALUES ('me', 'Eu', 1, 't', 't')").run();
  db.prepare("INSERT INTO matches (id, match_guid, session_id, started_at, ended_at, team0_score, team1_score) VALUES (1, 'g1', 1, '2026-06-01T20:00:00Z', '2026-06-01T20:05:00Z', 3, 1)").run();
  db.prepare('INSERT INTO match_players (match_id, player_id, team, goals, shots) VALUES (1, 1, 0, 2, 4)').run();
  app = Fastify();
  registerApi(app, db);
  return db;
}

describe('registerApi', () => {
  it('GET /api/stats/overview?period=all', async () => {
    const db = build();
    db.prepare(`INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'MVP', 10, '{}')`).run();
    db.prepare(
      `INSERT INTO stat_events (match_id, player_id, type, game_time, metadata) VALUES (1, 1, 'Goal', 20, '{"goalSpeed":88,"shotDist":31.5}')`,
    ).run();
    const res = await app.inject({ method: 'GET', url: '/api/stats/overview?period=all' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ stats: { matches: 1, wins: 1 }, stats7: { matches: 0 } });
    expect(body.series).toHaveLength(1);
    expect(body.recent[0]).toMatchObject({ mvp: true, bestGoal: { speed: 88, dist: 31.5 }, otSeconds: null });
    expect(body.streaks.best).toBe(1);
    expect(Array.isArray(body.bests)).toBe(true);
    expect(Array.isArray(body.reencontro)).toBe(true);
  });

  it('GET /api/hud/summary carries the career goal-moment field (career goal-moment ticket)', async () => {
    const db = build();
    // match_players.team defaults to 0 (build()'s own insert); a tying goal at 1.3
    // leverage clears the gate → momentoEmpatou, proving the field is wired end to end
    // (branch coverage itself lives in stats-career-goal-moments.test.ts).
    db.prepare(
      `INSERT INTO stat_events (match_id, player_id, type, game_time, metadata)
       VALUES (1, 1, 'Goal', 200, '{"t0":0,"t1":1,"ot":false}')`,
    ).run();
    const res = await app.inject({ method: 'GET', url: '/api/hud/summary' });
    expect(res.statusCode).toBe(200);
    expect(res.json().career).toEqual({
      total: 1,
      byMoment: { momentoEmpatou: 1 },
      unclassifiable: 0,
      unclassifiableReasons: [],
    });
  });

  it('GET /api/matches and /api/matches/:id', async () => {
    build();
    expect((await app.inject({ method: 'GET', url: '/api/matches?period=all' })).json()).toHaveLength(1);
    const d = (await app.inject({ method: 'GET', url: '/api/matches/1' })).json();
    expect(d.players).toHaveLength(1);
    const missing = await app.inject({ method: 'GET', url: '/api/matches/999' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: 'match not found', code: 'match_not_found' });
  });

  it('GET /api/matches/:id/touches and /api/stats/heatmap (heatmap Phase 2)', async () => {
    const db = build();
    db.prepare('INSERT INTO ball_touches (match_id, player_id, team, x, y) VALUES (1, 1, 0, 10, 20)').run();

    const t = await app.inject({ method: 'GET', url: '/api/matches/1/touches' });
    expect(t.statusCode).toBe(200);
    expect(t.json()).toMatchObject({ matchId: 1, myTeam: 0, players: [{ isMe: true, points: [{ x: 10, y: 20 }] }] });
    const missingTouches = await app.inject({ method: 'GET', url: '/api/matches/999/touches' });
    expect(missingTouches.statusCode).toBe(404);
    expect(missingTouches.json()).toEqual({ error: 'match not found', code: 'match_not_found' });

    const h = await app.inject({ method: 'GET', url: '/api/stats/heatmap?period=all' });
    expect(h.statusCode).toBe(200);
    expect(h.json()).toEqual({ points: [{ team: 0, x: 10, y: 20 }] });
  });

  it('GET /api/players and POST /api/periods', async () => {
    build();
    expect(Array.isArray((await app.inject({ method: 'GET', url: '/api/players' })).json())).toBe(true);
    const created = await app.inject({ method: 'POST', url: '/api/periods', payload: { name: 'X', startsOn: '2026-06-01', endsOn: '2026-06-30' } });
    expect(created.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/periods' })).json().custom).toHaveLength(1);
  });

  it('GET /api/players/:id returns 404 with a code for a nonexistent id', async () => {
    build();
    const res = await app.inject({ method: 'GET', url: '/api/players/nao-existe' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'player not found', code: 'player_not_found' });
  });

  it('POST /api/ranks and GET /api/ranks', async () => {
    build();
    await app.inject({ method: 'POST', url: '/api/ranks', payload: { playlist: '2v2', rank: 'Diamond', division: 2, recordedAt: '2026-06-01' } });
    const r = (await app.inject({ method: 'GET', url: '/api/ranks' })).json();
    expect(r.latest).toHaveLength(1);
  });

  it('an invalid POST body returns 400 with a code, not 500', async () => {
    build();
    const period = await app.inject({ method: 'POST', url: '/api/periods', payload: { name: 'sem data' } });
    expect(period.statusCode).toBe(400);
    expect(period.json()).toEqual({ error: 'name and startsOn are required', code: 'period_fields_required' });
    const rank = await app.inject({ method: 'POST', url: '/api/ranks', payload: { playlist: '2v2' } });
    expect(rank.statusCode).toBe(400);
    expect(rank.json()).toEqual({ error: 'playlist, rank and recordedAt are required', code: 'rank_fields_required' });
  });

  it('POST /api/ranks rejects out-of-domain values and inserts no row', async () => {
    const db = build();
    const res = await app.inject({
      method: 'POST',
      url: '/api/ranks',
      payload: { playlist: '4v4', rank: 'Admin', division: 999, recordedAt: 'not-a-date' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid playlist', code: 'invalid_playlist' });
    expect(db.prepare('SELECT COUNT(*) AS n FROM rank_entries').get()).toMatchObject({ n: 0 });
  });

  it('POST /api/periods rejects invalid/inverted dates and inserts no row', async () => {
    const db = build();
    const invalid = await app.inject({ method: 'POST', url: '/api/periods', payload: { name: 'X', startsOn: 'not-a-date', endsOn: null } });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().code).toBe('invalid_starts_on');
    const inverted = await app.inject({ method: 'POST', url: '/api/periods', payload: { name: 'X', startsOn: '2026-06-10', endsOn: '2026-06-01' } });
    expect(inverted.statusCode).toBe(400);
    expect(inverted.json().code).toBe('period_end_before_start');
    expect(db.prepare('SELECT COUNT(*) AS n FROM custom_periods').get()).toMatchObject({ n: 0 });
  });

  it('PATCH /api/periods/:id rejects extra properties and invalid dates without mutating, and 404s for a nonexistent ID', async () => {
    const db = build();
    const created = await app.inject({ method: 'POST', url: '/api/periods', payload: { name: 'X', startsOn: '2026-06-01', endsOn: '2026-06-30' } });
    const id = created.json().id;

    const extra = await app.inject({ method: 'PATCH', url: `/api/periods/${id}`, payload: { name: 'Y', evil: true } });
    expect(extra.statusCode).toBe(400);
    expect(extra.json().code).toBe('unknown_field');

    const badDate = await app.inject({ method: 'PATCH', url: `/api/periods/${id}`, payload: { startsOn: 'not-a-date' } });
    expect(badDate.statusCode).toBe(400);
    expect(badDate.json().code).toBe('invalid_starts_on');

    const inverted = await app.inject({ method: 'PATCH', url: `/api/periods/${id}`, payload: { endsOn: '2026-01-01' } });
    expect(inverted.statusCode).toBe(400);
    expect(inverted.json().code).toBe('period_end_before_start');

    // nothing mutated
    expect(db.prepare('SELECT name, starts_on AS startsOn, ends_on AS endsOn FROM custom_periods WHERE id = ?').get(id))
      .toEqual({ name: 'X', startsOn: '2026-06-01', endsOn: '2026-06-30' });

    const missing = await app.inject({ method: 'PATCH', url: '/api/periods/999999', payload: { name: 'Y' } });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: 'period not found', code: 'period_not_found' });

    const malformedId = await app.inject({ method: 'PATCH', url: '/api/periods/not-a-number', payload: { name: 'Y' } });
    expect(malformedId.statusCode).toBe(400);
    expect(malformedId.json()).toEqual({ error: 'invalid id', code: 'invalid_id' });

    const ok = await app.inject({ method: 'PATCH', url: `/api/periods/${id}`, payload: { name: 'Y' } });
    expect(ok.statusCode).toBe(200);
    expect(db.prepare('SELECT name FROM custom_periods WHERE id = ?').get(id)).toMatchObject({ name: 'Y' });
  });

  it('PUT /api/settings/:key rejects a non-string value with a code', async () => {
    build();
    const res = await app.inject({ method: 'PUT', url: '/api/settings/dash.variant', payload: { value: 42 } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'value (string) is required', code: 'setting_value_required' });
  });

  it('PUT /api/settings/:key rejects a key outside the allowlist', async () => {
    build();
    for (const key of ['hack.me', 'password', 'skinner', 'overlayx.foo', '__proto__']) {
      const res = await app.inject({ method: 'PUT', url: `/api/settings/${key}`, payload: { value: 'x' } });
      expect(res.statusCode, `key=${key}`).toBe(400);
      expect(res.json()).toEqual({ error: 'key not allowed', code: 'setting_key_not_allowed' });
    }
  });

  it('PUT /api/settings/:key rejects a value above the byte cap', async () => {
    build();
    const res = await app.inject({ method: 'PUT', url: '/api/settings/skin', payload: { value: 'x'.repeat(MAX_SETTING_VALUE_BYTES + 1) } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: `value too large (max ${MAX_SETTING_VALUE_BYTES} bytes)`, code: 'setting_value_too_large' });
  });

  it('PUT /api/settings/:key: regression — every real key in the inventory (web+server) still passes', async () => {
    const db = build();
    // Inventory: grep in web/src (useSkin, useLang, useDashboardView, useOverlayWidgets,
    // Portal/Dashboard/Matches/Config.tsx) + this ticket's new layout.active pointer.
    const realKeys = [
      'skin', 'dashboardView', 'ui.lang', 'overlay.widgets', 'overlay.layout',
      'dash.variant', 'dash.switcher', 'match.variant', 'layout.active',
    ];
    for (const key of realKeys) {
      const res = await app.inject({ method: 'PUT', url: `/api/settings/${key}`, payload: { value: 'v' } });
      expect(res.statusCode, `key=${key}`).toBe(200);
      expect(db.prepare('SELECT value FROM settings WHERE key = ?').get(key)).toMatchObject({ value: 'v' });
    }
  });

  it('PUT /api/settings/:key: ROW cap on the table — a new key hits the cap, updating an existing key always passes', async () => {
    build();
    for (let i = 0; i < MAX_SETTINGS_ROWS; i++) {
      const res = await app.inject({ method: 'PUT', url: `/api/settings/dash.k${i}`, payload: { value: 'v' } });
      expect(res.statusCode, `seed key ${i}`).toBe(200);
    }
    const novaChave = await app.inject({ method: 'PUT', url: '/api/settings/dash.novo', payload: { value: 'v' } });
    expect(novaChave.statusCode).toBe(400);
    expect(novaChave.json()).toEqual({ error: `key limit reached (max ${MAX_SETTINGS_ROWS})`, code: 'settings_full' });

    const updateExistente = await app.inject({ method: 'PUT', url: '/api/settings/dash.k0', payload: { value: 'v2' } });
    expect(updateExistente.statusCode).toBe(200);
    expect(updateExistente.json()).toEqual({ key: 'dash.k0', value: 'v2' });
  });

  it('DELETE /api/layouts/:id clears layout.active only when it is the deleted preset', async () => {
    build();
    const l1 = (await app.inject({ method: 'POST', url: '/api/layouts', payload: { name: 'A', doc: {} } })).json();
    const l2 = (await app.inject({ method: 'POST', url: '/api/layouts', payload: { name: 'B', doc: {} } })).json();

    // deletes a preset that is NOT the active one: the pointer stays intact
    await app.inject({ method: 'PUT', url: '/api/settings/layout.active', payload: { value: String(l2.id) } });
    await app.inject({ method: 'DELETE', url: `/api/layouts/${l1.id}` });
    expect((await app.inject({ method: 'GET', url: '/api/settings/layout.active' })).json()).toEqual({ key: 'layout.active', value: String(l2.id) });

    // deletes the ACTIVE preset: the pointer gets cleared
    await app.inject({ method: 'DELETE', url: `/api/layouts/${l2.id}` });
    expect((await app.inject({ method: 'GET', url: '/api/settings/layout.active' })).json()).toEqual({ key: 'layout.active', value: null });
  });

  it('full CRUD for /api/layouts', async () => {
    const db = build();

    expect((await app.inject({ method: 'GET', url: '/api/layouts' })).json()).toEqual([]);

    const missing = await app.inject({ method: 'GET', url: '/api/layouts/999' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: 'preset not found', code: 'layout_not_found' });

    const created = await app.inject({
      method: 'POST',
      url: '/api/layouts',
      payload: { name: 'Compacto', doc: { idle: { odometer: 'b1c1' } } },
    });
    expect(created.statusCode).toBe(200);
    const layout = created.json();
    expect(layout).toMatchObject({ name: 'Compacto', doc: { idle: { odometer: 'b1c1' } } });
    expect(typeof layout.id).toBe('number');

    // the list has only id+name+updatedAt (the seed asks for a LIST; doc doesn't travel here)
    const list = (await app.inject({ method: 'GET', url: '/api/layouts' })).json();
    expect(list).toEqual([{ id: layout.id, name: 'Compacto', updatedAt: layout.updatedAt }]);

    const got = (await app.inject({ method: 'GET', url: `/api/layouts/${layout.id}` })).json();
    expect(got).toMatchObject({ id: layout.id, name: 'Compacto', doc: { idle: { odometer: 'b1c1' } } });

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/layouts/${layout.id}`,
      payload: { name: 'Compacto v2', doc: { idle: {} } },
    });
    expect(updated.statusCode).toBe(200);
    const reGot = (await app.inject({ method: 'GET', url: `/api/layouts/${layout.id}` })).json();
    expect(reGot).toMatchObject({ name: 'Compacto v2', doc: { idle: {} } });

    const updateMissing = await app.inject({ method: 'PUT', url: '/api/layouts/999', payload: { name: 'X', doc: {} } });
    expect(updateMissing.statusCode).toBe(404);
    expect(updateMissing.json()).toEqual({ error: 'preset not found', code: 'layout_not_found' });

    await app.inject({ method: 'DELETE', url: `/api/layouts/${layout.id}` });
    expect(db.prepare('SELECT COUNT(*) AS n FROM layouts').get()).toMatchObject({ n: 0 });
    const afterDelete = await app.inject({ method: 'GET', url: `/api/layouts/${layout.id}` });
    expect(afterDelete.statusCode).toBe(404);
  });

  it('POST /api/layouts rejects a missing name, missing doc, doc above the cap, and inserts no row', async () => {
    const db = build();

    const noName = await app.inject({ method: 'POST', url: '/api/layouts', payload: { doc: {} } });
    expect(noName.statusCode).toBe(400);
    expect(noName.json().code).toBe('name_required');

    const noDoc = await app.inject({ method: 'POST', url: '/api/layouts', payload: { name: 'X' } });
    expect(noDoc.statusCode).toBe(400);
    expect(noDoc.json().code).toBe('doc_required');

    const tooBig = await app.inject({
      method: 'POST',
      url: '/api/layouts',
      payload: { name: 'X', doc: { blob: 'x'.repeat(MAX_DOC_BYTES) } },
    });
    expect(tooBig.statusCode).toBe(400);
    expect(tooBig.json().code).toBe('doc_too_large');

    expect(db.prepare('SELECT COUNT(*) AS n FROM layouts').get()).toMatchObject({ n: 0 });
  });

  it('POST /api/layouts with a malformed JSON body returns 4xx, not 500', async () => {
    build();
    const res = await app.inject({
      method: 'POST',
      url: '/api/layouts',
      payload: '{ nome invalido',
      headers: { 'content-type': 'application/json' },
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
  });

  it('POST /api/ranks accepts valid cases and division bounds (1, 4, null)', async () => {
    build();
    for (const division of [1, 4, null]) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/ranks',
        payload: { playlist: '2v2', rank: 'Diamond', division, recordedAt: '2026-06-01' },
      });
      expect(res.statusCode).toBe(200);
    }
  });
});
