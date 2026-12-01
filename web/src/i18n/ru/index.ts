// web/src/i18n/ru/index.ts
// ru dictionary composed by spreading each domain (same pattern as ../en/index.ts).
// `satisfies Record<DictKey, string>` locks the "every pt-BR key exists in
// ru" direction at compile time; the opposite direction (a key only in ru) is the
// bidirectional parity test in ../index.test.ts.
//
// The wiring in ../index.ts (DICT + `traduzido: true` for ru) lives in
// that file.
import { portal } from './portal';
import { hud } from './hud';
import { match } from './match';
import { err } from './err';
import type { DictKey } from '../index';

const ru = {
  ...portal,
  ...hud,
  ...match,
  ...err,
} satisfies Record<DictKey, string>;

export default ru;
