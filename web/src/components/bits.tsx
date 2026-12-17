// Small pieces every screen shares: a card with a heading, a headline number, a
// labelled field, and the chip that names a container's state.
import type { ReactNode } from 'react';
import {
  AlertTriangle, Anchor, BarChart3, Boxes, CalendarClock, Coins, Container, DoorOpen, FileText,
  Gauge as GaugeIcon, Layers, LayoutGrid, MapPin, Package, Percent, Receipt, Ship, ShieldCheck,
  Timer, TrendingUp, Truck, Users, Wallet, Warehouse as WarehouseIcon, Wrench
} from 'lucide-react';
import type { ContainerStatus, Lang } from '../api';
import { STATUS_ICONS } from './icons';

// One small icon per idea, chosen from the words the card or the number already
// carries: the same words always get the same icon, so the eye learns the map.
const ICON_WORDS: Array<[RegExp, typeof Boxes]> = [
  [/containers|حاويات|حاوية|boxes|صناديق/i, Container],
  [/yard|ساحة|block|بلوك/i, LayoutGrid],
  [/vessel|ship|مركب|سفينة|berth|رصيف/i, Ship],
  [/gate|بوابة/i, DoorOpen],
  [/warehouse|مخزن|مستودع/i, WarehouseIcon],
  [/people|person|staff|فريق|أشخاص|موظف/i, Users],
  [/report|تقرير|kpi|مؤشر/i, BarChart3],
  [/revenue|money|إيراد|فلوس|ج.م|دولار/i, Coins],
  [/invoice|فاتورة/i, Receipt],
  [/storage|تخزين|dwell|مكوث|مدة/i, Timer],
  [/free|مجان|مجاني/i, CalendarClock],
  [/alert|تنبيه|overdue|متأخر|warn/i, AlertTriangle],
  [/occup|إشغال|utilis|استخدام|percent|%|نسبة/i, Percent],
  [/move|حركة|حركات/i, Truck],
  [/weight|وزن|kg|طن/i, Package],
  [/tariff|تعريفة|سعر|price/i, Wallet],
  [/audit|سجل|تدقيق/i, ShieldCheck],
  [/position|وظيفة|وظائف/i, Users],
  [/location|موقع|zone|منطقة/i, MapPin],
  [/trend|اتجاه|نمو/i, TrendingUp],
  [/maintenance|صيانة|repair|إصلاح/i, Wrench],
  [/capacity|سعة/i, Layers],
  [/document|مستند|ملف|file/i, FileText],
  [/anchor|رباط|mooring/i, Anchor],
  [/gauge|أداء|performance/i, GaugeIcon]
];

export function iconFor(text: string): ReactNode {
  for (const [pattern, Icon] of ICON_WORDS) if (pattern.test(text)) return <Icon size={15} strokeWidth={2} aria-hidden />;
  return <Boxes size={15} strokeWidth={2} aria-hidden />;
}
import { fmtMoney, fmtNum } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

export function Section({ title, sub, action, children, id, icon }: { title: string; sub?: string; action?: ReactNode; children: ReactNode; id?: string; icon?: ReactNode }) {
  return (
    <section className="pg-card" id={id}>
      <div className="pg-card-head">
        <div className="pg-card-heading">
          <span className="pg-card-icon" aria-hidden>{icon ?? iconFor(title)}</span>
          <div>
            <h2 className="pg-card-title">{title}</h2>
            {sub ? <p className="pg-cell-sub">{sub}</p> : null}
          </div>
        </div>
        {action}
      </div>
      <div className="pg-card-body">{children}</div>
    </section>
  );
}

export function Kpi({ label, value, unit, tone, hint, icon }: { label: string; value: string | number; unit?: string; tone?: 'warn' | 'ok'; hint?: string; icon?: ReactNode }) {
  return (
    <div className={'pg-kpi' + (tone === 'warn' ? ' pg-kpi-warn' : '')}>
      <div className="pg-kpi-label"><span className="pg-kpi-icon" aria-hidden>{icon ?? iconFor(label)}</span>{label}</div>
      <div className="pg-kpi-value">
        {typeof value === 'number' ? fmtNum(value) : value}
        {unit ? <span className="pg-kpi-unit">{unit}</span> : null}
      </div>
      {hint ? <div className="pg-kpi-label">{hint}</div> : null}
    </div>
  );
}

export function MoneyKpi({ label, amount, currency, hint, icon }: { label: string; amount: number; currency: 'USD' | 'EGP'; hint?: string; icon?: ReactNode }) {
  return (
    <div className="pg-kpi">
      <div className="pg-kpi-label"><span className="pg-kpi-icon" aria-hidden>{icon ?? iconFor(label)}</span>{label}</div>
      <div className="pg-kpi-value pg-kpi-money">{fmtMoney(amount, currency)}</div>
      {hint ? <div className="pg-kpi-label">{hint}</div> : null}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="pg-field">
      <span className="pg-label">{label}</span>
      {children}
      {hint ? <span className="pg-hint">{hint}</span> : null}
    </label>
  );
}

export function StatusChip({ status, t }: { status: ContainerStatus; t: T }) {
  const Icon = STATUS_ICONS[status];
  return (
    <span className={'pg-chip pg-chip-' + status}>
      {Icon ? <Icon className="pg-icon" size={12} strokeWidth={2.2} aria-hidden="true" /> : null}
      {t('status.' + status)}
    </span>
  );
}

export function Slot({ position, t }: { position: { block: string; row: number; tier: number } | null; t: T }) {
  if (!position) return <span className="pg-muted">{t('box.notPlaced')}</span>;
  return <span className="pg-mono">{position.block}-{position.row}-{position.tier}</span>;
}

export function Money({ amount, currency }: { amount: number; currency: 'USD' | 'EGP' }) {
  return <span className="pg-num pg-strong">{fmtMoney(amount, currency)}</span>;
}

/** A step header for the flows that run in order, such as the gate. */
export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="pg-steps">
      {steps.map((label, i) => (
        <li key={label} className={i < current ? 'is-done' : i === current ? 'is-now' : ''}>
          <span className="pg-step-no">{i + 1}</span>
          <span className="pg-step-label">{label}</span>
        </li>
      ))}
    </ol>
  );
}

export function langName(lang: Lang) {
  return lang === 'ar' ? 'العربية' : 'English';
}
