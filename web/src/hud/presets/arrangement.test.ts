import { describe, expect, it } from 'vitest';
import {
  columnOf,
  CURATED_PRESET_LABEL_KEY,
  CURATED_PRESETS,
  OFFICIAL_ARRANGEMENT,
  OFFICIAL_DOC,
  parseArrangement,
  resolveArrangement,
  resolveCalmoAoVivo,
  resolveEscala,
  resolveOpacidade,
  resolveSkin,
  serializeArrangement,
} from './arrangement';
import type { ArrangementDoc } from './arrangement';
import { ALL_WIDGET_IDS, WIDGETS } from './registry';
import { IDIOMAS, t } from '../../i18n';

function doc(over: Partial<ArrangementDoc> = {}): ArrangementDoc {
  return { v: 1, name: 'Meu preset', skin: null, fases: {}, ...over };
}

describe('arrangement: official arrangement (data, not code)', () => {
  it('covers exactly the hud.idle.*/hud.postgame.* widgets from the registry', () => {
    const idleIds = ALL_WIDGET_IDS.filter((id) => id.startsWith('hud.idle.')).sort();
    const postgameIds = ALL_WIDGET_IDS.filter((id) => id.startsWith('hud.postgame.')).sort();
    expect(Object.keys(OFFICIAL_ARRANGEMENT.idle).sort()).toEqual(idleIds);
    expect(Object.keys(OFFICIAL_ARRANGEMENT.postgame).sort()).toEqual(postgameIds);
  });

  it('every cell follows the b<band>c<column> grammar', () => {
    for (const fase of Object.values(OFFICIAL_ARRANGEMENT)) {
      for (const cell of Object.values(fase)) {
        expect(cell).toMatch(/^b\d+c\d+$/);
      }
    }
  });

  it('OFFICIAL_DOC is a valid arrangement with an empty diff ("just another arrangement")', () => {
    expect(OFFICIAL_DOC.fases).toEqual({});
    expect(resolveArrangement(OFFICIAL_DOC, 'idle')).toEqual(OFFICIAL_ARRANGEMENT.idle);
    expect(resolveArrangement(OFFICIAL_DOC, 'postgame')).toEqual(OFFICIAL_ARRANGEMENT.postgame);
  });
});

describe('resolveArrangement: diff on top of the official arrangement', () => {
  it('empty/missing diff = pure official arrangement', () => {
    expect(resolveArrangement(null, 'idle')).toEqual(OFFICIAL_ARRANGEMENT.idle);
    expect(resolveArrangement(undefined, 'postgame')).toEqual(OFFICIAL_ARRANGEMENT.postgame);
    expect(resolveArrangement(doc(), 'idle')).toEqual(OFFICIAL_ARRANGEMENT.idle);
  });

  it('override applies: moves a widget to another cell', () => {
    const d = doc({ fases: { idle: { 'hud.idle.form-tower': 'b3c1' } } });
    expect(resolveArrangement(d, 'idle')).toEqual({
      ...OFFICIAL_ARRANGEMENT.idle,
      'hud.idle.form-tower': 'b3c1',
    });
  });

  it("'off' removes the cell of a non-mandatory widget", () => {
    const d = doc({ fases: { idle: { 'hud.idle.bests-ticker': 'off' } } });
    const resolved = resolveArrangement(d, 'idle');
    expect(Object.keys(resolved)).not.toContain('hud.idle.bests-ticker');
    expect(resolved).toEqual({
      'hud.idle.brand': 'b2c1',
      'hud.idle.session-board': 'b2c1',
      'hud.idle.form-tower': 'b2c2',
    });
  });

  it("'off' is ignored on a mandatory widget — the postgame scoreboard never disappears", () => {
    const d = doc({ fases: { postgame: { 'hud.postgame.podium': 'off' } } });
    const resolved = resolveArrangement(d, 'postgame');
    expect(resolved['hud.postgame.podium']).toBe('b2c1'); // stays in the official spot
    expect(d.fases.postgame!['hud.postgame.podium']).toBe('off'); // document was not touched
  });

  it('hud.chrome.* never enters the arrangement, even if the document tries', () => {
    const d = doc({
      fases: {
        chrome: { 'hud.chrome.odometer': 'off' },
        idle: { 'hud.chrome.status-pill': 'b1c1' },
      },
    });
    // "chrome" isn't the phase of a real screen — mandatory would also block the off here
    expect(resolveArrangement(d, 'chrome')).toEqual({});
    // the id's phase (chrome) doesn't match the requested phase (idle) → ignored
    expect(resolveArrangement(d, 'idle')).toEqual(OFFICIAL_ARRANGEMENT.idle);
  });

  it('unknown id silently disappears, without rewriting the document', () => {
    const d = doc({ fases: { idle: { 'hud.idle.widget-fantasma': 'b1c1' } } });
    expect(resolveArrangement(d, 'idle')).toEqual(OFFICIAL_ARRANGEMENT.idle);
    expect(d.fases.idle).toEqual({ 'hud.idle.widget-fantasma': 'b1c1' });
  });

  it('unknown/incompatible phase (widget from another screen) silently disappears', () => {
    const d = doc({ fases: { idle: { 'hud.postgame.podium': 'b1c1' } } });
    expect(resolveArrangement(d, 'idle')).toEqual(OFFICIAL_ARRANGEMENT.idle);
  });

  it('cell outside the grammar silently disappears', () => {
    const d = doc({ fases: { idle: { 'hud.idle.form-tower': 'lugar-nenhum' as unknown as 'off' } } });
    expect(resolveArrangement(d, 'idle')).toEqual(OFFICIAL_ARRANGEMENT.idle);
  });

  it('never throws on a corrupted doc (fases is not an object, value is not a string)', () => {
    const garbage = { ...doc(), fases: 'garbage' } as unknown as ArrangementDoc;
    expect(() => resolveArrangement(garbage, 'idle')).not.toThrow();
    expect(resolveArrangement(garbage, 'idle')).toEqual(OFFICIAL_ARRANGEMENT.idle);

    const d = doc({ fases: { idle: { 'hud.idle.form-tower': 42 as unknown as 'off' } } });
    expect(resolveArrangement(d, 'idle')).toEqual(OFFICIAL_ARRANGEMENT.idle);
  });
});

