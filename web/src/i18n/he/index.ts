// web/src/i18n/he/index.ts
// he dictionary composed by spreading each domain (same pattern as
// ../en/index.ts). `satisfies Record<DictKey, string>` locks the "every
// pt-BR key exists in he" direction at compile time; the opposite direction
// (a key only in he) is the bidirectional parity test in ../index.test.ts.
//
// Integration wires this dictionary into ../index.ts (DICT + `traduzido: true`) —
// `dir: 'rtl'` and `script: 'hebrew'` have already been infra from the start.
import { portal } from './portal';
import { hud } from './hud';
import { match } from './match';
import { err } from './err';
import type { DictKey } from '../index';

const he = {
  ...portal,
  ...hud,
  ...match,
  ...err,
} satisfies Record<DictKey, string>;

export default he;
