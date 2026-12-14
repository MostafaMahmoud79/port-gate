import { useEffect, useMemo, useState } from 'react';
import { api, AuditChain, AuditEntry, Lang } from '../api';
import { fmtDateTime } from '../i18n';
import { EmptyState, ErrorState, Skeleton, useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

// What each recorded action means in words. Anything not listed still shows,
// with its raw action code, because an audit trail must not hide records it
// does not have a translation for.
const ACTIONS = [
  'login_ok',
  'login_failed',
  'permit_issued',
  'check_in',
  'exception_raised',
  'exception_approved',
  'exception_rejected',
  'bookings_imported',
  'slot_reserved',
  'escalation_cleared',
  'demo_reset',
  'customs_document_received',
  'customs_amended',
  'customs_released',
  'evidence_uploaded',
  'evidence_removed',
  'profile_updated',
  'password_changed',
  'avatar_updated'
];

export default function Audit({ t, lang, tick }: { t: T; lang: Lang; tick: number }) {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [chain, setChain] = useState<AuditChain | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [q, setQ] = useState('');
  const [action, setAction] = useState<string>('all');
  const [nonce, setNonce] = useState(0);

  useMeta({ title: t('trail.title') + ' — ' + t('app.name'), description: t('trail.sub') });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    api.audit(200)
      .then((r) => { if (!alive) return; setEntries(r.entries); setChain(r.chain); setLoading(false); })
      .catch(() => { if (alive) { setError(true); setLoading(false); } });
    return () => { alive = false; };
  }, [tick, nonce, t]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return entries.filter((e) => {
      if (action !== 'all' && e.action !== action) return false;
      if (!needle) return true;
      const hay = [e.actor, e.action, e.subject, JSON.stringify(e.detail || {})].join(' ').toLowerCase();
      return hay.includes(needle);
    });
  }, [entries, q, action]);

  const actionLabel = (a: string) => {
    const key = 'trail.action.' + a;
    const label = t(key);
    return label === key ? a : label;
  };

  if (error) {
    return (
      <div className="pg-card">
        <div className="pg-card-body">
          <ErrorState message={t('common.error')} onRetry={() => setNonce((n) => n + 1)} retryLabel={t('common.retry')} />
        </div>
      </div>
    );
  }
  if (loading && entries.length === 0) return <Skeleton rows={5} />;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('trail.title')}</h1>
          <p className="pg-page-sub">{t('trail.sub')}</p>
        </div>
        <div className={'pg-chain-badge' + (chain && !chain.ok ? ' is-broken' : '')}>
          <span className="pg-chain-dot" aria-hidden />
          <span>{chain && !chain.ok ? t('trail.chainBroken', { seq: chain.brokenAt ?? 0 }) : t('trail.chainOk', { n: chain?.count ?? 0 })}</span>
          <button className="pg-btn pg-btn-sm" onClick={() => setNonce((n) => n + 1)}>{t('trail.verify')}</button>
        </div>
      </div>

      <div className="pg-card">
        <div className="pg-toolbar">
          <div className="pg-search">
            <span className="pg-search-icon" aria-hidden>⌕</span>
            <input
              className="pg-input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('trail.search')}
              aria-label={t('trail.search')}
            />
          </div>
          <div className="pg-filters" role="group" aria-label={t('trail.action')}>
            <button className="pg-filter" aria-pressed={action === 'all'} onClick={() => setAction('all')}>{t('trail.all')}</button>
            {ACTIONS.filter((a) => entries.some((e) => e.action === a)).map((a) => (
              <button key={a} className="pg-filter" aria-pressed={action === a} onClick={() => setAction(a)}>{actionLabel(a)}</button>
            ))}
          </div>
          <span className="pg-count">{t('trail.count', { n: shown.length, total: entries.length })}</span>
        </div>

        {shown.length === 0 ? (
          <div className="pg-card-body">
            <EmptyState title={t('trail.empty')} hint={t('trail.emptyHint')} />
          </div>
        ) : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>{t('trail.seq')}</th>
                  <th>{t('trail.when')}</th>
                  <th>{t('trail.who')}</th>
                  <th>{t('trail.what')}</th>
                  <th>{t('trail.subject')}</th>
                  <th>{t('trail.hash')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.seq}>
                    <td data-label={t('trail.seq')} className="pg-num">#{e.seq}</td>
                    <td data-label={t('trail.when')}>{fmtDateTime(e.at)}</td>
                    <td data-label={t('trail.who')}>{e.actor}</td>
                    <td data-label={t('trail.what')}>
                      <span className="pg-strong">{actionLabel(e.action)}</span>
                      {typeof e.detail?.reason === 'string' && e.detail.reason ? <div className="pg-cell-sub">{e.detail.reason}</div> : null}
                    </td>
                    <td data-label={t('trail.subject')} className="pg-mono">{e.subject}</td>
                    <td data-label={t('trail.hash')} className="pg-mono pg-muted">{e.hash.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="pg-table-foot">
          <span className="pg-muted">{t('trail.foot')}</span>
        </div>
      </div>
    </>
  );
}
