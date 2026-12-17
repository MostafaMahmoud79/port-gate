// Charts with a real charting library, animated on arrival and on change:
// Chart.js is small enough for a phone and draws on a canvas, so a month of
// moves costs one element instead of a hundred nodes. A visitor who asked for
// reduced motion gets the same numbers with the animation off.
import { useEffect, useRef } from 'react';
import {
  ArcElement, BarController, BarElement, CategoryScale, Chart, DoughnutController, Filler,
  Legend, LineController, LineElement, LinearScale, PointElement, Tooltip
} from 'chart.js';
import type { Lang } from '../api';
import { fmtDayShort, fmtMoney, fmtNum } from '../i18n';

Chart.register(
  BarController, LineController, DoughnutController, BarElement, LineElement, PointElement,
  ArcElement, CategoryScale, LinearScale, Filler, Tooltip, Legend
);

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const ink = () => (getComputedStyle(document.documentElement).getPropertyValue('--muted') || '#8899a6').trim();
const line = () => (getComputedStyle(document.documentElement).getPropertyValue('--line') || '#2a3441').trim();

function useChart<T extends Chart>(build: (canvas: HTMLCanvasElement) => T, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const chart = useRef<T | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    chart.current = build(canvas);
    return () => { chart.current?.destroy(); chart.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

export type TrendPoint = { date: string; moves: number; gateOuts: number; revenue: number };

/** Moves as bars, the money as a line over the same days. */
export function TrendChart({ data, lang, currency, height = 190 }: { data: TrendPoint[]; lang: Lang; currency: 'USD' | 'EGP'; height?: number }) {
  const ref = useChart<Chart>((canvas) => new Chart(canvas, {
    data: {
      labels: data.map((d) => fmtDayShort(d.date, lang)),
      datasets: [
        {
          type: 'bar' as const,
          label: lang === 'ar' ? 'حركات' : 'Moves',
          data: data.map((d) => d.moves),
          backgroundColor: 'rgba(56, 189, 178, 0.55)',
          hoverBackgroundColor: 'rgba(56, 189, 178, 0.85)',
          borderRadius: 4,
          borderSkipped: false,
          yAxisID: 'moves',
          order: 2
        },
        {
          type: 'line' as const,
          label: lang === 'ar' ? 'إيراد' : 'Revenue',
          data: data.map((d) => d.revenue),
          borderColor: 'rgba(240, 173, 78, 0.95)',
          backgroundColor: 'rgba(240, 173, 78, 0.12)',
          fill: true,
          tension: 0.35,
          pointRadius: 0,
          pointHoverRadius: 4,
          borderWidth: 2,
          yAxisID: 'money',
          order: 1
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reduced() ? false : { duration: 700, easing: 'easeOutQuart' },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: true,
          position: 'bottom',
          labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'circle', color: ink(), font: { size: 11 } }
        },
        tooltip: {
          backgroundColor: 'rgba(12, 18, 24, 0.92)',
          titleFont: { size: 11 },
          bodyFont: { size: 12 },
          padding: 10,
          cornerRadius: 8,
          callbacks: {
            label: (item) => item.dataset.yAxisID === 'money'
              ? fmtMoney(Number(item.raw), currency)
              : fmtNum(Number(item.raw)) + ' ' + (lang === 'ar' ? 'حركة' : 'moves')
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: ink(), font: { size: 10 }, maxRotation: 0, autoSkipPadding: 14 } },
        moves: {
          position: 'left', beginAtZero: true,
          grid: { color: line(), drawTicks: false },
          ticks: { color: ink(), font: { size: 10 }, maxTicksLimit: 4, precision: 0 },
          border: { display: false }
        },
        money: {
          position: 'right', beginAtZero: true,
          grid: { display: false },
          ticks: { color: ink(), font: { size: 10 }, maxTicksLimit: 4, callback: (v) => fmtMoney(Number(v), currency) },
          border: { display: false }
        }
      }
    }
  }), [data, lang, currency]);

  return <div className="pg-chart" style={{ height }}><canvas ref={ref} role="img" aria-label={(lang === 'ar' ? 'الحركات والإيراد، ' : 'Moves and revenue, ') + data.length + (lang === 'ar' ? ' يوم' : ' days')} /></div>;
}

/** One number against a total: a ring that fills when it comes into view. */
export function Gauge({ value, max, label, unit }: { value: number; max: number; label: string; unit?: string }) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const ref = useChart<Chart>((canvas) => new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: [label],
      datasets: [{
        data: [Math.round(pct * 100), Math.max(0, 100 - Math.round(pct * 100))],
        backgroundColor: ['rgba(56, 189, 178, 0.9)', 'rgba(120, 140, 160, 0.18)'],
        borderWidth: 0,
        circumference: 360,
        rotation: -90
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '74%',
      animation: reduced() ? false : { duration: 900, easing: 'easeOutQuart' },
      plugins: { legend: { display: false }, tooltip: { enabled: false } }
    }
  }), [value, max, label]);

  return (
    <div className="pg-gauge">
      <div className="pg-gauge-canvas"><canvas ref={ref} role="img" aria-label={label + ' ' + Math.round(pct * 100) + '%'} /></div>
      <div className="pg-gauge-text">
        <strong>{Math.round(pct * 100)}%</strong>
        <span>{label}</span>
        {unit ? <em>{unit}</em> : null}
      </div>
    </div>
  );
}

