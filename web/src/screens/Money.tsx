import { api, type Lang, type MoneyInvoice, type MoneyTotals } from '../api';
import { EmptyState, ErrorState, Skeleton, useAsync, useMeta } from '../components/ui';
import { Kpi, Section } from '../components/bits';
import { Progress } from '../components/Charts';
import { fmtDate, fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

/** The money, as the rows it is made of: every invoice with what was billed on
 *  it, what came in against it, and what is still owed. The arithmetic is the
 *  database's: an invoice's balance is its total minus its receipts. */
export default function Money({ t, lang, tick, onOpenContainer }: {
  t: T;
  lang: Lang;
  tick: number;
  onOpenContainer: (id: string) => void;
}) {
  const { data, error, loading, reload } = useAsync(() => api.invoices(), [tick]);
  useMeta({ title: t('money.title') + ' — ' + t('app.name'), description: t('money.sub') });

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  const invoices: MoneyInvoice[] = data.invoices;
  const totals: MoneyTotals = data.totals;
  const collected = totals.billed > 0 ? Math.round((totals.collected / totals.billed) * 100) : 0;
  const status = (s: MoneyInvoice['status']) => t('money.status.' + s);

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('money.title')}</h1>
          <p className="pg-page-sub">{t('money.sub')}</p>
        </div>
      </div>

      <Section title={t('money.totals')} sub={t('money.totalsSub')}>
        <div className="pg-kpis pg-kpis-3">
          <Kpi label={t('money.billed')} value={fmtMoney(totals.billed, 'USD')} />
          <Kpi label={t('money.collected')} value={fmtMoney(totals.collected, 'USD')} tone="ok" />
          <Kpi label={t('money.outstanding')} value={fmtMoney(totals.outstanding, 'USD')} tone={totals.outstanding > 0 ? 'warn' : undefined} />
        </div>
        <Progress
          value={totals.collected}
          max={Math.max(1, totals.billed)}
          valueLabel={fmtMoney(totals.collected, 'USD') + ' / ' + fmtMoney(totals.billed, 'USD')}
          label={t('money.collectedOf')}
          hint={t('money.toCollect', { n: fmtMoney(totals.outstanding, 'USD') })}
        />
      </Section>

      <Section title={t('money.invoices')} sub={t('money.invoicesSub')}>
        {invoices.length === 0 ? (
          <EmptyState title={t('money.empty')} hint={t('money.emptyHint')} />
        ) : (
          <ul className="pg-rows">
            {invoices.map((i) => (
              <li key={i.id}>
                <button type="button" className="pg-row-btn" onClick={() => { if (i.containerId) onOpenContainer(i.containerId); }}>
                  <span className="pg-mono pg-strong">{i.no}</span>
                  <span className={'pg-chip ' + (i.status === 'paid' ? 'pg-chip-checked' : i.balance > 0 ? 'pg-chip-warn' : '')}>{status(i.status)}</span>
                  <span className="pg-money-line">
                    <span className="pg-num pg-strong">{fmtMoney(i.total, i.currency)}</span>
                    <span className="pg-muted pg-num">
                      {t('money.paid')} {fmtMoney(i.paid, i.currency)} · {t('money.left')} {fmtMoney(i.balance, i.currency)} · {fmtDate(i.issuedAt, lang)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
