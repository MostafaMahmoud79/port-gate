import { api, type Dashboard as DashboardData, type Lang } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta } from '../components/ui';
import { Kpi, MoneyKpi, Section, Slot, StatusChip } from '../components/bits';
import { OccupancyBars, TrendChart } from '../components/Charts';
import { fmtDateTime, fmtMoney, fmtNum } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Dashboard({ t, lang, tick, onOpen, onOpenAttention }: {
  t: T; lang: Lang; tick: number; onOpen: (id: string) => void; onOpenAttention: () => void;
}) {
  const { data, error, loading, reload } = useAsync<DashboardData>(() => api.dashboard(), [tick]);
  const attention = useAsync(() => api.alerts(), [tick]);
  const attentionCount = attention.data?.alerts.length ?? 0;
  useMeta({ title: t('dash.title') + ' — ' + t('app.name'), description: t('dash.sub') });

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  const usedPct = data.yard.capacityTeu ? Math.round((data.yard.usedTeu / data.yard.capacityTeu) * 100) : 0;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('dash.title')}</h1>
          <p className="pg-page-sub">{t('dash.sub')}</p>
        </div>
        <button className="pg-btn pg-btn-sm" onClick={reload}>{t('common.refresh')}</button>
      </div>

      <button type="button" className="pg-attention-bar" onClick={onOpenAttention}>
        <span className="pg-attention-label">{t('attention.title')}</span>
        <span className="pg-attention-count pg-num">{attentionCount}</span>
        <span className="pg-attention-hint">{attentionCount > 0 ? t('attention.barHint') : t('attention.clearHint')}</span>
      </button>

      <div className="pg-kpis">
        <Kpi label={t('dash.inYard')} value={data.containers.inYard + data.containers.pending} hint={t('dash.onQuay') + ' ' + fmtNum(data.containers.onQuay)} />
        <Kpi label={t('dash.pastFree')} value={data.alerts.overdue} tone="warn" hint={t('alerts.freeEnding') + ' ' + fmtNum(data.alerts.freeEnding)} />
        <MoneyKpi label={t('dash.monthRevenue')} amount={data.month.revenue} currency={data.money.currency} hint={t('dash.accruing') + ' ' + fmtMoney(data.money.accruingToday, data.money.currency)} />
        <Kpi label={t('dash.todayMoves')} value={data.today.moves} hint={t('reports.gateOuts') + ' ' + fmtNum(data.today.gateOuts)} />
      </div>

      <div className="pg-dash-grid">
        <Section title={t('dash.trend')} sub={t('dash.trendSub')}>
          <TrendChart data={data.trend} lang={lang} currency={data.money.currency} />
        </Section>

        <Section title={t('wh.occupancy')} sub={t('dash.occupancyHint', { used: fmtNum(data.yard.usedTeu), capacity: fmtNum(data.yard.capacityTeu) })}>
          <OccupancyBars blocks={data.yard.blocks} />
          <div className="pg-inline-bar" aria-hidden="true">
            <span className="pg-inline-bar-fill" style={{ width: usedPct + '%' }} />
          </div>
          <p className="pg-hint">{t('reports.accrued')}: {fmtMoney(data.money.accruedTotal, data.money.currency)}</p>
        </Section>
      </div>

      <Section
        title={t('dash.expiring')}
        sub={t('dash.expiringHint')}
        action={<span className="pg-chip pg-chip-pending">{data.expiring.length}</span>}
      >
        {data.expiring.length === 0 ? (
          <p className="pg-hint">{t('common.empty')}</p>
        ) : (
          <ul className="pg-rows">
            {data.expiring.map((c) => (
              <li key={c.id}>
                <button type="button" className="pg-row-btn" onClick={() => onOpen(c.id)}>
                  <span className="pg-mono pg-strong">{c.number}</span>
                  <span className="pg-muted">{c.size}ft · {c.line[lang]}</span>
                  <Slot position={c.position} t={t} />
                  <span className={c.daysLeft < 0 ? 'pg-no' : 'pg-ok'}>
                    {c.daysLeft < 0 ? t('containers.over', { n: Math.abs(c.daysLeft) }) : t('containers.left', { n: c.daysLeft })}
                  </span>
                  <span className="pg-num">{fmtMoney(c.amount, c.currency)}</span>
                  <StatusChip status={c.status} t={t} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('wh.title')} sub={t('wh.sub')}>
        <div className="pg-kpis pg-kpis-3">
          <Kpi label={t('wh.count')} value={data.warehouses.count} />
          <Kpi label={t('wh.used')} value={data.warehouses.used} unit="m³" hint={t('wh.capacity') + ' ' + fmtNum(data.warehouses.capacity) + ' m³'} />
          <Kpi label={t('wh.occupancy')} value={data.warehouses.percent} unit="%" tone={data.warehouses.percent > 85 ? 'warn' : 'ok'} hint={t('wh.free') + ' ' + fmtNum(data.warehouses.free) + ' m³'} />
        </div>
      </Section>

      <div className="pg-dash-grid">
        <Section title={t('dash.topCustomers')}>
          {data.topCustomers.length === 0 ? <p className="pg-hint">{t('common.empty')}</p> : (
            <ul className="pg-rows">
              {data.topCustomers.map((c) => (
                <li key={c.name.ar}>
                  <div className="pg-row-btn pg-row-static">
                    <span className="pg-strong">{c.name[lang]}</span>
                    <span className="pg-muted">{c.containers} {t('nav.containers')}</span>
                    <span className="pg-num pg-strong">{fmtMoney(c.amount, data.money.currency)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={t('dash.byPosition')}>
          {data.today.byPosition.length === 0 ? <p className="pg-hint">{t('common.empty')}</p> : (
            <ul className="pg-rows">
              {data.today.byPosition.slice(0, 8).map((p) => (
                <li key={p.position}>
                  <div className="pg-row-btn pg-row-static">
                    <span>{t('position.' + p.position) === 'position.' + p.position ? p.position : t('position.' + p.position)}</span>
                    <span className="pg-num pg-strong">{p.moves}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title={t('dash.vessels')} sub={t('vessels.sub')}>
        <div className="pg-kpis pg-kpis-3">
          <Kpi label={t('dash.alongside')} value={data.vessels.alongside} />
          <Kpi label={t('dash.expected')} value={data.vessels.expected} />
          <MoneyKpi label={t('dash.average')} amount={data.money.averagePerBox} currency={data.money.currency} />
        </div>
        <p className="pg-hint">{fmtDateTime(data.generatedAt, lang)}</p>
      </Section>
    </>
  );
}
