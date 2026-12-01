// web/src/portal/pages/Dashboard.tsx
// Dashboard shell: three views of the same data (Estudio/Manchete/Cockpit),
// switchable via a corner dropdown — built to grow (custom dashboards
// come in as new options). The choice persists in settings (dash.variant) and the
// dropdown itself can be turned off in Settings (dash.switcher).
import { useState } from 'react';
import { useApi } from '../hooks';
import { send } from '../api';
import type { Overview, Setting } from '../api';
import { useT } from '../../i18n';
import Estudio from './dash/Estudio';
import Manchete from './dash/Manchete';
import Cockpit from './dash/Cockpit';
import { Tips } from './dash/shared';
import PeriodPicker from '../components/PeriodPicker';
import PendingCard from '../owner/PendingCard';
import { useOwnerMe } from '../owner/useOwnerMe';

export const DASH_VARIANTS = [
  { id: 'estudio', labelKey: 'dashVarEstudio' },
  { id: 'manchete', labelKey: 'dashVarManchete' },
  { id: 'cockpit', labelKey: 'dashVarCockpit' },
] as const;

export default function Dashboard() {
  const { t } = useT();
  const [period, setPeriod] = useState('all');
  // bumped when the career changes (a profile added/removed): the numbers below refetch without a page reload
  const [careerKey, setCareerKey] = useState(0);
  const { data, loading, error } = useApi<Overview>(`/api/stats/overview?period=${encodeURIComponent(period)}`, careerKey);
  const owner = useOwnerMe(() => setCareerKey((k) => k + 1));
  const { data: vSet, loading: vLoading } = useApi<Setting>('/api/settings/dash.variant');
  const { data: sSet } = useApi<Setting>('/api/settings/dash.switcher');
  const [chosen, setChosen] = useState<string | null>(null);

  const variant = chosen ?? (DASH_VARIANTS.some((v) => v.id === vSet?.value) ? vSet!.value! : 'estudio');
  const switcherOn = sSet?.value !== 'off'; // default: on
  const choose = (v: string) => {
    setChosen(v);
    void send('PUT', `/api/settings/dash.variant`, { value: v }); // persists; an error doesn't block the switch
  };

  return (
    <div>
      <div className="row-gap" style={{ justifyContent: 'space-between' }}>
        <h1 className="page-title">{t('navDashboard')}</h1>
        <div className="row-gap">
          <PeriodPicker value={period} onChange={setPeriod} />
          {switcherOn && (
            <select
              className="field"
              aria-label={t('ariaTrocarDashboard')}
              value={variant}
              onChange={(e) => choose(e.target.value)}
            >
              {DASH_VARIANTS.map((v) => (
                <option key={v.id} value={v.id}>{t(v.labelKey)}</option>
              ))}
            </select>
          )}
        </div>

      </div>
      <PendingCard owner={owner} />
      {error && <div className="panel-2 loss">{t('erroPrefixo')}{error}</div>}
      {(loading || vLoading) && <div className="muted">{t('carregando')}</div>}
      {data && !vLoading && (
        <>
          {variant === 'estudio' && <Estudio data={data} />}
          {variant === 'manchete' && <Manchete data={data} />}
          {variant === 'cockpit' && <Cockpit data={data} />}
          <Tips />
        </>
      )}
    </div>
  );
}
