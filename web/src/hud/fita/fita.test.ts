// web/src/hud/fita/fita.test.ts
// Tape player arithmetic. The test that matters most is the
// last one: folding the tape through `reduce()` has to produce EXACTLY the same
// state as folding the same messages coming from the socket — that's the proof
// Phase 0 didn't introduce a second renderer.
import { describe, expect, it } from 'vitest';
import { ateQuadro, duracaoFita, IDLE_TETO_MS, parseFita, parseFitaQuery, parseMeQuery } from './fita';
import { initialHudState, reduce, type ServerMsg } from '../state';
import { FITA_REAL_CURTA, LINHA_CORTE, LINHA_LIVE_COMPLETO, LINHA_LIVE_DELTA, OWNER_REAL } from './amostraReal';

const linha = (dt: number, msg: ServerMsg) => JSON.stringify({ dt, msg });
const fase = (phase: ServerMsg extends { type: 'phase' } ? never : 'idle' | 'intro' | 'live' | 'postgame'): ServerMsg =>
  ({ type: 'phase', phase }) as ServerMsg;

describe('parseFita', () => {
  it('accumulates the `dt` of each line into an ABSOLUTE `t` since the start', () => {
    const texto = [linha(0, fase('intro')), linha(250, fase('live')), linha(250, fase('postgame'))].join('\n');
    expect(parseFita(texto).map((q) => q.t)).toEqual([0, 250, 500]);
  });

  it('applies the cap in phases WITHOUT PLAY, and only there', () => {
    // enters idle and sits for 60s: the wait is worth at most IDLE_TETO_MS
    const texto = [
      linha(0, fase('idle')),
      linha(60_000, fase('idle')), // inside idle: capped
      linha(60_000, fase('intro')), // still inside idle (the phase only flips AFTER): capped
      linha(60_000, fase('live')), // already left idle: passes through whole
    ].join('\n');
    const ts = parseFita(texto).map((q) => q.t);
    expect(ts).toEqual([0, IDLE_TETO_MS, IDLE_TETO_MS * 2, IDLE_TETO_MS * 2 + 60_000]);
  });

  it('the two big `dt`s from the REAL tape: postgame shrinks, live does not', () => {
    // The only dt >= 5s in the 08/29 tape are these two, measured across the
    // whole file: 23.6s sitting in postgame and 14.0s inside live (ball parked,
    // slow kickoff). The first is a wait and shrinks; the second is MATCH PACE
    // and has to pass through intact — this is the distinction that replaced
    // the original "compress idle" rule.
    const texto = [
      linha(0, fase('postgame')),
      linha(23_600, fase('postgame')), // postgame wait
      linha(0, fase('live')),
      linha(14_000, fase('live')), // match pace
    ].join('\n');
    const ts = parseFita(texto).map((q) => q.t);
    expect(ts[1] - ts[0]).toBe(IDLE_TETO_MS); // 23.6s -> 15s
    expect(ts[3] - ts[2]).toBe(14_000); // 14.0s -> 14.0s, intact
  });

  it('skips empty and truncated lines instead of bringing the tape down (zero error screens)', () => {
    const texto = ['', linha(0, fase('intro')), '{"dt":250,"msg":{"type":"ph', '   ', linha(250, fase('live'))].join('\n');
    const q = parseFita(texto);
    expect(q).toHaveLength(2);
    expect(q.map((x) => x.t)).toEqual([0, 250]); // the broken line's `dt` doesn't count
  });

  it('treats a missing, negative or non-numeric `dt` as 0', () => {
    const texto = [
      JSON.stringify({ msg: fase('intro') }),
      JSON.stringify({ dt: -500, msg: fase('live') }),
      JSON.stringify({ dt: 'x', msg: fase('postgame') }),
    ].join('\n');
    expect(parseFita(texto).map((q) => q.t)).toEqual([0, 0, 0]);
  });

  it('duracaoFita is the `t` of the last frame; an empty tape is 0', () => {
    expect(duracaoFita(parseFita(''))).toBe(0);
    expect(duracaoFita(parseFita([linha(0, fase('intro')), linha(900, fase('live'))].join('\n')))).toBe(900);
  });
});

describe('ateQuadro (batch catch-up)', () => {
  const quadros = parseFita([linha(0, fase('intro')), linha(250, fase('live')), linha(250, fase('postgame'))].join('\n'));

  it('advances one frame at a time when the clock moves a little', () => {
    expect(ateQuadro(quadros, 0)).toBe(1);
    expect(ateQuadro(quadros, 250, 1)).toBe(2);
  });

  it('dispatches ALL due frames at once when the tab comes back from the background', () => {
    // tab minimized for 10 min: a player driven by `setTimeout(dt)` would have
    // drifted by minutes; with absolute `t` the cut jumps straight to the end of the tape
    expect(ateQuadro(quadros, 600_000, 0)).toBe(quadros.length);
  });

  it('never moves backward nor repeats an already-dispatched frame', () => {
    expect(ateQuadro(quadros, 0, 2)).toBe(2);
  });
});

