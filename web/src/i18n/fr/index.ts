// web/src/i18n/fr/index.ts — fr dictionary composed by spreading each domain (same
// pattern as ../en/index.ts). `satisfies Record<DictKey, string>` locks at compile
// time that every pt-BR key exists here.
import { portal } from './portal';
import { hud } from './hud';
import { match } from './match';
import { err } from './err';
import type { DictKey } from '../index';

const fr = {
  ...portal,
  ...hud,
  ...match,
  ...err,
} satisfies Record<DictKey, string>;

export default fr;
