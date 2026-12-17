import { useEffect, useState } from 'react';
import { api, type ContainerSummary, type ContainersPage, type Lang } from '../api';
import { EmptyState, ErrorState, Pager, Skeleton, useMeta } from '../components/ui';
import { Slot, StatusChip } from '../components/bits';
import { fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const FILTERS = ['all', 'in_yard', 'pending', 'on_quay', 'delivered'] as const;
const PAGE_SIZE = 12;

export default function Containers({ t, lang, tick, onOpen }: {
  t: T; lang: Lang; tick: number; onOpen: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [trade, setTrade] = useState<'all' | 'import' | 'export' | 'transshipment'>('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ContainersPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useMeta({ title: t('containers.title') + ' — ' + t('app.name'), description: t('containers.search') });

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(q), 220);
    return () => window.clearTimeout(id);
  }, [q]);

  useEffect(() => { setPage(1); }, [debounced, filter]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    api.containers({ q: debounced, status: filter === 'all' ? '' : filter, trade: trade === 'all' ? '' : trade, page, pageSize: PAGE_SIZE })
      .then((r) => { if (alive) { setData(r); setLoading(false); } })
      .catch(() => { if (alive) { setError(true); setLoading(false); } });
    return () => { alive = false; };
  }, [debounced, filter, page, tick]);

  const rows: ContainerSummary[] = data?.containers ?? [];
  const counts = data?.counts ?? {};

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('containers.title')}</h1>
          <p className="pg-page-sub">{t('containers.count', { n: data?.count ?? 0 })}</p>
        </div>
      </div>

      <div className="pg-card">
        <div className="pg-toolbar">
          <div className="pg-search">
            <span className="pg-search-icon" aria-hidden>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
              </svg>
            </span>
            <label className="pg-visually-hidden" htmlFor="box-search">{t('containers.search')}</label>
            <input
              id="box-search"
              className="pg-input"
              type="search"
              placeholder={t('containers.search')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="pg-filters" role="group" aria-label={t('vessel.cargo')}>
            {(['all', 'import', 'export', 'transshipment'] as const).map((x) => (
              <button
                key={x}
                type="button"
                className="pg-chip-btn"
                aria-pressed={trade === x}
                onClick={() => { setTrade(x); setPage(1); }}
              >
                {x === 'all' ? t('common.all') : t('trade.' + x)}
              </button>
            ))}
          </div>
          <div className="pg-filters" role="group" aria-label={t('common.status')}>
            {FILTERS.map((f) => (
              <button key={f} type="button" className="pg-filter" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'all' ? t('common.all') : t('status.' + f)} ({counts[f] ?? 0})
              </button>
            ))}
          </div>
        </div>

        {loading && !data && <div className="pg-card-body"><Skeleton rows={6} title={false} variant="table" /></div>}
        {!loading && error && <div className="pg-card-body"><ErrorState message={t('common.error')} onRetry={() => setPage(page)} retryLabel={t('common.retry')} /></div>}
        {!error && data && rows.length === 0 && (
          <div className="pg-card-body"><EmptyState title={t('containers.empty')} hint={t('containers.search')} /></div>
        )}

        {rows.length > 0 && (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <caption className="pg-visually-hidden">{t('containers.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('containers.number')}</th>
                  <th scope="col">{t('containers.size')}</th>
                  <th scope="col">{t('containers.line')}</th>
                  <th scope="col">{t('containers.customer')}</th>
                  <th scope="col">{t('containers.position')}</th>
                  <th scope="col">{t('containers.days')}</th>
                  <th scope="col">{t('containers.amount')}</th>
                  <th scope="col">{t('common.status')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} onClick={() => onOpen(c.id)} className="pg-row-click">
                    <td className="pg-mono pg-strong">
                      <button type="button" className="pg-link-btn" onClick={() => onOpen(c.id)}>{c.number}</button>
                      {c.dg ? <span className="pg-chip pg-chip-exception" title={t('containers.dg')}>DG</span> : null}
                      {c.oog ? <span className="pg-chip pg-chip-customs-pending" title={t('containers.oog')}>OOG</span> : null}
                      {c.condition === 'damaged' ? <span className="pg-chip pg-chip-rejected">{t('containers.damaged')}</span> : null}
                    </td>
                    <td className="pg-num">{c.size}ft</td>
                    <td>{c.line[lang]}</td>
                    <td>{c.customer[lang]}</td>
                    <td><Slot position={c.position} t={t} /></td>
                    <td className="pg-num">
                      {c.days}
                      {c.status !== 'delivered' && (
                        <span className={c.daysLeft < 0 ? 'pg-cell-sub pg-no' : 'pg-cell-sub'}>
                          {c.daysLeft < 0 ? t('containers.over', { n: Math.abs(c.daysLeft) }) : t('containers.left', { n: c.daysLeft })}
                        </span>
                      )}
                    </td>
                    <td className="pg-num">{fmtMoney(c.amount, c.currency)}</td>
                    <td><StatusChip status={c.status} t={t} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && (
          <div className="pg-table-foot">
            <span className="pg-hint">{t('containers.count', { n: data.count })}</span>
            <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} t={t} total={data.count} />
          </div>
        )}
      </div>
    </>
  );
}