describe('resolveSkin: weak reference', () => {
  it('no skin (null) → no warning', () => {
    expect(resolveSkin(doc({ skin: null }))).toEqual({ skin: null, skinUnknown: false });
  });

  it('known skin → no warning', () => {
    expect(resolveSkin(doc({ skin: 'broadcast' }))).toEqual({ skin: 'broadcast', skinUnknown: false });
  });

  it('unknown skin → flag on, id preserved (never erased)', () => {
    expect(resolveSkin(doc({ skin: 'skin-que-nao-existe' }))).toEqual({
      skin: 'skin-que-nao-existe',
      skinUnknown: true,
    });
  });

  it('missing doc → no skin, no warning', () => {
    expect(resolveSkin(null)).toEqual({ skin: null, skinUnknown: false });
    expect(resolveSkin(undefined)).toEqual({ skin: null, skinUnknown: false });
  });
});

describe('serializeArrangement/parseArrangement: shareable code', () => {
  it('roundtrip: parse(serialize(doc)) preserves name, author and diff', () => {
    const d = doc({
      name: 'Streamer enxuto',
      fases: {
        idle: { 'hud.idle.form-tower': 'off' },
        postgame: { 'hud.postgame.heatmap': 'b3c1' },
      },
    });
    const s = serializeArrangement(d, 'igor');
    const parsed = parseArrangement(s);
    expect(parsed?.name).toBe('Streamer enxuto');
    expect(parsed?.author).toBe('igor');
    expect(parsed?.fases).toEqual(d.fases);
  });

  it('serialize: tokens come out sorted (phase, then widget) — deterministic', () => {
    const d = doc({
      fases: {
        postgame: { 'hud.postgame.heatmap': 'b3c1' },
        idle: { 'hud.idle.form-tower': 'off' },
      },
    });
    expect(serializeArrangement(d, 'igor')).toBe(
      'Meu preset|igor|idle.hud.idle.form-tower=off,postgame.hud.postgame.heatmap=b3c1',
    );
  });

  it('parse: null/"" = no shared arrangement', () => {
    expect(parseArrangement(null)).toBeNull();
    expect(parseArrangement('')).toBeNull();
  });

  it('parse: only name|author (no diff) resolves with empty fases', () => {
    expect(parseArrangement('Nome|Autor')).toEqual({ name: 'Nome', author: 'Autor', fases: {} });
  });

  it('parse: token without "=", phase without "." or unknown id/phase/cell silently disappear', () => {
    const raw = [
      'Nome|Autor|lixo',
      'idle.hud.idle.form-tower=b2c2', // valid
      'idle.hud.idle.fantasma=b1c1', // unknown id
      'idle.hud.postgame.podium=b2c1', // phase incompatible with the id
      'idle.hud.idle.form-tower=lugar-nenhum', // cell outside the grammar
      'semponto=b1c1', // no "." separating phase from widget
    ].join(',');
    const parsed = parseArrangement(raw);
    expect(parsed).toEqual({
      name: 'Nome',
      author: 'Autor',
      fases: { idle: { 'hud.idle.form-tower': 'b2c2' } },
    });
  });
});

