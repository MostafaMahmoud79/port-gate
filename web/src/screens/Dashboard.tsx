import { useEffect, useState } from 'react';
import { api, Dashboard as Dash, Lang } from '../api';
import { bi, fmtTime } from '../i18n';
import { ErrorState, Skeleton, useMeta } from '../components/ui';
import { getBoot } from '../boot';
import { readCache, writeCache } from '../cache';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Dashboard({ t, lang, tick }: { t: T; lang: Lang; tick: number }) {
  // Seeded by the server render so the table is the first paint.
  const [d, setD] = useState<Dash | null>(() => (getBoot()?.dashboard as Dash) ?? readCache<Dash>('dashboard'));
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);
  // The clock text only renders after mount: the server stamp and the client
  // fetch are seconds apart, and printing it during hydration is what made
  // React throw a mismatch on this screen.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  useMeta({ title: t('dash.title') + ' — ' + t('app.name'), description: t('dash.sub') });

  useEffect(() => {
    let alive = true;
    setError(false);
    api.dashboard().then((r) => { if (!alive) return; setD(r); writeCache('dashboard', r); }).catch(() => alive && setError(true));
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
  if (!d) return <Skeleton rows={5} variant="cards" />;

  const pct = d.expectedToday ? Math.round((d.enteredToday / d.expectedToday) * 100) : 0;
  const maxHour = Math.max(1, ...d.hourly.map((h) => Math.max(h.expected, h.entered)));
  const maxShare = Math.max(1, ...d.reasonRows.map((r) => r.share));

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('dash.title')}</h1>
          <p className="pg-page-sub">{t('dash.sub')}{mounted ? ' · ' + fmtTime(d.generatedAt) : ''}</p>
        </div>
      </div>

      <div className="pg-kpis">
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('rep.expected')}</div>
          <div className="pg-kpi-value">{d.expectedToday}</div>
        </div>
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('rep.entered')}</div>
          <div className="pg-kpi-value">{d.enteredToday}</div>
        </div>
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('rep.waiting')}</div>
          <div className="pg-kpi-value">{d.waiting}</div>
        </div>
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('dash.avgPermit')}</div>
          <div className="pg-kpi-value">{d.avgArrivalToPermitMinutes} <span className="pg-kpi-unit">{t('dash.min')}</span></div>
        </div>
        <div className={'pg-kpi' + (d.exceptionsPending > 0 ? ' pg-kpi-warn' : '')}>
          <div className="pg-kpi-label">{t('dash.open')}</div>
          <div className="pg-kpi-value">{d.exceptionsPending}</div>
        </div>
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('rep.rejected')}</div>
          <div className="pg-kpi-value">{d.rejectedToday}</div>
        </div>
      </div>

      <div className="pg-card" style={{ marginTop: 16 }}>
        <div className="pg-card-head">
          <h2 className="pg-card-title">{t('dash.vsExpected')}</h2>
          <span className="pg-count">{t('dash.enteredOf', { entered: d.enteredToday, expected: d.expectedToday })}</span>
        </div>
        <div className="pg-card-body">
          <div className="pg-progress">
            <div className="pg-progress-fill" style={{ width: pct + '%' }} />
            <span className="pg-progress-label">{pct}%</span>
          </div>
          <div className="pg-bars" style={{ marginTop: 18 }}>
            {d.hourly.map((h) => (
              <div className="pg-bar-row" key={h.hour}>
                <span className="pg-bar-hour">{String(h.hour).padStart(2, '0')}:00</span>
                <div className="pg-bar-track">
                  <div className="pg-bar pg-bar-entered" style={{ width: (h.entered / maxHour) * 100 + '%' }} title={String(h.entered)} />
                  <div className="pg-bar pg-bar-expected" style={{ width: (h.expected / maxHour) * 100 + '%' }} title={String(h.expected)} />
                </div>
              </div>
            ))}
          </div>
          <div className="pg-legend" style={{ marginTop: 12, marginBottom: 0 }}>
            <span><i style={{ background: 'var(--brand)' }} /> {t('rep.enteredBar')}</span>
            <span><i style={{ background: '#fff', borderColor: '#9fb6cc' }} /> {t('rep.expectedBar')}</span>
          </div>
        </div>
      </div>

      <div className="pg-split" style={{ marginTop: 16 }}>
        <div className="pg-card" style={{ margin: 0 }}>
          <div className="pg-card-head">
            <h2 className="pg-card-title">{t('dash.reasons')}</h2>
            <span className="pg-count">{t('dash.exceptionsTotal')}: {d.exceptionsTotal}</span>
          </div>
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr><th>{t('rep.reason')}</th><th>{t('rep.count')}</th><th>{t('dash.share')}</th></tr>
              </thead>
              <tbody>
                {d.reasonRows.length === 0 && <tr><td colSpan={3} className="pg-muted">{t('rep.none')}</td></tr>}
                {d.reasonRows.map((r) => (
                  <tr key={r.reason}>
                    <td>{t('reason.' + r.reason)}</td>
                    <td className="pg-num pg-strong">{r.count}</td>
                    <td>
                      <div className="pg-inline-bar">
                        <span className="pg-inline-bar-fill" style={{ width: (r.share / maxShare) * 100 + '%' }} />
                        <span className="pg-inline-bar-label">{r.share}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="pg-card" style={{ margin: 0 }}>
          <div className="pg-card-head"><h2 className="pg-card-title">{t('dash.companies')}</h2></div>
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>{t('dash.company')}</th>
                  <th>{t('dash.bookings')}</th>
                  <th>{t('dash.late')}</th>
                  <th>{t('dash.avgDelay')}</th>
                </tr>
              </thead>
              <tbody>
                {d.companies.map((c) => (
                  <tr key={c.name.en}>
                    <td>{bi(c.name, lang)}</td>
                    <td className="pg-num">{c.bookings}</td>
                    <td className={'pg-num' + (c.late > 0 ? ' pg-strong' : '')} style={c.late > 0 ? { color: 'var(--danger)' } : undefined}>{c.late}</td>
                    <td className="pg-num">{c.avgDelayMin} {t('dash.min')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
