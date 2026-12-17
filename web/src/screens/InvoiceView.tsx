import { api, type Lang } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta } from '../components/ui';
import { fmtDate, fmtDateTime, fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

/** The customer's invoice, laid out to print: Arabic, day by day, with the
 *  free days named so nobody has to ask how the total was reached. */
export default function InvoiceView({ t, lang, id, onBack }: { t: T; lang: Lang; id: string; onBack: () => void }) {
  const { data, error, loading, reload } = useAsync(() => api.container(id), [id]);
  useMeta({ title: t('invoice.title') + ' — ' + t('app.name'), description: t('box.invoiceSub') });

  if (loading && !data) return <Skeleton rows={5} variant="detail" />;
  if (error || !data) return <ErrorState message={t('box.notFound')} onRetry={reload} retryLabel={t('common.retry')} />;

  const c = data.container;
  const inv = c.invoice;

  return (
    <>
      <div className="pg-page-head pg-no-print">
        <div>
          <button type="button" className="pg-link-btn" onClick={onBack}>← {t('common.back')}</button>
          <h1 className="pg-page-title">{t('invoice.title')}</h1>
          <p className="pg-page-sub">{t('invoice.printHint')}</p>
        </div>
        <button type="button" className="pg-btn pg-btn-primary pg-btn-sm" onClick={() => window.print()}>{t('common.print')}</button>
      </div>

      <article className="pg-inv">
        <header className="pg-inv-head">
          <div>
            <div className="pg-inv-yard">{c.tariff.yardName[lang]}</div>
            <div className="pg-inv-sub">{t('invoice.issued', { yard: c.tariff.yardName[lang] })}</div>
          </div>
          <div className="pg-inv-meta">
            <div><span>{t('invoice.no')}</span><strong className="pg-mono">{inv.no}</strong></div>
            <div><span>{t('invoice.date')}</span><strong className="pg-num">{fmtDate(inv.issuedAt, lang)}</strong></div>
          </div>
        </header>

        <section className="pg-inv-parties">
          <div><span>{t('invoice.to')}</span><strong>{c.customer[lang]}</strong></div>
          <div><span>{t('invoice.reference')}</span><strong className="pg-mono">{c.number}</strong></div>
          <div><span>{t('containers.vessel')}</span><strong>{c.vessel ? c.vessel.name : '—'}</strong></div>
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
            {inv.lines.length === 0 ? (
              <tr><td colSpan={5} className="pg-inv-empty">{t('invoice.freeNote', { n: c.charge.freeDays })}</td></tr>
            ) : inv.lines.map((line) => (
              <tr key={line.date + line.label.ar}>
                <td>{line.label[lang]}</td>
                <td className="pg-num">{line.date}</td>
                <td className="pg-num">{line.qty}</td>
                <td className="pg-num">{fmtMoney(line.rate, inv.currency)}</td>
                <td className="pg-num">{fmtMoney(line.amount, inv.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={4}>{t('invoice.subtotal')}</th>
              <td className="pg-num pg-strong">{fmtMoney(inv.total, inv.currency)}</td>
            </tr>
          </tfoot>
        </table>

        <footer className="pg-inv-foot">
          <p>{t('invoice.freeNote', { n: c.charge.freeDays })}</p>
          <p>
            {t('box.discharged')}: {fmtDate(c.dischargedAt, lang)}
            {' · '}
            {c.gateOutAt ? t('box.gateOut') + ': ' + fmtDate(c.gateOutAt, lang) : t('box.running')}
          </p>
          <p className="pg-hint">{fmtDateTime(inv.issuedAt, lang)}</p>
        </footer>
      </article>
    </>
  );
}
