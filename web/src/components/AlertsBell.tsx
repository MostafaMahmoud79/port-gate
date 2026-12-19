import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { api, type Alert } from '../api';

type T = (k: string, v?: Record<string, string | number>) => string;

/** The bell carries the alerts the yard derives from the clock: free days
 *  ending and boxes already costing their customer money. */
export default function AlertsBell({ t, onOpen, onSeeAll }: { t: T; onOpen: (containerId: string) => void; onSeeAll: () => void }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Alert[]>([]);
  const [loaded, setLoaded] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      api.alerts()
        .then((r) => { if (alive) { setItems(r.alerts.slice(0, 10)); setLoaded(true); } })
        .catch(() => { if (alive) setLoaded(true); });
    };
    load();
    const id = window.setInterval(load, 60_000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const count = items.length;
  return (
    <div className="pg-bell" ref={panel}>
      <button
        type="button"
        className="pg-icon-btn"
        aria-expanded={open}
        aria-label={t('alerts.title')}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell size={18} strokeWidth={1.8} aria-hidden="true" />
        {count > 0 && <span className="pg-bell-count" aria-hidden="true">{count > 9 ? '9+' : count}</span>}
      </button>
      {open && (
        <div className="pg-notif-panel" role="dialog" aria-label={t('alerts.title')}>
          <div className="pg-notif-head">
            <strong>{t('alerts.title')}</strong>
            <span className="pg-muted">{count}</span>
          </div>
          {loaded && items.length === 0 && <div className="pg-notif-empty">{t('alerts.empty')}</div>}
          <ul className="pg-notif-list">
            {items.map((a) => (
              <li key={a.id} className="pg-notif-item">
                <button type="button" className="pg-link-btn" onClick={() => { setOpen(false); if (a.containerId) onOpen(a.containerId); }}>
                  <span className="pg-notif-kind">{a.kind === 'overdue' ? t('alerts.overdue') : a.kind === 'free_days_ending' ? t('alerts.freeEnding') : t('attention.act')}</span>
                  <span className="pg-notif-msg pg-mono">{a.number}</span>
                  <span className="pg-notif-time pg-num">
                    {a.daysLeft < 0 ? t('containers.over', { n: Math.abs(a.daysLeft) }) : t('containers.left', { n: a.daysLeft })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="pg-notif-all" onClick={() => { setOpen(false); onSeeAll(); }}>{t('alerts.seeAll')}</button>
        </div>
      )}
    </div>
  );
}
