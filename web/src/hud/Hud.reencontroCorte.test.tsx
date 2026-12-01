// @vitest-environment jsdom
// web/src/hud/Hud.reencontroCorte.test.tsx
// `unicos.slice(0, 4)` in Hud.tsx silently
// truncates reencounters from the 5th one on — the vitrine fixture only has 3
// (vitrine/fixtures.ts#introScript), never exercised the truncation, and there
// was no test at all about the number 4 itself. Product decision ("+1" vs.
// keeping the truncation): keep the truncation (no new UI without a design review) — this
// test is what makes the behavior VISIBLE.
// Also: `r.name === ''` must not produce a
// plate with a blank top line.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import { buildVitrineState } from './vitrine/vitrine';
import { SYNTHETIC_NAMES, VITRINE_ME, VITRINE_RESUMO, VITRINE_TOUCHES } from './vitrine/fixtures';
import type { VitrineOutput } from './vitrine/useVitrine';
import type { Reencontro } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ESTADO_INTRO = buildVitrineState('intro', 1_700_000_000_000);

const reencontro = (nome: string, i: number): Reencontro => ({
  primaryId: `vitrine-corte-${i}`,
  name: nome,
  encounters: 1,
  history: [],
});

function fonte(reencontros: Reencontro[]): VitrineOutput {
  return {
    scene: 'intro',
    state: { ...ESTADO_INTRO, reencontros },
    mePrimaryId: VITRINE_ME.primaryId,
    meName: VITRINE_ME.name,
    resumo: VITRINE_RESUMO,
    touches: VITRINE_TOUCHES,
    isExample: true,
  };
}

let root: Root;
let el: HTMLDivElement;

beforeEach(() => {
  // no server: preview already disables socket/summary, but useSkin still fetches
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve(null) })),
  );
});

afterEach(() => {
  act(() => root?.unmount());
  el?.remove();
  vi.unstubAllGlobals();
});

async function montar(preview: VitrineOutput) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud preview={preview} />));
  await act(async () => {});
}

const nomes = () => [...document.querySelectorAll('.re-nome')].map((n) => n.textContent);

describe('IntroReencontros: the 4-item cutoff (#10)', () => {
  it('5 reencounters → only the first 4 become a plate, the 5th disappears', async () => {
    const cinco = SYNTHETIC_NAMES.slice(0, 5).map((n, i) => reencontro(n, i));
    await montar(fonte(cinco));
    expect(document.querySelectorAll('.re-linha')).toHaveLength(4);
    expect(nomes()).toEqual(cinco.slice(0, 4).map((r) => r.name));
    expect(nomes()).not.toContain(cinco[4].name);
  });

  it('4 reencounters → no truncation (the number only changes something from the 5th on)', async () => {
    const quatro = SYNTHETIC_NAMES.slice(0, 4).map((n, i) => reencontro(n, i));
    await montar(fonte(quatro));
    expect(document.querySelectorAll('.re-linha')).toHaveLength(4);
    expect(nomes()).toEqual(quatro.map((r) => r.name));
  });

  it("empty name ('') does not produce a plate with a blank top line", async () => {
    const comVazio = [reencontro('', 0), reencontro(SYNTHETIC_NAMES[0], 1)];
    await montar(fonte(comVazio));
    expect(document.querySelectorAll('.re-linha')).toHaveLength(1); // the empty one doesn't become a plate
    expect(nomes()).toEqual([SYNTHETIC_NAMES[0]]);
    expect(nomes().some((n) => !n)).toBe(false); // no plate with a blank name
  });

  it('whitespace-only name ("   ") also does not produce a blank plate', async () => {
    const comEspaco = [reencontro('   ', 0), reencontro(SYNTHETIC_NAMES[1], 1)];
    await montar(fonte(comEspaco));
    expect(document.querySelectorAll('.re-linha')).toHaveLength(1);
    expect(nomes()).toEqual([SYNTHETIC_NAMES[1]]);
  });

  it('derived zero state: only blank names → nothing renders (not even the "already crossed paths" label)', async () => {
    await montar(fonte([reencontro('', 0), reencontro('   ', 1)]));
    expect(document.querySelector('.intro-reencontros')).toBeNull();
    expect(document.querySelector('.storyline-label')).toBeNull();
  });

  it('true zero state: no reencounter at all, nothing renders', async () => {
    await montar(fonte([]));
    expect(document.querySelector('.intro-reencontros')).toBeNull();
  });
});
