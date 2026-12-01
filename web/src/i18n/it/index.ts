// web/src/i18n/it/index.ts
// it dictionary composed by spreading each domain (same pattern as
// ../en/index.ts). `satisfies Record<DictKey, string>` locks the "every
// pt-BR key exists in it" direction at compile time; the opposite direction
// is the bidirectional parity test in ../index.test.ts.
import { portal } from './portal';
import { hud } from './hud';
import { match } from './match';
import { err } from './err';
import type { DictKey } from '../index';

const it = {
  ...portal,
  ...hud,
  ...match,
  ...err,
} satisfies Record<DictKey, string>;

export default it;
