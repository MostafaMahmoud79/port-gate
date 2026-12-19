import { useEffect, useMemo, useState } from 'react';
import { api, type CashDay, type Expense, type Lang, type MoneyInvoice, type MoneyTotals, type StaffOut } from '../api';
import { EmptyState, ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { Field, Kpi, Section } from '../components/bits';
import { Progress } from '../components/Charts';
import { PaymentForm } from '../components/PaymentForm';
import { errorText } from '../errors';
import { fmtDate, fmtDateTime, fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const CATEGORIES = ['labour', 'fuel', 'maintenance', 'utilities', 'equipment_hire', 'other'] as const;

/** An expense leaves the drawer: what it was for, how much, and who paid it. */
function ExpenseForm({ t, staffOptions, busy, defaultCurrency, onSubmit }: {
  t: T;
  staffOptions: { id: string; label: string }[];
  busy: boolean;
  defaultCurrency: 'USD' | 'EGP';
  onSubmit: (body: { category: string; description: string; amount: number; currency: 'USD' | 'EGP'; paidBy: string }) => void;
}) {
  const [category, setCategory] = useState<string>('fuel');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<'USD' | 'EGP'>(defaultCurrency);
  const [paidBy, setPaidBy] = useState(staffOptions[0]?.id ?? '');
  const value = Number(amount);
  const bad = !Number.isFinite(value) || value <= 0 || description.trim() === '';

  return (
    <form
      className="pg-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (bad) return;
        onSubmit({ category, description: description.trim(), amount: Math.round(value * 100) / 100, currency, paidBy });
      }}
    >
      <Field label={t('money.expenseCategory')}>
        <select className="pg-input" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => <option key={c} value={c}>{t('money.exp.' + c)}</option>)}
        </select>
      </Field>
      <Field label={t('money.expenseDescription')}>
        <input className="pg-input" value={description} onChange={(e) => setDescription(e.target.value)} required />
      </Field>
      <div className="pg-form-2">
        <Field label={t('money.amount')}>
          <input className="pg-input pg-input-num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </Field>
        <Field label={t('money.method')}>
          <select className="pg-input" value={currency} onChange={(e) => setCurrency(e.target.value === 'EGP' ? 'EGP' : 'USD')}>
            <option value="USD">USD</option>
            <option value="EGP">EGP</option>
          </select>
        </Field>
      </div>
      <Field label={t('money.expensePaidBy')}>
        <select className="pg-input" value={paidBy} onChange={(e) => setPaidBy(e.target.value)} required>
          {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Field>
      <button className="pg-btn pg-btn-primary" type="submit" disabled={busy || bad}>
        {busy ? t('common.saving') : t('money.expenseSubmit')}
      </button>
    </form>
  );
}

const POSITION_LABEL = (key: string) => 'position.' + key;

/** The money, as the rows it is made of: every invoice with what was billed on
 *  it, what came in against it, and what is still owed. The arithmetic is the
 *  database's: an invoice's balance is its total minus its receipts. */
