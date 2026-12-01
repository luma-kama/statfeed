// web/src/i18n/en/index.ts
// en dictionary composed by spreading each domain (same pattern as
// ../pt-BR/index.ts). `satisfies Record<DictKey, string>` locks the
// "every pt-BR key exists in en" direction at compile time; the opposite
// direction (a key that only exists in en) is the bidirectional parity test in
// ../index.test.ts (a review finding — a spread doesn't get an excess property check).
import { portal } from './portal';
import { hud } from './hud';
import { match } from './match';
import { err } from './err';
import type { DictKey } from '../index';

const en = {
  ...portal,
  ...hud,
  ...match,
  ...err,
} satisfies Record<DictKey, string>;

export default en;
