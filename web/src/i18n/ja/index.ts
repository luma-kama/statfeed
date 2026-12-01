// web/src/i18n/ja/index.ts
// Japanese dictionary composed by spreading each domain (same pattern as
// ../en/index.ts). `satisfies Record<DictKey, string>` locks the "every
// pt-BR key exists in ja" direction at compile time; the opposite direction
// (a key only in ja) is the bidirectional parity test in ../index.test.ts.
//
// The wiring in `DICT` and `traduzido: true` in `IDIOMAS` live in
// ../index.ts.
import { portal } from './portal';
import { hud } from './hud';
import { match } from './match';
import { err } from './err';
import type { DictKey } from '../index';

const ja = {
  ...portal,
  ...hud,
  ...match,
  ...err,
} satisfies Record<DictKey, string>;

export default ja;
