// @vitest-environment jsdom
// web/src/portal/inheritedNicks.test.tsx
// A player nick is text from outside. A plain object indexed by it answers with a member inherited from
// `Object.prototype` when the nick is `constructor`, `toString`, `valueOf`, `hasOwnProperty` or `__proto__`:
// a function (nothing drawn, the bar width becomes `NaN%`) or an object (React throws and the page is gone).
// These tests put each of the five on my team, with and without an entry of their own in the boost map, and on
// every view of the match page; and pin the portal's name mask, which used to WRITE by those keys.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { MatchDetail } from './api';
import { maskNames } from './maskNames';
import Cronica from './pages/match/Cronica';
import Dossie from './pages/match/Dossie';
import { labelDe } from './pages/match/shared';
import { layoutTimelineMarkers } from './pages/match/timelineLayout';
import type { Lance } from './pages/match/shared';
import Transmissao from './pages/match/Transmissao';
import { ownValue } from '../../../shared/mask-names.js';

const NICKS = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'] as const;

/** A payload as the browser parses it: `JSON.parse` makes `__proto__` an OWN key, never the prototype. */
const parsed = <T,>(json: string): T => JSON.parse(json) as T;

function match(nick: string, boostSpent: Record<string, number>, type = 'Shot'): MatchDetail {
  return {
    id: 1, guid: null, startedAt: '2026-01-01T00:00:00Z', endedAt: null, map: null,
    team0Score: 1, team1Score: 0, myTeam: 0, result: 'win', endedReason: null,
    overtime: false, otSeconds: null, minutes: 5, possession: [0.5, 0.5], boostSpent,
    players: [
      { primaryId: 'p1', name: 'Alice', team: 0, isMe: true, score: 300, goals: 1, assists: 0, saves: 0, shots: 2, demos: 0, rating: 6, touches: 40 },
      { primaryId: 'p2', name: nick, team: 0, isMe: false, score: 200, goals: 0, assists: 0, saves: 1, shots: 0, demos: 0, rating: 5, touches: 30 },
      { primaryId: 'p3', name: 'Bob', team: 1, isMe: false, score: 100, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, rating: 4, touches: 20 },
    ],
    timeline: [
      { type, playerName: nick, gameTime: 280, metadata: {}, lastTouchName: null },
      { type: 'Goal', playerName: 'Alice', gameTime: 150, metadata: { goalSpeed: 120 }, leverage: 1.2, lastTouchName: nick },
    ],
    styleBadges: [],
  };
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;
function mount(node: React.ReactElement): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root!.render(node); });
  return container;
}
afterEach(() => {
  if (root) act(() => root!.unmount());
  if (container) container.remove();
  root = null; container = null;
});

const bars = (c: HTMLElement) => [...c.querySelectorAll('.agg-grid .barra.small')].map((b) => ({
  who: b.querySelector('.who')!.textContent,
  width: (b.querySelector('.trilho i') as HTMLElement).style.width,
  val: b.querySelector('.val')!.textContent,
}));

describe.each(NICKS)('the match page with a teammate named %s', (nick) => {
  it('Dossie: no entry of their own in boostSpent → a 0 bar, a real width, and the page stays up', () => {
    const c = mount(<Dossie d={match(nick, parsed('{"Alice":40}'))} touches={[]} />);
    expect(bars(c)).toEqual([
      { who: '★ Alice', width: '100%', val: '40' },
      { who: nick, width: '0%', val: '0' },
    ]);
  });

  it('Dossie: an entry of their own (as JSON.parse makes it, `__proto__` included) is the one shown', () => {
    const d = match(nick, parsed(`{"Alice":40,${JSON.stringify(nick)}:20}`));
    const c = mount(<Dossie d={d} touches={[]} />);
    expect(bars(c)).toEqual([
      { who: '★ Alice', width: '100%', val: '40' },
      { who: nick, width: '50%', val: '20' },
    ]);
  });

  it('Dossie: nobody on my team spent boost → no boost block, as for any other nick', () => {
    const c = mount(<Dossie d={match(nick, {})} touches={[]} />);
    expect(c.querySelector('.agg-grid')).not.toBeNull();
    expect(bars(c)).toEqual([]);
  });

  it('Transmissao and Cronica render with the nick as a player and as an event author', () => {
    const t = mount(<Transmissao d={match(nick, {})} />);
    expect(t.textContent).toContain(nick);
    act(() => root!.unmount());
    t.remove();
    const c = mount(<Cronica d={match(nick, {})} />);
    expect(c.textContent).toContain(nick);
  });

  it('an event TYPE named like the nick is a generic play, not an inherited member', () => {
    const c = mount(<Cronica d={match('Carol', {}, nick)} />);
    expect(c.textContent?.toLowerCase()).toContain(nick.toLowerCase());
    expect(labelDe('en', nick)).toBe(nick);
    const lance = (type: string) => ({ type, team: 0, elapsed: 10 }) as unknown as Lance;
    const [m] = layoutTimelineMarkers([lance(nick)], (el) => el);
    expect(m.spec).toEqual({ r: 4.5, up: 22, faixa: 's' });
  });
});

