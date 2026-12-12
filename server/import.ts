// Spreadsheet import: column mapping and per-row validation.
// Pure functions, no I/O, so the same rules run in the API and in the tests.
import { normalizePlate, normalizeContainer, normalizeDigits } from './checks.ts';

// Each field lists the header spellings we accept, English and Arabic.
// Anything else is reported back so the screen can say which column is wrong.
export const FIELDS = {
  ref: ['reference', 'ref', 'booking', 'booking ref', 'booking reference', 'رقم الحجز', 'المرجع', 'مرجع الحجز'],
  plate: ['plate', 'truck plate', 'plate no', 'النمرة', 'نمرة السيارة', 'لوحة السيارة'],
  container: ['container', 'container no', 'container number', 'الحاوية', 'رقم الحاوية'],
  company: ['company', 'transporter', 'carrier', 'الشركة', 'شركة النقل'],
  driver: ['driver', 'driver name', 'السائق', 'اسم السائق'],
  driverPhone: ['phone', 'driver phone', 'mobile', 'الهاتف', 'هاتف السائق', 'الموبايل'],
  weightKg: ['weight', 'weight kg', 'weight (kg)', 'gross weight', 'الوزن', 'الوزن كجم', 'الوزن (كجم)'],
  arrival: ['arrival', 'arrival time', 'scheduled', 'appointment', 'date', 'الوصول', 'موعد الوصول', 'التاريخ'],
  gate: ['gate', 'بوابة', 'البوابة'],
  cargo: ['cargo', 'goods', 'الشحنة', 'نوع الشحنة']
};

type Field = keyof typeof FIELDS;
type Columns = Partial<Record<Field, number>>;
type ImportIssue = { code: string; value?: string | number };
const REQUIRED: readonly Field[] = ['ref', 'plate', 'container', 'company', 'driver', 'weightKg', 'arrival'];

const fold = (v: unknown) => String(v == null ? '' : v)
  .replace(/\uFEFF/g, '')
  .replace(/[\u064B-\u065F\u0670]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\s\u00A0]+/g, ' ').trim().toLowerCase();

const ALIAS = new Map<string, Field>();
function isField(key: string): key is Field { return Object.hasOwn(FIELDS, key); }
for (const field of Object.keys(FIELDS).filter(isField)) {
  for (const alias of FIELDS[field]) ALIAS.set(fold(alias), field);
}

// ISO 6346 check digit: letters take values 10..38 skipping multiples of 11,
// then each position is weighted 2^0..2^9 and the sum mod 11 gives the digit.
const LETTER_VALUE: Record<string, number> = {};
{
  let v = 10;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (v % 11 === 0) v += 1;
    LETTER_VALUE[ch] = v;
    v += 1;
  }
}

export function containerCheckDigit(code: unknown) {
  const c = normalizeContainer(code);
  if (!/^[A-Z]{4}\d{7}$/.test(c)) return null;
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const ch = c[i];
    const val = ch === undefined ? undefined : /\d/.test(ch) ? Number(ch) : LETTER_VALUE[ch];
    if (val === undefined) return null;
    sum += val * Math.pow(2, i);
  }
  return (sum % 11) % 10;
}

export function isValidContainer(code: unknown) {
  const c = normalizeContainer(code);
  const digit = containerCheckDigit(c);
  return digit !== null && digit === Number(c[10]);
}

// Egyptian plates carry letters and digits in any order, in Arabic or Latin.
export function isValidPlate(plate: unknown) {
  const p = normalizePlate(plate);
  if (p.length < 5 || p.length > 11) return false;
  const digits = (p.match(/\d/g) || []).length;
  const letters = p.length - digits;
  return digits >= 3 && letters >= 2;
}

