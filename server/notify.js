// In-app notifications. Real server state: every entry is derived from what
// actually happened in the store, keyed so a repeated sync cannot duplicate it,
// and read state is kept per user so the badge survives a refresh.
import * as store from './store.js';

const entries = new Map(); // key -> { id, at, kind, ref, bookingId, roles[], readBy:Set }
const users = new Map(); // username -> Set(key)

const ROLES = {
  booking_created: ['supervisor', 'manager'],
  exception_raised: ['supervisor', 'manager'],
  exception_decided: ['guard', 'supervisor', 'manager'],
  permit_issued: ['supervisor', 'manager'],
  customs_released: ['supervisor', 'manager'],
  grace_passed: ['supervisor', 'manager'],
  window_missed: ['supervisor', 'manager']
};

export const KINDS = Object.keys(ROLES);

function add(key, kind, ref, bookingId, at) {
  if (entries.has(key)) return entries.get(key);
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
    if (f.releasedAt) add('customs_released:' + f.bookingId, 'customs_released', f.declarationNo || f.bookingRef, f.bookingId, f.releasedAt);
  }
  return entries.size;
}

export function raise(kind, ref, bookingId, at = new Date().toISOString()) {
  return add(kind + ':' + bookingId, kind, ref, bookingId, at);
}

export function listFor(username, role, prefs = null) {
  sync();
  const seen = users.get(username) || new Set();
  const rows = [...entries.values()]
    .filter((e) => e.roles.includes(role))
    .filter((e) => !prefs || prefs[e.kind] !== false)
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .map((e) => ({ id: e.id, kind: e.kind, ref: e.ref, bookingId: e.bookingId, at: e.at, read: seen.has(e.key) }));
  return { rows, unread: rows.filter((r) => !r.read).length };
}

export function markRead(username, id) {
  const entry = [...entries.values()].find((e) => e.id === id);
  if (!entry) return false;
  if (!users.has(username)) users.set(username, new Set());
  users.get(username).add(entry.key);
  return true;
}

export function markAll(username, role) {
  if (!users.has(username)) users.set(username, new Set());
  const set = users.get(username);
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
