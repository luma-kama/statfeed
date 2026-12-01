// @vitest-environment jsdom
// web/src/portal/pages/Config.test.tsx
// Regression for a review finding (pre-existing bug): switching the language
// via the selector itself, the "Salvo." confirmation showed up in the PREVIOUS
// language — the state stored the translated string at the moment of the save (a `lang` closure).
// The right contract: the state stores the KEY (fact); translation happens at render time.
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LangContext } from '../../i18n';
import Config from './Config';

vi.mock('../hooks', () => ({ useApi: () => ({ data: null, loading: false }) }));
// get: used by Config to load the Simulated Tournament (T4) state on
// mount — returns a promise that never resolves on purpose (the language
// selector's test doesn't need that data; leaving it pending avoids
// "no tournament" noise in the harness without touching what the test actually checks).
vi.mock('../api', () => ({ send: vi.fn(() => Promise.resolve({})), get: vi.fn(() => new Promise(() => {})) }));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Harness() {
  const [lang, setLang] = useState('en');
  return (
    <LangContext.Provider value={{ lang, setLang }}>
      <Config />
    </LangContext.Provider>
  );
}

let root: Root;
let el: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
});

function trocarSelect(node: HTMLSelectElement, valor: string): void {
  // the prototype's native setter: dodges React's value tracker, otherwise the
  // 'change' event gets deduplicated as "nothing changed"
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!.call(node, valor);
  node.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Config — switching language via the selector', () => {
  it('the saved confirmation shows in the NEW language, not the previous one', async () => {
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<Harness />));

    const selects = el.querySelectorAll('select');
    const seletorIdioma = selects[selects.length - 1]!;
    expect(seletorIdioma.value).toBe('en');

    await act(async () => trocarSelect(seletorIdioma, 'pt-BR'));

    expect(el.querySelector('.config-saved')?.textContent).toBe('Salvo.');
  });
});
