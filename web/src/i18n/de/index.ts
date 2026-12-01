// web/src/i18n/de/index.ts
// de dictionary composed by spreading each domain (same pattern as
// ../en/index.ts). `satisfies Record<DictKey, string>` locks at compile time
// that every pt-BR key (the source of truth) has a match here. The opposite
// direction (a key only in de/) and the wiring in DICT/IDIOMAS (traduzido: true)
// live in ../index.test.ts and ../index.ts.
import { portal } from './portal';
import { hud } from './hud';
import { match } from './match';
import { err } from './err';
import type { DictKey } from '../index';

const de = {
  ...portal,
  ...hud,
  ...match,
  ...err,
} satisfies Record<DictKey, string>;

export default de;
