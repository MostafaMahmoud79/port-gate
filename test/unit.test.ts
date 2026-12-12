import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Booking } from '../server/domain.ts';

function present<T>(v: T | undefined | null): T {
  assert.ok(v !== undefined && v !== null);
  return v;
}
import { evaluate, normalizePlate, suggestReason, waiting, WAITING_GRACE_MIN } from '../server/checks.ts';
import { hashPassword, verifyPassword, signToken, verifyToken, sniffType, safeFilename } from '../server/security.ts';
import * as audit from '../server/audit.ts';
import { buildCustomsFile, standing, receiveDoc, releaseFile } from '../server/customs.ts';

const booking = {
  ref: 'BK-9001',
  plate: 'ر س ص 9928',
  container: 'MSCU4183729',
  driverId: '29100000009503',
  expectedWeightKg: 22000,
  hourlyRate: 850,
  cargoReleased: false,
  appointmentWindow: {
    from: new Date(Date.now() - 20 * 60000).toISOString(),
    to: new Date(Date.now() + 10 * 60000).toISOString()
  },
  expectedArrival: new Date().toISOString()
};

const good = { plate: 'ر س ص 9928', container: 'mscu4183729', driverId: '29100000009503', weightKg: 22000 };

test('plate comparison ignores spacing, case and Arabic letter variants', () => {
  assert.equal(normalizePlate('ر س ص ٩٩٢٨'), normalizePlate('ر س ص 9928'));
  const result = evaluate(booking, { ...good, plate: 'ر س ص ٩٩٢٨' });
  assert.equal(present(result.checks.find((c) => c.key === 'plate')).ok, true);
});

test('weight tolerance is exactly five percent', () => {
  const inside = evaluate(booking, { ...good, weightKg: 23100 });
  assert.equal(present(inside.checks.find((c) => c.key === 'weight')).ok, true);
  const outside = evaluate(booking, { ...good, weightKg: 23101 });
  assert.equal(present(outside.checks.find((c) => c.key === 'weight')).ok, false);
  assert.equal(outside.verdict, 'mismatch');
});

test('a wrong driver id fails and suggests the driver reason', () => {
  const result = evaluate(booking, { ...good, driverId: '29100000000000' });
  assert.equal(result.verdict, 'mismatch');
  assert.equal(suggestReason(result.failed), 'driver_mismatch');
});

test('arriving after the window grace is a timing failure', () => {
  const late = { ...booking, appointmentWindow: { from: booking.appointmentWindow.from, to: new Date(Date.now() - 45 * 60000).toISOString() } };
  const result = evaluate(late, good);
  assert.equal(present(result.checks.find((c) => c.key === 'window')).ok, false);
  assert.equal(suggestReason(result.failed), 'outside_window');
});

test('waiting money is billed after the grace period only', () => {
  const checkin = { at: new Date(Date.now() - 52 * 60000).toISOString(), permitAt: new Date().toISOString() };
  const w = waiting(booking, checkin);
  assert.equal(w.minutes, 52);
  assert.equal(w.billableMinutes, 52 - WAITING_GRACE_MIN);
  assert.equal(w.amount, Math.round((22 / 60) * 850 * 100) / 100);
  assert.equal(waiting(booking, null).amount, 0);
});

test('passwords hash with scrypt and verify in constant time', () => {
  const hash = hashPassword('gate2026');
  assert.match(hash, /^scrypt\$16384\$8\$1\$/);
  assert.equal(verifyPassword('gate2026', hash), true);
  assert.equal(verifyPassword('gate2027', hash), false);
  assert.notEqual(hashPassword('gate2026'), hashPassword('gate2026'), 'salt must differ per hash');
});

test('signed trip tokens reject tampering, wrong secrets and expiry', () => {
  const token = signToken({ r: 'BK-1049', k: 'trip' }, 'secret-a', 60);
  assert.equal(present(verifyToken(token, 'secret-a')).r, 'BK-1049');
  assert.equal(verifyToken(token, 'secret-b'), null);
  const [v, body, sig] = token.split('.');
  assert.ok(sig);
  const flipped = (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1);
  assert.equal(verifyToken([v, body, flipped].join('.'), 'secret-a'), null);
  assert.equal(verifyToken(signToken({ r: 'x' }, 'secret-a', -5), 'secret-a'), null);
});

test('uploads are identified by their bytes', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const pdf = Buffer.from('%PDF-1.7\n0000', 'ascii');
  const text = Buffer.from('just some text pretending to be an image', 'ascii');
  assert.equal(sniffType(png), 'image/png');
  assert.equal(sniffType(jpeg), 'image/jpeg');
  assert.equal(sniffType(pdf), 'application/pdf');
  assert.equal(sniffType(text), null);
  assert.equal(safeFilename('../../etc/passwd'), 'passwd');
});