describe('resolveEscala/resolveOpacidade/resolveCalmoAoVivo: tokenized steps', () => {
  it('absence = normal (default) for both', () => {
    expect(resolveEscala(OFFICIAL_DOC, 'idle', 'hud.idle.brand')).toBe('normal');
    expect(resolveOpacidade(OFFICIAL_DOC, 'idle', 'hud.idle.brand')).toBe('normal');
    expect(resolveEscala(null, 'idle', 'hud.idle.brand')).toBe('normal');
    expect(resolveCalmoAoVivo(null)).toBe(false);
    expect(resolveCalmoAoVivo(OFFICIAL_DOC)).toBe(false);
  });

  it('reads the saved step when present and valid', () => {
    const d = doc({
      escala: { idle: { 'hud.idle.brand': 'grande' } },
      opacidade: { idle: { 'hud.idle.brand': 'recuado' } },
      calmoAoVivo: true,
    });
    expect(resolveEscala(d, 'idle', 'hud.idle.brand')).toBe('grande');
    expect(resolveOpacidade(d, 'idle', 'hud.idle.brand')).toBe('recuado');
    expect(resolveCalmoAoVivo(d)).toBe(true);
  });

  it('unknown step (corrupted/future doc) falls back to default, never throws', () => {
    const d = doc({ escala: { idle: { 'hud.idle.brand': 'gigante' as unknown as 'grande' } } });
    expect(() => resolveEscala(d, 'idle', 'hud.idle.brand')).not.toThrow();
    expect(resolveEscala(d, 'idle', 'hud.idle.brand')).toBe('normal');
  });
});

describe('columnOf', () => {
  it('extracts the column number from the cell', () => {
    expect(columnOf('b2c1')).toBe(1);
    expect(columnOf('b2c2')).toBe(2);
    expect(columnOf('b3c1')).toBe(1);
  });
});

describe('CURATED_PRESETS: the list never opens empty', () => {
  it('3 presets, the first one is Oficial', () => {
    expect(CURATED_PRESETS).toHaveLength(3);
    expect(CURATED_PRESETS[0]).toBe(OFFICIAL_DOC);
  });

  it('no curated preset tries to turn off a mandatory widget', () => {
    for (const preset of CURATED_PRESETS) {
      for (const [fase, widgets] of Object.entries(preset.fases)) {
        for (const [id, valor] of Object.entries(widgets ?? {})) {
          if (valor === 'off') expect(WIDGETS[id]?.obrigatorio, `${preset.name}: ${fase}.${id}`).toBe(false);
        }
      }
    }
  });

  it('"essentials only" preset: podium/scoreboard survive even turning everything else off', () => {
    const essencial = CURATED_PRESETS[2];
    expect(resolveArrangement(essencial, 'postgame')).toHaveProperty('hud.postgame.podium');
  });
});

// The persisted `name` (used above, e.g. the essentials-only preset, and by
// HudEditor.tsx when saving) NEVER translates — only the sidebar's DISPLAY label
// does, via this identity-keyed map (see arrangement.ts#CURATED_PRESET_LABEL_KEY).
describe('CURATED_PRESET_LABEL_KEY: display-only i18n, never touches the persisted name', () => {
  it('maps exactly the 3 curated docs, by object identity', () => {
    expect(CURATED_PRESET_LABEL_KEY.size).toBe(3);
    for (const preset of CURATED_PRESETS) expect(CURATED_PRESET_LABEL_KEY.has(preset)).toBe(true);
  });

  it('every key resolves to a REAL translation (not a raw key) in every traduzido:true language', () => {
    const codigos = IDIOMAS.filter((i) => i.traduzido).map((i) => i.code);
    for (const preset of CURATED_PRESETS) {
      const chave = CURATED_PRESET_LABEL_KEY.get(preset)!;
      for (const lang of codigos) {
        expect(t(lang, chave), `${lang}/${chave}`).not.toBe(chave);
      }
    }
  });

  it('pt-BR display text matches the persisted name (no visible change for pt-BR users)', () => {
    for (const preset of CURATED_PRESETS) {
      expect(t('pt-BR', CURATED_PRESET_LABEL_KEY.get(preset)!)).toBe(preset.name);
    }
  });

  it('en display text actually differs from the persisted (pt-BR) name', () => {
    for (const preset of CURATED_PRESETS) {
      expect(t('en', CURATED_PRESET_LABEL_KEY.get(preset)!)).not.toBe(preset.name);
    }
  });

  it('a user-saved preset (never in this map) has nothing to look up — the caller falls back to its own name', () => {
    const meu = doc({ name: 'Meu preset' });
    expect(CURATED_PRESET_LABEL_KEY.has(meu)).toBe(false);
  });
});
