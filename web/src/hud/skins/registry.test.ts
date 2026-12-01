import { describe, expect, it } from 'vitest';
import { DEFAULT_SKIN, SKINS, isSkin } from './registry';

// Switching skin is just the data-theme attribute on the root (useSkin.ts) — the
// HUD's store (useReducer in state.ts) is independent, so switching skin never
// remounts anything or loses state. Here we guarantee the registry and id validation.
describe('skin registry (contract)', () => {
  it('reference and broadcast are registered; broadcast is the default', () => {
    expect(SKINS.reference).toBeDefined();
    expect(SKINS.reference.name).toBe('Reference');
    expect(SKINS.broadcast).toBeDefined();
    expect(DEFAULT_SKIN).toBe('broadcast');
    expect(isSkin(DEFAULT_SKIN)).toBe(true);
  });

  it('isSkin validates known ids and rejects the rest', () => {
    expect(isSkin('reference')).toBe(true);
    expect(isSkin('broadcast')).toBe(true);
    expect(isSkin('inexistente')).toBe(false);
    expect(isSkin(null)).toBe(false);
    expect(isSkin(undefined)).toBe(false);
  });
});
