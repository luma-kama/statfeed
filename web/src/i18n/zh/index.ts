// web/src/i18n/zh/index.ts
// zh (Simplified Chinese) dictionary composed by spreading each domain — same
// pattern as ../en/index.ts. `satisfies Record<DictKey, string>` locks the
// "every pt-BR key exists in zh" direction at compile time; the opposite
// direction (a key only in zh) is the bidirectional parity test in
// ../index.test.ts, which covers `zh` since it is wired into
// DICT and marked `traduzido: true` in IDIOMAS (../index.ts).
import { portal } from './portal';
import { hud } from './hud';
import { match } from './match';
import { err } from './err';
import type { DictKey } from '../index';

const zh = {
  ...portal,
  ...hud,
  ...match,
  ...err,
} satisfies Record<DictKey, string>;

export default zh;