describe('querystring', () => {
  it('reads ?fita= and ?me=; missing or empty are null', () => {
    expect(parseFitaQuery('?fita=/live/a.ndjson')).toBe('/live/a.ndjson');
    expect(parseFitaQuery('?vitrine=intro')).toBeNull();
    expect(parseFitaQuery('?fita=')).toBeNull();
    expect(parseMeQuery('?fita=/live/a.ndjson&me=Zeca')).toBe('Zeca');
    expect(parseMeQuery('?fita=/live/a.ndjson')).toBeNull();
  });

  // Release-review B10: any origin used to be accepted, so a link under the official domain could show an invented "real match".
  describe('?fita= is same-origin and under /live/ only (the rest is ignored as if absent)', () => {
    const ORIGIN = 'https://statfeed.gg';
    const q = (v: string) => parseFitaQuery(`?fita=${encodeURIComponent(v)}`, ORIGIN);

    it('accepts a path under /live/ and the same origin spelled out', () => {
      expect(q('/live/session-1788034711122.ndjson')).toBe('/live/session-1788034711122.ndjson');
      expect(q('https://statfeed.gg/live/session-1.ndjson')).toBe('/live/session-1.ndjson');
      expect(q('live/session-1.ndjson')).toBe('/live/session-1.ndjson'); // a relative value is resolved against the origin root, then judged
    });

    it('refuses another origin, in every spelling', () => {
      for (const v of [
        'https://attacker.example/x.ndjson',
        'https://attacker.example/live/x.ndjson',
        '//attacker.example/live/x.ndjson',
        '/\\attacker.example/live/x.ndjson',
        '\\\\attacker.example\\live\\x.ndjson',
        'http://statfeed.gg/live/x.ndjson', // same host, other scheme = other origin
        'https://statfeed.gg:8443/live/x.ndjson',
        'https://statfeed.gg.attacker.example/live/x.ndjson',
        'https://user@attacker.example/live/x.ndjson',
        'data:application/x-ndjson,{}',
        'blob:https://statfeed.gg/abc',
        'javascript:alert(1)',
      ]) expect(q(v), v).toBeNull();
    });

    it('refuses another folder of the same origin, and a path that climbs out of /live/', () => {
      for (const v of ['/app/index.html', '/x.ndjson', '/live', '/live/', '/livex/a.ndjson', '/LIVE/a.ndjson',
        '/live/../x.ndjson', '/live/%2e%2e/x.ndjson', '/live/./../x.ndjson', '/live/..\\x.ndjson']) {
        expect(q(v), v).toBeNull();
      }
    });

    // `%2f` (slash), `%5c` (backslash) and `%00` (NUL). The edge program judges the RAW path (the recorder's `session-<epoch>.ndjson` and the
    // pointer are the only names it serves), so none of these can reach a file there. What THIS parser must hold is narrower and is what these
    // cases pin: it never DECODES them. The value that reaches `fetch` is the one that was written, still encoded; a decoded `%2e%2e%2f`
    // would be a `../`, a decoded `%5c` a path separator on some servers, a decoded `%00` the end of a name.
    describe('percent-encoded separators and NUL', () => {
      const NUL = String.fromCodePoint(0);
      const unsafe = /(?:^|\/)\.{1,2}(?:\/|$)|\\|\u0000/; // a raw dot segment, a raw backslash, a raw NUL

      it('inside /live/ they stay encoded, verbatim, and never become a separator, a dot segment or a NUL', () => {
        for (const v of [
          '/live/a%2fb.ndjson', '/live/a%2Fb.ndjson', '/live/..%2fx.ndjson', '/live/..%2Fx.ndjson', '/live/%2e%2e%2fx.ndjson',
          '/live/a%5cb.ndjson', '/live/a%5Cb.ndjson', '/live/..%5cx.ndjson',
          '/live/a%00b.ndjson', '/live/a.ndjson%00', '/live/a.ndjson%00.png', '/live/%00',
          '/live/a%252fb.ndjson', // a double encoding is one encoding of a percent sign, not a slash
        ]) {
          const r = q(v);
          expect(r, v).toBe(v);
          expect(unsafe.test(r ?? ''), v).toBe(false);
        }
      });

      it('a raw NUL in the value reaches fetch as %00, never as a character', () => {
        const r = q(`/live/a${NUL}b.ndjson`);
        expect(r).toBe('/live/a%00b.ndjson');
        expect(r).not.toContain(NUL);
      });

      it('encoding the folder itself (or its slash) does not get past the prefix: refused', () => {
        for (const v of ['/live%2fx.ndjson', '/live%2Fx.ndjson', '%2flive/x.ndjson', '/%6cive/x.ndjson', '/%6Cive/x.ndjson', '/live%5cx.ndjson', '/live%00/x.ndjson', '/live%00']) {
          expect(q(v), v).toBeNull();
        }
      });

      it('an encoded dot segment ABOVE the root is clamped by the URL parser to the plain path (the same one a browser would request)', () => {
        expect(q('/%2e%2e/live/x.ndjson')).toBe('/live/x.ndjson');
      });
    });

    it('the origin is the one the page is on (default), so the same rule holds on localhost', () => {
      expect(parseFitaQuery('?fita=https://attacker.example/live/x.ndjson')).toBeNull();
      expect(parseFitaQuery('?fita=/live/x.ndjson')).toBe('/live/x.ndjson');
    });

    it('drops query and fragment of the accepted value (only the normalized path is fetched)', () => {
      expect(q('/live/a.ndjson?x=https://attacker.example#h')).toBe('/live/a.ndjson');
    });
  });
});