export function parseWeight(v: unknown) {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
  const s = String(v == null ? '' : v).replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[,\s]/g, '').replace(/كجم|kg/gi, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Accepts a real date cell, ISO text, or day/month/year text, with or without
// a time. Ambiguous numeric dates are read day-first, which is how the demo
// sheet and Egyptian paperwork write them.
export function parseArrival(v: unknown) {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === 'number') {
    // Excel serial date (days since 1899-12-30).
    const ms = Math.round((v - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const s = String(v == null ? '' : v).trim()
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (!s) return null;
  // A spreadsheet saved by Excel can hand the date over as its serial number
  // (days since 1899-12-30), sometimes as text. Treat a number in the range a
  // real booking date falls in as a serial, not as a year.
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 60000) {
      const d = new Date(Math.round((serial - 25569) * 86400 * 1000));
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]),
      Number(iso[4] || 0), Number(iso[5] || 0));
    // Reject dates the calendar rolls over, such as 31 February.
    if (d.getDate() !== Number(iso[3]) || d.getMonth() !== Number(iso[2]) - 1) return null;
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2}))?/);
  if (dmy) {
    const year = Number(dmy[3]) < 100 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
    const d = new Date(year, Number(dmy[2]) - 1, Number(dmy[1]), Number(dmy[4] || 0), Number(dmy[5] || 0));
    if (d.getDate() !== Number(dmy[1]) || d.getMonth() !== Number(dmy[2]) - 1) return null;
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

// headerRow: array of cell values. Returns the column index of each known
// field plus the headers we could not place.
export function mapColumns(headerRow: readonly unknown[] = []) {
  const columns: Columns = {};
  const unknown: { index: number; header: string }[] = [];
  headerRow.forEach((raw, index) => {
    const field = ALIAS.get(fold(raw));
    if (field && columns[field] === undefined) columns[field] = index;
    else if (String(raw == null ? '' : raw).trim()) unknown.push({ index, header: String(raw).trim() });
  });
  const missing = REQUIRED.filter((f) => columns[f] === undefined);
  return { columns, unknown, missing };
}

const text = (v: unknown) => String(v == null ? '' : v).replace(/[\s\u00A0]+/g, ' ').trim();

// Rows are validated against the file itself and against the bookings that
// already exist. A row is 'ok', 'warn' (imports, with a note) or 'error'
// (skipped, with a reason the screen shows in the reader's language).
export function validateRows(rows: readonly (readonly unknown[])[] = [], columns: Columns = {}, { existingRefs = [], existingPlates = [], now = new Date() }: {existingRefs?: readonly string[]; existingPlates?: readonly string[]; now?: Date} = {}) {
  const existingRefSet = new Set(existingRefs.map((r) => String(r).toUpperCase()));
  const existingPlateSet = new Set(existingPlates.map((p) => normalizePlate(p)));
  const seenRefs = new Set();
  const seenKeys = new Set();
  return rows.map((cells, index) => {
    const rowNo = index + 2; // sheet row: row 1 is the header
    const cell = (field: Field): unknown => {
      const index = columns[field];
      return index === undefined ? '' : cells[index];
    };
    const notes: ImportIssue[] = [];
    const errors: ImportIssue[] = [];

    const data = {
      ref: text(cell('ref')).toUpperCase(),
      plate: text(cell('plate')),
      container: normalizeContainer(cell('container')),
      company: text(cell('company')),
      driver: text(cell('driver')),
      driverPhone: text(cell('driverPhone')),
      weightKg: parseWeight(cell('weightKg')),
      arrival: parseArrival(cell('arrival')),
      gate: text(cell('gate')).toUpperCase() || 'G1',
      cargo: text(cell('cargo'))
    };

    if (!data.ref) errors.push({ code: 'ref_missing' });
    else if (seenRefs.has(data.ref)) errors.push({ code: 'ref_duplicate_file', value: data.ref });
    else if (existingRefSet.has(data.ref)) errors.push({ code: 'ref_duplicate_existing', value: data.ref });

    if (!data.plate) errors.push({ code: 'plate_missing' });
    else if (!isValidPlate(data.plate)) errors.push({ code: 'plate_bad', value: data.plate });

    if (!data.container) errors.push({ code: 'container_missing' });
    else if (!isValidContainer(data.container)) errors.push({ code: 'container_bad', value: data.container });

    if (!data.company) errors.push({ code: 'company_missing' });
    if (!data.driver) errors.push({ code: 'driver_missing' });
    if (data.weightKg === null) errors.push({ code: 'weight_bad', value: text(cell('weightKg')) });
    if (!data.arrival) errors.push({ code: 'date_bad', value: text(cell('arrival')) });

    if (data.arrival && data.arrival.getTime() < now.getTime() - 12 * 3600 * 1000) {
      notes.push({ code: 'date_past' });
    }
    if (!/^G[1-3]$/.test(data.gate)) {
      notes.push({ code: 'gate_unknown', value: data.gate });
      data.gate = 'G1';
    }

    const key = normalizePlate(data.plate) + '|' + data.container;
    if (data.plate && data.container) {
      if (seenKeys.has(key)) errors.push({ code: 'row_duplicate_file' });
      else if (existingPlateSet.has(normalizePlate(data.plate))) notes.push({ code: 'plate_exists' });
    }

    if (data.ref) seenRefs.add(data.ref);
    if (data.plate && data.container) seenKeys.add(key);

    return {
      rowNo,
      data,
      errors,
      notes,
      status: errors.length ? 'error' as const : notes.length ? 'warn' as const : 'ok' as const
    };
  });
}
