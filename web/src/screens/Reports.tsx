import { api, type Lang, type Reports as ReportsData } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import { Kpi, MoneyKpi, Section, Slot } from '../components/bits';
import { OccupancyBars } from '../components/Charts';
import { fmtMoney, fmtNum } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Reports({ t, lang, tick, onOpen }: {
  t: T; lang: Lang; tick: number; onOpen: (id: string) => void;
}) {
  const { data, error, loading, reload } = useAsync<ReportsData>(() => api.reports(), [tick]);
  const toast = useToast();
  useMeta({ title: t('reports.title') + ' — ' + t('app.name'), description: t('reports.sub') });

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  const exportExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const idle = [['الحاوية', 'المقاس', 'الخط', 'العميل', 'المكان', 'أيام', 'المستحق'],
        ...data.idle.map((c) => [c.number, c.size, c.line.ar, c.customer.ar, c.position ? c.position.block + '-' + c.position.row + '-' + c.position.tier : '', c.days, c.amount])];
      const overdue = [['الحاوية', 'العميل', 'باقي/متأخر', 'المستحق'],
        ...data.overdue.map((c) => [c.number, c.customer.ar, c.daysLeft, c.amount])];
      const productivity = [['الاسم', 'الوظيفة', 'طريقة الأجر', 'الأجر', 'حركات النهاردة', 'مستحق النهاردة'],
        ...data.productivity.map((p) => [p.name.ar, p.position, p.payBasis, p.rate, p.moves, p.pay])];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(idle), 'راكدة');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(overdue), 'متأخرة');
      const warehouses = [['المخزن', 'الموقع', 'السعة', 'المستخدم', 'الفاضي', 'الإشغال'],
        ...data.warehouses.map((w) => [w.name.ar, w.zone.ar, w.capacity, w.used, w.free, w.percent + '%'])];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(productivity), 'إنتاجية');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(warehouses), 'مخازن');
      XLSX.writeFile(wb, 'saha-reports-' + new Date().toISOString().slice(0, 10) + '.xlsx');
    } catch {
      toast.push(t('common.failed'), 'error');
    }
  };

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('reports.title')}</h1>
          <p className="pg-page-sub">{t('reports.sub')}</p>
        </div>
        <button type="button" className="pg-btn pg-btn-sm" onClick={() => void exportExcel()}>{t('common.export')}</button>
      </div>

      <div className="pg-kpis">
        <Kpi label={t('dash.todayMoves')} value={data.totals.moves} />
        <Kpi label={t('reports.gateOuts')} value={data.totals.gateOuts} />
        <Kpi label={t('reports.idle')} value={data.idle.length} tone="warn" />
        <MoneyKpi label={t('reports.accrued')} amount={data.totals.accrued} currency={data.totals.currency} />
      </div>

      <Section title={t('reports.occupancy')}>
        <OccupancyBars blocks={data.occupancy} />
      </Section>

      <Section title={t('reports.overdue')} sub={t('reports.overdueSub')}>
        {data.overdue.length === 0 ? <p className="pg-hint">{t('common.empty')}</p> : (
          <ul className="pg-rows">
            {data.overdue.map((c) => (
              <li key={c.id}>
                <button type="button" className="pg-row-btn" onClick={() => onOpen(c.id)}>
                  <span className="pg-mono pg-strong">{c.number}</span>
                  <span className="pg-muted">{c.customer[lang]}</span>
                  <Slot position={c.position} t={t} />
                  <span className="pg-no">{t('containers.over', { n: Math.abs(c.daysLeft) })}</span>
                  <span className="pg-num">{fmtMoney(c.amount, c.currency)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('wh.title')} sub={t('wh.sub')}>
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th scope="col">{t('wh.title')}</th>
                <th scope="col">{t('wh.zone')}</th>
                <th scope="col">{t('wh.used')}</th>
                <th scope="col">{t('wh.free')}</th>
                <th scope="col">{t('wh.occupancy')}</th>
              </tr>
            </thead>
            <tbody>
              {data.warehouses.map((w) => (
                <tr key={w.id}>
                  <td className="pg-strong">{w.name[lang]}</td>
                  <td>{w.zone[lang]}</td>
                  <td className="pg-num">{fmtNum(w.used)} m³</td>
                  <td className="pg-num">{fmtNum(w.free)} m³</td>
                  <td className="pg-num">{w.percent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title={t('reports.idle')} sub={t('reports.idleSub')}>
        {data.idle.length === 0 ? <p className="pg-hint">{t('common.empty')}</p> : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">{t('containers.number')}</th>
                  <th scope="col">{t('containers.customer')}</th>
                  <th scope="col">{t('containers.position')}</th>
                  <th scope="col">{t('containers.days')}</th>
                  <th scope="col">{t('containers.amount')}</th>
                </tr>
              </thead>
              <tbody>
                {data.idle.map((c) => (
                  <tr key={c.id}>
                    <td><button type="button" className="pg-link-btn pg-mono" onClick={() => onOpen(c.id)}>{c.number}</button></td>
                    <td>{c.customer[lang]}</td>
                    <td><Slot position={c.position} t={t} /></td>
                    <td className="pg-num">{c.days}</td>
                    <td className="pg-num">{fmtMoney(c.amount, c.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={t('reports.productivity')} sub={t('reports.productivitySub')}>
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th scope="col">{t('profile.nameAr')}</th>
                <th scope="col">{t('people.position')}</th>
                <th scope="col">{t('people.pay')}</th>
                <th scope="col">{t('people.today')}</th>
                <th scope="col">{t('people.payToday')}</th>
              </tr>
            </thead>
            <tbody>
              {data.productivity.map((p) => (
                <tr key={p.staffId}>
                  <td className="pg-strong">{p.name[lang]}</td>
                  <td>{t('position.' + p.position)}</td>
                  <td>{t('pay.' + p.payBasis)}</td>
                  <td className="pg-num">{fmtNum(p.moves)}</td>
                  <td className="pg-num">{fmtMoney(p.pay, 'EGP')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
