import { describe, expect, it } from 'vitest';
import { encontroPartes, fmtDecimal, fmtDesde, fmtEncontro, fmtNota, fmtSessionClock, kmh, fmtClock, fmtElapsed, odometer, parseArena, platformOf, ratingTier, teamColor, tierEstavel } from './format';
import { pinTimeZone } from '../test-support/pin-time-zone';

describe('format', () => {
  // `fmtEncontro`/`encontroPartes` print the LOCAL date of an instant: 2026-08-07T12:00Z is the 7th from UTC-12 to UTC+11
  // and the 8th from UTC+12 up. The zone is a precondition of this file, not whatever the machine running it uses.
  pinTimeZone('America/Sao_Paulo', 180);

  it('fmtNota: Statfeed Score ALWAYS with a dot and 1 decimal place, in every language', () => {
    expect(fmtNota(7)).toBe('7.0');
    expect(fmtNota(0.3)).toBe('0.3');
    expect(fmtNota(8.64)).toBe('8.6');
    // the contrast that motivated the function: fmtDecimal follows the language (which is
    // correct for meters/height), the RATING doesn't — "7,0" on the goal screen was the reported bug.
    expect(fmtDecimal(7, 'pt-BR')).toBe('7,0');
  });

  it('kmh only rounds (the game already reports in km/h)', () => {
    expect(kmh(88.4)).toBe(88);
    expect(kmh(null)).toBeNull();
    expect(kmh(undefined)).toBeNull();
  });

  it('ratingTier: ≥7 good, 5–6.9 mid, <5 bad, null → null', () => {
    expect(ratingTier(7)).toBe('good');
    expect(ratingTier(9.2)).toBe('good');
    expect(ratingTier(6.9)).toBe('mid');
    expect(ratingTier(5)).toBe('mid');
    expect(ratingTier(4.9)).toBe('bad');
    expect(ratingTier(0)).toBe('bad');
    expect(ratingTier(null)).toBeNull();
  });

  // Full hysteresis table for
  // ?view=score: entering a tier uses the usual threshold, leaving
  // requires crossing 0.2 past it.
  it('tierEstavel: with no `anterior` (1st render/reconnect) falls through to plain ratingTier', () => {
    expect(tierEstavel(null, 7.0)).toBe('good');
    expect(tierEstavel(null, 6.5)).toBe('mid');
    expect(tierEstavel(null, 4.9)).toBe('bad');
  });

  it('tierEstavel: starting from good, only leaves at <=6.8 (mid) or <5.0 (bad) — stays good in between', () => {
    expect(tierEstavel('good', 6.9)).toBe('good'); // above 6.8: holds
    expect(tierEstavel('good', 7.5)).toBe('good');
    expect(tierEstavel('good', 6.8)).toBe('mid'); // at the threshold: leaves
    expect(tierEstavel('good', 6.0)).toBe('mid');
    expect(tierEstavel('good', 4.9)).toBe('bad'); // drops straight to bad, skipping mid
  });

  it('tierEstavel: starting from mid, enters good only at >=7.0 and bad only at <5.0', () => {
    expect(tierEstavel('mid', 6.9)).toBe('mid'); // below 7.0: holds
    expect(tierEstavel('mid', 7.0)).toBe('good');
    expect(tierEstavel('mid', 5.0)).toBe('mid'); // at the lower threshold: holds (only <5.0 leaves)
    expect(tierEstavel('mid', 4.9)).toBe('bad');
  });

  it('tierEstavel: starting from bad, enters good at >=7.0 and mid only at >=5.2 (0.2 dead band)', () => {
    expect(tierEstavel('bad', 5.1)).toBe('bad'); // below 5.2: holds at bad
    expect(tierEstavel('bad', 5.2)).toBe('mid'); // at the threshold: rises
    expect(tierEstavel('bad', 6.9)).toBe('mid');
    expect(tierEstavel('bad', 7.0)).toBe('good');
  });

  it('tierEstavel: fixture.mjs case — Ridgeback hits 6.9 twice and Sonora settles at 7.1, no flicker', () => {
    // Ridgeback: enters good (7.0+), then 6.9 twice in a row — without hysteresis
    // this would flip good→mid→good; with hysteresis it stays good the whole time (6.9 > 6.8).
    let tier: 'good' | 'mid' | 'bad' = tierEstavel(null, 7.0);
    tier = tierEstavel(tier, 6.9);
    expect(tier).toBe('good');
    tier = tierEstavel(tier, 6.9);
    expect(tier).toBe('good');
  });

  it('fmtDesde: coarse unit, years compose with months', () => {
    const now = Date.parse('2026-08-10T15:00:00.000Z');
    const em = (iso: string) => fmtDesde(iso, now);
    expect(em('2026-08-10T12:00:00.000Z')).toBe('hoje');
    expect(em('2026-08-09T12:00:00.000Z')).toBe('ontem');
    expect(em('2026-08-07T12:00:00.000Z')).toBe('há 3 dias');
    expect(em('2026-07-27T12:00:00.000Z')).toBe('há 2 semanas');
    expect(em('2026-05-10T12:00:00.000Z')).toBe('há 3 meses');
    expect(em('2025-08-05T12:00:00.000Z')).toBe('há 1 ano'); // 370 days: the <1 month remainder vanishes
    expect(em('2025-06-01T12:00:00.000Z')).toBe('há 1 ano e 2 meses');
    expect(em('2024-02-01T12:00:00.000Z')).toBe('há 2 anos e 6 meses');
    expect(fmtDesde(null, now)).toBeNull();
    expect(em('2026-08-11T12:00:00.000Z')).toBeNull(); // clock out of order
  });

  it('fmtDesde: lang="en" delegates to formatRelative in English', () => {
    const now = Date.parse('2026-08-10T15:00:00.000Z');
    expect(fmtDesde('2026-08-07T12:00:00.000Z', now, 'en')).toBe('3 days ago');
  });

  it('fmtEncontro assembles "date score role X ago" from the user\'s point of view', () => {
    const now = Date.parse('2026-08-10T15:00:00.000Z');
    expect(
      fmtEncontro({ startedAt: '2026-08-07T12:00:00.000Z', team0: 2, team1: 4, result: 'win', wasAlly: true }, now),
    ).toBe('07/08/26 4-2 Amigo há 3 dias');
    expect(
      fmtEncontro({ startedAt: '2026-05-10T12:00:00.000Z', team0: 3, team1: 1, result: 'loss', wasAlly: false }, now),
    ).toBe('10/05/26 1-3 Adversário há 3 meses');
    // no is_me flagged (server's wasAlly null) and no result: raw score, role omitted
    expect(fmtEncontro({ startedAt: '2026-08-09T12:00:00.000Z', team0: 1, team1: 2 }, now)).toBe('09/08/26 1-2 ontem');
    expect(fmtEncontro({}, now)).toBe('');
  });

  it('fmtEncontro: lang="en" translates the role and relative date, keeps dd/mm formatted by the en locale', () => {
    const now = Date.parse('2026-08-10T15:00:00.000Z');
    expect(
      fmtEncontro(
        { startedAt: '2026-08-07T12:00:00.000Z', team0: 2, team1: 4, result: 'win', wasAlly: true },
        now,
        'en',
      ),
    ).toBe('08/07/26 4-2 Ally 3 days ago');
  });

  it('encontroPartes: the SAME pieces that fmtEncontro joins (the intro card styles each one)', () => {
    const now = Date.parse('2026-08-10T15:00:00.000Z');
    const e = { startedAt: '2026-08-07T12:00:00.000Z', team0: 2, team1: 4, result: 'win', wasAlly: true };
    expect(encontroPartes(e, now)).toEqual({ data: '07/08/26', placar: '4-2', papel: 'Amigo', desde: 'há 3 dias' });
    // joining the pieces IS what fmtEncontro returns — one source, two formats
    const p = encontroPartes(e, now);
    expect([p.data, p.placar, p.papel, p.desde].join(' ')).toBe(fmtEncontro(e, now));
    // a missing piece comes back null: the card skips the slice instead of drawing a hole
    expect(encontroPartes({}, now)).toEqual({ data: null, placar: null, papel: null, desde: null });
  });

  it('fmtClock formats mm:ss and handles null', () => {
    expect(fmtClock(145)).toBe('2:25');
    expect(fmtClock(5)).toBe('0:05');
    expect(fmtClock(null)).toBe('--:--');
  });

  it('fmtElapsed summarizes session duration', () => {
    const t0 = Date.parse('2026-07-18T12:00:00.000Z');
    const em = (min: number) => fmtElapsed('2026-07-18T12:00:00.000Z', t0 + min * 60_000);
    expect(em(0)).toBe('agora');
    expect(em(12)).toBe('12min');
    expect(em(59)).toBe('59min');
    expect(em(60)).toBe('1h');
    expect(em(65)).toBe('1h05');
    expect(em(190)).toBe('3h10');
    expect(fmtElapsed(null)).toBeNull();
    expect(em(-5)).toBeNull(); // clock out of order never becomes a negative "ago" phrase
  });

  it('fmtElapsed: lang="en" only translates the "agora" case (min/h units stay the same)', () => {
    const t0 = Date.parse('2026-07-18T12:00:00.000Z');
    expect(fmtElapsed('2026-07-18T12:00:00.000Z', t0, 'en')).toBe('now');
    expect(fmtElapsed('2026-07-18T12:00:00.000Z', t0 + 65 * 60_000, 'en')).toBe('1h05');
  });

  it('fmtSessionClock: h:mm:ss with fixed digit count — the hour dims (odometer-style) until 1h is reached', () => {
    expect(fmtSessionClock(0)).toEqual({ text: '0:00:00', hourZero: true }); // 0s
    expect(fmtSessionClock(12_000)).toEqual({ text: '0:00:12', hourZero: true }); // 12s
    expect(fmtSessionClock((12 * 60 + 5) * 1000)).toEqual({ text: '0:12:05', hourZero: true }); // 12:05
    expect(fmtSessionClock((59 * 60 + 59) * 1000)).toEqual({ text: '0:59:59', hourZero: true }); // 59:59
    // crossed 1h: the pill does NOT change width (same digit count), it just lights up
    expect(fmtSessionClock((3600 + 4 * 60 + 22) * 1000)).toEqual({ text: '1:04:22', hourZero: false }); // 1:04:22
    // negative/garbage never becomes a clock running backward
    expect(fmtSessionClock(-5000)).toEqual({ text: '0:00:00', hourZero: true });
  });

  it('odometer separates padding zeros from real digits', () => {
    expect(odometer(371)).toMatchObject({ digitos: ['0', '0', '0', '3', '7', '1'], significativo: 3 });
    // the middle zero is NOT padding: significativo is still the first real one
    expect(odometer(502)).toMatchObject({ digitos: ['0', '0', '0', '5', '0', '2'], significativo: 3 });
    expect(odometer(0)).toMatchObject({ digitos: ['0', '0', '0', '0', '0', '0'], significativo: -1 });
    expect(odometer(7, 3).digitos).toEqual(['0', '0', '7']);
    expect(odometer(1234567).digitos).toEqual(['2', '3', '4', '5', '6', '7']); // overflows: keeps the low digits
  });

  it('parseArena resolves the friendly name and environment from the suffix', () => {
    expect(parseArena('EuroStadium_Night_P')).toEqual({ name: 'Mannfield', environment: 'Noite' });
    expect(parseArena('Stadium_P')).toEqual({ name: 'DFH Stadium', environment: null });
  });

  it('parseArena: lang="en" translates the environment, the arena name NEVER translates (proper noun)', () => {
    expect(parseArena('EuroStadium_Night_P', 'en')).toEqual({ name: 'Mannfield', environment: 'Night' });
    expect(parseArena('ff_dusk_p', 'en')).toEqual({ name: 'Estadio Vida', environment: 'Dusk' });
  });

  it('parseArena for an unknown map cleans the raw name and still catches the environment', () => {
    expect(parseArena('WeirdMap_Rainy_P')).toEqual({ name: 'WeirdMap', environment: 'Chuva' });
    expect(parseArena(null)).toEqual({ name: '—', environment: null });
  });

  it('parseArena ignores the asset\'s casing (ff_dusk_p used to show up raw as "FF")', () => {
    expect(parseArena('ff_dusk_p')).toEqual({ name: 'Estadio Vida', environment: 'Entardecer' });
    expect(parseArena('FF_Dusk_P')).toEqual({ name: 'Estadio Vida', environment: 'Entardecer' });
    expect(parseArena('wasteland_night_s_p')).toEqual({ name: 'Wasteland', environment: 'Noite' });
  });

  it('parseArena covers the 6 maps found during the design session (17/121 matches showed a raw name)', () => {
    expect(parseArena('Paname_Dusk_P')).toEqual({ name: 'Parc de Paris', environment: 'Entardecer' });
    expect(parseArena('UF_Night_P')).toEqual({ name: 'Futura Garden', environment: 'Noite' });
    expect(parseArena('UF_Day_P')).toEqual({ name: 'Futura Garden', environment: 'Dia' });
    expect(parseArena('CHN_Stadium_P')).toEqual({ name: 'Forbidden Temple', environment: null });
    expect(parseArena('CHN_Stadium_Day_P')).toEqual({ name: 'Forbidden Temple', environment: 'Dia' });
    expect(parseArena('Outlaw_Oasis_P')).toEqual({ name: 'Deadeye Canyon', environment: null });
    expect(parseArena('Underwater_GRS_P')).toEqual({ name: 'AquaDome', environment: null });
    expect(parseArena('mall_day_p')).toEqual({ name: 'Boostfield Mall', environment: 'Dia' });
  });

  it('teamColor uses the API color when it is meaningful', () => {
    expect(teamColor([{ num: 0, colorPrimary: '1873FF' }], 0, '#fallback')).toBe('#1873FF');
  });

  it('teamColor falls back when the API returns gray or nothing', () => {
    expect(teamColor([{ num: 0, colorPrimary: '959595' }], 0, '#fb')).toBe('#fb');
    expect(teamColor([{ num: 1, colorPrimary: 'E5E5E5' }], 1, '#fb')).toBe('#fb');
    expect(teamColor([], 0, '#fb')).toBe('#fb');
    expect(teamColor([{ num: 0 }], 0, '#fb')).toBe('#fb');
  });

  it('teamColor leaves a color with enough contrast untouched (doesn\'t mess with what\'s already legible)', () => {
    expect(teamColor([{ num: 0, colorPrimary: '4da3ff' }], 0, '#fb')).toBe('#4da3ff');
    expect(teamColor([{ num: 1, colorPrimary: 'C26418' }], 1, '#fb')).toBe('#C26418');
  });

  const chSum = (h: string) => parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16);

  it('teamColor lightens (preserving hue) a team color that is too dark — the Blinders case', () => {
    const dark = '0d1424'; // near-black blue: vanishes against the surface
    const out = teamColor([{ num: 0, colorPrimary: dark }], 0, '#fb');
    expect(out).not.toBe('#fb'); // doesn't fall back
    expect(out.toLowerCase()).not.toBe(`#${dark}`); // got corrected
    expect(chSum(out)).toBeGreaterThan(chSum(`#${dark}`)); // got lighter
  });

  it('teamColor falls back to ColorSecondary when it has more contrast than the dark primary', () => {
    expect(teamColor([{ num: 0, colorPrimary: '0a0a0a', colorSecondary: 'e0e0e0' }], 0, '#fb')).toBe('#e0e0e0');
  });

  it('platformOf parses the known platforms from the PrimaryId + fallback', () => {
    expect(platformOf('Steam|10000000000000000|0')).toBe('steam');
    expect(platformOf('Epic|00000000000000000000000000000abc|0')).toBe('epic');
    expect(platformOf('PS4|123|0')).toBe('psn');
    expect(platformOf('XboxOne|123|0')).toBe('xbox');
    expect(platformOf('Switch|123|0')).toBe('switch');
    expect(platformOf('Unknown|x|0')).toBe('platform');
    expect(platformOf(null)).toBe('platform');
    expect(platformOf(undefined)).toBe('platform');
  });
});
