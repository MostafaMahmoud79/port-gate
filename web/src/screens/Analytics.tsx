import { useEffect, useState } from 'react';
import { api, Analytics, Lang } from '../api';
import { bi, fmtHour, fmtNum } from '../i18n';
import { ErrorState, Skeleton, useMeta } from '../components/ui';
import { readCache, writeCache } from '../cache';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function AnalyticsScreen({ t, lang, tick }: { t: T; lang: Lang; tick: number }) {
  const [d, setD] = useState<Analytics | null>(() => readCache<Analytics>('analytics'));
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);

  useMeta({ title: t('ana.title') + ' — ' + t('app.name'), description: t('ana.sub') });

  useEffect(() => {
    let alive = true;
    setError(false);
    api.analytics().then((r) => { if (!alive) return; setD(r); writeCache('analytics', r); }).catch(() => alive && setError(true));
    return () => { alive = false; };
  }, [tick, t, nonce]);

  if (error) {
    return (
      <div className="pg-card"><div className="pg-card-body">
        <ErrorState message={t('common.error')} onRetry={() => setNonce((n) => n + 1)} retryLabel={t('common.retry')} />
      </div></div>
    );
  }
  if (!d) return <Skeleton rows={5} variant="cards" />;

  const maxRevenue = Math.max(1, ...d.hours.map((h) => h.revenue));
  const money = (n: number) => fmtNum(Math.round(n)) + ' ' + t('ana.currency');

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('ana.title')}</h1>
          <p className="pg-page-sub">{t('ana.sub')}</p>
        </div>
      </div>

      <div className="pg-kpis">
        <div className="pg-kpi pg-kpi-money">
          <div className="pg-kpi-label">{t('ana.revenue')}</div>
          <div className="pg-kpi-value">{money(d.revenue.total)}</div>
        </div>
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('ana.waiting')}</div>
          <div className="pg-kpi-value">{money(d.revenue.waiting)}</div>
        </div>
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('ana.fees')}</div>
          <div className="pg-kpi-value">{money(d.revenue.fees)}</div>
        </div>
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('ana.perTruck')}</div>
          <div className="pg-kpi-value">{money(d.revenue.perTruck)}</div>
        </div>
        <div className={'pg-kpi' + (d.utilisation >= 80 ? ' pg-kpi-warn' : '')}>
          <div className="pg-kpi-label">{t('ana.utilisation')}</div>
          <div className="pg-kpi-value">{d.utilisation}<span className="pg-kpi-unit">%</span></div>
        </div>
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('ana.trucks')}</div>
          <div className="pg-kpi-value">{d.entered}<span className="pg-kpi-unit">/ {d.expected}</span></div>
        </div>
      </div>

      <div className="pg-card" style={{ marginTop: 16 }}>
        <div className="pg-card-head">
          <h2 className="pg-card-title">{t('ana.byHour')}</h2>
          <span className="pg-count">{t('ana.feeNote', { fee: fmtNum(d.gateFee) })}</span>
        </div>
        <div className="pg-card-body">
          <div className="pg-bars">
            {d.hours.filter((h) => h.expected > 0 || h.entered > 0).map((h) => (
              <div className="pg-bar-row" key={h.hour}>
                <span className="pg-bar-hour">{fmtHour(h.hour, lang)}</span>
                <div className="pg-bar-track">
                  <div className="pg-bar pg-bar-entered" style={{ width: (h.revenue / maxRevenue) * 100 + '%' }} title={money(h.revenue)} />
                </div>
                <span className="pg-bar-value pg-num">{h.revenue > 0 ? fmtNum(Math.round(h.revenue)) : '—'}</span>
              </div>
            ))}
          </div>
          <div className="pg-legend" style={{ marginTop: 12, marginBottom: 0 }}>
            <span><i style={{ background: 'var(--brand)' }} /> {t('ana.revenue')}</span>
            <span className="pg-muted">{t('ana.capacityNote', { n: d.capacity })}</span>
          </div>
        </div>
      </div>

      <div className="pg-card" style={{ marginTop: 16 }}>
        <div className="pg-card-head">
          <h2 className="pg-card-title">{t('ana.gateUse')}</h2>
          <span className="pg-count">{t('ana.capacityNote', { n: d.capacity })}</span>
        </div>
        <div className="pg-card-body">
          <div className="pg-ana-gates">
            {d.gates.map((g) => (
              <div className="pg-ana-gate" key={g.gate}>
                <div className="pg-ana-gate-head">
                  <b className="pg-mono">{g.gate}</b>
                  <span className="pg-num">{g.utilisation}%</span>
                </div>
                <div className="pg-progress pg-progress-sm">
                  <div className="pg-progress-fill" style={{ width: Math.min(100, g.utilisation) + '%' }} />
                </div>
                <div className="pg-ana-gate-rows">
                  <div><span>{t('ana.booked')}</span><b className="pg-num">{g.booked} / {g.capacity}</b></div>
                  <div><span>{t('ana.entered')}</span><b className="pg-num">{g.entered}</b></div>
                  <div><span>{t('ana.avgWait')}</span><b className="pg-num">{g.avgWaitMin} {t('dash.min')}</b></div>
                  <div><span>{t('ana.turnaround')}</span><b className="pg-num">{g.turnaroundMin} {t('dash.min')}</b></div>
                  <div><span>{t('ana.revenue')}</span><b className="pg-num">{money(g.revenue)}</b></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="pg-card" style={{ marginTop: 16 }}>
        <div className="pg-card-head"><h2 className="pg-card-title">{t('ana.byCompany')}</h2></div>
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th>{t('dash.company')}</th>
                <th>{t('ana.trucks')}</th>
                <th>{t('ana.entered')}</th>
                <th>{t('ana.revenue')}</th>
              </tr>
            </thead>
            <tbody>
              {d.companies.length === 0 && <tr><td colSpan={4} className="pg-muted">{t('ana.empty')}</td></tr>}
              {d.companies.map((c) => (
                <tr key={c.name.en}>
                  <td>{bi(c.name, lang)}</td>
                  <td className="pg-num">{c.trucks}</td>
                  <td className="pg-num">{c.entered}</td>
                  <td className="pg-num pg-strong">{money(c.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
