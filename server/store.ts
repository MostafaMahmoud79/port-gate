// In-memory data store with hash indexes on the fields the app queries.
// In a real deployment these are the columns that carry a database index;
// here they are Maps so lookups stay O(1) instead of scanning every booking.
import { buildSeed } from './seed.ts';
import { backendFromEnv } from './persistence.ts';
import type { Attachment, Booking, Checkin } from './domain.ts';
import * as audit from './audit.ts';

const idx = {
  byId: new Map<string, Booking>(),
  byRef: new Map<string, Booking>(),
  byPlate: new Map<string, Booking>(),
  byStatus: new Map<string, Set<string>>(),   // status -> Set(booking id)
  byGate: new Map<string, Set<string>>(),     // gate   -> Set(booking id)
  checkinById: new Map<string, Checkin>(),
  checkinByBooking: new Map<string, Checkin>(), // bookingId -> checkin (one check-in per trip)
  attachmentsByBooking: new Map<string, Attachment[]>() // bookingId -> attachment[]
};

type Seed = ReturnType<typeof buildSeed>;
export type Snapshot = { bookings: Seed['bookings']; checkins: Seed['checkins']; attachments: Attachment[]; audit: Seed['audit'] };

let db: Seed & { attachments: Attachment[] };
const backend = backendFromEnv<Snapshot>();
let hydrated = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

const bucket = (map: Map<string, Set<string>>, key: string, value: string) => {
  const set = map.get(key) ?? new Set<string>();
  set.add(value);
  map.set(key, set);
};
const unbucket = (map: Map<string, Set<string>>, key: string, value: string) => {
  const set = map.get(key);
  if (set) { set.delete(value); if (set.size === 0) map.delete(key); }
};

function reindex() {
  for (const map of Object.values(idx)) map.clear();
  for (const b of db.bookings) {
    idx.byId.set(b.id, b);
    idx.byRef.set(b.ref, b);
    idx.byPlate.set(b.plate, b);
    bucket(idx.byStatus, b.status, b.id);
    bucket(idx.byGate, b.gate, b.id);
  }
  for (const c of db.checkins) {
    idx.checkinById.set(c.id, c);
    idx.checkinByBooking.set(c.bookingId, c);
  }
  for (const a of db.attachments) {
    const list = idx.attachmentsByBooking.get(a.bookingId) ?? [];
    idx.attachmentsByBooking.set(a.bookingId, [...list, a]);
  }
}

function load() {
  db = { ...buildSeed(), attachments: [] };
  reindex();
  audit.reset(db.audit || []);
  return db;
}

load();

export function snapshot(): Snapshot {
  return { bookings: db.bookings, checkins: db.checkins, attachments: db.attachments, audit: db.audit };
}

// Writes are collected for a moment and sent once: a check-in touches several
// records, and the demo does not need a round trip per field.
function scheduleSave() {
  if (backend.name === 'memory' || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    backend.save(snapshot()).catch((e: unknown) => console.error('store: save failed', e instanceof Error ? e.message : e));
  }, 150);
}

// Called once per process before the first request. A missing snapshot means
// this is the first boot, and the seed stands.
export async function hydrate(): Promise<void> {
  if (hydrated) return;
  hydrated = true;
  if (backend.name === 'memory') return;
  try {
    const saved = await backend.load();
    if (!saved || !Array.isArray(saved.bookings) || !Array.isArray(saved.checkins)) return;
    db = { ...buildSeed(), bookings: saved.bookings, checkins: saved.checkins, attachments: saved.attachments ?? [], audit: saved.audit ?? [] };
    reindex();
    audit.reset(db.audit);
  } catch (e) {
    console.error('store: hydrate failed, serving the seed until the store answers', e instanceof Error ? e.message : e);
  }
}

export function reset() {
  const seeded = load();
  scheduleSave();
  return seeded;
}

export function get() {
  return db;
}

export function findBooking(idOrRef: string | null | undefined) {
  if (!idOrRef) return null;
  return idx.byId.get(idOrRef) || idx.byRef.get(idOrRef) || null;
}

export function findBookingByPlate(plate: string) {
  return idx.byPlate.get(plate) || null;
}

export function findCheckin(id: string | null | undefined) {
  if (!id) return null;
  return idx.checkinById.get(id) || null;
}

