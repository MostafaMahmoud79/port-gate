// Gate slot inventory and carrier self-booking.
//
// The gate runs three lanes, each with a slot every half hour between 06:00 and
// 22:00 Cairo time, three trucks per lane per slot. A carrier signs in with its
// own account and books one of those slots for a truck; the booking it creates
// is the same booking the guard checks in at the barrier, so the two sides can
// never disagree about who is expected and when.
import type { Booking, Localized } from './domain.ts';
import { normalizePlate } from './checks.ts';
import { containerCheckDigit } from './seed.ts';
import { buildCustomsFile } from './customs.ts';

export const GATE_IDS = ['G1', 'G2', 'G3'] as const;
export const SLOT_MINUTES = 30;
export const SLOT_CAPACITY = 3;
export const OPEN_HOUR = 6;
export const CLOSE_HOUR = 22;
export const DAYS_AHEAD = 13;

// What a truck is doing at the gate decides how much of the slot it can use:
// an empty return is quicker than an import move, and a reefer needs the lane
// that has the plug. Each service has its own cap inside the slot.
export const SERVICE_OPTIONS = [
  { key: 'import', ar: 'وارد', en: 'Import' },
  { key: 'export', ar: 'صادر', en: 'Export' },
  { key: 'empty', ar: 'حاوية فاضية', en: 'Empty return' },
  { key: 'reefer', ar: 'مبردة', en: 'Reefer' }
] as const;

export type Gate = (typeof GATE_IDS)[number];
type Service = (typeof SERVICE_OPTIONS)[number];
type SlotState = 'open' | 'full' | 'past';
type Capacity = {booked: number; capacity: number; available: number; state: SlotState};
type Slot = Capacity & {gate: Gate; from: string; to: string; hour: number; minute: number; services: Partial<Record<Service['key'], Capacity>>};
export const GATE_SERVICES: Readonly<Record<Gate, readonly Service['key'][]>> = {
  G1: ['import', 'export'],
  G2: ['import', 'empty'],
  G3: ['reefer', 'export']
};

export const SERVICE_CAPACITY = { import: 2, export: 2, empty: 1, reefer: 1 };

export const CARGO_OPTIONS = [
  { key: 'containers', ar: 'حاويات وارد', en: 'Inbound containers' },
  { key: 'general', ar: 'بضائع عامة', en: 'General cargo' },
  { key: 'reefer', ar: 'بضائع مبردة', en: 'Refrigerated cargo' },
  { key: 'building', ar: 'مواد بناء', en: 'Building materials' },
  { key: 'steel', ar: 'لفائف صلب', en: 'Steel coils' },
  { key: 'food', ar: 'مواد غذائية', en: 'Foodstuff' }
];

const pad2 = (n: number) => String(n).padStart(2, '0');

/* Egypt runs on Africa/Cairo; the offset moves with DST, so every conversion
   goes through Intl instead of a fixed +02:00. */
const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo', hour12: false,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit'
});

export function cairoParts(date = new Date()) {
  const out: Record<string, string> = {};
  for (const p of partsFmt.formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = p.value;
  }
  return {
    year: Number(out.year), month: Number(out.month), day: Number(out.day),
    hour: Number(out.hour) % 24, minute: Number(out.minute), second: Number(out.second)
  };
}

export function cairoDateKey(date = new Date()) {
  const p = cairoParts(date);
  return p.year + '-' + pad2(p.month) + '-' + pad2(p.day);
}

function offsetMs(date: Date) {
  const p = cairoParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

// A wall-clock time in Cairo turned into the instant it happens.
export function cairoLocalToUtc(dateKey: string, hour: number, minute = 0) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  if (y === undefined || m === undefined || d === undefined) throw new RangeError('Expected a Cairo calendar date');
  const guess = Date.UTC(y, m - 1, d, hour, minute, 0);
  return new Date(guess - offsetMs(new Date(guess)));
}

export function parseDateKey(value: unknown) {
  const s = String(value || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
  return s;
}

export function dayBounds(dateKey: string) {
  const from = cairoLocalToUtc(dateKey, 0, 0);
  const to = new Date(from.getTime() + 24 * 3600 * 1000);
  return { from, to };
}

export function bookableDates(now = new Date()) {
  const out = [];
  const today = cairoDateKey(now);
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const key = cairoDateKey(new Date(cairoLocalToUtc(today, 12, 0).getTime() + i * 24 * 3600 * 1000));
    out.push(key);
  }
  return out;
}

