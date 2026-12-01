// web/src/hud/fita/Selo.tsx
// Broadcast badge. Lives INSIDE the
// frame because its acceptance test is the screenshot: crop the page to 16:9 with
// scissors — the image still has to declare itself. A badge only in the site
// header is honest only as long as nobody takes a screenshot, and everybody does.
//
// Three states, and the color is semantic:
//   live     ● green --accent-me, PULSES  (green is the player's own action)
//   delayed  ◐ amber --accent-score, no pulse (attention token)
//   replay   ▶ --neutral, static
// Red and purple are FORBIDDEN: red means defeat in this house and shows up on the
// postgame screen; purple already carries the vitrine's EXAMPLE stamp, and
// painting the replay purple would say the real match was staged — precisely
// what this rule exists to prevent.
//
// `selo === null` (before the first frame) paints NOTHING: labeling a replay as
// live is a deceptive claim under the EULA, and an 800ms flash of green is the
// only lie this page would ever be in a position to tell on its own.
import { useT } from '../../i18n';
import type { Selo as SeloEstado } from './fita';

const ICONE = { 'ao-vivo': '●', atraso: '◐', reprise: '▶' } as const;

export function Selo({ selo }: { selo: SeloEstado | null }) {
  const { lang, t } = useT();
  if (!selo) return null;

  const rotulo =
    selo.estado === 'ao-vivo' ? t('seloAoVivo') : selo.estado === 'atraso' ? t('seloAtraso') : t('seloReprise');

  // The date defuses the "it's staged" claim. Day and month are enough — a
  // running wall clock is what smells like a scam, so no time and no counter.
  const detalhe =
    selo.estado === 'atraso' && selo.atrasoMin != null
      ? `~${selo.atrasoMin} min`
      : selo.estado === 'reprise' && selo.gravadaEm
        ? new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(selo.gravadaEm)
        : null;

  return (
    <div className="selo-transmissao" data-estado={selo.estado} role="status">
      <i className="selo-icone" aria-hidden="true">
        {ICONE[selo.estado]}
      </i>
      {rotulo}
      {detalhe && <span className="selo-detalhe">· {detalhe}</span>}
    </div>
  );
}
