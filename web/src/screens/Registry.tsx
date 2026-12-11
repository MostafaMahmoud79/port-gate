import { useEffect, useMemo, useState } from 'react';
import { api, Lang } from '../api';
import { fmtDateTime } from '../i18n';
import { EmptyState, ErrorState, Skeleton, useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

const txt = (v: any, lang: Lang) => (typeof v === 'string' ? v : (v?.[lang] ?? v?.ar ?? v?.en ?? ''));

type Row = {
  plate: string;
  driver: any;
  driverId: string;
  company: any;
  visits: number;
  exceptions: number;
  lastAt: string | null;
  lastStatus: string | null;
};

export default function Registry({ t, lang, tick }: { t: T; lang: Lang; tick: number }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [q, setQ] = useState('');
  const [onlyRepeat, setOnlyRepeat] = useState(false);
  const [nonce, setNonce] = useState(0);

  useMeta({ title: t('reg.title') + ' — ' + t('app.name'), description: t('reg.sub') });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    (api as any).registry()
      .then((r: { rows: Row[] }) => { if (!alive) return; setRows(r.rows); setLoading(false); })
      .catch(() => { if (alive) { setError(true); setLoading(false); } });
    return () => { alive = false; };
  }, [tick, nonce, t]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyRepeat && r.exceptions === 0) return false;
      if (!needle) return true;
      return [r.plate, txt(r.driver, lang), txt(r.company, lang), r.driverId].join(' ').toLowerCase().includes(needle);
    });
  }, [rows, q, onlyRepeat, lang]);

  if (error) {
    return (
      <div className="pg-card">
        <div className="pg-card-body">
          <ErrorState message={t('common.error')} onRetry={() => setNonce((n) => n + 1)} retryLabel={t('common.retry')} />
        </div>
      </div>
    );
  }
  if (loading && rows.length === 0) return <Skeleton rows={5} />;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('reg.title')}</h1>
          <p className="pg-page-sub">{t('reg.sub')}</p>
        </div>
        <div className="pg-kpi" style={{ minWidth: 150 }}>
          <div className="pg-kpi-label">{t('reg.count')}</div>
          <div className="pg-kpi-value">{rows.length}</div>
        </div>
      </div>

      <div className="pg-card">
        <div className="pg-toolbar">
          <div className="pg-search">
            <input
              className="pg-input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('reg.search')}
              aria-label={t('reg.search')}
            />
          </div>
          <div className="pg-filters" role="group" aria-label={t('reg.filter')}>
            <button className="pg-filter" aria-pressed={onlyRepeat} onClick={() => setOnlyRepeat((v) => !v)}>{t('reg.withExceptions')}</button>
          </div>
          <span className="pg-count">{t('reg.shown', { n: shown.length, total: rows.length })}</span>
        </div>

        {shown.length === 0 ? (
          <div className="pg-card-body">
            <EmptyState title={t('reg.empty')} hint={t('reg.emptyHint')} />
          </div>
        ) : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>{t('reg.plate')}</th>
                  <th>{t('reg.driver')}</th>
                  <th>{t('reg.company')}</th>
                  <th>{t('reg.visits')}</th>
                  <th>{t('reg.exceptions')}</th>
                  <th>{t('reg.last')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.plate}>
                    <td data-label={t('reg.plate')} className="pg-mono pg-strong">{r.plate}</td>
                    <td data-label={t('reg.driver')}>
                      {txt(r.driver, lang)}
                      <div className="pg-cell-sub pg-mono">{r.driverId}</div>
                    </td>
                    <td data-label={t('reg.company')}>{txt(r.company, lang)}</td>
                    <td data-label={t('reg.visits')} className="pg-num">{r.visits}</td>
                    <td data-label={t('reg.exceptions')} className="pg-num">{r.exceptions}</td>
                    <td data-label={t('reg.last')}>{r.lastAt ? fmtDateTime(r.lastAt) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
