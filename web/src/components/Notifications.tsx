// The bell and its sheet. The sheet is compact, sits under the header, scrolls
// inside itself and never reaches the bottom bar. One accent per kind of event,
// the container number leading the line, and the actions quiet.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownToLine, ArrowUpFromLine, Bell, Banknote, Boxes, CheckCheck, FileText, Ship, Timer, X } from 'lucide-react';
import { api, type Lang, type NotificationItem } from '../api';

type T = (k: string, v?: Record<string, string | number>) => string;

const ICONS: Record<string, typeof Boxes> = {
  container_in: ArrowDownToLine,
  container_out: ArrowUpFromLine,
  storage: Timer,
  vessel: Ship,
  document: FileText,
  overdue: Banknote,
  money: Banknote
};

const SEEN_KEY = 'pg.notifications.seen';
const DISMISSED_KEY = 'pg.notifications.dismissed';

const readSet = (key: string): string[] => {
  try {
    const raw = localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

export default function Notifications({ t, lang, onNavigate }: {
  t: T; lang: Lang; onNavigate: (href: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [seen, setSeen] = useState<string[]>(() => (typeof window === 'undefined' ? [] : readSet(SEEN_KEY)));
  const [dismissed, setDismissed] = useState<string[]>(() => (typeof window === 'undefined' ? [] : readSet(DISMISSED_KEY)));
  const panel = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      api.notifications()
        .then((r) => { if (alive) setItems(r.notifications); })
        .catch(() => undefined);
    };
    load();
    const id = window.setInterval(load, 45_000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const tgt = e.target as Node;
      const inBell = panel.current && panel.current.contains(tgt);
      const inSheet = sheet.current && sheet.current.contains(tgt);
      if (!inBell && !inSheet) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const visible = useMemo(() => items.filter((x) => !dismissed.includes(x.id)), [items, dismissed]);
  const unread = visible.filter((x) => !seen.includes(x.id)).length;

  const remember = (key: string, list: string[]) => {
    try { localStorage.setItem(key, JSON.stringify(list.slice(-400))); } catch { /* private mode */ }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      const ids = [...new Set([...seen, ...visible.map((x) => x.id)])];
      setSeen(ids);
      remember(SEEN_KEY, ids);
    }
  };

  const markAll = () => {
    const ids = [...new Set([...seen, ...items.map((x) => x.id)])];
    setSeen(ids);
    remember(SEEN_KEY, ids);
  };

  const dismiss = (id: string) => {
    const next = [...dismissed, id];
    setDismissed(next);
    remember(DISMISSED_KEY, next);
  };

  const go = (item: NotificationItem) => {
    setOpen(false);
    onNavigate(item.href);
  };

  return (
    <div className="pg-bell" ref={panel}>
      <button
        type="button"
        className="pg-icon-btn"
        aria-expanded={open}
        aria-label={t('notif.title')}
        onClick={toggle}
      >
        <Bell size={18} strokeWidth={1.8} aria-hidden="true" />
        {unread > 0 && <span className="pg-bell-count" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && createPortal(
        <div className="pg-notif" role="dialog" aria-label={t('notif.title')} ref={sheet}>
          <div className="pg-notif-head">
            <strong>{t('notif.title')}</strong>
            <div className="pg-notif-tools">
              <button type="button" className="pg-notif-tool" onClick={markAll} aria-label={t('notif.markAll')} title={t('notif.markAll')}>
                <CheckCheck size={15} strokeWidth={2} aria-hidden />
              </button>
              <button type="button" className="pg-notif-tool" onClick={() => setOpen(false)} aria-label={t('common.close')} title={t('common.close')}>
                <X size={15} strokeWidth={2} aria-hidden />
              </button>
            </div>
          </div>

          {visible.length === 0 ? (
            <p className="pg-hint pg-notif-empty">{t('notif.empty')}</p>
          ) : (
            <ul className="pg-notif-list">
              {visible.slice(0, 12).map((n) => {
                const Icon = ICONS[n.kind] ?? Boxes;
                return (
                  <li key={n.id} className={'pg-notif-item is-' + n.kind + (seen.includes(n.id) ? ' is-read' : '')}>
                    <button type="button" className="pg-notif-main" onClick={() => go(n)}>
                      <span className="pg-notif-icon" aria-hidden><Icon size={15} strokeWidth={2} /></span>
                      <span className="pg-notif-text">
                        <span className="pg-notif-lead">{n.lead}</span>
                        <span className="pg-notif-sub">
                          {n.title[lang]}{n.body ? <span className="pg-notif-meta"> · {n.body}</span> : null}
                        </span>
                      </span>
                    </button>
                    <button type="button" className="pg-notif-x" aria-label={t('notif.dismiss')} onClick={() => dismiss(n.id)}>
                      <X size={13} strokeWidth={2} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="pg-notif-fade" aria-hidden="true" />
        </div>,
        document.body
      )}
    </div>
  );
}