// Every slot of one day for one lane, with what is already taken.
export function slotsFor(dateKey: string, bookings: readonly Booking[], now = new Date()) {
  const dates = bookableDates(now);
  if (!dates.includes(dateKey)) return null;
  const { from: dayFrom, to: dayTo } = dayBounds(dateKey);

  const taken = new Map<string, number>(); // gate|from -> count
  const takenByService = new Map<string, number>(); // gate|from|service -> count
  for (const b of bookings) {
    const at = new Date(b.expectedArrival).getTime();
    if (!(at >= dayFrom.getTime() && at < dayTo.getTime())) continue;
    const p = cairoParts(new Date(at));
    const startMin = Math.floor((p.hour * 60 + p.minute) / SLOT_MINUTES) * SLOT_MINUTES;
    const key = b.gate + '|' + startMin;
    taken.set(key, (taken.get(key) || 0) + 1);
    const service = b.service?.key || 'import';
    takenByService.set(key + '|' + service, (takenByService.get(key + '|' + service) || 0) + 1);
  }

  const gates = GATE_IDS.map((gate) => {
    const rows: Slot[] = [];
    for (let min = OPEN_HOUR * 60; min < CLOSE_HOUR * 60; min += SLOT_MINUTES) {
      const hour = Math.floor(min / 60);
      const minute = min % 60;
      const start = cairoLocalToUtc(dateKey, hour, minute);
      const end = new Date(start.getTime() + SLOT_MINUTES * 60000);
      const booked = taken.get(gate + '|' + min) || 0;
      const past = end.getTime() <= now.getTime();
      const services: Slot['services'] = {};
      for (const key of GATE_SERVICES[gate]) {
        const used = takenByService.get(gate + '|' + min + '|' + key) || 0;
        const free = Math.min(SLOT_CAPACITY - booked, (SERVICE_CAPACITY[key] || SLOT_CAPACITY) - used);
        services[key] = {
          booked: used,
          capacity: Math.min(SERVICE_CAPACITY[key] || SLOT_CAPACITY, SLOT_CAPACITY),
          available: Math.max(0, free),
          state: past ? 'past' : free <= 0 ? 'full' : 'open'
        };
      }
      rows.push({
        gate,
        from: start.toISOString(),
        to: end.toISOString(),
        hour,
        minute,
        capacity: SLOT_CAPACITY,
        booked,
        available: Math.max(0, SLOT_CAPACITY - booked),
        state: past ? 'past' : booked >= SLOT_CAPACITY ? 'full' : 'open',
        services
      });
    }
    const open = rows.filter((r) => r.state === 'open').length;
    const services = (GATE_SERVICES[gate]).map((key) => ({
      key,
      capacity: rows.reduce((n, r) => n + (r.services[key]?.capacity || 0), 0),
      open: rows.filter((r) => r.services[key]?.state === 'open').length
    }));
    return { gate, slots: rows, open, capacity: rows.length * SLOT_CAPACITY, services };
  });

  return {
    date: dateKey,
    dates,
    gates,
    slotMinutes: SLOT_MINUTES,
    capacity: SLOT_CAPACITY,
    services: SERVICE_OPTIONS,
    openFrom: OPEN_HOUR,
    openTo: CLOSE_HOUR,
    cargo: CARGO_OPTIONS,
    generatedAt: new Date().toISOString()
  };
}

export function cargoByKey(key: unknown) {
  const hit = CARGO_OPTIONS.find((c) => c.key === key);
  return hit ? { ar: hit.ar, en: hit.en } : null;
}

// ISO 6346: four letters, six digits, then the check digit that those ten
// characters produce. A label that fails this is a typo, not a container.
export function containerValid(raw: unknown) {
  const c = String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!/^[A-Z]{4}\d{7}$/.test(c)) return false;
  return containerCheckDigit(c.slice(0, 10)) === c[10];
}

