import { useState } from 'react';
import { api, type Alert, type Lang } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta } from '../components/ui';
import { Section } from '../components/bits';
import { fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

type Group = {
  kind: string;
  title: string;
  sub: string;
  tone: 'warn' | 'danger';
  /** how many rows are worth showing before the rest becomes a number */
  show?: number;
  /** what the section is worth in money, stated at the top */
  total?: boolean;
};

/** What needs attention today, ordered by what costs money soonest: work done and
 *  not billed, money asked for and not paid, work waiting on a decision, then the
 *  clock — the boxes about to start costing, and the ones already running. */
const GROUPS: Group[] = [
  { kind: 'repair_unbilled', title: 'attention.repairUnbilled', sub: 'attention.repairUnbilledSub', tone: 'warn', total: true },
  { kind: 'invoice_overdue', title: 'attention.invoiceOverdue', sub: 'attention.invoiceOverdueSub', tone: 'danger', total: true },
  { kind: 'repair_waiting', title: 'attention.repairWaiting', sub: 'attention.repairWaitingSub', tone: 'warn', total: true },
  { kind: 'free_days_ending', title: 'attention.freeEnding', sub: 'attention.freeEndingSub', tone: 'warn', show: 5, total: true },
  { kind: 'overdue', title: 'attention.overdue', sub: 'attention.overdueSub', tone: 'danger', show: 5, total: true },
  { kind: 'shift_open', title: 'attention.shiftOpen', sub: 'attention.shiftOpenSub', tone: 'warn' }
];

const sum = (rows: Alert[]) => Math.round(rows.reduce((s, r) => s + (r.amount || 0), 0) * 100) / 100;

export default function Attention({ t, lang, tick, onBack, onOpen }: {
  t: T;
  lang: Lang;
  tick: number;
  onBack: () => void;
  onOpen: (target: { kind: string; id: string }) => void;
}) {
  const { data, error, loading, reload } = useAsync(() => api.alerts(), [tick]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  useMeta({ title: t('attention.title') + ' — ' + t('app.name'), description: t('attention.sub') });

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  const all: Alert[] = data.alerts;
  const total = all.length;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <button type="button" className="pg-link-btn" onClick={onBack}>← {t('common.back')}</button>
          <h1 className="pg-page-title">{t('attention.title')}</h1>
          <p className="pg-page-sub">{t('attention.sub')}</p>
        </div>
      </div>

      {total === 0 ? (
        <Section title={t('attention.clear')} sub={t('attention.clearSub')}>
          <p className="pg-hint">{t('attention.clearHint')}</p>
        </Section>
      ) : (
        GROUPS.map((g) => {
          // the ones closest to their deadline first: the smallest number of days
          // between the box and its free days is the one a decision still saves
          const rows = all
            .filter((a) => a.kind === g.kind)
            .sort((a, b) => Math.abs(a.daysLeft) - Math.abs(b.daysLeft) || b.amount - a.amount);
          if (rows.length === 0) return null;
          const open = expanded[g.kind] ?? false;
          const shown = g.show && !open ? rows.slice(0, g.show) : rows;
          const rest = rows.length - shown.length;
          return (
            <Section
              key={g.kind}
              title={t(g.title)}
              sub={t(g.sub)}
              action={<span className={'pg-chip pg-num ' + (g.tone === 'danger' ? 'pg-chip-rejected' : 'pg-chip-warn')}>{rows.length}</span>}
            >
              {g.total && rows.length > 1 && (
                <div className="pg-attention-total">
                  <span className="pg-muted">{t('attention.exposure')}</span>
                  <strong className="pg-num">{fmtMoney(sum(rows), rows[0]?.currency ?? 'EGP')}</strong>
                </div>
              )}
              <ul className="pg-rows">
                {shown.map((a) => (
                  <li key={a.id} className="pg-money-item">
                    <div className="pg-money-body">
                      <div className="pg-money-top">
                        <button
                          type="button"
                          className="pg-link-btn pg-strong pg-mono"
                          onClick={() => a.target && onOpen(a.target)}
                        >
                          {a.number}
                        </button>
                        {a.amount > 0 && (
                          <span className="pg-num pg-strong pg-money-total">{fmtMoney(a.amount, a.currency)}</span>
                        )}
                        <span className={'pg-chip ' + (g.tone === 'danger' ? 'pg-chip-rejected' : 'pg-chip-warn')}>
                          {a.kind === 'free_days_ending'
                            ? t('containers.left', { n: Math.max(0, a.daysLeft) })
                            : a.daysLeft < 0
                              ? t('containers.over', { n: Math.abs(a.daysLeft) })
                              : t('attention.act')}
                        </span>
                      </div>
                      {a.detail && <div className="pg-money-line pg-muted"><span>{a.detail}</span></div>}
                    </div>
                  </li>
                ))}
              </ul>
              {rest > 0 && (
                <button type="button" className="pg-link-btn pg-attention-more" onClick={() => setExpanded((e) => ({ ...e, [g.kind]: true }))}>
                  {t('attention.more', { n: rest })}
                </button>
              )}
            </Section>
          );
        })
      )}
    </>
  );
}
