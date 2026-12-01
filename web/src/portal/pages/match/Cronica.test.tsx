// @vitest-environment jsdom
// web/src/portal/pages/match/Cronica.test.tsx
// The Cronica had no component test (only cronica-model.test.ts,
// which covers montarAtos/tituloDo in isolation). Since the refactor moved all
// the component's prose (headline, deck, cast) to dictionary templates, this
// smoke test locks down that it renders with no throw and that the language really
// swaps the rendered text — not just the acts' titles.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { LangContext } from '../../../i18n';
import type { MatchDetail } from '../../api';
import Cronica from './Cronica';

function fixture(): MatchDetail {
  const timeline: MatchDetail['timeline'] = [
    { type: 'Shot', playerName: 'Alice', gameTime: 280, metadata: {}, lastTouchName: null },
    { type: 'Save', playerName: 'Bob', gameTime: 260, metadata: {}, lastTouchName: null },
    { type: 'Goal', playerName: 'Alice', gameTime: 150, metadata: { goalSpeed: 120 }, leverage: 1.2, lastTouchName: null },
    { type: 'Goal', playerName: 'Bob', gameTime: 100, metadata: { goalSpeed: 80 }, leverage: 0.8, lastTouchName: null },
    { type: 'Goal', playerName: 'Dave', gameTime: 10, metadata: { ot: true, goalSpeed: 150 }, leverage: 1.5, lastTouchName: null },
  ];
  return {
    id: 1, guid: null, startedAt: '2026-01-01T00:00:00Z', endedAt: null, map: null,
    team0Score: 1, team1Score: 2,
    myTeam: 0, result: 'loss', endedReason: null,
    overtime: true, otSeconds: 30, minutes: 6,
    possession: [0.55, 0.45], boostSpent: {},
    players: [
      { primaryId: 'p1', name: 'Alice', team: 0, isMe: false, score: 300, goals: 1, assists: 0, saves: 0, shots: 2, demos: 0, rating: 6, touches: 40 },
      { primaryId: 'p2', name: 'Carol', team: 0, isMe: true, score: 250, goals: 0, assists: 1, saves: 1, shots: 0, demos: 0, rating: 5, touches: 35 },
      { primaryId: 'p3', name: 'Bob', team: 1, isMe: false, score: 400, goals: 1, assists: 0, saves: 1, shots: 0, demos: 0, rating: 7, touches: 50 },
      { primaryId: 'p4', name: 'Dave', team: 1, isMe: false, score: 350, goals: 1, assists: 0, saves: 0, shots: 0, demos: 1, rating: 6, touches: 45 },
    ],
    timeline,
    styleBadges: [],
  };
}

/** No deficit: my team (0) never falls behind — exercises the deck without the `croEsteve` fragment. */
function fixtureSemAtraso(): MatchDetail {
  const timeline: MatchDetail['timeline'] = [
    { type: 'Goal', playerName: 'Alice', gameTime: 200, metadata: {}, lastTouchName: null },
    { type: 'Goal', playerName: 'Alice', gameTime: 100, metadata: {}, lastTouchName: null },
  ];
  return { ...fixture(), team0Score: 2, team1Score: 0, myTeam: 0, result: 'win', overtime: false, otSeconds: null, timeline };
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function montar(lang: string | null, detail: MatchDetail = fixture()) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const el = lang
    ? <LangContext.Provider value={{ lang, setLang: () => {} }}><Cronica d={detail} /></LangContext.Provider>
    : <Cronica d={detail} />;
  act(() => { root!.render(el); });
  return container;
}

afterEach(() => {
  if (root) act(() => root!.unmount());
  if (container) container.remove();
  root = null; container = null;
});