export function validateBooking(body: unknown, { bookings, date, gate, from }: { bookings: readonly Booking[]; date: string | null; gate: Gate | null; from: string | null }) {
  const errors: {field: string; code: string}[] = [];
  const fail = (field: string, code: string) => errors.push({ field, code });
  const read = (key: string): unknown => body && typeof body === 'object' ? Object.getOwnPropertyDescriptor(body, key)?.value : undefined;

  const plate = String(read('plate') ?? '').trim();
  const normalized = normalizePlate(plate);
  if (normalized.length < 6 || normalized.length > 14) fail('plate', 'invalid_plate');
  else if ((normalized.match(/\d/g) || []).length < 3) fail('plate', 'invalid_plate');

  const container = String(read('container') ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!containerValid(container)) fail('container', 'invalid_container');

  const driverName = String(read('driverName') ?? '').trim();
  if (driverName.length < 3 || driverName.length > 60) fail('driverName', 'invalid_driver');

  const driverId = String(read('driverId') ?? '').replace(/\D/g, '');
  if (driverId.length !== 14) fail('driverId', 'invalid_driver_id');

  const phoneDigits = String(read('driverPhone') ?? '').replace(/\D/g, '');
  if (phoneDigits.length < 10 || phoneDigits.length > 15) fail('driverPhone', 'invalid_phone');

  const weightKg = Number(read('weightKg'));
  if (!Number.isFinite(weightKg) || weightKg < 1000 || weightKg > 40000) fail('weightKg', 'invalid_weight');

  const cargo = cargoByKey(read('cargo'));
  if (!cargo) fail('cargo', 'invalid_cargo');

  const serviceKey = String(read('service') || 'import');
  const service = SERVICE_OPTIONS.find((x) => x.key === serviceKey) || null;
  if (!service) fail('service', 'invalid_service');
  else if (gate && !(GATE_SERVICES[gate]).includes(service.key)) fail('service', 'service_not_on_gate');

  if (!date || !gate || !from) fail('slot', 'invalid_slot');

  if (date && gate && from) {
    const slot = slotsFor(date, bookings)?.gates.find((g) => g.gate === gate)?.slots.find((s) => s.from === from);
    if (!slot) fail('slot', 'slot_outside_grid');
    else if (slot.state === 'past') fail('slot', 'slot_past');
    else if (slot.state === 'full') fail('slot', 'slot_full');
    else if (service && slot.services[service.key]?.state !== 'open') fail('slot', 'service_slot_full');
  }

  const dup = bookings.find((b) => String(b.container).toUpperCase() === container && cairoDateKey(new Date(b.expectedArrival)) === date);
  if (dup) fail('container', 'container_already_booked');

  return { errors, value: { plate, container, driverName, driverId, phone: String(read('driverPhone') ?? '').trim(), weightKg, cargo, service } };
}

// The booking a carrier's own slot becomes: same shape as a seeded booking, so
// every existing screen (guard check-in, exceptions, reports, registry) works on
// it without a special case.
type CarrierValue = ReturnType<typeof validateBooking>['value'];
export function buildCarrierBooking({ id, ref, slot, value, company, createdAt = new Date() }: {
  id: string; ref: string; slot: Slot; value: CarrierValue; company: Localized; createdAt?: Date;
}): Booking {
  if (!value.cargo || !value.service) throw new Error('Validated cargo and service are required');
  const booking: Booking = {
    id,
    ref,
    plate: value.plate,
    driver: { ar: value.driverName, en: value.driverName },
    phone: value.phone,
    company,
    container: value.container,
    cargo: value.cargo,
    service: value.service,
    expectedWeightKg: Math.round(value.weightKg),
    expectedArrival: slot.from,
    appointmentWindow: { from: slot.from, to: slot.to },
    driverId: value.driverId || '',
    cargoReleased: true,
    hourlyRate: 850,
    gate: slot.gate,
    status: 'expected',
    source: 'carrier',
    createdAt: createdAt.toISOString(),
    shippingLine: company,
    sealNo: '',
    blNo: '',
    dock: 'B' + ((Number(String(ref).replace(/\D/g, '')) % 4) + 1),
    truckType: { ar: 'شاسيه حاوية', en: 'Container chassis' },
    priority: 'normal',
    searchKey: ''
  };
  booking.searchKey = [
    booking.ref, booking.plate, booking.container,
    booking.company.ar, booking.company.en, booking.driver.ar, booking.driver.en,
    booking.cargo.ar, booking.cargo.en
  ].join(' ').toLowerCase();
  // A slot is only bookable for cargo the customs file already released, so the
  // file exists from the start and stands at "released".
  const file = buildCustomsFile(booking, Number(String(ref).replace(/\D/g, '')) || 0, createdAt);
  const at = createdAt.toISOString();
  file.steps = file.steps.map((s) => ({ ...s, state: 'done', at: s.at || at }));
  file.documents = file.documents.map((d) => ({ ...d, received: true, receivedAt: d.receivedAt || at }));
  file.releaseStatus = 'released';
  file.releasedAt = at;
  file.amendments = [];
  file.rejections = [];
  booking.customsFile = file;
  return booking;
}
