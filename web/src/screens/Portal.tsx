import { useState } from 'react';
import { api, type Lang, type PortalAccount, type PortalParty } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta } from '../components/ui';
import { Kpi, Section } from '../components/bits';
import { fmtDate, fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const STATUS_LABEL = (s: string) => 'status.' + s;

/** The portal: what a customer or a line sees of their own boxes — what they hold,
 *  how long it has been there, and what it comes to. Read-only by design: the yard
 *  keeps the money steps, the customer reads them. */
export default function Portal({ t, lang, tick, onBack, onOpenContainer }: {
  t: T;
  lang: Lang;
  tick: number;
  onBack: () => void;
  onOpenContainer: (id: string) => void;
}) {
  const [kind, setKind] = useState<'customer' | 'line'>('customer');
  const [open, setOpen] = useState<{ kind: 'customer' | 'line'; key: string } | null>(null);
  const list = useAsync(() => api.portal(), [tick]);
  const account = useAsync(
    () => (open ? api.portalAccount(open.kind, open.key) : Promise.resolve(null)),
    [open?.kind, open?.key, tick]
  );

  useMeta({ title: t('portal.title') + ' — ' + t('app.name'), description: t('portal.sub') });

  if (open) {
    const a: PortalAccount | null = account.data ?? null;
    return (
      <>
        <div className="pg-page-head">
          <div>
            <button type="button" className="pg-link-btn" onClick={() => setOpen(null)}>← {t('portal.back')}</button>
            <h1 className="pg-page-title">{a ? (lang === 'ar' ? a.account.nameAr : a.account.nameEn) : t('portal.title')}</h1>
            <p className="pg-page-sub">{t('portal.accountSub')}</p>
          </div>
        </div>
        {account.loading && !a ? <Skeleton rows={3} variant="cards" /> : null}
        {account.error ? <ErrorState message={t('common.error')} onRetry={account.reload} retryLabel={t('common.retry')} /> : null}
        {a && (
          <>
            <div className="pg-kpis">
              <Kpi label={t('portal.containers')} value={String(a.totals.containers)} />
              <Kpi label={t('portal.due')} value={fmtMoney(a.totals.due, a.totals.currency)} tone={a.totals.due > 0 ? 'warn' : undefined} />
              <Kpi label={t('portal.billed')} value={fmtMoney(a.totals.billed, a.totals.currency)} />
              <Kpi label={t('portal.outstanding')} value={fmtMoney(a.totals.outstanding, a.totals.currency)} tone={a.totals.outstanding > 0 ? 'warn' : undefined} />
            </div>

            <Section title={t('portal.theirBoxes')} sub={t('portal.theirBoxesSub')}>
              <ul className="pg-rows">
                {a.containers.map((c) => (
                  <li key={c.id} className="pg-money-item">
                    <div className="pg-money-body">
                      <div className="pg-money-top">
                        <button type="button" className="pg-link-btn pg-mono pg-strong" onClick={() => onOpenContainer(c.id)}>{c.number}</button>
                        <span className="pg-chip pg-chip-checked_in">{t(STATUS_LABEL(c.status))}</span>
                        <span className="pg-num pg-strong pg-money-total">{fmtMoney(c.due, c.currency)}</span>
                      </div>
                      <div className="pg-money-line pg-muted">
                        <span>{c.size}ft · {c.isoType}</span>
                        <span>{t('portal.days', { n: c.days })}</span>
                        {c.freeDays > 0 && <span>{t('portal.free', { n: c.freeDays })}</span>}
                        <span className="pg-num">{fmtDate(c.dischargedAt, lang)}</span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>

            <Section title={t('portal.theirInvoices')} sub={t('portal.theirInvoicesSub')}>
              {a.invoices.length === 0 ? (
                <p className="pg-hint">{t('portal.noInvoices')}</p>
              ) : (
                <ul className="pg-rows">
                  {a.invoices.map((i) => (
                    <li key={i.id} className="pg-money-item">
                      <div className="pg-money-body">
                        <div className="pg-money-top">
                          <span className="pg-mono pg-strong">{i.no}</span>
                          <span className={'pg-chip ' + (i.balance > 0 ? 'pg-chip-warn' : 'pg-chip-checked')}>{t('money.status.' + i.status)}</span>
                          <span className="pg-num pg-strong pg-money-total">{fmtMoney(i.total, i.currency)}</span>
                        </div>
                        <div className="pg-money-line pg-muted">
                          <span>{t('portal.paid')}: {fmtMoney(i.paid, i.currency)}</span>
                          <span>{t('portal.balance')}: {fmtMoney(i.balance, i.currency)}</span>
                          <span className="pg-num">{fmtDate(i.issuedAt, lang)}</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </>
        )}
      </>
    );
  }

  if (list.loading && !list.data) return <Skeleton rows={4} variant="cards" />;
  if (list.error || !list.data) return <ErrorState message={t('common.error')} onRetry={list.reload} retryLabel={t('common.retry')} />;

  const parties: PortalParty[] = kind === 'customer' ? list.data.customers : list.data.lines;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <button type="button" className="pg-link-btn" onClick={onBack}>← {t('money.backToMoney')}</button>
          <h1 className="pg-page-title">{t('portal.title')}</h1>
          <p className="pg-page-sub">{t('portal.sub')}</p>
        </div>
      </div>

      <div className="pg-inline-actions pg-inline-actions-start">
        <button type="button" className={'pg-btn pg-btn-sm' + (kind === 'customer' ? ' pg-btn-primary' : '')} onClick={() => setKind('customer')}>{t('portal.customers')}</button>
        <button type="button" className={'pg-btn pg-btn-sm' + (kind === 'line' ? ' pg-btn-primary' : '')} onClick={() => setKind('line')}>{t('portal.lines')}</button>
      </div>

      <Section title={kind === 'customer' ? t('portal.customers') : t('portal.lines')} sub={t('portal.listSub')}>
        {parties.length === 0 ? (
          <p className="pg-hint">{t('portal.none')}</p>
        ) : (
          <ul className="pg-rows">
            {parties.map((p) => (
              <li key={p.key} className="pg-money-item">
                <div className="pg-money-body">
                  <div className="pg-money-top">
                    <button type="button" className="pg-link-btn pg-strong" onClick={() => setOpen({ kind: p.kind, key: p.nameAr })}>
                      {lang === 'ar' ? p.nameAr : p.nameEn}
                    </button>
                    <span className="pg-num pg-strong pg-money-total">{fmtMoney(p.due, list.data?.currency ?? 'EGP')}</span>
                  </div>
                  <div className="pg-money-line pg-muted">
                    <span>{t('portal.boxCount', { n: p.containers })}</span>
                    <span>{t('portal.inYard', { n: p.inYard })}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