export function checkinFor(bookingId: string) {
  return idx.checkinByBooking.get(bookingId) || null;
}

export function addCheckin(c: Checkin) {
  db.checkins.push(c);
  idx.checkinById.set(c.id, c);
  idx.checkinByBooking.set(c.bookingId, c);
  scheduleSave();
  return c;
}

// Imported bookings arrive after the seed, so they go into the same indexes
// the rest of the app queries instead of only being appended to the list.
export function addBooking(b: Booking) {
  db.bookings.push(b);
  idx.byId.set(b.id, b);
  idx.byRef.set(b.ref, b);
  idx.byPlate.set(b.plate, b);
  bucket(idx.byStatus, b.status, b.id);
  bucket(idx.byGate, b.gate, b.id);
  scheduleSave();
  return b;
}

export function updateBooking(id: string, patch: Partial<Booking>) {
  const b = findBooking(id);
  if (!b) return null;
  if (patch.status && patch.status !== b.status) {
    unbucket(idx.byStatus, b.status, b.id);
    bucket(idx.byStatus, patch.status, b.id);
  }
  if (patch.gate && patch.gate !== b.gate) {
    unbucket(idx.byGate, b.gate, b.id);
    bucket(idx.byGate, patch.gate, b.id);
  }
  Object.assign(b, patch);
  if (patch.plate) idx.byPlate.set(b.plate, b);
  scheduleSave();
  return b;
}

export function updateCheckin(id: string, patch: Partial<Checkin>) {
  const c = findCheckin(id);
  if (c) { Object.assign(c, patch); scheduleSave(); }
  return c;
}

export function addAttachment(a: Attachment) {
  db.attachments.push(a);
  const list = idx.attachmentsByBooking.get(a.bookingId) ?? [];
  idx.attachmentsByBooking.set(a.bookingId, [...list, a]);
  scheduleSave();
  return a;
}

export function findAttachment(id: string | null | undefined) {
  return db.attachments.find((a) => a.id === id) || null;
}

export function removeAttachment(id: string) {
  const a = findAttachment(id);
  if (!a) return null;
  db.attachments = db.attachments.filter((x) => x.id !== id);
  const list = idx.attachmentsByBooking.get(a.bookingId) || [];
  idx.attachmentsByBooking.set(a.bookingId, list.filter((x) => x.id !== id));
  return a;
}

export function attachmentsFor(bookingId: string, stage?: Attachment['stage']) {
  const list = idx.attachmentsByBooking.get(bookingId) || [];
  return stage ? list.filter((a) => a.stage === stage) : list.slice();
}

export function nextPermitNo(ref: string) {
  const n = db.checkins.filter((c) => c.permitNo).length + 1;
  return 'PG-' + String(ref).replace(/\D/g, '') + '-' + String(n).padStart(4, '0');
}

export function statusCounts() {
  const out: Record<string, number> = {};
  for (const [status, set] of idx.byStatus) out[status] = set.size;
  return out;
}

// Server-side search, filter, sort and pagination over the indexed sets.
export function listBookings({ q = '', status = '', gate = '', page = 1, pageSize = 10 } = {}) {
  const needle = String(q).trim().toLowerCase();
  const byStatus = status ? idx.byStatus.get(status) : undefined;
  const byGate = gate ? idx.byGate.get(gate) : undefined;
  const matched = byStatus ?? byGate;
  let candidates = matched ? [...matched].flatMap((id) => {
    const value = idx.byId.get(id);
    return value ? [value] : [];
  }) : db.bookings.slice();
  if (needle) candidates = candidates.filter((b) => b.searchKey.includes(needle));

  const counts = { all: candidates.length, expected: 0, checked_in: 0, permitted: 0, exception: 0, rejected: 0 };
  for (const b of candidates) counts[b.status] = (counts[b.status] || 0) + 1;

  candidates.sort((a, b) => Date.parse(a.expectedArrival) - Date.parse(b.expectedArrival) || a.ref.localeCompare(b.ref));
  const total = candidates.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return { rows: candidates.slice(start, start + pageSize), total, totalPages, page: safePage, counts };
}

export function customsFiles() {
  return get().bookings.flatMap((b) => b.customsFile ? [{ ...b.customsFile, bookingId: b.id, bookingRef: b.ref }] : []);
}
