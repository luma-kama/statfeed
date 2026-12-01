// @vitest-environment jsdom
// web/src/hud/Hud.notaZero.test.tsx
// The vitrine's `zero` flag sends `myRating: null`, but Scorebar only rendered
// `.rating` when `myRating !== null` — the whole star+number vanished instead of
// showing "—" (the mock's own estado-zero button). The vitrine test
// (vitrine.test.ts) only asserted `s.myRating === null` on the DATA — never
// rendered the component, so it couldn't have caught the DOM regression.
// This file does, via the SAME `preview` harness as Hud.sessaoA3.test.tsx,
// AND through the real `?vitrine=live&v=zero` flag path (buildVitrineState),
// not a synthetic state object.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Hud from './Hud';
import { buildVitrineState } from './vitrine/vitrine';
import { VITRINE_ME, VITRINE_RESUMO, VITRINE_TOUCHES } from './vitrine/fixtures';
import type { VitrineFlag } from './vitrine/vitrine';
import type { VitrineOutput } from './vitrine/useVitrine';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AGORA = Date.UTC(2026, 8, 1, 22, 0, 0);

function fonte(scene: 'live', flags: Set<VitrineFlag> = new Set()): VitrineOutput {
  return {
    scene,
    state: buildVitrineState(scene, AGORA, flags),
    mePrimaryId: VITRINE_ME.primaryId,
    meName: VITRINE_ME.name,
    resumo: VITRINE_RESUMO,
    touches: VITRINE_TOUCHES,
    isExample: false,
  };
}

let root: Root;
let el: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve(null) })));
});

afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

async function mount(preview: VitrineOutput) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Hud preview={preview} />));
}

describe('scoreboard: estado zero shows "—" for the rating, never hides it', () => {
  it("?vitrine=live&v=zero (myRating: null, the real flag path): the scorebar's .rating renders the star AND a literal em dash, not an empty/missing element", async () => {
    await mount(fonte('live', new Set(['zero'])));

    const rating = el.querySelector('.rating');
    expect(rating, '.rating must still render when myRating is null').not.toBeNull();
    expect(rating!.textContent).toContain('—');
    expect(rating!.textContent).not.toMatch(/\d/); // no leftover number
  });

  it('a real match (myRating present) still shows the formatted number, not "—"', async () => {
    await mount(fonte('live'));

    const rating = el.querySelector('.rating');
    expect(rating).not.toBeNull();
    expect(rating!.textContent).not.toContain('—');
    expect(rating!.textContent).toMatch(/\d/);
  });
});
