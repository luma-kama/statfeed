// web/src/portal/components/PeriodPicker.tsx
import { useApi } from '../hooks';
import { useT } from '../../i18n';

interface PeriodsResp { auto: string[]; custom: { id: number; name: string; startsOn: string; endsOn: string | null }[] }

// Fixed presets (requested 07/28) + the dynamic windows (months with data, custom
// periods). resolvePeriod (server/src/periods.ts) resolves 'today' and 'days:N'.
const PRESETS = [
  { spec: 'today', key: 'presetHoje' },
  { spec: 'days:7', key: 'periodo7' },
  { spec: 'days:15', key: 'periodo15' },
  { spec: 'days:30', key: 'periodo30' },
  { spec: 'all', key: 'periodoSempre' },
];

export default function PeriodPicker({ value, onChange }: { value: string; onChange: (spec: string) => void }) {
  const { t } = useT();
  const { data } = useApi<PeriodsResp>('/api/periods');
  return (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      {PRESETS.map((p) => <option key={p.spec} value={p.spec}>{t(p.key)}</option>)}
      {data?.auto.map((m) => <option key={m} value={`month:${m}`}>{m}</option>)}
      {data?.custom.map((p) => <option key={p.id} value={`custom:${p.id}`}>{p.name}</option>)}
    </select>
  );
}