describe('maskNames — keys that come from the payload', () => {
  const masked = (nick: string, ownerNick: string) => {
    const d = match(nick, parsed(`{${JSON.stringify(ownerNick)}:40,${JSON.stringify(nick)}:20}`));
    d.players[0].name = ownerNick;
    return maskNames(d);
  };

  it.each(NICKS)('the Owner named %s keeps their boost entry (a write by `__proto__` used to vanish)', (nick) => {
    const out = masked('Carol', nick);
    expect(ownValue(out.boostSpent, nick)).toBe(40);
    expect(Object.getPrototypeOf(out.boostSpent)).toBe(Object.prototype);
    expect(Object.keys(out.boostSpent)).toHaveLength(2);
  });

  it.each(NICKS)('and the page that reads the masked payload stays up with the Owner named %s', (nick) => {
    const c = mount(<Dossie d={masked('Carol', nick)} touches={[]} />);
    expect(bars(c)[0]).toEqual({ who: `★ ${nick}`, width: '100%', val: '40' });
  });

  it.each(NICKS)('a teammate named %s is masked by the roster name, and their entry follows', (nick) => {
    const out = masked(nick, 'Alice');
    const mate = out.players[1].name;
    expect(NICKS as readonly string[]).not.toContain(mate);
    expect(ownValue(out.boostSpent, mate)).toBe(20);
  });

  it('a payload object that carries an own `__proto__` key keeps it (nothing is lost on the copy)', () => {
    const out = maskNames(parsed<{ history: Record<string, number> }>('{"history":{"__proto__":3,"2v2":4}}'));
    expect(Object.keys(out.history).sort()).toEqual(['2v2', '__proto__']);
    expect(ownValue(out.history, '__proto__')).toBe(3);
    expect(Object.getPrototypeOf(out.history)).toBe(Object.prototype);
  });

  it('a player row that carries an own `__proto__` key keeps it (the row copy is its own write site)', () => {
    const out = maskNames(parsed<{ players: { primaryId: string; name: string }[] }>(
      '{"players":[{"primaryId":"p1","name":"x","__proto__":5,"score":1}]}',
    ));
    expect(Object.keys(out.players[0])).toEqual(['primaryId', 'name', '__proto__', 'score']);
    expect(ownValue(out.players[0] as unknown as Record<string, number>, '__proto__')).toBe(5);
    expect(Object.getPrototypeOf(out.players[0])).toBe(Object.prototype);
  });

  it('every copied property is an ordinary one: enumerable, writable and configurable (`__proto__` included)', () => {
    const out = maskNames(parsed<{ history: Record<string, number>; plain: number }>(
      '{"plain":1,"history":{"__proto__":3,"2v2":4}}',
    ));
    for (const [obj, key] of [[out, 'plain'], [out.history, '__proto__'], [out.history, '2v2']] as const) {
      expect(Object.getOwnPropertyDescriptor(obj, key)).toMatchObject({ enumerable: true, writable: true, configurable: true });
    }
    // writable and configurable in practice: a consumer can overwrite and delete what it was handed
    expect(() => { out.history['2v2'] = 9; delete (out.history as Record<string, number>)['2v2']; }).not.toThrow();
  });

  it('two players with the SAME synthetic name: the last write wins and nothing throws (known, today\'s behaviour)', () => {
    // primaryId 'A' and 'f' both hash to "Halcyon 8"; the boost map then has one key for two players
    const d = match('n2', parsed('{"n1":10,"n2":20}'));
    d.players = [
      { ...d.players[0], primaryId: 'A', name: 'n1', isMe: false },
      { ...d.players[1], primaryId: 'f', name: 'n2' },
      d.players[2],
    ];
    let out!: MatchDetail;
    expect(() => { out = maskNames(d); }).not.toThrow();
    expect(out.players.map((p) => p.name).slice(0, 2)).toEqual(['Halcyon 8', 'Halcyon 8']);
    expect(out.boostSpent).toEqual({ 'Halcyon 8': 20 });
  });

  it('nothing changes for a common nick: the whole output, values and key order', () => {
    const d = {
      id: 7, myTeam: 0, boostSpent: { Alice: 40, Zed: 20, BOT_X: 5 }, possession: [0.5, 0.5],
      players: [
        { primaryId: 'p1', name: 'Alice', team: 0, isMe: true, score: 300 },
        { primaryId: 'p2', name: 'Zed', team: 0, isMe: false, score: 200 },
        { primaryId: 'p3', name: 'BOT_X', team: 1, isMe: false, score: 100 },
      ],
      timeline: [{ type: 'Goal', playerName: 'Zed', gameTime: 150, metadata: { goalSpeed: 120 }, lastTouchName: 'Alice' }],
      reencontro: [{ name: 'Zed', n: 3 }],
    };
    // captured from the mask as it was before the nick fix; compared as text so the key ORDER counts too
    expect(JSON.stringify(maskNames(d))).toBe(
      '{"id":7,"myTeam":0,"boostSpent":{"Alice":40,"Cinder 2":20,"BOT_X":5},"possession":[0.5,0.5],'
      + '"players":[{"primaryId":"p1","name":"Alice","team":0,"isMe":true,"score":300},'
      + '{"primaryId":"p2","name":"Cinder 2","team":0,"isMe":false,"score":200},'
      + '{"primaryId":"p3","name":"BOT_X","team":1,"isMe":false,"score":100}],'
      + '"timeline":[{"type":"Goal","playerName":"Cinder 2","gameTime":150,"metadata":{"goalSpeed":120},"lastTouchName":"Alice"}],'
      + '"reencontro":[{"name":"Cinder 2","n":3}]}',
    );
  });
});
