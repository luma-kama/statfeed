import type { FastifyInstance } from 'fastify';
import type { Db } from './db.js';
import { getSetting, setSetting, deleteSetting, isAllowedSettingKey, MAX_SETTING_VALUE_BYTES, MAX_SETTINGS_ROWS, settingsRowCount } from './db.js';
import * as stats from './stats.js';
import { statTotals } from './stat-totals.js';
import * as periods from './periods.js';
import * as ranks from './ranks.js';
import * as layouts from './layouts.js';
import * as tournament from './tournament.js';

/** Registers all of the portal's REST routes. `period` (query) is a spec resolved by periods.resolvePeriod. */
export function registerApi(app: FastifyInstance, db: Db): void {
  const range = (spec: unknown) => periods.resolvePeriod(db, typeof spec === 'string' ? spec : 'all');

  // Process identity: this is how a second copy of Statfeed discovers
  // that the preferred port is already OURS and exits, instead of coming up on a
  // neighboring port and becoming a second collector for the same game (an internal
  // finding on deduping overlapping raw captures).
  app.get('/api/ping', () => ({ statfeed: true, pid: process.pid }));

  // Dashboard (V1/V2/V3): period aggregate + a fixed 7-day window, the
  // full Statfeed Score series, enriched recents, records, streak, and reencounters.
  app.get<{ Querystring: { period?: string } }>('/api/stats/overview', (req) => {
    const r = range(req.query.period);
    return {
      stats: stats.periodStats(db, r),
      stats7: stats.periodStats(db, { from: new Date(Date.now() - 7 * 864e5).toISOString() }),
      series: stats.ratingSeries(db, r),
      recent: stats.recentMatches(db, 14),
      bests: stats.personalBests(db),
      streaks: stats.winStreaks(db),
      reencontro: stats.topReencontros(db, 3),
    };
  });

  app.get('/api/stats/monthly', () => stats.monthlyBreakdown(db));

  // the portal's Stats page: the period's inventory in a single payload (StatTotals)
  app.get<{ Querystring: { period?: string } }>('/api/stats/totals', (req) =>
    statTotals(db, range(req.query.period)),
  );

  // full personal records (portal); the HUD filters today's from /api/hud/summary
  app.get('/api/stats/bests', () => stats.personalBests(db));

  // the HUD's between-matches screens: windows (session/today/7d/30d/all-time) + streak record
  app.get('/api/hud/summary', () => ({
    windows: stats.hudSummary(db),
    streak: stats.winStreaks(db),
    bests: stats.personalBests(db),
    career: stats.careerGoalMoments(db),
  }));

  // the post-game touch heatmap: the points from the last ended match
  app.get('/api/hud/last-touches', () => stats.lastMatchTouches(db));

  app.get<{ Querystring: { a?: string; b?: string } }>('/api/stats/compare', (req) =>
    stats.comparePeriods(db, range(req.query.a), range(req.query.b)),
  );

  app.get<{ Querystring: { period?: string } }>('/api/matches', (req) => stats.matchList(db, range(req.query.period)));

  app.get<{ Params: { id: string } }>('/api/matches/:id', (req, reply) => {
    const d = stats.matchDetail(db, Number(req.params.id));
    return d ?? reply.code(404).send({ error: 'match not found', code: 'match_not_found' });
  });

  // the rating receipt: JSON a third party can verify — events,
  // context, denominator, version parameters, and frozen ratings. It's the "check it yourself"
  // an organizer needs; the player uses the portal's surface instead.
  app.get<{ Params: { id: string } }>('/api/matches/:id/sfs-receipt', (req, reply) => {
    const d = stats.sfsReceipt(db, Number(req.params.id));
    return d ?? reply.code(404).send({ error: 'match not found', code: 'match_not_found' });
  });

  // per-player heatmap for the match (portal Phase 2 — grid of maps)
  app.get<{ Params: { id: string } }>('/api/matches/:id/touches', (req, reply) => {
    const d = stats.matchTouches(db, Number(req.params.id));
    return d ?? reply.code(404).send({ error: 'match not found', code: 'match_not_found' });
  });

  // my profile's average heatmap for the period (portal Phase 2)
  app.get<{ Querystring: { period?: string } }>('/api/stats/heatmap', (req) => stats.touchProfile(db, range(req.query.period)));

  app.get<{ Querystring: { minMatches?: string } }>('/api/players', (req) =>
    stats.playerCatalog(db, { minMatches: req.query.minMatches ? Number(req.query.minMatches) : 1 }),
  );

  app.get<{ Params: { id: string } }>('/api/players/:id', (req, reply) => {
    // Fastify already decodes the path param; a second decode would break on an id with a literal '%'
    const d = stats.playerDossier(db, req.params.id);
    return d ?? reply.code(404).send({ error: 'player not found', code: 'player_not_found' });
  });

  app.get('/api/periods', () => ({ auto: periods.autoMonths(db), custom: periods.listPeriods(db) }));
  app.post<{ Body: { name: string; startsOn: string; endsOn: string | null } }>('/api/periods', (req, reply) => {
    const b = req.body;
    if (!b?.name || !b?.startsOn) return reply.code(400).send({ error: 'name and startsOn are required', code: 'period_fields_required' });
    const entry = { name: b.name, startsOn: b.startsOn, endsOn: b.endsOn ?? null };
    const domainError = periods.validatePeriodEntry(entry);
    if (domainError) return reply.code(400).send(domainError);
    return periods.createPeriod(db, entry);
  });
  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>('/api/periods/:id', (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'invalid id', code: 'invalid_id' });
    const cur = periods.getPeriod(db, id);
    if (!cur) return reply.code(404).send({ error: 'period not found', code: 'period_not_found' });
    const domainError = periods.validatePeriodPatch(cur, req.body);
    if (domainError) return reply.code(400).send(domainError);
    periods.updatePeriod(db, id, req.body);
    return { ok: true };
  });
  app.delete<{ Params: { id: string } }>('/api/periods/:id', (req) => {
    periods.deletePeriod(db, Number(req.params.id));
    return { ok: true };
  });

  app.get('/api/ranks', () => ({
    latest: ranks.latestRanks(db),
    history: Object.fromEntries(ranks.RL_PLAYLISTS.map((pl) => [pl, ranks.rankHistory(db, pl)])),
    vocab: { playlists: ranks.RL_PLAYLISTS, ranks: ranks.RL_RANKS },
  }));
  app.post<{ Body: { playlist: string; rank: string; division: number | null; recordedAt: string } }>('/api/ranks', (req, reply) => {
    const b = req.body;
    if (!b?.playlist || !b?.rank || !b?.recordedAt) return reply.code(400).send({ error: 'playlist, rank and recordedAt are required', code: 'rank_fields_required' });
    const entry = { playlist: b.playlist, rank: b.rank, division: b.division ?? null, recordedAt: b.recordedAt };
    const domainError = ranks.validateRankEntry(entry);
    if (domainError) return reply.code(400).send(domainError);
    return ranks.addRank(db, entry);
  });

  // Generic key-value (HUD skin, future preferences). value=null when absent.
  app.get<{ Params: { key: string } }>('/api/settings/:key', (req) => ({
    key: req.params.key,
    value: getSetting(db, req.params.key),
  }));
  app.put<{ Params: { key: string }; Body: { value: string } }>('/api/settings/:key', (req, reply) => {
    const v = req.body?.value;
    if (typeof v !== 'string') return reply.code(400).send({ error: 'value (string) is required', code: 'setting_value_required' });
    if (!isAllowedSettingKey(req.params.key)) return reply.code(400).send({ error: 'key not allowed', code: 'setting_key_not_allowed' });
    if (Buffer.byteLength(v, 'utf8') > MAX_SETTING_VALUE_BYTES) {
      return reply.code(400).send({ error: `value too large (max ${MAX_SETTING_VALUE_BYTES} bytes)`, code: 'setting_value_too_large' });
    }
    // the cap only applies to a NEW key — updating an existing key never hits it
    const isNewKey = getSetting(db, req.params.key) === null;
    if (isNewKey && settingsRowCount(db) >= MAX_SETTINGS_ROWS) {
      return reply.code(400).send({ error: `key limit reached (max ${MAX_SETTINGS_ROWS})`, code: 'settings_full' });
    }
    setSetting(db, req.params.key, v);
    return { key: req.params.key, value: v };
  });

  // HUD editor presets: its own table because the seed
  // needs a LIST, which the generic KV can't do. `doc` is opaque here (E4's schema);
  // the "which preset is active" pointer is just `layout.active` in the KV above, no new route.
  app.get('/api/layouts', () => layouts.listLayouts(db));

  app.get<{ Params: { id: string } }>('/api/layouts/:id', (req, reply) => {
    const l = layouts.getLayout(db, Number(req.params.id));
    return l ?? reply.code(404).send({ error: 'preset not found', code: 'layout_not_found' });
  });

  app.post<{ Body: { name: string; doc: unknown } }>('/api/layouts', (req, reply) => {
    const b = req.body ?? ({} as { name?: unknown; doc?: unknown });
    const domainError = layouts.validateLayoutInput(b);
    if (domainError) return reply.code(400).send(domainError);
    return layouts.createLayout(db, b.name as string, b.doc);
  });

  app.put<{ Params: { id: string }; Body: { name: string; doc: unknown } }>('/api/layouts/:id', (req, reply) => {
    const id = Number(req.params.id);
    if (!layouts.getLayout(db, id)) return reply.code(404).send({ error: 'preset not found', code: 'layout_not_found' });
    const b = req.body ?? ({} as { name?: unknown; doc?: unknown });
    const domainError = layouts.validateLayoutInput(b);
    if (domainError) return reply.code(400).send(domainError);
    layouts.updateLayout(db, id, b.name as string, b.doc);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/api/layouts/:id', (req) => {
    const id = Number(req.params.id);
    layouts.deleteLayout(db, id);
    // the deleted preset was the active one → clear the pointer the server itself made stale
    // (the frontend's tolerant read is still the real defense against a pointer that's
    // stale for OTHER reasons; this here just avoids leaving obvious litter)
    if (getSetting(db, 'layout.active') === String(id)) deleteSetting(db, 'layout.active');
    return { ok: true };
  });

  // Simulated Tournament: state is always DERIVED (a pure fold over real
  // matches, tournament.state) — the only new write is the append-only closure, done
  // inside state()/abandonRun() itself. Ruleset is a hardcoded literal array (YAGNI).
  app.post('/api/tournament/start', (_req, reply) => {
    const r = tournament.startRun(db, new Date().toISOString());
    return 'error' in r ? reply.code(400).send(r) : r;
  });

  app.get('/api/tournament', () => tournament.state(db));

  app.post('/api/tournament/abandon', (_req, reply) => {
    const r = tournament.abandonRun(db, new Date().toISOString());
    return 'error' in r ? reply.code(400).send(r) : r;
  });
}
