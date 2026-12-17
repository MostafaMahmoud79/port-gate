// Charts drawn as plain SVG: no chart library, no canvas, no layout shift, and
// nothing moves for a visitor who asked the system to reduce motion.
import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../api';
import { fmtDayShort, fmtMoney, fmtNum } from '../i18n';

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Reveal a value once, when it scrolls into view. With reduced motion the value
// is simply there.
function useInView<T extends Element>() {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || seen) return;
    if (reduced() || typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const obs = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) { setSeen(true); obs.disconnect(); }
    }, { threshold: 0.25 });
    obs.observe(node);
    return () => obs.disconnect();
  }, [seen]);
  return { ref, seen };
}

export type TrendPoint = { date: string; moves: number; gateOuts: number; revenue: number };

/** Two series over the same days: bars for moves, a line for the money. */
export function TrendChart({ data, lang, currency, height = 168 }: { data: TrendPoint[]; lang: Lang; currency: 'USD' | 'EGP'; height?: number }) {
  const { ref, seen } = useInView<HTMLDivElement>();
  const width = 320;
  const padX = 4;
  const padY = 12;
  const maxMoves = Math.max(1, ...data.map((d) => d.moves));
  const maxRevenue = Math.max(1, ...data.map((d) => d.revenue));
  const step = data.length > 1 ? (width - padX * 2) / (data.length - 1) : 0;
  const barWidth = Math.max(4, step * 0.45);
  const points = data.map((d, i) => {
    const x = padX + i * step;
    const y = height - padY - (d.revenue / maxRevenue) * (height - padY * 2);
    return { x, y, point: d };
  });
  const path = points.map((p, i) => (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ');
  const last = data.length ? data[data.length - 1] : undefined;

  return (
    <div className="pg-chart" ref={ref}>
      <svg viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label={'Moves and revenue, ' + data.length + ' days'} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75].map((t) => (
          <line key={t} x1={padX} x2={width - padX} y1={padY + (height - padY * 2) * t} y2={padY + (height - padY * 2) * t} className="pg-chart-grid" />
        ))}
        {data.map((d, i) => {
          const h = (d.moves / maxMoves) * (height - padY * 2);
          const x = padX + i * step - barWidth / 2;
          return (
            <rect
              key={d.date}
              x={x} y={height - padY - (seen ? h : 0)} width={barWidth} height={seen ? h : 0}
              rx={2} className="pg-chart-bar"
              style={{ transition: reduced() ? undefined : 'y .5s ease ' + i * 18 + 'ms, height .5s ease ' + i * 18 + 'ms' }}
            />
          );
        })}
        <path d={path} className="pg-chart-line" style={{ opacity: seen ? 1 : 0, transition: reduced() ? undefined : 'opacity .6s ease .2s' }} />
        {points.map((p) => (
          <circle key={p.point.date} cx={p.x} cy={p.y} r={1.8} className="pg-chart-dot" style={{ opacity: seen ? 1 : 0 }} />
        ))}
      </svg>
      <div className="pg-chart-axis">
        <span>{fmtDayShort(data[0]?.date ?? '', lang)}</span>
        <span>{fmtDayShort(data[Math.floor(data.length / 2)]?.date ?? '', lang)}</span>
        <span>{fmtDayShort(last?.date ?? '', lang)}</span>
      </div>
      <div className="pg-legend">
        <span><i className="pg-legend-bar" /> {lang === 'ar' ? 'حركات' : 'Moves'} · {fmtNum(maxMoves)}</span>
        <span><i className="pg-legend-line" /> {lang === 'ar' ? 'إيراد' : 'Revenue'} · {fmtMoney(maxRevenue, currency)}</span>
      </div>
    </div>
  );
}

/** One number against a total, as a ring. */
export function Gauge({ value, max, label, unit }: { value: number; max: number; label: string; unit?: string }) {
  const { ref, seen } = useInView<HTMLDivElement>();
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="pg-gauge" ref={ref}>
      <svg viewBox="0 0 88 88" role="img" aria-label={label}>
        <circle cx="44" cy="44" r={r} className="pg-gauge-track" />
        <circle
          cx="44" cy="44" r={r} className="pg-gauge-fill"
          strokeDasharray={c} strokeDashoffset={c - c * (seen ? pct : 0)}
          transform="rotate(-90 44 44)"
          style={{ transition: reduced() ? undefined : 'stroke-dashoffset .8s ease' }}
        />
      </svg>
      <div className="pg-gauge-text">
        <strong>{Math.round(pct * 100)}%</strong>
        <span>{label}</span>
        {unit ? <em>{unit}</em> : null}
      </div>
    </div>
  );
}

/** A block's fill, as a bar with the count on it. */
export function OccupancyBars({ blocks }: { blocks: { block: string; used: number; slots: number; percent: number }[] }) {
  return (
    <div className="pg-occ">
      {blocks.map((b) => (
        <div className="pg-occ-row" key={b.block}>
          <span className="pg-occ-name">{b.block}</span>
          <span className="pg-occ-track">
            <span className="pg-occ-fill" style={{ width: Math.max(2, Math.min(100, b.percent)) + '%' }} />
          </span>
          <span className="pg-occ-value pg-num">{b.used}/{b.slots}</span>
        </div>
      ))}
    </div>
  );
}