/** How full each block is, as bars that grow in. */
export function OccupancyBars({ blocks, lang }: { blocks: { block: string; used: number; slots: number; percent: number }[]; lang?: Lang }) {
  const ref = useChart<Chart>((canvas) => new Chart(canvas, {
    type: 'bar',
    data: {
      labels: blocks.map((b) => b.block),
      datasets: [{
        label: lang === 'ar' ? 'مستخدم' : 'Used',
        data: blocks.map((b) => b.percent),
        backgroundColor: blocks.map((b) => (b.percent > 85 ? 'rgba(226, 108, 94, 0.8)' : b.percent > 60 ? 'rgba(240, 173, 78, 0.8)' : 'rgba(56, 189, 178, 0.8)')),
        borderRadius: 4,
        borderSkipped: false
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: reduced() ? false : { duration: 800, easing: 'easeOutQuart' },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(12, 18, 24, 0.92)', padding: 10, cornerRadius: 8,
          callbacks: {
            label: (item) => {
              const b = blocks[item.dataIndex];
              return b ? b.used + '/' + b.slots + ' · ' + Math.round(b.percent) + '%' : '';
            }
          }
        }
      },
      scales: {
        x: { beginAtZero: true, max: 100, grid: { color: line(), drawTicks: false }, ticks: { color: ink(), font: { size: 10 }, callback: (v) => v + '%' }, border: { display: false } },
        y: { grid: { display: false }, ticks: { color: ink(), font: { size: 11 } }, border: { display: false } }
      }
    }
  }), [blocks, lang]);

  return <div className="pg-occ" style={{ height: Math.max(120, blocks.length * 34) }}><canvas ref={ref} role="img" aria-label={lang === 'ar' ? 'إشغال البلوكات' : 'Block occupancy'} /></div>;
}

/** A single number as a ring, for the report header. */
export function MiniRing({ value, max, label }: { value: number; max: number; label: string }) {
  return <Gauge value={value} max={max} label={label} />;
}

/** A number that is a share of something, as a bar with the value beside it. */
export function Progress({ value, max, label, icon, tone, unit, hint, valueLabel }: {
  value: number; max: number; label: string; icon?: React.ReactNode;
  tone?: 'ok' | 'warn' | 'over'; unit?: string; hint?: string;
  /** What the reader should see for the pair, when the bar's scale is not the
   *  thing being counted (money, for one): the bar keeps its 0-100 geometry,
   *  the line above it shows the real quantities and the share. */
  valueLabel?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  // red is a state, not a full bar: only an explicit overdue or over-limit case.
  const colour = tone === 'over' ? 'is-over' : tone === 'warn' || pct >= 85 ? 'is-warn' : '';
  return (
    <div className="pg-prog">
      <div className="pg-prog-head">
        <span className="pg-prog-label">{icon ? <span className="pg-kpi-icon" aria-hidden>{icon}</span> : null}{label}</span>
        <span className="pg-prog-value" dir="ltr">
          <bdi className="pg-num">
            {valueLabel ?? (fmtNum(Math.round(value * 10) / 10) + ' / ' + fmtNum(Math.round(max * 10) / 10))}
          </bdi>
          {unit ? <bdi className="pg-prog-unit">{unit}</bdi> : null}
          <bdi className="pg-num pg-prog-pct">· {Math.round(pct)}%</bdi>
        </span>
      </div>
      <div className={'pg-prog-track ' + colour} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <span className="pg-prog-fill" style={{ width: Math.max(2, pct) + '%' }} />
      </div>
      {hint ? <div className="pg-prog-hint">{hint}</div> : null}
    </div>
  );
}

/** The money a box has run up, day by day: free days at zero, then a rising line. */
export function StorageChart({ lines, currency, lang, height = 170 }: {
  lines: { day: number; date: string; free: boolean; amount: number }[];
  currency: 'USD' | 'EGP';
  lang: Lang;
  height?: number;
}) {
  let running = 0;
  const cumulative = lines.map((l) => { running += l.amount; return running; });
  const ref = useChart<Chart>((canvas) => new Chart(canvas, {
    type: 'line',
    data: {
      labels: lines.map((l) => 'D' + l.day),
      datasets: [
        {
          label: lang === 'ar' ? 'المستحق تراكمي' : 'Accrued',
          data: cumulative,
          borderColor: 'rgba(56, 189, 178, 1)',
          backgroundColor: 'rgba(56, 189, 178, 0.16)',
          fill: true,
          tension: 0.3,
          pointRadius: 0,
          borderWidth: 2
        },
        {
          label: lang === 'ar' ? 'إيراد اليوم' : 'Per day',
          data: lines.map((l) => l.amount),
          borderColor: 'rgba(240, 173, 78, 0.9)',
          backgroundColor: 'rgba(240, 173, 78, 0.9)',
          type: 'bar' as const,
          borderRadius: 3,
          borderSkipped: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reduced() ? false : { duration: 650, easing: 'easeOutQuart' },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 9, boxHeight: 9, usePointStyle: true, color: ink(), font: { size: 10.5 } } },
        tooltip: {
          backgroundColor: 'rgba(12, 18, 24, 0.92)', padding: 9, cornerRadius: 8,
          callbacks: { label: (i) => (i.dataset.type === 'bar' ? '' : '') + fmtMoney(Number(i.raw), currency) }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: ink(), font: { size: 9.5 }, maxTicksLimit: 8 } },
        y: { beginAtZero: true, grid: { color: line(), drawTicks: false }, ticks: { color: ink(), font: { size: 9.5 }, maxTicksLimit: 4, callback: (v) => fmtMoney(Number(v), currency) }, border: { display: false } }
      }
    }
  }), [lines, currency, lang]);
  return <div className="pg-chart" style={{ height }}><canvas ref={ref} role="img" aria-label={lang === 'ar' ? 'المستحق على الحاوية يوم بيوم' : 'Storage accrued day by day'} /></div>;
}
