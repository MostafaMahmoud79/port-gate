import { useEffect, useMemo, useState } from 'react';
import { api, Lang } from '../api';
import { fmtDateTime } from '../i18n';
import { EmptyState, ErrorState, Skeleton, useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

type Row = {
  at: string;
  ref: string;
  plate: string;
  container: string;
  gate: string | null;
  expectedKg: number | null;
  actualKg: number | null;
  diffKg: number | null;
  diffPct: number | null;
  within: boolean;
  verdict: string;
  decision: string | null;
  reason: string | null;
  by: string;
};

type Summary = { weighed: number; within: number; outside: number; avgAbsPct: number; tolerancePct: number };

const kg = (n: number | null) => (n === null || n === undefined ? '—' : n.toLocaleString('en-US'));

export default function Weighbridge({ t, lang, tick }: { t: T; lang: Lang; tick: number }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [q, setQ] = useState('');
  const [onlyOutside, setOnlyOutside] = useState(false);
  const [nonce, setNonce] = useState(0);

  useMeta({ title: t('wb.title') + ' — ' + t('app.name'), description: t('wb.sub') });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    (api as any).weighbridge()
      .then((r: { rows: Row[]; summary: Summary }) => {
        if (!alive) return;
        setRows(r.rows); setSummary(r.summary); setLoading(false);
      })
      .catch(() => { if (alive) { setError(true); setLoading(false); } });
    return () => { alive = false; };
  }, [tick, nonce, t]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyOutside && r.within) return false;
      if (!needle) return true;
      return [r.plate, r.container, r.ref, r.by].join(' ').toLowerCase().includes(needle);
    });
  }, [rows, q, onlyOutside]);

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

  const tol = summary ? summary.tolerancePct : 5;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('wb.title')}</h1>
          <p className="pg-page-sub">{t('wb.sub', { tol })}</p>
        </div>
      </div>

      <div className="pg-kpis" style={{ marginBottom: 16 }}>
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('wb.weighed')}</div>
          <div className="pg-kpi-value">{summary?.weighed ?? 0}</div>
        </div>
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('wb.within')}</div>
          <div className="pg-kpi-value">{summary?.within ?? 0}</div>
        </div>
        <div className="pg-kpi pg-kpi-warn">
          <div className="pg-kpi-label">{t('wb.outside')}</div>
          <div className="pg-kpi-value">{summary?.outside ?? 0}</div>
        </div>
        <div className="pg-kpi">
          <div className="pg-kpi-label">{t('wb.avgVar')}</div>
          <div className="pg-kpi-value">{summary?.avgAbsPct ?? 0}<span className="pg-kpi-unit">%</span></div>
        </div>
      </div>

      <div className="pg-card">
        <div className="pg-toolbar">
          <div className="pg-search">
            <input
              className="pg-input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('wb.search')}
              aria-label={t('wb.search')}
            />
          </div>
          <div className="pg-filters" role="group" aria-label={t('wb.filter')}>
            <button className="pg-filter" aria-pressed={onlyOutside} onClick={() => setOnlyOutside((v) => !v)}>{t('wb.onlyOutside')}</button>
          </div>
          <span className="pg-count">{t('wb.shown', { n: shown.length, total: rows.length })}</span>
        </div>

        {shown.length === 0 ? (
          <div className="pg-card-body">
            <EmptyState title={t('wb.empty')} hint={t('wb.emptyHint')} />
          </div>
        ) : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>{t('wb.when')}</th>
                  <th>{t('col.plate')}</th>
                  <th>{t('wb.container')}</th>
                  <th>{t('wb.expected')}</th>
                  <th>{t('wb.actual')}</th>
                  <th>{t('wb.diff')}</th>
                  <th>{t('wb.decision')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const pct = r.diffPct === null ? 0 : Math.round(r.diffPct * 1000) / 10;
                  return (
                    <tr key={r.ref + r.at}>
                      <td data-label={t('wb.when')}>{fmtDateTime(r.at)}</td>
                      <td data-label={t('col.plate')} className="pg-mono pg-strong">{r.plate}</td>
                      <td data-label={t('wb.container')} className="pg-mono">{r.container}</td>
                      <td data-label={t('wb.expected')} className="pg-num">{kg(r.expectedKg)}</td>
                      <td data-label={t('wb.actual')} className="pg-num">{kg(r.actualKg)}</td>
                      <td data-label={t('wb.diff')}>
                        <div className="pg-wb-diff">
                          <span className={'pg-num' + (r.within ? '' : ' pg-wb-bad')}>
                            {(r.diffKg ?? 0) > 0 ? '+' : ''}{kg(r.diffKg)} {t('wb.kg')} · {pct}%
                          </span>
                          <span className="pg-inline-bar" aria-hidden>
                            <span
                              className={'pg-inline-bar-fill' + (r.within ? '' : ' pg-inline-bar-bad')}
                              style={{ width: Math.min(100, Math.round((pct / (tol * 3)) * 100)) + '%' }}
                            />
                          </span>
                        </div>
                      </td>
                      <td data-label={t('wb.decision')}>
                        {r.decision === 'rejected'
                          ? <span className="pg-chip pg-chip-rejected">{t('wb.rejected')}</span>
                          : r.within
                            ? <span className="pg-chip pg-chip-permitted">{t('wb.passed')}</span>
                            : <span className="pg-chip pg-chip-exception">{r.reason ? t('reason.' + r.reason) : t('wb.flagged')}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="pg-table-foot">
          <span className="pg-muted">{t('wb.foot')}</span>
        </div>
      </div>
    </>
  );
}