test('the audit chain notices an edited record', () => {
  audit.reset([{ actor: 'supervisor', action: 'exception_approved', subject: 'BK-1', detail: { note: 'ok' } }]);
  audit.append({ actor: 'supervisor', action: 'exception_rejected', subject: 'BK-2', detail: { note: 'no' } });
  assert.equal(audit.verify().ok, true);
  audit.tamper(1, { detail: { note: 'changed after the fact' } });
  const broken = audit.verify();
  assert.equal(broken.ok, false);
  assert.equal(broken.brokenAt, 1);
});

test('a customs file cannot be released with an outstanding document', () => {
  const file = buildCustomsFile(booking, 1, new Date());
  const before = standing(file);
  assert.equal(before.released, false);
  assert.ok(before.missingDocs.includes('origin'));
  assert.equal(releaseFile(file, 'supervisor').error, 'file_not_ready');
  receiveDoc(file, 'origin', 'supervisor');
  const after = standing(file);
  assert.equal(after.canRelease, true);
  assert.equal(releaseFile(file, 'supervisor').ok, true);
  assert.equal(standing(file).released, true);
  assert.equal(releaseFile(file, 'supervisor').error, 'already_released');
});

// ---- spreadsheet import ----
import { mapColumns, validateRows, isValidContainer, isValidPlate, parseArrival, parseWeight } from '../server/import.ts';
import { buildSeed } from '../server/seed.ts';

const importHeader = ['Reference', 'Plate', 'Container', 'Company', 'Driver', 'Phone', 'Weight (kg)', 'Arrival', 'Gate', 'Cargo'];
// The arrival has to stay in the future or the row imports as a warning, so it
// is built from the clock instead of being pinned to a calendar date.
const soon = new Date(Date.now() + 26 * 3600 * 1000);
const soonText = [String(soon.getDate()).padStart(2, '0'), String(soon.getMonth() + 1).padStart(2, '0'), soon.getFullYear()].join('/') + ' 09:30';
const importRow = ['BK-2001', 'ر س ص 9928', 'MSCU4183729', 'الإسكندرية لتداول الحاويات', 'محمود عبد الرحمن', '0100', '22,000', soonText, 'G2', 'حاويات'];

test('container numbers are checked with the ISO 6346 check digit', () => {
  assert.equal(isValidContainer('MSCU4183729'), true);
  assert.equal(isValidContainer('mscu 4183729'), true);
  assert.equal(isValidContainer('MSCU4183728'), false);
  assert.equal(isValidContainer('ABC'), false);
});

test('plates need letters and digits in any order', () => {
  assert.equal(isValidPlate('ر س ص 9928'), true);
  assert.equal(isValidPlate('ABC 1234'), true);
  assert.equal(isValidPlate('1234'), false);
  assert.equal(isValidPlate(''), false);
});

test('import accepts day-first and ISO dates and rejects impossible ones', () => {
  assert.equal(present(parseArrival('11/12/2026 09:30')).getMonth(), 11);
  assert.equal(present(parseArrival('2026-12-11')).getDate(), 11);
  assert.equal(parseArrival('31/02/2026'), null);
  assert.equal(parseArrival('not a date'), null);
});

test('weight cells may carry separators and Arabic digits', () => {
  assert.equal(parseWeight('22,000'), 22000);
  assert.equal(parseWeight('٢٢٠٠٠'), 22000);
  assert.equal(parseWeight('0'), null);
  assert.equal(parseWeight('heavy'), null);
});

test('column mapping accepts English and Arabic headers and names the missing ones', () => {
  assert.deepEqual(mapColumns(importHeader).missing, []);
  const arabic = mapColumns(['رقم الحجز', 'النمرة', 'رقم الحاوية', 'الشركة', 'السائق', 'الوزن', 'الوصول']);
  assert.deepEqual(arabic.missing, []);
  assert.equal(arabic.columns.ref, 0);
  const short = mapColumns(['Reference', 'Plate', 'Notes']);
  assert.deepEqual(short.missing.sort(), ['arrival', 'company', 'container', 'driver', 'weightKg']);
  assert.equal(present(short.unknown[0]).header, 'Notes');
});

