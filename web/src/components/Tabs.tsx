import { ReactNode, useEffect, useRef, useState } from 'react';

export type TabDef = { id: string; label: string; content: ReactNode };

/**
 * Real tabs: tablist/tab/tabpanel roles, arrow-key navigation (direction aware),
 * Home/End, the selected tab kept in the URL so a link opens the right one, and
 * every panel stays mounted so switching back keeps its state.
 */
export default function Tabs({
  id, tabs, label, className = ''
}: { id: string; tabs: TabDef[]; label: string; className?: string }) {
  const [active, setActive] = useState<string>(() => {
    if (typeof window === 'undefined') return tabs[0]?.id ?? '';
    const q = new URLSearchParams(window.location.search).get('tab');
    return tabs.some((tab) => tab.id === q) ? (q as string) : tabs[0]?.id ?? '';
  });
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Keep the address bar in step without adding history entries.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('tab') === active) return;
    url.searchParams.set('tab', active);
    window.history.replaceState({}, '', url.toString());
  }, [active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex((tab) => tab.id === active);
    const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    const next = rtl ? 'ArrowLeft' : 'ArrowRight';
    const prev = rtl ? 'ArrowRight' : 'ArrowLeft';
    let target: number | null = null;
    if (e.key === next) target = (i + 1) % tabs.length;
    else if (e.key === prev) target = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') target = 0;
    else if (e.key === 'End') target = tabs.length - 1;
    if (target == null) return;
    e.preventDefault();
    const tab = tabs[target];
    if (!tab) return;
    setActive(tab.id);
    refs.current[tab.id]?.focus();
  };

  return (
    <div className={'pg-tabs ' + className}>
      <div className="pg-tablist" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={(el) => { refs.current[tab.id] = el; }}
            type="button"
            role="tab"
            id={`${id}-tab-${tab.id}`}
            className="pg-tab"
            aria-selected={active === tab.id}
            aria-controls={`${id}-panel-${tab.id}`}
            tabIndex={active === tab.id ? 0 : -1}
            onClick={() => setActive(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${id}-panel-${tab.id}`}
          aria-labelledby={`${id}-tab-${tab.id}`}
          className="pg-tabpanel"
          hidden={active !== tab.id}
          tabIndex={0}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
