// The last figures each screen painted, kept on the device so a cold open shows
// the shift as it stood instead of a skeleton, then refreshes behind it.
// Everything is namespaced and wiped on sign-out.
const PREFIX = 'pg_last_';
const MAX_BYTES = 220 * 1024;

type Entry<T> = { at: string; value: T };

const store = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

export function readCache<T>(key: string): T | null {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Entry<T>;
    return parsed && 'value' in parsed ? parsed.value : null;
  } catch {
    return null;
  }
}

export function cacheAge(key: string): string | null {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Entry<unknown>;
    return parsed?.at ?? null;
  } catch {
    return null;
  }
}

export function writeCache<T>(key: string, value: T): void {
  const s = store();
  if (!s) return;
  try {
    const raw = JSON.stringify({ at: new Date().toISOString(), value });
    // A big payload is not worth the quota: skip it rather than throw on save.
    if (raw.length > MAX_BYTES) return;
    s.setItem(PREFIX + key, raw);
  } catch {
    try {
      clearCache();
      s.setItem(PREFIX + key, JSON.stringify({ at: new Date().toISOString(), value }));
    } catch { /* private mode or full quota */ }
  }
}

export function clearCache(): void {
  const s = store();
  if (!s) return;
  try {
    Object.keys(s)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => s.removeItem(k));
  } catch { /* ignore */ }
}
