import { useEffect, useState } from 'react';
import { api, Lang } from '../api';
import { bi, fmtDateTime } from '../i18n';
import { EmptyState, ErrorState, Skeleton, useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

type UserRow = {
  username: string;
  role: string;
  name: { ar: string; en: string };
  phone: string | null;
  lastLoginAt: string | null;
};

type Cap = { key: string; roles: string[] };

export default function Users({ t, lang, tick }: { t: T; lang: Lang; tick: number }) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [caps, setCaps] = useState<Cap[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);

  useMeta({ title: t('users.title') + ' — ' + t('app.name'), description: t('users.sub') });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    (api as any).users()
      .then((r: { users: UserRow[]; roles: string[]; capabilities: Cap[] }) => {
        if (!alive) return;
        setUsers(r.users); setRoles(r.roles); setCaps(r.capabilities); setLoading(false);
      })
      .catch(() => { if (alive) { setError(true); setLoading(false); } });
    return () => { alive = false; };
  }, [tick, nonce, t]);

  if (error) {
    return (
      <div className="pg-card">
        <div className="pg-card-body">
          <ErrorState message={t('common.error')} onRetry={() => setNonce((n) => n + 1)} retryLabel={t('common.retry')} />
        </div>
      </div>
    );
  }
  if (loading && users.length === 0) return <Skeleton rows={4} />;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('users.title')}</h1>
          <p className="pg-page-sub">{t('users.sub')}</p>
        </div>
        <div className="pg-kpi" style={{ minWidth: 150 }}>
          <div className="pg-kpi-label">{t('users.count')}</div>
          <div className="pg-kpi-value">{users.length}</div>
        </div>
      </div>

      {users.length === 0 ? (
        <div className="pg-card"><div className="pg-card-body"><EmptyState title={t('users.empty')} hint={t('users.sub')} /></div></div>
      ) : (
        <div className="pg-card">
          <div className="pg-card-head"><h2 className="pg-card-title">{t('users.accounts')}</h2></div>
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>{t('users.name')}</th>
                  <th>{t('users.email')}</th>
                  <th>{t('users.role')}</th>
                  <th>{t('users.phone')}</th>
                  <th>{t('users.lastLogin')}</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.username}>
                    <td data-label={t('users.name')} className="pg-strong">{bi(u.name, lang)}</td>
                    <td data-label={t('users.email')} className="pg-mono">{u.username}</td>
                    <td data-label={t('users.role')}><span className="pg-chip pg-chip-checked_in">{t('role.' + u.role)}</span></td>
                    <td data-label={t('users.phone')} className="pg-mono"><span className="pg-ltr">{u.phone || '—'}</span></td>
                    <td data-label={t('users.lastLogin')}>{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : t('users.never')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="pg-card">
        <div className="pg-card-head">
          <h2 className="pg-card-title">{t('users.matrix')}</h2>
          <span className="pg-count">{t('users.matrixNote')}</span>
        </div>
        <div className="pg-table-wrap">
          <table className="pg-table pg-matrix">
            <thead>
              <tr>
                <th>{t('users.capability')}</th>
                {roles.map((r) => <th key={r} className="pg-matrix-col">{t('role.' + r)}</th>)}
              </tr>
            </thead>
            <tbody>
              {caps.map((c) => (
                <tr key={c.key}>
                  <td data-label={t('users.capability')}>{t('cap.' + c.key)}</td>
                  {roles.map((r) => (
                    <td key={r} data-label={t('role.' + r)} className="pg-matrix-col">
                      {c.roles.includes(r)
                        ? <span className="pg-yes" aria-label={t('users.allowed')}>✓</span>
                        : <span className="pg-no" aria-label={t('users.denied')}>—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pg-table-foot">
          <span className="pg-muted">{t('users.foot')}</span>
        </div>
      </div>
    </>
  );
}
