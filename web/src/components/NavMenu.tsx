import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { NAV_ICONS } from './icons';

type T = (k: string, v?: Record<string, string | number>) => string;
export type MenuItem = { route: string; label: string; badge?: number };

/* The screens that are not worth a permanent tab live here. A real button with
   aria-expanded opens a sheet; focus moves into it, Tab stays inside, Escape
   and a tap on the backdrop close it and hand focus back to the button. The
   sheet is fixed, so opening it never moves the page. */
export default function NavMenu({ t, items, more, current, onSelect, lang, setLang, user, onLogout, theme, onToggleTheme }: {
  t: T; items: MenuItem[]; more: MenuItem[]; current: string; onSelect: (route: string) => void;
  lang: 'ar' | 'en'; setLang: (l: 'ar' | 'en') => void;
  user: { name: string; role: string }; onLogout: () => void;
  theme: 'light' | 'dark'; onToggleTheme: () => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = () => {
    setOpen(false);
    btnRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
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

  return (
    <>
      <button
        ref={btnRef}
        className="pg-icon-btn pg-menu-btn"
        aria-expanded={open}
        aria-controls="pg-nav-menu"
        aria-haspopup="dialog"
        aria-label={t('nav.menu')}
        title={t('nav.menu')}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {open
          ? <X size={18} strokeWidth={2} aria-hidden="true" />
          : <Menu size={18} strokeWidth={2} aria-hidden="true" />}
      </button>

      {open && createPortal(
        <>
          <div className="pg-sheet-backdrop" onClick={close} />
          <div
            className="pg-sheet"
            id="pg-nav-menu"
            role="dialog"
            aria-modal="true"
            aria-label={t('nav.menu')}
            ref={panelRef}
          >
            <div className="pg-sheet-head">
              <span className="pg-sheet-title">{t('nav.menu')}</span>
              <button className="pg-icon-btn" onClick={close} aria-label={t('common.close')} title={t('common.close')}>
                <X size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
            <div className="pg-sheet-scroll">
            <nav className="pg-sheet-list" aria-label={t('nav.label')}>
              {items.map((it) => {
                const Icon = NAV_ICONS[it.route];
                const on = current === it.route;
                return (
                  <button
                    key={it.route}
                    data-route={it.route}
                    className={'pg-sheet-item' + (on ? ' is-on' : '')}
                    aria-current={on ? 'page' : undefined}
                    onClick={() => { setOpen(false); onSelect(it.route); }}
                  >
                    {Icon
                      ? <Icon className="pg-icon" size={17} strokeWidth={1.9} aria-hidden="true" />
                      : <span className="pg-icon" aria-hidden="true" />}
                    <span className="pg-sheet-label">{it.label}</span>
                    {it.badge && it.badge > 0 ? <span className="pg-nav-count">{it.badge}</span> : null}
                    {on ? <Check className="pg-sheet-check" size={15} strokeWidth={2.4} aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </nav>

            <div className="pg-sheet-more">
              <nav className="pg-sheet-list" aria-label={t('nav.more')}>
                {more.map((it) => {
                  const Icon = NAV_ICONS[it.route];
                  const on = current === it.route;
                  return (
                    <button
                      key={it.route}
                    data-route={it.route}
                      className={'pg-sheet-item' + (on ? ' is-on' : '')}
                      aria-current={on ? 'page' : undefined}
                      onClick={() => { setOpen(false); onSelect(it.route); }}
                    >
                      {Icon
                        ? <Icon className="pg-icon" size={17} strokeWidth={1.9} aria-hidden="true" />
                        : <span className="pg-icon" aria-hidden="true" />}
                      <span className="pg-sheet-label">{it.label}</span>
                      {on ? <Check className="pg-sheet-check" size={15} strokeWidth={2.4} aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </nav>
            </div>
            </div>
            <div className="pg-sheet-settings">
              <div className="pg-sheet-row">
                <span className="pg-sheet-row-label">{t('theme.label')}</span>
                <button
                  className="pg-theme-toggle"
                  role="switch"
                  aria-checked={theme === 'dark'}
                  onClick={onToggleTheme}
                >
                  {theme === 'dark'
                    ? <Moon size={15} strokeWidth={2} aria-hidden="true" />
                    : <Sun size={15} strokeWidth={2} aria-hidden="true" />}
                  <span>{theme === 'dark' ? t('theme.dark') : t('theme.light')}</span>
                </button>
              </div>

              <div className="pg-sheet-row">
                <span className="pg-sheet-row-label">{t('lang.label')}</span>
                <button
                  className="pg-lang-btn"
                  onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
                  aria-label={t('lang.switchTo')}
                >
                  {lang === 'ar' ? 'EN' : 'عربي'}
                </button>
              </div>

              <div className="pg-sheet-user">
                <div className="pg-avatar pg-avatar-sm" aria-hidden>{user.name.slice(0, 1)}</div>
                <div className="pg-sheet-user-text">
                  <span className="pg-sheet-user-name">{user.name}</span>
                  {user.role !== user.name ? <span className="pg-sheet-user-role">{user.role}</span> : null}
                </div>
              </div>

              <button className="pg-btn pg-sheet-logout" onClick={() => { setOpen(false); onLogout(); }}>
                <LogOut className="pg-icon pg-flip-rtl" size={15} strokeWidth={2} aria-hidden="true" />
                {t('nav.logout')}
              </button>
            </div>
          </div>
        </>, document.body
      )}
    </>
  );
}
