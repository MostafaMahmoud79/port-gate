// Reuse the last screen data within this page only, never across browser sessions.
import { parseAnalytics, parseBooking, parseBookingsPage, parseDashboard, parseEscalation, parseQueueGate, schema } from './api-contracts';
import { list } from './parse';

const decoders = {
  analytics: parseAnalytics, bookings: parseBookingsPage, dashboard: parseDashboard,
  'checkin:waiting': list(parseBooking), exceptions: list(parseBooking),
  queue: list(parseQueueGate), escalations: list(parseEscalation), suggest: schema.suggest,
};
type Key = keyof typeof decoders;
type Cached<K extends Key> = ReturnType<(typeof decoders)[K]>;
const cache = new Map<Key, unknown>();

export function readCache<K extends Key>(key: K): Cached<K> | null;
export function readCache(key: Key) {
  if (!cache.has(key)) return null;
  try { return decoders[key](cache.get(key)); }
  catch { cache.delete(key); return null; }
}

export function writeCache<K extends Key>(key: K, value: Cached<K>): void {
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
