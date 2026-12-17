import { useMemo, useState } from 'react';
import { api, type AuditEntry, type Lang } from '../api';
import { EmptyState, ErrorState, Skeleton, useAsync, useMeta } from '../components/ui';
import { Section } from '../components/bits';
import { fmtDateTime } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const ACTIONS = [
  'login_ok', 'login_failed', 'container_moved', 'container_released', 'photos_added',
  'manifest_imported', 'vessel_registered', 'vessel_status', 'vessel_service',
  'tariff_changed', 'staff_added', 'staff_updated', 'demo_reset',
  'profile_updated', 'password_changed'
];

export default function Audit({ t, lang, tick }: { t: T; lang: Lang; tick: number }) {
  const { data, error, loading, reload } = useAsync(() => api.audit(120), [tick]);
  const [q, setQ] = useState('');
  const [action, setAction] = useState('all');

  useMeta({ title: t('audit.title') + ' — ' + t('app.name'), description: t('audit.sub') });

  const entries: AuditEntry[] = useMemo(() => data?.entries ?? [], [data]);
  const shown = entries.filter((e) => {
    if (action !== 'all' && e.action !== action) return false;
    if (!q) return true;
    const hay = [e.actor, e.action, e.subject, JSON.stringify(e.detail ?? {})].join(' ').toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  if (loading && !data) return <Skeleton rows={5} variant="table" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('audit.title')}</h1>
          <p className="pg-page-sub">{t('audit.sub')}</p>
        </div>
        <span className={'pg-chip ' + (data.chain.ok ? 'pg-chip-checked' : 'pg-chip-rejected')}>
          {data.chain.ok ? t('audit.chainOk', { n: data.chain.count }) : t('audit.chainBroken', { seq: data.chain.brokenAt ?? 0 })}
        </span>
      </div>

      <Section title={t('audit.title')}>
        <div className="pg-toolbar">
          <div className="pg-search">
            <input className="pg-input" type="search" placeholder={t('common.search')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="pg-input pg-input-narrow" value={action} onChange={(e) => setAction(e.target.value)} aria-label={t('audit.what')}>
            <option value="all">{t('common.all')}</option>
            {ACTIONS.map((a) => <option key={a} value={a}>{t('audit.action.' + a)}</option>)}
          </select>
        </div>

        {shown.length === 0 ? <EmptyState title={t('audit.empty')} /> : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">{t('audit.when')}</th>
                  <th scope="col">{t('audit.who')}</th>
                  <th scope="col">{t('audit.what')}</th>
                  <th scope="col">{t('audit.subject')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.seq}>
                    <td className="pg-num pg-muted">{e.seq}</td>
                    <td className="pg-num">{fmtDateTime(e.at, lang)}</td>
                    <td className="pg-mono">{e.actor}</td>
                    <td>{t('audit.action.' + e.action) === 'audit.action.' + e.action ? e.action : t('audit.action.' + e.action)}</td>
                    <td className="pg-mono">
                      {e.subject}
                      {e.detail && Object.keys(e.detail).length > 0 && (
                        <span className="pg-cell-sub pg-break">{JSON.stringify(e.detail)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </>
  );
}