export default function Money({ t, lang, tick, onOpenContainer, onOpenInvoice, onOpenShift, onOpenRepairs, onOpenPortal }: {
  t: T;
  lang: Lang;
  tick: number;
  onOpenContainer: (id: string) => void;
  onOpenInvoice: (id: string) => void;
  onOpenShift: () => void;
  onOpenRepairs: () => void;
  onOpenPortal: () => void;
}) {
  const { data, error, loading, reload } = useAsync(() => api.invoices(), [tick]);
  const drawer = useAsync(() => api.expenses(), [tick]);
  // The rows on screen: the server's list, with a payment's own answer written
  // straight into the row it changed so the balance moves without a refetch.
  const [rows, setRows] = useState<MoneyInvoice[] | null>(null);
  const [staff, setStaff] = useState<StaffOut[]>([]);
  const [paying, setPaying] = useState<MoneyInvoice | null>(null);
  const [spending, setSpending] = useState(false);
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
  // every invoice carries the yard's currency; the totals are shown in it, not
  // in a hard-coded dollar
  const moneyCur = invoices[0]?.currency ?? 'EGP';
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
          <Kpi label={t('money.billed')} value={fmtMoney(totals.billed, moneyCur)} />
          <Kpi label={t('money.collected')} value={fmtMoney(totals.collected, moneyCur)} tone="ok" />
          <Kpi label={t('money.outstanding')} value={fmtMoney(totals.outstanding, moneyCur)} tone={totals.outstanding > 0 ? 'warn' : undefined} />
        </div>
        <Progress
          value={totals.collected}
          max={Math.max(1, totals.billed)}
          valueLabel={fmtMoney(totals.collected, moneyCur) + ' / ' + fmtMoney(totals.billed, moneyCur)}
          label={t('money.collectedOf')}
          hint={t('money.toCollect', { n: fmtMoney(totals.outstanding, moneyCur) })}
        />
      </Section>

      <Section
        title={t('money.drawer')}
        sub={t('money.drawerSub')}
        action={
          <div className="pg-inline-actions">
            <button type="button" className="pg-btn pg-btn-sm" onClick={onOpenPortal}>{t('portal.title')}</button>
            <button type="button" className="pg-btn pg-btn-sm" onClick={onOpenRepairs}>{t('repairs.title')}</button>
            <button type="button" className="pg-btn pg-btn-sm" onClick={onOpenShift}>{t('shift.title')}</button>
            <button type="button" className="pg-btn pg-btn-sm pg-btn-primary" onClick={() => setSpending(true)}>
              {t('money.addExpense')}
            </button>
          </div>
        }
      >
        {(() => {
          const cash: CashDay = drawer.data?.cash ?? { cashIn: 0, cashOut: 0, net: 0, payments: 0, expenses: 0, currency: 'USD' };
          const spent: Expense[] = drawer.data?.expenses ?? [];
          return (
            <>
              <div className="pg-kpis pg-kpis-3">
                <Kpi label={t('money.cashIn')} value={fmtMoney(cash.cashIn, cash.currency)} tone="ok" hint={t('money.thisDay')} />
                <Kpi label={t('money.cashOut')} value={fmtMoney(cash.cashOut, cash.currency)} tone={cash.cashOut > 0 ? 'warn' : undefined} hint={t('money.thisDay')} />
                <Kpi label={t('money.cashNet')} value={fmtMoney(cash.net, cash.currency)} tone={cash.net < 0 ? 'warn' : undefined} hint={t('money.thisDay')} />
              </div>
              {spent.length === 0 ? (
                <p className="pg-hint">{t('money.expenseNone')}</p>
              ) : (
                <ul className="pg-rows">
                  {spent.map((e) => (
                    <li key={e.id} className="pg-money-item">
                      <div className="pg-money-body">
                        <div className="pg-money-top">
                          <span className="pg-strong">{t('money.exp.' + e.category)}</span>
                          <span className="pg-num pg-strong pg-money-total">{fmtMoney(e.amount, e.currency)}</span>
                        </div>
                        <div className="pg-money-line pg-muted">
                          <span>{e.description}</span>
                          <span>{t('money.expensePaidBy')} {e.paidByName}</span>
                          <span className="pg-num">{fmtDateTime(e.at, lang)}</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        })()}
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
        open={spending}
        onClose={() => setSpending(false)}
        title={t('money.expenseTitle')}
        description={t('money.expenseSub')}
        closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setSpending(false)}>{t('common.cancel')}</button>}
      >
        <ExpenseForm
          defaultCurrency={moneyCur}
          t={t}
          staffOptions={staffPicker}
          busy={busy}
          onSubmit={async (body) => {
            setBusy(true);
            try {
              const res = await api.addExpense(body);
              toast.push(t('money.expenseDone', { amount: fmtMoney(res.expense.amount, res.expense.currency) }));
              setSpending(false);
              drawer.reload();
              reload();
            } catch (err) {
              toast.push(errorText(t, err), 'error');
            } finally {
              setBusy(false);
            }
          }}
        />
      </Dialog>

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
