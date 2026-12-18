import { useEffect, useMemo, useState } from 'react';
import { api, type Lang, type MoneyInvoice, type MoneyPayment, type StaffOut } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { Section } from '../components/bits';
import { Progress } from '../components/Charts';
import { PaymentForm } from '../components/PaymentForm';
import { errorText } from '../errors';
import { fmtDate, fmtDateTime, fmtMoney, fmtNum } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const POSITION_LABEL = (key: string) => 'position.' + key;

/** One invoice, opened: the days it was built from, the receipts against it,
 *  and a receipt that can be printed on its own. */
export default function InvoiceDetail({ t, lang, id, tick, canWrite, onBack, onOpenContainer }: {
  t: T;
  lang: Lang;
  id: string;
  tick: number;
  canWrite: boolean;
  onBack: () => void;
  onOpenContainer: (id: string) => void;
}) {
  const { data, error, loading, reload } = useAsync(async () => {
    const all = await api.invoices();
    const invoice = all.invoices.find((i) => i.id === id) ?? null;
    const payments = invoice ? (await api.invoicePayments(id)).payments : [];
    const box = invoice?.containerId ? (await api.container(invoice.containerId)).container : null;
    return { invoice, payments, box };
  }, [id, tick]);

  const [staff, setStaff] = useState<StaffOut[]>([]);
  const [paying, setPaying] = useState(false);
  const [printing, setPrinting] = useState<MoneyPayment | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useMeta({ title: t('money.invoiceTitle', { no: data?.invoice?.no ?? '' }) + ' — ' + t('app.name'), description: t('money.invoiceSub') });

  useEffect(() => {
    api.staff().then((r) => setStaff(r.staff.filter((s) => s.active))).catch(() => setStaff([]));
  }, []);

  const staffPicker = useMemo(
    () => staff.map((s) => ({ id: s.id, label: s.name[lang] + ' — ' + t(POSITION_LABEL(s.position)) })),
    [staff, lang, t]
  );

  if (loading && !data) return <Skeleton rows={5} variant="detail" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  const inv: MoneyInvoice | null = data.invoice;
  if (!inv) return <ErrorState message={t('money.notFound')} onRetry={reload} retryLabel={t('common.retry')} />;

  const box = data.box;
  const payments = data.payments;
  const yard = box ? box.tariff.yardName[lang] : t('app.name');
  const customer = box ? box.customer[lang] : '—';
  const method = (m: MoneyPayment['method']) => t('money.method.' + m);

  const printReceipt = (p: MoneyPayment) => {
    setPrinting(p);
    window.setTimeout(() => window.print(), 120);
  };

  return (
    <>
      <div className="pg-page-head pg-no-print">
        <div>
          <button type="button" className="pg-link-btn" onClick={printing ? () => setPrinting(null) : onBack}>
            ← {printing ? t('money.backToInvoice') : t('money.backToMoney')}
          </button>
          <h1 className="pg-page-title pg-mono">{printing ? printing.receiptNo : inv.no}</h1>
          <p className="pg-page-sub">
            {printing ? t('money.receiptFor', { no: inv.no }) : t('money.invoiceFor', { ref: box ? box.number : inv.no })}
          </p>
        </div>
        {!printing && (
          <div className="pg-inline-actions">
            {canWrite && inv.balance > 0 && (
              <button type="button" className="pg-btn pg-btn-sm pg-btn-primary" onClick={() => setPaying(true)}>{t('money.collect')}</button>
            )}
            <button type="button" className="pg-btn pg-btn-sm" onClick={() => window.print()}>{t('common.print')}</button>
          </div>
        )}
      </div>

      {!printing && (
        <div className="pg-no-print">
          <Section title={t('money.state')} sub={t('money.stateSub')}>
            <div className="pg-kpis pg-kpis-3">
              <div className="pg-kpi">
                <div className="pg-kpi-label">{t('money.billed')}</div>
                <div className="pg-kpi-value pg-num">{fmtMoney(inv.total, inv.currency)}</div>
              </div>
              <div className="pg-kpi">
                <div className="pg-kpi-label">{t('money.paid')}</div>
                <div className="pg-kpi-value pg-num">{fmtMoney(inv.paid, inv.currency)}</div>
              </div>
              <div className={'pg-kpi' + (inv.balance > 0 ? ' pg-kpi-warn' : '')}>
                <div className="pg-kpi-label">{t('money.left')}</div>
                <div className="pg-kpi-value pg-num">{fmtMoney(inv.balance, inv.currency)}</div>
              </div>
            </div>
            <Progress
              value={inv.paid}
              max={Math.max(1, inv.total)}
              valueLabel={fmtMoney(inv.paid, inv.currency) + ' / ' + fmtMoney(inv.total, inv.currency)}
              label={t('money.collectedOf')}
              hint={inv.balance > 0 ? t('money.toCollect', { n: fmtMoney(inv.balance, inv.currency) }) : t('money.paidInFull')}
            />
            <dl className="pg-facts">
              <div className="pg-fact"><dt className="pg-fact-label">{t('money.state')}</dt><dd className="pg-fact-value">{t('money.status.' + inv.status)}</dd></div>
              <div className="pg-fact"><dt className="pg-fact-label">{t('money.issuedBy')}</dt><dd className="pg-fact-value">{inv.issuedBy}</dd></div>
              <div className="pg-fact"><dt className="pg-fact-label">{t('invoice.date')}</dt><dd className="pg-fact-value pg-num">{fmtDate(inv.issuedAt, lang)}</dd></div>
              <div className="pg-fact"><dt className="pg-fact-label">{t('money.dueAt')}</dt><dd className="pg-fact-value pg-num">{inv.dueAt ? fmtDate(inv.dueAt, lang) : '—'}</dd></div>
              {box && (
                <div className="pg-fact">
                  <dt className="pg-fact-label">{t('containers.customer')}</dt>
                  <dd className="pg-fact-value">{customer}</dd>
                </div>
              )}
              {box && (
                <div className="pg-fact">
                  <dt className="pg-fact-label">{t('money.container')}</dt>
                  <dd className="pg-fact-value">
                    <button type="button" className="pg-link-btn pg-mono" onClick={() => onOpenContainer(box.id)}>{box.number}</button>
                  </dd>
                </div>
              )}
            </dl>
          </Section>

          <Section title={t('money.receipts')} sub={t('money.receiptsSub')}>
            {payments.length === 0 ? (
              <p className="pg-hint">{t('money.noReceipts')}</p>
            ) : (
              <ul className="pg-rows">
                {payments.map((p) => (
                  <li key={p.id} className="pg-money-item">
                    <div className="pg-money-body">
                      <div className="pg-money-top">
                        <span className="pg-mono pg-strong">{p.receiptNo}</span>
                        <span className="pg-num pg-strong pg-money-total">{fmtMoney(p.amount, p.currency)}</span>
                        <span className="pg-chip pg-chip-checked">{method(p.method)}</span>
                      </div>
                      <div className="pg-money-line pg-muted">
                        <span>{t('money.receivedByName')} {p.receivedByName}</span>
                        <span className="pg-num">{fmtDateTime(p.at, lang)}</span>
                        {p.reference ? <span className="pg-mono">{p.reference}</span> : null}
                      </div>
                    </div>
                    <div className="pg-money-act">
                      <button type="button" className="pg-btn pg-btn-sm" onClick={() => printReceipt(p)}>{t('money.receiptPrint')}</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}

      {printing ? (
        <article className="pg-inv pg-receipt">
          <header className="pg-inv-head">
            <div>
              <div className="pg-inv-yard">{yard}</div>
              <div className="pg-inv-sub">{t('money.receiptTitle')}</div>
            </div>
            <div className="pg-inv-meta">
              <div><span>{t('money.receiptNo')}</span><strong className="pg-mono">{printing.receiptNo}</strong></div>
              <div><span>{t('invoice.date')}</span><strong className="pg-num">{fmtDate(printing.at, lang)}</strong></div>
            </div>
          </header>
          <section className="pg-inv-parties">
            <div><span>{t('invoice.to')}</span><strong>{customer}</strong></div>
            <div><span>{t('money.invoiceNo')}</span><strong className="pg-mono">{inv.no}</strong></div>
            <div><span>{t('money.method')}</span><strong>{method(printing.method)}</strong></div>
          </section>
          <table className="pg-inv-table">
            <thead>
              <tr>
                <th scope="col">{t('money.amount')}</th>
                <th scope="col">{t('money.reference')}</th>
                <th scope="col">{t('money.receivedByName')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="pg-num pg-strong">{fmtMoney(printing.amount, printing.currency)}</td>
                <td className="pg-mono">{printing.reference || '—'}</td>
                <td>{printing.receivedByName}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={2}>{t('money.leftAfter')}</th>
                <td className="pg-num pg-strong">{fmtMoney(inv.balance, inv.currency)}</td>
              </tr>
            </tfoot>
          </table>
          <footer className="pg-inv-foot">
            {printing.note ? <p>{printing.note}</p> : null}
            <p>{t('money.signLine')}</p>
            <p className="pg-hint">{fmtDateTime(printing.at, lang)}</p>
          </footer>
        </article>
      ) : (
        <article className="pg-inv pg-print-only">
          <header className="pg-inv-head">
            <div>
              <div className="pg-inv-yard">{yard}</div>
              <div className="pg-inv-sub">{t('money.invoicePrintSub')}</div>
            </div>
            <div className="pg-inv-meta">
              <div><span>{t('invoice.no')}</span><strong className="pg-mono">{inv.no}</strong></div>
              <div><span>{t('invoice.date')}</span><strong className="pg-num">{fmtDate(inv.issuedAt, lang)}</strong></div>
            </div>
          </header>
          <section className="pg-inv-parties">
            <div><span>{t('invoice.to')}</span><strong>{customer}</strong></div>
            <div><span>{t('invoice.reference')}</span><strong className="pg-mono">{box ? box.number : '—'}</strong></div>
            <div><span>{t('money.state')}</span><strong>{t('money.status.' + inv.status)}</strong></div>
          </section>
          <table className="pg-inv-table">
            <thead>
              <tr>
                <th scope="col">{t('invoice.line')}</th>
                <th scope="col">{t('invoice.date')}</th>
                <th scope="col">{t('invoice.qty')}</th>
                <th scope="col">{t('invoice.rate')}</th>
                <th scope="col">{t('invoice.sum')}</th>
              </tr>
            </thead>
            <tbody>
              {inv.lines.map((line) => (
                <tr key={line.date + line.labelAr}>
                  <td>{lang === 'ar' ? line.labelAr : line.labelEn}</td>
                  <td className="pg-num">{line.date}</td>
                  <td className="pg-num">{fmtNum(line.qty)}</td>
                  <td className="pg-num">{fmtMoney(line.rate, inv.currency)}</td>
                  <td className="pg-num">{fmtMoney(line.amount, inv.currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={4}>{t('money.billed')}</th>
                <td className="pg-num pg-strong">{fmtMoney(inv.total, inv.currency)}</td>
              </tr>
              <tr>
                <th scope="row" colSpan={4}>{t('money.paid')}</th>
                <td className="pg-num">{fmtMoney(inv.paid, inv.currency)}</td>
              </tr>
              <tr>
                <th scope="row" colSpan={4}>{t('money.left')}</th>
                <td className="pg-num pg-strong">{fmtMoney(inv.balance, inv.currency)}</td>
              </tr>
            </tfoot>
          </table>
          {payments.length > 0 && (
            <table className="pg-inv-table">
              <thead>
                <tr>
                  <th scope="col">{t('money.receiptNo')}</th>
                  <th scope="col">{t('invoice.date')}</th>
                  <th scope="col">{t('money.method')}</th>
                  <th scope="col">{t('money.receivedByName')}</th>
                  <th scope="col">{t('money.amount')}</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="pg-mono">{p.receiptNo}</td>
                    <td className="pg-num">{fmtDate(p.at, lang)}</td>
                    <td>{method(p.method)}</td>
                    <td>{p.receivedByName}</td>
                    <td className="pg-num">{fmtMoney(p.amount, p.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <footer className="pg-inv-foot">
            <p>{t('money.issuedBy')}: {inv.issuedBy}</p>
            <p className="pg-hint">{fmtDateTime(inv.issuedAt, lang)}</p>
          </footer>
        </article>
      )}

      <Dialog
        open={paying}
        onClose={() => setPaying(false)}
        title={t('money.payTitle')}
        description={t('money.paySub')}
        closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setPaying(false)}>{t('common.cancel')}</button>}
      >
        <PaymentForm
          t={t}
          staffOptions={staffPicker}
          currency={inv.currency}
          balance={inv.balance}
          busy={busy}
          onSubmit={async (body) => {
            setBusy(true);
            try {
              const res = await api.takePayment(inv.id, body);
              toast.push(t('money.paidDone', { amount: fmtMoney(res.payment.amount, res.payment.currency), no: res.payment.receiptNo }));
              setPaying(false);
              reload();
            } catch (err) {
              toast.push(errorText(t, err), 'error');
            } finally {
              setBusy(false);
            }
          }}
        />
      </Dialog>
    </>
  );
}
