// web/src/i18n/es/index.ts
// es dictionary composed by spreading each domain (same pattern as
// ../en/index.ts). `satisfies Record<DictKey, string>` locks at compile time
// that every pt-BR key exists in es.
import { portal } from './portal';
import { hud } from './hud';
import { match } from './match';
import { err } from './err';
import type { DictKey } from '../index';

const es = {
  ...portal,
  ...hud,
  ...match,
  ...err,
} satisfies Record<DictKey, string>;

export default es;
