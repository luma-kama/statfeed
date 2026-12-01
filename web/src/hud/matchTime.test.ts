import { describe, expect, it } from 'vitest';
import { fatia, fmtMinSec, matchTimeDe, pct } from './matchTime';
import { initialHudState, reduce, type ServerMsg } from './state';

describe('matchTime', () => {
  it('fmtMinSec: m:ss, with an hour only past 60min', () => {
    expect(fmtMinSec(492)).toBe('8:12');
    expect(fmtMinSec(68)).toBe('1:08');
    expect(fmtMinSec(9)).toBe('0:09');
    expect(fmtMinSec(3753)).toBe('1:02:33');
  });

  it('fmtMinSec: "we don\'t know" never becomes 0:00', () => {
    expect(fmtMinSec(null)).toBe('—');
    expect(fmtMinSec(undefined)).toBe('—');
    expect(fmtMinSec(-1)).toBe('—');
    expect(fmtMinSec(0)).toBe('0:00'); // a MEASURED zero is still zero
  });

  it('pct rounds the fraction to an integer', () => {
    expect(pct(0.538)).toBe(54);
    expect(pct(0.5)).toBe(50);
  });

  it('fatia: the circumference is worth 100, so the slice is the percentage itself', () => {
    // 1st slice (54%) starts at 12 o'clock; the 2nd (46%) starts where the 1st ended
    expect(fatia(0.54, 0)).toEqual({ dash: '54 46', offset: 25 });
    expect(fatia(0.46, 0.54)).toEqual({ dash: '46 54', offset: -29 });
    // the two slices always close the full circle
    const a = fatia(0.3, 0);
    const b = fatia(0.7, 0.3);
    expect(Number(a.dash.split(' ')[0]) + Number(b.dash.split(' ')[0])).toBe(100);
  });

  it('fatia: a fraction outside [0,1] never leaks out of the pie', () => {
    expect(fatia(1.4, 0).dash).toBe('100 0');
    expect(fatia(-0.2, 0).dash).toBe('0 100');
  });
});

describe('matchTimeDe — the wire payload becoming the screen object', () => {
  it('translates all four fields', () => {
    expect(matchTimeDe({ wallSeconds: 492, pausedSeconds: 61, otSeconds: 68, possession: [0.54, 0.46] })).toEqual({
      wallSeconds: 492,
      pausedSeconds: 61,
      otSeconds: 68,
      possession: [0.54, 0.46],
    });
  });

  it('missing payload = missing block (an old payload without time fields)', () => {
    expect(matchTimeDe(undefined)).toBeNull();
    expect(matchTimeDe(null)).toBeNull();
  });

  it('a missing field becomes null, never zero — "we don\'t know" != "it was zero"', () => {
    const t = matchTimeDe({ wallSeconds: 492 });
    expect(t).toEqual({ wallSeconds: 492, pausedSeconds: null, otSeconds: null, possession: null });
    expect(fmtMinSec(t!.pausedSeconds)).toBe('—');
  });

  it('with no overtime the field is null — and that\'s how the plate disappears from the screen', () => {
    expect(matchTimeDe({ wallSeconds: 300, otSeconds: null })!.otSeconds).toBeNull();
  });

  it('a ZERO pause is "not measured", not "didn\'t happen" (product decision)', () => {
    // the recorder only just started MEASURING the pause: a match recorded before that
    // arrives with zero, and asserting "0:00 stopped" about something nobody measured is worse than
    // the em dash. Accepted trade-off: a match legitimately without a pause also disappears.
    const t = matchTimeDe({ wallSeconds: 421, pausedSeconds: 0 });
    expect(t!.pausedSeconds).toBeNull();
    expect(fmtMinSec(t!.pausedSeconds)).toBe('—');
    // and a genuinely measured pause still passes through whole
    expect(matchTimeDe({ wallSeconds: 421, pausedSeconds: 53 })!.pausedSeconds).toBe(53);
  });

  it('malformed possession never becomes a lopsided pie', () => {
    expect(matchTimeDe({ possession: [0.5] as unknown as [number, number] })!.possession).toBeNull();
    expect(matchTimeDe({ possession: 'meio a meio' as unknown as [number, number] })!.possession).toBeNull();
  });

  it('a negative or non-numeric number is "we don\'t know"', () => {
    expect(matchTimeDe({ wallSeconds: -5, pausedSeconds: NaN })).toEqual({
      wallSeconds: null,
      pausedSeconds: null,
      otSeconds: null,
      possession: null,
    });
  });
});

describe('the reducer stores the time on match-ended', () => {
  const fim = (tempo?: unknown): ServerMsg =>
    ({ type: 'match-ended', result: 'win', team0: 4, team1: 2, ...(tempo ? { tempo } : {}) }) as ServerMsg;

  it('with time in the payload, the state carries the screen object', () => {
    const s = reduce(initialHudState, fim({ wallSeconds: 492, pausedSeconds: 61, otSeconds: null, possession: [0.6, 0.4] }));
    expect(s.matchTime).toEqual({ wallSeconds: 492, pausedSeconds: 61, otSeconds: null, possession: [0.6, 0.4] });
  });

  it('with no time in the payload (production today), matchTime stays null and the screen doesn\'t change', () => {
    expect(reduce(initialHudState, fim()).matchTime).toBeNull();
  });

  it('a new match resets the previous one\'s time', () => {
    const comTempo = reduce(initialHudState, fim({ wallSeconds: 492 }));
    expect(comTempo.matchTime).not.toBeNull();
    const novaPartida = reduce(comTempo, { type: 'phase', phase: 'intro' } as ServerMsg);
    expect(novaPartida.matchTime).toBeNull();
  });
});
