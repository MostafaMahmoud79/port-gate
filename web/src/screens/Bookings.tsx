import { useEffect, useState } from 'react';
import { readCache, writeCache } from '../cache';
import { api, Booking, BookingsPage, User, Lang } from '../api';
import { bi, fmtNum, fmtTime } from '../i18n';
import { EmptyState, ErrorState, Pager, Skeleton, useMeta } from '../components/ui';
import { STATUS_ICONS } from '../components/icons';
import { TruckArt } from '../components/TruckArt';

type T = (k: string, v?: Record<string, string | number>) => string;

const FILTERS = ['all', 'expected', 'permitted', 'exception', 'rejected'] as const;
const PAGE_SIZE = 10;

export default function Bookings({ t, lang, user, tick, bump, onOpenCheckin }: {
  t: T; lang: Lang; user: User; tick: number; bump: () => void; onOpenCheckin: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<BookingsPage | null>(() => readCache<BookingsPage>('bookings'));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useMeta({ title: t('bookings.title') + ' — ' + t('app.name'), description: t('bookings.search') });

  useEffect(() => {
    const id = setTimeout(() => setDebounced(q), 220);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => { setPage(1); }, [debounced, filter]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    api.bookings({ q: debounced, status: filter === 'all' ? '' : filter, page, pageSize: PAGE_SIZE })
      .then((r) => {
        if (!alive) return;
        setData(r);
        setLoading(false);
        if (!debounced && filter === 'all' && page === 1) writeCache('bookings', r);
      })
      .catch(() => { if (alive) { setError(true); setLoading(false); } });
    return () => { alive = false; };
  }, [debounced, filter, page, tick]);

  const rows: Booking[] = data?.bookings || [];
  const counts = data?.counts || { all: 0 };

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('bookings.title')}</h1>
          <p className="pg-page-sub">{t('bookings.count', { n: data?.count ?? 0 })}</p>
        </div>
        <button className="pg-btn pg-btn-sm" onClick={bump}>{t('common.refresh')}</button>
      </div>

      <div className="pg-card">
        <div className="pg-toolbar">
          <div className="pg-search">
            <span className="pg-search-icon" aria-hidden>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
              </svg>
            </span>
            <label className="pg-visually-hidden" htmlFor="booking-search">{t('bookings.search')}</label>
            <input
              id="booking-search"
              className="pg-input"
              type="search"
              placeholder={t('bookings.search')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="pg-filters" role="group" aria-label={t('col.status')}>
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                className="pg-filter"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {f === 'all' ? t('bookings.all') : t('status.' + f)} ({counts[f] ?? 0})
              </button>
            ))}
          </div>
        </div>

        {loading && !data && <div className="pg-card-body"><Skeleton rows={6} title={false} /></div>}

        {!loading && error && (
          <div className="pg-card-body">
            <ErrorState message={t('common.error')} onRetry={bump} retryLabel={t('common.retry')} />
          </div>
        )}

        {!error && data && rows.length === 0 && (
          <div className="pg-card-body">
            <EmptyState art={<TruckArt width={132} />} title={debounced ? t('bookings.empty') : t('bookings.emptyAll')} hint={t('bookings.emptyHint')} />
          </div>
        )}

        {rows.length > 0 && (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <caption className="pg-visually-hidden">{t('bookings.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('col.ref')}</th>
                  <th scope="col">{t('col.plate')}</th>
                  <th scope="col">{t('col.driver')}</th>
                  <th scope="col">{t('col.company')}</th>
                  <th scope="col">{t('col.container')}</th>
                  <th scope="col">{t('col.weight')}</th>
                  <th scope="col">{t('col.arrival')}</th>
                  <th scope="col">{t('col.status')}</th>
                  <th scope="col">{t('col.action')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id}>
                    <td className="pg-mono pg-strong">{b.ref}</td>
                    <td className="pg-mono">{b.plate}</td>
                    <td>{bi(b.driver, lang)}</td>
                    <td>{bi(b.company, lang)}</td>
                    <td className="pg-mono">
                      {b.container}
                      {b.attachments && b.attachments.length > 0 && (
                        <span className="pg-paperclip" title={t('attach.count', { n: b.attachments.length })}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                            <path d="M21 11.5 12.5 20a5 5 0 0 1-7-7l8-8a3.5 3.5 0 0 1 5 5l-8 8a2 2 0 0 1-3-3l7-7" />
                          </svg>
                          {b.attachments.length}
                        </span>
                      )}
                    </td>
                    <td className="pg-num">{fmtNum(b.expectedWeightKg)} <span className="pg-muted">{t('common.kg')}</span></td>
                    <td className="pg-num">{fmtTime(b.expectedArrival)}</td>
                    <td>
                      <span className={'pg-chip pg-chip-' + b.status}>
                        {(() => {
                          const Icon = STATUS_ICONS[b.status];
                          return Icon ? <Icon className="pg-icon" size={12} strokeWidth={2.2} aria-hidden="true" /> : null;
                        })()}
                        {t('status.' + b.status)}
                      </span>
                    </td>
                    <td>
                      {b.status === 'expected' && user.role === 'guard' && (
                        <button className="pg-btn pg-btn-sm pg-btn-primary" onClick={() => onOpenCheckin(b.id)}>
                          {t('action.checkin')}
                        </button>
                      )}
                      {b.status === 'permitted' && b.checkin?.permitNo && (
                        <span className="pg-mono pg-muted">{b.checkin.permitNo}</span>
                      )}
                      {b.status === 'rejected' && b.checkin?.decisionNote && (
                        <span className="pg-cell-sub">{b.checkin.decisionNote}</span>
                      )}
                      {b.status === 'exception' && <span className="pg-cell-sub">{t('status.exception')}</span>}
                      {b.status === 'expected' && user.role !== 'guard' && <span className="pg-cell-sub">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && (
          <div className="pg-table-foot">
            <span className="pg-hint">{t('bookings.count', { n: data.count })}</span>
            <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} t={t} total={data.count} />
          </div>
        )}
      </div>
    </>
  );
}
