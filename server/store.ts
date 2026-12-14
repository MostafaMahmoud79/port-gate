// In-memory data store with hash indexes on the fields the app queries.
// In a real deployment these are the columns that carry a database index;
// here they are Maps so lookups stay O(1) instead of scanning every booking.
import { buildSeed } from './seed.ts';
import { kvFromEnv, type Kv } from './persistence.ts';
import type { AuditEntry } from './audit.ts';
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

let db: Seed & { attachments: Attachment[] };
const kv: Kv | null = kvFromEnv();
const K = { booking: 'pg:booking:', checkin: 'pg:checkin:', attachment: 'pg:attachment:', audit: 'pg:audit:', version: 'pg:version', auditSeq: 'pg:auditseq' };
let hydrated = false;
let seenVersion: string | null = null;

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

const failed = new Set<string>();

// One record, one key. Errors are loud and remembered so a broken store is not
// a silent no-op, but a failed save never takes a request down with it.
function bumpVersion() {
  if (!kv) return;
  kv.incr(K.version).catch((e: unknown) => console.error('store: version bump failed', e instanceof Error ? e.message : e));
}

function put(key: string, value: unknown) {
  if (!kv) return;
  bumpVersion();
  kv.set(key, JSON.stringify(value)).catch((e: unknown) => {
    if (!failed.has(key)) {
      failed.add(key);
      console.error('store: save ' + key + ' failed', e instanceof Error ? e.message : e);
    }
  });
}

function drop(key: string) {
  if (!kv) return;
  bumpVersion();
  kv.del(key).catch((e: unknown) => console.error('store: delete ' + key + ' failed', e instanceof Error ? e.message : e));
}

const saveBooking = (b: Booking) => put(K.booking + b.id, b);
const saveCheckin = (c: Checkin) => put(K.checkin + c.id, c);
const saveAttachment = (a: Attachment) => put(K.attachment + a.id, a);
const auditKey = (seq: number) => K.audit + String(seq).padStart(6, '0');
const saveAudit = async (e: AuditEntry): Promise<void> => {
  if (!kv) return;
  bumpVersion();
  try {
    await kv.set(auditKey(e.seq), JSON.stringify(e));
  } catch (err: unknown) {
    if (!failed.has(auditKey(e.seq))) {
      failed.add(auditKey(e.seq));
      console.error('store: save ' + auditKey(e.seq) + ' failed', err instanceof Error ? err.message : err);
    }
  }
};

// Every appended entry is its own key, so two instances appending at once can
// never overwrite each other's history.
audit.onAppend(saveAudit);

const storedHash = async (seq: number): Promise<string> => {
  if (!kv || seq < 1) return '';
  const raw = await kv.get(auditKey(seq));
  return raw ? (JSON.parse(raw) as AuditEntry).hash : '';
};

// The counter must never sit below the entries already stored, or the next
// append would hand out a number that is taken and overwrite a record.
async function raiseAuditCounter(): Promise<void> {
  if (!kv) return;
  const stored = await kv.keys(K.audit + '*');
  const highest = stored.reduce((max, key) => Math.max(max, Number(key.slice(K.audit.length)) || 0), 0);
  const current = Number(await kv.get(K.auditSeq)) || 0;
  if (current < highest) await kv.set(K.auditSeq, String(highest));
}

// Sequence numbers come from a shared counter, and each entry chains onto the
// entry the store already holds for the number before it.
if (kv) {
  audit.useAllocator(async () => {
    const seq = await kv.incr(K.auditSeq);
    // A number is handed out a moment before its owner's record lands, so wait
    // for the record before this one instead of chaining onto nothing.
    let prevHash = seq > 1 ? await storedHash(seq - 1) : audit.GENESIS;
    for (let i = 0; !prevHash && i < 12; i++) {
      await new Promise((r) => setTimeout(r, 15));
      prevHash = await storedHash(seq - 1);
    }
    if (!prevHash) {
      const keys = await kv.keys(K.audit + '*');
      const below = keys
        .map((key) => Number(key.slice(K.audit.length)) || 0)
        .filter((n) => n > 0 && n < seq)
        .sort((a, b) => b - a)[0];
      prevHash = below ? await storedHash(below) : audit.GENESIS;
    }
    return { seq, prevHash };
  });
}

