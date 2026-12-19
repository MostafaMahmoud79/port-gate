import { api, type Alert, type Lang } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta } from '../components/ui';
import { Section } from '../components/bits';
import { fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

type Group = { kind: string; title: string; sub: string; tone: 'warn' | 'danger' | 'info' };

/** What needs attention today, in the order a yard manager would walk it: money
 *  already earned and not asked for, money the clock is running on, and a drawer
 *  left open. Every row opens the thing it is about. */
const GROUPS: Group[] = [
  { kind: 'repair_waiting', title: 'attention.repairWaiting', sub: 'attention.repairWaitingSub', tone: 'warn' },
  { kind: 'repair_unbilled', title: 'attention.repairUnbilled', sub: 'attention.repairUnbilledSub', tone: 'warn' },
  { kind: 'invoice_overdue', title: 'attention.invoiceOverdue', sub: 'attention.invoiceOverdueSub', tone: 'danger' },
  { kind: 'overdue', title: 'attention.overdue', sub: 'attention.overdueSub', tone: 'danger' },
  { kind: 'free_days_ending', title: 'attention.freeEnding', sub: 'attention.freeEndingSub', tone: 'warn' },
  { kind: 'shift_open', title: 'attention.shiftOpen', sub: 'attention.shiftOpenSub', tone: 'warn' }
];

export default function Attention({ t, lang, tick, onBack, onOpen }: {
  t: T;
  lang: Lang;
  tick: number;
  onBack: () => void;
  onOpen: (target: { kind: string; id: string }) => void;
}) {
  const { data, error, loading, reload } = useAsync(() => api.alerts(), [tick]);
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
          const rows = all.filter((a) => a.kind === g.kind);
          if (rows.length === 0) return null;
          return (
            <Section
              key={g.kind}
              title={t(g.title)}
              sub={t(g.sub)}
              action={<span className="pg-chip pg-chip-warn pg-num">{rows.length}</span>}
            >
              <ul className="pg-rows">
                {rows.map((a) => (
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
            </Section>
          );
        })
      )}
    </>
  );
}
