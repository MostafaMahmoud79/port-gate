// Reuse the last screen data within this page only, never across browser sessions.
const cache = new Map<string, unknown>();

export function readCache<T>(key: string): T | null {
  return (cache.get(key) as T | undefined) ?? null;
}

export function writeCache<T>(key: string, value: T): void {
  cache.set(key, value);
}

export function purgeLegacyCache(): void {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith('pg_last_') || key.startsWith('pg_combo:'))
      .forEach((key) => localStorage.removeItem(key));
  } catch { /* storage unavailable */ }
}

export function clearCache(): void {
  cache.clear();
  purgeLegacyCache();
}
