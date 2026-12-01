// web/src/i18n/pt-BR/index.ts
// pt-BR dictionary composed by spreading each domain — the source of truth for the
// keys (DictKey in ../index.ts derives from here). The 4 domains are already wired
// up: each domain is edited in its own file, never in this aggregator.
import { portal } from './portal';
import { hud } from './hud';
import { match } from './match';
import { err } from './err';

const ptBR = {
  ...portal,
  ...hud,
  ...match,
  ...err,
};

export default ptBR;