describe('Cronica — i18n', () => {
  it('renders with no throw', () => {
    expect(() => montar(null)).not.toThrow();
    expect(() => montar('en')).not.toThrow();
  });

  it('pt-BR (default, no Provider): headline, act (with plural) and cast in Portuguese', () => {
    const c = montar(null);
    expect(c.querySelector('.cr-headline')!.textContent).toContain('na prorrogação');
    // fixture: Alice (1-0) and Bob (1-1, tied) close act 1 with 2 goals — exercises the tCount plural
    expect(c.querySelector('h3')!.textContent).toBe('2 gols para começar');
    expect(c.querySelector('.cr-sec')!.textContent).toBe('O elenco');
    expect(c.querySelector('.cr-cast .rs i')!.textContent).toBe('Statfeed Score');
  });

  it('en: the same match narrated in English — headline, act (plural) and cast', () => {
    const c = montar('en');
    expect(c.querySelector('.cr-headline')!.textContent).toContain('in overtime');
    expect(c.querySelector('h3')!.textContent).toBe('2 Goals to Open');
    expect(c.querySelector('.cr-sec')!.textContent).toBe('The Cast');
    expect(c.querySelector('.cr-cast .rs i')!.textContent).toBe('Statfeed Score');
  });
});

// With no comeback, the 1st fragment of the deck (cr-deck)
// stopped being `croEsteve` ('Was ') and became `croTerminouComPre` ('ended with '),
// which was born to CONTINUE a sentence — the paragraph opened lowercase. Tabular: covers
// both paths (with/without deficit) in the two languages already translated.
// CENTER/CLEAR count in the cast but don't generate their own row
// in the spine — 76+57 in one session is just noise louder than signal.
describe('Cronica — CENTER/CLEAR tier 2', () => {
  it('doesn\'t narrate CENTER/CLEAR in the play spine, but counts them on the cast card', () => {
    const base = fixture();
    const detalhe = {
      ...base,
      timeline: [
        ...base.timeline,
        { type: 'CenterBall', playerName: 'Alice', gameTime: 140, metadata: {}, lastTouchName: null },
        { type: 'ClearBall', playerName: 'Alice', gameTime: 130, metadata: {}, lastTouchName: null },
      ],
    };
    const c = montar(null, detalhe);
    expect(c.querySelector('.espinha')!.textContent).not.toMatch(/CENTER BALL|CLEAR BALL/i);
    const cards = [...c.querySelectorAll('.cr-cast > div')];
    const aliceCard = cards.find((el) => el.querySelector('h4')!.textContent!.includes('Alice'))!;
    const linha = aliceCard.querySelector('.linha')!.textContent!;
    expect(linha).toContain('1Ce');
    expect(linha).toContain('1Cl');
  });
});

// W.O. badge is a seal, the W/L count doesn't change (Owner's decision) — only
// the closing prose of the last act reflects the early end.
describe('Cronica — walkover', () => {
  it('pt-BR: the last act closes with "Fim por W.O." instead of the organic title', () => {
    const c = montar(null, { ...fixture(), walkover: 1 });
    const titulos = [...c.querySelectorAll('.ato h3')].map((h) => h.textContent);
    expect(titulos[titulos.length - 1]).toBe('Fim por W.O.');
  });

  it('en: same behavior, translated', () => {
    const c = montar('en', { ...fixture(), walkover: 1 });
    const titulos = [...c.querySelectorAll('.ato h3')].map((h) => h.textContent);
    expect(titulos[titulos.length - 1]).toBe('Ended by W.O.');
  });

  it('no walkover (undefined): the last act\'s title stays organic', () => {
    const c = montar(null, fixture());
    const titulos = [...c.querySelectorAll('.ato h3')].map((h) => h.textContent);
    expect(titulos[titulos.length - 1]).not.toContain('W.O.');
  });
});

describe('Cronica — deck always opens with a capital letter (I18N-007)', () => {
  it.each([
    ['pt-BR, with deficit (croEsteve first)', null, fixture()],
    ['pt-BR, no deficit (croTerminouComPre first)', null, fixtureSemAtraso()],
    ['en, with deficit (croEsteve first)', 'en', fixture()],
    ['en, no deficit (croTerminouComPre first)', 'en', fixtureSemAtraso()],
  ] as const)('%s', (_nome, lang, detail) => {
    const c = montar(lang, detail);
    const deck = c.querySelector('.cr-deck')!.textContent!.trim();
    expect(deck.length).toBeGreaterThan(0);
    expect(deck.charAt(0)).toBe(deck.charAt(0).toUpperCase());
  });
});
