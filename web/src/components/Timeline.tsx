import { fmtTime } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;
export type TripEvent = { at: string; key: string; reason?: string; by?: string | null; note?: string | null; permitNo?: string };

/** What happened on this trip, oldest first, from the booking's own timeline. */
export default function Timeline({ t, entries }: { t: T; entries: TripEvent[] }) {
  if (!entries || entries.length === 0) return <p className="pg-hint">{t('timeline.empty')}</p>;
  return (
    <ol className="pg-chain pg-timeline">
      {entries.map((e, i) => (
        <li key={i} className="pg-chain-step pg-chain-done">
          <span className="pg-chain-dot" aria-hidden />
          <span className="pg-chain-label">{t('trip.' + e.key)}</span>
          <span className="pg-chain-state">
            {e.reason ? t('reason.' + e.reason) : e.permitNo ? <span className="pg-mono">{e.permitNo}</span> : e.by || ''}
          </span>
          <span className="pg-chain-at pg-mono">{fmtTime(e.at)}</span>
        </li>
      ))}
    </ol>
  );
}
