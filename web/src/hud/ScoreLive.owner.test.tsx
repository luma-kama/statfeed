// @vitest-environment jsdom
// web/src/hud/ScoreLive.owner.test.tsx
// On the score dashboard a third party sharing the Owner's nick
// (different id) no longer gets the "me" highlight; the Owner's other profile does.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { ScoreLive } from './ScoreLive';
import { initialHudState, type HudState, type SfsLedgerPlayer } from './state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const lp = (primaryId: string, team: 0 | 1): SfsLedgerPlayer => ({ primaryId, name: 'Vantage', team, nota: 5, linhas: [] });
const state: HudState = { ...initialHudState, sfsMatchId: 1, sfsLedger: [lp('Steam|troll', 0), lp('Epic|B', 1)] };

let root: Root;
let el: HTMLDivElement;
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe('ScoreLive "me" column', () => {
  it('only the column of the Owner profile (by id) is highlighted, never the homonym', async () => {
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<ScoreLive state={state} mePrimaryId="Epic|B" meName="Vantage" />));
    expect(el.querySelectorAll('.sl-col.me')).toHaveLength(1);
    expect(el.querySelectorAll('.sl-col')).toHaveLength(2);
  });
});