describe('against the REAL tape (publisher lines, not a fixture of mine)', () => {
  it('parses the recorder format without tripping on the `status` cut-in', () => {
    const q = parseFita(FITA_REAL_CURTA);
    expect(q).toHaveLength(5);
    expect(q[0].t).toBe(0); // the tape always starts on a cut-in, with dt 0
    expect(q.map((x) => x.msg.type)).toEqual(['status', 'live', 'phase', 'live', 'goal']);
  });

  it('the DELTA `live` frame does not erase teams/arena/session from the previous frame', () => {
    // Warning 2 of the tape's README: only the 1st frame after a cut-in carries
    // these fields. The `?? s.X` in the reducer is what covers it — this test is
    // what proves the player needed no special handling for the delta.
    const completo = parseFita([LINHA_CORTE, LINHA_LIVE_COMPLETO].join('\n'));
    const comDelta = parseFita(FITA_REAL_CURTA);

    const apos2 = completo.reduce((s, q) => reduce(s, q.msg), initialHudState);
    const aposDelta = comDelta.reduce((s, q) => reduce(s, q.msg), initialHudState);

    expect(JSON.parse(LINHA_LIVE_DELTA).msg.teams).toBeUndefined(); // the delta IS a delta
    expect(aposDelta.teams).toEqual(apos2.teams); // and the teams still stick
    expect(aposDelta.arena).toEqual(apos2.arena);
    expect(aposDelta.session).toEqual(apos2.session);
  });

  it('the `status` of the cut-in does not establish a phase — just like reduce', () => {
    // `state.ts` case 'status' returns `s`. If the parser tracked phase by
    // `status`, the idle cap would end up applying to a phase the HUD isn't even
    // showing. This test locks both ends together.
    const soCorte = parseFita(LINHA_CORTE);
    expect(reduce(initialHudState, soCorte[0].msg).phase).toBe(initialHudState.phase);
  });

  it('the gate delivered what it promised: synthetic token, REAL platform, Owner preserved', () => {
    // The tape was re-recorded on 08/29 preserving the platform PREFIX: the token
    // still doesn't resolve to any profile (the legal effect the gate needs) and
    // the card's platform icon goes back to telling the truth — before, everyone
    // showed up as Steam. This session has Steam, Epic and PS4.
    const s = parseFita(FITA_REAL_CURTA).reduce((st, q) => reduce(st, q.msg), initialHudState);
    expect(s.players.find((p) => p.name === OWNER_REAL)?.primaryId).toBe('Steam|me|0');
    for (const p of s.players) expect(p.primaryId).toMatch(/^(Steam|Epic|PS4|XboxOne|Player)\|(me|s\d+)\|0$/);
    // and the sample's cast covers MORE THAN ONE platform — without this, a new
    // regex would pass just the same on a tape with the prefix hardcoded again
    expect(new Set(s.players.map((p) => String(p.primaryId).split('|')[0])).size).toBeGreaterThan(1);
  });
});

describe('the tape folds through the SAME reduce() as the socket', () => {
  it('same final state as the same messages coming from the WebSocket', () => {
    const msgs: ServerMsg[] = [
      { type: 'phase', phase: 'intro' },
      { type: 'live', phase: 'live', score: [2, 1], clock: 180, overtime: false, players: [] } as unknown as ServerMsg,
      { type: 'goal', goal: { playerName: 'Vantage', team: 0, speedKmh: 90, shotFrom: null, impact: null, wallClock: 1 } } as ServerMsg,
      { type: 'phase', phase: 'postgame' },
    ];
    const peloSocket = msgs.reduce(reduce, initialHudState);

    const texto = msgs.map((m, i) => linha(i === 0 ? 0 : 250, m)).join('\n');
    const pelaFita = parseFita(texto).reduce((s, q) => reduce(s, q.msg), initialHudState);

    expect(pelaFita).toEqual(peloSocket);
  });
});
