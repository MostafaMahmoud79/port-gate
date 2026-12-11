// Theme: follows the system preference until the user picks one, then the pick
// wins and is remembered. Dark styles live in their own stylesheet so a light
// visitor never downloads them.
export type Theme = 'light' | 'dark';

const KEY = 'pg_theme';
let darkCss: Promise<unknown> | null = null;

export function systemTheme(): Theme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function storedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'dark' || v === 'light' ? v : null;
  } catch { return null; }
}

export function initialTheme(): Theme {
  return storedTheme() || systemTheme();
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  if (theme === 'dark') {
    if (!darkCss) darkCss = import('./theme-dark.css');
    darkCss.catch(() => { darkCss = null; });
  }
}

export function setTheme(theme: Theme) {
  try { localStorage.setItem(KEY, theme); } catch { /* private mode */ }
  applyTheme(theme);
}

export function toggleTheme(current: Theme): Theme {
  const next: Theme = current === 'dark' ? 'light' : 'dark';
  setTheme(next);
  return next;
}
