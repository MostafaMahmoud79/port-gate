import { useEffect, useState } from 'react';
import { readCache, writeCache } from '../cache';
import { api, Escalation, Lang, QueueGate } from '../api';
import { bi, fmtTime } from '../i18n';
import { EmptyState, ErrorState, Skeleton, useMeta, useToast } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Queue({ t, lang, tick, role }: { t: T; lang: Lang; tick: number; role?: string }) {
  const [gates, setGates] = useState<QueueGate[]>(() => readCache<QueueGate[]>('queue') ?? []);
  const [total, setTotal] = useState(0);
  const [at, setAt] = useState('');
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const [late, setLate] = useState<Escalation[]>(() => readCache<Escalation[]>('escalations') ?? []);
  const [busyRef, setBusyRef] = useState('');
  const toast = useToast();

  useMeta({ title: t('queue.title') + ' — ' + t('app.name'), description: t('queue.sub') });

  // A gate board is only useful if it is current: poll every 15s while the
  // screen is visible, and say when it last refreshed.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') setNonce((n) => n + 1);
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    api.queue()
      .then((r) => { if (!alive) return; setGates(r.gates); setTotal(r.totalWaiting); setAt(r.generatedAt); setLoading(false); writeCache('queue', r.gates); })
      .then(() => api.escalations().then((r) => { if (!alive) return; setLate(r.escalations); writeCache('escalations', r.escalations); }).catch(() => {}))
      .catch(() => { if (alive) { setError(true); setLoading(false); } });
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
  if (loading && gates.length === 0) return <Skeleton rows={4} variant="cards" />;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('queue.title')}</h1>
          <p className="pg-page-sub">{t('queue.sub')} · {at ? fmtTime(at) : ''}</p>
        </div>
        <div className="pg-kpi" style={{ minWidth: 150 }}>
          <div className="pg-kpi-label">{t('queue.total')}</div>
          <div className="pg-kpi-value">{total}</div>
        </div>
      </div>

      {late.length > 0 && (
        <div className="pg-card pg-late-card" style={{ marginBottom: 16 }}>
          <div className="pg-card-head">
            <h2 className="pg-card-title">{t('late.title')}</h2>
            <span className="pg-count">{t('late.count', { n: late.length })}</span>
          </div>
          <div className="pg-card-body" style={{ paddingTop: 10 }}>
            <p className="pg-hint" style={{ marginTop: 0 }}>{t('late.sub')}</p>
            <div className="pg-late-list">
              {late.map((e) => (
                <div className={'pg-late-row pg-late-l' + e.level} key={e.id}>
                  <div className="pg-late-main">
                    <span className="pg-mono pg-strong">{e.ref}</span>
                    <span className="pg-mono">{e.plate}</span>
                    <span className="pg-muted">{bi(e.company, lang)}</span>
                    <span className={'pg-chip ' + (e.level >= 2 ? 'pg-chip-rejected' : 'pg-chip-exception')}>
                      {t(e.level >= 2 ? 'late.critical' : 'late.late')}
                    </span>
                  </div>
                  <div className="pg-late-meta">
                    <span>{t('late.slot')} <b className="pg-num">{fmtTime(e.windowTo)}</b></span>
                    <span className="pg-late-min">{t('late.minutes', { n: e.lateMin })}</span>
                  </div>
                  {role !== 'guard' && <button
                    type="button"
                    className="pg-btn pg-btn-sm"
                    disabled={busyRef === e.ref}
                    onClick={async () => {
                      setBusyRef(e.ref);
                      try {
                        await api.ackEscalation(e.ref);
                        setLate((list) => list.filter((x) => x.ref !== e.ref));
                        toast.push(t('late.cleared'));
                        setNonce((n) => n + 1);
                      } catch {
                        toast.push(t('common.error'), 'error');
                      } finally {
                        setBusyRef('');
                      }
                    }}
                  >
                    {t('late.clear')}
                  </button>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {gates.length === 0 && (
        <div className="pg-card">
          <div className="pg-card-body">
            <EmptyState title={t('queue.empty')} hint={t('queue.sub')} />
          </div>
        </div>
      )}

      <div className="pg-gates">
        {gates.map((g) => (
          <div className="pg-card" key={g.gate} style={{ margin: 0 }}>
            <div className="pg-card-head">
              <h2 className="pg-card-title">{t('common.gate')} {g.gate}</h2>
              <span className="pg-count">{t('queue.waiting', { n: g.waiting })}</span>
            </div>
            <div className="pg-card-body" style={{ paddingTop: 12 }}>
              <div className={'pg-lane-current' + (g.current ? '' : ' is-idle')}>
                {g.current ? (
                  <>
                    <div className="pg-lane-now">
                      <span className="pg-lane-label">{t('queue.atGate')}</span>
                      <span className="pg-lane-plate pg-mono">{g.current.plate}</span>
                    </div>
                    <div className="pg-lane-meta">
                      <span>{bi(g.current.company, lang)}</span>
                      <span className="pg-lane-standing">
                        {t('queue.standing')} <b>{g.current.standingMin}</b> {t('dash.min')}
                      </span>
                      {g.current.reason && <span className="pg-chip pg-chip-exception">{t('reason.' + g.current.reason)}</span>}
                    </div>
                  </>
                ) : (
                  <div className="pg-lane-meta">{t('queue.idle')}</div>
                )}
              </div>
              <div className="pg-gate-avg">
                <span>{t('queue.avgWait')}</span>
                <b>{g.avgWaitMin} {t('dash.min')}</b>
              </div>
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr><th>{t('col.plate')}</th><th>{t('col.company')}</th><th>{t('queue.waitFor')}</th><th>{t('col.status')}</th></tr>
                  </thead>
                  <tbody>
                    {g.trucks.map((x) => (
                      <tr key={x.ref}>
                        <td className="pg-mono">{x.plate}</td>
                        <td>{bi(x.company, lang)}</td>
                        <td className="pg-num">{x.waitMin} {t('dash.min')}</td>
                        <td><span className={'pg-chip pg-chip-' + x.status}>{t('status.' + x.status)}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {g.trucks.length === 0 && <div className="pg-empty" style={{ padding: 18 }}>{t('queue.empty')}</div>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
