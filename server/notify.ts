// In-app notifications. Real server state: every entry is derived from what
// actually happened in the store, keyed so a repeated sync cannot duplicate it,
// and read state is kept per user so the badge survives a refresh.
import * as store from './store.ts';
import type { Role } from './domain.ts';

type Kind = keyof typeof ROLES;
type Entry = { id: string; key: string; kind: Kind; ref: string; bookingId: string; at: string; roles: readonly Role[] };
const entries = new Map<string, Entry>(); // key -> { id, at, kind, ref, bookingId, roles[], readBy:Set }
const users = new Map<string, Set<string>>(); // username -> Set(key)

const ROLES = {
  booking_created: ['supervisor', 'manager'],
  exception_raised: ['supervisor', 'manager'],
  exception_decided: ['guard', 'supervisor', 'manager'],
  permit_issued: ['supervisor', 'manager'],
  customs_released: ['supervisor', 'manager'],
  grace_passed: ['supervisor', 'manager'],
  window_missed: ['supervisor', 'manager']
} as const satisfies Record<string, readonly Role[]>;

export const KINDS = Object.keys(ROLES);

function add(key: string, kind: Kind, ref: string, bookingId: string, at: string) {
  const current = entries.get(key);
  if (current) return current;
  const entry = { id: 'NT-' + entries.size.toString().padStart(4, '0'), key, kind, ref, bookingId, at, roles: ROLES[kind] || [] };
  entries.set(key, entry);
  return entry;
}

// Anything derived from the data itself is rebuilt on every sync; the keys make
// it idempotent, so an entry appears once and stays.
export function sync() {
  const { bookings, checkins } = store.get();

  for (const b of bookings) {
    if (b.status === 'exception') add('exception_raised:' + b.id, 'exception_raised', b.ref, b.id, b.updatedAt || b.createdAt || new Date().toISOString());
    if (b.status === 'rejected') add('exception_decided:' + b.id, 'exception_decided', b.ref, b.id, b.updatedAt || new Date().toISOString());
  }

  for (const c of checkins) {
    if (c.permitNo && c.permitAt) add('permit_issued:' + c.bookingId, 'permit_issued', c.permitNo, c.bookingId, c.permitAt);
  }

  const now = Date.now();
  for (const b of bookings) {
    const arrival = new Date(b.expectedArrival).getTime();
    const win = b.appointmentWindow ? new Date(b.appointmentWindow.to).getTime() : null;
    if (win && now > win && b.status === 'expected') add('window_missed:' + b.id, 'window_missed', b.ref, b.id, new Date(win).toISOString());
    if (b.status === 'checked_in' && arrival && now - arrival > 45 * 60000) {
      add('grace_passed:' + b.id, 'grace_passed', b.ref, b.id, new Date(arrival + 45 * 60000).toISOString());
    }
  }

  const files = store.customsFiles();
  for (const f of files) {
    if (f.releasedAt) add('customs_released:' + f.bookingId, 'customs_released', f.declarationNo, f.bookingId, f.releasedAt);
  }
  return entries.size;
}

export function raise(kind: Kind, ref: string, bookingId: string, at = new Date().toISOString()) {
  return add(kind + ':' + bookingId, kind, ref, bookingId, at);
}

export function listFor(username: string, role: Role, prefs: Partial<Record<Kind, boolean>> | null = null) {
  sync();
  const seen = users.get(username) || new Set();
  const rows = [...entries.values()]
    .filter((e) => e.roles.includes(role))
    .filter((e) => !prefs || prefs[e.kind] !== false)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .map((e) => ({ id: e.id, kind: e.kind, ref: e.ref, bookingId: e.bookingId, at: e.at, read: seen.has(e.key) }));
  return { rows, unread: rows.filter((r) => !r.read).length };
}

export function markRead(username: string, id: string) {
  const entry = [...entries.values()].find((e) => e.id === id);
  if (!entry) return false;
  const set = users.get(username) ?? new Set<string>();
  set.add(entry.key);
  users.set(username, set);
  return true;
}

export function markAll(username: string, role: Role) {
  const set = users.get(username) ?? new Set<string>();
  users.set(username, set);
  let n = 0;
  for (const e of entries.values()) {
    if (e.roles.includes(role) && !set.has(e.key)) { set.add(e.key); n += 1; }
  }
  return n;
}

export function reset() {
  entries.clear();
  users.clear();
}
