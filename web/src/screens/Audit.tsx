import { useMemo, useState } from 'react';
import { api, type AuditEntry, type Lang } from '../api';
import { EmptyState, ErrorState, Skeleton, useAsync, useMeta } from '../components/ui';
import { Section } from '../components/bits';
import { fmtDateTime } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const DETAIL_LABEL: Record<string, { ar: string; en: string }> = {
  role: { ar: 'الدور', en: 'Role' },
  staff: { ar: 'الموظف', en: 'Staff' },
  to: { ar: 'إلى موقع', en: 'To' },
  releasedTo: { ar: 'تسليم إلى', en: 'Released to' },
  amount: { ar: 'المبلغ', en: 'Amount' },
  currency: { ar: 'العملة', en: 'Currency' },
  invoiceNo: { ar: 'الفاتورة', en: 'Invoice' },
  count: { ar: 'العدد', en: 'Count' },
  voyage: { ar: 'الرحلة', en: 'Voyage' },
  agent: { ar: 'الوكيل', en: 'Agent' },
  status: { ar: 'الحالة', en: 'Status' },
  kind: { ar: 'النوع', en: 'Kind' },
  qty: { ar: 'الكمية', en: 'Quantity' },
  unitPrice: { ar: 'سعر الوحدة', en: 'Unit price' },
  provider: { ar: 'المزوّد', en: 'Provider' },
  created: { ar: 'صفوف جديدة', en: 'Rows added' },
  skipped: { ar: 'صفوف متخطاة', en: 'Rows skipped' },
  position: { ar: 'الوظيفة', en: 'Position' },
  payBasis: { ar: 'أساس الأجر', en: 'Pay basis' },
  rate: { ar: 'السعر', en: 'Rate' },
  active: { ar: 'على الشغل', en: 'Active' },
  areaM2: { ar: 'المساحة (م²)', en: 'Area (m²)' },
  capacityM3: { ar: 'السعة (م³)', en: 'Capacity (m³)' },
  docNo: { ar: 'رقم المستند', en: 'Document no.' },
  description: { ar: 'البيان', en: 'Description' },
  volumeM3: { ar: 'الحجم (م³)', en: 'Volume (m³)' },
  filename: { ar: 'الملف', en: 'File' },
  bytes: { ar: 'حجم الملف', en: 'Size' },
  mimeType: { ar: 'نوع الملف', en: 'File type' },
  subjectType: { ar: 'على', en: 'On' },
  id: { ar: 'المعرّف', en: 'Id' },
  total: { ar: 'الإجمالي', en: 'Total' },
  receiptNo: { ar: 'الإيصال', en: 'Receipt' },
  method: { ar: 'طريقة الدفع', en: 'Method' },
  note: { ar: 'ملاحظة', en: 'Note' },
  category: { ar: 'النوع', en: 'Kind' },
  expected: { ar: 'المتوقع', en: 'Expected' },
  difference: { ar: 'الفرق', en: 'Difference' }
};

/** What changed, in words: the trail stores fields and values, and a customer
 *  reading the log should see «الموظف: عمرو حسن · إلى موقع: A-3-2», never the
 *  JSON the record happens to hold. */
const detailPhrase = (detail: Record<string, unknown> | null, lang: Lang, t: T): string => {
  if (!detail) return '';
  const parts: string[] = [];
  for (const [key, value] of Object.entries(detail)) {
    if (value === null || value === undefined || typeof value === 'object') continue;
    const label = DETAIL_LABEL[key];
    const name = label ? label[lang] : key;
    let text: string;
    if (typeof value === 'boolean') text = value ? (lang === 'ar' ? 'نعم' : 'yes') : (lang === 'ar' ? 'لا' : 'no');
    else if (key === 'role') text = t('role.' + String(value));
    else if (key === 'payBasis') text = t('people.pay.' + String(value));
    else if (key === 'method') text = t('money.method.' + String(value));
    else text = String(value);
    parts.push(name + ': ' + text);
  }
  return parts.join(' · ');
};

/** A subject is a record's name, or one of the two standing subjects the trail
 *  uses for the account and the yard itself. */
const subjectText = (subject: string, t: T): string =>
  subject === 'auth' ? t('audit.subjectAuth') : subject === 'yard' ? t('audit.subjectYard') : subject;

const ACTIONS = [
  'login_ok', 'login_failed', 'container_moved', 'container_released', 'photos_added',
  'manifest_imported', 'vessel_registered', 'vessel_status', 'vessel_service',
  'tariff_changed', 'staff_added', 'staff_updated', 'demo_reset',
  'profile_updated', 'password_changed'
];

export default function Audit({ t, lang, tick }: { t: T; lang: Lang; tick: number }) {
  const { data, error, loading, reload } = useAsync(() => api.audit(120), [tick]);
  const [q, setQ] = useState('');
  const [action, setAction] = useState('all');

  useMeta({ title: t('audit.title') + ' — ' + t('app.name'), description: t('audit.sub') });

  const entries: AuditEntry[] = useMemo(() => data?.entries ?? [], [data]);
  const shown = entries.filter((e) => {
    if (action !== 'all' && e.action !== action) return false;
    if (!q) return true;
    const hay = [e.actor, e.action, e.subject, JSON.stringify(e.detail ?? {})].join(' ').toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  if (loading && !data) return <Skeleton rows={5} variant="table" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('audit.title')}</h1>
          <p className="pg-page-sub">{t('audit.sub')}</p>
        </div>
        <span className={'pg-chip ' + (data.chain.ok ? 'pg-chip-checked' : 'pg-chip-rejected')}>
          {data.chain.ok ? t('audit.chainOk', { n: data.chain.count }) : t('audit.chainBroken', { seq: data.chain.brokenAt ?? 0 })}
        </span>
      </div>

      <Section title={t('audit.title')}>
        <div className="pg-toolbar">
          <div className="pg-search">
            <input className="pg-input" type="search" placeholder={t('common.search')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="pg-input pg-input-narrow" value={action} onChange={(e) => setAction(e.target.value)} aria-label={t('audit.what')}>
            <option value="all">{t('common.all')}</option>
            {ACTIONS.map((a) => <option key={a} value={a}>{t('audit.action.' + a)}</option>)}
          </select>
        </div>

        {shown.length === 0 ? <EmptyState title={t('audit.empty')} /> : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">{t('audit.when')}</th>
                  <th scope="col">{t('audit.who')}</th>
                  <th scope="col">{t('audit.what')}</th>
                  <th scope="col">{t('audit.subject')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.seq}>
                    <td className="pg-num pg-muted">{e.seq}</td>
                    <td className="pg-num">{fmtDateTime(e.at, lang)}</td>
                    <td>{e.actorName ? e.actorName[lang] : e.actor.replace(/@.*$/, '')}</td>
                    <td>{t('audit.action.' + e.action) === 'audit.action.' + e.action ? e.action : t('audit.action.' + e.action)}</td>
                    <td>
                      <span className="pg-mono">{subjectText(e.subject, t)}</span>
                      {detailPhrase(e.detail, lang, t) !== '' && (
                        <span className="pg-cell-sub pg-break">{detailPhrase(e.detail, lang, t)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </>
  );
}
