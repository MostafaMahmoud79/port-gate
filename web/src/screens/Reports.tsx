import { useEffect, useState } from 'react';
import { api, Lang } from '../api';
import { fmtTime } from '../i18n';
import Tabs from '../components/Tabs';
import { ErrorState, Skeleton, useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;
type ReportsData = Awaited<ReturnType<typeof api.reports>>;

export default function Reports({ t, lang, tick }: { t: T; lang: Lang; tick: number }) {
  const [data, setData] = useState<ReportsData | null>(null);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);

  useMeta({ title: t('rep.title') + ' — ' + t('app.name'), description: t('rep.byHour') });

  useEffect(() => {
    let alive = true;
    setError(false);
    api.reports().then((r) => alive && setData(r)).catch(() => alive && setError(true));
    return () => { alive = false; };
  }, [tick, t, nonce]);

  if (error) {
    return (
      <div className="pg-card">
        <div className="pg-card-body">
          <ErrorState message={t('common.error')} onRetry={() => setNonce((n) => n + 1)} retryLabel={t('common.retry')} />
        </div>
      </div>
    );
  }
  if (!data) return <Skeleton rows={5} />;

  const maxBar = Math.max(1, ...data.byHour.map((h) => Math.max(h.entered, h.expected)));

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('rep.title')}</h1>
          <p className="pg-page-sub">{t('rep.generated', { time: fmtTime(data.generatedAt) })}</p>
        </div>
      </div>

      <Tabs
        id="reports"
        label={t('rep.title')}
        tabs={[
          {
            id: 'today',
            label: t('tabs.rep.today'),
            content: (
                  <div className="pg-kpis">
                    <div className="pg-kpi">
                      <div className="pg-kpi-label">{t('rep.expected')}</div>
                      <div className="pg-kpi-value">{data.expectedToday}</div>
                    </div>
                    <div className="pg-kpi">
                      <div className="pg-kpi-label">{t('rep.entered')}</div>
                      <div className="pg-kpi-value">{data.enteredToday}</div>
                    </div>
                    <div className="pg-kpi">
                      <div className="pg-kpi-label">{t('rep.waiting')}</div>
                      <div className="pg-kpi-value">{data.waiting}</div>
                    </div>
                    <div className="pg-kpi">
                      <div className="pg-kpi-label">{t('rep.avg')}</div>
                      <div className="pg-kpi-value">{data.avgCheckinMinutes} <span className="pg-kpi-unit">{t('rep.min')}</span></div>
                    </div>
                    <div className={'pg-kpi' + (data.exceptionsPending > 0 ? ' pg-kpi-warn' : '')}>
                      <div className="pg-kpi-label">{t('rep.pending')}</div>
                      <div className="pg-kpi-value">{data.exceptionsPending}</div>
                    </div>
                    <div className="pg-kpi">
                      <div className="pg-kpi-label">{t('rep.topReason')}</div>
                      <div className="pg-kpi-value" style={{ fontSize: data.topReason ? 18 : 26 }}>
                        {data.topReason ? t('reason.' + data.topReason) : t('rep.none')}
                      </div>
                    </div>
                  </div>

            )
          },
          {
            id: 'byhour',
            label: t('tabs.rep.byhour'),
            content: (
                    <div className="pg-card" style={{ margin: 0 }}>
                      <div className="pg-card-head"><h2 className="pg-card-title">{t('rep.byHour')}</h2></div>
                      <div className="pg-card-body">
                        <div className="pg-legend">
                          <span><i style={{ background: 'var(--brand)' }} /> {t('rep.enteredBar')}</span>
                          <span><i style={{ background: '#fff', borderColor: '#9fb6cc' }} /> {t('rep.expectedBar')}</span>
                        </div>
                        <div className="pg-bars">
                          {data.byHour.map((h) => (
                            <div className="pg-bar-row" key={h.hour}>
                              <span className="pg-bar-hour">{String(h.hour).padStart(2, '0')}:00</span>
                              <div className="pg-bar-track">
                                <div className="pg-bar pg-bar-entered" style={{ width: (h.entered / maxBar) * 100 + '%' }} title={String(h.entered)} />
                                <div className="pg-bar pg-bar-expected" style={{ width: (h.expected / maxBar) * 100 + '%' }} title={String(h.expected)} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

            )
          },
          {
            id: 'exceptions',
            label: t('tabs.rep.exceptions'),
            content: (
                    <div className="pg-card" style={{ margin: 0 }}>
                      <div className="pg-card-head"><h2 className="pg-card-title">{t('rep.reasons')}</h2></div>
                      <div className="pg-table-wrap">
                        <table className="pg-table">
                          <thead>
                            <tr><th>{t('rep.reason')}</th><th>{t('rep.count')}</th></tr>
                          </thead>
                          <tbody>
                            {data.reasonRows.length === 0 && (
                              <tr><td colSpan={2} className="pg-muted">{t('rep.none')}</td></tr>
                            )}
                            {data.reasonRows.map((r) => (
                              <tr key={r.reason}>
                                <td>{t('reason.' + r.reason)}</td>
                                <td className="pg-num pg-strong">{r.count}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
            )
          }
        ]}
      />
    </>
  );
}