test('a clean row imports, duplicates and bad values are refused with a reason', () => {
  const { columns } = mapColumns(importHeader);
  const rows = [
    importRow,
    [...importRow],                                        // same reference again
    ['BK-1182', 'س ط ص 4521', 'MSCU4183729', 'شركة', 'سائق', '', '0', '2026-12-11', 'G9', ''],
    ['BK-3001', '12', 'BAD', '', '', '', 'x', 'nope', 'G1', '']
  ];
  const out = validateRows(rows, columns, { existingRefs: ['BK-1182'], now: new Date('2026-12-11T09:00:00+02:00') });
  assert.equal(present(out[0]).status, 'ok');
  assert.equal(present(out[0]).data.weightKg, 22000);
  assert.deepEqual(present(out[1]).errors.map((e) => e.code), ['ref_duplicate_file', 'row_duplicate_file']);
  assert.equal(present(out[2]).status, 'error');
  assert.ok(present(out[2]).errors.map((e) => e.code).includes('ref_duplicate_existing'));
  assert.ok(present(out[2]).errors.map((e) => e.code).includes('weight_bad'));
  assert.equal(present(out[2]).data.gate, 'G1');
  assert.ok(present(out[2]).notes.map((n) => n.code).includes('gate_unknown'));
  const codes = present(out[3]).errors.map((e) => e.code);
  for (const c of ['plate_bad', 'container_bad', 'company_missing', 'driver_missing', 'weight_bad', 'date_bad']) {
    assert.ok(codes.includes(c), c);
  }
});

test('a header row saved with a byte-order mark still maps its columns', () => {
  const { columns, missing } = mapColumns(['\uFEFFReference', 'Plate', 'Container', 'Company', 'Driver', 'Weight (kg)', 'Arrival']);
  assert.deepEqual(missing, []);
  assert.equal(columns.ref, 0);
});

test('a date handed over as an Excel serial number is read as a date', () => {
  const d = parseArrival('46368.395833333336');
  assert.ok(d instanceof Date);
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 11);
});

/* ---------- data integrity of the seeded shift ----------
   Screens passing while the data is wrong is the failure this guards: the same
   container on three trucks in one day read as a demo nobody had opened. Each
   check below fails if that class of defect comes back. */

const dayKey = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(iso));

test('the seeded shift has no orphan records', () => {
  const { bookings, checkins, audit } = buildSeed(new Date());
  const ids = new Set(bookings.map((b) => b.id));
  const refs = new Set(bookings.map((b) => b.ref));
  assert.deepEqual(checkins.filter((c) => !ids.has(c.bookingId)).map((c) => c.id), []);
  assert.deepEqual(audit.filter((a) => a.subject && a.subject.startsWith('BK-') && !refs.has(a.subject)).map((a) => a.subject), []);
});

test('no booking reference or id repeats, and no trip has two check-ins', () => {
  const { bookings, checkins } = buildSeed(new Date());
  const refs = bookings.map((b) => b.ref);
  const ids = bookings.map((b) => b.id);
  assert.equal(new Set(refs).size, refs.length);
  assert.equal(new Set(ids).size, ids.length);
  const perTrip = new Map();
  for (const c of checkins) perTrip.set(c.bookingId, (perTrip.get(c.bookingId) || 0) + 1);
  assert.deepEqual([...perTrip.entries()].filter(([, n]) => n > 1), []);
});

test('one container is one box: no container appears twice on the same day', () => {
  const { bookings } = buildSeed(new Date());
  const seen = new Map();
  for (const b of bookings) {
    assert.ok(isValidContainer(b.container), b.container + ' is not a valid ISO 6346 number');
    const key = b.container + '@' + dayKey(b.expectedArrival);
    seen.set(key, (seen.get(key) || 0) + 1);
  }
  assert.deepEqual([...seen.entries()].filter(([, n]) => n > 1), []);
});

test('no lane is booked past its capacity in a half hour', () => {
  const { bookings } = buildSeed(new Date());
  const slot = (b: Booking) => {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(b.expectedArrival));
    const [h, m] = p.split(':').map(Number);
    return b.gate + '|' + dayKey(b.expectedArrival) + '|' + h + ':' + ((m ?? 0) < 30 ? '00' : '30');
  };
  const counts = new Map();
  for (const b of bookings) counts.set(slot(b), (counts.get(slot(b)) || 0) + 1);
  assert.deepEqual([...counts.entries()].filter(([, n]) => n > 3), []);
});

test('every permit is after its arrival, every window ends after it starts, and the waiting money is the minutes times the rate', () => {
  const { bookings, checkins } = buildSeed(new Date());
  for (const b of bookings) {
    assert.ok(b.expectedWeightKg > 0, b.ref + ' has no weight');
    assert.ok(new Date(b.appointmentWindow.to) > new Date(b.appointmentWindow.from), b.ref + ' window runs backwards');
    if (b.status === 'permitted') {
      assert.ok(checkins.some((c) => c.bookingId === b.id && c.permitNo), b.ref + ' is permitted with no permit');
    }
  }
  for (const c of checkins) {
    const b = present(bookings.find((x) => x.id === c.bookingId));
    if (c.permitAt) assert.ok(new Date(c.permitAt) >= new Date(c.at), c.id + ' permits before it arrives');
    const w = waiting(b, c);
    const expected = Math.round((Math.max(0, w.minutes - 30) / 60) * (b.hourlyRate || 0) * 100) / 100;
    assert.ok(Math.abs(expected - w.amount) <= 0.005, c.id + ' waiting amount does not match its minutes');
  }
});
