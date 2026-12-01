// web/src/hud/skins/recordColors.test.ts
import { describe, expect, it } from 'vitest';
import { t } from '../../i18n';
import { RECORD_COLOR, RECORD_ICON, RECORD_LABEL_KEY, recordColor, recordIcon, recordLabel } from './recordColors';

// Ids from server/src/stats.ts#personalBests (11 records today — kickoffsWon was
// added once forgotten wiring was found, see records.ts). Maps to a color WITHOUT
// inventing a new token — the guardrail here is "only var(--x)".
const IDS = ['goals', 'assists', 'saves', 'demos', 'score', 'rating', 'rout', 'overtime', 'goalSpeed', 'winStreak', 'kickoffsWon'];

describe('RECORD_COLOR (record → color mapping)', () => {
  it('covers all 11 personalBests ids', () => {
    for (const id of IDS) expect(RECORD_COLOR[id], id).toBeDefined();
  });

  it('zero new colors: every value is var(--token), never a literal hex/rgb', () => {
    for (const [id, v] of Object.entries(RECORD_COLOR)) {
      expect(v, id).toMatch(/^var\(--[\w-]+\)$/);
    }
  });

  it('the 4 direct stats match the existing --stat-*', () => {
    expect(RECORD_COLOR.goals).toBe('var(--stat-goal)');
    expect(RECORD_COLOR.assists).toBe('var(--stat-assist)');
    expect(RECORD_COLOR.saves).toBe('var(--stat-save)');
    expect(RECORD_COLOR.demos).toBe('var(--stat-demo)');
  });

  it('recordColor falls back to a neutral token for an unknown id (never crashes, never invents one)', () => {
    expect(recordColor('naoexiste')).toBe('var(--stat-shot)');
    expect(recordColor('goals')).toBe('var(--stat-goal)');
  });
});

// Icon per record (moved from Hud.tsx#BEST_ICON — same ids, now a single place for
// "record id → visual" that Hud.tsx (BestsTicker) and Dashboard.tsx
// (progress-to-record) share.
describe('RECORD_ICON (record → icon mapping)', () => {
  it('covers all 11 personalBests ids', () => {
    for (const id of IDS) expect(RECORD_ICON[id], id).toBeDefined();
  });

  it('recordIcon falls back to the generic "star" for an unknown id (never crashes, never invents one)', () => {
    expect(recordIcon('naoexiste')).toBe('star');
    expect(recordIcon('goals')).toBe('goal');
  });
});

// PersonalBest.label arrives already in Portuguese from the server
// (server/src/stats.ts#personalBests) — recordLabel translates by id, same
// fallback design (unknown id never crashes, it just loses the translation).
describe('RECORD_LABEL_KEY / recordLabel (record → translation key mapping)', () => {
  it('covers all 11 personalBests ids', () => {
    for (const id of IDS) expect(RECORD_LABEL_KEY[id], id).toBeDefined();
  });

  it('translates to pt-BR and en by id, ignoring the server\'s raw label', () => {
    expect(recordLabel((k) => t('pt-BR', k), 'goals', 'MAIS GOLS NUMA PARTIDA')).toBe('Mais gols numa partida');
    expect(recordLabel((k) => t('en', k), 'goals', 'MAIS GOLS NUMA PARTIDA')).toBe('Most goals in a match');
    expect(recordLabel((k) => t('en', k), 'winStreak', 'SEQUÊNCIA DE VITÓRIAS')).toBe('Win streak');
  });

  it('unknown id falls back to the server label (compat, never crashes)', () => {
    expect(recordLabel((k) => t('en', k), 'naoexiste', 'ALGO NOVO DO SERVIDOR')).toBe('ALGO NOVO DO SERVIDOR');
  });
});
