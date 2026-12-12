import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { api } from '../api';
import { fmtTime } from '../i18n';

import type { NotificationRow as Row } from '../api-directory';
type T = (k: string, v?: Record<string, string | number>) => string;

const TARGET: Record<string, 'exceptions' | 'customs' | 'bookings'> = {
  exception_raised: 'exceptions',
  exception_decided: 'exceptions',
  customs_released: 'customs',
  permit_issued: 'bookings',
  grace_passed: 'bookings',
  window_missed: 'bookings',
  booking_created: 'bookings'
};

// Same clock convention as the rest of the app: 24h, Western digits.
const fmt = (iso: string) =>
  fmtTime(iso);

export default function Notifications({
  t, lang, onOpen
}: { t: T; lang: string; onOpen: (route: string) => void }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [unread, setUnread] = useState(0);
  const [popups, setPopups] = useState<Row[]>([]);
  const [paused, setPaused] = useState(false);
  const seen = useRef<Set<string>>(new Set());
  const first = useRef(true);

  const load = useCallback(async () => {
    try {
      const r = await api.notifications();
      setRows(r.rows);
      setUnread(r.unread);
      if (first.current) {
        // Do not replay everything that happened before the person arrived.
        r.rows.forEach((row) => seen.current.add(row.id));
        first.current = false;
        return;
      }
      const fresh = r.rows.filter((row) => !row.read && !seen.current.has(row.id));
      if (fresh.length) {
        fresh.forEach((row) => seen.current.add(row.id));
        setPopups((list) => [...fresh.slice(0, 3), ...list].slice(0, 4));
      }
    } catch { /* keep the last known state */ }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = window.setInterval(load, 15000);
    return () => window.clearInterval(id);
  }, [load]);

  // Auto dismiss, unless the pointer or keyboard focus is on the stack.
  useEffect(() => {
    if (!popups.length || paused) return;
    const id = window.setTimeout(() => setPopups((l) => l.slice(0, -1)), 6000);
    return () => window.clearTimeout(id);
  }, [popups, paused]);

  const markRead = async (id: string) => {
    await api.notificationRead(id).catch(() => {});
    setRows((list) => list.map((r) => (r.id === id ? { ...r, read: true } : r)));
    setUnread((n) => Math.max(0, n - 1));
  };

  const markAll = async () => {
    await api.notificationsReadAll().catch(() => {});
    setRows((list) => list.map((r) => ({ ...r, read: true })));
    setUnread(0);
  };

  const go = (row: Row) => {
    markRead(row.id);
    setPopups((l) => l.filter((p) => p.id !== row.id));
    onOpen(TARGET[row.kind] || 'bookings');
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  return (
    <div className="pg-notif" ref={wrapRef}>
      <button
        type="button"
        className={"pg-bell" + (unread > 0 ? " has-unread" : "")}
        aria-expanded={open}
        aria-label={t('notif.title') + (unread ? ' — ' + t('notif.unread', { n: unread }) : '')}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="pg-bell-icon-box">
          <Bell className="pg-icon" size={20} strokeWidth={1.75} aria-hidden="true" />
          {unread > 0 && <span className="pg-bell-count" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
        </span>
      </button>
      {open && (
        <div className="pg-notif-panel" role="region" aria-label={t('notif.title')}>
          <div className="pg-notif-head">
            <strong>{t('notif.title')}</strong>
            <button type="button" className="pg-link-btn" onClick={markAll} disabled={!unread}>{t('notif.markAll')}</button>
          </div>
          {rows.length === 0 ? (
            <p className="pg-notif-empty">{t('notif.empty')}</p>
          ) : (
            <ul className="pg-notif-list">
              {rows.slice(0, 12).map((row) => (
                <li key={row.id} className={'pg-notif-item' + (row.read ? '' : ' pg-notif-unread')}>
                  <button type="button" className="pg-notif-body" onClick={() => go(row)}>
                    <span className="pg-notif-kind">{t('notif.kind.' + row.kind)}</span>
                    <span className="pg-notif-msg">{t('notif.msg.' + row.kind, { ref: row.ref })}</span>
                    <span className="pg-notif-time">{fmt(row.at)}</span>
                  </button>
                  {!row.read && (
                    <button type="button" className="pg-link-btn" onClick={() => markRead(row.id)}>{t('notif.markRead')}</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {popups.length > 0 && (
        <div
          className="pg-popups"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          {popups.map((row) => (
            <div key={row.id} className="pg-popup" role="status" aria-live="polite">
              <div className="pg-popup-text">
                <span className="pg-popup-kind">{t('notif.kind.' + row.kind)}</span>
                <span className="pg-popup-msg">{t('notif.msg.' + row.kind, { ref: row.ref })}</span>
              </div>
              <div className="pg-popup-actions">
                <button type="button" className="pg-btn pg-btn-sm" onClick={() => go(row)}>{t('notif.open')}</button>
                <button
                  type="button"
                  className="pg-popup-x"
                  aria-label={t('common.close')}
                  onClick={() => setPopups((l) => l.filter((p) => p.id !== row.id))}
                >×</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <span className="pg-sr-live" aria-live="polite">
        {popups.length ? t('notif.unread', { n: popups.length }) : ''}
      </span>
    </div>
  );
}
