import { useEffect, useMemo, useState } from 'react';
import { api, type Lang, type MoneyInvoice, type MoneyTotals, type StaffOut } from '../api';
import { EmptyState, ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { Kpi, Section } from '../components/bits';
import { Progress } from '../components/Charts';
import { PaymentForm } from '../components/PaymentForm';
import { errorText } from '../errors';
import { fmtDate, fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const POSITION_LABEL = (key: string) => 'position.' + key;

/** The money, as the rows it is made of: every invoice with what was billed on
 *  it, what came in against it, and what is still owed. The arithmetic is the
 *  database's: an invoice's balance is its total minus its receipts. */
export default function Money({ t, lang, tick, onOpenContainer, onOpenInvoice }: {
  t: T;
  lang: Lang;
  tick: number;
  onOpenContainer: (id: string) => void;
  onOpenInvoice: (id: string) => void;
}) {
  const { data, error, loading, reload } = useAsync(() => api.invoices(), [tick]);
  // The rows on screen: the server's list, with a payment's own answer written
  // straight into the row it changed so the balance moves without a refetch.
  const [rows, setRows] = useState<MoneyInvoice[] | null>(null);
  const [staff, setStaff] = useState<StaffOut[]>([]);
  const [paying, setPaying] = useState<MoneyInvoice | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useMeta({ title: t('money.title') + ' — ' + t('app.name'), description: t('money.sub') });

  useEffect(() => {
    api.staff().then((r) => setStaff(r.staff.filter((s) => s.active))).catch(() => setStaff([]));
  }, []);

  useEffect(() => {
    if (data) setRows(data.invoices);
  }, [data]);

  const staffPicker = useMemo(
    () => staff.map((s) => ({ id: s.id, label: s.name[lang] + ' — ' + t(POSITION_LABEL(s.position)) })),
    [staff, lang, t]
  );

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  const invoices: MoneyInvoice[] = rows ?? data.invoices;
  // The totals are the sum of the rows on screen, which is what the endpoint
  // returns too: the arithmetic belongs to the records, not to a second count.
  const totals: MoneyTotals = invoices.reduce((acc, i) => {
    acc.billed = Math.round((acc.billed + i.total) * 100) / 100;
    acc.collected = Math.round((acc.collected + i.paid) * 100) / 100;
    acc.outstanding = Math.round((acc.outstanding + i.balance) * 100) / 100;
    return acc;
  }, { billed: 0, collected: 0, outstanding: 0 });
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
              <li key={i.id} className="pg-money-item">
                <div className="pg-money-body">
                  <div className="pg-money-top">
                    <button type="button" className="pg-link-btn pg-mono pg-strong" onClick={() => onOpenInvoice(i.id)}>{i.no}</button>
                    <span className="pg-num pg-strong pg-money-total">{fmtMoney(i.total, i.currency)}</span>
                    <span className={'pg-chip ' + (i.status === 'paid' ? 'pg-chip-checked' : i.balance > 0 ? 'pg-chip-warn' : '')}>{status(i.status)}</span>
                  </div>
                  <div className="pg-money-line pg-muted">
                    <span>{t('money.paid')} <bdi className="pg-num">{fmtMoney(i.paid, i.currency)}</bdi></span>
                    <span>{t('money.left')} <bdi className="pg-num">{fmtMoney(i.balance, i.currency)}</bdi></span>
                    <span className="pg-num">{fmtDate(i.issuedAt, lang)}</span>
                  </div>
                </div>
                <div className="pg-money-act">
                  {i.containerId && (
                    <button type="button" className="pg-btn pg-btn-sm" onClick={() => onOpenContainer(i.containerId as string)}>
                      {t('money.openBox')}
                    </button>
                  )}
                  {i.balance > 0 && (
                    <button type="button" className="pg-btn pg-btn-sm pg-btn-primary" onClick={() => setPaying(i)}>
                      {t('money.collect')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Dialog
        open={!!paying}
        onClose={() => setPaying(null)}
        title={t('money.payTitle')}
        description={t('money.paySub')}
        closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setPaying(null)}>{t('common.cancel')}</button>}
      >
        {paying && (
          <PaymentForm
            t={t}
            staffOptions={staffPicker}
            currency={paying.currency}
            balance={paying.balance}
            busy={busy}
            onSubmit={async (body) => {
              setBusy(true);
              try {
                const res = await api.takePayment(paying.id, body);
                toast.push(t('money.paidDone', { amount: fmtMoney(res.payment.amount, res.payment.currency), no: res.payment.receiptNo }));
                setRows((rs) => (rs ?? []).map((x) => (x.id === res.invoice.id ? res.invoice : x)));
                setPaying(null);
                reload();
              } catch (err) {
                toast.push(errorText(t, err), 'error');
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
      </Dialog>
    </>
  );
}
