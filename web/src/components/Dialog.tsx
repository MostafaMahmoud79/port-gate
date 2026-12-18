import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled])', 'select:not([disabled])',
  'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])'
].join(',');

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  closeLabel: string;
  wide?: boolean;
};

export default function Dialog({ open, onClose, title, description, children, footer, closeLabel, wide }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const restoreTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    restoreTo.current = document.activeElement as HTMLElement;
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    document.body.classList.add('pg-modal-open');

    const focusTimer = window.setTimeout(() => {
      const node = panel.current;
      if (!node) return;
      const target = node.querySelector<HTMLElement>('[data-autofocus]')
        || node.querySelector<HTMLElement>(FOCUSABLE)
        || node;
      target.focus();
    }, 20);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const node = panel.current;
      if (!node) return;
      const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (items.length === 0) { event.preventDefault(); node.focus(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown, true);
      root?.removeAttribute('inert');
      document.body.classList.remove('pg-modal-open');
      restoreTo.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  const host = document.getElementById('pg-dialog-host') || document.body;

  return createPortal(
    <div
      className="pg-backdrop"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className={'pg-modal' + (wide ? ' pg-modal-wide' : '')}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pg-modal-title"
        aria-describedby={description ? 'pg-modal-desc' : undefined}
        ref={panel}
        tabIndex={-1}
      >
        <div className="pg-modal-head">
          <h2 id="pg-modal-title" className="pg-modal-title">{title}</h2>
          <div className="pg-modal-tools">
            <button
              type="button"
              className="pg-lang-btn pg-modal-lang"
              onClick={() => {
                const next = document.documentElement.lang === 'ar' ? 'en' : 'ar';
                window.dispatchEvent(new CustomEvent('pg:lang', { detail: next }));
              }}
            >
              {document.documentElement.lang === 'ar' ? 'EN' : 'عربي'}
            </button>
            <button type="button" className="pg-modal-x" onClick={onClose} aria-label={closeLabel}>×</button>
          </div>
        </div>
        {description && <p id="pg-modal-desc" className="pg-modal-desc">{description}</p>}
        <div className="pg-modal-body">{children}</div>
        {footer && <div className="pg-modal-foot">{footer}</div>}
      </div>
    </div>,
    host
  );
}
