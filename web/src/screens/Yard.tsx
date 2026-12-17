import { useEffect, useState } from 'react';
import { api, type ContainerSummary, type Lang } from '../api';
import { ErrorState, Skeleton, useMeta } from '../components/ui';
import { Section } from '../components/bits';
import { OccupancyBars } from '../components/Charts';
import { fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const BLOCKS = ['A', 'B', 'C', 'D'];
const ROWS = 24;
const TIERS = 4;

/** The yard as it stands: every block, row and tier, with the box in it. */
export default function Yard({ t, lang, tick, onOpen }: {
  t: T; lang: Lang; tick: number; onOpen: (id: string) => void;
}) {
  const [rows, setRows] = useState<ContainerSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [block, setBlock] = useState(() => {
    if (typeof window === 'undefined') return 'A';
    const wanted = new URLSearchParams(window.location.search).get('block');
    return wanted && BLOCKS.includes(wanted.toUpperCase()) ? wanted.toUpperCase() : 'A';
  });

  useMeta({ title: t('yard.title') + ' — ' + t('app.name'), description: t('yard.sub') });

  useEffect(() => {
    let alive = true;
    setError(false);
    Promise.all([api.containers({ status: 'in_yard', pageSize: 50 }), api.containers({ status: 'pending', pageSize: 50 })])
      .then(([a, b]) => { if (alive) setRows([...a.containers, ...b.containers]); })
      .catch(() => { if (alive) { setError(true); setRows([]); } });
    return () => { alive = false; };
  }, [tick]);

  if (!rows && !error) return <Skeleton rows={4} variant="cards" />;
  if (error) return <ErrorState message={t('common.error')} retryLabel={t('common.retry')} onRetry={() => setBlock(block)} />;

  const placed = rows ?? [];
  const inBlock = placed.filter((c) => c.position?.block === block);
  const used = BLOCKS.map((b) => {
    const list = placed.filter((c) => c.position?.block === b);
    return { block: b, used: list.length, slots: ROWS * TIERS, percent: Math.round((list.length / (ROWS * TIERS)) * 100) };
  });
  const capacityTeu = BLOCKS.length * ROWS * TIERS * 2;
  const usedTeu = placed.reduce((sum, c) => sum + (c.size === 40 ? 2 : 1), 0);

  const unplaced = placed.filter((c) => !c.position);
  const boxAt = (row: number, tier: number) => inBlock.find((c) => c.position?.row === row && c.position?.tier === tier) ?? null;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('yard.title')}</h1>
          <p className="pg-page-sub">{t('dash.occupancyHint', { used: usedTeu, capacity: capacityTeu })}</p>
        </div>
      </div>

      {unplaced.length > 0 && (
        <Section title={t('yard.unplaced')} sub={t('yard.unplacedSub')} action={<span className="pg-chip">{unplaced.length}</span>}>
          <ul className="pg-rows">
            {unplaced.slice(0, 12).map((c) => (
              <li key={c.id}>
                <button type="button" className="pg-row-btn" onClick={() => onOpen(c.id)}>
                  <span className="pg-mono pg-strong">{c.number}</span>
                  <span className="pg-muted">{c.size}ft · {c.line[lang]}</span>
                  <span className={c.daysLeft < 0 ? 'pg-no' : 'pg-ok'}>
                    {c.daysLeft < 0 ? t('containers.over', { n: Math.abs(c.daysLeft) }) : t('containers.left', { n: c.daysLeft })}
                  </span>
                  <span className="pg-num">{fmtMoney(c.amount, c.currency)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={t('dash.occupancy')}>
        <OccupancyBars blocks={used} />
      </Section>

      <Section
        title={t('yard.pickBlock')}
        action={
          <div className="pg-filters" role="group" aria-label={t('box.block')}>
            {BLOCKS.map((b) => (
              <button key={b} type="button" className="pg-filter" aria-pressed={block === b} onClick={() => setBlock(b)}>{b}</button>
            ))}
          </div>
        }
      >
        <div className="pg-yard" role="table" aria-label={t('yard.block', { b: block })}>
          {Array.from({ length: ROWS }, (_, i) => ROWS - i).map((row) => (
            <div className="pg-yard-row" key={row} role="row">
              <span className="pg-yard-rownum pg-mono">{String(row).padStart(2, '0')}</span>
              {Array.from({ length: TIERS }, (_, j) => TIERS - j).map((tier) => {
                const c = boxAt(row, tier);
                return (
                  <span key={tier} className={'pg-yard-slot' + (c ? (c.size === 40 ? ' is-forty' : ' is-twenty') : '')}>
                    {c ? (
                      <button type="button" className="pg-yard-box" onClick={() => onOpen(c.id)} title={c.number + ' · ' + fmtMoney(c.amount, c.currency)}>
                        <span className="pg-mono">{c.number.slice(-4)}</span>
                        <span className="pg-yard-size">{c.size}</span>
                      </button>
                    ) : (
                      <span className="pg-yard-empty" aria-hidden>·</span>
                    )}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
        <div className="pg-legend">
          <span><i className="pg-legend-20" /> 20ft</span>
          <span><i className="pg-legend-40" /> 40ft</span>
          <span className="pg-hint">{t('box.block')} {block} · {inBlock.length} {t('nav.containers')}</span>
        </div>
      </Section>
    </>
  );
}