// Called once per process before the first request. An empty store means this
// is the first boot: the seed stands and is written out so the next instance
// reads the same world.
async function readAll(): Promise<void> {
  if (!kv) return;
  try {
    const [bookingKeys, checkinKeys, attachmentKeys, auditKeys] = await Promise.all([
      kv.keys(K.booking + '*'), kv.keys(K.checkin + '*'), kv.keys(K.attachment + '*'), kv.keys(K.audit + '*')
    ]);
    if (!bookingKeys.length && !checkinKeys.length && !attachmentKeys.length && !auditKeys.length) {
      // Awaited, because the counter below is read back from the store: the
      // seed has to be there before anything counts it.
      await Promise.all([
        ...db.bookings.map((b) => kv.set(K.booking + b.id, JSON.stringify(b))),
        ...db.checkins.map((c) => kv.set(K.checkin + c.id, JSON.stringify(c))),
        ...db.attachments.map((a) => kv.set(K.attachment + a.id, JSON.stringify(a))),
        ...audit.entriesSnapshot().map((e) => kv.set(auditKey(e.seq), JSON.stringify(e)))
      ]);
      // The seed occupies numbers 1..n, so the counter starts above them.
      await raiseAuditCounter();
      console.log('store: empty store, seeded ' + db.bookings.length + ' bookings');
      return;
    }
    const read = async <T>(keys: string[]): Promise<T[]> => {
      const values = await Promise.all(keys.map((k) => kv.get(k).catch(() => null)));
      return values.filter((v): v is string => typeof v === 'string').map((v) => JSON.parse(v) as T);
    };
    const [bookings, checkins, attachments, auditEntries] = await Promise.all([
      read<Booking>(bookingKeys), read<Checkin>(checkinKeys), read<Attachment>(attachmentKeys), read<AuditEntry>(auditKeys)
    ]);
    db = { ...db, bookings, checkins, attachments };
    reindex();
    if (auditEntries.length) audit.restore(auditEntries);
    else audit.reset(db.audit);
    const stamp = await kv.get(K.version);
    seenVersion = stamp;
    await raiseAuditCounter();
  } catch (e) {
    console.error('store: hydrate failed, serving the seed until the store answers', e instanceof Error ? e.message : e);
  }
}

export async function hydrate(): Promise<void> {
  if (hydrated) return;
  hydrated = true;
  if (!kv) return;
  await readAll();
}

// One cheap read per request: if another instance wrote anything since this one
// last looked, this instance reloads. Without it a warm instance answers from a
// copy that predates the carrier's booking, which is the bug the demo hit.
export async function refreshIfStale(): Promise<void> {
  if (!kv || !hydrated) return;
  try {
    const stamp = await kv.get(K.version);
    if (stamp !== null && stamp !== seenVersion) await readAll();
  } catch (e) {
    console.error('store: refresh failed', e instanceof Error ? e.message : e);
  }
}

export async function reset(): Promise<Seed & { attachments: Attachment[] }> {
  const seeded = load();
  // A check-in is only written back when its booking is still in the seed, so
  // the reset never leaves a check-in pointing at a booking that is gone.
  const keptCheckins = seeded.checkins.filter((c) => seeded.bookings.some((b) => b.id === c.bookingId));
  seeded.checkins = keptCheckins;
  db.checkins = keptCheckins;
  reindex();
  if (kv) {
    // Rewrite the seed and drop anything the demo created since. Awaited end to
    // end, because the caller records the reset in the trail straight after and
    // that entry must land on the seed, not on a counter still being put back.
    const keep = new Set(seeded.bookings.map((b) => K.booking + b.id));
    const seededAudit = audit.entriesSnapshot();
    const lastSeed = seededAudit.at(-1)?.seq ?? 0;
    const [auditKeys, bookingKeys, checkinKeys] = await Promise.all([
      kv.keys(K.audit + '*'), kv.keys(K.booking + '*'), kv.keys(K.checkin + '*')
    ]);
    const keepCheckin = new Set(keptCheckins.map((c) => K.checkin + c.id));
    const writes: Promise<void>[] = [
      ...seeded.bookings.map((b) => kv.set(K.booking + b.id, JSON.stringify(b))),
      ...keptCheckins.map((c) => kv.set(K.checkin + c.id, JSON.stringify(c))),
      ...seededAudit.map((e) => kv.set(auditKey(e.seq), JSON.stringify(e))),
      ...bookingKeys.filter((k) => !keep.has(k)).map((k) => kv.del(k)),
      ...checkinKeys.filter((k) => !keepCheckin.has(k)).map((k) => kv.del(k)),
      ...auditKeys.filter((k) => (Number(k.slice(K.audit.length)) || 0) > lastSeed).map((k) => kv.del(k)),
      kv.set(K.auditSeq, String(lastSeed))
    ];
    await Promise.all(writes.map((w) => w.catch((e: unknown) => console.error('store: reset write failed', e instanceof Error ? e.message : e))));
    bumpVersion();
  }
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
  saveCheckin(c);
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
  saveBooking(b);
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
  saveBooking(b);
  return b;
}

export function updateCheckin(id: string, patch: Partial<Checkin>) {
  const c = findCheckin(id);
  if (c) { Object.assign(c, patch); saveCheckin(c); }
  return c;
}

export function addAttachment(a: Attachment) {
  db.attachments.push(a);
  const list = idx.attachmentsByBooking.get(a.bookingId) ?? [];
  idx.attachmentsByBooking.set(a.bookingId, [...list, a]);
  saveAttachment(a);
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
  drop(K.attachment + id);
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
