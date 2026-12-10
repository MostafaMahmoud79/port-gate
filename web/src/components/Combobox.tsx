import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type Props = {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  hint?: string;
  required?: boolean;
  autoFocus?: boolean;
  onRemember?: (v: string) => void;
  emptyLabel?: string;
  inputMode?: 'text' | 'numeric';
};

/**
 * A combobox, not a locked dropdown: type to filter, pick a known value,
 * or keep what you typed. Committed free values are remembered by the caller.
 */
export default function Combobox({
  id, label, value, onChange, options, placeholder, hint, required, autoFocus, onRemember, emptyLabel, inputMode
}: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = id + '-list';

  const filtered = useMemo(() => {
    const needle = value.trim().toLowerCase();
    const seen = new Set<string>();
    return options
      .filter((o) => o && (needle === '' || o.toLowerCase().includes(needle)))
      .filter((o) => (seen.has(o) ? false : (seen.add(o), true)))
      .slice(0, 40);
  }, [options, value]);

  useEffect(() => { setActive(-1); }, [value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const commit = useCallback((next: string) => {
    onChange(next);
    if (next.trim()) onRemember?.(next.trim());
    setOpen(false);
    setActive(-1);
  }, [onChange, onRemember]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(filtered.length - 1, i + 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === 'Enter') {
      if (open && active >= 0 && filtered[active]) {
        e.preventDefault();
        commit(filtered[active]);
      } else if (open) {
        e.preventDefault();
        commit(value);
      }
      return;
    }
    if (e.key === 'Escape') {
      if (open) { e.preventDefault(); setOpen(false); setActive(-1); }
      return;
    }
    if (e.key === 'Tab') setOpen(false);
  };

  return (
    <div className="pg-field pg-combo" ref={wrap}>
      <label className="pg-label" htmlFor={id}>{label}{required ? ' *' : ''}</label>
      <div className="pg-combo-box">
        <input
          id={id}
          ref={input}
          className="pg-input pg-input-mono"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? id + '-opt-' + active : undefined}
          aria-required={required || undefined}
          aria-describedby={hint ? id + '-hint' : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          inputMode={inputMode}
          value={value}
          placeholder={placeholder}
          onChange={(e) => { onChange(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          className="pg-combo-toggle"
          aria-label={label}
          tabIndex={-1}
          onClick={() => { setOpen((o) => !o); input.current?.focus(); }}
        >
          ▾
        </button>
      </div>
      {hint && <div className="pg-hint" id={id + '-hint'}>{hint}</div>}
      {open && (
        <ul className="pg-combo-list" id={listId} role="listbox" aria-label={label}>
          {filtered.length === 0 && <li className="pg-combo-empty" role="presentation">{emptyLabel || '—'}</li>}
          {filtered.map((o, i) => (
            <li
              key={o + i}
              id={id + '-opt-' + i}
              role="option"
              aria-selected={value === o}
              className={'pg-combo-option' + (i === active ? ' pg-combo-active' : '')}
              onMouseDown={(e) => { e.preventDefault(); commit(o); }}
              onMouseEnter={() => setActive(i)}
            >
              {o}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Keeps values the gate typed that were not in the seeded list, per field. */
export function useLearned(field: string, known: string[]) {
  const storageKey = 'pg_combo:' + field;
  const [extra, setExtra] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const remember = useCallback((v: string) => {
    if (!v) return;
    setExtra((list) => {
      if (list.includes(v) || known.includes(v)) return list;
      const next = [...list, v].slice(-60);
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* storage full, ignore */ }
      return next;
    });
  }, [known, storageKey]);
  return { options: [...known, ...extra], remember };
}
