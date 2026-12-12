import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

type T = (k: string, v?: Record<string, string | number>) => string;

/* ---------- toasts: one confirmation surface for the whole app ---------- */
type Toast = { id: number; kind: 'ok' | 'error' | 'info'; text: string };
const ToastCtx = createContext<{ push: (text: string, kind?: Toast['kind']) => void }>({ push: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.random();
    setItems((list) => [...list, { id, kind, text }]);
    window.setTimeout(() => setItems((list) => list.filter((x) => x.id !== id)), 4200);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="pg-toasts" role="status" aria-live="polite">
        {items.map((x) => (
          <div key={x.id} className={'pg-toast pg-toast-' + x.kind}>
            <span className="pg-toast-dot" aria-hidden />
            <span>{x.text}</span>
            <button type="button" className="pg-toast-x" aria-label="close" onClick={() => setItems((l) => l.filter((i) => i.id !== x.id))}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

/* ---------- loading / empty / error building blocks ---------- */
export function Skeleton({ rows = 4, title = true }: { rows?: number; title?: boolean }) {
  return (
    <div className="pg-card pg-skel-card" aria-busy="true" aria-live="polite">
      <div className="pg-card-body">
        {title && <div className="pg-skel pg-skel-title" />}
        {Array.from({ length: rows }).map((_, i) => (
          <div className="pg-skel pg-skel-row" key={i} style={{ width: 100 - i * 7 + '%' }} />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ title, hint, action, art }: {
  title: string; hint?: string; action?: React.ReactNode; art?: React.ReactNode;
}) {
  return (
    <div className="pg-state">
      {art ? <div className="pg-state-art" aria-hidden>{art}</div> : <div className="pg-state-icon" aria-hidden>○</div>}
      <div className="pg-state-title">{title}</div>
      {hint && <div className="pg-state-hint">{hint}</div>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry, retryLabel }: { message: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <div className="pg-state pg-state-error" role="alert">
      <div className="pg-state-icon" aria-hidden>!</div>
      <div className="pg-state-title">{message}</div>
      {onRetry && (
        <button type="button" className="pg-btn pg-btn-sm" onClick={onRetry}>{retryLabel || 'Retry'}</button>
      )}
    </div>
  );
}

export function Pager({ page, totalPages, onChange, t, total }: {
  page: number; totalPages: number; onChange: (p: number) => void; t: T; total: number;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav className="pg-pager" aria-label={t('pager.label')}>
      <button type="button" className="pg-btn pg-btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {t('pager.prev')}
      </button>
      <span className="pg-pager-info" aria-live="polite">
        {t('pager.info', { page, pages: totalPages, total })}
      </span>
      <button type="button" className="pg-btn pg-btn-sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        {t('pager.next')}
      </button>
    </nav>
  );
}

/* ---------- one small fetch hook so every screen has loading, error and retry ---------- */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    fn()
      .then((d) => { if (alive) { setData(d); setLoading(false); } })
      .catch(() => { if (alive) { setError(true); setLoading(false); } });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);
  return { data, error, loading, reload };
}

/* ---------- per-screen title, description and Open Graph tags ---------- */
// Screens stay mounted once opened, so only the visible one may own the title.
export const ScreenActive = createContext(true);

export function useMeta({ title, description }: { title: string; description: string }) {
  const active = useContext(ScreenActive);
  useEffect(() => {
    if (!active) return;
    document.title = title;
    const set = (selector: string, attr: 'name' | 'property', key: string, value: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', value);
    };
    set('meta[name="description"]', 'name', 'description', description);
    set('meta[property="og:title"]', 'property', 'og:title', title);
    set('meta[property="og:description"]', 'property', 'og:description', description);
  }, [title, description, active]);
}
