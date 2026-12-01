// web/src/i18n/ar/index.ts
// ar dictionary composed by spreading each domain (same pattern as
// ../en/index.ts). `satisfies Record<DictKey, string>` locks the "every
// pt-BR key exists in ar" direction at compile time; the opposite direction
// (a key only in ar) is the bidirectional parity test in ../index.test.ts.
//
// The entry in `DICT` and IDIOMAS's `traduzido: true` live in ../index.ts,
// the engine.
import { portal } from './portal';
import { hud } from './hud';
import { match } from './match';
import { err } from './err';
import type { DictKey } from '../index';

const ar = {
  ...portal,
  ...hud,
  ...match,
  ...err,
} satisfies Record<DictKey, string>;

export default ar;
