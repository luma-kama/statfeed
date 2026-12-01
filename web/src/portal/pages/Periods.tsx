// web/src/portal/pages/Periods.tsx
import { useState } from 'react';
import { useApi } from '../hooks';
import { send } from '../api';
import { useT } from '../../i18n';

interface PeriodsResp { auto: string[]; custom: { id: number; name: string; startsOn: string; endsOn: string | null }[] }

export default function Periods() {
  const { t } = useT();
  const [reloadKey, setReloadKey] = useState(0);
  const { data } = useApi<PeriodsResp>(`/api/periods?_=${reloadKey}`);
  const [name, setName] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const create = async () => {
    if (!name || !startsOn) return;
    try {
      await send('POST', '/api/periods', { name, startsOn, endsOn: endsOn || null });
      setName(''); setStartsOn(''); setEndsOn(''); setErr(null);
      setReloadKey((k) => k + 1);
    } catch (e) { setErr(String(e)); }
  };
  const remove = async (id: number) => {
    try {
      await send('DELETE', `/api/periods/${id}`);
      setErr(null);
      setReloadKey((k) => k + 1);
    } catch (e) { setErr(String(e)); }
  };

  return (
    <div>
      <h1 className="page-title" style={{ marginBottom: 4 }}>{t('periodosTitulo')}</h1>
      <p className="muted" style={{ marginTop: 0 }}>{t('periodosIntro')}</p>
      {err && <div className="v3-panel loss" style={{ marginBottom: 12 }}>{t('erroPrefixo')}{err}</div>}

      <div className="v3-panel" style={{ marginBottom: 14 }}>
        <h4>{t('novaTemporada')}</h4>
        <div className="row-gap">
          <input className="field" placeholder={t('nomeExemploPlaceholder')} value={name} onChange={(e) => setName(e.target.value)} />
          <label className="muted">{t('deLabel')} <input className="field" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} /></label>
          <label className="muted">{t('ateLabel')} <input className="field" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} /></label>
          <button className="btn" onClick={create}>{t('criarBtn')}</button>
        </div>
      </div>

      {/* the automatic month sends the period ALREADY selected to Compare (`?a=month:YYYY-MM`,
          format agreed on with Compare.tsx — `auto` comes as YYYY-MM from
          server/src/periods.ts#autoMonths). It used to fall into a blank Compare. */}
      <div className="v3-panel" style={{ marginBottom: 14 }}>
        <h4>{t('mesesAutomaticos')}</h4>
        <div className="row-gap">
          {data?.auto.map((m) => (
            <a key={m} className="pill num" href={`#/comparar?a=month:${m}`} title={t('cadCompararMes').replace('{m}', m)}>{m}</a>
          ))}
          {data && data.auto.length === 0 && <span className="muted">{t('semPartidasAindaMin')}.</span>}
        </div>
      </div>

      <div className="v3-panel">
        <h4>{t('personalizadosTitulo')}</h4>
        <table className="v3-table">
          <thead><tr><th>{t('nomeHeader')}</th><th>{t('replayInicio')}</th><th>{t('fimHeader')}</th><th className="r"></th></tr></thead>
          <tbody>
            {data?.custom.map((p) => (
              <tr key={p.id}>
                <td className="arena">{p.name}</td><td className="when num">{p.startsOn}</td><td className="when num">{p.endsOn ?? t('abertoLabel')}</td>
                <td className="r"><button className="btn danger" onClick={() => remove(p.id)}>{t('excluirBtn')}</button></td>
              </tr>
            ))}
            {data && data.custom.length === 0 && <tr><td colSpan={4} className="muted">{t('nenhumPeriodoPersonalizado')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
