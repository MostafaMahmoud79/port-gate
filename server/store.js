// In-memory data store with hash indexes on the fields the app queries.
// In a real deployment these are the columns that carry a database index;
// here they are Maps so lookups stay O(1) instead of scanning every booking.
import { buildSeed } from './seed.js';
import * as audit from './audit.js';

const idx = {
  byId: new Map(),
  byRef: new Map(),
  byPlate: new Map(),
  byStatus: new Map(),   // status -> Set(booking id)
  byGate: new Map(),     // gate   -> Set(booking id)
  checkinById: new Map(),
  checkinByBooking: new Map(), // bookingId -> checkin (one check-in per trip)
  attachmentsByBooking: new Map() // bookingId -> attachment[]
};

let db = null;

const bucket = (map, key, value) => {
  if (!map.has(key)) map.set(key, new Set());
  map.get(key).add(value);
};
const unbucket = (map, key, value) => {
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
    if (!idx.attachmentsByBooking.has(a.bookingId)) idx.attachmentsByBooking.set(a.bookingId, []);
    idx.attachmentsByBooking.get(a.bookingId).push(a);
  }
}

function load() {
  db = buildSeed();
  db.attachments = [];
  reindex();
  audit.reset(db.audit || []);
  return db;
}

load();

export function reset() {
  return load();
}

export function get() {
  return db;
}

export function findBooking(idOrRef) {
  if (!idOrRef) return null;
  return idx.byId.get(idOrRef) || idx.byRef.get(idOrRef) || null;
}

export function findBookingByPlate(plate) {
  return idx.byPlate.get(plate) || null;
}

export function findCheckin(id) {
  return idx.checkinById.get(id) || null;
}

export function checkinFor(bookingId) {
  return idx.checkinByBooking.get(bookingId) || null;
}

export function addCheckin(c) {
  db.checkins.push(c);
  idx.checkinById.set(c.id, c);
  idx.checkinByBooking.set(c.bookingId, c);
  return c;
}

// Imported bookings arrive after the seed, so they go into the same indexes
// the rest of the app queries instead of only being appended to the list.
export function addBooking(b) {
  db.bookings.push(b);
  idx.byId.set(b.id, b);
  idx.byRef.set(b.ref, b);
  idx.byPlate.set(b.plate, b);
  bucket(idx.byStatus, b.status, b.id);
  bucket(idx.byGate, b.gate, b.id);
  return b;
}

export function updateBooking(id, patch) {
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
  if (patch.plate && patch.plate !== idx.byPlate.get(patch.plate)) idx.byPlate.set(b.plate, b);
  return b;
}

export function updateCheckin(id, patch) {
  const c = findCheckin(id);
  if (c) Object.assign(c, patch);
  return c;
}

export function addAttachment(a) {
  db.attachments.push(a);
  if (!idx.attachmentsByBooking.has(a.bookingId)) idx.attachmentsByBooking.set(a.bookingId, []);
  idx.attachmentsByBooking.get(a.bookingId).push(a);
  return a;
}

export function findAttachment(id) {
  return db.attachments.find((a) => a.id === id) || null;
}

export function removeAttachment(id) {
  const a = findAttachment(id);
  if (!a) return null;
  db.attachments = db.attachments.filter((x) => x.id !== id);
  const list = idx.attachmentsByBooking.get(a.bookingId) || [];
  idx.attachmentsByBooking.set(a.bookingId, list.filter((x) => x.id !== id));
  return a;
}

export function attachmentsFor(bookingId, stage) {
  const list = idx.attachmentsByBooking.get(bookingId) || [];
  return stage ? list.filter((a) => a.stage === stage) : list.slice();
}

export function nextPermitNo(ref) {
  const n = db.checkins.filter((c) => c.permitNo).length + 1;
  return 'PG-' + String(ref).replace(/\D/g, '') + '-' + String(n).padStart(4, '0');
}

export function statusCounts() {
  const out = {};
  for (const [status, set] of idx.byStatus) out[status] = set.size;
  return out;
}

// Server-side search, filter, sort and pagination over the indexed sets.
export function listBookings({ q = '', status = '', gate = '', page = 1, pageSize = 10 } = {}) {
  const needle = String(q).trim().toLowerCase();
  let candidates;
  if (status && idx.byStatus.has(status)) {
    candidates = [...idx.byStatus.get(status)].map((id) => idx.byId.get(id));
  } else if (gate && idx.byGate.has(gate)) {
    candidates = [...idx.byGate.get(gate)].map((id) => idx.byId.get(id));
  } else {
    candidates = db.bookings.slice();
  }
  if (needle) candidates = candidates.filter((b) => b.searchKey.includes(needle));

  const counts = { all: candidates.length, expected: 0, checked_in: 0, permitted: 0, exception: 0, rejected: 0 };
  for (const b of candidates) counts[b.status] = (counts[b.status] || 0) + 1;

  candidates.sort((a, b) => new Date(a.expectedArrival) - new Date(b.expectedArrival) || a.ref.localeCompare(b.ref));
  const total = candidates.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return { rows: candidates.slice(start, start + pageSize), total, totalPages, page: safePage, counts };
}

export function customsFiles() {
  return get().bookings.map((b) => b.customs).filter(Boolean);
}
