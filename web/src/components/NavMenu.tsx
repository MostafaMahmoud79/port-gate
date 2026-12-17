import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LogOut, X } from 'lucide-react';
import { NAV_ICONS } from './icons';

type T = (k: string, v?: Record<string, string | number>) => string;
export type MenuItem = { route: string; label: string; badge?: number };

/* One drawer, two ways in: the product mark in the header and «المزيد» in the
   bottom bar. The open state lives in App so both triggers drive the same sheet.
   Focus moves into the sheet; Tab stays inside, Escape and a tap on the backdrop
   close it and hand focus back to whichever trigger opened it. The sheet is
   fixed, so opening it never moves the page and never changes the screen. */
export default function NavMenu({ t, open, onOpenChange, items, more, current, onSelect, user, onLogout }: {
  t: T; open: boolean; onOpenChange: (open: boolean) => void;
  items: MenuItem[]; more: MenuItem[]; current: string; onSelect: (route: string) => void;
  user: { name: string; role: string }; onLogout: () => void;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const close = () => {
    onOpenChange(false);
    const back = openerRef.current;
    if (back && back.isConnected) back.focus();
    else btnRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const from = document.activeElement;
    openerRef.current = from instanceof HTMLElement && from !== document.body ? from : btnRef.current;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusables = () => Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') || []
    ).filter((el) => !el.hasAttribute('disabled'));

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      const nodes = focusables();
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };

    document.addEventListener('keydown', onKey, true);
    const id = window.setTimeout(() => focusables()[0]?.focus(), 30);
    return () => {
      document.body.style.overflow = scroll;
      document.removeEventListener('keydown', onKey, true);
      window.clearTimeout(id);
    };
  }, [open]);

  // A route change underneath (tab, browser back) closes the sheet.
  const prev = useRef(current);
  useEffect(() => {
    if (prev.current === current) return;
    prev.current = current;
    onOpenChange(false);
  }, [current, onOpenChange]);

  const group = (links: MenuItem[], heading: string) => links.length > 0 && (
    <nav className="pg-sheet-list" aria-label={heading}>
      <h2 className="pg-sheet-group">{heading}</h2>
      {links.map((it) => {
        const Icon = NAV_ICONS[it.route];
        const active = current === it.route;
        return (
          <button type="button" key={it.route} data-route={it.route}
            className={'pg-sheet-item' + (active ? ' is-on' : '')}
            aria-current={active ? 'page' : undefined}
            onClick={() => { close(); onSelect(it.route); }}>
            {Icon && <Icon className="pg-icon" size={19} strokeWidth={active ? 2.2 : 1.7} aria-hidden="true" />}
            <span className="pg-sheet-label"><span>{it.label}</span><span className="pg-sheet-hint">{t('nav.hint.' + it.route)}</span></span>
            {it.badge && it.badge > 0 ? <span className="pg-nav-count">{it.badge}</span> : null}
          </button>
        );
      })}
    </nav>
  );

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="pg-mark-trigger"
        aria-expanded={open}
        aria-controls="pg-nav-menu"
        aria-haspopup="dialog"
        aria-label={t('nav.openBrand', { name: t('app.name') })}
        title={t('nav.menu')}
        onClick={(event) => { event.stopPropagation(); if (open) close(); else onOpenChange(true); }}
      >
        <img src="/icon.svg" alt="" width={48} height={48} draggable={false} />
      </button>

      {open && createPortal(
        <div className="pg-sheet-overlay" id="pg-nav-menu" role="dialog" aria-modal="true" aria-label={t('nav.menu')}>
          <button type="button" className="pg-sheet-backdrop" tabIndex={-1} onClick={close} aria-label={t('common.close')} />
          <div className="pg-sheet" ref={panelRef}>
            <div className="pg-sheet-head">
              <span className="pg-sheet-brand"><img src="/icon.svg" alt="" width={34} height={34} /><span className="pg-sheet-title">{t('app.name')}</span></span>
              <button type="button" className="pg-icon-btn pg-sheet-close" onClick={close} aria-label={t('common.close')}>
                <X size={19} strokeWidth={1.7} aria-hidden="true" />
              </button>
            </div>
            <div className="pg-sheet-scroll">
              {group(items, t('nav.group.primary'))}
              {group(more, t('nav.group.other'))}
            </div>
            <div className="pg-sheet-settings">
              <button type="button" className={'pg-sheet-item pg-settings-link' + (current === 'settings' ? ' is-on' : '')} data-route="settings" aria-current={current === 'settings' ? 'page' : undefined} onClick={() => { close(); onSelect('settings'); }}>
                {(() => { const Icon = NAV_ICONS.settings; return Icon ? <Icon size={19} strokeWidth={current === 'settings' ? 2.2 : 1.7} aria-hidden="true" /> : null; })()}
                <span className="pg-sheet-label"><span>{t('nav.settings')}</span><span className="pg-sheet-hint">{t('nav.hint.settings')}</span></span>
              </button>
              <div className="pg-sheet-user">
                <div className="pg-avatar pg-avatar-sm" aria-hidden>{user.name.slice(0, 1)}</div>
                <div className="pg-sheet-user-text">
                  <span className="pg-sheet-user-name">{user.name}</span>
                  {user.role !== user.name ? <span className="pg-sheet-user-role">{user.role}</span> : null}
                </div>
              </div>

              <button className="pg-btn pg-sheet-logout" onClick={() => { onOpenChange(false); onLogout(); }}>
                <LogOut className="pg-icon pg-flip-rtl" size={15} strokeWidth={2} aria-hidden="true" />
                {t('nav.logout')}
              </button>
            </div>
          </div>
        </div>, document.body
      )}
    </>
  );
}
